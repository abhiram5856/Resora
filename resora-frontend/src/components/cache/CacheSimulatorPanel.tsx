import { useMemo, useState } from "react";
import { Cpu, Download, GitCompareArrows, Loader2, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { ApiError, runSimulate, saveHistoryRun } from "../../services/api";
import { downloadCsv } from "../../utils/csvExport";
import type {
  CacheOperationItem,
  ImplementationMode,
  PolicyName,
  SimulateResponse,
} from "../../types/resora";
import {
  POLICIES,
  PRESET_SEQUENCES,
  deriveStepsMetadata,
  formatBytes,
  formatHitRatio,
  formatLatencyNs,
  formatThroughput,
  parseCapacityAndRequests,
  parseStrictInt,
} from "../../utils/cacheHelpers";
import { AssumptionBadge, RatioSplitBar, VerdictStrip } from "../shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../shared/StatusStates";
import { PolicyStateVisualizer } from "./PolicyStateVisualizer";

interface CacheSimulatorPanelProps {
  capacityInput: string;
  onCapacityChange: (value: string) => void;
  selectedPolicy: PolicyName;
  onPolicyChange: (policy: PolicyName) => void;
  sequenceInput: string;
  onSequenceChange: (value: string) => void;
  onSendToComparison: (sequence: string, capacity: number) => void;
}

type InputMode = "trace" | "ops";
type TraceFilter = "all" | "hits" | "misses" | "evictions";

const DEFAULT_OPS: CacheOperationItem[] = [
  { op: "PUT", key: "SKU-101", value: 1 },
  { op: "PUT", key: "SKU-102", value: 1 },
  { op: "GET", key: "SKU-101" },
  { op: "PUT", key: "SKU-103", value: 1 },
  { op: "DELETE", key: "SKU-101" },
  { op: "GET", key: "SKU-101" },
];

export function CacheSimulatorPanel({
  capacityInput,
  onCapacityChange,
  selectedPolicy,
  onPolicyChange,
  sequenceInput,
  onSequenceChange,
  onSendToComparison,
}: CacheSimulatorPanelProps) {
  const [inputMode, setInputMode] = useState<InputMode>("trace");
  const [implementation, setImplementation] = useState<ImplementationMode>("optimized");
  const [includeSteps, setIncludeSteps] = useState<boolean>(true);
  const [ttlTicksInput, setTtlTicksInput] = useState<string>("5");
  const [seedInput, setSeedInput] = useState<string>("42");
  const [entrySizeInput, setEntrySizeInput] = useState<string>("128");

  const [operations, setOperations] = useState<CacheOperationItem[]>(DEFAULT_OPS);
  const [newOpKind, setNewOpKind] = useState<"GET" | "PUT" | "DELETE">("GET");
  const [newOpKey, setNewOpKey] = useState<string>("SKU-104");

  const [traceFilter, setTraceFilter] = useState<TraceFilter>("all");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulateResponse | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);

  const policyMeta = POLICIES.find((p) => p.id === selectedPolicy) ?? POLICIES[0];
  const effectiveImpl: ImplementationMode =
    !policyMeta.supportsReference && implementation === "reference"
      ? "optimized"
      : implementation;

  async function executeSimulation(
    overrideCapacity?: number,
    overrideRequests?: string[]
  ) {
    const ttlTicks = parseStrictInt(ttlTicksInput) ?? 5;
    const seed = parseStrictInt(seedInput, true) ?? 42;
    const entrySizeBytes = parseStrictInt(entrySizeInput) ?? 128;

    let capacity: number;
    let payload: Parameters<typeof runSimulate>[0];

    if (overrideCapacity !== undefined && overrideRequests !== undefined) {
      capacity = overrideCapacity;
      payload = {
        algorithm: selectedPolicy,
        capacity,
        requests: overrideRequests,
        implementation: effectiveImpl,
        includeSteps: true,
        ttlTicks: Math.max(1, ttlTicks),
        seed,
        entrySizeBytes: Math.max(8, entrySizeBytes),
      };
    } else if (inputMode === "ops") {
      const cap = parseStrictInt(capacityInput);
      if (cap === null || cap < 0) {
        setError("Capacity must be a non-negative integer.");
        return;
      }
      if (operations.length === 0) {
        setError("Add at least one GET, PUT, or DELETE operation.");
        return;
      }
      capacity = cap;
      payload = {
        algorithm: selectedPolicy,
        capacity,
        operations,
        implementation: effectiveImpl,
        includeSteps,
        ttlTicks: Math.max(1, ttlTicks),
        seed,
        entrySizeBytes: Math.max(8, entrySizeBytes),
      };
    } else {
      const parsed = parseCapacityAndRequests(capacityInput, sequenceInput, {
        requireStepsLimit: includeSteps,
      });
      if ("error" in parsed) {
        setError(parsed.error);
        return;
      }
      capacity = parsed.capacity;
      payload = {
        algorithm: selectedPolicy,
        capacity,
        requests: parsed.requests,
        implementation: effectiveImpl,
        includeSteps,
        ttlTicks: Math.max(1, ttlTicks),
        seed,
        entrySizeBytes: Math.max(8, entrySizeBytes),
      };
    }

    setLoading(true);
    setError(null);
    try {
      const res = await runSimulate(payload);
      setResult(res);
      setTraceFilter("all");
      setActiveStepIndex(0);
      saveHistoryRun({
        module: "cache",
        title: `Simulate ${res.algorithm} (${res.implementation}, cap=${res.capacity})`,
        summary: {
          algorithm: res.algorithm,
          hitRatio: res.stats.hitRatio,
          evictions: res.stats.evictions,
          avgLatencyNs: res.avgLatencyNs,
        },
        payload: { capacity: res.capacity, stats: res.stats },
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Simulation failed.");
    } finally {
      setLoading(false);
    }
  }

  function handleAddOperation() {
    const key = newOpKey.trim();
    if (!key) return;
    setOperations((prev) => [
      ...prev,
      newOpKind === "PUT" ? { op: "PUT", key, value: 1 } : { op: newOpKind, key },
    ]);
  }

  const derivedSteps = useMemo(() => {
    if (!result || result.steps.length === 0) return [];
    return deriveStepsMetadata(result.steps, result.algorithm);
  }, [result]);

  const filteredSteps = useMemo(() => {
    if (!result) return [];
    if (traceFilter === "hits") return result.steps.filter((s) => s.hit);
    if (traceFilter === "misses") return result.steps.filter((s) => !s.hit);
    if (traceFilter === "evictions")
      return result.steps.filter((s) => s.evictedKey !== null || s.expiredKey !== null);
    return result.steps;
  }, [result, traceFilter]);

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_370px]">
      <div className="min-w-0 space-y-4">
        <section className="rounded-md border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">
                Cache Simulator &amp; Interactive Console
              </h2>
              <p className="mt-0.5 text-xs text-ink-3">
                {policyMeta.description} — {policyMeta.dataStructure}
              </p>
            </div>

            <div className="flex items-center gap-0.5 rounded border border-line bg-subtle p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setInputMode("trace")}
                className={`cursor-pointer rounded px-2.5 py-1 font-medium transition ${
                  inputMode === "trace" ? "bg-surface font-semibold text-ink" : "text-ink-2 hover:text-ink"
                }`}
              >
                Cache-Aside Trace
              </button>
              <button
                type="button"
                onClick={() => setInputMode("ops")}
                className={`cursor-pointer rounded px-2.5 py-1 font-medium transition ${
                  inputMode === "ops" ? "bg-surface font-semibold text-ink" : "text-ink-2 hover:text-ink"
                }`}
              >
                GET / PUT / DELETE Ops
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="font-medium text-ink-2">Policy</span>
              <div className="grid grid-cols-3 gap-0.5 rounded border border-line bg-subtle p-0.5 sm:grid-cols-6">
                {POLICIES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onPolicyChange(p.id)}
                    className={`cursor-pointer rounded px-2 py-1.5 text-xs font-medium transition ${
                      selectedPolicy === p.id
                        ? "bg-surface font-semibold text-brand-text"
                        : "text-ink-2 hover:text-ink"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-ink-2">Implementation</span>
              <select
                value={effectiveImpl}
                onChange={(e) => setImplementation(e.target.value as ImplementationMode)}
                className="w-full rounded-lg border border-line bg-subtle px-2.5 py-2 text-xs text-ink outline-none focus:border-brand"
              >
                <option value="optimized">Optimized ({policyMeta.optimizedComplexity})</option>
                <option value="reference" disabled={!policyMeta.supportsReference}>
                  Reference ({policyMeta.referenceComplexity})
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
                className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs font-medium text-ink tabular-nums outline-none focus:border-brand"
              />
            </label>
          </div>

          {(selectedPolicy === "TTL" || selectedPolicy === "RANDOM") && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {selectedPolicy === "TTL" && (
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-ink-2">TTL (logical operation ticks)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={ttlTicksInput}
                    onChange={(e) => setTtlTicksInput(e.target.value)}
                    className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink tabular-nums"
                  />
                </label>
              )}
              {selectedPolicy === "RANDOM" && (
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-ink-2">PRNG Seed</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink tabular-nums"
                  />
                </label>
              )}
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">Assumed Entry Bytes</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={entrySizeInput}
                  onChange={(e) => setEntrySizeInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink tabular-nums"
                />
              </label>
            </div>
          )}

          {inputMode === "trace" ? (
            <>
              <div className="mt-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-ink-2">Request Key Sequence</span>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_SEQUENCES.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onCapacityChange(String(preset.capacity));
                          onSequenceChange(preset.requests.join(", "));
                          void executeSimulation(preset.capacity, preset.requests);
                        }}
                        title={preset.note}
                        className="cursor-pointer rounded-md border border-line bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-2 transition hover:border-brand hover:text-brand-text"
                      >
                        {preset.label} ({preset.badge})
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={sequenceInput}
                  onChange={(e) => onSequenceChange(e.target.value)}
                  placeholder="A, B, A, C, A, D, E, A"
                  className="w-full rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-ink outline-none focus:border-brand"
                />
              </div>
            </>
          ) : (
            <div className="mt-4 space-y-3 rounded-lg border border-line bg-subtle p-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={newOpKind}
                  onChange={(e) => setNewOpKind(e.target.value as "GET" | "PUT" | "DELETE")}
                  className="rounded-md border border-line bg-card px-2.5 py-1.5 text-xs font-semibold text-ink"
                >
                  <option value="GET">GET</option>
                  <option value="PUT">PUT</option>
                  <option value="DELETE">DELETE</option>
                </select>
                <input
                  type="text"
                  value={newOpKey}
                  onChange={(e) => setNewOpKey(e.target.value)}
                  placeholder="Key (e.g. SKU-104)"
                  className="min-w-36 flex-1 rounded-md border border-line bg-card px-2.5 py-1.5 font-mono text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={handleAddOperation}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-brand-line bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand-text"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Append Op
                </button>
                <button
                  type="button"
                  onClick={() => setOperations([])}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-card px-2.5 py-1.5 text-xs text-ink-2 hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {operations.map((item, idx) => (
                  <span
                    key={`${item.op}-${item.key}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2 py-1 text-xs"
                  >
                    <span className="text-[10px] font-semibold uppercase text-brand-text">
                      {item.op}
                    </span>
                    <span className="font-mono text-ink">{item.key}</span>
                    <button
                      type="button"
                      onClick={() => setOperations((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer text-ink-3 hover:text-miss"
                      title="Remove operation"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-2">
              <input
                type="checkbox"
                checked={includeSteps}
                onChange={(e) => setIncludeSteps(e.target.checked)}
                className="rounded border-line-strong accent-brand"
              />
              Capture step-by-step cache state (max 50,000 ops)
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {inputMode === "trace" && (
                <button
                  type="button"
                  onClick={() => {
                    const parsed = parseCapacityAndRequests(capacityInput, sequenceInput);
                    if ("error" in parsed) {
                      setError(parsed.error);
                      return;
                    }
                    onSendToComparison(parsed.requests.join(", "), parsed.capacity);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-xs font-medium text-ink-2 transition hover:border-line-strong hover:text-ink"
                >
                  <GitCompareArrows className="h-3.5 w-3.5" />
                  Compare Policies
                </button>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={() => void executeSimulation()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Run {selectedPolicy}
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-3">
              <ErrorBanner message={error} />
            </div>
          )}
        </section>

        {loading && <LoadingPanel title={`Running ${selectedPolicy} in Java engine...`} />}

        {!loading && !result && (
          <EmptyStateCard
            icon={Cpu}
            title="Run a policy simulation or click a preset"
            description="Execute GET, PUT, DELETE, or cache-aside traces against real O(1)/O(n) Java implementations."
          />
        )}

        {!loading && result && (
          <>
            <VerdictStrip
              tone="accent"
              title={`${result.algorithm} (${result.implementation}) — Hit ratio ${formatHitRatio(
                result.stats.hitRatio
              )}`}
              detail={`${result.stats.hits} hits · ${result.stats.misses} misses · ${result.stats.evictions} evictions · ${formatLatencyNs(
                result.avgLatencyNs
              )}/op (${formatThroughput(result.throughputOpsPerSec)})`}
              action={
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `resora-cache-${result.algorithm.toLowerCase()}-cap${result.capacity}.csv`,
                      ["step", "operation", "key", "hit", "evicted_key", "expired_key", "cache_state"],
                      result.steps.length > 0
                        ? result.steps.map((s) => [
                            s.step,
                            s.operation || "ACCESS",
                            s.key,
                            s.hit,
                            s.evictedKey ?? "",
                            s.expiredKey ?? "",
                            s.state.join(" | "),
                          ])
                        : [
                            [
                              1,
                              "SUMMARY",
                              `${result.algorithm} cap=${result.capacity}`,
                              result.stats.hits,
                              result.stats.evictions,
                              result.stats.expirations,
                              `hitRatio=${(result.stats.hitRatio * 100).toFixed(2)}%`,
                            ],
                          ]
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink hover:border-brand hover:text-brand-text"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download CSV
                </button>
              }
            />

            {derivedSteps.length > 0 && (
              <PolicyStateVisualizer
                policy={result.algorithm}
                capacity={result.capacity}
                derived={derivedSteps}
                activeStepIndex={activeStepIndex}
                onStepChange={setActiveStepIndex}
              />
            )}
          </>
        )}
      </div>

      {/* Right sticky results */}
      <aside className="space-y-4 rounded-md border border-line bg-surface p-4 xl:sticky xl:top-6">
        <h3 className="text-[13px] font-semibold text-ink">Execution Metrics &amp; Trace</h3>

        {!result ? (
          <p className="text-xs text-ink-3">
            Metrics, memory estimate, and per-step audit logs appear here after execution.
          </p>
        ) : (
          <div className="space-y-4">
            <RatioSplitBar
              hitRatio={result.stats.hitRatio}
              hits={result.stats.hits}
              misses={result.stats.misses}
            />

            <div className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded border border-line bg-canvas text-xs tabular-nums">
              <div className="p-2.5">
                <p className="text-[11px] text-ink-3">Avg Op Latency</p>
                <p className="mt-0.5 font-mono font-semibold text-ink">
                  {formatLatencyNs(result.avgLatencyNs)}
                </p>
              </div>
              <div className="p-2.5">
                <p className="text-[11px] text-ink-3">Throughput</p>
                <p className="mt-0.5 font-mono font-semibold text-ink">
                  {formatThroughput(result.throughputOpsPerSec)}
                </p>
              </div>
              <div className="p-2.5">
                <p className="text-[11px] text-ink-3">Est. Cache Memory</p>
                <p className="mt-0.5 font-mono font-semibold text-ink">
                  {formatBytes(result.memoryEstimate.estimatedBytes)}
                </p>
              </div>
              <div className="p-2.5">
                <p className="text-[11px] text-ink-3">Evict / Expire / Del</p>
                <p className="mt-0.5 font-mono font-semibold text-ink">
                  {result.stats.evictions} / {result.stats.expirations} / {result.stats.deletes}
                </p>
              </div>
            </div>

            <AssumptionBadge
              label="Measurement Note"
              text={`${result.timingNote} ${result.memoryEstimate.assumptions}`}
            />

            {result.steps.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">Step Log</span>
                  <div className="flex gap-1 text-[11px]">
                    {(["all", "hits", "misses", "evictions"] as TraceFilter[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setTraceFilter(f)}
                        className={`cursor-pointer rounded px-2 py-0.5 capitalize ${
                          traceFilter === f
                            ? "bg-brand text-white"
                            : "bg-subtle text-ink-2 hover:text-ink"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-subtle text-ink-3">
                      <tr>
                        <th className="px-2 py-1.5">#</th>
                        <th className="px-2 py-1.5">Op / Key</th>
                        <th className="px-2 py-1.5">Outcome</th>
                        <th className="px-2 py-1.5">Evict/Exp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredSteps.slice(0, 200).map((s) => (
                        <tr
                          key={s.step}
                          onClick={() => setActiveStepIndex(s.step - 1)}
                          className={`cursor-pointer transition hover:bg-subtle ${
                            activeStepIndex === s.step - 1 ? "bg-brand-soft" : ""
                          }`}
                        >
                          <td className="px-2 py-1.5 tabular-nums text-ink-3">{s.step}</td>
                          <td className="px-2 py-1.5 font-mono text-ink">
                            <span className="mr-1 text-[10px] text-ink-3">{s.operation}</span>
                            {s.key}
                          </td>
                          <td className="px-2 py-1.5 font-medium">
                            <span className={s.hit ? "text-hit-text" : "text-miss-text"}>
                              {s.operation === "DELETE"
                                ? s.hit
                                  ? "DEL"
                                  : "MISS"
                                : s.hit
                                  ? "HIT"
                                  : "MISS"}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 font-mono text-evict-text">
                            {s.evictedKey || s.expiredKey || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
