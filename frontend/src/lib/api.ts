// Browser API client. Calls go to /api/v1 on the same origin (proxied to Flask), so the
// session cookie is HttpOnly and never readable from JavaScript.

export class ApiError extends Error {
  constructor(message: string, public status: number, public fields: Record<string, string> = {}) {
    super(message);
  }
}

export interface Page<T> {
  data: T[];
  meta: { page: number; perPage: number; total: number; pages: number };
}

let csrf: string | null = null;
export const setCsrf = (t: string | null) => { csrf = t; };

async function ensureCsrf() {
  if (csrf) return csrf;
  const r = await fetch("/api/v1/auth/csrf", { credentials: "same-origin" });
  csrf = ((await r.json()) as { csrfToken: string }).csrfToken;
  return csrf;
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T & { csrfToken?: string }> {
  const method = opts.method ?? "GET";
  if (process.env.NEXT_PUBLIC_DEMO === "1") {
    // Browser-only demo build: no server exists, so a built-in sample-data backend answers.
    const { demoRequest } = await import("@/lib/demo/server");
    return (await demoRequest(method, path, opts.body)) as T & { csrfToken?: string };
  }
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = await ensureCsrf();
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { method, headers, credentials: "same-origin",
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError("Cannot reach the server. Check that the backend is running.", 0);
  }
  let json: Record<string, unknown> = {};
  try { json = await res.json(); } catch { /* non-JSON error page */ }
  if (typeof json.csrfToken === "string") csrf = json.csrfToken;
  if (!res.ok) {
    if (res.status === 403 && String(json.message).includes("CSRF")) csrf = null;
    throw new ApiError(String(json.message ?? `Request failed (${res.status}).`), res.status,
      (json.errors as Record<string, string>) ?? {});
  }
  return json as T & { csrfToken?: string };
}

/** Group digits for display only. Money stays a string end to end; it is never turned into a float. */
export function fmtMoney(value: string | undefined | null, currency = ""): string {
  if (value == null) return "-";
  const [int, dec = "00"] = value.split(".");
  const neg = int.startsWith("-");
  const grouped = int.replace("-", "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${currency ? currency + " " : ""}${neg ? "-" : ""}${grouped}.${dec.padEnd(2, "0").slice(0, 2)}`;
}

export const fmtQty = (v: string) => v.replace(/\.?0+$/, "") || "0";
export const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
