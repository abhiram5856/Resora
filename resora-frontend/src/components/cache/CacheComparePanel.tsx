import { useMemo, useState } from "react";
import { Download, GitCompareArrows, Loader2, Play } from "lucide-react";
import { downloadCsv } from "../../utils/csvExport";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, runCompare, saveHistoryRun } from "../../services/api";
import type {
  CompareResponse,
  ImplementationMode,
  PolicyName,
} from "../../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  POLICIES,
  PRESET_SEQUENCES,
  formatBytes,
  formatHitRatio,
  formatLatencyNs,
  formatThroughput,
  parseCapacityAndRequests,
  parseStrictInt,
} from "../../utils/cacheHelpers";
import { AssumptionBadge, RatioSplitBar, VerdictStrip } from "../shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../shared/StatusStates";

interface CacheComparePanelProps {
  capacityInput: string;
  onCapacityChange: (value: string) => void;
  sequenceInput: string;
  onSequenceChange: (value: string) => void;
}

export function CacheComparePanel({
  capacityInput,
  onCapacityChange,
  sequenceInput,
  onSequenceChange,
}: CacheComparePanelProps) {
  const [selectedAlgos, setSelectedAlgos] = useState<PolicyName[]>(["FIFO", "LRU", "LFU"]);
  const [implementation, setImplementation] = useState<ImplementationMode>("optimized");
  const [includeSteps, setIncludeSteps] = useState<boolean>(true);
  const [ttlTicksInput, setTtlTicksInput] = useState<string>("5");
  const [seedInput, setSeedInput] = useState<string>("42");
  const [onlyDivergences, setOnlyDivergences] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [compareData, setCompareData] = useState<CompareResponse | null>(null);

  function toggleAlgo(algo: PolicyName) {
    setSelectedAlgos((prev) =>
      prev.includes(algo)
        ? prev.length > 1
          ? prev.filter((a) => a !== algo)
          : prev
        : [...prev, algo]
    );
  }

  async function executeCompare(
    overrideCapacity?: number,
    overrideRequests?: string[]
  ) {
    let capacity: number;
    let requests: string[];

    if (overrideCapacity !== undefined && overrideRequests !== undefined) {
      capacity = overrideCapacity;
      requests = overrideRequests;
    } else {
      const parsed = parseCapacityAndRequests(capacityInput, sequenceInput, {
        requireStepsLimit: includeSteps,
      });
      if ("error" in parsed) {
        setError(parsed.error);
        return;
      }
      capacity = parsed.capacity;
      requests = parsed.requests;
    }

    const effectiveImpl: ImplementationMode =
      selectedAlgos.includes("RANDOM") && implementation === "reference"
        ? "optimized"
        : implementation;

    setLoading(true);
    setError(null);
    try {
      const response = await runCompare({
        capacity,
        requests,
        algorithms: selectedAlgos,
        implementation: effectiveImpl,
        includeSteps: overrideRequests ? true : includeSteps,
        ttlTicks: Math.max(1, parseStrictInt(ttlTicksInput) ?? 5),
        seed: parseStrictInt(seedInput, true) ?? 42,
      });
      setCompareData(response);
      setOnlyDivergences(false);
      if (response.results.length > 0) {
        const best = response.results.reduce((a, b) =>
          b.stats.hitRatio > a.stats.hitRatio ? b : a
        );
        saveHistoryRun({
          module: "cache",
          title: `Compare ${selectedAlgos.join(" vs ")} (cap=${response.capacity})`,
          summary: {
            winner: best.algorithm,
            hitRatio: best.stats.hitRatio,
            totalRequests: response.totalRequests,
          },
          payload: { capacity: response.capacity, algorithms: selectedAlgos },
        }).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Comparison failed.");
    } finally {
      setLoading(false);
    }
  }

  const verdict = useMemo(() => {
    if (!compareData || compareData.results.length === 0) return null;
    const sorted = [...compareData.results].sort(
      (a, b) => b.stats.hitRatio - a.stats.hitRatio
    );
    const best = sorted[0];
    const second = sorted[1];
    const tied = sorted.filter(
      (r) => Math.abs(r.stats.hitRatio - best.stats.hitRatio) < 1e-6
    );
    if (tied.length === sorted.length) {
      return {
        tone: "neutral" as const,
        title: `All ${tied.length} policies tied at ${formatHitRatio(best.stats.hitRatio)}`,
        detail: `${compareData.totalRequests.toLocaleString()} requests at capacity ${compareData.capacity}`,
      };
    }
    const lead = second
      ? `+${((best.stats.hitRatio - second.stats.hitRatio) * 100).toFixed(1)} pp ahead of ${second.algorithm}`
      : "";
    return {
      tone: "success" as const,
      title: `${best.algorithm} leads at ${formatHitRatio(best.stats.hitRatio)}`,
      detail: `${lead} (${best.stats.hits} hits, ${best.stats.evictions} evictions)`,
    };
  }, [compareData]);

  const chartData = useMemo(() => {
    if (!compareData) return [];
    return compareData.results.map((r) => ({
      policy: r.algorithm,
      Hits: r.stats.hits,
      Misses: r.stats.misses,
      Evictions: r.stats.evictions,
    }));
  }, [compareData]);

  const deltaRows = useMemo(() => {
    if (!compareData || compareData.results.length === 0) return [];
    const firstSteps = compareData.results[0].steps;
    if (firstSteps.length === 0) return [];

    return firstSteps.map((s, idx) => {
      const outcomes = compareData.results.map((r) => ({
        algorithm: r.algorithm,
        hit: r.steps[idx]?.hit ?? false,
        evictedKey: r.steps[idx]?.evictedKey ?? null,
        expiredKey: r.steps[idx]?.expiredKey ?? null,
      }));
      const diverged =
        new Set(outcomes.map((o) => o.hit)).size > 1 ||
        new Set(outcomes.map((o) => o.evictedKey)).size > 1;
      return { step: s.step, key: s.key, outcomes, diverged };
    });
  }, [compareData]);

  const visibleDeltas = useMemo(() => {
    const filtered = onlyDivergences
      ? deltaRows.filter((d) => d.diverged)
      : deltaRows;
    return filtered.slice(0, 200);
  }, [deltaRows, onlyDivergences]);

  return (
    <div className="space-y-4">
      <section className="rounded-md border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Side-by-Side Policy Comparison
            </h2>
            <p className="mt-0.5 text-xs text-ink-2">
              Evaluate multiple replacement policies against the exact same request sequence and capacity.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div className="space-y-1.5 lg:col-span-2">
            <span className="text-xs font-medium text-ink-2">Policies to Compare</span>
            <div className="flex flex-wrap gap-1.5">
              {POLICIES.map((p) => {
                const active = selectedAlgos.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleAlgo(p.id)}
                    className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-brand bg-brand-soft text-brand-text"
                        : "border-line bg-subtle text-ink-2 hover:text-ink"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Implementation</span>
            <select
              value={implementation}
              onChange={(e) => setImplementation(e.target.value as ImplementationMode)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-2 text-xs text-ink"
            >
              <option value="optimized">Optimized O(1)</option>
              <option value="reference" disabled={selectedAlgos.includes("RANDOM")}>
                Reference O(n)
              </option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Capacity (slots)</span>
            <input
              type="text"
              inputMode="numeric"
              value={capacityInput}
              onChange={(e) => onCapacityChange(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink tabular-nums"
            />
          </label>
        </div>

        {(selectedAlgos.includes("TTL") || selectedAlgos.includes("RANDOM")) && (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {selectedAlgos.includes("TTL") && (
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">TTL (logical ticks)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={ttlTicksInput}
                  onChange={(e) => setTtlTicksInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink tabular-nums"
                />
              </label>
            )}
            {selectedAlgos.includes("RANDOM") && (
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">RANDOM PRNG Seed</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink tabular-nums"
                />
              </label>
            )}
          </div>
        )}

        <div className="mt-4 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-ink-2">Shared Request Trace</span>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_SEQUENCES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onCapacityChange(String(p.capacity));
                    onSequenceChange(p.requests.join(", "));
                    void executeCompare(p.capacity, p.requests);
                  }}
                  className="cursor-pointer rounded-md border border-line bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-2 hover:border-brand hover:text-brand-text"
                >
                  {p.label} ({p.badge})
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            value={sequenceInput}
            onChange={(e) => onSequenceChange(e.target.value)}
            className="w-full rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-ink outline-none focus:border-brand"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-2">
            <input
              type="checkbox"
              checked={includeSteps}
              onChange={(e) => setIncludeSteps(e.target.checked)}
              className="rounded border-line-strong accent-brand"
            />
            Capture step-by-step divergence delta (max 50,000 requests)
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={() => void executeCompare()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Compare {selectedAlgos.length} Policies
          </button>
        </div>

        {error && (
          <div className="mt-3">
            <ErrorBanner message={error} />
          </div>
        )}
      </section>

      {loading && <LoadingPanel title="Comparing cache policies..." />}

      {!loading && !compareData && (
        <EmptyStateCard
          icon={GitCompareArrows}
          title="Compare policies on an identical workload"
          description="Select policies above and run to inspect hit ratios, eviction divergence, operation latency, and memory estimates."
        />
      )}

      {!loading && compareData && (
        <>
          {verdict && (
            <VerdictStrip
              tone={verdict.tone}
              title={verdict.title}
              detail={verdict.detail}
              action={
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `resora-cache-compare-cap${compareData.capacity}.csv`,
                      [
                        "algorithm",
                        "implementation",
                        "capacity",
                        "total_requests",
                        "hits",
                        "misses",
                        "evictions",
                        "hit_ratio",
                        "avg_latency_ns",
                        "throughput_ops_per_sec",
                        "est_memory_bytes",
                      ],
                      compareData.results.map((r) => [
                        r.algorithm,
                        r.implementation,
                        r.capacity,
                        r.stats.totalRequests,
                        r.stats.hits,
                        r.stats.misses,
                        r.stats.evictions,
                        r.stats.hitRatio.toFixed(6),
                        r.avgLatencyNs.toFixed(2),
                        r.throughputOpsPerSec.toFixed(1),
                        r.memoryEstimate.estimatedBytes,
                      ])
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink hover:border-brand hover:text-brand-text"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download CSV
                </button>
              }
            />
          )}

          <section className="rounded-md border border-line bg-surface">
            <div className="border-b border-line px-4 py-2.5">
              <h3 className="text-[13px] font-semibold text-ink">
                Policy Comparison Matrix ({compareData.results.length} policies · Cap {compareData.capacity})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-line bg-subtle text-[11px] text-ink-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">Policy</th>
                    <th className="px-3 py-2 font-medium">Hit / Miss Distribution</th>
                    <th className="px-3 py-2 font-medium">Hit Ratio</th>
                    <th className="px-3 py-2 font-medium">Hits / Misses</th>
                    <th className="px-3 py-2 font-medium">Evictions</th>
                    <th className="px-3 py-2 font-medium">Avg Op Latency</th>
                    <th className="px-3 py-2 font-medium">Throughput</th>
                    <th className="px-3 py-2 font-medium">Est. Mem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {compareData.results.map((r) => (
                    <tr key={r.algorithm} className="hover:bg-subtle/60">
                      <td className="px-3 py-2.5 font-mono font-semibold text-ink">{r.algorithm}</td>
                      <td className="min-w-44 px-3 py-2.5">
                        <RatioSplitBar
                          hitRatio={r.stats.hitRatio}
                          hits={r.stats.hits}
                          misses={r.stats.misses}
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-hit-text">
                        {formatHitRatio(r.stats.hitRatio)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ink-2">
                        {r.stats.hits} / {r.stats.misses}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ink">{r.stats.evictions}</td>
                      <td className="px-3 py-2.5 font-mono text-ink">
                        {formatLatencyNs(r.avgLatencyNs)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ink-2">
                        {formatThroughput(r.throughputOpsPerSec)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ink-2">
                        {formatBytes(r.memoryEstimate.estimatedBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-md border border-line bg-surface p-4">
            <h3 className="mb-3 text-[13px] font-semibold text-ink">
              Hits, Misses &amp; Evictions by Policy
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                  <XAxis dataKey="policy" tick={AXIS_TICK_STYLE} />
                  <YAxis tick={AXIS_TICK_STYLE} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend />
                  <Bar dataKey="Hits" fill={CHART_SERIES_COLORS.hit} />
                  <Bar dataKey="Misses" fill={CHART_SERIES_COLORS.miss} />
                  <Bar dataKey="Evictions" fill={CHART_SERIES_COLORS.evict} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {compareData.results[0]?.memoryEstimate && (
            <AssumptionBadge
              label="Memory & Timing Basis"
              text={`${compareData.results[0].timingNote} ${compareData.results[0].memoryEstimate.assumptions}`}
            />
          )}

          {deltaRows.length > 0 && (
            <section className="space-y-3 rounded-md border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Step-by-Step Outcome Delta ({deltaRows.filter((d) => d.diverged).length} diverged)
                </h3>
                <div className="flex gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setOnlyDivergences(false)}
                    className={`cursor-pointer rounded-md px-2.5 py-1 ${
                      !onlyDivergences ? "bg-brand text-white" : "bg-subtle text-ink-2"
                    }`}
                  >
                    All ({deltaRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyDivergences(true)}
                    className={`cursor-pointer rounded-md px-2.5 py-1 ${
                      onlyDivergences ? "bg-brand text-white" : "bg-subtle text-ink-2"
                    }`}
                  >
                    Diverged Only
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-auto rounded-lg border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-subtle text-ink-3">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Key</th>
                      {compareData.results.map((r) => (
                        <th key={r.algorithm} className="px-3 py-2">
                          {r.algorithm}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visibleDeltas.map((row) => (
                      <tr key={row.step} className={row.diverged ? "bg-brand-soft/40" : ""}>
                        <td className="px-3 py-1.5 tabular-nums text-ink-3">{row.step}</td>
                        <td className="px-3 py-1.5 font-mono font-medium text-ink">{row.key}</td>
                        {row.outcomes.map((o) => (
                          <td key={o.algorithm} className="px-3 py-1.5">
                            <span
                              className={`font-semibold ${
                                o.hit ? "text-hit-text" : "text-miss-text"
                              }`}
                            >
                              {o.hit ? "HIT" : "MISS"}
                            </span>
                            {o.evictedKey && (
                              <span className="ml-1.5 font-mono text-[11px] text-evict-text">
                                (-{o.evictedKey})
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
