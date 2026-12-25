import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import {
  MATCH_THRESHOLD,
  compatibilityScore,
  computeDna,
  emptyDimensions,
  sharedDimensions,
  universeName,
  distanceBand,
  signalActive,
  signalIntent,
  SIGNAL_EXPIRY_CHECK_MS,
  nextSignalExpiryAt,
  signalExpiryDelayMs,
} from "./aura.ts";
import { SEED_PHOTOS } from "./seed-photos.ts";

describe("Vibe DNA", () => {
  it("boosts rooms and Friday answers into a ranked pair", () => {
    const dna = computeDna(["anime", "music-makers"], { friday: "a", loud: "a" });
    assert.equal(dna.primary, "fandom");
    assert.ok(dna.dimensions.fandom > dna.dimensions.cozy);
    assert.ok(dna.saturation > 0.28);
  });

  it("scores nearby overlap above the seed match threshold", () => {
    const a = emptyDimensions(70);
    const b = emptyDimensions(68);
    const score = compatibilityScore(a, b, 2, true);
    assert.ok(score >= MATCH_THRESHOLD);
    assert.deepEqual(sharedDimensions(a, b).length, 8);
  });

  it("keeps seed portraits mapped one-to-one", () => {
    assert.equal(Object.keys(SEED_PHOTOS).length, 12);
    assert.equal(SEED_PHOTOS["seed-ren"], "/people/ren.jpg");
    assert.equal(universeName("food-lab"), "Food Lab");
  });
});


test("signal taxonomy is honest: afterglow is not dating", () => {
  assert.equal(signalIntent("afterglow")?.dating, false);
  assert.match(signalIntent("afterglow")?.meaning ?? "", /not dating/);
  assert.equal(signalIntent("greenlight")?.dating, true);
  assert.equal(signalIntent("bogus"), null);
});

test("signals expire", () => {
  const past = new Date(Date.now() - 1000).toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();
  assert.equal(signalActive({ signalIntent: "greenlight", signalUntil: past }), false);
  assert.equal(signalActive({ signalIntent: "greenlight", signalUntil: future }), true);
  assert.equal(signalActive({ signalIntent: "off", signalUntil: future }), false);
});

test("distance bands are fuzzy neighborhoods, not pins", () => {
  assert.equal(distanceBand("Deep Ellum", "Deep Ellum"), "near");
  assert.equal(distanceBand("Deep Ellum", "Downtown Fort Worth"), "far");
  assert.equal(distanceBand("Terrell", "Deep Ellum"), "far");
});

test("expiry re-check is scheduled for the soonest live signal", () => {
  const now = Date.parse("2026-12-25T20:00:00.000Z");
  const at = (ms: number) => new Date(now + ms).toISOString();
  const signals = [
    { signalIntent: "greenlight", signalUntil: at(10 * 60_000) },
    { signalIntent: "afterglow", signalUntil: at(5_000) },
    { signalIntent: "golden-hour", signalUntil: at(-1_000) },
    { signalIntent: "off", signalUntil: at(1_000) },
    { signalIntent: "greenlight", signalUntil: "not-a-date" },
    { signalIntent: "greenlight", signalUntil: null },
  ];
  assert.equal(nextSignalExpiryAt(signals, now), now + 5_000);
  // Just after that expiry, not at the periodic interval.
  assert.equal(signalExpiryDelayMs(signals, now), 5_250);
  // Once it has passed, the same person is no longer live at the new "now"
  // and the next re-check targets the following expiry (capped).
  assert.equal(signalActive(signals[1], now + 5_250), false);
  assert.equal(signalExpiryDelayMs(signals, now + 5_250), SIGNAL_EXPIRY_CHECK_MS);
});

test("expiry re-check falls back to the periodic interval with no live signals", () => {
  const now = Date.parse("2026-12-25T20:00:00.000Z");
  assert.equal(nextSignalExpiryAt([], now), null);
  assert.equal(signalExpiryDelayMs([], now), SIGNAL_EXPIRY_CHECK_MS);
  assert.equal(
    signalExpiryDelayMs(
      [{ signalIntent: "greenlight", signalUntil: new Date(now - 1).toISOString() }],
      now,
    ),
    SIGNAL_EXPIRY_CHECK_MS,
  );
});
