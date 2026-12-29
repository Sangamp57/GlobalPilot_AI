import type {
  AdminConfig, AdminSettingsPatch, AdminStats, AdminUsersResponse, AgentExecution, AgentInfo, AgentRunResponse,
  AssistantChatRequest, AssistantChatResponse, CategoryListResponse, Competitor, CompetitorAnalysis, CompetitorInput,
  Country, CountryDetail, DashboardOverview, DataSource, DataSourceRefreshResponse, ForecastOptions, ForecastRequest,
  ForecastResponse, FxCurrenciesResponse, FxRatesResponse, HsMappingItem, ImportResult,
  MarketProfileResponse, MarketScoreRequest, MarketScoreResponse, MarketingRequest, MarketingResponse, ModelPerformance,
  Product, ProductListResponse, ProductOpportunitiesResponse, ProfitabilityCompareResponse, ProfitabilityInput,
  ProfitabilityResponse, Project, ReportRequest, ReportResponse, ReportSummary, RunnableAgentKey, SavedScenario,
  Supplier, SupplierEvaluation, SupplierInput, SupplierWeights, TokenResponse, TradeFlowsResponse, TradeSeriesResponse,
  User, Locale, ForecastModel,
} from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1").replace(/\/+$/, "");
export const TOKEN_KEY = "gp_token";
export const UNAUTHORIZED_EVENT = "gp:unauthorized";

export interface ApiIssue {
  loc?: (string | number)[];
  msg?: string;
  type?: string;
}

export class ApiError extends Error {
  status: number;
  detail: string;
  issues: ApiIssue[];
  retryAfter: number | null;

  constructor(status: number, detail: string, issues: ApiIssue[] = [], retryAfter: number | null = null) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.issues = issues;
    this.retryAfter = retryAfter;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
}

/* ------------------------------ token helpers ------------------------------ */

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

function handleUnauthorized(): void {
  setToken(null);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  }
}

/* ------------------------------ request core ------------------------------ */

export type QueryValue = string | number | boolean | null | undefined | (string | number)[];

export function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(query)) {
    if (raw === undefined || raw === null || raw === "") continue;
    if (Array.isArray(raw)) {
      for (const item of raw) params.append(key, String(item));
    } else {
      params.append(key, String(raw));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export interface RawFetchOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
  /** Attach the bearer token when present (default true). */
  auth?: boolean;
}

async function parseError(res: Response): Promise<ApiError> {
  let detail = res.statusText || `Request failed (${res.status})`;
  let issues: ApiIssue[] = [];
  try {
    const text = await res.text();
    if (text) {
      const body = JSON.parse(text) as { detail?: unknown; message?: string };
      if (typeof body.detail === "string") {
        detail = body.detail;
      } else if (Array.isArray(body.detail)) {
        issues = body.detail as ApiIssue[];
        detail = issues
          .map((i) => {
            const loc = (i.loc ?? []).filter((p) => p !== "body" && p !== "query" && p !== "path").join(".");
            return loc ? `${loc}: ${i.msg ?? "invalid value"}` : i.msg ?? "invalid value";
          })
          .join("; ");
      } else if (typeof body.message === "string") {
        detail = body.message;
      }
    }
  } catch {
    /* non-JSON error body */
  }
  const retryHeader = res.headers.get("Retry-After");
  const retryAfter = retryHeader && Number.isFinite(Number(retryHeader)) ? Number(retryHeader) : null;
  if (res.status === 429 && retryAfter) {
    detail = `${detail} (${retryAfter}s)`;
  }
  return new ApiError(res.status, detail, issues, retryAfter);
}

export async function rawFetch(path: string, opts: RawFetchOptions = {}): Promise<Response> {
  const { method = "GET", body, query, signal, auth = true } = opts;
  const url = `${API_BASE}${path}${buildQuery(query)}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = auth ? getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined && body !== null) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: payload, signal, cache: "no-store" });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, "Cannot reach the API server. Check your connection or that the backend is running.");
  }

  if (res.status === 401 && auth) {
    // Only clear the session when a token was actually sent and the call is not an explicit auth attempt.
    if (token && !path.startsWith("/auth/login") && !path.startsWith("/auth/register")) {
      handleUnauthorized();
    }
  }

  if (!res.ok) throw await parseError(res);
  return res;
}

export async function request<T>(path: string, opts: RawFetchOptions = {}): Promise<T> {
  const res = await rawFetch(path, opts);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch {
      return star[1].trim().replace(/^"|"$/g, "");
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  return plain?.[1]?.trim() || fallback;
}

export async function fetchBlob(path: string, opts: RawFetchOptions = {}, fallbackName = "download"): Promise<{ blob: Blob; filename: string }> {
  const res = await rawFetch(path, opts);
  const blob = await res.blob();
  return { blob, filename: filenameFromDisposition(res.headers.get("Content-Disposition"), fallbackName) };
}

export function saveBlob(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ------------------------------ endpoints ------------------------------ */

export interface ProductQuery {
  q?: string;
  category?: string;
  hs_code?: string;
  limit?: number;
  offset?: number;
}

export interface OpportunityQuery {
  category?: string;
  limit?: number;
  w_size?: number;
  w_growth?: number;
  w_momentum?: number;
  w_market?: number;
}

export const api = {
  auth: {
    register: (body: { email: string; password: string; full_name: string; company?: string; locale?: Locale }) =>
      request<TokenResponse>("/auth/register", { method: "POST", body, auth: false }),
    login: (body: { email: string; password: string }) =>
      request<TokenResponse>("/auth/login", { method: "POST", body, auth: false }),
    me: (signal?: AbortSignal) => request<User>("/auth/me", { signal }),
    updateMe: (body: { full_name?: string; company?: string | null; locale?: Locale; current_password?: string; new_password?: string }) =>
      request<User>("/auth/me", { method: "PATCH", body }),
  },

  projects: {
    list: (signal?: AbortSignal) => request<Project[]>("/projects", { signal }),
    create: (body: { name: string; description?: string; product_id?: number; market_code?: string }) =>
      request<Project>("/projects", { method: "POST", body }),
    update: (id: number, body: { name?: string; description?: string; product_id?: number; market_code?: string }) =>
      request<Project>(`/projects/${id}`, { method: "PATCH", body }),
    remove: (id: number) => request<void>(`/projects/${id}`, { method: "DELETE" }),
  },

  products: {
    list: (query: ProductQuery = {}, signal?: AbortSignal) =>
      request<ProductListResponse>("/products", { query: { ...query }, auth: false, signal }),
    categories: (signal?: AbortSignal) => request<CategoryListResponse>("/products/categories", { auth: false, signal }),
    get: (id: number, signal?: AbortSignal) => request<Product>(`/products/${id}`, { auth: false, signal }),
    opportunities: (query: OpportunityQuery = {}, signal?: AbortSignal) =>
      request<ProductOpportunitiesResponse>("/products/opportunities", { query: { ...query }, auth: false, signal }),
  },

  countries: {
    list: (region?: string, signal?: AbortSignal) =>
      request<Country[]>("/countries", { query: { region }, auth: false, signal }),
    get: (code: string, signal?: AbortSignal) => request<CountryDetail>(`/countries/${encodeURIComponent(code)}`, { auth: false, signal }),
  },

  fx: {
    currencies: (signal?: AbortSignal) => request<FxCurrenciesResponse>("/fx/currencies", { auth: false, signal }),
    rates: (base: string, signal?: AbortSignal) =>
      request<FxRatesResponse>("/fx/rates", { query: { base }, auth: false, signal }),
  },

  dashboard: {
    overview: (signal?: AbortSignal) => request<DashboardOverview>("/dashboard/overview", { auth: false, signal }),
  },

  markets: {
    score: (body: MarketScoreRequest, signal?: AbortSignal) =>
      request<MarketScoreResponse>("/markets/score", { method: "POST", body, auth: false, signal }),
    profile: (countryCode: string, productId?: number, signal?: AbortSignal) =>
      request<MarketProfileResponse>(`/markets/${encodeURIComponent(countryCode)}/profile`, {
        query: { product_id: productId },
        auth: false,
        signal,
      }),
  },

  trade: {
    series: (productId: number, countryCode: string, signal?: AbortSignal) =>
      request<TradeSeriesResponse>("/trade/series", { query: { product_id: productId, country_code: countryCode }, auth: false, signal }),
    flows: (productId: number, year?: number, signal?: AbortSignal) =>
      request<TradeFlowsResponse>("/trade/flows", { query: { product_id: productId, year }, auth: false, signal }),
    hsMapping: (q?: string, signal?: AbortSignal) =>
      request<{ items: HsMappingItem[] }>("/trade/hs-mapping", { query: { q }, auth: false, signal }),
  },

  forecast: {
    options: (signal?: AbortSignal) => request<ForecastOptions>("/forecast/options", { auth: false, signal }),
    run: (body: ForecastRequest, signal?: AbortSignal) =>
      request<ForecastResponse>("/forecast", { method: "POST", body, auth: false, signal }),
    modelPerformance: (signal?: AbortSignal) => request<ModelPerformance>("/forecast/model-performance", { auth: false, signal }),
    exportCsv: (params: { product_id: number; country_code: string; model?: ForecastModel; horizon?: number }) =>
      fetchBlob(
        "/forecast/export",
        { query: { product_id: params.product_id, country_code: params.country_code, model: params.model ?? "best", horizon: params.horizon ?? 3 } },
        `globalpilot_forecast_${params.country_code}.csv`,
      ),
  },

  competitors: {
    list: (productId?: number, signal?: AbortSignal) =>
      request<Competitor[]>("/competitors", { query: { product_id: productId }, signal }),
    create: (body: CompetitorInput) => request<Competitor>("/competitors", { method: "POST", body }),
    update: (id: number, body: Partial<CompetitorInput>) => request<Competitor>(`/competitors/${id}`, { method: "PATCH", body }),
    remove: (id: number) => request<void>(`/competitors/${id}`, { method: "DELETE" }),
    importCsv: (productId: number, file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<ImportResult>("/competitors/import", { method: "POST", query: { product_id: productId }, body: form });
    },
    exportCsv: (productId?: number) =>
      fetchBlob("/competitors/export", { query: { product_id: productId } }, "competitors.csv"),
    analyze: (body: { product_id: number; target_price?: number; include_demo?: boolean; currency?: string }, signal?: AbortSignal) =>
      request<CompetitorAnalysis>("/competitors/analyze", { method: "POST", body, signal }),
  },

  suppliers: {
    list: (productId?: number, signal?: AbortSignal) =>
      request<Supplier[]>("/suppliers", { query: { product_id: productId }, signal }),
    create: (body: SupplierInput) => request<Supplier>("/suppliers", { method: "POST", body }),
    update: (id: number, body: Partial<SupplierInput>) => request<Supplier>(`/suppliers/${id}`, { method: "PATCH", body }),
    remove: (id: number) => request<void>(`/suppliers/${id}`, { method: "DELETE" }),
    importCsv: (productId: number, file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<ImportResult>("/suppliers/import", { method: "POST", query: { product_id: productId }, body: form });
    },
    exportCsv: (productId?: number) =>
      fetchBlob("/suppliers/export", { query: { product_id: productId } }, "suppliers.csv"),
    evaluate: (body: { product_id: number; weights?: Partial<SupplierWeights>; include_demo?: boolean; supplier_ids?: number[] }, signal?: AbortSignal) =>
      request<SupplierEvaluation>("/suppliers/evaluate", { method: "POST", body, signal }),
  },

  profitability: {
    // Public endpoint, but attach the bearer token when present so `save: true` can persist a scenario.
    calculate: (body: ProfitabilityInput, signal?: AbortSignal) =>
      request<ProfitabilityResponse>("/profitability/calculate", { method: "POST", body, signal }),
    compare: (body: { scenarios: (ProfitabilityInput & { name: string })[] }, signal?: AbortSignal) =>
      request<ProfitabilityCompareResponse>("/profitability/compare", { method: "POST", body, auth: false, signal }),
    scenarios: (projectId?: number, signal?: AbortSignal) =>
      request<SavedScenario[]>("/profitability/scenarios", { query: { project_id: projectId }, signal }),
    saveScenario: (body: { name: string; product_id?: number; project_id?: number; inputs: Record<string, unknown> }) =>
      request<SavedScenario>("/profitability/scenarios", { method: "POST", body }),
    deleteScenario: (id: number) => request<void>(`/profitability/scenarios/${id}`, { method: "DELETE" }),
  },

  marketing: {
    generate: (body: MarketingRequest, signal?: AbortSignal) =>
      request<MarketingResponse>("/marketing/generate", { method: "POST", body, signal }),
  },

  assistant: {
    chat: (body: AssistantChatRequest, signal?: AbortSignal) =>
      request<AssistantChatResponse>("/assistant/chat", { method: "POST", body, signal }),
  },

  agents: {
    list: (signal?: AbortSignal) => request<AgentInfo[]>("/agents", { auth: false, signal }),
    executions: (query: { limit?: number; agent_key?: string } = {}, signal?: AbortSignal) =>
      request<AgentExecution[]>("/agents/executions", { query: { ...query }, auth: false, signal }),
    run: (body: { agent_key: RunnableAgentKey; input: Record<string, unknown> }) =>
      request<AgentRunResponse>("/agents/run", { method: "POST", body }),
    report: (body: ReportRequest, signal?: AbortSignal) =>
      request<ReportResponse>("/agents/report", { method: "POST", body, signal }),
  },

  reports: {
    list: (signal?: AbortSignal) => request<ReportSummary[]>("/reports", { signal }),
    get: (id: number, signal?: AbortSignal) => request<ReportResponse>(`/reports/${id}`, { signal }),
    pdf: (id: number) => fetchBlob(`/reports/${id}/pdf`, {}, `globalpilot_report_${id}.pdf`),
    remove: (id: number) => request<void>(`/reports/${id}`, { method: "DELETE" }),
  },

  admin: {
    stats: (signal?: AbortSignal) => request<AdminStats>("/admin/stats", { signal }),
    dataSources: (signal?: AbortSignal) => request<DataSource[]>("/admin/data-sources", { signal }),
    refreshDataSource: (key: string) =>
      request<DataSourceRefreshResponse>(`/admin/data-sources/${encodeURIComponent(key)}/refresh`, { method: "POST" }),
    users: (signal?: AbortSignal) => request<AdminUsersResponse>("/admin/users", { signal }),
    updateUser: (id: number, body: { is_active?: boolean; role?: "user" | "admin" }) =>
      request<User>(`/admin/users/${id}`, { method: "PATCH", body }),
    config: (signal?: AbortSignal) => request<AdminConfig>("/admin/config", { signal }),
    updateSettings: (body: AdminSettingsPatch) =>
      request<AdminConfig>("/admin/settings", { method: "PATCH", body }),
  },
};

/** Map an unknown error to a user-facing message (uses API detail when available). */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) return err.detail || err.message;
  if (err instanceof Error) return err.message;
  return String(err ?? "Unknown error");
}
