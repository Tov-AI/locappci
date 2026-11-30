import type { ApiErrorBody, ListingQuery, LocappciApi, ProductQuery, ServiceQuery } from '@/api/contract';
import { ApiError, networkError } from '@/api/errors';
import { getSessionToken, sessionExpired } from '@/api/token';

const TIMEOUT_MS = 10_000;

/**
 * Real client: calls the gateway over HTTPS. Endpoints are listed in docs/API.md.
 * Not used until EXPO_PUBLIC_API_URL is set (see src/api/index.ts).
 */
export function createHttpApi(baseUrl: string): LocappciApi {
  async function request<T>(
    method: 'GET' | 'POST',
    path: string,
    params?: Record<string, string | number | undefined>,
    body?: unknown,
    /** Send the session token: only on calls that need a signed-in customer. */
    signedIn = false,
  ): Promise<T> {
    // Join, don't resolve: new URL('/v1/x', 'https://site/wp-json/locappci') would drop '/wp-json/locappci'.
    const url = new URL(`${baseUrl.replace(/\/+$/, '')}${path}`);
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    });

    // Not the Authorization header: the site's JWT plugin reads that one and would reject our token.
    const token = signedIn ? getSessionToken() : null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(url.toString(), {
        method,
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'fr',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { 'X-Locappci-Token': token } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch {
      throw networkError();
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
      // The session ended on the server (expired, password changed, account removed): sign out here too.
      if (token && res.status === 401 && path !== '/v1/accounts/delete') sessionExpired();
      throw new ApiError(
        body?.code ?? 'server_error',
        body?.message ?? 'Un problème est survenu. Réessayez dans un instant.',
      );
    }
    // 204 No Content (e.g. a report): nothing to read.
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  const get = <T,>(path: string, params?: Record<string, string | number | undefined>) =>
    request<T>('GET', path, params);

  const q = (query: ProductQuery) => ({
    universe: query.universe,
    city: query.cityId,
    category: query.categoryId,
    search: query.search,
    min_price: query.minPrice,
    max_price: query.maxPrice,
    sort: query.sort,
    ids: query.ids?.join(','),
    page: query.page,
    page_size: query.pageSize,
  });

  return {
    listCities: () => get('/v1/cities'),
    listCategories: (universe) => get('/v1/categories', { universe }),
    listProducts: (query) => get('/v1/products', q(query)),
    getProduct: (id) => get(`/v1/products/${encodeURIComponent(id)}`),
    listServiceCategories: () => get('/v1/service-categories'),
    listServices: (query: ServiceQuery) =>
      get('/v1/services', {
        category: query.categoryId,
        city: query.cityId,
        search: query.search,
        page: query.page,
        page_size: query.pageSize,
      }),
    getService: (id) => get(`/v1/services/${encodeURIComponent(id)}`),
    listListingCategories: (universe) => get('/v1/listing-categories', { universe }),
    listListings: (query: ListingQuery) =>
      get('/v1/listings', {
        universe: query.universe,
        category: query.categoryId,
        city: query.cityId,
        search: query.search,
        page: query.page,
        page_size: query.pageSize,
      }),
    getListing: (id) => get(`/v1/listings/${encodeURIComponent(id)}`),
    publishProperty: (p) => request('POST', '/v1/publish/immobilier', undefined, p, true),
    publishEvent: (p) => request('POST', '/v1/publish/annonces', undefined, p, true),
    publishJob: (p) => request('POST', '/v1/publish/emploi', undefined, p, true),
    getJobRights: () => request('GET', '/v1/publish/emploi/rights', undefined, undefined, true),
    submitPublicationReference: (orderId, reference) =>
      request('POST', `/v1/publish/payments/${encodeURIComponent(orderId)}/payment-reference`, undefined, { reference }, true),
    listMyPublications: () => request('GET', '/v1/publish/mine', undefined, undefined, true),
    sendServiceRequest: (req) => request('POST', '/v1/service-requests', undefined, req, true),
    getShop: (id) => get(`/v1/shops/${encodeURIComponent(id)}`),
    checkStock: (productId, shownPrice) =>
      get(`/v1/products/${encodeURIComponent(productId)}/stock`, { shown_price: shownPrice }),
    getConfig: () => get('/v1/config'),
    sendRentalRequest: (req) => request('POST', '/v1/rental-requests', undefined, req, true),
    getDeliveryOptions: (shopIds, cityId) => get('/v1/delivery-options', { shops: shopIds.join(','), city: cityId }),
    submitPaymentReference: (orderId, reference) =>
      request('POST', `/v1/orders/${encodeURIComponent(orderId)}/payment-reference`, undefined, { reference }),
    createOrder: (order) => request('POST', '/v1/orders', undefined, order),
    login: (req) => request('POST', '/v1/session', undefined, req),
    logout: () => request('POST', '/v1/session/logout', undefined, {}, true),
    deleteAccount: (req) => request('POST', '/v1/accounts/delete', undefined, req, true),
    createAccount: (req) => request('POST', '/v1/accounts', undefined, req),
    getOrder: (id) => get(`/v1/orders/${encodeURIComponent(id)}`),
    createContactUnlock: (req) => request('POST', '/v1/contact-unlocks', undefined, req),
    getSellerApplication: () => request('GET', '/v1/seller-application', undefined, undefined, true),
    sendSellerApplication: (req) => request('POST', '/v1/seller-application', undefined, req, true),
    listSellerProducts: () => request('GET', '/v1/seller/products', undefined, undefined, true),
    getManagerDashboard: () => request('GET', '/v1/manager/dashboard', undefined, undefined, true),
    getManagerQueue: () => request('GET', '/v1/manager/queue', undefined, undefined, true),
    decidePayment: (id, d) => request('POST', `/v1/manager/payments/${encodeURIComponent(id)}`, undefined, d, true),
    decideSeller: (id, d) => request('POST', `/v1/manager/sellers/${encodeURIComponent(id)}`, undefined, d, true),
    getSellerPhoto: (id) => request('GET', `/v1/manager/sellers/${encodeURIComponent(id)}/photo`, undefined, undefined, true),
    decideArticle: (id, d) => request('POST', `/v1/manager/articles/${encodeURIComponent(id)}`, undefined, d, true),
    createSellerProduct: (p) => request('POST', '/v1/seller/products', undefined, p, true),
    updateSellerProduct: (id, changes) =>
      request('POST', `/v1/seller/products/${encodeURIComponent(id)}`, undefined, changes, true),
    getContactUnlock: (id) => get(`/v1/contact-unlocks/${encodeURIComponent(id)}`),
    submitContactUnlockReference: (id, reference) =>
      request('POST', `/v1/contact-unlocks/${encodeURIComponent(id)}/payment-reference`, undefined, { reference }),
    checkCart: (lines) => request('POST', '/v1/cart/check', undefined, { lines }),
    reportProduct: (productId, report) =>
      request('POST', `/v1/products/${encodeURIComponent(productId)}/reports`, undefined, report),
  };
}
