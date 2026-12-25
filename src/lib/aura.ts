export const DIM_KEYS = [
  "creative",
  "fandom",
  "nightlife",
  "cozy",
  "cerebral",
  "kinetic",
  "spiritual",
  "culinary",
] as const;

export type DimensionKey = (typeof DIM_KEYS)[number];

export type VibeDimensions = Record<DimensionKey, number>;

export const DIMENSIONS: Record<
  DimensionKey,
  { label: string; hue: number; hint: string }
> = {
  creative: { label: "Creative", hue: 18, hint: "Making things" },
  fandom: { label: "Fandom", hue: 318, hint: "Worlds you keep" },
  nightlife: { label: "Night", hue: 268, hint: "After dark" },
  cozy: { label: "Cozy", hue: 32, hint: "Soft rooms" },
  cerebral: { label: "Cerebral", hue: 208, hint: "Long arguments" },
  kinetic: { label: "Kinetic", hue: 152, hint: "Bodies in motion" },
  spiritual: { label: "Still", hue: 248, hint: "Quiet attention" },
  culinary: { label: "Table", hue: 8, hint: "Feeding people" },
};

export const UNIVERSES = [
  {
    id: "anime",
    name: "Anime",
    description: "Late-night arcs, opening themes, and the way a still frame can undo you.",
    boost: { fandom: 18, creative: 10 } as Partial<VibeDimensions>,
  },
  {
    id: "music-makers",
    name: "Music Makers",
    description: "People who finish the song. Bedroom producers, choir kids, warehouse DJs.",
    boost: { creative: 16, nightlife: 10 } as Partial<VibeDimensions>,
  },
  {
    id: "black-creatives",
    name: "Black Creatives",
    description: "A room that already understands the reference. Work, lineage, joy.",
    boost: { creative: 14, spiritual: 10 } as Partial<VibeDimensions>,
  },
  {
    id: "book-nook",
    name: "Book Nook",
    description: "Margins, rereads, and the person who asks what you are in the middle of.",
    boost: { cerebral: 16, cozy: 10 } as Partial<VibeDimensions>,
  },
  {
    id: "night-shift",
    name: "Night Shift",
    description: "Last call, load-out, the walk home when the city finally exhales.",
    boost: { nightlife: 18, spiritual: 6 } as Partial<VibeDimensions>,
  },
  {
    id: "food-lab",
    name: "Food Lab",
    description: "Recipes as love letters. The long table. Butter, chile, patience.",
    boost: { culinary: 18, cozy: 8 } as Partial<VibeDimensions>,
  },
  {
    id: "trail-club",
    name: "Trail Club",
    description: "Dawn loops, dirty shoes, the kind of quiet you have to earn.",
    boost: { kinetic: 18, spiritual: 8 } as Partial<VibeDimensions>,
  },
  {
    id: "game-worlds",
    name: "Game Worlds",
    description: "Bosses, lore dumps, the couch campaign that lasted a year.",
    boost: { fandom: 16, cerebral: 10 } as Partial<VibeDimensions>,
  },
] as const;

export type UniverseId = (typeof UNIVERSES)[number]["id"];

export const NEIGHBORHOODS = [
  "Terrell",
  "Deep Ellum",
  "Bishop Arts",
  "Lower Greenville",
  "Oak Cliff",
  "Uptown",
  "Design District",
  "Lakewood",
  "White Rock",
  "Downtown Dallas",
  "Near Southside",
  "West 7th",
  "Magnolia",
  "Downtown Fort Worth",
] as const;

export type Neighborhood = (typeof NEIGHBORHOODS)[number];

export const HOOD_GEO: Record<
  string,
  { lat: number; lng: number; city: "Dallas" | "Fort Worth" }
> = {
  Terrell: { lat: 32.736, lng: -96.275, city: "Dallas" },
  "Deep Ellum": { lat: 32.7841, lng: -96.7847, city: "Dallas" },
  "Bishop Arts": { lat: 32.748, lng: -96.829, city: "Dallas" },
  "Lower Greenville": { lat: 32.824, lng: -96.77, city: "Dallas" },
  "Oak Cliff": { lat: 32.745, lng: -96.811, city: "Dallas" },
  Uptown: { lat: 32.801, lng: -96.8, city: "Dallas" },
  "Design District": { lat: 32.792, lng: -96.827, city: "Dallas" },
  Lakewood: { lat: 32.822, lng: -96.75, city: "Dallas" },
  "White Rock": { lat: 32.833, lng: -96.715, city: "Dallas" },
  "Downtown Dallas": { lat: 32.777, lng: -96.797, city: "Dallas" },
  "Near Southside": { lat: 32.735, lng: -97.327, city: "Fort Worth" },
  "West 7th": { lat: 32.751, lng: -97.358, city: "Fort Worth" },
  Magnolia: { lat: 32.735, lng: -97.343, city: "Fort Worth" },
  "Downtown Fort Worth": { lat: 32.755, lng: -97.331, city: "Fort Worth" },
};

const MAP_BOUNDS = {
  minLat: 32.68,
  maxLat: 32.88,
  minLng: -97.42,
  maxLng: -96.24,
};

export function projectHood(lat: number, lng: number) {
  const x = ((lng - MAP_BOUNDS.minLng) / (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng)) * 100;
  const y = (1 - (lat - MAP_BOUNDS.minLat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat)) * 100;
  return {
    x: Math.max(4, Math.min(96, x)),
    y: Math.max(6, Math.min(94, y)),
  };
}

function hashSalt(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function neighborhoodPoint(neighborhood: string, salt: string) {
  const geo = HOOD_GEO[neighborhood] ?? HOOD_GEO["Deep Ellum"];
  const h = hashSalt(`${neighborhood}:${salt}`);
  const jitterLat = ((h % 97) - 48) * 0.0009;
  const jitterLng = (((h / 97) % 97) - 48) * 0.0011;
  return projectHood(geo.lat + jitterLat, geo.lng + jitterLng);
}

export function neighborhoodFromPlace(place: string) {
  const hit = NEIGHBORHOODS.find((hood) =>
    place.toLowerCase().includes(hood.toLowerCase()),
  );
  if (hit) return hit;
  if (/texas theatre/i.test(place)) return "Oak Cliff";
  if (/white rock/i.test(place)) return "White Rock";
  return "Deep Ellum";
}

export const INTENTIONS = [
  { id: "dating", label: "Dating" },
  { id: "friends", label: "Friends" },
  { id: "community", label: "Community" },
  { id: "something-slow", label: "Something slow" },
  { id: "not-sure", label: "Not sure yet" },
] as const;

export const RELATIONSHIP_STYLES = [
  { id: "exclusive", label: "Exclusive" },
  { id: "slow-burn", label: "Slow burn" },
  { id: "open", label: "Open" },
  { id: "figuring-it-out", label: "Figuring it out" },
] as const;

export const VISIBILITY = [
  { id: "open", label: "Open", hint: "Nearby people can find you" },
  { id: "mutuals", label: "Mutuals", hint: "Only people you already match with" },
  { id: "ghost", label: "Ghost", hint: "Hidden from discover" },
] as const;

export type Visibility = (typeof VISIBILITY)[number]["id"];

export const VIBE_REACTIONS = [
  { id: "soft", label: "Soft" },
  { id: "electric", label: "Electric" },
  { id: "felt-that", label: "Felt that" },
  { id: "same-freq", label: "Same freq" },
  { id: "hold", label: "Hold" },
] as const;

export const REPORT_REASONS = [
  { id: "harassment", label: "Harassment or hate" },
  { id: "spam", label: "Spam or scam" },
  { id: "unsafe", label: "Felt unsafe" },
  { id: "other", label: "Something else" },
] as const;

export const FREQUENCY_QUESTIONS = [
  {
    id: "friday",
    prompt: "A good Friday looks like",
    a: { label: "A room with a sound system", add: { nightlife: 22, kinetic: 8 } },
    b: { label: "A couch and something long", add: { cozy: 22, culinary: 8 } },
  },
  {
    id: "loud",
    prompt: "You get loud about",
    a: { label: "A world someone built", add: { fandom: 22, cerebral: 8 } },
    b: { label: "A thing you made with your hands", add: { creative: 22, kinetic: 8 } },
  },
  {
    id: "recover",
    prompt: "How you come back to yourself",
    a: { label: "Move until the static clears", add: { kinetic: 22, nightlife: 6 } },
    b: { label: "Feed people, or be fed", add: { culinary: 22, cozy: 10 } },
  },
  {
    id: "trust",
    prompt: "You trust someone who can",
    a: { label: "Hold a silence with you", add: { spiritual: 22, cozy: 8 } },
    b: { label: "Argue an idea to the bone", add: { cerebral: 22, creative: 8 } },
  },
] as const;

export const EMOJI_MARKS = ["✦", "◎", "△", "◇", "✶", "○", "◻", "☽"] as const;

export type Profile = {
  userId: string;
  displayName: string;
  emoji: string;
  bio: string;
  photos: string[];
  voiceIntro: string;
  pronouns: string;
  intentions: string[];
  relationshipStyle: string;
  greenFlags: string[];
  redFlags: string[];
  perfectLocalDay: string;
  dimensions: VibeDimensions;
  primary: DimensionKey;
  secondary: DimensionKey;
  saturation: number;
  brightness: number;
  neighborhood: string;
  visibility: Visibility;
  verified: boolean;
  trustedContact: string;
  signalIntent: SignalIntent;
  signalUntil: string | null;
  signalNote: string;
  isSeed: boolean;
  universes: string[];
  createdAt: string;
  updatedAt: string;
};

export type DiscoverCard = Profile & {
  compatibility: number;
  sharedDimensions: DimensionKey[];
};

export type MapPerson = DiscoverCard & { x: number; y: number };

export type MapEvent = UniverseEvent & {
  universeName: string;
  x: number;
  y: number;
};

export type NearbyPost = UniversePost & { universeName: string };

export type MatchRow = {
  id: string;
  chatId: string;
  other: Profile;
  compatibility: number;
  sharedDimensions: DimensionKey[];
  lastMessage: string | null;
  lastAt: string | null;
  createdAt: string;
};

export type ChatMessage = {
  id: string;
  chatId: string;
  userId: string;
  text: string;
  vibeReaction: string | null;
  createdAt: string;
};

export type Universe = {
  id: string;
  name: string;
  description: string;
  memberCount: number;
  activeNearby: number;
  joined: boolean;
};

export type UniversePost = {
  id: string;
  universeId: string;
  userId: string;
  displayName: string;
  emoji: string;
  body: string;
  createdAt: string;
};

export type UniverseEvent = {
  id: string;
  universeId: string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  going: boolean;
  goingCount: number;
};

export type RoulettePick =
  | { kind: "person"; person: DiscoverCard }
  | { kind: "event"; event: MapEvent }
  | { kind: "post"; post: NearbyPost };

export function emptyDimensions(fill = 42): VibeDimensions {
  return {
    creative: fill,
    fandom: fill,
    nightlife: fill,
    cozy: fill,
    cerebral: fill,
    kinetic: fill,
    spiritual: fill,
    culinary: fill,
  };
}

export function clampDim(n: number) {
  return Math.max(8, Math.min(96, Math.round(n)));
}

export function applyBoost(
  dims: VibeDimensions,
  boost: Partial<VibeDimensions>,
): VibeDimensions {
  const next = { ...dims };
  for (const key of DIM_KEYS) {
    const add = boost[key];
    if (add) next[key] = clampDim(next[key] + add);
  }
  return next;
}

export function rankDimensions(dims: VibeDimensions): {
  primary: DimensionKey;
  secondary: DimensionKey;
} {
  const ranked = [...DIM_KEYS].sort((a, b) => dims[b] - dims[a]);
  return { primary: ranked[0], secondary: ranked[1] };
}

export function computeDna(
  universes: string[],
  answers: Record<string, "a" | "b">,
): {
  dimensions: VibeDimensions;
  primary: DimensionKey;
  secondary: DimensionKey;
  saturation: number;
  brightness: number;
} {
  let dims = emptyDimensions(40);
  for (const id of universes) {
    const u = UNIVERSES.find((x) => x.id === id);
    if (u) dims = applyBoost(dims, u.boost);
  }
  for (const q of FREQUENCY_QUESTIONS) {
    const pick = answers[q.id];
    if (pick === "a") dims = applyBoost(dims, q.a.add);
    if (pick === "b") dims = applyBoost(dims, q.b.add);
  }
  const { primary, secondary } = rankDimensions(dims);
  const top = (dims[primary] + dims[secondary]) / 200;
  return {
    dimensions: dims,
    primary,
    secondary,
    saturation: Number((0.28 + top * 0.42).toFixed(2)),
    brightness: Number((0.58 + (dims.cozy + dims.spiritual) / 500).toFixed(2)),
  };
}

export function vibeColor(input: {
  primary: DimensionKey;
  secondary: DimensionKey;
  saturation: number;
  brightness: number;
}) {
  const p = DIMENSIONS[input.primary];
  const s = DIMENSIONS[input.secondary];
  let h = p.hue * 0.68 + s.hue * 0.32;
  if (Math.abs(p.hue - s.hue) > 180) {
    h = p.hue;
  }
  const sat = Math.round(36 + input.saturation * 44);
  const l = Math.round(44 + input.brightness * 20);
  return {
    h: Math.round(h),
    s: sat,
    l,
    css: `hsl(${Math.round(h)} ${sat}% ${l}%)`,
    glow: `hsl(${Math.round(h)} ${sat}% ${l}% / 0.42)`,
    soft: `hsl(${Math.round(h)} ${Math.max(18, sat - 16)}% ${Math.min(78, l + 18)}%)`,
  };
}

export function compatibilityScore(
  a: VibeDimensions,
  b: VibeDimensions,
  sharedUniverses: number,
  sameHood: boolean,
) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const key of DIM_KEYS) {
    const x = a[key] / 100;
    const y = b[key] / 100;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const cosine = dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
  const score = cosine * 80 + sharedUniverses * 4.5 + (sameHood ? 5 : 0);
  return Math.round(Math.max(26, Math.min(98, score)));
}

export function sharedDimensions(
  a: VibeDimensions,
  b: VibeDimensions,
): DimensionKey[] {
  return DIM_KEYS.filter(
    (key) => a[key] >= 58 && b[key] >= 58 && Math.abs(a[key] - b[key]) <= 24,
  );
}

export function styleLabel(id: string) {
  return RELATIONSHIP_STYLES.find((s) => s.id === id)?.label ?? id;
}

export function intentionLabel(id: string) {
  return INTENTIONS.find((s) => s.id === id)?.label ?? id;
}

export function universeName(id: string) {
  return UNIVERSES.find((u) => u.id === id)?.name ?? id;
}

export const MATCH_THRESHOLD = 64;

// --- Vicinity Signal: intent aura rings (Jay, Dec 25 2026) ---
// A signal is opt-in, time-boxed, and honest by design: the color states
// tonight's intent in plain words everywhere it renders, so nobody has to
// decode a glow. "Red" explicitly means partnered and NOT dating — the
// taxonomy never lets someone advertise availability they don't have.
export const SIGNAL_INTENTS = [
  {
    id: "greenlight",
    label: "Greenlight",
    color: "#22e07a",
    glow: "rgb(34 224 122 / 0.45)",
    meaning: "Single and open to dating tonight",
    dating: true,
  },
  {
    id: "golden-hour",
    label: "Golden hour",
    color: "#f5c518",
    glow: "rgb(245 197 24 / 0.45)",
    meaning: "Open to dating, mainly out for the night's vibes",
    dating: true,
  },
  {
    id: "afterglow",
    label: "Afterglow",
    color: "#e0342f",
    glow: "rgb(224 52 47 / 0.45)",
    meaning: "Partnered — out for vibes, events and places only, not dating",
    dating: false,
  },
] as const;

export type SignalIntent = (typeof SIGNAL_INTENTS)[number]["id"] | "off";

export const SIGNAL_HOURS = 4;

export function signalIntent(id: string) {
  return SIGNAL_INTENTS.find((s) => s.id === id) ?? null;
}

export function signalActive(
  p: { signalIntent: string; signalUntil: string | null },
  now = Date.now(),
) {
  return (
    signalIntent(p.signalIntent) !== null &&
    p.signalUntil !== null &&
    new Date(p.signalUntil).getTime() > now
  );
}

// How often an open Radar re-checks expiry even when nothing is about to
// expire (also covers clock changes and timers throttled in a background
// tab). When a signal expires sooner, the re-check is scheduled for just
// after that moment instead, so it goes dark on time.
export const SIGNAL_EXPIRY_CHECK_MS = 30_000;

type SignalClock = { signalIntent: string; signalUntil: string | null };

/** Earliest future expiry among live signals, or null if none are live. */
export function nextSignalExpiryAt(
  signals: Iterable<SignalClock>,
  now = Date.now(),
): number | null {
  let next: number | null = null;
  for (const p of signals) {
    if (signalIntent(p.signalIntent) === null || p.signalUntil === null) continue;
    const until = new Date(p.signalUntil).getTime();
    if (!Number.isFinite(until) || until <= now) continue;
    if (next === null || until < next) next = until;
  }
  return next;
}

/**
 * Delay until Radar should next re-evaluate which signals are live: just
 * after the soonest expiry, capped at the periodic check interval.
 */
export function signalExpiryDelayMs(
  signals: Iterable<SignalClock>,
  now = Date.now(),
): number {
  const next = nextSignalExpiryAt(signals, now);
  if (next === null) return SIGNAL_EXPIRY_CHECK_MS;
  return Math.min(SIGNAL_EXPIRY_CHECK_MS, Math.max(250, next - now + 250));
}

// Fuzzy proximity: neighborhood centroids only, banded. Never a pin, never
// a direction — radar dot angle is layout, not bearing.
export type DistanceBand = "near" | "mid" | "far";

export const BAND_LABEL: Record<DistanceBand, string> = {
  near: "Near · your side of town",
  mid: "Mid · a short drive",
  far: "Far · across the metroplex",
};

export function distanceBand(fromHood: string, toHood: string): DistanceBand {
  const a = HOOD_GEO[fromHood];
  const b = HOOD_GEO[toHood];
  if (!a || !b) return "far";
  const dLat = (a.lat - b.lat) * 69;
  const dLng = (a.lng - b.lng) * 59;
  const miles = Math.hypot(dLat, dLng);
  if (miles < 4) return "near";
  if (miles < 14) return "mid";
  return "far";
}
