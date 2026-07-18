import { test } from "node:test";
import assert from "node:assert/strict";
import {
  InspectorStore,
  applyEventToQueries,
  indexSnapshot,
  pushEvent,
  selectQueries,
  selectStatusCounts,
} from "../src/store.js";
import type { CacheEvent, CacheSnapshot, QuerySnapshot } from "../src/types.js";

function qs(hash: string, over: Partial<QuerySnapshot> = {}): QuerySnapshot {
  return {
    queryHash: hash,
    queryKey: JSON.parse(hash),
    status: "success",
    fetchStatus: "idle",
    isStale: false,
    isActive: true,
    observers: 1,
    dataUpdatedAt: 1,
    errorUpdatedAt: 0,
    derived: "fresh",
    ...over,
  };
}

function ev(hash: string, type: CacheEvent["type"], over: Partial<CacheEvent> = {}): CacheEvent {
  return {
    id: 1,
    at: 1,
    type,
    queryHash: hash,
    queryKey: JSON.parse(hash),
    status: "success",
    fetchStatus: "idle",
    ...over,
  };
}

test("pushEvent bounds the log and drops oldest", () => {
  let log: CacheEvent[] = [];
  for (let i = 0; i < 5; i++) log = pushEvent(log, ev('["q"]', "updated", { id: i }), 3);
  assert.equal(log.length, 3);
  assert.deepEqual(
    log.map((e) => e.id),
    [2, 3, 4],
  );
});

test("pushEvent does not mutate the input array", () => {
  const original: CacheEvent[] = [];
  const next = pushEvent(original, ev('["q"]', "added"), 10);
  assert.equal(original.length, 0);
  assert.equal(next.length, 1);
});

test("applyEventToQueries: add then update then remove", () => {
  const map = new Map<string, QuerySnapshot>();
  applyEventToQueries(map, ev('["a"]', "added"));
  applyEventToQueries(map, ev('["b"]', "added"));
  assert.equal(map.size, 2);

  applyEventToQueries(map, ev('["a"]', "updated", { fetchStatus: "fetching" }));
  assert.equal(map.get('["a"]')!.fetchStatus, "fetching");

  applyEventToQueries(map, ev('["a"]', "removed"));
  assert.equal(map.size, 1);
  assert.equal(map.has('["a"]'), false);
});

test("applyEventToQueries preserves richer fields from prior snapshot on update", () => {
  const map = new Map<string, QuerySnapshot>();
  map.set('["a"]', qs('["a"]', { dataPreview: "{\"x\":1}", observers: 4 }));
  applyEventToQueries(map, ev('["a"]', "updated", { fetchStatus: "fetching" }));
  const merged = map.get('["a"]')!;
  assert.equal(merged.dataPreview, "{\"x\":1}");
  assert.equal(merged.observers, 4);
  assert.equal(merged.fetchStatus, "fetching");
});

test("indexSnapshot builds a hash-keyed map", () => {
  const snap: CacheSnapshot = { takenAt: 1, queries: [qs('["a"]'), qs('["b"]')] };
  const map = indexSnapshot(snap);
  assert.equal(map.size, 2);
  assert.equal(map.get('["b"]')!.queryHash, '["b"]');
});

test("InspectorStore ingests snapshots and events and notifies subscribers", () => {
  const store = new InspectorStore(50);
  let renders = 0;
  store.subscribe(() => (renders += 1));

  store.ingestSnapshot({ takenAt: 1, queries: [qs('["a"]'), qs('["b"]')] });
  assert.equal(store.getState().connected, true);
  assert.equal(store.getState().queries.size, 2);

  store.ingestEvent(ev('["c"]', "added"));
  assert.equal(store.getState().queries.size, 3);
  assert.equal(store.getState().events.length, 1);

  store.ingestEvent(ev('["a"]', "removed"));
  assert.equal(store.getState().queries.size, 2);
  assert.equal(renders >= 3, true);
});

test("clearEvents empties the log but keeps queries", () => {
  const store = new InspectorStore();
  store.ingestSnapshot({ takenAt: 1, queries: [qs('["a"]')] });
  store.ingestEvent(ev('["a"]', "updated"));
  assert.equal(store.getState().events.length, 1);
  store.clearEvents();
  assert.equal(store.getState().events.length, 0);
  assert.equal(store.getState().queries.size, 1);
});

test("selectQueries sorts by hash; selectStatusCounts tallies derived status", () => {
  const store = new InspectorStore();
  store.ingestSnapshot({
    takenAt: 1,
    queries: [
      qs('["z"]', { derived: "stale" }),
      qs('["a"]', { derived: "fresh" }),
      qs('["m"]', { derived: "fetching" }),
    ],
  });
  const sorted = selectQueries(store.getState()).map((q) => q.queryHash);
  assert.deepEqual(sorted, ['["a"]', '["m"]', '["z"]']);

  const counts = selectStatusCounts(store.getState());
  assert.equal(counts.fresh, 1);
  assert.equal(counts.stale, 1);
  assert.equal(counts.fetching, 1);
  assert.equal(counts.inactive, 0);
});
