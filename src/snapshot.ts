/**
 * Serialization — turn a live TanStack Query cache (full of class instances,
 * functions, promises and possibly circular data) into a flat, JSON-safe
 * snapshot that can survive `postMessage` and `chrome.runtime` messaging.
 *
 * This module is the crux of the whole tool and is deliberately dependency-free
 * and DOM-free: the exact same code runs in the inspected page (to produce
 * snapshots), in the demo (against a mock cache), and in the unit tests.
 */
import type {
  CacheEvent,
  CacheEventType,
  CacheSnapshot,
  FetchStatus,
  QuerySnapshot,
  QueryStatus,
} from "./types.js";
import { deriveStatus } from "./status.js";
import { truncate } from "./format.js";

/**
 * The minimal structural shape we rely on from a TanStack Query `Query`. We
 * type against a structural interface rather than importing `@tanstack/query-core`
 * so the tool stays zero-dependency and works across query versions.
 */
export interface QueryLike {
  queryHash: string;
  queryKey: unknown;
  state: {
    status: QueryStatus;
    fetchStatus?: FetchStatus;
    dataUpdatedAt?: number;
    errorUpdatedAt?: number;
    data?: unknown;
    error?: unknown;
  };
  isStale?: () => boolean;
  isActive?: () => boolean;
  getObserversCount?: () => number;
  /** Older/newer versions expose observers as an array instead. */
  observers?: unknown[];
}

export interface QueryCacheLike {
  getAll: () => QueryLike[];
  subscribe: (listener: (event: QueryCacheNotifyEvent) => void) => () => void;
}

export interface QueryClientLike {
  getQueryCache: () => QueryCacheLike;
}

/** Shape of the object passed to a `QueryCache.subscribe` listener. */
export interface QueryCacheNotifyEvent {
  type: CacheEventType | string;
  query: QueryLike;
}

export interface SerializeOptions {
  /** Max length of the `dataPreview` JSON string. Default 2000. */
  maxPreviewLength?: number;
  /** Reference clock; injectable for deterministic tests. Default `Date.now`. */
  now?: () => number;
}

const DEFAULT_PREVIEW = 2000;

/** How many observers are watching a query, across API shapes. */
export function observerCount(query: QueryLike): number {
  if (typeof query.getObserversCount === "function") {
    return query.getObserversCount() || 0;
  }
  if (Array.isArray(query.observers)) return query.observers.length;
  return 0;
}

function callIsStale(query: QueryLike): boolean {
  return typeof query.isStale === "function" ? !!query.isStale() : false;
}

function callIsActive(query: QueryLike, observers: number): boolean {
  if (typeof query.isActive === "function") return !!query.isActive();
  return observers > 0;
}

/**
 * JSON-safe stringify that never throws: strips functions, guards circular
 * references, and renders `bigint`/`undefined`/`symbol` as readable tokens.
 */
export function safeStringify(value: unknown): string {
  const seen = new WeakSet<object>();
  const json = JSON.stringify(value, (_key, val) => {
    if (typeof val === "bigint") return `${val.toString()}n`;
    if (typeof val === "function") return "[Function]";
    if (typeof val === "symbol") return val.toString();
    if (val instanceof Date) return val.toISOString();
    if (val && typeof val === "object") {
      if (seen.has(val as object)) return "[Circular]";
      seen.add(val as object);
    }
    return val;
  });
  // `JSON.stringify(undefined)` is `undefined`; normalize to a token.
  return json === undefined ? "undefined" : json;
}

/** Coerce an arbitrary query key into a JSON-safe value (round-trips cleanly). */
export function serializeQueryKey(key: unknown): unknown {
  try {
    return JSON.parse(safeStringify(key));
  } catch {
    return String(key);
  }
}

/** Build a truncated JSON preview of a query's data, or `undefined` if empty. */
export function previewData(
  data: unknown,
  maxLength: number = DEFAULT_PREVIEW,
): string | undefined {
  if (data === undefined) return undefined;
  return truncate(safeStringify(data), maxLength);
}

function stringifyError(error: unknown): string | undefined {
  if (error === undefined || error === null) return undefined;
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === "string") return error;
  return safeStringify(error);
}

/** Serialize a single query into a flat, JSON-safe snapshot. */
export function serializeQuery(
  query: QueryLike,
  options: SerializeOptions = {},
): QuerySnapshot {
  const observers = observerCount(query);
  const isStale = callIsStale(query);
  const isActive = callIsActive(query, observers);
  const fetchStatus: FetchStatus = query.state.fetchStatus ?? "idle";
  const status: QueryStatus = query.state.status;

  return {
    queryHash: query.queryHash,
    queryKey: serializeQueryKey(query.queryKey),
    status,
    fetchStatus,
    isStale,
    isActive,
    observers,
    dataUpdatedAt: query.state.dataUpdatedAt ?? 0,
    errorUpdatedAt: query.state.errorUpdatedAt ?? 0,
    derived: deriveStatus({ fetchStatus, isStale, observers }),
    dataPreview: previewData(query.state.data, options.maxPreviewLength),
    error: stringifyError(query.state.error),
  };
}

/** Serialize an entire cache into a snapshot, sorted by query hash for stable UI. */
export function serializeCache(
  client: QueryClientLike,
  options: SerializeOptions = {},
): CacheSnapshot {
  const now = options.now ?? Date.now;
  const queries = client
    .getQueryCache()
    .getAll()
    .map((q) => serializeQuery(q, options))
    .sort((a, b) => a.queryHash.localeCompare(b.queryHash));
  return { takenAt: now(), queries };
}

const KNOWN_EVENTS = new Set<CacheEventType>([
  "added",
  "removed",
  "updated",
  "observerAdded",
  "observerRemoved",
  "observerResultsUpdated",
  "observerOptionsUpdated",
]);

function normalizeEventType(type: string): CacheEventType {
  return (KNOWN_EVENTS.has(type as CacheEventType)
    ? type
    : "updated") as CacheEventType;
}

/** Serialize a `QueryCache.subscribe` notification into a JSON-safe event. */
export function serializeEvent(
  notify: QueryCacheNotifyEvent,
  id: number,
  now: () => number = Date.now,
): CacheEvent {
  const query = notify.query;
  return {
    id,
    at: now(),
    type: normalizeEventType(notify.type),
    queryHash: query.queryHash,
    queryKey: serializeQueryKey(query.queryKey),
    status: query.state?.status,
    fetchStatus: query.state?.fetchStatus,
  };
}
