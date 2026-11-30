<?php
if (!defined('ABSPATH')) {
	exit;
}

/**
 * Publier depuis l'appli (0.18.0): a property, an event or a job offer, written exactly like the website's forms.
 *
 * POST /v1/publish/immobilier          bien_immobilier, « En attente » (pending) until the team validates
 * POST /v1/publish/annonces            locappci_annonce, pending + « En attente de validation admin »
 *                                      (snippet « ANNONCES – Formulaire publication annonce »)
 * POST /v1/publish/emploi              offre_emploi (snippet « Page Publier une offre d'emploi »):
 *                                      - recruiter pass or a « Publication Standard » credit → published now,
 *                                        one credit used (the site's own function);
 *                                      - otherwise saved as draft + a WooCommerce order for « Publication
 *                                        Standard Emploi – 1 offre » (product 10261, 500 FCFA), paid by transfer
 *                                        like app orders. When the team sets the order « En cours », the site
 *                                        grants the credit, and this plugin publishes the offer with it.
 * POST /v1/publish/payments/{id}/payment-reference   « J'ai payé » for that order
 * GET  /v1/publish/mine                 what this account published (all three), newest first
 *
 * Signed in only. Photos: 1–5 base64 JPEG/PNG (property, event), into the media library.
 */
final class Locappci_Publish {
	const META_KIND = '_locappci_kind';          // on the order: 'job'
	const META_OFFER = '_locappci_job_offer_id'; // on the order
	const META_ORDER = '_locappci_job_order_id'; // on the draft offer
	const JOB_PRODUCT = 10261;                   // « Publication Standard Emploi – 1 offre » on locappci.fr
	const JOB_PRICE = 500;
	const PER_DAY = 10;

	private static function fail(string $m): WP_REST_Response {
		return Locappci_Errors::response('validation', $m);
	}

	private static function ok($data, int $status = 200): WP_REST_Response {
		return Locappci_Errors::no_cache(new WP_REST_Response($data, $status));
	}

	private static function len(string $s): int {
		return function_exists('mb_strlen') ? mb_strlen($s) : strlen($s);
	}

	/** Required (or optional) one-line text field, trimmed. Returns [value, error]. */
	private static function text(array $b, string $key, string $label, int $min, int $max): array {
		$v = is_string($b[$key] ?? null) ? trim(preg_replace('/\s+/u', ' ', sanitize_text_field($b[$key]))) : '';
		if ($min > 0 && self::len($v) < $min) {
			return ['', $label];
		}
		if (self::len($v) > $max) {
			return ['', $label . ' (' . $max . ' caractères au plus)'];
		}
		return [$v, null];
	}

	private static function long_text(array $b, string $key, int $min, int $max): ?string {
		$v = is_string($b[$key] ?? null) ? trim(sanitize_textarea_field($b[$key])) : '';
		return self::len($v) >= $min && self::len($v) <= $max ? $v : null;
	}

	private static function phone(array $b, string $key, bool $required): array {
		$raw = is_string($b[$key] ?? null) ? trim($b[$key]) : '';
		if ($raw === '') {
			return ['', $required ? Locappci_Accounts::BAD_PHONE : null];
		}
		$p = Locappci_Accounts::readable_phone(Locappci_Accounts::phone($raw));
		return $p === '' ? ['', $key === 'whatsapp' ? 'Numéro WhatsApp invalide.' : Locappci_Accounts::BAD_PHONE] : [$p, null];
	}

	/** 10 publications a day per account: each one reaches the team's validation list. */
	private static function limited(WP_User $u): bool {
		return (int) get_transient('locappci_pub_' . $u->ID) >= (int) apply_filters('locappci_publications_per_day', self::PER_DAY);
	}

	private static function count(WP_User $u): void {
		$k = 'locappci_pub_' . $u->ID;
		set_transient($k, (int) get_transient($k) + 1, DAY_IN_SECONDS);
	}

	private static function user(WP_REST_Request $r, string $what): ?WP_User {
		return Locappci_Accounts::current_user($r);
	}

	/** Same key (double tap, lost connection) → same answer, nothing created twice. */
	private static function known(WP_User $u, string $key): ?int {
		$found = get_posts(['post_type' => ['bien_immobilier', 'locappci_annonce', 'offre_emploi'], 'post_status' => ['publish', 'pending', 'draft'], 'author' => $u->ID, 'posts_per_page' => 1, 'fields' => 'ids',
			'meta_query' => [['key' => '_locappci_app_key', 'value' => $key]]]);
		return $found ? (int) $found[0] : null;
	}

	private static function key(array $b): ?string {
		$k = is_string($b['idempotencyKey'] ?? null) ? trim($b['idempotencyKey']) : '';
		return $k !== '' && strlen($k) <= 100 ? $k : null;
	}

	private static function photos(array $b, bool $required): array {
		$photos = is_array($b['photos'] ?? null) ? array_values(array_filter($b['photos'], 'is_string')) : [];
		if (($required && !$photos) || count($photos) > 5) {
			return [null, 'Ajoutez 1 à 5 photos.'];
		}
		return [$photos, null];
	}

	private static function attach_photos(int $id, array $photos): bool {
		if (!$photos) {
			return true;
		}
		$ids = Locappci_Seller_Products::save_photos($photos, $id);
		if (!$ids) {
			return false;
		}
		set_post_thumbnail($id, $ids[0]);
		if (count($ids) > 1) {
			update_post_meta($id, '_locappci_gallery_ids', array_slice($ids, 1));
		}
		return true;
	}

	private static function term_id(string $tax, $slug): int {
		$slug = is_string($slug) ? sanitize_title($slug) : '';
		if ($slug === '' || !taxonomy_exists($tax)) {
			return 0;
		}
		$t = get_term_by('slug', $slug, $tax);
		return $t ? (int) $t->term_id : 0;
	}

	// ---------------------------------------------------------------- immobilier

	const PROPERTY_TYPES = ['Appartement', 'Maison', 'Terrain', 'Bureau', 'Magasin', 'Immeuble', 'Villa', 'Studio', 'Autre'];
	const TRANSACTIONS = ['à vendre', 'à louer'];

	public static function immobilier(WP_REST_Request $r): WP_REST_Response {
		$u = self::user($r, 'immobilier');
		if (!$u) {
			return Locappci_Errors::response('unauthorized', 'Connectez-vous pour publier un bien.');
		}
		$b = (array) $r->get_json_params();
		$key = self::key($b);
		if (!$key) {
			return self::fail('Demande incomplète. Réessayez.');
		}
		if ($id = self::known($u, $key)) {
			return self::ok(self::to_app($id));
		}
		[$title, $e1] = self::text($b, 'title', 'Indiquez le titre de l’annonce.', 5, 120);
		$type = in_array($b['propertyType'] ?? '', self::PROPERTY_TYPES, true) ? $b['propertyType'] : null;
		$tx = in_array($b['transaction'] ?? '', self::TRANSACTIONS, true) ? $b['transaction'] : null;
		[$price, $e2] = self::text($b, 'price', 'Indiquez le prix.', 1, 60);
		[$city, $e3] = self::text($b, 'city', 'Indiquez la ville ou la commune.', 2, 80);
		[$surface] = self::text($b, 'surface', 'Surface', 0, 40);
		[$rooms] = self::text($b, 'rooms', 'Pièces', 0, 20);
		$description = self::long_text($b, 'description', 20, 4000);
		[$phone, $e4] = self::phone($b, 'phone', true);
		[$whatsapp, $e5] = self::phone($b, 'whatsapp', false);
		[$photos, $e6] = self::photos($b, true);
		foreach ([$e1, $type ? null : 'Choisissez le type de bien.', $tx ? null : 'Vente ou location ?', $e2, $e3,
			$description === null ? 'Décrivez le bien (20 caractères au moins).' : null, $e4, $e5, $e6] as $err) {
			if ($err) {
				return self::fail($err);
			}
		}
		if (self::limited($u)) {
			return Locappci_Errors::response('rate_limited', 'Vous avez beaucoup publié aujourd’hui. Réessayez demain.');
		}
		$id = wp_insert_post(['post_type' => 'bien_immobilier', 'post_status' => 'pending', 'post_title' => $title,
			'post_content' => $description, 'post_author' => $u->ID], true);
		if (is_wp_error($id) || !$id) {
			return Locappci_Errors::response('server_error', "L'annonce n'a pas pu être enregistrée. Réessayez.");
		}
		if (!self::attach_photos($id, $photos)) {
			wp_delete_post($id, true);
			return self::fail('Photo illisible : reprenez une photo nette (5 Mo au plus).');
		}
		if (taxonomy_exists('type_bien_immo')) {
			wp_set_object_terms($id, [$type], 'type_bien_immo');
		}
		foreach ([
			'_locappci_bien_type' => $type, '_locappci_bien_transaction' => $tx, '_locappci_bien_price' => $price,
			'_locappci_bien_city' => $city, '_locappci_bien_surface' => $surface, '_locappci_bien_pieces' => $rooms,
			'_locappci_bien_telephone' => $phone, '_locappci_bien_whatsapp' => $whatsapp,
			'_locappci_from_app' => 1, '_locappci_app_key' => $key,
		] as $k => $v) {
			if ($v !== '' && $v !== null) {
				update_post_meta($id, $k, $v);
			}
		}
		self::count($u);
		self::notify('Nouveau bien immobilier à valider (appli)', $id);
		return self::ok(self::to_app($id), 201);
	}

	// ---------------------------------------------------------------- annonces

	public static function annonces(WP_REST_Request $r): WP_REST_Response {
		$u = self::user($r, 'annonces');
		if (!$u) {
			return Locappci_Errors::response('unauthorized', 'Connectez-vous pour publier une annonce.');
		}
		$b = (array) $r->get_json_params();
		$key = self::key($b);
		if (!$key) {
			return self::fail('Demande incomplète. Réessayez.');
		}
		if ($id = self::known($u, $key)) {
			return self::ok(self::to_app($id));
		}
		[$title, $e1] = self::text($b, 'title', 'Indiquez le titre de l’annonce.', 5, 120);
		[$type, $e2] = self::text($b, 'type', 'Indiquez le type (concert, salon, formation…).', 2, 60);
		[$city, $e3] = self::text($b, 'city', 'Indiquez la ville.', 2, 80);
		[$location] = self::text($b, 'location', 'Lieu', 0, 120);
		$date = is_string($b['eventDate'] ?? null) ? $b['eventDate'] : '';
		$date_ok = $date === '' || (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1]));
		[$time] = self::text($b, 'eventTime', 'Heure', 0, 20);
		[$organizer] = self::text($b, 'organizer', 'Organisateur', 0, 80);
		[$price] = self::text($b, 'price', 'Prix', 0, 60);
		$description = self::long_text($b, 'description', 20, 4000);
		[$phone, $e4] = self::phone($b, 'phone', true);
		[$whatsapp, $e5] = self::phone($b, 'whatsapp', false);
		[$photos, $e6] = self::photos($b, false);
		foreach ([$e1, $e2, $e3, $date_ok ? null : 'Date invalide.', $description === null ? 'Décrivez l’annonce (20 caractères au moins).' : null, $e4, $e5, $e6] as $err) {
			if ($err) {
				return self::fail($err);
			}
		}
		if (self::limited($u)) {
			return Locappci_Errors::response('rate_limited', 'Vous avez beaucoup publié aujourd’hui. Réessayez demain.');
		}
		$id = wp_insert_post(['post_type' => 'locappci_annonce', 'post_status' => 'pending', 'post_title' => $title,
			'post_content' => $description, 'post_excerpt' => wp_trim_words($description, 28, '...'), 'post_author' => $u->ID], true);
		if (is_wp_error($id) || !$id) {
			return Locappci_Errors::response('server_error', "L'annonce n'a pas pu être enregistrée. Réessayez.");
		}
		if (!self::attach_photos($id, $photos)) {
			wp_delete_post($id, true);
			return self::fail('Photo illisible : reprenez une photo nette (5 Mo au plus).');
		}
		$cat = self::term_id('locappci_annonce_cat', $b['categoryId'] ?? '');
		if ($cat) {
			wp_set_object_terms($id, [$cat], 'locappci_annonce_cat');
		}
		// The same fields as the website's form, in the same words.
		foreach ([
			'_locappci_annonce_type' => $type, '_locappci_annonce_city' => $city, '_locappci_annonce_location' => $location,
			'_locappci_annonce_event_date' => $date, '_locappci_annonce_event_time' => $time, '_locappci_annonce_organizer' => $organizer,
			'_locappci_annonce_price' => $price, '_locappci_annonce_phone' => $phone, '_locappci_annonce_whatsapp' => $whatsapp,
			'_locappci_annonce_email' => (string) $u->user_email, '_locappci_annonce_status_note' => 'En attente de validation admin',
			'_locappci_annonce_submitted_at' => current_time('mysql'), '_locappci_from_app' => 1, '_locappci_app_key' => $key,
		] as $k => $v) {
			update_post_meta($id, $k, $v);
		}
		self::count($u);
		self::notify('Nouvelle annonce à valider (appli)', $id);
		return self::ok(self::to_app($id), 201);
	}

	// ---------------------------------------------------------------- emploi

	const CONTRACTS = ['CDI', 'CDD', 'Stage', 'Freelance', 'Intérim', 'Temps partiel', 'Autre'];

	/** The site's own checks: recruiter pass, then « Publication Standard » credits. */
	private static function job_rights(int $user_id): array {
		$recruiter = function_exists('locappci_pe3_is_recruiter')
			? (bool) locappci_pe3_is_recruiter($user_id)
			: (bool) array_intersect(['locappci_recruteur', 'administrator'], (array) (get_userdata($user_id)->roles ?? []));
		$credits = function_exists('locappci_std_emploi_get_balance')
			? (int) locappci_std_emploi_get_balance($user_id)
			: (int) get_user_meta($user_id, '_locappci_standard_emploi_credits', true);
		return ['recruiter' => $recruiter, 'credits' => max(0, $credits)];
	}

	private static function consume_credit(int $user_id, int $offer_id): bool {
		if (function_exists('locappci_std_emploi_consume_credit')) {
			return (bool) locappci_std_emploi_consume_credit($user_id, $offer_id);
		}
		$balance = (int) get_user_meta($user_id, '_locappci_standard_emploi_credits', true);
		if ($balance < 1) {
			return false;
		}
		update_user_meta($user_id, '_locappci_standard_emploi_credits', $balance - 1);
		update_user_meta($user_id, '_locappci_standard_emploi_total_used', (int) get_user_meta($user_id, '_locappci_standard_emploi_total_used', true) + 1);
		add_user_meta($user_id, '_locappci_standard_emploi_used_offer_id', $offer_id);
		return true;
	}

	/** GET /v1/publish/emploi/rights (signed in): what publishing a job costs this account. */
	public static function job_rights_route(WP_REST_Request $r): WP_REST_Response {
		$u = Locappci_Accounts::current_user($r);
		if (!$u) {
			return Locappci_Errors::response('unauthorized', 'Connectez-vous pour publier une offre.');
		}
		$rights = self::job_rights($u->ID);
		return self::ok($rights + ['price' => self::JOB_PRICE, 'transferAvailable' => Locappci_Orders::transfer_to() !== null]);
	}

	public static function emploi(WP_REST_Request $r): WP_REST_Response {
		$u = self::user($r, 'emploi');
		if (!$u) {
			return Locappci_Errors::response('unauthorized', 'Connectez-vous pour publier une offre.');
		}
		$b = (array) $r->get_json_params();
		$key = self::key($b);
		if (!$key) {
			return self::fail('Demande incomplète. Réessayez.');
		}
		if ($id = self::known($u, $key)) {
			return self::ok(self::to_app($id));
		}
		[$title, $e1] = self::text($b, 'title', 'Le titre du poste est obligatoire.', 3, 120);
		[$company, $e2] = self::text($b, 'company', 'Le nom de l’entreprise ou de l’agence est obligatoire.', 2, 100);
		[$city, $e3] = self::text($b, 'city', 'La ville ou localisation est obligatoire.', 2, 80);
		$contract = in_array($b['contract'] ?? '', self::CONTRACTS, true) ? $b['contract'] : null;
		[$category] = self::text($b, 'category', 'Catégorie', 0, 60);
		[$salary] = self::text($b, 'salary', 'Salaire', 0, 60);
		$deadline = is_string($b['deadline'] ?? null) ? $b['deadline'] : '';
		$deadline_ok = $deadline === '' || (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $deadline, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1]));
		[$experience] = self::text($b, 'experience', 'Expérience', 0, 60);
		[$education] = self::text($b, 'education', 'Niveau d’études', 0, 60);
		$description = self::long_text($b, 'description', 20, 6000);
		$profile = self::long_text($b, 'profile', 0, 3000) ?? '';
		$how = self::long_text($b, 'howToApply', 0, 1000) ?? '';
		[$phone, $e4] = self::phone($b, 'phone', true);
		[$whatsapp, $e5] = self::phone($b, 'whatsapp', false);
		$method = (string) ($b['paymentMethod'] ?? 'wave');
		foreach ([$e1, $e2, $e3, $contract ? null : 'Le type de contrat est obligatoire.', $deadline_ok ? null : 'Date limite invalide.',
			$description === null ? 'La description du poste est obligatoire (20 caractères au moins).' : null, $e4, $e5,
			isset(Locappci_Orders::METHODS[$method]) ? null : 'Choisissez Wave ou Orange Money.'] as $err) {
			if ($err) {
				return self::fail($err);
			}
		}
		if (self::limited($u)) {
			return Locappci_Errors::response('rate_limited', 'Vous avez beaucoup publié aujourd’hui. Réessayez demain.');
		}
		$rights = self::job_rights($u->ID);
		$now = $rights['recruiter'] || $rights['credits'] > 0;
		if (!$now && (!Locappci_Orders::transfer_to() || !function_exists('wc_create_order'))) {
			return Locappci_Errors::response('unavailable', 'Le paiement de la publication arrive bientôt. Écrivez à LOCAPPCI sur WhatsApp.');
		}

		$id = wp_insert_post(['post_type' => 'offre_emploi', 'post_status' => $now ? 'publish' : 'draft', 'post_title' => $title,
			'post_content' => $description, 'post_excerpt' => wp_trim_words($description, 28, '...'), 'post_author' => $u->ID], true);
		if (is_wp_error($id) || !$id) {
			return Locappci_Errors::response('server_error', "L'offre n'a pas pu être enregistrée. Réessayez.");
		}
		// The site's own field names (snippet « Page Publier une offre d'emploi »).
		foreach ([
			'locappci_entreprise' => $company, 'locappci_categorie_emploi' => $category, 'locappci_ville' => $city,
			'locappci_type_contrat' => $contract, 'locappci_salaire' => $salary, 'locappci_date_limite' => $deadline,
			'locappci_experience' => $experience, 'locappci_niveau_etude' => $education, 'locappci_email_recruteur' => (string) $u->user_email,
			'locappci_telephone_recruteur' => $phone, 'locappci_whatsapp_recruteur' => $whatsapp,
			'locappci_profil_recherche' => $profile, 'locappci_comment_postuler' => $how,
			'_locappci_from_app' => 1, '_locappci_app_key' => $key,
		] as $k => $v) {
			update_post_meta($id, $k, $v);
		}
		self::count($u);

		if ($now) {
			if ($rights['recruiter']) {
				update_post_meta($id, '_locappci_publication_mode', 'recruteur_pass');
			} else {
				self::consume_credit($u->ID, $id);
				update_post_meta($id, '_locappci_publication_mode', 'standard_1_offre');
				update_post_meta($id, '_locappci_publication_standard_used', 'yes');
				update_post_meta($id, '_locappci_publication_standard_user_id', $u->ID);
			}
			return self::ok(self::to_app($id), 201);
		}

		// Pay first: an order for the site's « Publication Standard Emploi – 1 offre ».
		$order = wc_create_order(['customer_id' => $u->ID, 'created_via' => 'locappci-app']);
		if (is_wp_error($order)) {
			wp_delete_post($id, true);
			return Locappci_Errors::response('server_error', "L'offre n'a pas pu être enregistrée. Réessayez.");
		}
		$product = wc_get_product(self::JOB_PRODUCT);
		if ($product && $product->exists()) {
			$order->add_product($product, 1); // the site's snippet grants the credit for this product
		} else {
			$fee = new WC_Order_Item_Fee();
			$fee->set_name('Publication Standard Emploi – 1 offre');
			$fee->set_amount((string) self::JOB_PRICE);
			$fee->set_total((string) self::JOB_PRICE);
			$fee->set_tax_status('none');
			$order->add_item($fee);
		}
		$transfer = Locappci_Orders::transfer_to();
		$order->set_address(['first_name' => $u->display_name, 'phone' => $phone, 'country' => 'CI', 'email' => (string) $u->user_email], 'billing');
		$order->set_payment_method('locappci_' . $method);
		$order->set_payment_method_title(Locappci_Orders::METHODS[$method]);
		$order->update_meta_data(self::META_KIND, 'job');
		$order->update_meta_data(self::META_OFFER, $id);
		$order->update_meta_data(Locappci_Orders::META_METHOD, $method);
		$order->update_meta_data(Locappci_Orders::META_TRANSFER, $transfer);
		$order->calculate_totals(false);
		$order->set_status('pending', 'Publication de l’offre « ' . $title . ' » depuis l’appli. En attente du transfert. Passer « En cours » publie l’offre.');
		$order->save();
		update_post_meta($id, self::META_ORDER, $order->get_id());
		return self::ok(self::to_app($id), 201);
	}

	/** Order paid (« En cours » / « Terminée »): publish the offer it was for, with the credit the site just granted. */
	public static function on_paid(int $order_id): void {
		$o = function_exists('wc_get_order') ? wc_get_order($order_id) : null;
		if (!$o || $o->get_meta(self::META_KIND) !== 'job') {
			return;
		}
		$offer = (int) $o->get_meta(self::META_OFFER);
		if (!$offer || get_post_type($offer) !== 'offre_emploi' || get_post_status($offer) !== 'draft') {
			return;
		}
		$user = (int) get_post_field('post_author', $offer);
		$product = wc_get_product(self::JOB_PRODUCT);
		if (!$product || !$product->exists() || !function_exists('locappci_std_emploi_grant_from_order')) {
			// No site product or snippet: the payment itself is the right to publish this one offer.
			add_user_meta($user, '_locappci_standard_emploi_used_offer_id', $offer);
		} else {
			self::consume_credit($user, $offer);
		}
		wp_update_post(['ID' => $offer, 'post_status' => 'publish']);
		update_post_meta($offer, '_locappci_publication_mode', 'standard_1_offre');
		update_post_meta($offer, '_locappci_publication_standard_used', 'yes');
		update_post_meta($offer, '_locappci_publication_standard_user_id', $user);
		$o->add_order_note('Offre « ' . get_the_title($offer) . ' » publiée (appli).');
	}

	/** POST /v1/publish/payments/{orderId}/payment-reference — « J'ai payé » for a job publication. */
	public static function payment_reference(WP_REST_Request $r): WP_REST_Response {
		$u = Locappci_Accounts::current_user($r);
		$o = function_exists('wc_get_order') ? wc_get_order((int) $r['id']) : null;
		if (!$u || !$o || $o->get_meta(self::META_KIND) !== 'job' || (int) $o->get_customer_id() !== $u->ID) {
			return Locappci_Errors::response('not_found', 'Paiement introuvable.');
		}
		$body = (array) $r->get_json_params();
		$ref = preg_replace('/\s+/', '', (string) ($body['reference'] ?? ''));
		if (!preg_match(Locappci_Orders::REFERENCE, $ref)) {
			return self::fail('Référence invalide : recopiez l’identifiant de la transaction reçu par SMS.');
		}
		if ($o->get_status() === 'pending' || ($o->get_status() === 'on-hold' && $ref !== (string) $o->get_meta(Locappci_Orders::META_REFERENCE))) {
			$o->update_meta_data(Locappci_Orders::META_REFERENCE, $ref);
			$o->set_transaction_id($ref);
			$o->set_status('on-hold', 'Référence de transfert envoyée depuis l’appli : ' . $ref . '. À vérifier, puis passer « En cours » : l’offre sera publiée.');
			$o->save();
		}
		return self::ok(self::to_app((int) $o->get_meta(self::META_OFFER)));
	}

	// ---------------------------------------------------------------- mine

	/** GET /v1/publish/mine (signed in) → MyPublication[] */
	public static function mine(WP_REST_Request $r): WP_REST_Response {
		$u = Locappci_Accounts::current_user($r);
		if (!$u) {
			return Locappci_Errors::response('unauthorized', 'Connectez-vous pour voir vos publications.');
		}
		$ids = get_posts(['post_type' => ['bien_immobilier', 'locappci_annonce', 'offre_emploi'], 'post_status' => ['publish', 'pending', 'draft'],
			'author' => $u->ID, 'posts_per_page' => 50, 'orderby' => 'date', 'order' => 'DESC', 'fields' => 'ids']);
		return self::ok(array_map([self::class, 'to_app'], array_map('intval', $ids)));
	}

	public static function to_app(int $id): array {
		$type = get_post_type($id);
		$universe = ['bien_immobilier' => 'immobilier', 'locappci_annonce' => 'annonces', 'offre_emploi' => 'emploi'][$type] ?? 'annonces';
		$status = get_post_status($id);
		$payment = null;
		if ($status === 'draft' && ($oid = (int) get_post_meta($id, self::META_ORDER, true)) && function_exists('wc_get_order') && ($o = wc_get_order($oid))) {
			$wc = $o->get_status();
			$status = in_array($wc, ['cancelled', 'failed', 'refunded'], true) ? 'refused' : ($wc === 'on-hold' ? 'payment_check' : 'awaiting_payment');
			$transfer = $o->get_meta(Locappci_Orders::META_TRANSFER);
			$payment = [
				'orderId'       => (string) $o->get_id(),
				'number'        => 'LOC-' . $o->get_order_number(),
				'total'         => (int) round((float) $o->get_total()),
				'paymentMethod' => (string) $o->get_meta(Locappci_Orders::META_METHOD) ?: 'wave',
				'transferTo'    => is_array($transfer) ? $transfer : null,
				'reference'     => ((string) $o->get_meta(Locappci_Orders::META_REFERENCE)) ?: null,
			];
		} elseif ($status === 'publish') {
			$status = 'published';
		} elseif ($status === 'pending') {
			$status = 'pending';
		} else {
			$status = 'refused';
		}
		return [
			'id'        => (string) $id,
			'universe'  => $universe,
			'title'     => html_entity_decode(get_the_title($id), ENT_QUOTES, 'UTF-8'),
			'status'    => $status,
			'createdAt' => get_post_time('Y-m-d\TH:i:s\Z', true, $id),
			'payment'   => $payment,
		];
	}

	private static function notify(string $subject, int $id): void {
		wp_mail(get_option('admin_email'), $subject . ' – LOCAPPCI', get_the_title($id) . "\n\nÀ valider : " . admin_url('post.php?post=' . $id . '&action=edit'));
	}
}
