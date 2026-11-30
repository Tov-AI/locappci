import type {
  Listing,
  MyPublication,
  ListingSummary,
  Service,
  ServiceSummary,
  Account,
  ContactUnlock,
  SellerApplication,
  SellerProduct,
  CartCheckResult,
  OrderShop,
  DeliveryOption,
  Order,
  LocappciApi,
  Product,
  ProductQuery,
  ProductSummary,
  RentalRequestReceipt,
  Session,
  StockCheck,
} from '@/api/contract';
import { onlineManager } from '@tanstack/react-query';

import { ApiError, networkError } from '@/api/errors';
import { getSessionToken } from '@/api/token';
import { categories, cities, listings, products, serviceCategories, services, shops } from '@/api/mock/data';
import { today } from '@/utils/dates';
import { normalizePhone, PHONE_HELP } from '@/utils/phone';

/**
 * Developer switches to test loading, error and offline behaviour on a real phone.
 * Changed from the "Données (dev)" screen. They only exist in the mock.
 */
export const mockSettings = {
  /** Extra delay per request, in ms. 'slow' simulates a weak 3G connection. */
  latency: 'normal' as 'fast' | 'normal' | 'slow',
  /** Every request fails as if the network were down. */
  failAll: false,
  /**
   * Answer of the NEXT live stock check only, then back to 'normal'.
   * Lets us test "sold out meanwhile" and "price changed" on the phone.
   */
  nextCheck: 'normal' as 'normal' | 'sold_out' | 'price_up',
  /** LOCAPPCI WhatsApp returned by getConfig (on the real site: Outils → LOCAPPCI API). */
  whatsapp: '447748039794' as string | null,
};

const delayMs = () => ({ fast: 50, normal: 400, slow: 2500 })[mockSettings.latency];

async function respond<T>(make: () => T): Promise<T> {
  await new Promise((r) => setTimeout(r, delayMs()));
  // Like a real phone: no network (real or the dev "Hors connexion" switch) → the request fails.
  if (mockSettings.failAll || !onlineManager.isOnline()) throw networkError();
  const result = make();
  // Nothing to return (e.g. a report was received).
  if (result === undefined) return result;
  // Return a copy so screens can never change the "server" data by accident.
  return JSON.parse(JSON.stringify(result)) as T;
}

const shopName = (id: string) => shops.find((s) => s.id === id)?.name ?? '';

function toSummary(p: Product): ProductSummary {
  return {
    id: p.id,
    universe: p.universe,
    name: p.name,
    coverUrl: p.images[0] ?? null,
    categoryId: p.categoryId,
    price: p.universe === 'vente' ? p.price : p.pricePerDay,
    cityId: p.cityId,
    shopName: shopName(p.shopId),
    stockStatus: p.universe === 'vente' ? p.stock.status : null,
  };
}

const normalise = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function filterProducts(q: ProductQuery): ProductSummary[] {
  const term = q.search ? normalise(q.search.trim()) : '';
  let list = products
    .filter((p) => !q.ids || q.ids.includes(p.id))
    .filter((p) => !q.universe || p.universe === q.universe)
    .filter(
      (p) =>
        !q.categoryId ||
        p.categoryId === q.categoryId ||
        categories.find((c) => c.id === p.categoryId)?.parentId === q.categoryId,
    )
    .filter((p) => !term || normalise(`${p.name} ${p.description}`).includes(term))
    .map(toSummary)
    .filter((s) => q.minPrice == null || s.price >= q.minPrice)
    .filter((s) => q.maxPrice == null || s.price <= q.maxPrice);

  if (q.sort === 'price_asc') list = [...list].sort((a, b) => a.price - b.price);
  if (q.sort === 'newest') {
    const updated = new Map(products.map((p) => [p.id, p.updatedAt]));
    list = [...list].sort((a, b) => (updated.get(b.id) ?? '').localeCompare(updated.get(a.id) ?? ''));
  }
  // "nearest": items in the chosen commune first, then the others.
  if ((q.sort ?? 'nearest') === 'nearest' && q.cityId) {
    list = [...list].sort((a, b) => Number(b.cityId === q.cityId) - Number(a.cityId === q.cityId));
  }
  // Favourites: keep the order the app asked for.
  if (q.ids) list = [...list].sort((a, b) => q.ids!.indexOf(a.id) - q.ids!.indexOf(b.id));
  return list;
}

const myPublications: MyPublication[] = [];
function mockPublish(universe: MyPublication['universe'], title: string, key: string, paid: boolean): MyPublication {
  if (!getSessionToken()) throw new ApiError('unauthorized', 'Connectez-vous pour publier.');
  const known = myPublications.find((p) => p.id === key);
  if (known) return known;
  const n = 7000 + myPublications.length;
  const p: MyPublication = {
    id: key,
    universe,
    title,
    status: paid ? 'awaiting_payment' : 'pending',
    createdAt: new Date().toISOString(),
    payment: paid
      ? { orderId: String(n), number: `LOC-${n}`, total: 500, paymentMethod: 'wave', transferTo: { number: '2250700000000', name: 'LOCAPPCI' }, reference: null }
      : null,
  };
  myPublications.unshift(p);
  return p;
}

const serviceRequestsByKey = new Map<string, { id: string; reference: string; category: string }>();

const toListingSummary = (l: Listing): ListingSummary => ({
  id: l.id,
  universe: l.universe,
  name: l.name,
  coverUrl: l.coverUrl,
  categoryId: l.categoryId,
  cityId: l.cityId,
  place: l.place,
  badge: l.badge,
  subtitle: l.subtitle,
  priceText: l.priceText,
});

const toServiceSummary = (s: Service): ServiceSummary => ({
  id: s.id,
  name: s.name,
  coverUrl: s.coverUrl,
  categoryId: s.categoryId,
  categoryName: s.categoryName,
  cityId: s.cityId,
  place: s.place,
  priceText: s.priceText,
  providerName: s.providerName,
});

export const mockApi: LocappciApi = {
  listServiceCategories: () => respond(() => serviceCategories),

  listServices: (query) =>
    respond(() => {
      const term = query.search ? normalise(query.search.trim()) : '';
      let all = services
        .filter((s) => !query.categoryId || s.categoryId === query.categoryId)
        .filter((s) => !term || normalise(`${s.name} ${s.description}`).includes(term));
      if (query.cityId) all = [...all].sort((a, b) => Number(b.cityId === query.cityId) - Number(a.cityId === query.cityId));
      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 20;
      const start = (page - 1) * pageSize;
      return {
        items: all.slice(start, start + pageSize).map(toServiceSummary),
        page,
        pageSize,
        total: all.length,
        hasMore: start + pageSize < all.length,
      };
    }),

  listListingCategories: (universe) =>
    respond(() => {
      const counts = new Map<string, { id: string; name: string; count: number }>();
      listings
        .filter((l) => l.universe === universe && l.categoryId)
        .forEach((l) => {
          const c = counts.get(l.categoryId!) ?? { id: l.categoryId!, name: l.categories[0] ?? l.categoryId!, count: 0 };
          c.count += 1;
          counts.set(c.id, c);
        });
      return [...counts.values()];
    }),

  listListings: (query) =>
    respond(() => {
      const term = query.search ? normalise(query.search.trim()) : '';
      let all = listings
        .filter((l) => l.universe === query.universe)
        .filter((l) => !query.categoryId || l.categoryId === query.categoryId)
        .filter((l) => !term || normalise(`${l.name} ${l.description}`).includes(term));
      if (query.cityId) all = [...all].sort((a, b) => Number(b.cityId === query.cityId) - Number(a.cityId === query.cityId));
      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 20;
      const start = (page - 1) * pageSize;
      return { items: all.slice(start, start + pageSize).map(toListingSummary), page, pageSize, total: all.length, hasMore: start + pageSize < all.length };
    }),

  getListing: (id) =>
    respond(() => {
      const l = listings.find((x) => x.id === id);
      if (!l) throw new ApiError('not_found', "Cette annonce n'est plus disponible.");
      return l;
    }),

  publishProperty: (p) => respond(() => mockPublish('immobilier', p.title, p.idempotencyKey, false)),
  publishEvent: (p) => respond(() => mockPublish('annonces', p.title, p.idempotencyKey, false)),
  publishJob: (p) => respond(() => mockPublish('emploi', p.title, p.idempotencyKey, true)),
  getJobRights: () => respond(() => ({ recruiter: false, credits: 0, price: 500, transferAvailable: true })),
  submitPublicationReference: (orderId, reference) =>
    respond(() => {
      const p = myPublications.find((x) => x.payment?.orderId === orderId);
      if (!p || !p.payment) throw new ApiError('not_found', 'Paiement introuvable.');
      p.payment.reference = reference;
      p.status = 'payment_check';
      return p;
    }),
  listMyPublications: () => respond(() => [...myPublications]),

  sendServiceRequest: (req) =>
    respond(() => {
      if (!getSessionToken()) throw new ApiError('unauthorized', 'Connectez-vous pour envoyer votre demande aux prestataires.');
      const done = serviceRequestsByKey.get(req.idempotencyKey);
      if (done) return done;
      if (req.title.trim().length < 3) throw new ApiError('validation', 'Indiquez en quelques mots le service recherché.');
      if (req.description.trim().length < 10) throw new ApiError('validation', 'Décrivez votre besoin en quelques phrases (lieu, délai, détails).');
      const n = 900 + serviceRequestsByKey.size;
      const receipt = {
        id: String(n),
        reference: `DS-${n}`,
        category: serviceCategories.find((c) => c.id === req.categoryId)?.name ?? 'Autre service',
      };
      serviceRequestsByKey.set(req.idempotencyKey, receipt);
      return receipt;
    }),

  getService: (id) =>
    respond(() => {
      const s = services.find((x) => x.id === id);
      if (!s) throw new ApiError('not_found', "Ce service n'est plus disponible.");
      return s;
    }),

  listCities: () => respond(() => cities),

  listCategories: (universe) => respond(() => categories.filter((c) => !universe || c.universe === universe)),

  listProducts: (query) =>
    respond(() => {
      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 20;
      const all = filterProducts(query);
      const start = (page - 1) * pageSize;
      return {
        items: all.slice(start, start + pageSize),
        page,
        pageSize,
        total: all.length,
        hasMore: start + pageSize < all.length,
      };
    }),

  getProduct: (id) =>
    respond(() => {
      const p = products.find((x) => x.id === id);
      if (!p) throw new ApiError('not_found', "Cette annonce n'est plus disponible.");
      return p;
    }),

  getShop: (id) =>
    respond(() => {
      const s = shops.find((x) => x.id === id);
      if (!s) throw new ApiError('not_found', "Cette boutique n'existe plus.");
      return s;
    }),

  checkStock: (productId, shownPrice) =>
    respond((): StockCheck => {
      const p = products.find((x) => x.id === productId);
      if (!p) throw new ApiError('not_found', "Cette annonce n'est plus disponible.");
      const forced = mockSettings.nextCheck;
      mockSettings.nextCheck = 'normal';
      const realPrice = p.universe === 'vente' ? p.price : p.pricePerDay;
      const price = forced === 'price_up' ? realPrice + 1000 : realPrice;
      const status = forced === 'sold_out' ? 'out_of_stock' : p.universe === 'vente' ? p.stock.status : 'in_stock';
      return {
        productId,
        available: status !== 'out_of_stock',
        status,
        price,
        priceChanged: price !== shownPrice,
      };
    }),

  reportProduct: (productId, report) =>
    respond(() => {
      if (!products.some((x) => x.id === productId)) {
        throw new ApiError('not_found', "Cette annonce n'est plus disponible.");
      }
      if ((report.details?.length ?? 0) > 500) {
        throw new ApiError('validation', 'Le message ne doit pas dépasser 500 caractères.');
      }
      reports.push({ productId, ...report, at: new Date().toISOString() });
    }),

  getConfig: () => respond(() => ({ whatsapp: mockSettings.whatsapp, contactFee: 2000 })),

  createContactUnlock: (req) =>
    respond(() => {
      const existing = [...unlocks.values()].find((u) => u.id.endsWith(req.idempotencyKey));
      if (existing) return existing;
      const s = shops.find((x) => x.id === req.shopId);
      if (!s) throw new ApiError('not_found', 'Cette boutique n’existe plus.');
      if (req.customer.name.trim().length < 2) throw new ApiError('validation', 'Indiquez votre nom.');
      if (!normalizePhone(req.customer.phone)) throw new ApiError('validation', PHONE_HELP);
      const u: ContactUnlock = {
        id: `unl_${req.idempotencyKey}`,
        shopId: s.id,
        shopName: s.name,
        status: 'pending_payment',
        paymentMethod: req.paymentMethod,
        total: 2000,
        transferTo: { number: '2250700000099', name: 'LOCAPPCI' },
        paymentReference: null,
        createdAt: new Date().toISOString(),
        contact: null,
      };
      unlocks.set(u.id, u);
      return u;
    }),

  getSellerApplication: () =>
    respond(() => {
      if (!getSessionToken()) throw new ApiError('unauthorized', 'Connectez-vous pour ouvrir votre boutique.');
      return sellerApplication;
    }),

  sendSellerApplication: (req) =>
    respond(() => {
      if (!getSessionToken()) throw new ApiError('unauthorized', 'Connectez-vous pour ouvrir votre boutique.');
      if (req.shopName.trim().length < 2)
        throw new ApiError('validation', 'Indiquez le nom de la boutique (2 à 60 caractères).');
      if (!cities.some((c) => c.id === req.cityId))
        throw new ApiError('validation', 'Choisissez la commune de la boutique.');
      const wa = normalizePhone(req.whatsapp);
      if (!wa) throw new ApiError('validation', 'Numéro WhatsApp invalide (ex. 07 00 00 00 00 ou +33 6…).');
      if (!req.idPhoto && sellerApplication.status !== 'pending') {
        throw new ApiError('validation', 'Ajoutez une photo de votre pièce d’identité.');
      }
      sellerApplication = {
        status: 'pending',
        shopName: req.shopName.trim(),
        cityId: req.cityId,
        whatsapp: wa,
        description: req.description?.trim() || null,
        refusalReason: null,
        verifyCode: sellerApplication.verifyCode ?? String(1000 + Math.floor(Math.random() * 9000)),
        submittedAt: new Date().toISOString(),
      };
      return sellerApplication;
    }),

  listSellerProducts: () =>
    respond(() => {
      if (sellerApplication.status !== 'approved') {
        throw new ApiError('validation', 'Votre boutique doit d’abord être validée par LOCAPPCI.');
      }
      return [...sellerProducts.values()].reverse();
    }),

  createSellerProduct: (p) =>
    respond(() => {
      if (sellerApplication.status !== 'approved') {
        throw new ApiError('validation', 'Votre boutique doit d’abord être validée par LOCAPPCI.');
      }
      if (!p.name || p.name.trim().length < 3)
        throw new ApiError('validation', 'Indiquez le nom de l’article (3 à 120 caractères).');
      if (!p.price || p.price < 100) throw new ApiError('validation', 'Prix invalide (en FCFA, 100 au moins).');
      if (!p.photos?.length) throw new ApiError('validation', 'Ajoutez 1 à 5 photos de l’article.');
      const id = `sp${sellerProductSeq++}`;
      const item: SellerProduct = {
        id,
        name: p.name.trim(),
        price: p.price,
        categoryId: p.categoryId ?? '',
        description: p.description ?? '',
        stockQuantity: p.stockQuantity ?? null,
        photos: p.photos.map((b) => `data:image/jpeg;base64,${b}`),
        status: 'pending',
        refusalReason: null,
        webUrl: 'https://locappci.fr/',
      };
      sellerProducts.set(id, item);
      return item;
    }),

  updateSellerProduct: (id, c) =>
    respond(() => {
      const cur = sellerProducts.get(id);
      if (!cur) throw new ApiError('not_found', "Cette annonce n'est plus disponible.");
      const recheck =
        (c.name !== undefined && c.name !== cur.name) ||
        (c.description !== undefined && c.description !== cur.description) ||
        (c.categoryId !== undefined && c.categoryId !== cur.categoryId) ||
        !!c.photos?.length;
      const next: SellerProduct = {
        ...cur,
        ...(c.name !== undefined ? { name: c.name } : {}),
        ...(c.price !== undefined ? { price: c.price } : {}),
        ...(c.categoryId !== undefined ? { categoryId: c.categoryId } : {}),
        ...(c.description !== undefined ? { description: c.description } : {}),
        ...(c.stockQuantity !== undefined ? { stockQuantity: c.stockQuantity } : {}),
        ...(c.photos?.length ? { photos: c.photos.map((b) => `data:image/jpeg;base64,${b}`) } : {}),
      };
      next.status =
        c.hidden === true
          ? 'hidden'
          : recheck || cur.status === 'refused'
            ? 'pending'
            : cur.status === 'hidden'
              ? 'pending'
              : cur.status;
      if (c.hidden === false && cur.status === 'hidden') next.status = 'pending';
      sellerProducts.set(id, next);
      return next;
    }),

  // Mock owner's dashboard: sample figures, nothing to validate.
  getManagerDashboard: () =>
    respond(() => {
      const period = (days: number) => ({
        days,
        newBuyers: days === 7 ? 4 : 15,
        newShops: days === 7 ? 1 : 3,
        sales: { count: days === 7 ? 6 : 21, total: days === 7 ? 142000 : 498000, commission: days === 7 ? 14200 : 49800 },
        contacts: { count: days === 7 ? 3 : 9, total: days === 7 ? 6000 : 18000 },
        earnings: days === 7 ? 20200 : 67800,
      });
      return {
        totals: { buyers: 38, sellers: 7 },
        week: period(7),
        month: period(30),
        toValidate: { payments: 0, sellers: 0, articles: 0, reports: reports.length },
        commissionRate: 10,
        contactFee: 2000,
      };
    }),
  getManagerQueue: () => respond(() => ({ payments: [], sellers: [], articles: [], reports: [] })),
  decidePayment: () => respond(() => ({ ok: true as const })),
  decideSeller: () => respond(() => ({ ok: true as const, message: 'Boutique validée.' })),
  getSellerPhoto: () => respond(() => { throw new ApiError('not_found', 'Photo introuvable.'); }),
  decideArticle: () => respond(() => ({ ok: true as const, message: 'Article validé.' })),

  // Mock: the « team » validates the transfer as soon as the reference is sent, to test the whole flow.
  getContactUnlock: (id) =>
    respond(() => {
      const u = unlocks.get(id);
      if (!u) throw new ApiError('not_found', 'Demande introuvable.');
      return u;
    }),

  submitContactUnlockReference: (id, reference) =>
    respond(() => {
      const u = unlocks.get(id);
      if (!u) throw new ApiError('not_found', 'Demande introuvable.');
      const ref = reference.trim().replace(/\s+/g, '');
      if (!REFERENCE.test(ref)) {
        throw new ApiError('validation', 'Référence invalide : recopiez l’identifiant de la transaction reçu par SMS.');
      }
      const s = shops.find((x) => x.id === u.shopId);
      const next: ContactUnlock = {
        ...u,
        status: 'paid',
        paymentReference: ref,
        contact: { whatsapp: s?.whatsapp ?? null },
      };
      unlocks.set(id, next);
      return next;
    }),

  sendRentalRequest: (req) =>
    respond((): RentalRequestReceipt => {
      const done = requestsByKey.get(req.idempotencyKey);
      if (done) return done;
      const { contact } = req;
      if (contact.name.trim().length < 2) throw new ApiError('validation', 'Indiquez votre nom.');
      if (!VALID_PHONE(contact.phone)) throw new ApiError('validation', 'Numéro de téléphone invalide.');
      if (contact.whatsapp && !/^\d{10,15}$/.test(contact.whatsapp))
        throw new ApiError('validation', 'Numéro WhatsApp invalide.');
      if ((contact.message?.length ?? 0) > 500)
        throw new ApiError('validation', 'Le message ne doit pas dépasser 500 caractères.');
      if (req.items.length === 0) throw new ApiError('validation', 'Votre demande est vide.');

      const sent: RentalRequestReceipt['sent'] = [];
      const skipped: string[] = [];
      for (const item of req.items) {
        const p = products.find((x) => x.id === item.productId);
        if (!p || p.universe !== 'location') {
          skipped.push(item.productId);
          continue;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.startDate) || item.startDate < today()) {
          throw new ApiError('validation', `« ${p.name} » : choisissez une date à partir d’aujourd’hui.`);
        }
        if (!Number.isInteger(item.days) || item.days < p.minDays || item.days > p.maxDays) {
          throw new ApiError('validation', `« ${p.name} » : durée possible de ${p.minDays} à ${p.maxDays} jours.`);
        }
        if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10000) {
          throw new ApiError('validation', `« ${p.name} » : quantité invalide.`);
        }
        if (!cities.some((c) => c.id === item.cityId)) {
          throw new ApiError('validation', `« ${p.name} » : choisissez la commune.`);
        }
        sent.push({ productId: p.id, shopName: shopName(p.shopId) });
      }
      if (sent.length === 0) throw new ApiError('validation', 'Ces matériels ne sont plus proposés à la location.');
      const receipt = {
        reference: `LOCREQ-${nextRequestNumber++}`,
        sent,
        skipped,
      };
      requestsByKey.set(req.idempotencyKey, receipt);
      rentalRequests.push({ ...req, receipt, at: new Date().toISOString() });
      return receipt;
    }),

  getDeliveryOptions: (shopIds, cityId) =>
    respond(() =>
      shopIds.map((shopId) => ({
        shopId,
        options: deliveryOptionsFor(shopId, cityId),
      })),
    ),

  submitPaymentReference: (orderId, reference) =>
    respond(() => {
      const o = orders.get(orderId);
      if (!o) throw new ApiError('not_found', 'Commande introuvable.');
      const ref = reference.trim().replace(/\s+/g, '');
      if (!REFERENCE.test(ref)) {
        throw new ApiError('validation', 'Référence invalide : recopiez l’identifiant de la transaction reçu par SMS.');
      }
      if (o.status === 'paid' || o.status === 'cancelled') return o;
      const next: Order = {
        ...o,
        status: 'awaiting_confirmation',
        paymentReference: ref,
      };
      orders.set(o.id, next);
      return next;
    }),

  createOrder: (req) =>
    respond(() => {
      // Same checkout tried again (double tap, retry after a failed payment): same order.
      const existingId = orderByKey.get(req.idempotencyKey);
      if (existingId) {
        const o = orders.get(existingId)!;
        if (o.status === 'payment_failed') {
          const retry = {
            ...o,
            status: 'pending_payment' as const,
            paymentMethod: req.paymentMethod,
          };
          orders.set(o.id, retry);
          return retry;
        }
        return o;
      }

      const { customer } = req;
      if (customer.name.trim().length < 2) throw new ApiError('validation', 'Indiquez votre nom.');
      if (!VALID_PHONE(customer.phone)) throw new ApiError('validation', 'Numéro de téléphone invalide.');
      if (req.lines.length === 0) throw new ApiError('validation', 'Votre panier est vide.');

      const results = req.lines.map((l) => checkCartLine(l, 'normal'));
      if (results.some((r) => !r.ok || r.priceChanged)) {
        throw new ApiError('cart_changed', 'Votre panier a changé. Vérifiez-le avant de payer.');
      }

      // One delivery choice per shop in the cart.
      const shopOf = (productId: string) => products.find((p) => p.id === productId)?.shopId ?? '';
      const shopIds = [...new Set(req.lines.map((l) => shopOf(l.productId)))];
      let deliveryTotal = 0;
      let homeDelivery = false;
      const orderShops: OrderShop[] = [];
      for (const shopId of shopIds) {
        const choice = req.deliveries.find((d) => d.shopId === shopId);
        const option = deliveryOptionsFor(shopId, req.deliveryCityId).find((o) => o.id === choice?.optionId);
        if (!option) throw new ApiError('validation', 'Choisissez une livraison pour chaque boutique.');
        deliveryTotal += option.price;
        homeDelivery ||= option.kind === 'home';
        const shop = shops.find((s) => s.id === shopId)!;
        orderShops.push({
          shopId,
          shopName: shop.name,
          whatsapp: shop.whatsapp,
          delivery: {
            kind: option.kind,
            label: option.label,
            detail: option.detail,
          },
          lines: req.lines
            .filter((l) => shopOf(l.productId) === shopId)
            .map((l) => {
              const p = products.find((x) => x.id === l.productId)!;
              return { name: p.name, quantity: l.quantity };
            }),
        });
      }
      if (homeDelivery && customer.address.trim().length < 3) {
        throw new ApiError('validation', 'Indiquez votre adresse de livraison.');
      }

      const itemsTotal = req.lines.reduce((sum, l, i) => sum + results[i].price * l.quantity, 0);

      const order: Order = {
        id: `ord_${nextOrderNumber}`,
        number: `LOC-${nextOrderNumber++}`,
        status: req.paymentMethod === 'cash' ? 'confirmed' : 'pending_payment',
        paymentMethod: req.paymentMethod,
        itemsTotal,
        deliveryTotal,
        total: itemsTotal + deliveryTotal,
        paymentUrl: null,
        transferTo: req.paymentMethod === 'cash' ? null : TRANSFER_TO,
        paymentReference: null,
        createdAt: new Date().toISOString(),
        step: 'confirmed',
        customer,
        shops: orderShops,
      };
      orders.set(order.id, order);
      orderByKey.set(req.idempotencyKey, order.id);
      return order;
    }),

  createAccount: ({ name, phone, password, email, orderId }) =>
    respond((): Session => {
      if (orderId && !orders.has(orderId)) throw new ApiError('not_found', 'Commande introuvable.');
      const cleanName = name.trim().replace(/\s+/g, ' ');
      if (cleanName.length < 2 || cleanName.length > 80)
        throw new ApiError('validation', 'Indiquez votre nom (2 à 80 caractères).');
      if (!VALID_PHONE(phone)) throw new ApiError('validation', PHONE_HELP);
      if (password.length < 8) throw new ApiError('validation', 'Le mot de passe doit faire au moins 8 caractères.');
      const mail = email?.trim().toLowerCase() || null;
      if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail))
        throw new ApiError('validation', 'Cette adresse e-mail n’est pas valide.');
      if (accounts.has(phone))
        throw new ApiError('validation', 'Un compte existe déjà pour ce numéro. Connectez-vous.');
      if (mail && [...accounts.values()].some((a) => a.email === mail)) {
        throw new ApiError('validation', 'Un compte existe déjà pour cette adresse e-mail. Connectez-vous.');
      }
      const account: Account = { name: cleanName, phone, email: mail };
      accounts.set(phone, { ...account, password });
      return { account, token: openSession(phone) };
    }),

  login: ({ identifier, password }) =>
    respond((): Session => {
      const id = identifier.trim().toLowerCase();
      const phone = normalizePhone(
        identifier.startsWith('+') || !/^[1-9]\d{10,14}$/.test(identifier) ? identifier : `+${identifier}`,
      );
      const a = id.includes('@')
        ? [...accounts.values()].find((x) => x.email === id)
        : phone
          ? accounts.get(phone)
          : undefined;
      // Same message for both cases: never tell a stranger whether a number has an account.
      if (!a || a.password !== password) throw new ApiError('unauthorized', 'Identifiant ou mot de passe incorrect.');
      return {
        account: { name: a.name, phone: a.phone, email: a.email },
        token: openSession(a.phone),
      };
    }),

  logout: () =>
    respond(() => {
      const token = getSessionToken();
      if (token) sessions.delete(token);
    }),

  deleteAccount: ({ password }) =>
    respond(() => {
      const token = getSessionToken();
      const phone = token ? sessions.get(token) : undefined;
      const a = phone ? accounts.get(phone) : undefined;
      if (!a) throw new ApiError('unauthorized', 'Votre session a expiré. Reconnectez-vous.');
      if (a.password !== password) throw new ApiError('unauthorized', 'Mot de passe incorrect.');
      accounts.delete(a.phone);
      for (const [t, p] of sessions) if (p === a.phone) sessions.delete(t);
    }),

  getOrder: (id) =>
    respond(() => {
      const o = orders.get(id);
      if (!o) throw new ApiError('not_found', 'Commande introuvable.');
      return o;
    }),

  checkCart: (lines) =>
    respond(() => {
      const forced = mockSettings.nextCheck;
      mockSettings.nextCheck = 'normal';
      // The simulation applies to the first line only, like a single item changing.
      return {
        lines: lines.map((l, i) => checkCartLine(l, i === 0 ? forced : 'normal')),
      };
    }),
};

function checkCartLine(
  line: Parameters<LocappciApi['checkCart']>[0][number],
  forced: typeof mockSettings.nextCheck,
): CartCheckResult {
  const p = products.find((x) => x.id === line.productId);
  if (!p)
    return {
      productId: line.productId,
      ok: false,
      problem: 'gone',
      price: 0,
      priceChanged: false,
    };

  if (p.universe !== 'vente')
    return {
      productId: p.id,
      ok: false,
      problem: 'gone',
      price: 0,
      priceChanged: false,
    };
  const price = forced === 'price_up' ? p.price + 1000 : p.price;
  const status = forced === 'sold_out' ? 'out_of_stock' : p.stock.status;
  const base = {
    productId: p.id,
    price,
    priceChanged: price !== line.shownPrice,
    maxQuantity: p.stock.quantity,
  };
  if (status === 'out_of_stock') return { ...base, ok: false, problem: 'out_of_stock', maxQuantity: 0 };
  if (p.stock.quantity != null && line.quantity > p.stock.quantity)
    return { ...base, ok: false, problem: 'not_enough_stock' };
  return { ...base, ok: true };
}

/** Rough centre of each commune (latitude, longitude), only to price delivery by distance in the mock. */
const COMMUNE_POINTS: Record<string, [number, number]> = {
  cocody: [5.354, -3.99],
  yopougon: [5.336, -4.088],
  marcory: [5.302, -3.983],
  plateau: [5.323, -4.023],
  treichville: [5.3, -4.01],
  abobo: [5.418, -4.02],
  bingerville: [5.355, -3.885],
};

/** Road kilometres between two communes: straight line × 1.3, at least 3 km (same commune). */
export function roadKm(from: string, to: string | undefined): number {
  const a = COMMUNE_POINTS[from];
  const b = to ? COMMUNE_POINTS[to] : undefined;
  if (!a || !b) return 3;
  const kmLat = (a[0] - b[0]) * 111;
  const kmLng = (a[1] - b[1]) * 111 * Math.cos((a[0] * Math.PI) / 180);
  return Math.max(3, Math.round(Math.hypot(kmLat, kmLng) * 1.3));
}

/**
 * Sample tariff until the client gives the real one ("calculé selon la distance"):
 * 1 000 FCFA + 150 FCFA per km, rounded up to 100.
 */
export const deliveryPrice = (km: number) => Math.ceil((1000 + 150 * km) / 100) * 100;

/** Delivery choices: the shop delivers (price by distance) or hands over in the shop. */
function deliveryOptionsFor(shopId: string, cityId?: string): DeliveryOption[] {
  const shop = shops.find((s) => s.id === shopId);
  if (!shop) return [];
  const commune = cities.find((c) => c.id === shop.cityId)?.name ?? '';
  const pickup: DeliveryOption = {
    id: 'pickup',
    kind: 'pickup',
    label: 'Retrait en boutique',
    price: 0,
    detail: commune,
  };
  const km = roadKm(shop.cityId, cityId);
  return [
    {
      id: 'home',
      kind: 'home',
      label: 'À domicile',
      price: deliveryPrice(km),
      detail: `≈\u00A0${km}\u00A0km · 24–48\u00A0h`,
    },
    pickup,
  ];
}

/** The LOCAPPCI Wave / Orange Money number that receives transfers (sample; the gateway reads the real one from its settings). */
const TRANSFER_TO = { number: '2250700000099', name: 'LOCAPPCI (exemple)' };

/** Orders made in the mock, and which idempotency key created which order. */
const orders = new Map<string, Order>();
const unlocks = new Map<string, ContactUnlock>();
const sellerProducts = new Map<string, SellerProduct>();
let sellerProductSeq = 1;
let sellerApplication: SellerApplication = {
  status: 'none',
  shopName: null,
  cityId: null,
  whatsapp: null,
  description: null,
  refusalReason: null,
  verifyCode: null,
  submittedAt: null,
};
const orderByKey = new Map<string, string>();
let nextOrderNumber = 24817;

/**
 * Mock only: what Wave / Orange Money would tell the gateway after the person pays.
 * The real gateway learns it from the payment provider (Feature 15).
 */
export function simulatePayment(orderId: string, outcome: 'paid' | 'payment_failed') {
  const o = orders.get(orderId);
  if (o && (o.status === 'pending_payment' || o.status === 'awaiting_confirmation')) {
    orders.set(orderId, { ...o, status: outcome });
  }
}

/** Mock only (Données dev screen): the team checks every transfer waiting for confirmation. */
export function confirmAwaitingTransfers(outcome: 'paid' | 'payment_failed') {
  let n = 0;
  for (const o of orders.values()) {
    if (o.status === 'awaiting_confirmation') {
      orders.set(o.id, { ...o, status: outcome });
      n++;
    }
  }
  return n;
}

const REFERENCE = /^[A-Za-z0-9._-]{6,40}$/;

/** Accounts created in the mock, by phone number. (The real gateway never keeps plain passwords: WordPress hashes them.) */
const accounts = new Map<string, Account & { password: string }>();

/** Digits with country code, as the app sends them: Ivorian, or another country (8 to 15 digits). */
const VALID_PHONE = (digits: string) => /^[1-9]\d{7,14}$/.test(digits) && normalizePhone(`+${digits}`) === digits;

/**
 * Mock only (Données dev screen): an account to test "Envoyer aux loueurs" without placing
 * an order first. Phone 07 00 00 00 01, password test1234.
 */
export function createTestAccount(): Session {
  const account: Account = {
    name: 'Compte Test',
    phone: '2250700000001',
    email: null,
  };
  accounts.set(account.phone, { ...account, password: 'test1234' });
  return { account, token: openSession(account.phone) };
}

/** Open sessions in the mock: token → phone of the account. */
const sessions = new Map<string, string>();
let nextSession = 1;
function openSession(phone: string): string {
  const token = `mock-session-${nextSession++}`;
  sessions.set(token, phone);
  return token;
}

/** Rental requests received by the mock (what loueurs would see), and which key sent which. */
export const rentalRequests: (Parameters<LocappciApi['sendRentalRequest']>[0] & {
  receipt: RentalRequestReceipt;
  at: string;
})[] = [];
const requestsByKey = new Map<string, RentalRequestReceipt>();
let nextRequestNumber = 5301;

/** Reports received by the mock, so we can check them in tests. */
export const reports: {
  productId: string;
  reason: string;
  details?: string;
  at: string;
}[] = [];
