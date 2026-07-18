/**
 * The inspector store — a tiny, framework-free state container that both the
 * DevTools panel and the standalone demo drive. It keeps:
 *
 *   - a map of the current queries (keyed by `queryHash`), and
 *   - a bounded, append-only log of cache events.
 *
 * Everything here is pure/DOM-free and exhaustively unit-tested. The panel wires
 * a render callback to `subscribe`; the demo does the same. That's the reuse.
 */
import type {
  CacheEvent,
  CacheSnapshot,
  DerivedStatus,
  QuerySnapshot,
} from "./types.js";

export const DEFAULT_MAX_EVENTS = 200;

export interface InspectorState {
  /** Current queries, keyed by hash. */
  queries: Map<string, QuerySnapshot>;
  /** Most-recent-last event log, bounded to `maxEvents`. */
  events: CacheEvent[];
  /** Whether a page-side cache has been detected yet. */
  connected: boolean;
  maxEvents: number;
}

export function createState(maxEvents: number = DEFAULT_MAX_EVENTS): InspectorState {
  return { queries: new Map(), events: [], connected: false, maxEvents };
}

/** Index a snapshot's queries into a fresh map (pure). */
export function indexSnapshot(snapshot: CacheSnapshot): Map<string, QuerySnapshot> {
  const map = new Map<string, QuerySnapshot>();
  for (const q of snapshot.queries) map.set(q.queryHash, q);
  return map;
}

/**
 * Apply a bounded push to an event log, returning a NEW array. Oldest events are
 * dropped once `max` is exceeded. Pure — does not mutate `events`.
 */
export function pushEvent(
  events: CacheEvent[],
  event: CacheEvent,
  max: number = DEFAULT_MAX_EVENTS,
): CacheEvent[] {
  const next = events.concat(event);
  return next.length > max ? next.slice(next.length - max) : next;
}

/**
 * Fold a single cache event into a query map, MUTATING and returning it. This is
 * the incremental path used between full snapshots:
 *
 *   - `removed`                      → delete the entry
 *   - everything else (added/updated) → upsert from the event's status fields,
 *     preserving any richer fields (data preview, timestamps) from the last full
 *     snapshot when the hashes match.
 */
export function applyEventToQueries(
  queries: Map<string, QuerySnapshot>,
  event: CacheEvent,
): Map<string, QuerySnapshot> {
  if (event.type === "removed") {
    queries.delete(event.queryHash);
    return queries;
  }
  const existing = queries.get(event.queryHash);
  const merged: QuerySnapshot = {
    queryHash: event.queryHash,
    queryKey: event.queryKey,
    status: event.status ?? existing?.status ?? "pending",
    fetchStatus: event.fetchStatus ?? existing?.fetchStatus ?? "idle",
    isStale: existing?.isStale ?? false,
    isActive: existing?.isActive ?? false,
    observers: existing?.observers ?? 0,
    dataUpdatedAt: existing?.dataUpdatedAt ?? 0,
    errorUpdatedAt: existing?.errorUpdatedAt ?? 0,
    derived: existing?.derived ?? "inactive",
    dataPreview: existing?.dataPreview,
    error: existing?.error,
  };
  queries.set(event.queryHash, merged);
  return queries;
}

type Listener = (state: InspectorState) => void;

/**
 * A minimal observable wrapper around `InspectorState`. `ingestSnapshot` /
 * `ingestEvent` are the two inputs; `subscribe` fires the render callback.
 */
export class InspectorStore {
  private state: InspectorState;
  private listeners = new Set<Listener>();

  constructor(maxEvents: number = DEFAULT_MAX_EVENTS) {
    this.state = createState(maxEvents);
  }

  getState(): InspectorState {
    return this.state;
  }

  /** Replace the query map from a full snapshot and mark connected. */
  ingestSnapshot(snapshot: CacheSnapshot): void {
    this.state.queries = indexSnapshot(snapshot);
    this.state.connected = true;
    this.emit();
  }

  /** Append an event and fold it into the query map. */
  ingestEvent(event: CacheEvent): void {
    this.state.events = pushEvent(this.state.events, event, this.state.maxEvents);
    applyEventToQueries(this.state.queries, event);
    this.state.connected = true;
    this.emit();
  }

  clearEvents(): void {
    this.state.events = [];
    this.emit();
  }

  reset(): void {
    this.state = createState(this.state.maxEvents);
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l(this.state);
  }
}

/** Convenience selector: current queries sorted by hash. */
export function selectQueries(state: InspectorState): QuerySnapshot[] {
  return [...state.queries.values()].sort((a, b) =>
    a.queryHash.localeCompare(b.queryHash),
  );
}

/** Convenience selector: counts of each derived status among current queries. */
export function selectStatusCounts(
  state: InspectorState,
): Record<DerivedStatus, number> {
  const counts: Record<DerivedStatus, number> = {
    fresh: 0,
    stale: 0,
    fetching: 0,
    inactive: 0,
  };
  for (const q of state.queries.values()) counts[q.derived] += 1;
  return counts;
}
