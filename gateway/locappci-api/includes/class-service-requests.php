<?php
if (!defined('ABSPATH')) {
	exit;
}

/**
 * « Demander un service » from the app (0.16.0).
 *
 * Writes the same record as the website's form (snippet « LOCAPPCI – SERVICES – Formulaire demande
 * service officiel », page /demandes-services/): one `loc_service_request` post, published, authored by
 * the customer, titled « Demande service - <titre> », with the `_locappci_*` fields the prestataires'
 * page (« Demandes clients + Contact crédit ») and the admin columns read. Status `pending`.
 * Like the website it needs a signed-in account and e-mails the site's admin address.
 */
final class Locappci_Service_Requests {
	const TYPE = 'loc_service_request';
	const KEYS_META = '_locappci_app_srq_keys';
	const URGENCY = ['Normal', 'Urgent', 'Très urgent', 'À planifier'];

	private static function fail(string $message): WP_REST_Response {
		return Locappci_Errors::response('validation', $message);
	}

	private static function len(string $s): int {
		return function_exists('mb_strlen') ? mb_strlen($s) : strlen($s);
	}

	private static function line($v, int $max): string {
		return is_string($v) ? trim(preg_replace('/\s+/u', ' ', sanitize_text_field($v))) : '';
	}

	public static function register_fallback(): void {
		if (!post_type_exists(self::TYPE)) {
			register_post_type(self::TYPE, ['public' => false, 'show_ui' => false, 'supports' => ['title', 'author', 'custom-fields']]);
		}
	}

	/** POST /v1/service-requests (signed in) → ServiceRequestReceipt */
	public static function send(WP_REST_Request $r): WP_REST_Response {
		$user = Locappci_Accounts::current_user($r);
		if (!$user) {
			return Locappci_Errors::response('unauthorized', 'Connectez-vous pour envoyer votre demande aux prestataires.');
		}
		$b = $r->get_json_params();
		$b = is_array($b) ? $b : [];

		$key = is_string($b['idempotencyKey'] ?? null) ? trim($b['idempotencyKey']) : '';
		if ($key === '' || strlen($key) > 100) {
			return self::fail('Demande incomplète. Réessayez.');
		}
		$known = get_user_meta($user->ID, self::KEYS_META, true);
		$known = is_array($known) ? array_filter($known, fn($k) => is_array($k) && (int) ($k['at'] ?? 0) > time() - DAY_IN_SECONDS) : [];
		$hash = hash('sha256', $key);
		if (isset($known[$hash]['receipt'])) {
			return Locappci_Errors::no_cache(new WP_REST_Response($known[$hash]['receipt'], 200));
		}

		$title = self::line($b['title'] ?? '', 120);
		if (self::len($title) < 3 || self::len($title) > 120) {
			return self::fail('Indiquez en quelques mots le service recherché.');
		}
		// The site saves the category's name, as its form does.
		$category = '';
		$cat_id = is_string($b['categoryId'] ?? null) ? sanitize_title($b['categoryId']) : '';
		if ($cat_id !== '') {
			$term = get_term_by('slug', $cat_id, Locappci_Services::TAX);
			$category = $term ? html_entity_decode($term->name, ENT_QUOTES, 'UTF-8') : '';
		}
		if ($category === '') {
			$category = 'Autre service';
		}
		$city = self::line($b['city'] ?? '', 80);
		if (self::len($city) < 2 || self::len($city) > 80) {
			return self::fail('Indiquez la ville ou la commune.');
		}
		$budget = self::line($b['budget'] ?? '', 60);
		if (self::len($budget) > 60) {
			return self::fail('Budget trop long.');
		}
		$urgency = is_string($b['urgency'] ?? null) && in_array($b['urgency'], self::URGENCY, true) ? $b['urgency'] : 'Normal';
		$phone = Locappci_Accounts::readable_phone(Locappci_Accounts::phone(is_string($b['phone'] ?? null) ? $b['phone'] : ''));
		if ($phone === '') {
			return self::fail(Locappci_Accounts::BAD_PHONE);
		}
		$whatsapp = '';
		if (!empty($b['whatsapp'])) {
			$whatsapp = Locappci_Accounts::readable_phone(Locappci_Accounts::phone(is_string($b['whatsapp']) ? $b['whatsapp'] : ''));
			if ($whatsapp === '') {
				return self::fail('Numéro WhatsApp invalide.');
			}
		}
		$description = is_string($b['description'] ?? null) ? trim(sanitize_textarea_field($b['description'])) : '';
		if (self::len($description) < 10) {
			return self::fail('Décrivez votre besoin en quelques phrases (lieu, délai, détails).');
		}
		if (self::len($description) > 2000) {
			return self::fail('La description ne doit pas dépasser 2 000 caractères.');
		}
		$service_id = ctype_digit((string) ($b['serviceId'] ?? '')) ? (int) $b['serviceId'] : 0;
		if ($service_id && !Locappci_Services::is_shown($service_id)) {
			$service_id = 0;
		}

		// Each request reaches real prestataires: at most 5 an hour per customer.
		$bucket = 'locappci_srq_' . $user->ID;
		if ((int) get_transient($bucket) >= (int) apply_filters('locappci_service_requests_per_hour', 5)) {
			return Locappci_Errors::response('rate_limited', 'Vous avez envoyé beaucoup de demandes. Réessayez dans une heure.');
		}

		$id = wp_insert_post([
			'post_type'   => self::TYPE,
			'post_status' => 'publish',
			'post_title'  => 'Demande service - ' . $title,
			'post_author' => $user->ID,
		], true);
		if (is_wp_error($id) || !$id) {
			return Locappci_Errors::response('server_error', "La demande n'a pas pu être enregistrée. Réessayez.");
		}
		$meta = [
			'_locappci_request_status'   => 'pending',
			'_locappci_user_id'          => $user->ID,
			'_locappci_user_name'        => $user->display_name,
			'_locappci_user_email'       => $user->user_email,
			'_locappci_service_category' => $category,
			'_locappci_city'             => $city,
			'_locappci_budget'           => $budget,
			'_locappci_urgency'          => $urgency,
			'_locappci_phone'            => $phone,
			'_locappci_whatsapp'         => $whatsapp,
			'_locappci_description'      => $description,
			'_locappci_from_app'         => 1,
		];
		if ($service_id) {
			$meta['_locappci_service_id'] = $service_id; // the service page it was sent from (app only)
		}
		foreach ($meta as $k => $v) {
			update_post_meta($id, $k, $v);
		}
		set_transient($bucket, (int) get_transient($bucket) + 1, HOUR_IN_SECONDS);

		// Same e-mail as the website's form.
		$body = "Nouvelle demande de service (appli)\n\n"
			. 'Client : ' . $user->display_name . "\n"
			. 'Email : ' . $user->user_email . "\n"
			. 'Titre : ' . $title . "\n"
			. 'Catégorie : ' . $category . "\n"
			. 'Ville / commune : ' . $city . "\n"
			. 'Budget : ' . $budget . "\n"
			. 'Urgence : ' . $urgency . "\n"
			. 'Téléphone : ' . $phone . "\n"
			. 'WhatsApp : ' . $whatsapp . "\n"
			. ($service_id ? 'Service vu : ' . get_the_title($service_id) . ' (' . get_permalink($service_id) . ")\n" : '')
			. "\nDescription :\n" . $description . "\n\n"
			. 'Voir la demande : ' . admin_url('post.php?post=' . $id . '&action=edit') . "\n";
		wp_mail(get_option('admin_email'), 'Nouvelle demande de service LOCAPPCI', $body);

		$receipt = ['id' => (string) $id, 'reference' => 'DS-' . $id, 'category' => $category];
		$known[$hash] = ['at' => time(), 'receipt' => $receipt];
		update_user_meta($user->ID, self::KEYS_META, array_slice($known, -20, null, true));
		return Locappci_Errors::no_cache(new WP_REST_Response($receipt, 201));
	}
}
