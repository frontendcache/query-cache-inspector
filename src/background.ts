/**
 * background.ts — the MV3 service worker that routes messages between content
 * scripts and DevTools panels. It exists purely because a DevTools panel and a
 * content script cannot talk directly: the panel opens a long-lived port keyed
 * by the inspected tab id, and the worker forwards each content-script message
 * to the matching panel (and panel pings back down to the tab).
 *
 * No host permissions are used — `chrome.tabs.sendMessage(tabId, …)` targets a
 * tab that already has our content script, which needs no extra grant.
 */
import type { Envelope } from "./types.js";

const PORT_PREFIX = "qci-panel:";

/** tabId -> the connected DevTools panel port for that tab. */
const panels = new Map<number, chrome.runtime.Port>();

chrome.runtime.onConnect.addListener((port) => {
  if (!port.name.startsWith(PORT_PREFIX)) return;
  const tabId = Number(port.name.slice(PORT_PREFIX.length));
  if (!Number.isFinite(tabId)) return;

  panels.set(tabId, port);

  port.onMessage.addListener((message: Envelope) => {
    // The only thing a panel sends up is a refresh ping; push it to the tab.
    if (message?.kind === "ping") {
      chrome.tabs
        .sendMessage(tabId, { source: "qci-background", kind: "ping" } satisfies Envelope)
        .catch(() => {
          /* the tab may have no content script yet; ignore */
        });
    }
  });

  port.onDisconnect.addListener(() => {
    if (panels.get(tabId) === port) panels.delete(tabId);
  });
});

// Content script -> background -> the panel watching that tab.
chrome.runtime.onMessage.addListener((message: Envelope, sender) => {
  if (message?.source !== "qci-page") return;
  const tabId = sender.tab?.id;
  if (tabId === undefined) return;
  const port = panels.get(tabId);
  if (!port) return;
  try {
    port.postMessage(message);
  } catch {
    panels.delete(tabId);
  }
});
