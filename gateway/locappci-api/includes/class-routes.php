<?php
if (!defined('ABSPATH')) {
	exit;
}

/**
 * REST routes under /wp-json/locappci/v1. Read-only except customer accounts (class-accounts.php) and rental requests (class-rental-requests.php). Delivery options: class-delivery.php. Orders (writes WooCommerce orders): class-orders.php. Reports: class-reports.php.
 * The app's base URL is https://<site>/wp-json/locappci (it adds /v1/...).
 */
final class Locappci_Routes {
	const NS = 'locappci/v1';

	public static function register(): void {
		$public = '__return_true'; // Same data as the public shop pages.

		register_rest_route(self::NS, '/health', ['methods' => 'GET', 'callback' => [self::class, 'health'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/cities', ['methods' => 'GET', 'callback' => [self::class, 'cities'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/categories', ['methods' => 'GET', 'callback' => [self::class, 'categories'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/products', ['methods' => 'GET', 'callback' => [self::class, 'products'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/products/(?P<id>\d+)', ['methods' => 'GET', 'callback' => [self::class, 'product'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/products/(?P<id>\d+)/stock', ['methods' => 'GET', 'callback' => [self::class, 'stock'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/shops/(?P<id>\d+)', ['methods' => 'GET', 'callback' => [self::class, 'shop'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/cart/check', ['methods' => 'POST', 'callback' => [self::class, 'cart_check'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/config', ['methods' => 'GET', 'callback' => [self::class, 'config'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/delivery-options', ['methods' => 'GET', 'callback' => ['Locappci_Delivery', 'options'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/orders', ['methods' => 'POST', 'callback' => ['Locappci_Orders', 'create'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/orders/(?P<id>\d+-wc_order_[A-Za-z0-9]+)', ['methods' => 'GET', 'callback' => ['Locappci_Orders', 'get'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/orders/(?P<id>\d+-wc_order_[A-Za-z0-9]+)/payment-reference', ['methods' => 'POST', 'callback' => ['Locappci_Orders', 'payment_reference'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/products/(?P<id>\d+)/reports', ['methods' => 'POST', 'callback' => ['Locappci_Reports', 'send'], 'permission_callback' => $public]);
		$unlock = '/contact-unlocks/(?P<id>\d+-wc_order_[A-Za-z0-9]+)';
		register_rest_route(self::NS, '/contact-unlocks', ['methods' => 'POST', 'callback' => ['Locappci_Contacts', 'create'], 'permission_callback' => $public]);
		register_rest_route(self::NS, $unlock, ['methods' => 'GET', 'callback' => ['Locappci_Contacts', 'get'], 'permission_callback' => $public]);
		register_rest_route(self::NS, $unlock . '/payment-reference', ['methods' => 'POST', 'callback' => ['Locappci_Contacts', 'payment_reference'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/seller-application', [
			['methods' => 'GET', 'callback' => ['Locappci_Sellers', 'get'], 'permission_callback' => $public],
			['methods' => 'POST', 'callback' => ['Locappci_Sellers', 'submit'], 'permission_callback' => $public],
		]);
		register_rest_route(self::NS, '/seller/products', [
			['methods' => 'GET', 'callback' => ['Locappci_Seller_Products', 'list'], 'permission_callback' => $public],
			['methods' => 'POST', 'callback' => ['Locappci_Seller_Products', 'create'], 'permission_callback' => $public],
		]);
		register_rest_route(self::NS, '/seller/products/(?P<id>\d+)', ['methods' => 'POST', 'callback' => ['Locappci_Seller_Products', 'update'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/manager/dashboard', ['methods' => 'GET', 'callback' => ['Locappci_Manager', 'dashboard'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/manager/queue', ['methods' => 'GET', 'callback' => ['Locappci_Manager', 'queue'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/manager/payments/(?P<id>\d+)', ['methods' => 'POST', 'callback' => ['Locappci_Manager', 'payment'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/manager/sellers/(?P<id>\d+)', ['methods' => 'POST', 'callback' => ['Locappci_Manager', 'seller'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/manager/sellers/(?P<id>\d+)/photo', ['methods' => 'GET', 'callback' => ['Locappci_Manager', 'seller_photo'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/manager/articles/(?P<id>\d+)', ['methods' => 'POST', 'callback' => ['Locappci_Manager', 'article'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/services', ['methods' => 'GET', 'callback' => ['Locappci_Services', 'list'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/services/(?P<id>\d+)', ['methods' => 'GET', 'callback' => ['Locappci_Services', 'get'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/service-requests', ['methods' => 'POST', 'callback' => ['Locappci_Service_Requests', 'send'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/listings', ['methods' => 'GET', 'callback' => ['Locappci_Listings', 'list'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/listings/(?P<id>\d+)', ['methods' => 'GET', 'callback' => ['Locappci_Listings', 'get'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/listing-categories', ['methods' => 'GET', 'callback' => ['Locappci_Listings', 'categories'], 'permission_callback' => $public]);
		foreach (['immobilier', 'annonces', 'emploi'] as $u) {
			register_rest_route(self::NS, '/publish/' . $u, ['methods' => 'POST', 'callback' => ['Locappci_Publish', $u], 'permission_callback' => $public]);
		}
		register_rest_route(self::NS, '/publish/emploi/rights', ['methods' => 'GET', 'callback' => ['Locappci_Publish', 'job_rights_route'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/publish/payments/(?P<id>\d+)/payment-reference', ['methods' => 'POST', 'callback' => ['Locappci_Publish', 'payment_reference'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/publish/mine', ['methods' => 'GET', 'callback' => ['Locappci_Publish', 'mine'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/service-categories', ['methods' => 'GET', 'callback' => ['Locappci_Services', 'categories'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/rental-requests', ['methods' => 'POST', 'callback' => ['Locappci_Rental_Requests', 'send'], 'permission_callback' => $public]);

		// Accounts. "Public" here means "no WordPress cookie": each callback checks the password or the app session itself.
		register_rest_route(self::NS, '/session', ['methods' => 'POST', 'callback' => ['Locappci_Accounts', 'login'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/session/logout', ['methods' => 'POST', 'callback' => ['Locappci_Accounts', 'logout'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/account', ['methods' => 'GET', 'callback' => ['Locappci_Accounts', 'me'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/accounts', ['methods' => 'POST', 'callback' => ['Locappci_Accounts', 'signup'], 'permission_callback' => $public]);
		register_rest_route(self::NS, '/accounts/delete', ['methods' => 'POST', 'callback' => ['Locappci_Accounts', 'delete'], 'permission_callback' => $public]);
	}

	/** Settings LOCAPPCI changes in Outils → LOCAPPCI API, read by the app (WhatsApp number). */
	public static function config(): WP_REST_Response {
		$wa = preg_replace('/\D+/', '', (string) get_option('locappci_whatsapp', Locappci_Admin::DEFAULT_WHATSAPP));
		$fee = Locappci_Marketplace::contact_fee();
		return Locappci_Errors::no_cache(new WP_REST_Response([
			'whatsapp'   => $wa !== '' ? $wa : null,
			'contactFee' => $fee > 0 ? $fee : null,
		], 200));
	}

	/** Quick check that the plugin answers and which plugins it found. */
	public static function health(): WP_REST_Response {
		return Locappci_Errors::no_cache(new WP_REST_Response([
			'ok'      => function_exists('wc_get_product'),
			'version' => LOCAPPCI_API_VERSION,
			'plugins' => [
				'woocommerce' => defined('WC_VERSION') ? WC_VERSION : null,
				'wcfm'        => function_exists('wcfm_get_vendor_id_by_post'),
				'rental'      => class_exists('RedQ_Rental_And_Bookings') || post_type_exists('inventory') || term_exists('redq_rental', 'product_type') !== null,
				'accounts'    => true,
				'rentalRequests' => true,
				'delivery'    => true,
				'reports'     => true,
				'sellers'     => true,
				'services'    => true,
				'serviceRequests' => true,
				'listings'    => Locappci_Listings::universes(),
				'publish'     => true,
				'contacts'    => Locappci_Marketplace::contact_fee() > 0 && Locappci_Orders::transfer_to() !== null,
				'orders'      => Locappci_Orders::transfer_to() !== null, // false until the transfer number is set (section 5)
				'jwt'         => defined('SIMPLE_JWT_LOGIN_PLUGIN_PATH') || class_exists('SimpleJWTLogin\\Modules\\SimpleJWTLoginSettings'),
			],
		], 200));
	}

	public static function cities(): WP_REST_Response {
		return new WP_REST_Response(Locappci_Catalogue::cities(), 200);
	}

	public static function categories(WP_REST_Request $r): WP_REST_Response {
		$u = $r->get_param('universe');
		$u = in_array($u, ['vente', 'location'], true) ? $u : null;
		return new WP_REST_Response(Locappci_Catalogue::categories($u), 200);
	}

	public static function products(WP_REST_Request $r): WP_REST_Response {
		if (!function_exists('wc_get_product')) {
			return Locappci_Errors::response('unavailable', 'La boutique est momentanément indisponible.');
		}
		$q = [];
		foreach (['universe', 'city', 'category', 'search', 'min_price', 'max_price', 'sort', 'page', 'page_size', 'ids'] as $k) {
			$v = $r->get_param($k);
			if ($v !== null && $v !== '') {
				$q[$k] = is_string($v) ? wp_unslash($v) : $v;
			}
		}
		return new WP_REST_Response(Locappci_Catalogue::list($q), 200);
	}

	private static function published_product(int $id): ?WC_Product {
		$p = wc_get_product($id);
		return ($p && Locappci_Catalogue::is_shown($p)) ? $p : null;
	}

	public static function product(WP_REST_Request $r): WP_REST_Response {
		$p = self::published_product((int) $r['id']);
		return $p ? new WP_REST_Response(Locappci_Catalogue::detail($p), 200) : Locappci_Errors::not_found();
	}

	public static function shop(WP_REST_Request $r): WP_REST_Response {
		// Seller contacts are paid (client): never in the public shop.
		$shop = Locappci_Marketplace::public_shop(Locappci_Catalogue::shop((int) $r['id']));
		return $shop ? new WP_REST_Response($shop, 200) : Locappci_Errors::response('not_found', "Cette boutique n'existe plus.");
	}

	/** Live stock and price before "Ajouter au panier". Never cached. */
	public static function stock(WP_REST_Request $r): WP_REST_Response {
		$p = self::published_product((int) $r['id']);
		if (!$p) {
			return Locappci_Errors::not_found();
		}
		$shown = (int) $r->get_param('shown_price');
		$rental = Locappci_Catalogue::is_rental($p);
		$price = $rental ? Locappci_Catalogue::rental_fields($p)['pricePerDay'] : Locappci_Catalogue::price($p);
		$status = $rental ? 'in_stock' : Locappci_Catalogue::stock($p)['status'];
		return Locappci_Errors::no_cache(new WP_REST_Response([
			'productId'    => (string) $p->get_id(),
			'available'    => $status !== 'out_of_stock',
			'status'       => $status,
			'price'        => $price,
			'priceChanged' => $price !== $shown,
		], 200));
	}

	/** Whole cart before payment (sale products only), one result per line, same order. */
	public static function cart_check(WP_REST_Request $r): WP_REST_Response {
		$lines = $r->get_json_params()['lines'] ?? null;
		if (!is_array($lines) || count($lines) > 100) {
			return Locappci_Errors::response('validation', 'Panier invalide.');
		}
		$results = [];
		foreach ($lines as $line) {
			$results[] = self::check_line(is_array($line) ? $line : []);
		}
		return Locappci_Errors::no_cache(new WP_REST_Response(['lines' => $results], 200));
	}

	/** Also used by POST /v1/orders (class-orders.php), so both checks always agree. */
	public static function check_line(array $line): array {
		$id = (string) ($line['productId'] ?? '');
		$p = ctype_digit($id) ? self::published_product((int) $id) : null;
		if (!$p) {
			return ['productId' => $id, 'ok' => false, 'problem' => 'gone', 'price' => 0, 'priceChanged' => false];
		}

		if (Locappci_Catalogue::is_rental($p)) {
			// Rentals are requested, never bought (same as on the website).
			return ['productId' => $id, 'ok' => false, 'problem' => 'gone', 'price' => 0, 'priceChanged' => false];
		}

		$qty = (int) ($line['quantity'] ?? 0);
		$price = Locappci_Catalogue::price($p);
		$stock = Locappci_Catalogue::stock($p);
		$base = [
			'productId'    => $id,
			'price'        => $price,
			'priceChanged' => $price !== (int) ($line['shownPrice'] ?? -1),
			'maxQuantity'  => $stock['quantity'],
		];
		if ($qty < 1) {
			return $base + ['ok' => false, 'problem' => 'not_enough_stock'];
		}
		if ($stock['status'] === 'out_of_stock') {
			return array_merge($base, ['ok' => false, 'problem' => 'out_of_stock', 'maxQuantity' => 0]);
		}
		if ($stock['quantity'] !== null && $qty > $stock['quantity']) {
			return $base + ['ok' => false, 'problem' => 'not_enough_stock'];
		}
		return $base + ['ok' => true];
	}
}
