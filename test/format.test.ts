import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatClock,
  formatQueryKey,
  formatRelativeTime,
  truncate,
} from "../src/format.js";

test("formatRelativeTime buckets seconds/minutes/hours/days", () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTime(0, now), "never");
  assert.equal(formatRelativeTime(now, now), "just now");
  assert.equal(formatRelativeTime(now - 5_000, now), "5s ago");
  assert.equal(formatRelativeTime(now - 120_000, now), "2m ago");
  assert.equal(formatRelativeTime(now - 3 * 3_600_000, now), "3h ago");
  assert.equal(formatRelativeTime(now - 2 * 86_400_000, now), "2d ago");
});

test("truncate adds an ellipsis only when needed", () => {
  assert.equal(truncate("hello", 10), "hello");
  assert.equal(truncate("hello world", 5), "hell…");
  assert.equal(truncate("hello", 5), "hello");
});

test("formatQueryKey renders JSON and survives non-serializable input", () => {
  assert.equal(formatQueryKey(["todos", 1]), '["todos",1]');
  assert.equal(formatQueryKey({ a: 1 }), '{"a":1}');
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.equal(typeof formatQueryKey(circular), "string");
});

test("formatClock returns HH:MM:SS.mmm", () => {
  assert.match(formatClock(1_700_000_000_000), /^\d{2}:\d{2}:\d{2}\.\d{3}$/);
});
