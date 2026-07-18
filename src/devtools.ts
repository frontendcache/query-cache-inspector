/**
 * devtools.ts — loaded by `devtools.html` in the DevTools context. Its only job
 * is to register the "Query Cache" panel. The panel's own document
 * (`panel.html` → `panel.ts`) does the real work.
 */
chrome.devtools.panels.create(
  "Query Cache",
  "icons/icon-32.png",
  "panel.html",
  () => {
    // Panel created. Nothing else to do here — the panel page wires itself up.
  },
);

// Keep this file a module (it is loaded via <script type="module">).
export {};
