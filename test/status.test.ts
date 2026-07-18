import { test } from "node:test";
import assert from "node:assert/strict";
import { countByStatus, deriveStatus, statusMeta } from "../src/status.js";

test("deriveStatus: fetching wins over everything", () => {
  assert.equal(
    deriveStatus({ fetchStatus: "fetching", isStale: true, observers: 0 }),
    "fetching",
  );
  assert.equal(
    deriveStatus({ fetchStatus: "fetching", isStale: false, observers: 3 }),
    "fetching",
  );
});

test("deriveStatus: no observers => inactive", () => {
  assert.equal(
    deriveStatus({ fetchStatus: "idle", isStale: true, observers: 0 }),
    "inactive",
  );
  assert.equal(
    deriveStatus({ fetchStatus: "paused", isStale: false, observers: 0 }),
    "inactive",
  );
});

test("deriveStatus: active + stale => stale, active + fresh => fresh", () => {
  assert.equal(
    deriveStatus({ fetchStatus: "idle", isStale: true, observers: 1 }),
    "stale",
  );
  assert.equal(
    deriveStatus({ fetchStatus: "idle", isStale: false, observers: 2 }),
    "fresh",
  );
});

test("statusMeta returns label + color for each status", () => {
  assert.equal(statusMeta("fresh").label, "Fresh");
  assert.equal(statusMeta("fetching").token, "fetching");
  assert.match(statusMeta("stale").color, /^#[0-9a-f]{6}$/i);
  assert.equal(statusMeta("inactive").label, "Inactive");
});

test("countByStatus tallies a list", () => {
  const counts = countByStatus(["fresh", "fresh", "stale", "fetching", "inactive"]);
  assert.equal(counts.fresh, 2);
  assert.equal(counts.stale, 1);
  assert.equal(counts.fetching, 1);
  assert.equal(counts.inactive, 1);
});
