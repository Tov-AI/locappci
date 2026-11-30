# Gateway API — v1

What the gateway must return so the app works unchanged when we switch from mock data to real data.
The source of truth is `src/api/contract.ts`; this page explains it for whoever builds the gateway.

## Basics

- **Base URL:** set in the app with `EXPO_PUBLIC_API_URL`. The gateway is the WordPress plugin in `gateway/locappci-api`, so the value is `https://locappci.fr/wp-json/locappci` (the app adds `/v1/…`). With no value, the app uses the mock in `src/api/mock/`.
- **Implementation status:** plugin 0.7.0 implements `health`, `config`, `cities`, `categories`, `products` (list, `ids`, detail, `stock`), `shops`, `cart/check` and **accounts** (`session`, `session/logout`, `account`, `accounts`, `accounts/delete`). **`rental-requests`** (signed in; writes the website's own `locappci_loc_req` records). **`delivery-options`** (0.6.0). **`orders`**, **`orders/{id}`**, **`orders/{id}/payment-reference`** (0.7.0, real WooCommerce orders). **`products/{id}/reports`** (0.8.0). **0.10.0 marketplace rules** (see below).
- **Format:** JSON, UTF-8. Field names in camelCase, exactly as in `contract.ts`.
- **Money:** whole FCFA as integers (`18500`, never `"18 500"` or `18500.00`).
- **Dates:** ISO 8601 UTC strings.
- **Language:** the app sends `Accept-Language: fr`. Error messages must be French and safe to show to users.
- **Errors:** non-2xx status with body `{ "code": "...", "message": "..." }`. Codes: `not_found` (404), `validation` (400), `unauthorized` (401), `unavailable` (503), `server_error` (500), `cart_changed` (409), `rate_limited` (429).
- **Signed-in calls** send the session token in the header **`X-Locappci-Token`** (not `Authorization`: the site's Simple JWT Login plugin reads that header and would reject our token).
- **Speed:** lists use `ProductSummary` (small) so they load fast on mobile data. Full `Product` only on the detail endpoint.
- **Keys:** WooCommerce keys stay on the gateway. The app never sees them.

## Endpoints

| Method | Path | Query parameters | Returns |
| --- | --- | --- | --- |
| GET | `/v1/cities` | — | `City[]` |
| GET | `/v1/categories` | `universe` = `vente` \| `location` (optional) | `Category[]` |
| GET | `/v1/products` | `universe`, `city`, `category`, `search`, `min_price`, `max_price`, `sort` = `nearest` \| `price_asc` \| `newest`, `page` (from 1), `page_size` (default 20) | `Page<ProductSummary>` |
| GET | `/v1/products/{id}` | — | `Product` (sale or rental, told apart by `universe`) |
| GET | `/v1/shops/{id}` | — | `Shop` |
| GET | `/v1/products/{id}/stock` | `shown_price` (the price the app displayed) | `StockCheck` |
| GET | `/v1/config` | — | `AppConfig` (`whatsapp`: LOCAPPCI WhatsApp, set in Outils → LOCAPPCI API) |
| POST | `/v1/rental-requests` | — · JSON body `RentalRequestSend` (needs a signed-in account) | `RentalRequestReceipt` |
| POST | `/v1/cart/check` | — · JSON body `{ "lines": CartCheckLine[] }` | `CartCheck` |
| GET | `/v1/delivery-options` | `shops` (comma-separated shop ids), `city` (delivery commune) | `ShopDelivery[]` |
| POST | `/v1/orders/{id}/payment-reference` | — · JSON body `{ "reference" }` | `Order` (status `awaiting_confirmation`) |
| POST | `/v1/orders` | — · JSON body `OrderRequest` | `Order` |
| GET | `/v1/orders/{id}` | — | `Order` |
| POST | `/v1/session` | — · JSON body `LoginRequest`: `{ "identifier", "password" }` (`identifier` = phone or e-mail) | `Session`: `{ "account": Account, "token" }` |
| POST | `/v1/session/logout` | — · signed in | `204 No Content` (ends this phone's session only) |
| GET | `/v1/account` | — · signed in | `Account`: `{ "name", "phone", "email" }` (`401` when the session is over) |
| POST | `/v1/accounts` | — · JSON body `AccountRequest`: `{ "name", "phone", "password", "email"?, "orderId"? }` (password min 8 characters) | `201` `Session` |
| POST | `/v1/accounts/delete` | — · signed in · JSON body `{ "password" }` | `204 No Content` |
| POST | `/v1/products/{id}/reports` | — · JSON body `ProductReport`: `{ "reason": "scam" \| "forbidden" \| "wrong_info" \| "other", "details"?: string (max 500) }` | `204 No Content` |

### Behaviour the app relies on

- **Search** ignores accents and case: `electrogene` must find "Groupe électrogène".
- **`sort=nearest` with `city`**: items in that commune first, then the rest.
- **`category`** matches the category and its sub-categories.
- **Stock check** is never cached by the gateway. `priceChanged` is `true` when the current price differs from `shown_price`.
- **Pagination:** `hasMore` is `true` when another page exists; the app loads it on scroll.
- **Reports** ("Signaler cette annonce") are forwarded to the LOCAPPCI team, for example by email to the site admin. Return `404 not_found` if the product no longer exists, `400 validation` for an unknown reason, `details` over 500 characters, or `other` without details. Since 0.8.0: e-mailed to the address in Outils → LOCAPPCI API section 6 (default: the site's admin e-mail) and listed there (100 latest); 5 per hour per network (`429 rate_limited`). The product is never changed automatically.
- **Rentals work by request, like on locappci.fr** (Feature 14): nothing is booked or paid in the app. Rental items are the products in the site's `location` category (or a rental product type). `pricePerDay` is `0` when the price is on request ("Prix à confirmer"); `deposit`, `condition`, `delivery` and the item's commune come from the site's `_locappci_location_*` fields.
- **Rental requests**: one request per item, sent to that item's loueur (site record `locappci_loc_req`, status `new` → `processing` → `done` / `archived`). Idempotent on `idempotencyKey` for one day (the same key returns the first receipt and creates nothing). The whole list is checked before anything is written. At most 30 items per request and 10 requests per hour per customer (`429 rate_limited`). The loueur is not e-mailed, as on the website: he sees the request on his « Mes demandes location » page. `400 validation` (French message) for a past `startDate`, `days` outside `minDays`–`maxDays`, a quantity outside 1–10 000, an unknown commune, a bad phone or a message over 500 characters. Items no longer offered are returned in `skipped`. Needs a signed-in account (`401 unauthorized` otherwise), like the website; without an account the app sends the list to the LOCAPPCI WhatsApp.
- **Rental dates** are calendar days in Côte d'Ivoire time (GMT). A rental of `days` days starting `startDate` covers `startDate` … `startDate + days − 1`.
- **Cart check** (before payment, one request for the whole cart, sale products only): one result per line, same order. `ok` is `false` with a `problem`: `gone` (also for a rental item: rentals are never bought), `out_of_stock` or `not_enough_stock` (with `maxQuantity`). A price change alone keeps `ok: true` with `priceChanged: true`; the app shows the new price and asks the person to confirm. Never cached.
- **Orders are idempotent**: the same `idempotencyKey` must return the same order, never a second one (double tap, lost connection, retry after a refused payment). After `payment_failed`, a retry with the same key puts the order back to `pending_payment` (the payment method may change).
- **`POST /v1/orders`** re-checks stock and prices; if anything changed it returns `409` with code `cart_changed` and creates nothing. It validates the phone (Ivorian, or another country with its code, same rule as accounts), one delivery choice per shop (priced again by the gateway, never taken from the phone), and an address when any choice is home delivery.
- **Statuses**: cash → `confirmed` at once; Wave / Orange Money → `pending_payment` with a `paymentUrl` to open, then `paid` or `payment_failed` once the provider tells the gateway (Feature 15). The app reads the result with `GET /v1/orders/{id}`.
- **`Order.shops`** tells each shop's items and delivery choice; **`Order.step`** (`confirmed` → `preparing` → `delivered`) drives "Suivi". The gateway maps WooCommerce statuses to these steps.
- **Accounts are the website's accounts** (WordPress users). `POST /v1/accounts` creates a `customer` with the name, a phone (also the login name: the 10 local digits for an Ivorian number, the full digits otherwise) and the password; the e-mail is optional. `400 validation` if the phone or the e-mail already has an account. `orderId` (account offered after an order) is accepted and will link the order once orders exist.
- **Phone numbers** are digits with the country code and no `+`: Ivorian (`2250700000000`) or from another country (`447700900123`, 8 to 15 digits). People abroad type `+` or `00` and the country code; a number without it is read as Ivorian (app: `src/utils/phone.ts`; gateway: `Locappci_Accounts::phone()`).
- **Login** accepts a phone number typed any way (`07 08 09 10 11`, `+225…`, `00225…`) or an e-mail. It matches `billing_phone`; when two accounts share a number, only the e-mail works. **Administrators and shop managers cannot sign in through the app.**
- **Sessions**: the token is `userId.secret`; only a SHA-256 hash of the secret is stored (user meta `_locappci_app_tokens`). A session ends 90 days after its last use, on sign-out, when the password changes, or when a sixth phone signs in (the oldest ends). The app keeps the token in the phone's secure storage (`expo-secure-store`) and never stores the password.
- **`GET /v1/products?ids=a,b,c`** returns only those products, in that order (favourites). Unknown ids are skipped.
- **Login errors** use one message for "unknown account" and "wrong password" (`401 unauthorized`), so nobody can test which numbers have an account. After 5 wrong passwords for one identifier (or 30 from one address) in 15 minutes: `429 rate_limited`. Account creation: 5 per hour per address.
- **Account deletion** (required by Apple and Google): removes the WordPress customer and personal data; orders already placed stay with the shops for delivery and invoices. It needs the session **and** the password again. Seller, loueur and agency accounts are refused (`400 validation`): their shop depends on the account, the team removes those.
- **Orders in WooCommerce (0.7.0)**: one WooCommerce order per checkout (`created_via = locappci-app`), one shipping line per shop (with `vendor_id`, for WCFM), billing = the customer's name, phone and address. `Order.id` is `<order id>-<order key>`: only the phone that placed the order can read it (another id → `404`). Status mapping: `pending` → `pending_payment`; `on-hold` → `awaiting_confirmation`; `processing` → `paid` + step `preparing`; `completed` → `paid` + step `delivered`; `cancelled` / `refunded` → `cancelled`; `failed` → `payment_failed`. The payment reference puts the order `on-hold` (WooCommerce e-mails the admin and holds the stock). While the transfer number (Outils → LOCAPPCI API, section 5) is empty, `POST /v1/orders` answers `503 unavailable`. Cash is refused in v1. At most 10 orders per hour per network.
- **Payment v1 (no merchant accounts yet)**: Wave / Orange Money orders come back `pending_payment` with `transferTo` (the LOCAPPCI number and name, from the gateway settings). The customer transfers `total`, then sends the transaction reference → `awaiting_confirmation`. The team checks it in WordPress and sets `paid` (or `payment_failed`). With merchant accounts later, `paymentUrl` replaces `transferTo` (Feature 15).
- **Delivery price** depends on the distance between the shop and the delivery commune (`city`); `detail` shows "≈ 14 km · 24–48 h". Price = base + price per km, rounded up to 100 FCFA, both set in Outils → LOCAPPCI API section 4 (default 1 000 + 150/km until the client gives the real tariff). Distance = straight line between the communes' centres × 1.3, at least 3 km. When it can't be worked out (no `city` yet, or a shop outside the known communes, e.g. London), home delivery comes with `price: 0` and **`toConfirm: true`**: the app shows « Prix à confirmer » and the shop confirms the price. « Retrait en boutique » (free) only for shops in a known commune. Unknown `city` → `400 validation`; at most 20 shops.
- **No cash on delivery** in v1 (client's answer); `cash` stays in the contract for later.
- **Deposits** are settled between the customer and the loueur; never in an order.
- **`Shop.whatsapp`** is digits only in international format (`225…`). The app opens `https://wa.me/<number>` with a pre-filled message; `null` hides the WhatsApp button.
- **`SaleProduct.stock.quantity`** is the number of units the shop has (or `null` if unknown). The cart never goes above it.

## Example

`GET /v1/products?universe=location&city=marcory&page=1`

```json
{
  "items": [
    {
      "id": "r-groupe-5kva",
      "universe": "location",
      "name": "Groupe électrogène 5 kVA",
      "coverUrl": "https://locappci.fr/wp-content/uploads/…/groupe.webp",
      "categoryId": "energie",
      "price": 15000,
      "cityId": "marcory",
      "shopName": "Marcory Bâtiment Loc",
      "stockStatus": null
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 1,
  "hasMore": false
}
```

## Changing the contract

1. Edit `src/api/contract.ts` and this page in the same pull request.
2. Update the mock (`src/api/mock/`) so the app still runs without the gateway.
3. If a field's shape changes, bump `buster` in `src/data/queryClient.ts` so phones drop old cached data.
4. Both the app owner and the gateway owner approve.

## Marketplace rules (gateway 0.10.0, client 21 Nov 2026)

- **Seller contacts are paid.** `GET /v1/shops/{id}` always returns `whatsapp: null`. In an order, each shop's `whatsapp` is filled only once the order is paid (WooCommerce « En cours » or « Terminée »). The app's WhatsApp button on product pages writes to LOCAPPCI instead.
- **`GET /v1/config`** also returns `contactFee` (FCFA to get a seller's contacts, `null` until set). The paid unlock itself comes next.
- **Commission**: LOCAPPCI's % (Outils → LOCAPPCI API, section 8) is applied to the items total of each app order and frozen in the order (`_locappci_commission`: rate + amount, also in the order note).
- **Delivery**: no platform price any more. `delivery-options` returns, for every shop, « À domicile » (`price: 0`, `toConfirm: true`, « À convenir avec le vendeur ») and « Retrait en boutique » (the shop's commune, or « Adresse donnée par le vendeur »). The distance tariff of 0.6.0 is no longer used.

## Paid seller contacts (gateway 0.11.0)

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| POST | `/v1/contact-unlocks` | `ContactUnlockRequest`: `{ idempotencyKey, shopId, customer: { name, phone }, paymentMethod: "wave" \| "orange_money" }` | `201 ContactUnlock` |
| GET | `/v1/contact-unlocks/{id}` | — | `ContactUnlock` |
| POST | `/v1/contact-unlocks/{id}/payment-reference` | `{ reference }` | `ContactUnlock` |

- Each unlock is a small WooCommerce order (`_locappci_kind = contact`, one fee line « Coordonnées du vendeur – <shop> ») at the fee of the day (section 8). The team validates it like an order: « En attente » → « En cours ».
- `contact.whatsapp` is filled only once paid (read live, so a new seller number shows). `id` = `<order id>-<order key>`, readable only by the phone that asked.
- `503 unavailable` while the fee (section 8) or the transfer number (section 5) is not set; `404` unknown shop; `400` shop without a number. Idempotent; 10 per hour per network.
- App: « Obtenir les coordonnées · 2 000 FCFA » under the seller row (sale and rental pages), hidden until `config.contactFee` is set. Unlocks are kept on the phone (`locappci.contactUnlocks.v1`).

## Devenir vendeur (gateway 0.12.0)

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| GET | `/v1/seller-application` | — (signed in) | `SellerApplication` |
| POST | `/v1/seller-application` | `SellerApplicationSend`: `{ shopName, cityId, whatsapp, description?, idPhoto? }` (signed in) | `SellerApplication` |

- Creates or corrects the customer's own `locappci_boutique` record (post « pending », `statut` « en_attente », `commune`, `whatsapp`, `telephone`, `verified` « non »), one per seller. `status`: none / pending / approved / refused (+ `refusalReason`). A customer who already is a vendor gets `approved`.
- `idPhoto`: base64 JPEG/PNG, 5 MB max, required for a new or refused request. Stored in `uploads/locappci-private/` (deny-all `.htaccess`, random name), shown to administrators only, **deleted after the decision**.
- WhatsApp check without SMS: a 4-digit `verifyCode` that the seller sends to LOCAPPCI on WhatsApp; the owner checks it came from the number given.
- Owner: Outils → LOCAPPCI API section 9: Valider (record published, `statut` validee, `verified` oui, role `wcfm_vendor` added, WCFM store name and phone, commune) or Refuser with a reason. The admin e-mail (section 6) gets each new request.

## Mes articles (gateway 0.13.0)

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| GET | `/v1/seller/products` | — (validated seller) | `SellerProduct[]` |
| POST | `/v1/seller/products` | `SellerProductSend`: `{ name, price, categoryId, description?, stockQuantity?, photos: base64[1–5] }` | `201 SellerProduct` |
| POST | `/v1/seller/products/{id}` | any of the same fields, `hidden?: boolean` | `SellerProduct` |

- Sale articles only (rentals stay on the website for now). WooCommerce simple products, author = the seller, with the site's fields (`_locappci_module` vente, `_locappci_vendor_id`, `_wcfm_product_author`, `_locappci_boutique_id`) and `_locappci_from_app`.
- New articles get `_locappci_validation_status = en_attente`: hidden from the app and the site until the owner validates (section 10 of Outils → LOCAPPCI API, or the site's own screen). Refused: `refusee` + `_locappci_validation_motif`, shown to the seller.
- A change of **price or stock** stays online; a change of **name, description, category or photos** (or a refused article changed) goes back to `en_attente`. `hidden` takes the article offline (draft) and back.
- Not a validated seller → `400 validation`; someone else's article → `404`. Photos: JPEG/PNG ≤ 5 MB each, into the media library. 30 new articles per seller per day.

## Owner's dashboard (gateway 0.14.0)

Only for the accounts named in Outils → LOCAPPCI API, section 11 (user meta `_locappci_app_manager`; WordPress staff accounts are refused there, they never sign in through the app). Their `Account` carries `manager: true`. Others get `400 validation`.

| Method | Path | Answer |
| --- | --- | --- |
| GET | `/v1/manager/dashboard` | `ManagerDashboard`: totals (buyers = customer role, sellers = wcfm_vendor role), last 7 / 30 days (paid app sales: count, total, commission; paid contact fees; earnings = commission + contact fees; new customers; shops published), counts to validate |
| GET | `/v1/manager/queue` | `ManagerQueue`: app orders and contact unlocks « En attente » (with reference), seller requests, articles waiting, last 20 reports |
| POST | `/v1/manager/payments/{orderId}` | `{ decision }`: approve → « En cours » (paid), refuse → « Échouée »; only from « En attente » |
| POST | `/v1/manager/sellers/{id}` | `{ decision, reason? }`: same as section 9 |
| GET | `/v1/manager/sellers/{id}/photo` | `{ base64, mime }` until the decision |
| POST | `/v1/manager/articles/{id}` | `{ decision, reason? }`: same as section 10 |

## Services (gateway 0.15.0)

Read-only. Reads the website's own Services records (snippet « CPT Services officiel CORE V2 »): content type `locappci_service`, categories `locappci_service_cat`, fields `_locappci_service_city|zone|price|availability`. Not WooCommerce, not WCFM.

| Method | Path | Query parameters | Returns |
| --- | --- | --- | --- |
| GET | `/v1/service-categories` | — | `ServiceCategory[]`: categories with at least one service shown, with `count`, alphabetical |
| GET | `/v1/services` | `category` (slug), `search`, `city` (services in this commune first), `page`, `page_size` (≤ 50) | `Page<ServiceSummary>`, newest first |
| GET | `/v1/services/{id}` | — | `Service` (`404 not_found` when not shown) |

- Shown = what the site's catalogue « Nos services » shows: `post_status = publish` (« Valider » in the admin). Services marked « Suspendu » (`_locappci_service_status = paused`) are left out too.
- `priceText`, `place`, `zone`, `availability` are the prestataire's own text. `cityId` is the commune matched from `place`, or `''`.
- Provider = the post author's display name; logo = user meta `_locappci_prestataire_logo_id`.
- **Contacts are never returned** (`_locappci_service_phone|whatsapp|email`): on the site they are unlocked with wallet credit (500 FCFA, 7 days, snippet « Contact crédit fiche service »). In the app, « Contacter via LOCAPPCI » opens the LOCAPPCI WhatsApp until the client decides how unlocking works in the app.
- If the site's snippet is switched off, the plugin registers hidden copies of the type and categories so the endpoints still answer (empty).

## Demander un service (gateway 0.16.0)

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/v1/service-requests` | signed in · `ServiceRequestSend`: `{ idempotencyKey, title, categoryId?, city, budget?, urgency, phone, whatsapp?, description, serviceId? }` | `201 ServiceRequestReceipt`: `{ id, reference: "DS-<id>", category }` |

- Writes the website's own record (snippet « Formulaire demande service officiel »): `loc_service_request`, published, author = the customer, title « Demande service - <title> », `_locappci_request_status = pending`, `_locappci_user_id|user_name|user_email|service_category` (the category **name**, « Autre service » when none)`|city|budget|urgency|phone|whatsapp|description`. App extras: `_locappci_from_app`, `_locappci_service_id`.
- E-mails the site's admin address, like the website. Same key within a day → same receipt. 5 requests an hour per customer (`429`).
- `urgency`: `Normal` | `Urgent` | `Très urgent` | `À planifier` (anything else → `Normal`).

## Immobilier, Emploi, Annonces (gateway 0.17.0)

Read-only, one shape for the three (`ListingSummary` / `Listing`), so the app has one list and one detail screen.

| Method | Path | Query parameters | Returns |
| --- | --- | --- | --- |
| GET | `/v1/listings` | `universe` = `immobilier` \| `emploi` \| `annonces` (required), `category`, `search`, `city` (commune first), `page`, `page_size` | `Page<ListingSummary>`, newest first |
| GET | `/v1/listings/{id}` | — | `Listing` (`404` when not published) |
| GET | `/v1/listing-categories` | `universe` | `ListingCategory[]` with counts |

| Universe | Site records | badge · subtitle · priceText | Facts |
| --- | --- | --- | --- |
| immobilier | `bien_immobilier`, `type_bien_immo` | `_locappci_bien_transaction` · `_bien_type` · `_bien_price` | the 4 fields + any other `_locappci_bien_*` field (contacts excepted) |
| emploi | `offre_emploi` (or the other names the site's job page accepts) | contract · company · salary | company, contract, city, country, salary, deadline, profile (the site's own key order: `locappci_entreprise`, `entreprise`, `company`, `_company_name`…) |
| annonces | `locappci_annonce`, `locappci_annonce_cat` | `_locappci_annonce_type` · date « à » time (or organiser) · price | type, date, time, city, place, organiser, price |

- Published only. Phone, WhatsApp and e-mail fields are never returned. Numeric prices become « 85 000 000 FCFA »; text prices are kept as typed. Dates `YYYY-MM-DD` become `DD/MM/YYYY`, as on the site.
- In the app: « Contacter via LOCAPPCI » (« Postuler via LOCAPPCI » for jobs) opens the LOCAPPCI WhatsApp with the listing's name and link.

## Publier depuis l'appli (gateway 0.18.0)

Signed in only. Same key within the same account → same publication (nothing created twice). 10 publications a day per account.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/v1/publish/immobilier` | `PropertyPublish` (1–5 photos) | `201 MyPublication` (`pending`) |
| POST | `/v1/publish/annonces` | `EventPublish` (0–5 photos) | `201 MyPublication` (`pending`) |
| POST | `/v1/publish/emploi` | `JobPublish` | `201 MyPublication`: `published`, or `awaiting_payment` with `payment` |
| GET | `/v1/publish/emploi/rights` | — | `JobRights` `{ recruiter, credits, price: 500, transferAvailable }` |
| POST | `/v1/publish/payments/{orderId}/payment-reference` | `{ reference }` | `MyPublication` (`payment_check`) |
| GET | `/v1/publish/mine` | — | `MyPublication[]`, newest first |

- **Property:** `bien_immobilier`, `pending`, term in `type_bien_immo`, fields `_locappci_bien_type|transaction|price|city` (+ `_bien_surface`, `_bien_pieces`, `_bien_telephone`, `_bien_whatsapp`: the theme's own names for these are not in the snippets, to confirm). Photos: featured image (+ `_locappci_gallery_ids`).
- **Event:** exactly the website's form: `locappci_annonce`, `pending`, `_locappci_annonce_*` fields, `_status_note` « En attente de validation admin ». The site's admin buttons validate it.
- **Job:** the website's field names (`locappci_entreprise`, `locappci_type_contrat`…). Recruiter pass (`locappci_pe3_is_recruiter`) or a « Publication Standard » credit (`_locappci_standard_emploi_credits`) → published at once, one credit used with the site's own function. Otherwise: draft + WooCommerce order for product 10261 (« Publication Standard Emploi – 1 offre », 500 FCFA; a fee line if the product is missing), paid by transfer like app orders. Team sets the order « En cours » → the site grants the credit (its snippet, priority 20) → this plugin publishes the offer and uses that credit (priority 30).
- The admin e-mail gets a message for each property or event to validate.
