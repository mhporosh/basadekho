/**
 * The free Render server sleeps after 15 quiet minutes and needs up to a minute to start again.
 * Requests go through `request`, which wakes it and waits, so pages load by themselves without a reload.
 */
import { useSyncExternalStore } from "react";

/**
 * Where the backend lives. Empty in development (Vite proxies /api, /admin/ and /ws);
 * in production the full Render address, e.g. https://basadekho-api.onrender.com
 */
export const API_ORIGIN = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "") || window.location.origin;

/** "waking": worth telling the visitor. "slow": it is taking longer than a normal start. */
export type ServerStatus = "up" | "waking" | "slow";

const IDLE = 10 * 60_000; // after this long without an answer the server may be asleep
const SHOW_AFTER = 1200; // an awake server answers sooner, so the visitor sees nothing
const SLOW_AFTER = 90_000;
const MAX_HOLD = 120_000; // a form is held back this long at most

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let status: ServerStatus = "up";
const watchers = new Set<() => void>();
function setStatus(s: ServerStatus) {
  status = s;
  watchers.forEach((fn) => fn());
}

export function useServerStatus() {
  return useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => {
        watchers.delete(fn);
      };
    },
    () => status,
  );
}

let lastAnswer = 0;
let waking: Promise<void> | null = null;

async function ping() {
  try {
    const r = await fetch(`${API_ORIGIN}/api/health/`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return r.ok && (await r.json()).ok === true; // Render's own "starting" page is not JSON
  } catch {
    return false;
  }
}

/** Calls the server until it answers. Never rejects; callers at the same time share one loop. */
export function wake(): Promise<void> {
  waking ??= (async () => {
    const show = setTimeout(() => setStatus("waking"), SHOW_AFTER);
    const slow = setTimeout(() => setStatus("slow"), SLOW_AFTER);
    while (!(await ping())) await sleep(status === "slow" ? 5000 : 2000);
    clearTimeout(show);
    clearTimeout(slow);
    lastAnswer = Date.now();
    waking = null;
    setStatus("up");
  })();
  return waking;
}

const maybeAsleep = () => Date.now() - lastAnswer > IDLE;

/** Start waking the server before the visitor needs it: on page load and on coming back to the tab. */
export function keepReady() {
  const check = () => document.visibilityState === "visible" && maybeAsleep() && void wake();
  check();
  document.addEventListener("visibilitychange", check);
}

const fromGateway = (r: Response) => r.status >= 502 && r.status <= 504;

/** fetch() that waits for a sleeping server. Only reads are repeated; a form is never sent twice. */
export async function request(url: string, init: RequestInit = {}): Promise<Response> {
  if (maybeAsleep()) await Promise.race([wake(), sleep(MAX_HOLD)]);
  const send = async () => {
    const res = await fetch(url, init);
    if (!fromGateway(res)) lastAnswer = Date.now();
    return res;
  };
  if ((init.method ?? "GET") !== "GET") return send();
  const res = await send().catch(() => null); // Render's error page has no CORS headers, so fetch() throws
  if (res && !fromGateway(res)) return res;
  await wake();
  return send();
}
