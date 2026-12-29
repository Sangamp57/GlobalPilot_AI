import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_BASE, ApiError, api, buildQuery, describeError, filenameFromDisposition, getToken, rawFetch, request, setToken, TOKEN_KEY,
  UNAUTHORIZED_EVENT,
} from "@/lib/api";

interface FakeResponseInit {
  status?: number;
  statusText?: string;
  body?: string;
  headers?: Record<string, string>;
}

function fakeResponse({ status = 200, statusText = "OK", body = "", headers = {} }: FakeResponseInit = {}): Response {
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    headers: { get: (name: string) => lower[name.toLowerCase()] ?? null },
    text: async () => body,
    blob: async () => new Blob([body]),
  } as unknown as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("token storage", () => {
  it("stores and clears the token under gp_token", () => {
    expect(TOKEN_KEY).toBe("gp_token");
    expect(getToken()).toBeNull();
    setToken("abc");
    expect(getToken()).toBe("abc");
    expect(window.localStorage.getItem("gp_token")).toBe("abc");
    setToken(null);
    expect(getToken()).toBeNull();
  });
});

describe("buildQuery", () => {
  it("returns an empty string when there is nothing to encode", () => {
    expect(buildQuery()).toBe("");
    expect(buildQuery({})).toBe("");
    expect(buildQuery({ a: undefined, b: null, c: "" })).toBe("");
  });

  it("encodes scalars, booleans and zero values", () => {
    expect(buildQuery({ q: "solar panel", limit: 10, offset: 0, flag: true })).toBe("?q=solar+panel&limit=10&offset=0&flag=true");
  });

  it("appends array values as repeated keys", () => {
    expect(buildQuery({ country_codes: ["US", "DE"], limit: 5 })).toBe("?country_codes=US&country_codes=DE&limit=5");
  });
});

describe("request", () => {
  it("calls the API base URL with bearer auth and JSON headers", async () => {
    setToken("tok-123");
    fetchMock.mockResolvedValue(fakeResponse({ body: JSON.stringify({ id: 7 }) }));

    const result = await request<{ id: number }>("/products/7");

    expect(result).toEqual({ id: 7 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/products/7`);
    expect(init.method).toBe("GET");
    expect(init.cache).toBe("no-store");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer tok-123");
    expect(headers.Accept).toBe("application/json");
    expect(headers["Content-Type"]).toBeUndefined();
  });

  it("serializes JSON bodies and query strings", async () => {
    fetchMock.mockResolvedValue(fakeResponse({ body: JSON.stringify({ ok: true }) }));

    await request("/markets/score", { method: "POST", body: { product_id: 3 }, query: { dry_run: true }, auth: false });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/markets/score?dry_run=true`);
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ product_id: 3 }));
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("returns undefined for 204 and empty bodies", async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 204, statusText: "No Content" }));
    await expect(request("/projects/1", { method: "DELETE" })).resolves.toBeUndefined();

    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: "" }));
    await expect(request("/empty")).resolves.toBeUndefined();
  });

  it("wraps network failures into an ApiError with status 0", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const err = await request("/products").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(0);
    expect((err as ApiError).isNetwork).toBe(true);
  });

  it("rethrows aborts instead of wrapping them", async () => {
    const abort = new DOMException("Aborted", "AbortError");
    fetchMock.mockRejectedValue(abort);
    await expect(request("/slow")).rejects.toBe(abort);
  });
});

describe("error parsing", () => {
  it("uses string detail payloads", async () => {
    fetchMock.mockResolvedValue(fakeResponse({ status: 404, statusText: "Not Found", body: JSON.stringify({ detail: "Product not found" }) }));
    await expect(request("/products/999")).rejects.toMatchObject({ status: 404, detail: "Product not found" });
  });

  it("formats validation issue arrays", async () => {
    fetchMock.mockResolvedValue(
      fakeResponse({
        status: 422,
        body: JSON.stringify({
          detail: [
            { loc: ["body", "selling_price"], msg: "must be greater than 0" },
            { loc: ["query", "limit"], msg: "too large" },
            { msg: "bad request" },
          ],
        }),
      }),
    );
    const err = (await request("/profitability/calculate", { method: "POST", body: {} }).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(err.detail).toBe("selling_price: must be greater than 0; limit: too large; bad request");
    expect(err.issues).toHaveLength(3);
  });

  it("accepts message payloads and plain-text fallbacks", async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 400, body: JSON.stringify({ message: "Quota exceeded" }) }));
    await expect(request("/x")).rejects.toMatchObject({ detail: "Quota exceeded" });

    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 500, statusText: "Server Error", body: "not json" }));
    await expect(request("/x")).rejects.toMatchObject({ status: 500, detail: "Server Error" });
  });

  it("includes Retry-After seconds on 429 responses", async () => {
    fetchMock.mockResolvedValue(
      fakeResponse({ status: 429, statusText: "Too Many Requests", body: JSON.stringify({ detail: "Rate limit exceeded" }), headers: { "Retry-After": "30" } }),
    );
    const err = (await request("/auth/login", { auth: false }).catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(429);
    expect(err.retryAfter).toBe(30);
    expect(err.detail).toBe("Rate limit exceeded (30s)");
  });
});

describe("401 handling", () => {
  it("clears the token and emits gp:unauthorized for authenticated calls", async () => {
    setToken("expired-token");
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValue(fakeResponse({ status: 401, statusText: "Unauthorized", body: JSON.stringify({ detail: "Token expired" }) }));

    await expect(request("/reports")).rejects.toMatchObject({ status: 401 });

    expect(getToken()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it("does not clear the session when no token was sent", async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValue(fakeResponse({ status: 401, body: JSON.stringify({ detail: "Unauthorized" }) }));

    await expect(request("/admin/stats")).rejects.toMatchObject({ status: 401 });

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it("does not clear the session for failed login attempts", async () => {
    setToken("existing-token");
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValue(fakeResponse({ status: 401, body: JSON.stringify({ detail: "Invalid email or password" }) }));

    await expect(api.auth.login({ email: "demo@globalpilot.ai", password: "wrong" })).rejects.toMatchObject({
      status: 401,
      detail: "Invalid email or password",
    });

    expect(getToken()).toBe("existing-token");
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});

describe("api client endpoint mapping", () => {
  it("posts report requests and encodes path params", async () => {
    setToken("tok");
    fetchMock.mockImplementation(async () => fakeResponse({ body: JSON.stringify({ id: 1 }) }));

    await api.markets.profile("US", 4, undefined);
    let [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/markets/US/profile?product_id=4`);
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();

    await api.reports.remove(9);
    [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/reports/9`);
    expect(init.method).toBe("DELETE");

    await api.admin.refreshDataSource("comtrade");
    [url, init] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/admin/data-sources/comtrade/refresh`);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("downloads report PDFs as blobs with the server filename", async () => {
    fetchMock.mockResolvedValue(
      fakeResponse({ body: "%PDF-1.4", headers: { "Content-Disposition": "attachment; filename=\"gp_report.pdf\"; filename*=UTF-8''globalpilot%20report.pdf" } }),
    );
    const { blob, filename } = await api.reports.pdf(12);
    expect(filename).toBe("globalpilot report.pdf");
    expect(await blob.text()).toBe("%PDF-1.4");
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/reports/12/pdf`);
  });

  it("uploads CSV files as multipart form data without a JSON content type", async () => {
    fetchMock.mockResolvedValue(fakeResponse({ body: JSON.stringify({ imported: 2 }) }));
    const file = new File(["name,price\nA,1\n"], "suppliers.csv", { type: "text/csv" });
    const res = await api.suppliers.importCsv(5, file);
    expect(res).toEqual({ imported: 2 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/suppliers/import?product_id=5`);
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });
});

describe("filenameFromDisposition", () => {
  it("prefers RFC 5987 filename* and decodes it", () => {
    expect(filenameFromDisposition("attachment; filename=\"fallback.pdf\"; filename*=UTF-8''%E4%B8%AD%E6%96%87.pdf", "x.pdf")).toBe("中文.pdf");
  });

  it("falls back to the plain filename or the provided default", () => {
    expect(filenameFromDisposition("attachment; filename=report.csv", "x.csv")).toBe("report.csv");
    expect(filenameFromDisposition(null, "x.csv")).toBe("x.csv");
    expect(filenameFromDisposition("inline", "x.csv")).toBe("x.csv");
  });
});

describe("describeError", () => {
  it("prefers the API detail message", () => {
    expect(describeError(new ApiError(400, "Bad input"))).toBe("Bad input");
    expect(describeError(new Error("Network down"))).toBe("Network down");
    expect(describeError("plain")).toBe("plain");
    expect(describeError(null)).toBe("Unknown error");
  });
});

describe("rawFetch", () => {
  it("returns the raw response on success", async () => {
    fetchMock.mockResolvedValue(fakeResponse({ status: 200, body: "ok" }));
    const res = await rawFetch("/anything");
    expect(res.status).toBe(200);
  });
});
