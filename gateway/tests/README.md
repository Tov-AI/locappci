# Gateway tests

End-to-end test of the **LOCAPPCI API** plugin with the **app's own HTTP client** (`src/api/http.ts`),
on a local WordPress + WooCommerce (SQLite, no MySQL needed). It checks every endpoint against
the shapes in `src/api/contract.ts`.

What it covers: cities, categories (universe per category), product list (universe, category with
sub-categories, search, price range, sorts, "nearest" pagination across local and other shops, ids,
hidden products, products waiting for validation or masked, old products without approval fields), product detail (sale and rental), shops (WCFM-style settings, WhatsApp numbers),
live stock check, whole-cart check (ok, not enough stock, sold out, gone, rental dates).

## Run it

Needs PHP 8 with `pdo_sqlite`, Node 20+, git.

1. WordPress 6.8 + the SQLite drop-in (`WordPress/sqlite-database-integration` v2.2) + WooCommerce 9.9
   (`woocommerce.zip` from the GitHub release), installed with WP-CLI.
2. `fake-rnb.php` → `wp-content/mu-plugins/` (stands in for the paid rental plugin: product type `redq_rental`).
3. Link `gateway/locappci-api` into `wp-content/plugins/`, activate it, set the timezone to `Africa/Abidjan`,
   pretty permalinks (`/%postname%/`).
4. `wp eval-file seed.php` (shops, approved products, 1 hidden, 1 song to download, and products that are not approved). It prints the product ids.
5. Serve: `php -S 127.0.0.1:8098 -t <site> router.php` (put `router.php` next to the `site/` folder).
6. Compile the app's client: `tsc` on `src/api/http.ts` to CommonJS (paths `@/*` → `src/*`), output in `OUT_DIR`.
7. `OUT_DIR=… API_URL=http://127.0.0.1:8098/wp-json/locappci/ SEED_IDS='<json printed by seed.php>' node contract.test.js`
   → `ALL GATEWAY CONTRACT TESTS PASSED`.

## Speed check (do this when a product query changes)

The seed is tiny, so a slow query still passes. Before shipping a change to a product query, add ~150 products with
~70 extra fields each (`add_post_meta`) and time `Locappci_Catalogue::list()` and the admin page with `wp eval`.
Both should answer in well under a second (0.2.2 took 24 s here and hung on the live site).

## Orders, paid contacts, sellers (0.10.0 – 0.12.0)

After `reset.sh` (fresh install + seed, prints the ids) and the server:

```
wp option update locappci_transfer_number 2250700000099
wp option update locappci_contact_fee 2000
wp option update locappci_commission_rate 10
SEED_IDS='…' node orders.test.js        # order, idempotency, reference, contact unlock → PART 1 OK
# the team validates: wp eval 'foreach ([<order>, <unlock>] as $i) { $o = wc_get_order($i); $o->set_status("processing"); $o->save(); }'
node orders-paid.test.js                # « payée », seller WhatsApp visible → PART 2 OK
node sellers.test.js 1                  # « Devenir vendeur »: request, checks, correction → SELLERS PART 1 OK
# the owner validates in section 9 (or Locappci_Sellers::decide() with a nonce), then:
node sellers.test.js approved           # SELLERS PART approved OK
SEED_IDS='…' wp eval-file shops-internal.php   # how the seller's WhatsApp is found (hidden from the public API since 0.10.0)
```

`WP_DIR=<folder with wp-cli.phar and site/> ./seller-flow.sh` runs the whole seller path (0.12.0 + 0.13.0): sign-up, approval,
« Mes articles » (checks, photos, not public before validation, price change stays online, name change goes back for
checking, hide, someone else's article refused).

Owner's dashboard (0.14.0): after `reset.sh`, the three options, `orders.test.js` and `sellers.test.js 1`, run
`wp user meta update <id of uk@example.com> _locappci_app_manager 1` then `node manager.test.js` → `MANAGER OK`.

## Services (0.15.0)

After `reset.sh` and the server: `wp eval-file services-seed.php` (prints the ids), then
`SERVICE_IDS='<json>' node services.test.js` → `SERVICES OK`. Checks: published only, « Suspendu » left out, categories with
counts, search, commune first, pages, plain-text description, and that no prestataire contact appears in any answer.

`SERVICE_IDS='<json>' node service-requests.test.js` → `SERVICE REQUESTS OK` (0.16.0: signed in only, checks, idempotency, the record written exactly like the site's form).

## Immobilier, Emploi, Annonces (0.17.0)

`wp eval-file listings-seed.php` (prints the ids), then `LISTING_IDS='<json>' node listings.test.js` → `LISTINGS OK`.

## Publier (0.18.0)

After the steps above (the test account comes from `service-requests.test.js`): `wp option update locappci_transfer_number 2250700000099`, then `node publish.test.js` → `PUBLISH OK` (property and event pending with the site's fields; job paid by transfer → published when the order is « En cours »; job with a credit → published, credit used).
