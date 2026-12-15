import { useMemo, useState } from "react";
import { Download, Gauge, Loader2, Play, SlidersHorizontal } from "lucide-react";
import { downloadCsv } from "../../utils/csvExport";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, optimizeCapacity, saveHistoryRun } from "../../services/api";
import type {
  OptimizeCapacityResponse,
  OptimizeObjective,
  PolicyName,
  WorkloadType,
} from "../../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  POLICIES,
  POLICY_COLORS,
  formatBytes,
  formatHitRatio,
  formatLatencyNs,
  parseRequestsList,
  parseStrictInt,
} from "../../utils/cacheHelpers";
import { AssumptionBadge, VerdictStrip } from "../shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../shared/StatusStates";

interface CapacityOptimizerPanelProps {
  externalSequence?: string;
}

export function CapacityOptimizerPanel({ externalSequence }: CapacityOptimizerPanelProps) {
  const [sourceMode, setSourceMode] = useState<"workload" | "custom">(
    externalSequence ? "custom" : "workload"
  );
  const [workloadType, setWorkloadType] = useState<WorkloadType>("zipfian");
  const [numRequestsInput, setNumRequestsInput] = useState<string>("5000");
  const [universeInput, setUniverseInput] = useState<string>("500");
  const [seedInput, setSeedInput] = useState<string>("42");
  const [customTrace, setCustomTrace] = useState<string>(
    externalSequence || "A, B, A, C, A, D, E, A, B, C, A, D"
  );

  const [capacitiesInput, setCapacitiesInput] = useState<string>("5, 10, 25, 50, 100, 200, 400");
  const [selectedAlgos, setSelectedAlgos] = useState<PolicyName[]>(["FIFO", "LRU", "LFU"]);
  const [objective, setObjective] = useState<OptimizeObjective>("balanced_knee");
  const [targetHitPctInput, setTargetHitPctInput] = useState<string>("75");
  const [maxMemKbInput, setMaxMemKbInput] = useState<string>("16");
  const [entryBytesInput, setEntryBytesInput] = useState<string>("128");

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OptimizeCapacityResponse | null>(null);

  function toggleAlgo(algo: PolicyName) {
    setSelectedAlgos((prev) =>
      prev.includes(algo)
        ? prev.length > 1
          ? prev.filter((a) => a !== algo)
          : prev
        : [...prev, algo]
    );
  }

  async function runOptimization() {
    const capacities = capacitiesInput
      .split(/[\s,;]+/)
      .map((s) => parseStrictInt(s))
      .filter((n): n is number => n !== null && n >= 0);

    if (capacities.length === 0) {
      setError("Provide at least one non-negative integer capacity (e.g. 5, 10, 25, 50).");
      return;
    }

    const entrySizeBytes = parseStrictInt(entryBytesInput) ?? 128;
    const seed = parseStrictInt(seedInput, true) ?? 42;
    const targetPct = Number.parseFloat(targetHitPctInput);
    const targetHitRatio = Number.isFinite(targetPct)
      ? Math.max(0, Math.min(1, targetPct / 100))
      : 0.75;
    const maxMemKb = Number.parseFloat(maxMemKbInput);
    const maxMemoryBytes = Number.isFinite(maxMemKb) && maxMemKb > 0 ? Math.round(maxMemKb * 1024) : 16384;

    const payload: Parameters<typeof optimizeCapacity>[0] = {
      capacities,
      algorithms: selectedAlgos,
      entrySizeBytes: Math.max(8, entrySizeBytes),
      objective,
      targetHitRatio,
      maxMemoryBytes,
      seed,
    };

    if (sourceMode === "custom") {
      const reqs = parseRequestsList(customTrace);
      if (reqs.length === 0) {
        setError("Provide at least one request key for custom trace optimization.");
        return;
      }
      payload.requests = reqs;
    } else {
      const n = parseStrictInt(numRequestsInput);
      const u = parseStrictInt(universeInput);
      if (n === null || n < 1 || n > 200_000) {
        setError("Requests must be between 1 and 200,000 for interactive capacity sweeps.");
        return;
      }
      if (u === null || u < 1) {
        setError("Universe size must be >= 1.");
        return;
      }
      payload.workload = {
        type: workloadType,
        numRequests: n,
        universeSize: u,
        seed,
      };
    }

    setLoading(true);
    setError(null);
    try {
      const res = await optimizeCapacity(payload);
      setResult(res);
      saveHistoryRun({
        module: "cache",
        title: `Capacity Sweep (${res.recommendation.algorithm} @ cap=${res.recommendation.capacity})`,
        summary: {
          objective: res.recommendation.objective,
          recommendedCapacity: res.recommendation.capacity,
          hitRatio: res.recommendation.hitRatio,
        },
        payload: { recommendation: res.recommendation },
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Capacity optimization failed.");
    } finally {
      setLoading(false);
    }
  }

  const hitCurveData = useMemo(() => {
    if (!result) return [];
    return result.capacities.map((cap) => {
      const row: Record<string, number | string> = { capacity: cap };
      for (const pt of result.points) {
        if (pt.capacity === cap) {
          row[pt.algorithm] = Number((pt.hitRatio * 100).toFixed(2));
        }
      }
      return row;
    });
  }, [result]);

  const evictionCurveData = useMemo(() => {
    if (!result) return [];
    return result.capacities.map((cap) => {
      const row: Record<string, number | string> = { capacity: cap };
      for (const pt of result.points) {
        if (pt.capacity === cap) {
          row[pt.algorithm] = pt.evictions;
        }
      }
      return row;
    });
  }, [result]);

  return (
    <div className="space-y-4">
      <section className="rounded-md border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">Cache Capacity Optimizer</h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Sweep multiple capacities against the exact same request sequence to quantify diminishing returns and memory trade-offs.
            </p>
          </div>

          <div className="flex rounded border border-line bg-subtle p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSourceMode("workload")}
              className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
                sourceMode === "workload" ? "bg-surface font-semibold text-ink" : "text-ink-2 hover:text-ink"
              }`}
            >
              Synthetic Workload
            </button>
            <button
              type="button"
              onClick={() => setSourceMode("custom")}
              className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
                sourceMode === "custom" ? "bg-surface font-semibold text-ink" : "text-ink-2 hover:text-ink"
              }`}
            >
              Custom Trace
            </button>
          </div>
        </div>

        {sourceMode === "workload" ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-ink-2">Distribution</span>
              <select
                value={workloadType}
                onChange={(e) => setWorkloadType(e.target.value as WorkloadType)}
                className="w-full rounded-lg border border-line bg-subtle px-2.5 py-2 text-xs text-ink"
              >
                <option value="zipfian">Zipfian (Skewed)</option>
                <option value="recency">Recency-Biased</option>
                <option value="uniform">Uniform</option>
                <option value="sequential">Sequential</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-ink-2">Requests</span>
              <input
                type="text"
                inputMode="numeric"
                value={numRequestsInput}
                onChange={(e) => setNumRequestsInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-ink-2">Universe (distinct keys)</span>
              <input
                type="text"
                inputMode="numeric"
                value={universeInput}
                onChange={(e) => setUniverseInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-ink-2">Random Seed</span>
              <input
                type="text"
                inputMode="numeric"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink tabular-nums"
              />
            </label>
          </div>
        ) : (
          <div className="mt-4 space-y-1 text-xs">
            <span className="font-medium text-ink-2">Custom Request Sequence</span>
            <textarea
              rows={2}
              value={customTrace}
              onChange={(e) => setCustomTrace(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-ink"
            />
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-4">
          <label className="space-y-1 text-xs lg:col-span-2">
            <span className="font-medium text-ink-2">Capacities to Sweep</span>
            <input
              type="text"
              value={capacitiesInput}
              onChange={(e) => setCapacitiesInput(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-ink"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Optimization Objective</span>
            <select
              value={objective}
              onChange={(e) => setObjective(e.target.value as OptimizeObjective)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-2 text-xs text-ink"
            >
              <option value="balanced_knee">Balanced Knee (Diminishing Returns)</option>
              <option value="target_hit_ratio">Meet Target Hit Ratio</option>
              <option value="memory_budget">Max Hit Under Memory Budget</option>
              <option value="max_hit_ratio">Maximize Hit Ratio</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">
              {objective === "target_hit_ratio"
                ? "Target Hit Ratio (%)"
                : objective === "memory_budget"
                  ? "Memory Budget (KB)"
                  : "Assumed Entry Payload (Bytes)"}
            </span>
            {objective === "target_hit_ratio" ? (
              <input
                type="text"
                value={targetHitPctInput}
                onChange={(e) => setTargetHitPctInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink tabular-nums"
              />
            ) : objective === "memory_budget" ? (
              <input
                type="text"
                value={maxMemKbInput}
                onChange={(e) => setMaxMemKbInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink tabular-nums"
              />
            ) : (
              <input
                type="text"
                value={entryBytesInput}
                onChange={(e) => setEntryBytesInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink tabular-nums"
              />
            )}
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {POLICIES.map((p) => {
              const active = selectedAlgos.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleAlgo(p.id)}
                  className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold ${
                    active
                      ? "border-brand bg-brand-soft text-brand-text"
                      : "border-line bg-subtle text-ink-2"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void runOptimization()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run Capacity Sweep
          </button>
        </div>

        {error && (
          <div className="mt-3">
            <ErrorBanner message={error} />
          </div>
        )}
      </section>

      {loading && <LoadingPanel title="Running capacity sweep across policies..." />}

      {!loading && !result && (
        <EmptyStateCard
          icon={Gauge}
          title="Optimize cache size before provisioning memory"
          description="Compare hit ratio vs capacity curves and locate the diminishing-returns knee with transparent memory assumptions."
        />
      )}

      {!loading && result && (
        <>
          <VerdictStrip
            tone={result.recommendation.metObjective ? "success" : "warn"}
            title={`Recommended: ${result.recommendation.algorithm} at capacity ${result.recommendation.capacity} (${formatHitRatio(
              result.recommendation.hitRatio
            )}, ~${formatBytes(result.recommendation.estimatedMemoryBytes)})`}
            detail={result.recommendation.reason}
          />

          <section className="space-y-2.5 rounded-md border border-line border-l-4 border-l-brand bg-surface p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <SlidersHorizontal className="h-4 w-4 text-brand-text" />
              Capacity Trade-Off Analysis
            </div>
            <p className="text-xs text-ink">{result.recommendation.reason}</p>
            <p className="text-xs text-ink-2">
              <strong className="text-ink">Trade-off:</strong> {result.recommendation.tradeOffs}
            </p>
            <AssumptionBadge
              label="Memory & Modeling Assumptions"
              text={result.recommendation.memoryAssumptions}
            />
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-md border border-line bg-surface p-4">
              <h3 className="mb-3 text-[13px] font-semibold text-ink">Hit Ratio (%) vs Capacity</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={hitCurveData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis dataKey="capacity" tick={AXIS_TICK_STYLE} />
                    <YAxis domain={[0, 100]} unit="%" tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend />
                    {selectedAlgos.map((algo) => (
                      <Line
                        key={algo}
                        type="monotone"
                        dataKey={algo}
                        stroke={POLICY_COLORS[algo]}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-md border border-line bg-surface p-4">
              <h3 className="mb-3 text-[13px] font-semibold text-ink">Evictions vs Capacity</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={evictionCurveData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis dataKey="capacity" tick={AXIS_TICK_STYLE} />
                    <YAxis tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend />
                    {selectedAlgos.map((algo) => (
                      <Line
                        key={algo}
                        type="monotone"
                        dataKey={algo}
                        stroke={POLICY_COLORS[algo]}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <section className="rounded-md border border-line bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-ink">
                Detailed Capacity Sweep Matrix ({result.totalRequests.toLocaleString()} requests)
              </h3>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    "resora-capacity-sweep.csv",
                    [
                      "algorithm",
                      "capacity",
                      "hit_ratio",
                      "miss_ratio",
                      "hits",
                      "misses",
                      "evictions",
                      "marginal_gain_per_slot",
                      "estimated_memory_bytes",
                      "avg_latency_ns",
                    ],
                    result.points.map((pt) => [
                      pt.algorithm,
                      pt.capacity,
                      pt.hitRatio.toFixed(6),
                      pt.missRatio.toFixed(6),
                      pt.hits,
                      pt.misses,
                      pt.evictions,
                      pt.marginalHitGainPerSlot.toFixed(6),
                      pt.estimatedMemoryBytes,
                      pt.avgLatencyNs.toFixed(2),
                    ])
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line bg-subtle px-2.5 py-1 text-xs font-medium text-ink hover:border-brand hover:text-brand-text"
              >
                <Download className="h-3.5 w-3.5" />
                Download CSV
              </button>
            </div>
            <div className="max-h-80 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="sticky top-0 bg-subtle text-ink-3">
                  <tr>
                    <th className="px-3 py-2">Policy</th>
                    <th className="px-3 py-2">Capacity</th>
                    <th className="px-3 py-2">Hit Ratio</th>
                    <th className="px-3 py-2">Miss Ratio</th>
                    <th className="px-3 py-2">Evictions</th>
                    <th className="px-3 py-2">Marginal Gain / Slot</th>
                    <th className="px-3 py-2">Est. Memory</th>
                    <th className="px-3 py-2">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {result.points.map((pt) => {
                    const isRec =
                      pt.algorithm === result.recommendation.algorithm &&
                      pt.capacity === result.recommendation.capacity;
                    return (
                      <tr key={`${pt.algorithm}-${pt.capacity}`} className={isRec ? "bg-hit-soft/60" : ""}>
                        <td className="px-3 py-2 font-semibold text-ink">{pt.algorithm}</td>
                        <td className="px-3 py-2">{pt.capacity}</td>
                        <td className="px-3 py-2 font-semibold text-hit-text">
                          {formatHitRatio(pt.hitRatio)}
                        </td>
                        <td className="px-3 py-2 text-ink-2">{formatHitRatio(pt.missRatio)}</td>
                        <td className="px-3 py-2">{pt.evictions.toLocaleString()}</td>
                        <td className="px-3 py-2 text-ink-2">
                          +{(pt.marginalHitGainPerSlot * 100).toFixed(3)} pp
                        </td>
                        <td className="px-3 py-2">{formatBytes(pt.estimatedMemoryBytes)}</td>
                        <td className="px-3 py-2 text-ink-2">{formatLatencyNs(pt.avgLatencyNs)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
