import { test } from "node:test";
import assert from "node:assert/strict";
import {
  observerCount,
  previewData,
  safeStringify,
  serializeCache,
  serializeEvent,
  serializeQuery,
  serializeQueryKey,
  type QueryClientLike,
  type QueryLike,
} from "../src/snapshot.js";

const FIXED = 1_700_000_000_000;

function fakeQuery(over: Partial<QueryLike> & { queryKey: unknown }): QueryLike {
  const observers = (over as { observers?: number }).observers ?? 1;
  return {
    queryHash: JSON.stringify(over.queryKey),
    queryKey: over.queryKey,
    state: {
      status: "success",
      fetchStatus: "idle",
      dataUpdatedAt: FIXED,
      errorUpdatedAt: 0,
      data: undefined,
      ...(over.state ?? {}),
    },
    isStale: over.isStale ?? (() => false),
    getObserversCount: () => observers,
  } as QueryLike;
}

test("serializeQuery produces a flat JSON-safe snapshot with derived status", () => {
  const snap = serializeQuery(
    fakeQuery({
      queryKey: ["todos", 1],
      state: { status: "success", fetchStatus: "idle", dataUpdatedAt: FIXED, data: { a: 1 } },
    }),
  );
  assert.equal(snap.queryHash, '["todos",1]');
  assert.deepEqual(snap.queryKey, ["todos", 1]);
  assert.equal(snap.status, "success");
  assert.equal(snap.observers, 1);
  assert.equal(snap.derived, "fresh");
  assert.equal(snap.dataPreview, '{"a":1}');
});

test("serializeQuery derives fetching / stale / inactive correctly", () => {
  const fetching = serializeQuery(
    fakeQuery({ queryKey: ["x"], state: { status: "pending", fetchStatus: "fetching" } }),
  );
  assert.equal(fetching.derived, "fetching");

  const stale = serializeQuery(
    fakeQuery({ queryKey: ["y"], isStale: () => true }),
  );
  assert.equal(stale.derived, "stale");
  assert.equal(stale.isStale, true);

  const inactive = serializeQuery({
    queryHash: '["z"]',
    queryKey: ["z"],
    state: { status: "success", fetchStatus: "idle" },
    getObserversCount: () => 0,
    isStale: () => true,
  });
  assert.equal(inactive.derived, "inactive");
  assert.equal(inactive.isActive, false);
});

test("serializeQuery captures error state", () => {
  const snap = serializeQuery(
    fakeQuery({
      queryKey: ["boom"],
      state: { status: "error", fetchStatus: "idle", error: new Error("kaboom") },
    }),
  );
  assert.equal(snap.status, "error");
  assert.equal(snap.error, "kaboom");
});

test("observerCount handles getObserversCount, observers array, and neither", () => {
  assert.equal(observerCount({ getObserversCount: () => 5 } as QueryLike), 5);
  assert.equal(observerCount({ observers: [1, 2, 3] } as unknown as QueryLike), 3);
  assert.equal(observerCount({ queryKey: [] } as unknown as QueryLike), 0);
});

test("safeStringify guards circular refs, functions, bigint, dates", () => {
  const circular: Record<string, unknown> = { name: "root" };
  circular.self = circular;
  const out = safeStringify(circular);
  assert.match(out, /\[Circular\]/);
  assert.match(safeStringify({ fn: () => 1 }), /\[Function\]/);
  assert.match(safeStringify({ big: 10n }), /10n/);
  assert.match(safeStringify({ d: new Date(FIXED) }), /\d{4}-\d{2}-\d{2}T/);
  assert.equal(safeStringify(undefined), "undefined");
});

test("serializeQueryKey round-trips to a JSON-safe value", () => {
  assert.deepEqual(serializeQueryKey(["a", { b: 2 }]), ["a", { b: 2 }]);
  // Functions inside a key are stripped to a token, not thrown on.
  const out = serializeQueryKey(["a", () => 1]) as unknown[];
  assert.equal(out[0], "a");
  assert.equal(out[1], "[Function]");
});

test("previewData truncates long payloads and skips undefined", () => {
  assert.equal(previewData(undefined), undefined);
  const long = previewData({ s: "x".repeat(100) }, 20);
  assert.ok(long !== undefined && long.length === 20);
  assert.ok(long.endsWith("…"));
});

test("serializeCache sorts by hash and stamps takenAt from injected clock", () => {
  const client: QueryClientLike = {
    getQueryCache: () => ({
      getAll: () => [
        fakeQuery({ queryKey: ["zebra"] }),
        fakeQuery({ queryKey: ["apple"] }),
      ],
      subscribe: () => () => {},
    }),
  };
  const snap = serializeCache(client, { now: () => FIXED });
  assert.equal(snap.takenAt, FIXED);
  assert.equal(snap.queries.length, 2);
  assert.equal(snap.queries[0]!.queryHash, '["apple"]');
  assert.equal(snap.queries[1]!.queryHash, '["zebra"]');
});

test("serializeEvent normalizes unknown types to 'updated' and keeps known ones", () => {
  const q = fakeQuery({ queryKey: ["todos"] });
  const added = serializeEvent({ type: "added", query: q }, 1, () => FIXED);
  assert.equal(added.type, "added");
  assert.equal(added.id, 1);
  assert.equal(added.at, FIXED);
  assert.deepEqual(added.queryKey, ["todos"]);

  const weird = serializeEvent({ type: "somethingNew", query: q }, 2, () => FIXED);
  assert.equal(weird.type, "updated");
});
