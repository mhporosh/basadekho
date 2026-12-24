/** Small fetch wrapper for the DRF API: JWT with automatic refresh. */

import { API_ORIGIN, request } from "./server";

/** The live socket address, on the backend's host. */
export function socketUrl(access: string) {
  const u = new URL("/ws/", API_ORIGIN);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  u.searchParams.set("token", access);
  return u.toString();
}

type Tokens = { access: string; refresh: string };
const KEY = "basadekho.tokens";

export const tokens = {
  get(): Tokens | null {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "null");
    } catch {
      return null;
    }
  },
  set(t: Tokens) {
    localStorage.setItem(KEY, JSON.stringify(t));
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, data: unknown) {
    super(`API ${status}`);
    this.status = status;
    this.data = data;
  }
}

let onSessionExpired: () => void = () => {};
export function setSessionExpiredHandler(fn: () => void) {
  onSessionExpired = fn;
}

let refreshing: Promise<string | null | undefined> | null = null;

/** A new access token; null when the server refuses (log in again), undefined when it can't be reached. */
export function refreshAccess(): Promise<string | null | undefined> {
  const t = tokens.get();
  if (!t?.refresh) return Promise.resolve(null);
  refreshing ??= request(buildUrl("/api/auth/refresh/"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: t.refresh }),
  })
    .then(async (r) => {
      if (r.status >= 500) return undefined;
      if (!r.ok) return null;
      const data = await r.json();
      tokens.set({ access: data.access, refresh: data.refresh ?? t.refresh });
      return data.access as string;
    })
    .catch(() => undefined)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

type Query = Record<string, string | number | boolean | undefined | null>;
type Options = { method?: string; body?: unknown; form?: FormData; query?: Query };

function buildUrl(path: string, query?: Query) {
  const url = new URL(path.startsWith("/api") ? path : `/api${path}`, API_ORIGIN);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  return url.toString();
}

async function send(path: string, opts: Options, access?: string) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (access) headers.Authorization = `Bearer ${access}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  return request(buildUrl(path, opts.query), { method: opts.method ?? (body ? "POST" : "GET"), headers, body });
}

async function authedFetch(path: string, opts: Options) {
  let res = await send(path, opts, tokens.get()?.access);
  if (res.status === 401 && tokens.get()?.refresh) {
    const fresh = await refreshAccess();
    if (fresh) res = await send(path, opts, fresh);
    else if (fresh === undefined) throw new Error("server unreachable");
    else {
      tokens.clear();
      onSessionExpired();
    }
  }
  return res;
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const res = await authedFetch(path, opts);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/** Private files (NID etc.) need the auth header, so load them as a blob URL. */
export async function blobUrl(path: string): Promise<string> {
  const res = await authedFetch(path, {});
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  return URL.createObjectURL(await res.blob());
}

/** Flatten DRF error bodies into one readable line. */
export function errorText(e: unknown, fallback = "কিছু একটা সমস্যা হয়েছে, আবার চেষ্টা করুন।"): string {
  if (!(e instanceof ApiError)) return fallback;
  if (e.status === 0 || e.status >= 500) return "Server এ সমস্যা হয়েছে, একটু পরে চেষ্টা করুন।";
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(e.data);
  return out.length ? out.join(" ") : fallback;
}

/** Field → first message, for showing errors under inputs. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.data || typeof e.data !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(e.data as Record<string, unknown>)) {
    if (Array.isArray(v) && typeof v[0] === "string") out[k] = v[0];
    else if (typeof v === "string") out[k] = v;
  }
  return out;
}
