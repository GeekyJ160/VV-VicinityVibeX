import {
  NEIGHBORHOODS,
  distanceBand,
  signalIntent,
  type DistanceBand,
} from "./aura.ts";

// Tonight-plan matching: match on a plan, not a profile. A plan is
// neighborhood-level only (never a pin or address), time-boxed, and
// intent-honest — Afterglow (partnered) plans are vibes/events only and
// can never be framed or matched as dating.
export const PLAN_VIBE_TAGS = [
  "live-music",
  "tacos",
  "film",
  "dancing",
  "coffee",
  "bookstore",
  "gallery",
  "patio",
  "games",
  "walk",
  "supper",
  "karaoke",
] as const;

export type PlanVibeTag = (typeof PLAN_VIBE_TAGS)[number];

export const PLAN_MAX_HOURS = 4;
export const PLAN_MAX_LEAD_HOURS = 18;

export type PlanIntent = "greenlight" | "golden-hour" | "afterglow";
export type PlanKind = "dating-or-vibes" | "vibes-only";

export type TonightPlan = {
  id: string;
  userId: string;
  displayName: string;
  emoji: string;
  intent: PlanIntent;
  kind: PlanKind;
  title: string;
  neighborhood: string;
  startsAt: string;
  endsAt: string;
  expiresAt: string;
  vibeTags: string[];
  isDemo: boolean;
  band: DistanceBand;
  matchScore: number;
  sharedTags: string[];
  overlapMinutes: number;
  interest: "none" | "interested" | "accepted" | "declined" | "mine";
  chatId: string | null;
  interestedCount: number;
};

export function isPlanIntent(value: string): value is PlanIntent {
  return signalIntent(value) !== null;
}

/**
 * Intent compatibility for a shared plan. Returns the honest framing of
 * the match, or null when the intents must not be matched:
 * - Greenlight (single, dating tonight) never matches Afterglow
 *   (partnered, not dating) — that pairing would invite exactly the
 *   pursuit Afterglow exists to rule out.
 * - Any pairing involving Afterglow is vibes/events only.
 */
export function planIntentCompatibility(
  a: string,
  b: string,
): PlanKind | null {
  if (!isPlanIntent(a) || !isPlanIntent(b)) return null;
  const pair = [a, b].sort().join("+");
  switch (pair) {
    case "afterglow+greenlight":
      return null;
    case "afterglow+afterglow":
    case "afterglow+golden-hour":
      return "vibes-only";
    default:
      return "dating-or-vibes";
  }
}

export function planKindForIntent(intent: string): PlanKind | null {
  if (!isPlanIntent(intent)) return null;
  return intent === "afterglow" ? "vibes-only" : "dating-or-vibes";
}

export type PlanWindow = { startsAt: string; endsAt: string; expiresAt: string };

/**
 * Validate a tonight window. Plans expire at the end of their window;
 * a window is at most PLAN_MAX_HOURS and cannot start far in the future,
 * so a plan can never become a standing advertisement.
 */
export function validatePlanWindow(
  startsAt: string,
  endsAt: string,
  now = Date.now(),
): { ok: true; window: PlanWindow } | { ok: false; error: string } {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { ok: false, error: "Pick a start and end time tonight." };
  }
  if (end <= start) return { ok: false, error: "End must be after start." };
  if (end <= now) return { ok: false, error: "That window already ended." };
  if (start < now - 30 * 60_000) {
    return { ok: false, error: "Start time is in the past." };
  }
  if (start > now + PLAN_MAX_LEAD_HOURS * 3600_000) {
    return { ok: false, error: "Tonight plans start within the next 18 hours." };
  }
  if (end - start > PLAN_MAX_HOURS * 3600_000) {
    return { ok: false, error: `Keep the window to ${PLAN_MAX_HOURS} hours or less.` };
  }
  const iso = (ms: number) => new Date(ms).toISOString();
  return {
    ok: true,
    window: { startsAt: iso(start), endsAt: iso(end), expiresAt: iso(end) },
  };
}

export function planActive(
  plan: { expiresAt: string; status?: string },
  now = Date.now(),
) {
  if (plan.status && plan.status !== "active") return false;
  const expiry = new Date(plan.expiresAt).getTime();
  return Number.isFinite(expiry) && expiry > now;
}

export function overlapMinutes(
  a: { startsAt: string; endsAt: string },
  b: { startsAt: string; endsAt: string },
) {
  const start = Math.max(
    new Date(a.startsAt).getTime(),
    new Date(b.startsAt).getTime(),
  );
  const end = Math.min(new Date(a.endsAt).getTime(), new Date(b.endsAt).getTime());
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 60_000);
}

export function normalizeVibeTags(tags: string[]): PlanVibeTag[] {
  const allowed = new Set<string>(PLAN_VIBE_TAGS);
  return [...new Set(tags.filter((t) => allowed.has(t)))].slice(
    0,
    4,
  ) as PlanVibeTag[];
}

export function isNeighborhood(value: string) {
  return (NEIGHBORHOODS as readonly string[]).includes(value);
}

export type PlanMatchInput = {
  intent: string;
  neighborhood: string;
  startsAt: string;
  endsAt: string;
  vibeTags: string[];
};

/**
 * Rank a candidate plan against the viewer's own plan (or, when the
 * viewer has no plan, against their signal intent + neighborhood +
 * tonight window). Incompatible intent or zero time overlap scores 0 —
 * it is not a match, however close it is.
 */
export function planMatchScore(
  viewer: PlanMatchInput,
  candidate: PlanMatchInput,
): { score: number; kind: PlanKind | null; sharedTags: string[]; overlap: number; band: DistanceBand } {
  const band = distanceBand(viewer.neighborhood, candidate.neighborhood);
  const kind = planIntentCompatibility(viewer.intent, candidate.intent);
  const overlap = overlapMinutes(viewer, candidate);
  const sharedTags = candidate.vibeTags.filter((t) =>
    viewer.vibeTags.includes(t),
  );
  if (!kind || overlap === 0) {
    return { score: 0, kind, sharedTags, overlap, band };
  }
  const bandPoints = band === "near" ? 30 : band === "mid" ? 18 : 6;
  const overlapPoints = Math.min(30, Math.round(overlap / 4));
  const tagPoints = Math.min(24, sharedTags.length * 8);
  const intentPoints =
    viewer.intent === candidate.intent ? 16 : 10;
  return {
    score: Math.min(100, bandPoints + overlapPoints + tagPoints + intentPoints),
    kind,
    sharedTags,
    overlap,
    band,
  };
}
