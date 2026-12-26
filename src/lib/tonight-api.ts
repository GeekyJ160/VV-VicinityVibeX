import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { compatibilityScore, sharedDimensions } from "@/lib/aura";
import { isBlocked, loadProfile, pairId } from "@/lib/aura-api";
import {
  isNeighborhood,
  isPlanIntent,
  normalizeVibeTags,
  planActive,
  planKindForIntent,
  planMatchScore,
  validatePlanWindow,
  type TonightPlan,
} from "@/lib/tonight-plan";

type PlanRow = {
  id: string;
  user_id: string;
  intent: string;
  title: string;
  neighborhood: string;
  starts_at: unknown;
  ends_at: unknown;
  expires_at: unknown;
  vibe_tags: unknown;
  status: string;
  is_demo: boolean;
  display_name: string;
  emoji: string;
  is_seed: boolean;
  visibility: string;
  interest_status: string | null;
  interest_chat_id: string | null;
  interested_count: number;
};

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return new Date(value).toISOString();
  return new Date().toISOString();
}

function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v) => typeof v === "string");
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed)
        ? parsed.filter((v) => typeof v === "string")
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function loadPlanRow(planId: string, viewerId: string) {
  const sql = await getSql();
  const rows = await sql<PlanRow>`
    select tp.*, pr.display_name, pr.emoji, pr.is_seed, pr.visibility,
      i.status as interest_status, i.chat_id as interest_chat_id,
      (select count(*)::int from tonight_plan_interests x
        where x.plan_id = tp.id and x.status = 'interested') as interested_count
    from tonight_plans tp
    join profiles pr on pr.user_id = tp.user_id
    left join tonight_plan_interests i
      on i.plan_id = tp.id and i.user_id = ${viewerId}
    where tp.id = ${planId}
    limit 1
  `;
  return rows[0] ?? null;
}

/**
 * The viewer's matching context, recomputed server-side: their live
 * plan when they have one, otherwise their signal intent tonight.
 * Mutations must use this — never trust that the list already filtered.
 */
async function loadViewerContext(userId: string) {
  const profile = await loadProfile(userId);
  if (!profile) return null;
  const sql = await getSql();
  const rows = await sql<PlanRow>`
    select tp.*, pr.display_name, pr.emoji, pr.is_seed, pr.visibility,
      null as interest_status, null as interest_chat_id, 0 as interested_count
    from tonight_plans tp
    join profiles pr on pr.user_id = tp.user_id
    where tp.user_id = ${userId} and tp.status = 'active'
      and tp.expires_at > now()
    order by tp.starts_at asc
    limit 1
  `;
  const mine = rows[0];
  const now = Date.now();
  return mine
    ? {
        intent: mine.intent,
        neighborhood: mine.neighborhood,
        startsAt: toIso(mine.starts_at),
        endsAt: toIso(mine.ends_at),
        vibeTags: parseTags(mine.vibe_tags),
      }
    : {
        intent:
          profile.signalIntent !== "off" &&
          profile.signalUntil &&
          new Date(profile.signalUntil).getTime() > now
            ? profile.signalIntent
            : "golden-hour",
        neighborhood: profile.neighborhood,
        startsAt: new Date(now).toISOString(),
        endsAt: new Date(now + 4 * 3600_000).toISOString(),
        vibeTags: [] as string[],
      };
}

/** Intent + time eligibility of a plan for a viewer, checked at mutation time. */
async function planEligibleFor(userId: string, row: PlanRow) {
  const viewer = await loadViewerContext(userId);
  if (!viewer) return false;
  return (
    planMatchScore(viewer, {
      intent: row.intent,
      neighborhood: row.neighborhood,
      startsAt: toIso(row.starts_at),
      endsAt: toIso(row.ends_at),
      vibeTags: parseTags(row.vibe_tags),
    }).score > 0
  );
}

/** Create/reuse the match + chat for two users and seed it with the plan. */
async function openPlanChat(
  ownerId: string,
  joinerId: string,
  planTitle: string,
  neighborhood: string,
) {
  const sql = await getSql();
  const [owner, joiner] = await Promise.all([
    loadProfile(ownerId),
    loadProfile(joinerId),
  ]);
  if (!owner || !joiner) return null;
  const sharedUni = joiner.universes.filter((id) =>
    owner.universes.includes(id),
  ).length;
  const score = compatibilityScore(
    owner.dimensions,
    joiner.dimensions,
    sharedUni,
    owner.neighborhood === joiner.neighborhood,
  );
  const dims = sharedDimensions(owner.dimensions, joiner.dimensions);
  const id = `m_${pairId(ownerId, joinerId)}`;
  const chatId = `c_${pairId(ownerId, joinerId)}`;
  const [userA, userB] = [ownerId, joinerId].sort();
  const inserted = await sql<{ id: string }>`
    insert into matches (
      id, user_a, user_b, compat_a, compat_b, shared_dimensions, chat_id, status
    ) values (
      ${id}, ${userA}, ${userB}, ${score}, ${score},
      ${JSON.stringify(dims)}::jsonb, ${chatId}, 'active'
    )
    on conflict (id) do update set status = 'active'
    returning id
  `;
  if (inserted[0]) {
    const msgId = `msg_plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await sql`
      insert into messages (id, chat_id, user_id, text)
      values (
        ${msgId}, ${chatId}, ${ownerId},
        ${`Tonight plan: ${planTitle} (${neighborhood}). Public place, your call on exact spot.`}
      )
    `;
  }
  return chatId;
}

export type TonightPlansResult = {
  mine: TonightPlan | null;
  plans: TonightPlan[];
  /** People interested in my plan, awaiting my accept/decline. */
  incoming: {
    planId: string;
    userId: string;
    displayName: string;
    emoji: string;
    isDemo: boolean;
  }[];
};

export const listTonightPlans = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<TonightPlansResult> => {
    const me = await loadProfile(context.userId);
    if (!me) return { mine: null, plans: [], incoming: [] };
    const sql = await getSql();
    const rows = await sql<PlanRow>`
      select tp.*, pr.display_name, pr.emoji, pr.is_seed, pr.visibility,
        i.status as interest_status, i.chat_id as interest_chat_id,
        (select count(*)::int from tonight_plan_interests x
          where x.plan_id = tp.id and x.status = 'interested') as interested_count
      from tonight_plans tp
      join profiles pr on pr.user_id = tp.user_id
      left join tonight_plan_interests i
        on i.plan_id = tp.id and i.user_id = ${context.userId}
      where tp.status = 'active'
        and tp.expires_at > now()
        and (tp.user_id = ${context.userId} or pr.visibility = 'open')
        and not exists (
          select 1 from blocks b
          where (b.blocker_id = ${context.userId} and b.blocked_id = tp.user_id)
             or (b.blocker_id = tp.user_id and b.blocked_id = ${context.userId})
        )
      order by tp.starts_at asc
      limit 60
    `;

    const now = Date.now();
    const active = rows.filter((r) =>
      planActive({ expiresAt: toIso(r.expires_at), status: r.status }, now),
    );
    const mineRow = active.find((r) => r.user_id === context.userId) ?? null;

    // Rank against my own plan when I have one; otherwise against my
    // live signal intent (or golden-hour browsing) tonight.
    const viewer = mineRow
      ? {
          intent: mineRow.intent,
          neighborhood: mineRow.neighborhood,
          startsAt: toIso(mineRow.starts_at),
          endsAt: toIso(mineRow.ends_at),
          vibeTags: parseTags(mineRow.vibe_tags),
        }
      : {
          intent:
            me.signalIntent !== "off" &&
            me.signalUntil &&
            new Date(me.signalUntil).getTime() > now
              ? me.signalIntent
              : "golden-hour",
          neighborhood: me.neighborhood,
          startsAt: new Date(now).toISOString(),
          endsAt: new Date(now + 4 * 3600_000).toISOString(),
          vibeTags: [] as string[],
        };

    const toPlan = (row: PlanRow): TonightPlan => {
      const scored = planMatchScore(viewer, {
        intent: row.intent,
        neighborhood: row.neighborhood,
        startsAt: toIso(row.starts_at),
        endsAt: toIso(row.ends_at),
        vibeTags: parseTags(row.vibe_tags),
      });
      return {
        id: row.id,
        userId: row.user_id,
        displayName: row.display_name,
        emoji: row.emoji,
        intent: row.intent as TonightPlan["intent"],
        kind: planKindForIntent(row.intent) ?? "vibes-only",
        title: row.title,
        neighborhood: row.neighborhood,
        startsAt: toIso(row.starts_at),
        endsAt: toIso(row.ends_at),
        expiresAt: toIso(row.expires_at),
        vibeTags: parseTags(row.vibe_tags),
        isDemo: Boolean(row.is_demo || row.is_seed),
        band: scored.band,
        matchScore: row.user_id === context.userId ? 100 : scored.score,
        sharedTags: scored.sharedTags,
        overlapMinutes: scored.overlap,
        interest:
          row.user_id === context.userId
            ? "mine"
            : ((row.interest_status as TonightPlan["interest"]) ?? "none"),
        chatId: row.interest_chat_id,
        interestedCount: Number(row.interested_count ?? 0),
      };
    };

    const plans = active
      .filter((r) => r.user_id !== context.userId)
      .map(toPlan)
      // Incompatible intent / no overlap is not a match — hide it rather
      // than presenting a plan the viewer must not pursue.
      .filter((p) => p.matchScore > 0)
      .sort((a, b) => b.matchScore - a.matchScore);

    const incomingRows = mineRow
      ? await sql<{
          plan_id: string;
          user_id: string;
          display_name: string;
          emoji: string;
          is_seed: boolean;
        }>`
          select i.plan_id, i.user_id, pr.display_name, pr.emoji, pr.is_seed
          from tonight_plan_interests i
          join profiles pr on pr.user_id = i.user_id
          where i.plan_id = ${mineRow.id} and i.status = 'interested'
            and not exists (
              select 1 from blocks b
              where (b.blocker_id = ${context.userId} and b.blocked_id = i.user_id)
                 or (b.blocker_id = i.user_id and b.blocked_id = ${context.userId})
            )
          order by i.created_at asc
        `
      : [];

    return {
      mine: mineRow ? toPlan(mineRow) : null,
      plans,
      incoming: incomingRows.map((r) => ({
        planId: r.plan_id,
        userId: r.user_id,
        displayName: r.display_name,
        emoji: r.emoji,
        isDemo: Boolean(r.is_seed),
      })),
    };
  });

export type CreatePlanInput = {
  intent: string;
  title: string;
  neighborhood: string;
  startsAt: string;
  endsAt: string;
  vibeTags: string[];
};

export const createTonightPlan = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: CreatePlanInput) => input)
  .handler(async ({ context, data }) => {
    const me = await loadProfile(context.userId);
    if (!me) return { ok: false as const, error: "Finish your profile first." };
    if (!isPlanIntent(data.intent)) {
      return { ok: false as const, error: "Pick an intent aura for the plan." };
    }
    const title = data.title.trim().slice(0, 90);
    if (title.length < 4) {
      return { ok: false as const, error: "Give the plan a short title." };
    }
    // Neighborhood-level only: the area must be one of the known
    // neighborhoods, never a typed address or exact place.
    if (!isNeighborhood(data.neighborhood)) {
      return { ok: false as const, error: "Pick a neighborhood area." };
    }
    const window = validatePlanWindow(data.startsAt, data.endsAt);
    if (!window.ok) return { ok: false as const, error: window.error };

    const sql = await getSql();
    // One live plan at a time: posting replaces the previous plan.
    await sql`
      update tonight_plans set status = 'cancelled'
      where user_id = ${context.userId} and status = 'active'
    `;
    const id = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await sql`
      insert into tonight_plans (
        id, user_id, intent, title, neighborhood,
        starts_at, ends_at, expires_at, vibe_tags, status, is_demo
      ) values (
        ${id}, ${context.userId}, ${data.intent}, ${title}, ${data.neighborhood},
        ${window.window.startsAt}, ${window.window.endsAt},
        ${window.window.expiresAt},
        ${JSON.stringify(normalizeVibeTags(data.vibeTags))}::jsonb,
        'active', false
      )
    `;
    return { ok: true as const, planId: id };
  });

export const cancelTonightPlan = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((planId: string) => planId)
  .handler(async ({ context, data: planId }) => {
    const sql = await getSql();
    await sql`
      update tonight_plans set status = 'cancelled'
      where id = ${planId} and user_id = ${context.userId}
    `;
    return { ok: true as const };
  });

export const expressPlanInterest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { planId: string }) => input)
  .handler(async ({ context, data }) => {
    const row = await loadPlanRow(data.planId, context.userId);
    if (!row || row.user_id === context.userId) {
      return { ok: false as const, error: "Plan not found." };
    }
    if (!planActive({ expiresAt: toIso(row.expires_at), status: row.status })) {
      return { ok: false as const, error: "That plan already expired." };
    }
    if (row.visibility !== "open") {
      return { ok: false as const, error: "That plan is not open." };
    }
    if (await isBlocked(context.userId, row.user_id)) {
      return { ok: false as const, error: "Unavailable." };
    }
    // Compatibility is rechecked here, not just in the list: a stale
    // tab must not express interest across incompatible intents.
    if (!(await planEligibleFor(context.userId, row))) {
      return { ok: false as const, error: "That plan doesn't match your intent tonight." };
    }
    // Demo plans are labeled and never pretend a person responded.
    if (row.is_demo || row.is_seed) {
      return { ok: true as const, demo: true as const, matched: false as const };
    }
    const sql = await getSql();
    await sql`
      insert into tonight_plan_interests (plan_id, user_id, status)
      values (${data.planId}, ${context.userId}, 'interested')
      on conflict (plan_id, user_id) do update
        set status = case
              when tonight_plan_interests.status = 'accepted' then 'accepted'
              else 'interested'
            end,
            updated_at = now()
    `;
    // Mutual interest: they are interested in my live plan too.
    const reciprocal = await sql<{ plan_id: string; title: string; neighborhood: string }>`
      select tp.id as plan_id, tp.title, tp.neighborhood
      from tonight_plans tp
      join tonight_plan_interests i on i.plan_id = tp.id
      where tp.user_id = ${context.userId}
        and tp.status = 'active' and tp.expires_at > now()
        and i.user_id = ${row.user_id} and i.status = 'interested'
      limit 1
    `;
    if (reciprocal[0]) {
      const chatId = await openPlanChat(
        row.user_id,
        context.userId,
        row.title,
        row.neighborhood,
      );
      if (chatId) {
        await sql`
          update tonight_plan_interests
          set status = 'accepted', chat_id = ${chatId}, updated_at = now()
          where (plan_id = ${data.planId} and user_id = ${context.userId})
             or (plan_id = ${reciprocal[0].plan_id} and user_id = ${row.user_id})
        `;
        return { ok: true as const, demo: false as const, matched: true as const, chatId };
      }
    }
    return { ok: true as const, demo: false as const, matched: false as const };
  });

export const respondPlanInterest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { planId: string; userId: string; accept: boolean }) => input)
  .handler(async ({ context, data }) => {
    const row = await loadPlanRow(data.planId, context.userId);
    if (!row || row.user_id !== context.userId) {
      return { ok: false as const, error: "Plan not found." };
    }
    if (!planActive({ expiresAt: toIso(row.expires_at), status: row.status })) {
      return { ok: false as const, error: "That plan already expired." };
    }
    if (await isBlocked(context.userId, data.userId)) {
      return { ok: false as const, error: "Unavailable." };
    }
    const sql = await getSql();
    if (!data.accept) {
      await sql`
        update tonight_plan_interests
        set status = 'declined', updated_at = now()
        where plan_id = ${data.planId} and user_id = ${data.userId}
          and status = 'interested'
      `;
      return { ok: true as const, matched: false as const };
    }
    // Consent gate: chat opens only for someone who actually expressed
    // interest in this plan and is still intent/time compatible.
    // Claiming the pending row first means an owner can never open (or
    // reopen) a chat with a person who never asked.
    if (!(await planEligibleFor(data.userId, row))) {
      return { ok: false as const, error: "That match is no longer compatible tonight." };
    }
    const claimed = await sql<{ user_id: string }>`
      update tonight_plan_interests
      set status = 'accepted', updated_at = now()
      where plan_id = ${data.planId} and user_id = ${data.userId}
        and status = 'interested'
      returning user_id
    `;
    if (!claimed[0]) {
      return { ok: false as const, error: "No pending interest from that person." };
    }
    const chatId = await openPlanChat(
      context.userId,
      data.userId,
      row.title,
      row.neighborhood,
    );
    if (!chatId) {
      await sql`
        update tonight_plan_interests
        set status = 'interested', updated_at = now()
        where plan_id = ${data.planId} and user_id = ${data.userId}
          and status = 'accepted' and chat_id is null
      `;
      return { ok: false as const, error: "Could not open chat." };
    }
    await sql`
      update tonight_plan_interests
      set chat_id = ${chatId}, updated_at = now()
      where plan_id = ${data.planId} and user_id = ${data.userId}
    `;
    return { ok: true as const, matched: true as const, chatId };
  });
