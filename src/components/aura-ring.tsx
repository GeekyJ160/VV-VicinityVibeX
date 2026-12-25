import { signalIntent } from "@/lib/aura";
import { cn } from "@/lib/utils";

/** Intent aura ring around an avatar/orb. Color is never alone: pair with
 *  <SignalBadge> so meaning is in words, not just glow. */
export function AuraRing({
  intent,
  active,
  children,
  className,
}: {
  intent: string;
  active: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const s = active ? signalIntent(intent) : null;
  return (
    <span className={cn("relative inline-grid place-items-center", className)}>
      {s && (
        <>
          <span
            aria-hidden
            className="absolute inset-[-22%] animate-pulse rounded-full blur-lg"
            style={{ background: s.glow }}
          />
          <span
            aria-hidden
            className="absolute inset-[-7%] rounded-full border-2"
            style={{ borderColor: s.color, boxShadow: `0 0 14px ${s.glow}` }}
          />
        </>
      )}
      {children}
    </span>
  );
}

export function SignalBadge({ intent, note }: { intent: string; note?: string }) {
  const s = signalIntent(intent);
  if (!s) return null;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium"
      style={{ borderColor: s.color, color: s.color, background: "rgb(0 0 0 / 0.35)" }}
      title={s.meaning}
    >
      <span
        aria-hidden
        className="size-2 rounded-full"
        style={{ background: s.color, boxShadow: `0 0 8px ${s.glow}` }}
      />
      {s.label} — {s.meaning}
      {note ? <span className="opacity-80">· “{note}”</span> : null}
    </span>
  );
}
