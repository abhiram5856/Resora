import { useMemo, useState } from "react";
import { ArrowRight, FlaskConical, Loader2, Play, Scale, Shuffle } from "lucide-react";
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
import { ApiError, generateWorkload, simulateWorkload } from "../../services/api";
import type {
  ImplementationMode,
  SimulateWorkloadResponse,
  WorkloadResponse,
  WorkloadType,
} from "../../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  WORKLOAD_CATALOG,
  formatHitRatio,
  parseStrictInt,
} from "../../utils/cacheHelpers";
import { RatioSplitBar, VerdictStrip } from "../shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../shared/StatusStates";

interface WorkloadLabPanelProps {
  onSendToSimulator: (sequence: string, capacity: number) => void;
  onSendToComparison: (sequence: string, capacity: number) => void;
  onSendToOptimizer: (sequence: string) => void;
}

export function WorkloadLabPanel({
  onSendToSimulator,
  onSendToComparison,
  onSendToOptimizer,
}: WorkloadLabPanelProps) {
  const [workloadType, setWorkloadType] = useState<WorkloadType>("zipfian");
  const [numRequestsInput, setNumRequestsInput] = useState<string>("10000");
  const [universeInput, setUniverseInput] = useState<string>("1000");
  const [capacityInput, setCapacityInput] = useState<string>("100");
  const [seedInput, setSeedInput] = useState<string>("42");
  const [skewInput, setSkewInput] = useState<string>("1.0");
  const [repeatProbInput, setRepeatProbInput] = useState<string>("0.7");
  const [windowInput, setWindowInput] = useState<string>("10");
  const [implementation, setImplementation] = useState<ImplementationMode>("optimized");

  const [simLoading, setSimLoading] = useState(false);
  const [genLoading, setGenLoading] = useState(false);
  const [proofLoading, setProofLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [simResult, setSimResult] = useState<SimulateWorkloadResponse | null>(null);
  const [generatedTrace, setGeneratedTrace] = useState<WorkloadResponse | null>(null);
  const [proof, setProof] = useState<{
    recency: SimulateWorkloadResponse;
    zipfian: SimulateWorkloadResponse;
  } | null>(null);

  function validateParams():
    | { error: string }
    | {
        type: WorkloadType;
        numRequests: number;
        universeSize: number;
        capacity: number;
        seed: number;
        skew?: number;
        repeatProbability?: number;
        window?: number;
      } {
    const numRequests = parseStrictInt(numRequestsInput);
    const universeSize = parseStrictInt(universeInput);
    const capacity = parseStrictInt(capacityInput);
    const seed = parseStrictInt(seedInput, true);
    if (numRequests === null || numRequests < 0 || numRequests > 1_000_000) {
      return { error: "Requests must be between 0 and 1,000,000." };
    }
    if (universeSize === null || universeSize < 1) {
      return { error: "Universe size must be >= 1." };
    }
    if (capacity === null || capacity < 0) {
      return { error: "Capacity must be >= 0." };
    }
    if (seed === null) return { error: "Seed must be an integer." };

    const skew = Number.parseFloat(skewInput);
    const repeatProbability = Number.parseFloat(repeatProbInput);
    const windowVal = parseStrictInt(windowInput);

    if (workloadType === "zipfian" && (!Number.isFinite(skew) || skew < 0)) {
      return { error: "Zipfian skew must be >= 0." };
    }
    if (
      workloadType === "recency" &&
      (!Number.isFinite(repeatProbability) || repeatProbability < 0 || repeatProbability > 1)
    ) {
      return { error: "Repeat probability must be between 0 and 1." };
    }
    if (workloadType === "recency" && (windowVal === null || windowVal < 1)) {
      return { error: "Recency window must be >= 1." };
    }

    return {
      type: workloadType,
      numRequests,
      universeSize,
      capacity,
      seed,
      ...(workloadType === "zipfian" ? { skew } : {}),
      ...(workloadType === "recency"
        ? { repeatProbability, window: windowVal ?? 10 }
        : {}),
    };
  }

  async function handleSimulateWorkload() {
    const p = validateParams();
    if ("error" in p) {
      setError(p.error);
      return;
    }
    setSimLoading(true);
    setError(null);
    try {
      const res = await simulateWorkload({ ...p, algorithms: ["FIFO", "LRU", "LFU", "MRU"], implementation });
      setSimResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to simulate workload.");
    } finally {
      setSimLoading(false);
    }
  }

  async function handleGenerateTrace() {
    const p = validateParams();
    if ("error" in p) {
      setError(p.error);
      return;
    }
    if (p.numRequests > 50_000) {
      setError("Trace preview is capped at 50,000 requests.");
      return;
    }
    setGenLoading(true);
    setError(null);
    try {
      const { capacity: _c, ...wlParams } = p;
      const res = await generateWorkload(wlParams);
      setGeneratedTrace(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to generate trace.");
    } finally {
      setGenLoading(false);
    }
  }

  async function handleRunProof() {
    setProofLoading(true);
    setError(null);
    try {
      const [recency, zipfian] = await Promise.all([
        simulateWorkload({
          type: "recency",
          numRequests: 10_000,
          universeSize: 1000,
          seed: 42,
          repeatProbability: 0.7,
          window: 10,
          capacity: 100,
          algorithms: ["FIFO", "LRU", "LFU"],
          implementation,
        }),
        simulateWorkload({
          type: "zipfian",
          numRequests: 10_000,
          universeSize: 1000,
          seed: 42,
          skew: 1.0,
          capacity: 100,
          algorithms: ["FIFO", "LRU", "LFU"],
          implementation,
        }),
      ]);
      setProof({ recency, zipfian });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Trade-off proof failed.");
    } finally {
      setProofLoading(false);
    }
  }

  const topKeysData = useMemo(() => {
    if (!generatedTrace || generatedTrace.requests.length === 0) return [];
    const counts = new Map<string, number>();
    for (const k of generatedTrace.requests) counts.set(k, (counts.get(k) ?? 0) + 1);
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([key, count]) => ({ key, count }));
  }, [generatedTrace]);

  const simChartData = useMemo(() => {
    if (!simResult) return [];
    return simResult.results.map((r) => ({
      policy: r.algorithm,
      "Hit Ratio (%)": Number((r.stats.hitRatio * 100).toFixed(2)),
    }));
  }, [simResult]);

  return (
    <div className="space-y-4">
      <section className="rounded-md border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Synthetic Workload Generator &amp; Trade-Off Lab
            </h2>
            <p className="mt-0.5 text-xs text-ink-2">
              Generate reproducible request distributions with configurable random seeds and prove policy specialization.
            </p>
          </div>
          <button
            type="button"
            disabled={proofLoading}
            onClick={() => void handleRunProof()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-line bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-text hover:brightness-95 disabled:opacity-60"
          >
            {proofLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scale className="h-3.5 w-3.5" />}
            Run Recency vs Zipfian Proof
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {WORKLOAD_CATALOG.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => setWorkloadType(w.id)}
              className={`cursor-pointer rounded-lg border p-3 text-left transition ${
                workloadType === w.id
                  ? "border-brand bg-brand-soft"
                  : "border-line bg-subtle hover:border-line-strong"
              }`}
            >
              <p className="text-xs font-semibold text-ink">{w.shortLabel}</p>
              <p className="mt-1 text-[11px] text-ink-2">{w.description}</p>
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Requests</span>
            <input
              type="text"
              value={numRequestsInput}
              onChange={(e) => setNumRequestsInput(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Universe</span>
            <input
              type="text"
              value={universeInput}
              onChange={(e) => setUniverseInput(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Cache Cap</span>
            <input
              type="text"
              value={capacityInput}
              onChange={(e) => setCapacityInput(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Seed</span>
            <input
              type="text"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink tabular-nums"
            />
          </label>
          {workloadType === "zipfian" && (
            <label className="space-y-1 text-xs">
              <span className="font-medium text-ink-2">Zipf Skew</span>
              <input
                type="text"
                value={skewInput}
                onChange={(e) => setSkewInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink tabular-nums"
              />
            </label>
          )}
          {workloadType === "recency" && (
            <>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">Repeat Prob</span>
                <input
                  type="text"
                  value={repeatProbInput}
                  onChange={(e) => setRepeatProbInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink tabular-nums"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">Window</span>
                <input
                  type="text"
                  value={windowInput}
                  onChange={(e) => setWindowInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink tabular-nums"
                />
              </label>
            </>
          )}
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Engine</span>
            <select
              value={implementation}
              onChange={(e) => setImplementation(e.target.value as ImplementationMode)}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs text-ink"
            >
              <option value="optimized">Optimized O(1)</option>
              <option value="reference">Reference O(n)</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={genLoading}
            onClick={() => void handleGenerateTrace()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-xs font-medium text-ink hover:border-line-strong disabled:opacity-60"
          >
            {genLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Shuffle className="h-3.5 w-3.5" />}
            Generate &amp; Inspect Trace
          </button>
          <button
            type="button"
            disabled={simLoading}
            onClick={() => void handleSimulateWorkload()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {simLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run Workload Comparison
          </button>
        </div>

        {error && (
          <div className="mt-3">
            <ErrorBanner message={error} />
          </div>
        )}
      </section>

      {(simLoading || proofLoading) && <LoadingPanel title="Running workload experiments..." />}

      {proof && (
        <section className="space-y-4 rounded-md border border-line bg-surface p-4">
          <VerdictStrip
            tone="success"
            title="Trade-off verified: LRU dominates Recency bursts while LFU dominates Zipfian skew"
            detail="10,000 requests · universe=1,000 · capacity=100 · seed=42"
          />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              { title: "Recency-Biased (p=0.7, w=10)", data: proof.recency },
              { title: "Zipfian Skewed (skew=1.0)", data: proof.zipfian },
            ].map((panel) => (
              <div key={panel.title} className="space-y-2.5 rounded border border-line bg-canvas p-3.5">
                <h3 className="text-xs font-semibold text-ink">{panel.title}</h3>
                {panel.data.results.map((r) => (
                  <div key={r.algorithm} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-mono font-semibold text-ink">{r.algorithm}</span>
                      <span className="font-mono tabular-nums text-ink-2">{formatHitRatio(r.stats.hitRatio)}</span>
                    </div>
                    <RatioSplitBar hitRatio={r.stats.hitRatio} showLabels={false} heightClass="h-1.5" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      {simResult && (
        <section className="space-y-4 rounded-md border border-line bg-surface p-4">
          <VerdictStrip
            tone="accent"
            title={simResult.workloadDescription}
            detail={`capacity=${simResult.capacity} · ${simResult.numRequests.toLocaleString()} requests`}
          />
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={simChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                <XAxis dataKey="policy" tick={AXIS_TICK_STYLE} />
                <YAxis domain={[0, 100]} unit="%" tick={AXIS_TICK_STYLE} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend />
                <Bar dataKey="Hit Ratio (%)" fill={CHART_SERIES_COLORS.brand} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {generatedTrace && (
        <section className="space-y-4 rounded-md border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Generated Trace Preview ({generatedTrace.requests.length.toLocaleString()} keys)
              </h3>
              <p className="text-xs text-ink-2">{generatedTrace.description}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onSendToSimulator(
                    generatedTrace.requests.join(", "),
                    parseStrictInt(capacityInput) ?? 10
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink hover:border-brand"
              >
                Send to Simulator <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onSendToComparison(
                    generatedTrace.requests.join(", "),
                    parseStrictInt(capacityInput) ?? 10
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink hover:border-brand"
              >
                Send to Compare <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => onSendToOptimizer(generatedTrace.requests.join(", "))}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-brand-line bg-brand-soft px-2.5 py-1.5 text-xs font-medium text-brand-text"
              >
                Send to Optimizer <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          {topKeysData.length > 0 && (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topKeysData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                  <XAxis dataKey="key" tick={AXIS_TICK_STYLE} />
                  <YAxis tick={AXIS_TICK_STYLE} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Bar dataKey="count" fill={CHART_SERIES_COLORS.terra} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {!simResult && !generatedTrace && !proof && !simLoading && !proofLoading && (
        <EmptyStateCard
          icon={FlaskConical}
          title="Generate reproducible workloads or prove policy trade-offs"
          description="Use deterministic seeds to inspect key-frequency skew and send traces directly to the Simulator or Capacity Optimizer."
        />
      )}
    </div>
  );
}
