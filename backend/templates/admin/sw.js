// Service worker for /admin only. When Render has put the server to sleep it answers with its own
// error page; this shows ours (admin/waking.html) instead, which opens the admin once the server is up.
const WAITING = {{ page|safe }};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waiting = () => new Response(WAITING, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
// Django marks every admin answer (core/middleware.py). A redirect's headers can't be read, but Render's error pages never redirect.
const fromDjango = (r) => r.type === "opaqueredirect" || r.headers.has("X-BasaDekho");

async function ping() {
  try {
    const r = await fetch("/api/health/", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    return r.ok && (await r.json()).ok === true;
  } catch {
    return false;
  }
}

async function open(request) {
  const answer = fetch(request).then((r) => (fromDjango(r) ? r : waiting()), waiting);
  const first = await Promise.race([answer, sleep(4000)]);
  if (first) return first;
  // Nothing yet: either a slow page on a running server, or Render is holding the request.
  return (await ping()) ? answer : waiting();
}

// Saving a form after a long break: wake the server first, so what was typed is not lost.
async function submit(request) {
  const end = Date.now() + 120000;
  while (!(await ping()) && Date.now() < end) await sleep(2000);
  return fetch(request).then((r) => (fromDjango(r) ? r : waiting()), waiting);
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(e.request.method === "GET" ? open(e.request) : submit(e.request));
});
