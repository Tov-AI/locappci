<?php
if (!defined('ABSPATH')) {
	exit;
}

/**
 * Immobilier, Emploi and Annonces (0.17.0), read-only, in one shape (`Listing`), so the app needs one
 * list screen and one detail screen for the three. Each universe reads the website's own records:
 *
 * - immobilier: `bien_immobilier` + `type_bien_immo` (snippet « IMMOBILIER – CORE CPT STABLE V6 »),
 *   fields `_locappci_bien_type|transaction|price|city`, plus any other `_locappci_bien_*` field the
 *   child theme adds (surface, pièces…), contact fields excepted.
 * - emploi: `offre_emploi` (or the other type names the site's « Offres emploi Light V3 » accepts),
 *   fields read in the same order as its « Fiche publique Offre d'emploi » (locappci_entreprise,
 *   entreprise, company, _company_name…).
 * - annonces: `locappci_annonce` + `locappci_annonce_cat` (« ANNONCES – CPT Annonces Événements CORE V1 »),
 *   fields `_locappci_annonce_type|city|location|event_date|event_time|organizer|price`.
 *
 * Only published records (the admin's « Valider » publishes them). Phone, WhatsApp and e-mail are
 * never returned: on the site, contacts go through LOCAPPCI or paid credit.
 */
final class Locappci_Listings {
	const MAX = 500;
	/** Never sent to the app, whatever the universe. */
	const CONTACT = '/(phone|tel|telephone|whatsapp|email|mail|contact|proprietaire_nom|owner)/';

	private static function config(): array {
		return [
			'immobilier' => [
				'types' => ['bien_immobilier'],
				'tax'   => ['type_bien_immo'],
				'web'   => '/immobilier/',
			],
			'emploi' => [
				'types' => ['locappci_offre_emploi', 'offre_emploi', 'locappci_job_offer', 'job_offer', 'job_listing', 'emploi'],
				'tax'   => ['locappci_emploi_cat', 'type_offre_emploi', 'job_listing_category', 'job_cat'],
				'web'   => '/offres-emploi/',
				'fallback' => 'offre_emploi', // the type locappci.fr uses (docs/SITE-MAP.md)
			],
			'annonces' => [
				'types' => ['locappci_annonce'],
				'tax'   => ['locappci_annonce_cat'],
				'web'   => '/annonces/',
			],
		];
	}

	// Emploi fields, in the order the site's job page reads them.
	const JOB = [
		'company'  => ['locappci_entreprise', 'entreprise', 'company', '_company_name', '_locappci_emploi_entreprise', '_locappci_company', '_job_company'],
		'city'     => ['locappci_ville', 'ville', 'city', '_job_location', '_locappci_emploi_ville', '_locappci_job_city', '_job_city'],
		'contract' => ['locappci_type_contrat', 'type_contrat', '_job_type', '_locappci_emploi_type_contrat', '_locappci_type_contrat', '_contract_type'],
		'salary'   => ['locappci_salaire', 'salaire', 'salary', '_job_salary', '_locappci_emploi_salaire', '_locappci_salary'],
		'deadline' => ['locappci_date_limite', 'date_limite', 'deadline', '_application_deadline', '_locappci_emploi_date_limite', '_locappci_deadline', '_job_deadline'],
		'profile'  => ['locappci_profil_recherche', 'profil_recherche', 'profil', 'profile'],
		'country'  => ['_locappci_emploi_pays', '_locappci_job_country', '_job_country'],
	];

	public static function universes(): array {
		return array_keys(self::config());
	}

	/** The post type this site uses for a universe (Emploi accepts several names), or ''. */
	private static function type(string $universe): string {
		foreach (self::config()[$universe]['types'] as $t) {
			if (post_type_exists($t)) {
				return $t;
			}
		}
		return '';
	}

	private static function tax(string $universe): string {
		foreach (self::config()[$universe]['tax'] as $t) {
			if (taxonomy_exists($t)) {
				return $t;
			}
		}
		return '';
	}

	private static function universe_of(int $id): string {
		$type = get_post_type($id);
		foreach (self::config() as $u => $c) {
			if (in_array($type, $c['types'], true)) {
				return $u;
			}
		}
		return '';
	}

	/** Missing snippet (test site, switched off): hidden copies so the queries answer (empty). */
	public static function register_fallback(): void {
		foreach (self::config() as $c) {
			$found = false;
			foreach ($c['types'] as $t) {
				$found = $found || post_type_exists($t);
			}
			if (!$found) {
				register_post_type($c['fallback'] ?? $c['types'][0], ['public' => false, 'show_ui' => false, 'supports' => ['title', 'editor', 'excerpt', 'thumbnail', 'author', 'custom-fields']]);
			}
			$tax_found = false;
			foreach ($c['tax'] as $t) {
				$tax_found = $tax_found || taxonomy_exists($t);
			}
			if (!$tax_found) {
				register_taxonomy($c['tax'][0], [$c['fallback'] ?? $c['types'][0]], ['public' => false, 'show_ui' => false, 'hierarchical' => true]);
			}
		}
	}

	// ---------------------------------------------------------------- routes

	private static function universe_param(WP_REST_Request $r): ?string {
		$u = (string) $r->get_param('universe');
		return in_array($u, self::universes(), true) ? $u : null;
	}

	public static function categories(WP_REST_Request $r): WP_REST_Response {
		$u = self::universe_param($r);
		if (!$u) {
			return Locappci_Errors::response('validation', 'Univers inconnu.');
		}
		$counts = [];
		$names = [];
		foreach (self::ids($u) as $id) {
			foreach (self::terms($u, $id) as $t) {
				$counts[$t->slug] = ($counts[$t->slug] ?? 0) + 1;
				$names[$t->slug] = html_entity_decode($t->name, ENT_QUOTES, 'UTF-8');
			}
		}
		$out = [];
		foreach ($counts as $slug => $n) {
			$out[] = ['id' => $slug, 'name' => $names[$slug], 'count' => $n];
		}
		usort($out, fn($a, $b) => strcasecmp(remove_accents($a['name']), remove_accents($b['name'])));
		return new WP_REST_Response($out, 200);
	}

	public static function list(WP_REST_Request $r): WP_REST_Response {
		$u = self::universe_param($r);
		if (!$u) {
			return Locappci_Errors::response('validation', 'Univers inconnu.');
		}
		$page = max(1, (int) ($r->get_param('page') ?: 1));
		$size = min(50, max(1, (int) ($r->get_param('page_size') ?: 20)));
		$ids = self::ids($u, sanitize_title((string) $r->get_param('category')), mb_substr(trim((string) wp_unslash((string) $r->get_param('search'))), 0, 80));
		$city = sanitize_title((string) $r->get_param('city'));
		if ($city !== '') {
			$local = $other = [];
			foreach ($ids as $id) {
				if (self::city_id($u, $id) === $city) {
					$local[] = $id;
				} else {
					$other[] = $id;
				}
			}
			$ids = array_merge($local, $other);
		}
		$total = count($ids);
		return new WP_REST_Response([
			'items'    => array_map(fn($id) => self::summary($u, $id), array_slice($ids, ($page - 1) * $size, $size)),
			'page'     => $page,
			'pageSize' => $size,
			'total'    => $total,
			'hasMore'  => $page * $size < $total,
		], 200);
	}

	public static function get(WP_REST_Request $r): WP_REST_Response {
		$id = (int) $r['id'];
		$u = $id > 0 ? self::universe_of($id) : '';
		if ($u === '' || get_post_status($id) !== 'publish') {
			return Locappci_Errors::response('not_found', "Cette annonce n'est plus disponible.");
		}
		return new WP_REST_Response(self::detail($u, $id), 200);
	}

	// ---------------------------------------------------------------- reading

	private static function ids(string $u, string $category = '', string $search = ''): array {
		$type = self::type($u);
		if ($type === '') {
			return [];
		}
		$args = ['post_type' => $type, 'post_status' => 'publish', 'posts_per_page' => self::MAX, 'fields' => 'ids',
			'orderby' => 'date', 'order' => 'DESC', 'no_found_rows' => true];
		$tax = self::tax($u);
		if ($category !== '' && $tax !== '') {
			$args['tax_query'] = [['taxonomy' => $tax, 'field' => 'slug', 'terms' => $category]];
		}
		if ($search !== '') {
			$args['s'] = $search;
		}
		return array_map('intval', get_posts($args));
	}

	/** @return WP_Term[] */
	private static function terms(string $u, int $id): array {
		$tax = self::tax($u);
		$t = $tax !== '' ? get_the_terms($id, $tax) : false;
		if (!is_array($t)) {
			return [];
		}
		usort($t, fn($a, $b) => strcasecmp(remove_accents($a->name), remove_accents($b->name)));
		return $t;
	}

	/** "à vendre" → "À vendre" (multibyte-safe ucfirst). */
	private static function capital(string $s): string {
		return function_exists('mb_strtoupper') ? mb_strtoupper(mb_substr($s, 0, 1)) . mb_substr($s, 1) : ucfirst($s);
	}

	/** First non-empty field among the keys, as text. */
	private static function first(int $id, array $keys): ?string {
		foreach ($keys as $k) {
			$v = get_post_meta($id, $k, true);
			if (is_scalar($v) && trim((string) $v) !== '') {
				return trim(html_entity_decode((string) $v, ENT_QUOTES, 'UTF-8'));
			}
		}
		return null;
	}

	/** "150000" → "150 000 FCFA"; text ("À discuter") kept as typed. */
	private static function money(?string $v): ?string {
		if ($v === null) {
			return null;
		}
		$digits = preg_replace('/[\s.\x{00A0}\x{202F}]/u', '', $v);
		return ctype_digit($digits) && (int) $digits > 0 ? number_format((int) $digits, 0, ',', ' ') . ' FCFA' : $v;
	}

	/** "2026-12-20" → "20/12/2026" (as the site shows it); anything else kept as typed. */
	private static function day(?string $v): ?string {
		if ($v === null) {
			return null;
		}
		$t = strtotime($v);
		return preg_match('/^\d{4}-\d{2}-\d{2}/', $v) && $t ? date_i18n('d/m/Y', $t) : $v;
	}

	private static function place(string $u, int $id): ?string {
		switch ($u) {
			case 'immobilier':
				return self::first($id, ['_locappci_bien_city']);
			case 'emploi':
				return self::first($id, self::JOB['city']);
			default:
				return self::first($id, ['_locappci_annonce_city', '_locappci_annonce_location']);
		}
	}

	private static function city_id(string $u, int $id): string {
		return Locappci_Catalogue::match_city((string) self::place($u, $id));
	}

	/** The short line under the name, the price, and the label on the card, per universe. */
	private static function lines(string $u, int $id): array {
		$terms = self::terms($u, $id);
		$cat = $terms ? html_entity_decode($terms[0]->name, ENT_QUOTES, 'UTF-8') : null;
		switch ($u) {
			case 'immobilier':
				$tx = self::first($id, ['_locappci_bien_transaction']);
				$type = self::first($id, ['_locappci_bien_type']) ?? $cat;
				return [
					'badge'     => $tx ? self::capital($tx) : null,
					'subtitle'  => $type,
					'priceText' => self::money(self::first($id, ['_locappci_bien_price'])),
				];
			case 'emploi':
				return [
					'badge'     => self::first($id, self::JOB['contract']) ?? $cat,
					'subtitle'  => self::first($id, self::JOB['company']),
					'priceText' => self::money(self::first($id, self::JOB['salary'])),
				];
			default:
				$date = self::day(self::first($id, ['_locappci_annonce_event_date']));
				$time = self::first($id, ['_locappci_annonce_event_time']);
				return [
					'badge'     => self::first($id, ['_locappci_annonce_type']) ?? $cat,
					'subtitle'  => $date ? trim($date . ($time ? ' à ' . $time : '')) : self::first($id, ['_locappci_annonce_organizer']),
					'priceText' => self::money(self::first($id, ['_locappci_annonce_price'])),
				];
		}
	}

	public static function summary(string $u, int $id): array {
		$terms = self::terms($u, $id);
		return array_merge([
			'id'           => (string) $id,
			'universe'     => $u,
			'name'         => html_entity_decode(get_the_title($id), ENT_QUOTES, 'UTF-8'),
			'coverUrl'     => get_the_post_thumbnail_url($id, 'medium_large') ?: null,
			'categoryId'   => $terms ? $terms[0]->slug : null,
			'cityId'       => self::city_id($u, $id),
			'place'        => self::place($u, $id),
		], self::lines($u, $id));
	}

	/** Label → value lines shown under « En bref », in the site's words. */
	private static function facts(string $u, int $id): array {
		$f = [];
		$add = function (string $label, ?string $value) use (&$f) {
			if ($value !== null && $value !== '') {
				$f[] = ['label' => $label, 'value' => $value];
			}
		};
		if ($u === 'immobilier') {
			$tx = self::first($id, ['_locappci_bien_transaction']);
			$add('Transaction', $tx ? self::capital($tx) : null);
			$add('Type de bien', self::first($id, ['_locappci_bien_type']));
			$add('Prix', self::money(self::first($id, ['_locappci_bien_price'])));
			$add('Ville / commune', self::first($id, ['_locappci_bien_city']));
			// Other property fields the site's theme saves (surface, pièces, chambres…), contacts excepted.
			$known = ['_locappci_bien_transaction', '_locappci_bien_type', '_locappci_bien_price', '_locappci_bien_city'];
			foreach (get_post_meta($id) as $key => $values) {
				if (strpos($key, '_locappci_bien_') !== 0 || in_array($key, $known, true) || preg_match(self::CONTACT, $key)) {
					continue;
				}
				$v = is_array($values) ? ($values[0] ?? '') : $values;
				if (is_scalar($v) && trim((string) $v) !== '' && !is_serialized($v) && strlen((string) $v) <= 120) {
					$add(self::capital(str_replace('_', ' ', substr($key, strlen('_locappci_bien_')))), trim((string) $v));
				}
			}
		} elseif ($u === 'emploi') {
			$add('Entreprise', self::first($id, self::JOB['company']));
			$add('Type de contrat', self::first($id, self::JOB['contract']));
			$add('Ville', self::first($id, self::JOB['city']));
			$add('Pays', self::first($id, self::JOB['country']));
			$add('Salaire', self::money(self::first($id, self::JOB['salary'])));
			$add('Date limite', self::day(self::first($id, self::JOB['deadline'])));
			$add('Catégorie', self::first($id, ['locappci_categorie_emploi']));
			$add('Expérience', self::first($id, ['locappci_experience']));
			$add('Niveau d’études', self::first($id, ['locappci_niveau_etude']));
			$add('Profil recherché', self::first($id, self::JOB['profile']));
		} else {
			$add('Type', self::first($id, ['_locappci_annonce_type']));
			$add('Date', self::day(self::first($id, ['_locappci_annonce_event_date'])));
			$add('Heure', self::first($id, ['_locappci_annonce_event_time']));
			$add('Ville', self::first($id, ['_locappci_annonce_city']));
			$add('Lieu', self::first($id, ['_locappci_annonce_location']));
			$add('Organisateur', self::first($id, ['_locappci_annonce_organizer']));
			$add('Prix', self::money(self::first($id, ['_locappci_annonce_price'])));
		}
		return $f;
	}

	public static function detail(string $u, int $id): array {
		$post = get_post($id);
		$description = Locappci_Catalogue::plain_text((string) $post->post_content);
		if ($description === '') {
			$description = Locappci_Catalogue::plain_text((string) $post->post_excerpt);
		}
		$cover = get_the_post_thumbnail_url($id, 'large');
		return array_merge(self::summary($u, $id), [
			'description' => $description,
			'images'      => $cover ? [$cover] : [],
			'categories'  => array_map(fn($t) => html_entity_decode($t->name, ENT_QUOTES, 'UTF-8'), self::terms($u, $id)),
			'facts'       => self::facts($u, $id),
			'webUrl'      => get_permalink($id) ?: home_url(self::config()[$u]['web']),
			'updatedAt'   => get_post_modified_time('Y-m-d\TH:i:s\Z', true, $id),
		]);
	}
}
