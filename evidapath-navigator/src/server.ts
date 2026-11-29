import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// TanStack Start answers page requests whose Accept header names neither text/html nor */*
// (e.g. an AI tool asking for text/markdown) with a 500 "Only HTML requests are supported
// here". Serve those clients the HTML page instead. Server functions keep their own header.
function acceptHtml(request: Request): Request {
  if (request.method !== "GET" && request.method !== "HEAD") return request;
  if (new URL(request.url).pathname.startsWith("/_serverFn/")) return request;
  const accept = request.headers.get("Accept");
  if (!accept || /text\/html|\*\/\*/.test(accept)) return request;
  const headers = new Headers(request.headers);
  headers.set("Accept", `text/html, ${accept}`);
  return new Request(request, { headers });
}

// The staging copy (*.workers.dev) must not compete with evidapath.com in search results.
// Plus baseline security headers on every response the worker builds. No X-Frame-Options or
// frame-ancestors: the site is previewed inside other tools (AI Studio). HSTS only on the
// real domain, without includeSubDomains, so other subdomains aren't forced onto HTTPS.
function finalHeaders(request: Request, response: Response): Response {
  const host = new URL(request.url).hostname;
  const out = new Response(response.body, response);
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  out.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (host === "evidapath.com") out.headers.set("Strict-Transport-Security", "max-age=31536000");
  if (host.endsWith(".workers.dev")) out.headers.set("X-Robots-Tag", "noindex, nofollow");
  return out;
}

// ── Page cache for signed-out visitors ──────────────────────────────────────────
// A page rendered for a visitor without a Supabase session cookie is the same for everyone
// (the session is the only per-visitor input to server rendering), so this worker keeps it
// for a minute and answers repeat visits without rendering again. Signed-in visitors, server
// functions and non-GET requests are never cached. Each worker runs one deploy, so a cached
// page always matches the deployed scripts.
const PAGE_TTL_MS = 60_000;
const PAGE_CACHE_MAX = 100;
const pageCache = new Map<
  string,
  { at: number; status: number; headers: [string, string][]; body: string }
>();

function pageCacheKey(request: Request): string | null {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  if (url.pathname.startsWith("/_serverFn/") || url.pathname.startsWith("/api/")) return null;
  const cookie = request.headers.get("cookie") ?? "";
  if (/(?:^|;\s*)sb-[^=]*=/.test(cookie)) return null;
  return url.pathname + url.search;
}

async function rememberPage(key: string, response: Response): Promise<Response> {
  const type = response.headers.get("content-type") ?? "";
  if (response.status !== 200 || !type.includes("text/html") || response.headers.has("set-cookie"))
    return response;
  const body = await response.text();
  const headers = [...response.headers.entries()];
  if (pageCache.size >= PAGE_CACHE_MAX) pageCache.delete(pageCache.keys().next().value!);
  pageCache.set(key, { at: Date.now(), status: response.status, headers, body });
  return new Response(body, { status: response.status, headers });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const key = pageCacheKey(request);
      const hit = key ? pageCache.get(key) : undefined;
      if (hit && Date.now() - hit.at < PAGE_TTL_MS) {
        const res = new Response(hit.body, { status: hit.status, headers: hit.headers });
        res.headers.set("x-page-cache", "hit");
        return finalHeaders(request, res);
      }
      const handler = await getServerEntry();
      const req = acceptHtml(request);
      const response = await handler.fetch(req, env, ctx);
      const out = await normalizeCatastrophicSsrResponse(response);
      return finalHeaders(req, key ? await rememberPage(key, out) : out);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
