/**
 * Small pure formatting helpers shared by the panel, the demo, and tests.
 * Nothing here touches the DOM.
 */

/** Render a query key as a compact, readable string (e.g. `["todos", 42]`). */
export function formatQueryKey(key: unknown): string {
  try {
    return JSON.stringify(key) ?? String(key);
  } catch {
    return String(key);
  }
}

/**
 * Human-friendly "time ago" for an epoch-ms timestamp. Returns `"never"` for a
 * falsy timestamp so callers don't have to special-case never-fetched queries.
 */
export function formatRelativeTime(ts: number, now: number = Date.now()): string {
  if (!ts) return "never";
  const diff = Math.max(0, now - ts);
  const sec = Math.floor(diff / 1000);
  if (sec < 1) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

/** Truncate a string to `max` chars with an ellipsis, without throwing. */
export function truncate(value: string, max: number): string {
  if (max <= 1) return value.length > max ? "…" : value;
  return value.length > max ? value.slice(0, max - 1) + "…" : value;
}

/** `HH:MM:SS.mmm` timestamp for the event log. */
export function formatClock(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `.${pad(d.getMilliseconds(), 3)}`
  );
}
