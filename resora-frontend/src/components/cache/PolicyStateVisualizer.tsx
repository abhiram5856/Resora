import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import type { PolicyName } from "../../types/resora";
import type { DerivedStepInfo } from "../../utils/cacheHelpers";
import { formatHitRatio } from "../../utils/cacheHelpers";

interface PolicyStateVisualizerProps {
  policy: PolicyName;
  capacity: number;
  derived: DerivedStepInfo[];
  activeStepIndex: number;
  onStepChange: (index: number) => void;
}

const SPEEDS = [
  { label: "0.5x", ms: 1600 },
  { label: "1x", ms: 900 },
  { label: "2x", ms: 420 },
];

export function PolicyStateVisualizer({
  policy,
  capacity,
  derived,
  activeStepIndex,
  onStepChange,
}: PolicyStateVisualizerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(900);

  const playing =
    isPlaying && derived.length > 0 && activeStepIndex < derived.length - 1;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      const next = Math.min(derived.length - 1, activeStepIndex + 1);
      onStepChange(next);
      if (next >= derived.length - 1) {
        setIsPlaying(false);
      }
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [playing, activeStepIndex, derived.length, speedMs, onStepChange]);

  useEffect(() => {
    if (derived.length === 0) return;
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        onStepChange(Math.min(derived.length - 1, activeStepIndex + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIsPlaying(false);
        onStepChange(Math.max(0, activeStepIndex - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [derived.length, activeStepIndex, onStepChange]);

  const evictionIndices = useMemo(
    () =>
      derived
        .map((d, idx) => (d.step.evictedKey !== null || d.step.expiredKey !== null ? idx : -1))
        .filter((idx) => idx >= 0),
    [derived]
  );

  if (derived.length === 0) return null;

  const safeIndex = Math.max(0, Math.min(activeStepIndex, derived.length - 1));
  const current = derived[safeIndex];
  const {
    step,
    prevState,
    prevLfuFrequencies,
    lfuBuckets,
    minFreq,
    hitsSoFar,
    missesSoFar,
    evictionsSoFar,
    expirationsSoFar,
    deletesSoFar,
    hitRatioSoFar,
  } = current;

  const maxPillsPreview = 120;
  const startPill = Math.max(0, safeIndex - 30);
  const visiblePills =
    derived.length <= maxPillsPreview
      ? derived
      : derived.slice(startPill, Math.min(derived.length, startPill + maxPillsPreview));

  const nextEvictionIndex = evictionIndices.find((idx) => idx > safeIndex);
  const showFreeSlots = capacity > 0 && capacity <= 12;
  const freeSlotCount = showFreeSlots ? Math.max(0, capacity - step.state.length) : 0;

  return (
    <section className="space-y-4 rounded-md border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Playback &amp; {policy} State
          </h3>
          <p className="mt-0.5 text-xs text-ink-2">
            {policy === "FIFO" && "Slot 1 is oldest (next eviction victim); hits leave queue fixed."}
            {policy === "LRU" && "Slot 1 is coldest (LRU); hits promote right to MRU tail."}
            {policy === "LFU" && "Lowest frequency bucket (LinkedHashSet) evicts oldest tie first."}
            {policy === "MRU" && "Slot 1 is most recently used (next eviction victim)."}
            {policy === "RANDOM" && "Uniform random eviction (seeded PRNG)."}
            {policy === "TTL" && "Entries expire after ttlTicks; capacity eviction uses LRU order."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          <span className="text-ink-2">
            Running:{" "}
            <strong className="text-brand-text">{formatHitRatio(hitRatioSoFar, 1)}</strong>{" "}
            ({hitsSoFar}H / {missesSoFar}M / {evictionsSoFar}E
            {expirationsSoFar > 0 ? ` / ${expirationsSoFar}Exp` : ""}
            {deletesSoFar > 0 ? ` / ${deletesSoFar}Del` : ""})
          </span>
          <span className="rounded border border-line bg-subtle px-2 py-0.5 font-medium text-ink">
            {step.step} / {derived.length}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-line bg-subtle p-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(0);
            }}
            disabled={safeIndex === 0}
            title="Reset to step 1"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line bg-card text-ink-2 transition hover:border-line-strong hover:text-ink disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(Math.max(0, safeIndex - 1));
            }}
            disabled={safeIndex === 0}
            title="Previous step"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line bg-card text-ink-2 transition hover:border-line-strong hover:text-ink disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!playing && safeIndex >= derived.length - 1) {
                onStepChange(0);
                setIsPlaying(true);
              } else {
                setIsPlaying((prev) => !prev);
              }
            }}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-medium text-white transition hover:bg-brand-hover"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? "Pause" : safeIndex >= derived.length - 1 ? "Replay" : "Play"}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(Math.min(derived.length - 1, safeIndex + 1));
            }}
            disabled={safeIndex >= derived.length - 1}
            title="Next step"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line bg-card text-ink-2 transition hover:border-line-strong hover:text-ink disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(derived.length - 1);
            }}
            disabled={safeIndex >= derived.length - 1}
            title="Last step"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line bg-card text-ink-2 transition hover:border-line-strong hover:text-ink disabled:opacity-40"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={derived.length - 1}
          value={safeIndex}
          onChange={(e) => {
            setIsPlaying(false);
            onStepChange(Number(e.target.value));
          }}
          aria-label="Step scrubber"
          className="min-w-28 flex-1 accent-brand"
        />

        {nextEvictionIndex !== undefined && (
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(nextEvictionIndex);
            }}
            className="cursor-pointer rounded-md border border-evict-line bg-evict-soft px-2.5 py-1 text-[11px] font-medium text-evict-text transition hover:brightness-95"
          >
            Next eviction/expiry (#{nextEvictionIndex + 1})
          </button>
        )}

        <div className="flex items-center rounded-md border border-line bg-card p-0.5 text-[11px]">
          {SPEEDS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setSpeedMs(s.ms)}
              className={`cursor-pointer rounded px-2 py-0.5 font-medium transition ${
                speedMs === s.ms ? "bg-brand text-white" : "text-ink-2 hover:text-ink"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Request Chips */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-3">
          <span>Click any step or press ← / → arrow keys</span>
          <span className="tabular-nums">
            Showing {visiblePills[0].step.step}–{visiblePills[visiblePills.length - 1].step.step} of{" "}
            {derived.length}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {visiblePills.map((d) => {
            const idx = d.step.step - 1;
            const active = idx === safeIndex;
            const op = d.step.operation || "ACCESS";
            const badgeStyle =
              op === "DELETE"
                ? "border-evict-line bg-evict-soft text-evict-text"
                : d.step.hit
                  ? "border-hit-line bg-hit-soft text-hit-text"
                  : "border-miss-line bg-miss-soft text-miss-text";

            return (
              <button
                key={d.step.step}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  onStepChange(idx);
                }}
                className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-xs transition ${
                  active
                    ? "border-brand bg-brand font-semibold text-white"
                    : `${badgeStyle} hover:brightness-95`
                }`}
              >
                <span className={`text-[10px] tabular-nums ${active ? "text-white/80" : "opacity-65"}`}>
                  {d.step.step}
                </span>
                {op !== "ACCESS" && (
                  <span className={`text-[9px] font-semibold uppercase ${active ? "text-white/90" : "opacity-75"}`}>
                    {op === "DELETE" ? "DEL" : op}
                  </span>
                )}
                <span className="font-mono font-medium">{d.step.key}</span>
                {d.step.evictedKey && (
                  <span className={`text-[9px] font-bold ${active ? "text-amber-200" : "text-evict-text"}`}>
                    ·E
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step Outcome & Before -> After */}
      <div className="space-y-3 rounded-lg border border-line bg-subtle p-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-ink">Step #{step.step}</span>
          <span className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] text-ink-2 border border-line">
            {step.operation || "ACCESS"}
          </span>
          <span className="rounded border border-line bg-card px-2 py-0.5 font-mono font-semibold text-ink">
            {step.key}
          </span>
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
              step.operation === "DELETE"
                ? "border-evict-line bg-evict-soft text-evict-text"
                : step.hit
                  ? "border-hit-line bg-hit-soft text-hit-text"
                  : "border-miss-line bg-miss-soft text-miss-text"
            }`}
          >
            {step.operation === "DELETE"
              ? step.hit
                ? "Deleted"
                : "Not Found"
              : step.operation === "PUT"
                ? "Stored / Updated"
                : step.hit
                  ? "Cache Hit"
                  : "Cache Miss"}
          </span>

          {step.evictedKey && (
            <span className="rounded border border-evict-line bg-evict-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-evict-text">
              Evicted: {step.evictedKey}
            </span>
          )}
          {step.expiredKey && (
            <span className="rounded border border-miss-line bg-miss-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-miss-text">
              Expired (TTL): {step.expiredKey}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 items-center gap-2.5 lg:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-lg border border-line bg-card p-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">
              Before Step #{step.step}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {prevState.length === 0 ? (
                <span className="text-xs italic text-ink-3">Empty</span>
              ) : (
                prevState.map((k, idx) => (
                  <span
                    key={`before-${k}-${idx}`}
                    className={`rounded border px-2 py-0.5 font-mono text-xs ${
                      step.evictedKey === k || step.expiredKey === k
                        ? "border-evict-line bg-evict-soft font-semibold text-evict-text"
                        : "border-line bg-subtle text-ink-2"
                    }`}
                  >
                    {k}
                    {policy === "LFU" && prevLfuFrequencies[k] !== undefined && (
                      <span className="ml-1 text-[10px] opacity-70">f:{prevLfuFrequencies[k]}</span>
                    )}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="flex justify-center text-ink-3">
            <ArrowDown className="h-4 w-4 lg:-rotate-90" />
          </div>

          <div className="rounded-lg border border-line bg-card p-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">
              After Step #{step.step} ({step.state.length}/{capacity} slots)
            </p>
            {capacity === 0 ? (
              <p className="mt-2 text-xs italic text-ink-3">Capacity 0: no entries stored.</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {step.state.map((k, idx) => {
                  const isVictim = idx === 0 && policy !== "RANDOM";
                  return (
                    <span
                      key={`after-${k}-${idx}`}
                      className={`rounded border px-2 py-0.5 font-mono text-xs font-medium ${
                        k === step.key && step.operation !== "DELETE"
                          ? "border-brand bg-brand-soft text-brand-text"
                          : isVictim
                            ? "border-evict-line bg-evict-soft text-evict-text"
                            : "border-line bg-subtle text-ink"
                      }`}
                    >
                      {k}
                      {policy === "LFU" && (
                        <span className="ml-1 text-[10px] opacity-75">
                          f:{current.lfuFrequencies[k] ?? 1}
                        </span>
                      )}
                      {isVictim && (
                        <span className="ml-1 text-[9px] uppercase text-evict-text">victim</span>
                      )}
                    </span>
                  );
                })}
                {showFreeSlots &&
                  Array.from({ length: freeSlotCount }).map((_, i) => (
                    <span
                      key={`free-${i}`}
                      className="rounded border border-dashed border-line-strong px-2 py-0.5 text-[11px] text-ink-3"
                    >
                      empty
                    </span>
                  ))}
              </div>
            )}
          </div>
        </div>

        {policy === "LFU" && lfuBuckets.length > 0 && (
          <div className="rounded-lg border border-line bg-card p-3">
            <p className="mb-2 text-[11px] font-medium text-ink-2">
              Frequency Buckets (LinkedHashSet order per bucket —{" "}
              <span className="text-evict-text">minFreq = {minFreq}</span>)
            </p>
            <div className="flex flex-wrap gap-2">
              {lfuBuckets.map((b) => (
                <div
                  key={b.freq}
                  className={`rounded-md border px-2.5 py-1 text-xs ${
                    b.freq === minFreq ? "border-evict-line bg-evict-soft" : "border-line bg-subtle"
                  }`}
                >
                  <span className="font-semibold text-ink">f={b.freq}:</span>{" "}
                  <span className="font-mono text-ink-2">{b.keys.join(" → ")}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
