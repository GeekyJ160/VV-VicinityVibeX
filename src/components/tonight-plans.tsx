import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, MapPin } from "lucide-react";
import { BAND_LABEL, NEIGHBORHOODS, SIGNAL_INTENTS } from "@/lib/aura";
import {
  PLAN_VIBE_TAGS,
  type TonightPlan,
} from "@/lib/tonight-plan";
import {
  cancelTonightPlan,
  createTonightPlan,
  expressPlanInterest,
  listTonightPlans,
  respondPlanInterest,
  type TonightPlansResult,
} from "@/lib/tonight-api";
import { SignalBadge } from "@/components/aura-ring";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function localInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function TonightPlans({
  compact = false,
  defaultNeighborhood = "Deep Ellum",
}: {
  compact?: boolean;
  defaultNeighborhood?: string;
}) {
  const navigate = useNavigate();
  const [data, setData] = useState<TonightPlansResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [intent, setIntent] = useState<string>("golden-hour");
  const [title, setTitle] = useState("");
  const [hood, setHood] = useState(defaultNeighborhood);
  const [startsAt, setStartsAt] = useState(() =>
    localInputValue(new Date(Date.now() + 3600_000)),
  );
  const [endsAt, setEndsAt] = useState(() =>
    localInputValue(new Date(Date.now() + 3 * 3600_000)),
  );
  const [tags, setTags] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    try {
      setData(await listTonightPlans());
    } catch {
      setData({ mine: null, plans: [], incoming: [] });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function submitPlan() {
    if (busy) return;
    setBusy("create");
    setError("");
    try {
      const result = await createTonightPlan({
        data: {
          intent,
          title,
          neighborhood: hood,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          vibeTags: tags,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setShowForm(false);
      setTitle("");
      setNotice("Your tonight plan is live. It expires at the end of its window.");
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function interested(plan: TonightPlan) {
    if (busy) return;
    setBusy(plan.id);
    setError("");
    try {
      const result = await expressPlanInterest({ data: { planId: plan.id } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.demo) {
        setNotice("That's a demo plan — no real person gets this. Post yours to match for real.");
      } else if (result.matched) {
        await navigate({ to: "/chat/$chatId", params: { chatId: result.chatId } });
        return;
      } else {
        setNotice(`Interest sent to ${plan.displayName}. If they accept, chat opens with the plan.`);
      }
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function respond(userId: string, accept: boolean) {
    if (!data?.mine || busy) return;
    setBusy(userId);
    try {
      const result = await respondPlanInterest({
        data: { planId: data.mine.id, userId, accept },
      });
      if (result.ok && result.matched) {
        await navigate({ to: "/chat/$chatId", params: { chatId: result.chatId } });
        return;
      }
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  const plans = compact ? (data?.plans.slice(0, 3) ?? []) : (data?.plans ?? []);

  return (
    <section aria-label="Tonight plans" className="mt-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarClock className="size-4" /> Tonight plans
          </h2>
          <p className="mt-1 text-xs text-muted">
            Match on a plan, not a profile. Neighborhood only — never a pin or
            address. Plans expire at the end of their window.
          </p>
        </div>
        {!compact && (
          <Button size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}>
            {data?.mine ? "Replace plan" : "Post a plan"}
          </Button>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      {notice && <p className="mt-2 text-sm text-muted">{notice}</p>}

      {data?.mine && !compact && (
        <div className="mt-3 rounded-xl border border-border bg-elevated p-3 text-sm">
          <p className="font-medium">Your plan: {data.mine.title}</p>
          <p className="mt-1 text-xs text-muted">
            {data.mine.neighborhood} · {timeLabel(data.mine.startsAt)}–
            {timeLabel(data.mine.endsAt)} · {data.mine.interestedCount} interested
          </p>
          <div className="mt-2">
            <SignalBadge intent={data.mine.intent} />
          </div>
          {data.incoming.map((person) => (
            <div
              key={person.userId}
              className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-border p-2"
            >
              <span className="text-sm">
                {person.emoji} {person.displayName} wants in
                {person.isDemo ? " · demo" : ""}
              </span>
              <span className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void respond(person.userId, true)}
                >
                  Accept + chat
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => void respond(person.userId, false)}
                >
                  Pass
                </Button>
              </span>
            </div>
          ))}
          <Button
            size="sm"
            variant="ghost"
            className="mt-2"
            disabled={busy !== null}
            onClick={() => {
              void cancelTonightPlan({ data: data.mine!.id }).then(refresh);
            }}
          >
            Cancel my plan
          </Button>
        </div>
      )}

      {showForm && !compact && (
        <div className="mt-3 grid gap-3 rounded-xl border border-border bg-elevated p-4">
          <div className="grid gap-2" role="group" aria-label="Plan intent">
            {SIGNAL_INTENTS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setIntent(s.id)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-sm",
                  intent === s.id ? "bg-black/40" : "border-border",
                )}
                style={intent === s.id ? { borderColor: s.color } : undefined}
              >
                <strong>{s.label}</strong>
                <span className="block text-xs text-muted">{s.meaning}</span>
              </button>
            ))}
          </div>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 90))}
            placeholder="The plan — e.g. Live music, then tacos"
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
            aria-label="Plan title"
          />
          <label className="text-xs text-muted">
            Neighborhood area (never an exact address)
            <select
              value={hood}
              onChange={(e) => setHood(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-fg"
            >
              {NEIGHBORHOODS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted">
              Starts
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-2 py-2 text-sm text-fg"
              />
            </label>
            <label className="text-xs text-muted">
              Ends (max 4 hours)
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-2 py-2 text-sm text-fg"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Vibe tags">
            {PLAN_VIBE_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  setTags((current) =>
                    current.includes(tag)
                      ? current.filter((t) => t !== tag)
                      : [...current, tag].slice(0, 4),
                  )
                }
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs",
                  tags.includes(tag)
                    ? "border-fg bg-fg text-bg"
                    : "border-border text-muted",
                )}
              >
                {tag}
              </button>
            ))}
          </div>
          <Button disabled={busy !== null} onClick={() => void submitPlan()}>
            Post tonight plan
          </Button>
          <p className="text-xs text-muted">
            Meet in a public place. Exact spot is agreed in chat only after
            mutual interest — this app never shows your location.
          </p>
        </div>
      )}

      <ul className="mt-3 grid gap-2">
        {plans.map((plan) => (
          <li
            key={plan.id}
            className="rounded-xl border border-border bg-elevated p-3"
          >
            <p className="text-sm font-medium">
              {plan.emoji} {plan.title}
              {plan.isDemo && <span className="text-xs text-muted"> · demo plan</span>}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <span>
                {plan.displayName} · {plan.neighborhood} · {BAND_LABEL[plan.band]}
              </span>
              <span>
                {timeLabel(plan.startsAt)}–{timeLabel(plan.endsAt)}
              </span>
              <span>{plan.matchScore}% plan match</span>
              {plan.kind === "vibes-only" && <span>vibes/events only</span>}
            </p>
            <div className="mt-2">
              <SignalBadge intent={plan.intent} />
            </div>
            {plan.vibeTags.length > 0 && (
              <p className="mt-2 text-xs text-muted">
                {plan.vibeTags.join(" · ")}
                {plan.sharedTags.length > 0 &&
                  ` — shared: ${plan.sharedTags.join(", ")}`}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              {plan.interest === "accepted" && plan.chatId ? (
                <Button asChild size="sm">
                  <Link to="/chat/$chatId" params={{ chatId: plan.chatId }}>
                    Open chat
                  </Link>
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={busy !== null || plan.interest === "interested"}
                  onClick={() => void interested(plan)}
                >
                  {plan.interest === "interested"
                    ? "Interest sent"
                    : plan.isDemo
                      ? "Demo — see how it works"
                      : "I'm in"}
                </Button>
              )}
              <Button asChild size="sm" variant="ghost">
                <Link to="/people/$userId" params={{ userId: plan.userId }}>
                  <MapPin className="size-3.5" /> Profile
                </Link>
              </Button>
            </div>
          </li>
        ))}
        {data && plans.length === 0 && (
          <li className="rounded-xl border border-border p-4 text-sm text-muted">
            No compatible tonight plans yet. Post yours — matching needs a
            plan to match against.
          </li>
        )}
        {!data && (
          <li className="rounded-xl border border-border p-4 text-sm text-muted">
            Loading tonight plans…
          </li>
        )}
      </ul>
      {compact && (
        <Button asChild size="sm" variant="ghost" className="mt-2">
          <Link to="/radar">Post or browse tonight plans on Radar</Link>
        </Button>
      )}
    </section>
  );
}
