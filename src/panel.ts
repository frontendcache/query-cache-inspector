/**
 * panel.ts — the DevTools "Query Cache" panel. It opens a long-lived port to the
 * background worker (keyed by the inspected tab id), pipes snapshots/events into
 * the shared `InspectorStore`, and mounts the shared renderer. Every non-trivial
 * piece here — serialization, state, rendering — is code shared with the demo.
 */
import type { Envelope } from "./types.js";
import { InspectorStore } from "./store.js";
import { mountInspector } from "./render.js";

const DOCS_URL = "https://www.frontendcache.com/state-architecture-cache-fundamentals/";

const root = document.getElementById("app");
if (!root) throw new Error("panel root #app missing");

const store = new InspectorStore();

const tabId = chrome.devtools.inspectedWindow.tabId;
const port = chrome.runtime.connect({ name: `qci-panel:${tabId}` });

function ping(): void {
  try {
    port.postMessage({ source: "qci-panel", kind: "ping", tabId } satisfies Envelope);
  } catch {
    /* port may be reconnecting */
  }
}

mountInspector(root, store, {
  docsUrl: DOCS_URL,
  onRefresh: ping,
  onClearEvents: () => store.clearEvents(),
});

port.onMessage.addListener((message: Envelope) => {
  if (message.kind === "snapshot" && message.snapshot) {
    store.ingestSnapshot(message.snapshot);
  } else if (message.kind === "event" && message.event) {
    store.ingestEvent(message.event);
  }
});

// The content script may already be injected (panel opened after page load), so
// ask for a fresh snapshot immediately, then whenever the panel regains focus.
ping();
window.addEventListener("focus", ping);
