import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeVibeTags,
  overlapMinutes,
  planActive,
  planIntentCompatibility,
  planKindForIntent,
  planMatchScore,
  validatePlanWindow,
} from "./tonight-plan.ts";

const NOW = Date.parse("2026-12-25T20:00:00.000Z");
const at = (hours: number) => new Date(NOW + hours * 3600_000).toISOString();

test("afterglow is vibes-only and never matches greenlight dating intent", () => {
  assert.equal(planKindForIntent("afterglow"), "vibes-only");
  assert.equal(planIntentCompatibility("greenlight", "afterglow"), null);
  assert.equal(planIntentCompatibility("afterglow", "greenlight"), null);
  assert.equal(planIntentCompatibility("golden-hour", "afterglow"), "vibes-only");
  assert.equal(planIntentCompatibility("afterglow", "afterglow"), "vibes-only");
  assert.equal(planIntentCompatibility("greenlight", "golden-hour"), "dating-or-vibes");
  assert.equal(planIntentCompatibility("greenlight", "greenlight"), "dating-or-vibes");
  assert.equal(planIntentCompatibility("off", "greenlight"), null);
});

test("plan windows expire at window end and cannot become standing ads", () => {
  const ok = validatePlanWindow(at(1), at(3), NOW);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.window.expiresAt, at(3));
  assert.equal(validatePlanWindow(at(1), at(6), NOW).ok, false); // >4h
  assert.equal(validatePlanWindow(at(30), at(32), NOW).ok, false); // too far out
  assert.equal(validatePlanWindow(at(-3), at(-1), NOW).ok, false); // ended
  assert.equal(validatePlanWindow(at(2), at(1), NOW).ok, false); // inverted
  assert.equal(validatePlanWindow("junk", at(1), NOW).ok, false);
});

test("plans go inactive at expiry or when cancelled", () => {
  assert.equal(planActive({ expiresAt: at(1) }, NOW), true);
  assert.equal(planActive({ expiresAt: at(-0.01) }, NOW), false);
  assert.equal(planActive({ expiresAt: at(1), status: "cancelled" }, NOW), false);
});

test("matching requires intent compatibility and time overlap", () => {
  const mine = {
    intent: "golden-hour",
    neighborhood: "Deep Ellum",
    startsAt: at(1),
    endsAt: at(4),
    vibeTags: ["live-music", "tacos"],
  };
  const near = planMatchScore(mine, {
    intent: "greenlight",
    neighborhood: "Deep Ellum",
    startsAt: at(2),
    endsAt: at(4),
    vibeTags: ["live-music", "film"],
  });
  assert.ok(near.score > 50);
  assert.deepEqual(near.sharedTags, ["live-music"]);
  assert.equal(near.overlap, 120);
  assert.equal(near.band, "near");

  const noOverlap = planMatchScore(mine, {
    intent: "greenlight",
    neighborhood: "Deep Ellum",
    startsAt: at(6),
    endsAt: at(8),
    vibeTags: ["live-music"],
  });
  assert.equal(noOverlap.score, 0);

  const partnered = planMatchScore(
    { ...mine, intent: "greenlight" },
    {
      intent: "afterglow",
      neighborhood: "Deep Ellum",
      startsAt: at(1),
      endsAt: at(4),
      vibeTags: ["live-music", "tacos"],
    },
  );
  assert.equal(partnered.score, 0);
  assert.equal(partnered.kind, null);

  const vibes = planMatchScore(mine, {
    intent: "afterglow",
    neighborhood: "Bishop Arts",
    startsAt: at(1),
    endsAt: at(3),
    vibeTags: ["tacos"],
  });
  assert.equal(vibes.kind, "vibes-only");
  assert.ok(vibes.score > 0);
});

test("overlap and tag normalization are bounded", () => {
  assert.equal(
    overlapMinutes({ startsAt: at(0), endsAt: at(2) }, { startsAt: at(1), endsAt: at(3) }),
    60,
  );
  assert.deepEqual(normalizeVibeTags(["tacos", "tacos", "bogus", "film"]), [
    "tacos",
    "film",
  ]);
});
