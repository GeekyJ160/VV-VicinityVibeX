import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_MESSAGE_LENGTH,
  advanceReceiveCursor,
  latestCursor,
  mergeMessages,
  validateMessageText,
} from "./live-chat.ts";

test("validateMessageText trims and rejects empty, non-string, and too-long text", () => {
  assert.deepEqual(validateMessageText("  hi  "), { ok: true, text: "hi" });
  assert.equal(validateMessageText("   ").ok, false);
  assert.equal(validateMessageText(42).ok, false);
  assert.equal(validateMessageText("a".repeat(MAX_MESSAGE_LENGTH)).ok, true);
  assert.equal(validateMessageText("a".repeat(MAX_MESSAGE_LENGTH + 1)).ok, false);
});

test("mergeMessages dedupes by id and keeps time order", () => {
  const a = { id: "a", createdAt: "2026-01-01T00:00:01.000Z", text: "old" };
  const b = { id: "b", createdAt: "2026-01-01T00:00:02.000Z", text: "b" };
  const a2 = { ...a, text: "new" };
  const merged = mergeMessages([b, a], [a2]);
  assert.deepEqual(
    merged.map((m) => m.id),
    ["a", "b"],
  );
  assert.equal(merged[0].text, "new");
  assert.equal(mergeMessages(merged, []), merged);
});

test("latestCursor ignores pending messages", () => {
  const list = [
    { id: "a", createdAt: "2026-01-01T00:00:01.000Z", pending: false },
    { id: "tmp", createdAt: "2026-01-01T00:00:09.000Z", pending: true },
  ];
  assert.equal(
    latestCursor(list, (m) => m.pending),
    "2026-01-01T00:00:01.000Z",
  );
  assert.equal(latestCursor([]), null);
});

test("sending between polls cannot skip an unseen peer message", () => {
  const first = { id: "first", createdAt: "2026-01-01T00:00:01.000Z" };
  const peer = { id: "peer", createdAt: "2026-01-01T00:00:02.000Z" };
  const saved = { id: "saved", createdAt: "2026-01-01T00:00:03.000Z" };
  let messages = [first];
  let cursor = advanceReceiveCursor(null, messages);

  // The send response is rendered before the next receive poll completes.
  messages = mergeMessages(messages, [saved]);
  assert.equal(cursor, first.createdAt);
  const batch = [first, peer, saved].filter((message) => message.createdAt >= cursor!);
  cursor = advanceReceiveCursor(cursor, batch);
  messages = mergeMessages(messages, batch);
  assert.deepEqual(
    messages.map((message) => message.id),
    ["first", "peer", "saved"],
  );
  assert.equal(cursor, saved.createdAt);
});

test("empty and older receive batches cannot rewind the cursor", () => {
  const cursor = "2026-01-01T00:00:03.000Z";
  assert.equal(advanceReceiveCursor(null, []), null);
  assert.equal(advanceReceiveCursor(cursor, []), cursor);
  assert.equal(
    advanceReceiveCursor(cursor, [{ id: "old", createdAt: "2026-01-01T00:00:01.000Z" }]),
    cursor,
  );
});

test("reaction refresh preserves pending and failed text and retry status", () => {
  type Message = {
    id: string;
    createdAt: string;
    text: string;
    vibeReaction: string | null;
    status?: "pending" | "failed";
  };
  const confirmed: Message = {
    id: "confirmed",
    createdAt: "2026-01-01T00:00:01.000Z",
    text: "hello",
    vibeReaction: null,
  };
  const pending: Message = {
    id: "pending",
    createdAt: "2026-01-01T00:00:02.000Z",
    text: "keep sending",
    vibeReaction: null,
    status: "pending",
  };
  const failed: Message = {
    id: "failed",
    createdAt: "2026-01-01T00:00:03.000Z",
    text: "keep for retry",
    vibeReaction: null,
    status: "failed",
  };
  const refreshed = { ...confirmed, vibeReaction: "warm" };
  const messages = mergeMessages([confirmed, pending, failed], [refreshed]);
  assert.deepEqual(messages, [refreshed, pending, failed]);
  assert.equal(messages[1], pending);
  assert.equal(messages[2], failed);
  assert.deepEqual(mergeMessages(messages, [refreshed]), messages);
});

test("a stale reaction snapshot preserves a send confirmed while refresh was in flight", () => {
  const first = { id: "first", createdAt: "2026-01-01T00:00:01.000Z" };
  const saved = { id: "saved", createdAt: "2026-01-01T00:00:02.000Z" };
  const snapshot = [first];
  const current = mergeMessages([first], [saved]);
  assert.deepEqual(mergeMessages(current, snapshot), [first, saved]);
});
