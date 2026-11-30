<?php
if (!defined('ABSPATH')) {
	exit;
}

/**
 * Services universe (0.15.0), read-only. Reads the website's own records, built by the
 * « LOCAPPCI – SERVICES – CPT Services officiel CORE V2 » snippet:
 * - content type `locappci_service`, categories `locappci_service_cat` (slug = category id);
 * - fields `_locappci_service_city|zone|price|availability` (free text typed by the prestataire);
 * - provider = the post author; logo = user meta `_locappci_prestataire_logo_id`, else the service photo.
 *
 * Same rule as the site's catalogue (« Catalogue public officiel V5 »): only published services
 * (« Valider » in the admin sets `publish`). Services the admin marks « Suspendu »
 * (`_locappci_service_status = paused`) are also left out.
 *
 * Contacts (`_locappci_service_phone|whatsapp|email`) are never returned: on the site they are
 * unlocked with wallet credit (« Contact crédit fiche service », 500 FCFA for 7 days).
 */
final class Locappci_Services {
	const TYPE = 'locappci_service';
	const TAX = 'locappci_service_cat';
	const MAX = 500; // safety cap for one listing

	/**
	 * The site's snippet registers the type and categories at init (priority 0). If it is missing
	 * (test site, snippet switched off), register hidden copies so the queries still work.
	 */
	public static function register_fallback(): void {
		if (!post_type_exists(self::TYPE)) {
			register_post_type(self::TYPE, ['public' => false, 'show_ui' => false, 'supports' => ['title', 'editor', 'excerpt', 'thumbnail', 'author', 'custom-fields']]);
		}
		if (!taxonomy_exists(self::TAX)) {
			register_taxonomy(self::TAX, [self::TYPE], ['public' => false, 'show_ui' => false, 'hierarchical' => true]);
		}
	}

	// ---------------------------------------------------------------- routes

	public static function categories(): WP_REST_Response {
		$counts = [];
		foreach (self::shown_ids() as $id) {
			foreach (self::terms($id) as $t) {
				$counts[$t->slug] = ($counts[$t->slug] ?? 0) + 1;
			}
		}
		$terms = get_terms(['taxonomy' => self::TAX, 'hide_empty' => false, 'orderby' => 'name', 'order' => 'ASC']);
		$out = [];
		foreach (is_array($terms) ? $terms : [] as $t) {
			if (!empty($counts[$t->slug])) {
				$out[] = ['id' => $t->slug, 'name' => html_entity_decode($t->name, ENT_QUOTES, 'UTF-8'), 'count' => $counts[$t->slug]];
			}
		}
		// Alphabetical whatever the accents (« Électricité » with the E's).
		usort($out, fn($a, $b) => strcasecmp(remove_accents($a['name']), remove_accents($b['name'])));
		return new WP_REST_Response($out, 200);
	}

	public static function list(WP_REST_Request $r): WP_REST_Response {
		$page = max(1, (int) ($r->get_param('page') ?: 1));
		$size = min(50, max(1, (int) ($r->get_param('page_size') ?: 20)));
		$category = sanitize_title((string) $r->get_param('category'));
		$search = trim((string) wp_unslash((string) $r->get_param('search')));
		$city = sanitize_title((string) $r->get_param('city'));

		$ids = self::shown_ids($category, mb_substr($search, 0, 80));
		// « Plus proches »: services in the chosen commune first, newest first inside each group (stable sort).
		if ($city !== '') {
			$local = $other = [];
			foreach ($ids as $id) {
				if (self::city_id($id) === $city) {
					$local[] = $id;
				} else {
					$other[] = $id;
				}
			}
			$ids = array_merge($local, $other);
		}
		$total = count($ids);
		$items = array_map([self::class, 'summary'], array_slice($ids, ($page - 1) * $size, $size));
		return new WP_REST_Response([
			'items'    => $items,
			'page'     => $page,
			'pageSize' => $size,
			'total'    => $total,
			'hasMore'  => $page * $size < $total,
		], 200);
	}

	public static function get(WP_REST_Request $r): WP_REST_Response {
		$id = (int) $r['id'];
		if (!self::is_shown($id)) {
			return Locappci_Errors::response('not_found', "Ce service n'est plus disponible.");
		}
		return new WP_REST_Response(self::detail($id), 200);
	}

	// ---------------------------------------------------------------- reading

	/** Ids of the services the public catalogue shows, newest first. */
	public static function shown_ids(string $category = '', string $search = ''): array {
		$args = [
			'post_type'      => self::TYPE,
			'post_status'    => 'publish',
			'posts_per_page' => self::MAX,
			'fields'         => 'ids',
			'orderby'        => 'date',
			'order'          => 'DESC',
			'no_found_rows'  => true,
			'meta_query'     => [
				'relation' => 'OR',
				['key' => '_locappci_service_status', 'compare' => 'NOT EXISTS'],
				['key' => '_locappci_service_status', 'value' => 'paused', 'compare' => '!='],
			],
		];
		if ($category !== '') {
			$args['tax_query'] = [['taxonomy' => self::TAX, 'field' => 'slug', 'terms' => $category, 'include_children' => true]];
		}
		if ($search !== '') {
			$args['s'] = $search;
		}
		return array_map('intval', get_posts($args));
	}

	public static function is_shown(int $id): bool {
		return $id > 0
			&& get_post_type($id) === self::TYPE
			&& get_post_status($id) === 'publish'
			&& get_post_meta($id, '_locappci_service_status', true) !== 'paused';
	}

	/** @return WP_Term[] */
	private static function terms(int $id): array {
		$t = get_the_terms($id, self::TAX);
		if (!is_array($t)) {
			return [];
		}
		// Same order everywhere, whatever the accents: the first one is the service's main category.
		usort($t, fn($a, $b) => strcasecmp(remove_accents($a->name), remove_accents($b->name)));
		return $t;
	}

	private static function text(int $id, string $key): ?string {
		$v = trim(html_entity_decode((string) get_post_meta($id, $key, true), ENT_QUOTES, 'UTF-8'));
		return $v !== '' ? $v : null;
	}

	/** The prestataire typed a town ("Cocody, Riviera 2"): the known commune id, or ''. */
	private static function city_id(int $id): string {
		return Locappci_Catalogue::match_city((string) get_post_meta($id, '_locappci_service_city', true));
	}

	private static function provider(int $id): array {
		$author = (int) get_post_field('post_author', $id);
		$user = $author ? get_userdata($author) : null;
		$name = $user && $user->display_name !== '' ? $user->display_name : 'Prestataire LOCAPPCI';
		$logo = null;
		$logo_id = $author ? (int) get_user_meta($author, '_locappci_prestataire_logo_id', true) : 0;
		if ($logo_id) {
			$logo = wp_get_attachment_image_url($logo_id, 'thumbnail') ?: null;
		}
		return ['name' => html_entity_decode($name, ENT_QUOTES, 'UTF-8'), 'logoUrl' => $logo];
	}

	public static function summary(int $id): array {
		$terms = self::terms($id);
		$provider = self::provider($id);
		return [
			'id'           => (string) $id,
			'name'         => html_entity_decode(get_the_title($id), ENT_QUOTES, 'UTF-8'),
			'coverUrl'     => get_the_post_thumbnail_url($id, 'medium_large') ?: null,
			'categoryId'   => $terms ? $terms[0]->slug : null,
			'categoryName' => $terms ? html_entity_decode($terms[0]->name, ENT_QUOTES, 'UTF-8') : null,
			'cityId'       => self::city_id($id),
			'place'        => self::text($id, '_locappci_service_city'),
			// Free text on the site ("Prix à discuter", "À partir de 10 000 FCFA"): shown as typed.
			'priceText'    => self::text($id, '_locappci_service_price'),
			'providerName' => $provider['name'],
		];
	}

	public static function detail(int $id): array {
		$post = get_post($id);
		$description = Locappci_Catalogue::plain_text((string) $post->post_content);
		if ($description === '') {
			$description = Locappci_Catalogue::plain_text((string) $post->post_excerpt);
		}
		$cover = get_the_post_thumbnail_url($id, 'large');
		$provider = self::provider($id);
		return array_merge(self::summary($id), [
			'description'     => $description,
			'images'          => $cover ? [$cover] : [],
			'categories'      => array_map(fn($t) => html_entity_decode($t->name, ENT_QUOTES, 'UTF-8'), self::terms($id)),
			'zone'            => self::text($id, '_locappci_service_zone'),
			'availability'    => self::text($id, '_locappci_service_availability'),
			'providerLogoUrl' => $provider['logoUrl'],
			'webUrl'          => get_permalink($id) ?: home_url('/nos-services/'),
			'updatedAt'       => get_post_modified_time('Y-m-d\TH:i:s\Z', true, $id),
		]);
	}
}
