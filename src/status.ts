/**
 * Status derivation — the one place that decides which colored badge a query
 * gets. Pure and DOM-free so it can be unit-tested and reused everywhere.
 */
import type { DerivedStatus, FetchStatus } from "./types.js";

/** The minimal shape needed to derive a badge status. */
export interface StatusInput {
  fetchStatus: FetchStatus;
  isStale: boolean;
  observers: number;
}

/**
 * Derive the single human-facing status. Priority order matters:
 *
 * 1. `fetching`  — a request is in flight *right now*, regardless of anything
 *    else; this is the most useful thing to surface.
 * 2. `inactive`  — no observers are mounted, so the entry is just sitting in
 *    the cache waiting for gc. Shown grey.
 * 3. `stale`     — active and past its `staleTime`; the next observer mount or
 *    focus will refetch it.
 * 4. `fresh`     — active and within `staleTime`.
 */
export function deriveStatus(input: StatusInput): DerivedStatus {
  if (input.fetchStatus === "fetching") return "fetching";
  if (input.observers <= 0) return "inactive";
  if (input.isStale) return "stale";
  return "fresh";
}

export interface StatusMeta {
  label: string;
  /** CSS custom-property-friendly token used for badge coloring. */
  token: DerivedStatus;
  /** Fallback hex, used by the demo/panel CSS and any inline styling. */
  color: string;
}

const META: Record<DerivedStatus, StatusMeta> = {
  fresh: { label: "Fresh", token: "fresh", color: "#1f9d55" },
  stale: { label: "Stale", token: "stale", color: "#c98a00" },
  fetching: { label: "Fetching", token: "fetching", color: "#2563eb" },
  inactive: { label: "Inactive", token: "inactive", color: "#6b7280" },
};

/** Presentation metadata (label + color) for a derived status. */
export function statusMeta(status: DerivedStatus): StatusMeta {
  return META[status];
}

/** Count queries by their derived status — used for the panel header summary. */
export function countByStatus(
  statuses: DerivedStatus[],
): Record<DerivedStatus, number> {
  const counts: Record<DerivedStatus, number> = {
    fresh: 0,
    stale: 0,
    fetching: 0,
    inactive: 0,
  };
  for (const s of statuses) counts[s] += 1;
  return counts;
}
