/*
 * API client for Veyra Quant frontend.
 * Calls relative /v1 paths (Next.js rewrites proxy to server-side BACKEND_URL).
 * Normalizes paginated {items,total,page,page_size} responses in one place.
 *
 * Usage:
 *   const data = await fetchMarkets();
 *   const { items, total, page, page_size } = data;
 */

const BASE_PATH = "/v1";

/** Paginated response shape returned by the backend API. */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

/** Query parameters for paginated list endpoints. */
export interface ListQuery {
  asset_class?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

/** Wraps a backend paginated response, extracting items + pagination meta. */
export function normalizePaginated<T>(data: any): PaginatedResponse<T> {
  const items = (data && data.items) || (Array.isArray(data) ? data : []);
  const total = data?.total ?? items.length;
  const page = data?.page ?? 1;
  const page_size = data?.page_size ?? items.length;
  return { items: items as T[], total, page, page_size };
}

/** Fetch a paginated list from the backend, normalizing the response.
 * Collection endpoints MUST use trailing slash (/v1/markets/) to avoid 307 redirects. */
export async function fetchPaginated<T>(
  endpoint: string,
  query: ListQuery = {}
): Promise<PaginatedResponse<T>> {
  // Ensure collection endpoint has trailing slash for the backend
  const normalizedEndpoint = endpoint.replace(/\/$/, "") + "/";
  const params = new URLSearchParams();
  if (query.asset_class) params.append("asset_class", query.asset_class);
  if (query.search) params.append("search", query.search);
  if (query.limit !== undefined) params.append("limit", String(query.limit));
  if (query.offset !== undefined) params.append("offset", String(query.offset));

  const url = `${BASE_PATH}${normalizedEndpoint}?${params.toString()}`;
  const resp = await fetch(url, { credentials: "include" });

  if (!resp.ok) {
    throw new Error(`Failed to fetch ${normalizedEndpoint}`);
  }

  const data = await resp.json();
  return normalizePaginated<T>(data);
}

/** Simple GET fetch for single resources (no trailing slash).
 * Strips trailing slash to avoid redirect: /health, /strategies, etc. */
export async function fetchGet<T>(endpoint: string): Promise<T> {
  // Always strip trailing slash for single resources: /health, /strategies, etc.
  const cleanEndpoint = endpoint.replace(/\/+$/, "");
  const url = `${BASE_PATH}${cleanEndpoint}`;
  const resp = await fetch(url, { credentials: "include" });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to fetch ${cleanEndpoint}`);
  }

  return (await resp.json()) as T;
}

/** POST fetch with JSON body. */
export async function fetchPost<T, B>(endpoint: string, body: B): Promise<T> {
  const url = `${BASE_PATH}${endpoint}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "include",
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to POST ${endpoint}`);
  }

  return (await resp.json()) as T;
}

/** PUT fetch with JSON body. */
export async function fetchPut<T, B>(endpoint: string, body: B): Promise<T> {
  const url = `${BASE_PATH}${endpoint}`;
  const resp = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "include",
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to PUT ${endpoint}`);
  }

  return (await resp.json()) as T;
}

/** DELETE fetch. */
export async function fetchDelete(endpoint: string): Promise<void> {
  const url = `${BASE_PATH}${endpoint}`;
  const resp = await fetch(url, {
    method: "DELETE",
    credentials: "include",
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to DELETE ${endpoint}`);
  }
}