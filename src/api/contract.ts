/**
 * LOCAPPCI API contract — the agreement between the app and the gateway.
 *
 * The app only ever talks to the gateway through these types. The gateway turns
 * WordPress / WooCommerce data into exactly these shapes. Changing this file needs
 * both the app owner and the gateway owner to approve the pull request.
 *
 * Human-readable version with endpoints: docs/API.md
 */

/** Prices are whole West African CFA francs (no decimals). */
export type Fcfa = number;

/** ISO 8601 date-time string, e.g. "2026-10-24T14:32:00Z". */
export type IsoDateTime = string;

export type Universe = 'vente' | 'location';

export type City = {
  id: string; // e.g. "cocody"
  name: string; // "Cocody"
  region: string; // "Abidjan"
};

export type Category = {
  id: string;
  name: string;
  universe: Universe;
  parentId: string | null;
};

export type Shop = {
  id: string;
  name: string;
  /** Initials shown in the avatar when there is no logo. */
  initials: string;
  logoUrl: string | null;
  cityId: string;
  /** International format, digits only, e.g. "2250700000000". Used for WhatsApp. */
  whatsapp: string | null;
  role: 'vendeur' | 'loueur';
};

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

type ProductBase = {
  id: string;
  name: string;
  description: string;
  images: string[]; // URLs, first = cover. May be empty.
  categoryId: string;
  shopId: string;
  cityId: string;
  /** Public page on locappci.fr, used for sharing. */
  webUrl: string;
  updatedAt: IsoDateTime;
};

export type SaleProduct = ProductBase & {
  universe: 'vente';
  price: Fcfa;
  stock: { status: StockStatus; quantity: number | null };
};

export type RentalProduct = ProductBase & {
  universe: 'location';
  /** 0 when the loueur gives the price on request ("Prix à confirmer"). */
  pricePerDay: Fcfa;
  /** Refundable deposit asked by the loueur, 0 when none is stated. */
  deposit: Fcfa;
  minDays: number;
  maxDays: number;
  /** Seller's own words from the site, or null: "Très bon état", "Livraison possible dans Abidjan". */
  condition: string | null;
  delivery: string | null;
};

export type Product = SaleProduct | RentalProduct;

/** Lightweight version used in lists and grids (smaller downloads on mobile data). */
export type ProductSummary = {
  id: string;
  universe: Universe;
  name: string;
  coverUrl: string | null;
  /** Lets the app suggest "Affiner par catégorie" from the results. */
  categoryId: string;
  /** Sale price, or price per day for rentals. */
  price: Fcfa;
  cityId: string;
  shopName: string;
  stockStatus: StockStatus | null; // null for rentals
};

export type SortOrder = 'nearest' | 'price_asc' | 'newest';

export type ProductQuery = {
  universe?: Universe;
  cityId?: string;
  categoryId?: string;
  search?: string;
  minPrice?: Fcfa;
  maxPrice?: Fcfa;
  sort?: SortOrder;
  /** Only these products (e.g. favourites). The order of `ids` is kept. */
  ids?: string[];
  page?: number; // starts at 1
  pageSize?: number; // default 20
};

export type Page<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
};

/** Live re-check before adding to cart and before payment. */
export type StockCheck = {
  productId: string;
  available: boolean;
  status: StockStatus;
  price: Fcfa;
  /** True when the price differs from what the app showed. */
  priceChanged: boolean;
};

/** Standard error body returned by the gateway. Messages are user-safe French. */
export type ApiErrorBody = {
  /** `cart_changed`: stock, dates or prices changed since the cart check; check again. */
  /** `rate_limited`: too many tries (login, account creation); wait a few minutes. */
  code: 'not_found' | 'unavailable' | 'validation' | 'unauthorized' | 'server_error' | 'cart_changed' | 'rate_limited';
  message: string;
};

/** Calendar date "YYYY-MM-DD" (Côte d'Ivoire time = GMT). */
export type IsoDate = string;

/**
 * Rentals work by request, like on the website: the person lists what they need
 * ("Ma demande de location"), then sends it to the loueurs or to LOCAPPCI on WhatsApp.
 * Nothing is booked or paid in the app; the loueur confirms availability and price.
 */
export type RentalRequestItem = {
  productId: string;
  startDate: IsoDate;
  /** Number of days, between the item's minDays and maxDays. */
  days: number;
  quantity: number;
  /** Commune where the item is needed. */
  cityId: string;
};

export type RentalRequestContact = {
  name: string;
  /** Digits with country code: "2250700000000". */
  phone: string;
  /** Only when different from phone. */
  whatsapp?: string;
  /** Free text for the loueurs, at most 500 characters. */
  message?: string;
};

export type RentalRequestSend = {
  /** Same key when the same list is sent again (double tap, lost connection): no duplicate requests. */
  idempotencyKey: string;
  items: RentalRequestItem[];
  contact: RentalRequestContact;
};

/** What the loueurs received: one request per item, each sent to the item's loueur. */
export type RentalRequestReceipt = {
  /** Shown to people: "LOCREQ-…". */
  reference: string;
  sent: { productId: string; shopName: string }[];
  /** Items no longer offered for rent (removed from the site meanwhile). */
  skipped: string[];
};

/** Settings LOCAPPCI can change on the website without a new app version. */
export type AppConfig = {
  /** LOCAPPCI WhatsApp (support and rental requests), digits with country code. */
  whatsapp: string | null;
  /** Price in FCFA to get a seller's contact details (gateway 0.10.0), null until the owner sets it. */
  contactFee?: number | null;
};

/** One cart line sent for the check before payment (sale products only). */
export type CartCheckLine = { productId: string; quantity: number; shownPrice: Fcfa };

/** What can be wrong with a line. */
export type CartProblem =
  | 'gone' // product removed from the site
  | 'out_of_stock'
  | 'not_enough_stock'; // fewer units than asked: see maxQuantity

export type CartCheckResult = {
  productId: string;
  /** True when the line can be paid as it is (a price change alone keeps it true). */
  ok: boolean;
  problem?: CartProblem;
  /** Current unit price. */
  price: Fcfa;
  priceChanged: boolean;
  /** Units available (null = no limit). */
  maxQuantity?: number | null;
};

/** One request for the whole cart: fewer round trips on mobile data. Never cached. */
export type CartCheck = { lines: CartCheckResult[] };

export type DeliveryOption = {
  id: string;
  kind: 'home' | 'pickup';
  /** "À domicile", "Retrait en boutique". */
  label: string;
  price: Fcfa;
  /** Short, shown under the price: "24–48 h", "Yopougon". */
  detail: string;
  /**
   * The distance can't be worked out (shop or address outside the known communes, e.g. a London shop):
   * `price` is 0 and the shop confirms the price with the customer. Shown « Prix à confirmer », never « Gratuit ».
   */
  toConfirm?: boolean;
};

/** Delivery choices of one shop (each shop delivers or hands over its own items). */
export type ShopDelivery = { shopId: string; options: DeliveryOption[] };

/** 'cash' stays in the contract for later; the client said no cash on delivery for v1. */
export type PaymentMethod = 'wave' | 'orange_money' | 'cash';

/** « Devenir vendeur » (gateway 0.12.0): one shop per seller, checked by the owner. */
export type SellerApplicationStatus = 'none' | 'pending' | 'approved' | 'refused';

export type SellerApplication = {
  status: SellerApplicationStatus;
  shopName: string | null;
  cityId: string | null;
  /** Digits with country code. */
  whatsapp: string | null;
  description: string | null;
  /** Why the owner refused, shown so the seller can correct and send again. */
  refusalReason: string | null;
  /** While pending: the code to send to LOCAPPCI on WhatsApp, which proves the number is the seller's. */
  verifyCode: string | null;
  submittedAt: string | null;
};

export type SellerApplicationSend = {
  shopName: string;
  cityId: string;
  whatsapp: string;
  description?: string;
  /** Base64 JPEG of the ID document. Optional when correcting a pending request that already has one. */
  idPhoto?: string;
};

/** The owner's dashboard (gateway 0.14.0). Amounts in FCFA. */
export type ManagerPeriod = {
  days: number;
  newBuyers: number;
  newShops: number;
  sales: { count: number; total: number; commission: number };
  contacts: { count: number; total: number };
  /** Commission on sales + paid contact fees. */
  earnings: number;
};

export type ManagerDashboard = {
  totals: { buyers: number; sellers: number };
  week: ManagerPeriod;
  month: ManagerPeriod;
  toValidate: { payments: number; sellers: number; articles: number; reports: number };
  commissionRate: number;
  contactFee: number;
};

export type ManagerQueue = {
  payments: {
    id: string;
    kind: 'order' | 'contact';
    number: string;
    total: number;
    method: string;
    reference: string;
    customerName: string;
    customerPhone: string;
    label: string;
    createdAt: string | null;
  }[];
  sellers: {
    id: string;
    shopName: string;
    cityId: string | null;
    commune: string;
    whatsapp: string | null;
    verifyCode: string;
    accountName: string;
    description: string;
    hasPhoto: boolean;
    submittedAt: string | null;
  }[];
  articles: { id: string; name: string; price: number; description: string; photos: string[]; shopName: string }[];
  reports: { at: string; productId: string; product: string; reason: string; details: string }[];
};

export type ManagerDecision = { decision: 'approve' | 'refuse'; reason?: string };

/** « Mes articles » of a validated seller (gateway 0.13.0). Sale articles only; rentals stay on the website. */
export type SellerProduct = {
  id: string;
  name: string;
  price: number;
  categoryId: string;
  description: string;
  /** null = stock not counted (always available). */
  stockQuantity: number | null;
  photos: string[];
  /** pending: waiting for LOCAPPCI; approved: visible; refused: see refusalReason; hidden: taken offline by the seller. */
  status: 'pending' | 'approved' | 'refused' | 'hidden';
  refusalReason: string | null;
  webUrl: string;
};

export type SellerProductSend = {
  name?: string;
  price?: number;
  categoryId?: string;
  description?: string;
  stockQuantity?: number | null;
  /** Base64 JPEG, 1 to 5. On a change, replaces all the photos. */
  photos?: string[];
  /** Change only: take offline / put back online. */
  hidden?: boolean;
};

/** « Obtenir les coordonnées » (gateway 0.11.0): pay the fee to see one seller's WhatsApp. */
export type ContactUnlockRequest = {
  idempotencyKey: string;
  shopId: string;
  customer: { name: string; phone: string };
  paymentMethod: Exclude<PaymentMethod, 'cash'>;
};

export type ContactUnlock = {
  /** Opaque: only the phone that asked can read it. */
  id: string;
  shopId: string;
  shopName: string;
  status: 'pending_payment' | 'awaiting_confirmation' | 'paid' | 'cancelled';
  paymentMethod: PaymentMethod;
  /** The fee of the day it was asked, in FCFA. */
  total: number;
  transferTo: { number: string; name: string } | null;
  paymentReference: string | null;
  createdAt: string;
  /** Filled once LOCAPPCI has checked the transfer. */
  contact: { whatsapp: string | null } | null;
};

export type Customer = {
  name: string;
  /** Digits only, with country code: "2250700000000". */
  phone: string;
  /** Commune, district, landmark. Required for home delivery. */
  address: string;
};

export type OrderRequest = {
  /**
   * Same key for retries of the same checkout: the gateway returns the existing order
   * instead of creating a second one (double tap, lost connection, payment retry).
   */
  idempotencyKey: string;
  customer: Customer;
  lines: CartCheckLine[];
  deliveries: { shopId: string; optionId: string }[];
  /** Commune to deliver to: home delivery is priced by distance from each shop. */
  deliveryCityId?: string;
  paymentMethod: PaymentMethod;
};

export type OrderStatus =
  | 'pending_payment' // waiting for Wave / Orange Money
  | 'awaiting_confirmation' // transfer reference sent; the team checks it
  | 'paid'
  | 'confirmed' // cash on delivery: accepted, paid later
  | 'payment_failed'
  | 'cancelled';

/** Where the order is, as shown in "Suivi". */
export type OrderStep = 'confirmed' | 'preparing' | 'delivered';

/** What one shop has to hand over, for the confirmation and tracking text. */
export type OrderShop = {
  shopId: string;
  shopName: string;
  whatsapp: string | null;
  delivery: { kind: 'home' | 'pickup'; label: string; detail: string };
  lines: { name: string; quantity: number }[];
};

export type Order = {
  id: string;
  /** Shown to people: "LOC-24817". */
  number: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  itemsTotal: Fcfa;
  deliveryTotal: Fcfa;
  /** itemsTotal + deliveryTotal: what is paid now (or on delivery for cash). */
  total: Fcfa;
  /** Wave / Orange Money page to open (merchant accounts, later), or null. */
  paymentUrl: string | null;
  /**
   * v1 without merchant accounts: send the amount to this number by transfer,
   * then give the transaction reference. null when paymentUrl is used instead.
   */
  transferTo: { number: string; name: string } | null;
  /** Reference typed by the customer after the transfer. */
  paymentReference: string | null;
  createdAt: IsoDateTime;
  step: OrderStep;
  customer: Customer;
  shops: OrderShop[];
};

/**
 * "Créer un compte" (Compte tab) or "Gardez le suivi" after an order (then `orderId` links that order).
 * `phone`: digits with country code, Ivorian ("2250700000000") or from another country ("447700900123");
 * `email` is optional: many customers have none.
 */
export type AccountRequest = { name: string; phone: string; password: string; email?: string; orderId?: string };
/** `phone` is "" when a website account has no number with a country code; `email` is null when it has none. */
export type Account = {
  name: string;
  phone: string;
  email: string | null;
  /** Set only for the accounts the owner named (section 11): shows « Tableau de bord ». */
  manager?: boolean;
};

/** Sign in with the website's account: `identifier` is a phone number or an e-mail address. */
export type LoginRequest = { identifier: string; password: string };

/**
 * What login and account creation return. The app keeps `token` in the phone's secure storage and
 * sends it back in the `X-Locappci-Token` header on the calls that need a signed-in customer.
 */
export type Session = { account: Account; token: string };

export type ReportReason = 'scam' | 'forbidden' | 'wrong_info' | 'other';

/** "Signaler cette annonce": the gateway forwards it to the LOCAPPCI team (e.g. by email). */
export type ProductReport = {
  reason: ReportReason;
  /** Optional free text, at most 500 characters. */
  details?: string;
};

// ---------------------------------------------------------------- Services (gateway 0.15.0)

/** A category of the site's Services universe (« Plomberie », « Électricité »…), with the number of services shown. */
export type ServiceCategory = { id: string; name: string; count: number };

/**
 * A service offered by a prestataire, from the site's own Services records (not WooCommerce).
 * Text fields are the prestataire's own words. Contacts are never sent: on the site they are paid.
 */
export type ServiceSummary = {
  id: string;
  name: string;
  coverUrl: string | null;
  categoryId: string | null;
  categoryName: string | null;
  /** Known commune matched from `place`, or '' (e.g. San-Pedro, outside the commune list). */
  cityId: string;
  /** Town as typed by the prestataire, e.g. "Cocody, Riviera 2". */
  place: string | null;
  /** Free text: "Prix à discuter", "À partir de 10 000 FCFA". null = not stated. */
  priceText: string | null;
  providerName: string;
};

export type Service = ServiceSummary & {
  description: string;
  images: string[];
  /** All its category names. */
  categories: string[];
  /** Zone d'intervention, e.g. "Abidjan et environs". */
  zone: string | null;
  /** Disponibilité, e.g. "Lundi au samedi". */
  availability: string | null;
  providerLogoUrl: string | null;
  webUrl: string;
  updatedAt: IsoDateTime;
};

export type ServiceQuery = {
  categoryId?: string;
  /** Services in this commune come first. */
  cityId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
};

export type ServiceUrgency = 'Normal' | 'Urgent' | 'Très urgent' | 'À planifier';

/** « Demander un service » (gateway 0.16.0): same fields as the website's form. Signed in only. */
export type ServiceRequestSend = {
  /** Same request sent again (double tap, lost connection) → same receipt, nothing created twice. */
  idempotencyKey: string;
  /** What is needed, in a few words: « Réparer une fuite d'eau ». 3–120 characters. */
  title: string;
  /** A ServiceCategory id; omitted → « Autre service ». */
  categoryId?: string;
  /** Town or commune, as the person writes it. */
  city: string;
  /** Free text: « 10 000 FCFA », « à discuter ». */
  budget?: string;
  urgency: ServiceUrgency;
  /** Digits only, international format. */
  phone: string;
  whatsapp?: string;
  /** 10–2 000 characters. */
  description: string;
  /** The service page the request was sent from, if any. */
  serviceId?: string;
};

export type ServiceRequestReceipt = { id: string; reference: string; category: string };

// ---------------------------------------------------------------- Immobilier, Emploi, Annonces (gateway 0.17.0)

/** Universes read from the site's own records, shown with one list and one detail screen. */
export type ListingUniverse = 'immobilier' | 'emploi' | 'annonces';

export type ListingCategory = { id: string; name: string; count: number };

/**
 * A property, a job offer or an event. Texts are the site's own words. Contacts are never sent.
 * - immobilier: badge = transaction (« À vendre »), subtitle = type of property, priceText = price
 * - emploi: badge = contract (« CDI »), subtitle = company, priceText = salary
 * - annonces: badge = type (« Concert »), subtitle = date and time (or organiser), priceText = price
 */
export type ListingSummary = {
  id: string;
  universe: ListingUniverse;
  name: string;
  coverUrl: string | null;
  categoryId: string | null;
  /** Known commune matched from `place`, or ''. */
  cityId: string;
  place: string | null;
  badge: string | null;
  subtitle: string | null;
  priceText: string | null;
};

export type Listing = ListingSummary & {
  description: string;
  images: string[];
  categories: string[];
  /** « En bref » lines, in display order: { label: 'Type de contrat', value: 'CDI' }. */
  facts: { label: string; value: string }[];
  webUrl: string;
  updatedAt: IsoDateTime;
};

export type ListingQuery = {
  universe: ListingUniverse;
  categoryId?: string;
  /** Listings in this commune come first. */
  cityId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
};

// ---------------------------------------------------------------- Publier depuis l'appli (gateway 0.18.0)

export type PropertyType = 'Appartement' | 'Maison' | 'Terrain' | 'Bureau' | 'Magasin' | 'Immeuble' | 'Villa' | 'Studio' | 'Autre';
export type JobContract = 'CDI' | 'CDD' | 'Stage' | 'Freelance' | 'Intérim' | 'Temps partiel' | 'Autre';

/** Phone numbers: digits only, international format. Photos: base64 JPEG/PNG, 5 MB each at most. */
export type PropertyPublish = {
  idempotencyKey: string;
  title: string;
  propertyType: PropertyType;
  transaction: 'à vendre' | 'à louer';
  /** As written: « 85 000 000 », « 150 000 / mois ». */
  price: string;
  city: string;
  surface?: string;
  rooms?: string;
  description: string;
  phone: string;
  whatsapp?: string;
  /** 1 to 5. */
  photos: string[];
};

export type EventPublish = {
  idempotencyKey: string;
  title: string;
  /** « Concert », « Salon », « Formation »… */
  type: string;
  categoryId?: string;
  city: string;
  location?: string;
  /** YYYY-MM-DD */
  eventDate?: string;
  eventTime?: string;
  organizer?: string;
  price?: string;
  description: string;
  phone: string;
  whatsapp?: string;
  /** 0 to 5. */
  photos?: string[];
};

export type JobPublish = {
  idempotencyKey: string;
  title: string;
  company: string;
  city: string;
  contract: JobContract;
  category?: string;
  salary?: string;
  /** YYYY-MM-DD */
  deadline?: string;
  experience?: string;
  education?: string;
  description: string;
  profile?: string;
  howToApply?: string;
  phone: string;
  whatsapp?: string;
  /** Used only when the publication must be paid (no recruiter pass, no credit). */
  paymentMethod: 'wave' | 'orange_money';
};

/** What publishing a job offer costs this account (the site's own rules). */
export type JobRights = { recruiter: boolean; credits: number; price: Fcfa; transferAvailable: boolean };

/**
 * pending: waiting for the team's validation · published · refused
 * awaiting_payment / payment_check: a job offer waiting for its 500 FCFA transfer / for the team to check it
 */
export type PublicationStatus = 'pending' | 'published' | 'refused' | 'awaiting_payment' | 'payment_check';

export type MyPublication = {
  id: string;
  universe: ListingUniverse;
  title: string;
  status: PublicationStatus;
  createdAt: IsoDateTime;
  payment: {
    orderId: string;
    number: string;
    total: Fcfa;
    paymentMethod: PaymentMethod;
    transferTo: { number: string; name: string } | null;
    reference: string | null;
  } | null;
};

/** Everything the app can ask the gateway for. More endpoints arrive with later features. */
export interface LocappciApi {
  listCities(): Promise<City[]>;
  listCategories(universe?: Universe): Promise<Category[]>;
  listProducts(query: ProductQuery): Promise<Page<ProductSummary>>;
  getProduct(id: string): Promise<Product>;
  getShop(id: string): Promise<Shop>;
  listServiceCategories(): Promise<ServiceCategory[]>;
  listServices(query: ServiceQuery): Promise<Page<ServiceSummary>>;
  getService(id: string): Promise<Service>;
  listListingCategories(universe: ListingUniverse): Promise<ListingCategory[]>;
  listListings(query: ListingQuery): Promise<Page<ListingSummary>>;
  getListing(id: string): Promise<Listing>;
  /** Signed in only (the four below). */
  publishProperty(p: PropertyPublish): Promise<MyPublication>;
  publishEvent(p: EventPublish): Promise<MyPublication>;
  publishJob(p: JobPublish): Promise<MyPublication>;
  getJobRights(): Promise<JobRights>;
  submitPublicationReference(orderId: string, reference: string): Promise<MyPublication>;
  listMyPublications(): Promise<MyPublication[]>;
  /** Signed in only. */
  sendServiceRequest(request: ServiceRequestSend): Promise<ServiceRequestReceipt>;
  checkStock(productId: string, shownPrice: Fcfa): Promise<StockCheck>;
  reportProduct(productId: string, report: ProductReport): Promise<void>;
  getConfig(): Promise<AppConfig>;
  /** Needs a LOCAPPCI account, like on the website (the session token comes with the accounts feature). */
  sendRentalRequest(request: RentalRequestSend): Promise<RentalRequestReceipt>;
  checkCart(lines: CartCheckLine[]): Promise<CartCheck>;
  /** `cityId`: where to deliver, for the distance-based price. */
  getDeliveryOptions(shopIds: string[], cityId?: string): Promise<ShopDelivery[]>;
  /** "J'ai payé": sends the Wave / Orange Money transaction reference. */
  submitPaymentReference(orderId: string, reference: string): Promise<Order>;
  createOrder(request: OrderRequest): Promise<Order>;
  getOrder(id: string): Promise<Order>;
  createContactUnlock(request: ContactUnlockRequest): Promise<ContactUnlock>;
  /** Signed in only. */
  getSellerApplication(): Promise<SellerApplication>;
  /** Signed in only. Sends or corrects the request. */
  sendSellerApplication(request: SellerApplicationSend): Promise<SellerApplication>;
  /** Owner's accounts only (section 11). */
  getManagerDashboard(): Promise<ManagerDashboard>;
  getManagerQueue(): Promise<ManagerQueue>;
  decidePayment(orderId: string, decision: ManagerDecision): Promise<{ ok: true }>;
  decideSeller(id: string, decision: ManagerDecision): Promise<{ ok: true; message: string }>;
  getSellerPhoto(id: string): Promise<{ base64: string; mime: string }>;
  decideArticle(id: string, decision: ManagerDecision): Promise<{ ok: true; message: string }>;
  /** Validated sellers only. */
  listSellerProducts(): Promise<SellerProduct[]>;
  createSellerProduct(product: SellerProductSend): Promise<SellerProduct>;
  updateSellerProduct(id: string, changes: SellerProductSend): Promise<SellerProduct>;
  getContactUnlock(id: string): Promise<ContactUnlock>;
  submitContactUnlockReference(id: string, reference: string): Promise<ContactUnlock>;
  createAccount(request: AccountRequest): Promise<Session>;
  login(request: LoginRequest): Promise<Session>;
  /** Ends this phone's session on the server. */
  logout(): Promise<void>;
  /** Store rules (Apple, Google): people must be able to delete their account from the app. Signed-in only. */
  deleteAccount(request: { password: string }): Promise<void>;
}
