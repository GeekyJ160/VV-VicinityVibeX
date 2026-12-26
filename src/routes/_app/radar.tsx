import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Radio } from "lucide-react";
import { getNearby, setSignal } from "@/lib/aura-api";
import {
  BAND_LABEL,
  SIGNAL_EXPIRY_CHECK_MS,
  SIGNAL_HOURS,
  SIGNAL_INTENTS,
  distanceBand,
  signalActive,
  signalExpiryDelayMs,
  type DistanceBand,
  type MapEvent,
  type MapPerson,
  type Profile,
} from "@/lib/aura";
import { AuraRing, SignalBadge } from "@/components/aura-ring";
import { VibeOrb } from "@/components/vibe-orb";
import { Button } from "@/components/ui/button";
import { TonightPlans } from "@/components/tonight-plans";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/radar")({ component: Radar });

const BAND_RADIUS: Record<DistanceBand, number> = { near: 22, mid: 36, far: 47 };

function hashAngle(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 360) * (Math.PI / 180);
}

function Radar() {
  const [me, setMe] = useState<Profile | null>(null);
  const [people, setPeople] = useState<MapPerson[]>([]);
  const [events, setEvents] = useState<MapEvent[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<MapPerson | null>(null);
  // Expiry is time-driven, not data-driven: without a ticking "now", a
  // signal that lapses while Radar stays open would keep glowing until
  // the next navigation or filter change.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const signals = [
      ...people,
      ...(me ? [me] : []),
      ...(selected ? [selected] : []),
    ];
    // Wake just after the soonest expiry (capped at the periodic check),
    // keep a periodic re-check as a backstop, and re-check immediately
    // when the tab becomes visible/focused again after timer throttling.
    const timeout = setTimeout(tick, signalExpiryDelayMs(signals));
    const interval = setInterval(tick, SIGNAL_EXPIRY_CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", tick);
    };
  }, [people, me, selected, now]);

  useEffect(() => {
    void getNearby()
      .then((d) => {
        setMe(d.me);
        setPeople(d.people);
        setEvents(d.events);
        setNote(d.me?.signalNote ?? "");
      })
      .catch(() => setPeople([]));
  }, []);

  const live = useMemo(
    () =>
      people.filter(
        (p) =>
          signalActive(p, now) &&
          (filter === "all" || p.signalIntent === filter),
      ),
    [people, filter, now],
  );

  const selectedLive = selected !== null && signalActive(selected, now);

  async function choose(intent: string) {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await setSignal({ data: { intent, note } });
      if (updated) setMe(updated);
    } finally {
      setBusy(false);
    }
  }

  const mySignal = me && signalActive(me, now) ? me.signalIntent : "off";

  return (
    <div className="flex flex-col px-4 pt-4">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">Vicinity Radar</p>
      <h1 className="mt-1 font-display text-3xl font-medium">Who's glowing near you</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        Rings are distance bands from your neighborhood — never a pin, and dot
        position is layout, not direction. A signal lasts {SIGNAL_HOURS} hours,
        then it goes dark on its own.
      </p>

      <section aria-label="Your signal" className="mt-5 rounded-xl border border-border bg-elevated p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Radio className="size-4" /> Your signal tonight
        </h2>
        <div className="mt-3 grid gap-2">
          {SIGNAL_INTENTS.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={busy}
              onClick={() => void choose(s.id)}
              className={cn(
                "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm",
                mySignal === s.id ? "bg-black/40" : "border-border",
              )}
              style={mySignal === s.id ? { borderColor: s.color } : undefined}
            >
              <span
                aria-hidden
                className="size-3 shrink-0 rounded-full"
                style={{ background: s.color, boxShadow: `0 0 10px ${s.glow}` }}
              />
              <span>
                <strong>{s.label}</strong>
                <span className="block text-xs text-muted">{s.meaning}</span>
              </span>
            </button>
          ))}
          <button
            type="button"
            disabled={busy || mySignal === "off"}
            onClick={() => void choose("off")}
            className="rounded-lg border border-border px-3 py-2 text-left text-sm text-muted disabled:opacity-50"
          >
            Signal off — invisible on radar
          </button>
        </div>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 80))}
          placeholder="Tonight's plan in a line — e.g. Deep Ellum, live music, tacos after"
          className="mt-3 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
          aria-label="Tonight's plan"
        />
        {me && signalActive(me, now) && (
          <p className="mt-2 text-xs text-muted">
            Live until {new Date(me.signalUntil!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.
            Tap your color again after editing the plan to refresh it.
          </p>
        )}
      </section>

      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by intent">
        {[{ id: "all", label: "All signals" }, ...SIGNAL_INTENTS].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium",
              filter === f.id ? "border-fg bg-fg text-bg" : "border-border text-muted",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="relative mx-auto mt-5 aspect-square w-full max-w-sm overflow-hidden rounded-full border border-border bg-elevated">
        {(["far", "mid", "near"] as DistanceBand[]).map((band) => (
          <span
            key={band}
            aria-hidden
            className="absolute rounded-full border border-border/70"
            style={{
              inset: `${50 - BAND_RADIUS[band]}%`,
            }}
          />
        ))}
        <span className="absolute left-1/2 top-[4%] -translate-x-1/2 text-[10px] uppercase tracking-widest text-subtle">Far</span>
        <span className="absolute left-1/2 top-[16%] -translate-x-1/2 text-[10px] uppercase tracking-widest text-subtle">Mid</span>
        <span className="absolute left-1/2 top-[30%] -translate-x-1/2 text-[10px] uppercase tracking-widest text-subtle">Near</span>
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-[10px] uppercase tracking-widest text-muted">
          You
          <span className="block normal-case tracking-normal">{me?.neighborhood ?? ""}</span>
        </span>
        {me &&
          live.map((p) => {
            const band = distanceBand(me.neighborhood, p.neighborhood);
            const angle = hashAngle(p.userId);
            const r = BAND_RADIUS[band];
            return (
              <button
                key={p.userId}
                type="button"
                onClick={() => setSelected(p)}
                aria-label={`${p.displayName}, ${BAND_LABEL[band]}`}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${50 + r * Math.cos(angle)}%`,
                  top: `${50 + r * Math.sin(angle)}%`,
                }}
              >
                <AuraRing intent={p.signalIntent} active>
                  <VibeOrb
                    primary={p.primary}
                    secondary={p.secondary}
                    saturation={p.saturation}
                    brightness={p.brightness}
                    size="sm"
                  />
                </AuraRing>
              </button>
            );
          })}
      </div>

      {selected && me && (
        <section className="mt-4 rounded-xl border border-border bg-elevated p-4">
          <div className="flex items-center gap-3">
            <AuraRing intent={selected.signalIntent} active={selectedLive}>
              <VibeOrb primary={selected.primary} secondary={selected.secondary} saturation={selected.saturation} brightness={selected.brightness} />
            </AuraRing>
            <div>
              <p className="font-semibold">
                {selected.displayName} {selected.isSeed && <span className="text-xs text-muted">(demo profile)</span>}
              </p>
              <p className="text-xs text-muted">
                {selected.neighborhood} · {BAND_LABEL[distanceBand(me.neighborhood, selected.neighborhood)]} · {selected.compatibility}% freq
              </p>
            </div>
          </div>
          <div className="mt-3">
            {selectedLive ? (
              <SignalBadge intent={selected.signalIntent} note={selected.signalNote} />
            ) : (
              <p className="text-xs text-muted">
                Signal ended — this aura has gone dark.
              </p>
            )}
          </div>
          <Button asChild size="sm" className="mt-3">
            <Link to="/people/$userId" params={{ userId: selected.userId }}>View profile</Link>
          </Button>
        </section>
      )}

      <TonightPlans defaultNeighborhood={me?.neighborhood ?? "Deep Ellum"} />

      <section aria-label="Tonight nearby" className="mt-6">
        <h2 className="text-sm font-semibold">Tonight in your vicinity</h2>
        <ul className="mt-2 grid gap-2">
          {live.map((p) => (
            <li key={p.userId}>
              <button type="button" onClick={() => setSelected(p)} className="flex w-full items-center gap-3 rounded-xl border border-border bg-elevated p-3 text-left">
                <AuraRing intent={p.signalIntent} active>
                  <VibeOrb primary={p.primary} secondary={p.secondary} saturation={p.saturation} brightness={p.brightness} size="sm" />
                </AuraRing>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {p.displayName}{p.isSeed ? " · demo" : ""} — {p.neighborhood}
                  </span>
                  <SignalBadge intent={p.signalIntent} note={p.signalNote} />
                </span>
              </button>
            </li>
          ))}
          {live.length === 0 && (
            <li className="rounded-xl border border-border p-4 text-sm text-muted">
              No live signals in this band yet. Turn yours on — somebody has to glow first.
            </li>
          )}
        </ul>
        {events.length > 0 && (
          <>
            <h3 className="mt-5 text-sm font-semibold">Places to land tonight</h3>
            <ul className="mt-2 grid gap-2">
              {events.slice(0, 5).map((e) => (
                <li key={e.id} className="rounded-xl border border-border bg-elevated p-3 text-sm">
                  <strong>{e.title}</strong>
                  <span className="block text-xs text-muted">
                    {e.location} · {new Date(e.startsAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })} · {e.goingCount} going
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
