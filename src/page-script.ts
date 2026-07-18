/**
 * page-script.ts — runs in the inspected page's **MAIN world** (injected as an
 * ES module by the content script). This is the only code with direct access to
 * the app's real `QueryClient`, so it is responsible for:
 *
 *   1. locating the QueryClient,
 *   2. serializing a safe snapshot of the cache, and
 *   3. subscribing to cache events,
 *
 * and relaying both to the content script via `window.postMessage`. It never
 * sends raw cache objects across the boundary — only the JSON-safe output of
 * `serializeCache` / `serializeEvent`.
 */
import type { Envelope } from "./types.js";
import type { QueryClientLike, QueryCacheNotifyEvent } from "./snapshot.js";
import { serializeCache, serializeEvent } from "./snapshot.js";

declare global {
  interface Window {
    /** The documented one-line opt-in: `window.__QUERY_CACHE_INSPECTOR__ = queryClient`. */
    __QUERY_CACHE_INSPECTOR__?: QueryClientLike;
    /** Best-effort auto-detection: the client TanStack devtools may expose. */
    __TANSTACK_QUERY_CLIENT__?: QueryClientLike;
  }
}

const post = (envelope: Envelope): void => {
  window.postMessage(envelope, "*");
};

function findClient(): QueryClientLike | undefined {
  const explicit = window.__QUERY_CACHE_INSPECTOR__;
  if (explicit && typeof explicit.getQueryCache === "function") return explicit;
  const auto = window.__TANSTACK_QUERY_CLIENT__;
  if (auto && typeof auto.getQueryCache === "function") return auto;
  return undefined;
}

function sendSnapshot(client: QueryClientLike): void {
  try {
    post({ source: "qci-page", kind: "snapshot", snapshot: serializeCache(client) });
  } catch (err) {
    post({ source: "qci-page", kind: "not-detected", detail: String(err) });
  }
}

function connect(client: QueryClientLike): void {
  post({ source: "qci-page", kind: "detected", detail: "QueryClient found" });
  sendSnapshot(client);

  let eventId = 0;
  const cache = client.getQueryCache();
  cache.subscribe((notify: QueryCacheNotifyEvent) => {
    try {
      post({
        source: "qci-page",
        kind: "event",
        event: serializeEvent(notify, ++eventId),
      });
      // Every event may change derived status of other rows; resend a snapshot
      // so the table stays exact rather than drifting on the incremental path.
      sendSnapshot(client);
    } catch {
      /* ignore a single bad event */
    }
  });

  // Answer explicit refresh pings from the panel.
  window.addEventListener("message", (ev: MessageEvent<Envelope>) => {
    if (ev.source !== window) return;
    const data = ev.data;
    if (data?.source === "qci-content" && data.kind === "ping") sendSnapshot(client);
  });
}

/**
 * The client can be created after our script runs, so poll briefly before
 * giving up. Once found we stop polling and attach the live subscription.
 */
function bootstrap(): void {
  const immediate = findClient();
  if (immediate) {
    connect(immediate);
    return;
  }
  post({ source: "qci-page", kind: "not-detected", detail: "waiting for QueryClient" });

  let tries = 0;
  const timer = window.setInterval(() => {
    tries += 1;
    const client = findClient();
    if (client) {
      window.clearInterval(timer);
      connect(client);
    } else if (tries > 40) {
      // ~20s at 500ms; stop polling to avoid overhead. A refresh re-injects us.
      window.clearInterval(timer);
    }
  }, 500);
}

bootstrap();
