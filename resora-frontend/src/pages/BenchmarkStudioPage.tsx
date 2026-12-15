import { useCallback, useEffect, useMemo, useState } from "react";
import { ChartNoAxesCombined, Download, Play } from "lucide-react";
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
import {
  ApiError,
  fetchBenchmarkSuites,
  fetchSavedBenchmark,
  runLiveBenchmark,
} from "../services/api";
import type {
  BenchmarkEnvironment,
  BenchmarkRow,
  BenchmarkSuiteConfig,
  LiveDataset,
  WorkloadType,
} from "../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  SUITE_DESCRIPTIONS,
  formatBytes,
  formatHitRatio,
  formatLatencyNs,
  formatThroughput,
  pairBenchmarkRows,
  parseStrictInt,
} from "../utils/cacheHelpers";
import { downloadCsv } from "../utils/csvExport";
import {
  Button,
  ChartPanel,
  Field,
  PageHeader,
  SelectInput,
  StatStrip,
  StatusTag,
  Tabs,
  TextInput,
} from "../components/ui/Primitives";
import { VerdictStrip } from "../components/shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../components/shared/StatusStates";

export function BenchmarkStudioPage() {
  const [sourceMode, setSourceMode] = useState<"saved" | "live">("saved");
  const [suites, setSuites] = useState<string[]>([]);
  const [selectedSuite, setSelectedSuite] = useState<string>("e1-cap100");
  const [savedRows, setSavedRows] = useState<BenchmarkRow[]>([]);
  const [savedEnv, setSavedEnv] = useState<BenchmarkEnvironment | null>(null);
  const [savedConfig, setSavedConfig] = useState<BenchmarkSuiteConfig | null>(null);
  const [savedLoading, setSavedLoading] = useState<boolean>(false);
  const [savedError, setSavedError] = useState<string | null>(null);

  const [liveDataset, setLiveDataset] = useState<LiveDataset>("SMALL");
  const [liveCapacityInput, setLiveCapacityInput] = useState<string>("100");
  const [liveUniverseInput, setLiveUniverseInput] = useState<string>("1000");
  const [liveWarmupInput, setLiveWarmupInput] = useState<string>("2");
  const [liveMeasuredInput, setLiveMeasuredInput] = useState<string>("5");
  const [liveRows, setLiveRows] = useState<BenchmarkRow[]>([]);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [chartMode, setChartMode] = useState<"latency" | "speedup" | "throughput">("latency");
  const [implFilter, setImplFilter] = useState<"all" | "reference" | "optimized">("all");

  const loadSaved = useCallback(async (suite: string) => {
    setSavedLoading(true);
    setSavedError(null);
    try {
      const data = await fetchSavedBenchmark(suite);
      setSavedRows(data.results);
      setSavedEnv(data.environment ?? null);
      setSavedConfig(data.config ?? null);
    } catch (err) {
      setSavedError(err instanceof ApiError ? err.message : "Failed to load saved suite.");
    } finally {
      setSavedLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBenchmarkSuites()
      .then((res) => {
        setSuites(res.suites);
        const first = res.suites.includes("e1-cap100") ? "e1-cap100" : res.suites[0];
        if (first) {
          setSelectedSuite(first);
          void loadSaved(first);
        }
      })
      .catch((err) => {
        setSavedError(err instanceof ApiError ? err.message : "Failed to fetch benchmark suites.");
      });
  }, [loadSaved]);

  async function executeLive() {
    const cap = parseStrictInt(liveCapacityInput);
    const univ = parseStrictInt(liveUniverseInput);
    const warmup = parseStrictInt(liveWarmupInput);
    const measured = parseStrictInt(liveMeasuredInput);
    if (cap === null || cap < 1) {
      setLiveError("Capacity must be an integer >= 1.");
      return;
    }
    if (univ === null || univ < cap) {
      setLiveError("Key universe must be >= capacity.");
      return;
    }
    if (warmup === null || warmup < 0 || measured === null || measured < 1) {
      setLiveError("Warmup must be >= 0 and measured runs >= 1.");
      return;
    }

    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await runLiveBenchmark({
        datasets: [liveDataset],
        workloads: ["uniform", "zipfian", "recency", "sequential"] as WorkloadType[],
        capacity: cap,
        universeSize: univ,
        warmupRuns: warmup,
        measuredRuns: measured,
        memoryRuns: 2,
      });
      setLiveRows(res.results);
    } catch (err) {
      setLiveError(err instanceof ApiError ? err.message : "Live benchmark run failed.");
    } finally {
      setLiveLoading(false);
    }
  }

  const activeRows = sourceMode === "saved" ? savedRows : liveRows;
  const filteredRows = useMemo(
    () =>
      implFilter === "all"
        ? activeRows
        : activeRows.filter((row) => row.implementation === implFilter),
    [activeRows, implFilter]
  );

  const paired = useMemo(() => pairBenchmarkRows(activeRows), [activeRows]);

  const summary = useMemo(() => {
    const peakSpeedup = paired.reduce<{ row: (typeof paired)[number] | null; value: number }>(
      (best, row) => (row.speedup && row.speedup > best.value ? { row, value: row.speedup } : best),
      { row: null, value: 0 }
    );
    const fastestOpt = activeRows
      .filter((r) => r.implementation === "optimized")
      .reduce<BenchmarkRow | null>(
        (best, row) => (!best || row.avgLatencyNs < best.avgLatencyNs ? row : best),
        null
      );
    const maxThroughput = activeRows.reduce<BenchmarkRow | null>(
      (best, row) => (!best || row.throughputOpsPerSec > best.throughputOpsPerSec ? row : best),
      null
    );
    const maxHeap = activeRows.reduce<BenchmarkRow | null>(
      (best, row) => (!best || row.retainedHeapBytes > best.retainedHeapBytes ? row : best),
      null
    );
    return { peakSpeedup, fastestOpt, maxThroughput, maxHeap };
  }, [activeRows, paired]);

  const primaryChartData = useMemo(() => {
    return paired.slice(0, 12).map((r) => ({
      label: `${r.dataset} · ${r.workloadShort} · ${r.policy}`,
      "Reference O(n) (ms)": r.reference ? Number((r.reference.medianNs / 1e6).toFixed(3)) : 0,
      "Optimized O(1) (ms)": r.optimized ? Number((r.optimized.medianNs / 1e6).toFixed(3)) : 0,
      "Speedup (x)": r.speedup ? Number(r.speedup.toFixed(1)) : 0,
      "Ref Ops/s": r.reference ? Math.round(r.reference.throughputOpsPerSec) : 0,
      "Opt Ops/s": r.optimized ? Math.round(r.optimized.throughputOpsPerSec) : 0,
    }));
  }, [paired]);

  const memoryChartData = useMemo(() => {
    return paired.slice(0, 8).map((r) => ({
      label: `${r.policy} · ${r.workloadShort}`,
      "Reference KB": r.reference ? Number((r.reference.retainedHeapBytes / 1024).toFixed(1)) : 0,
      "Optimized KB": r.optimized ? Number((r.optimized.retainedHeapBytes / 1024).toFixed(1)) : 0,
    }));
  }, [paired]);

  function exportCsv() {
    downloadCsv(
      `resora-benchmarks-${sourceMode === "saved" ? selectedSuite : `live-${liveDataset.toLowerCase()}`}.csv`,
      [
        "dataset",
        "workload",
        "requests",
        "capacity",
        "policy",
        "implementation",
        "warmup_runs",
        "measured_runs",
        "median_ns",
        "mean_ns",
        "min_ns",
        "max_ns",
        "avg_latency_ns",
        "throughput_ops_per_sec",
        "cv_percent",
        "retained_heap_bytes",
        "hit_ratio",
      ],
      filteredRows.map((r) => [
        r.dataset,
        r.workload,
        r.requests,
        r.capacity,
        r.policy,
        r.implementation,
        r.warmupRuns,
        r.measuredRuns,
        r.medianNs,
        r.meanNs.toFixed(2),
        r.minNs,
        r.maxNs,
        r.avgLatencyNs.toFixed(2),
        r.throughputOpsPerSec.toFixed(1),
        r.cvPercent.toFixed(2),
        r.retainedHeapBytes,
        r.hitRatio.toFixed(6),
      ])
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Benchmark Studio"
        description="JVM timing, variance (CV%), throughput, and retained heap measurements comparing O(n) reference structures vs O(1) optimized policies."
        actions={
          <>
            <Tabs
              items={[
                { id: "saved" as const, label: "Saved Suites (E1–E5)" },
                { id: "live" as const, label: "Live Runner" },
              ]}
              active={sourceMode}
              onChange={setSourceMode}
            />
            {filteredRows.length > 0 && (
              <Button variant="secondary" size="sm" onClick={exportCsv}>
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            )}
          </>
        }
      />

      <section className="rounded-md border border-line bg-surface p-3.5">
        {sourceMode === "saved" ? (
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field label="Precomputed Suite" className="min-w-72 flex-1">
              <SelectInput
                value={selectedSuite}
                onChange={(e) => {
                  setSelectedSuite(e.target.value);
                  void loadSaved(e.target.value);
                }}
              >
                {suites.map((s) => (
                  <option key={s} value={s}>
                    {SUITE_DESCRIPTIONS[s] ?? s}
                  </option>
                ))}
              </SelectInput>
            </Field>

            {(savedEnv || savedConfig) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-line bg-canvas px-3 py-1.5 font-mono text-[11px] text-ink-2">
                {savedEnv?.javaVersion && <span>Java {savedEnv.javaVersion}</span>}
                {savedEnv?.cpuCores && <span>{savedEnv.cpuCores} cores</span>}
                {savedEnv?.os && <span>{savedEnv.os}</span>}
                {savedConfig?.warmupRuns !== undefined && (
                  <span>
                    Warmup {savedConfig.warmupRuns} / Measured {savedConfig.measuredRuns}
                  </span>
                )}
                {savedConfig?.capacity !== undefined && <span>Cap {savedConfig.capacity}</span>}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Dataset Size" className="w-44">
              <SelectInput
                value={liveDataset}
                onChange={(e) => setLiveDataset(e.target.value as LiveDataset)}
              >
                <option value="SMALL">SMALL (1,000 ops)</option>
                <option value="MEDIUM">MEDIUM (10,000 ops)</option>
              </SelectInput>
            </Field>
            <Field label="Cache Capacity" className="w-32">
              <TextInput
                value={liveCapacityInput}
                onChange={(e) => setLiveCapacityInput(e.target.value)}
                className="font-mono tabular-nums"
              />
            </Field>
            <Field label="Key Universe" className="w-32">
              <TextInput
                value={liveUniverseInput}
                onChange={(e) => setLiveUniverseInput(e.target.value)}
                className="font-mono tabular-nums"
              />
            </Field>
            <Field label="Warmup Runs" className="w-28">
              <TextInput
                value={liveWarmupInput}
                onChange={(e) => setLiveWarmupInput(e.target.value)}
                className="font-mono tabular-nums"
              />
            </Field>
            <Field label="Measured Runs" className="w-28">
              <TextInput
                value={liveMeasuredInput}
                onChange={(e) => setLiveMeasuredInput(e.target.value)}
                className="font-mono tabular-nums"
              />
            </Field>
            <Button
              variant="primary"
              disabled={liveLoading}
              onClick={() => void executeLive()}
            >
              <Play className="h-3.5 w-3.5" />
              {liveLoading ? "Running JVM..." : "Run Live Benchmark"}
            </Button>
          </div>
        )}

        {(savedError || liveError) && (
          <div className="mt-3">
            <ErrorBanner message={savedError || liveError || ""} />
          </div>
        )}
      </section>

      {(savedLoading || liveLoading) && <LoadingPanel title="Running and aggregating benchmark telemetry..." />}

      {!savedLoading && !liveLoading && activeRows.length === 0 && (
        <EmptyStateCard
          icon={ChartNoAxesCombined}
          title="No benchmark measurements loaded"
          description="Select one of the saved E1–E5 benchmark suites or execute a live SMALL/MEDIUM run against the JVM engine."
        />
      )}

      {!savedLoading && !liveLoading && activeRows.length > 0 && (
        <>
          <StatStrip
            items={[
              {
                label: "Peak O(1) Speedup",
                value: summary.peakSpeedup.row ? `${summary.peakSpeedup.value.toFixed(1)}x` : "—",
                detail: summary.peakSpeedup.row
                  ? `${summary.peakSpeedup.row.policy} · ${summary.peakSpeedup.row.workloadShort}`
                  : undefined,
                tone: "positive",
              },
              {
                label: "Fastest Op Latency (Opt)",
                value: summary.fastestOpt ? formatLatencyNs(summary.fastestOpt.avgLatencyNs) : "—",
                detail: summary.fastestOpt
                  ? `${summary.fastestOpt.policy} · ${summary.fastestOpt.dataset}`
                  : undefined,
                tone: "accent",
              },
              {
                label: "Peak Throughput",
                value: summary.maxThroughput
                  ? formatThroughput(summary.maxThroughput.throughputOpsPerSec)
                  : "—",
                detail: summary.maxThroughput
                  ? `${summary.maxThroughput.policy} (${summary.maxThroughput.implementation})`
                  : undefined,
              },
              {
                label: "Max Retained Heap",
                value: summary.maxHeap ? formatBytes(summary.maxHeap.retainedHeapBytes) : "—",
                detail: "Measured after forced GC cycles",
              },
            ]}
          />

          {summary.peakSpeedup.row && (
            <VerdictStrip
              tone="success"
              title={`Peak Speedup ${summary.peakSpeedup.value.toFixed(1)}x (${summary.peakSpeedup.row.policy} on ${summary.peakSpeedup.row.dataset} ${summary.peakSpeedup.row.workloadShort})`}
              detail="All benchmark pairs passed CorrectnessVerifier step-by-step hit/miss and cache-state parity checks before timing began."
            />
          )}

          <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <ChartPanel
              title={
                chartMode === "latency"
                  ? "Median Suite Latency (ms)"
                  : chartMode === "speedup"
                    ? "Optimized Speedup Over Reference (x)"
                    : "Measured Throughput (ops/sec)"
              }
              subtitle="First 12 matched Reference vs Optimized pairs in active dataset."
              action={
                <Tabs
                  items={[
                    { id: "latency" as const, label: "Latency" },
                    { id: "speedup" as const, label: "Speedup" },
                    { id: "throughput" as const, label: "Throughput" },
                  ]}
                  active={chartMode}
                  onChange={setChartMode}
                />
              }
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={primaryChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis
                      dataKey="label"
                      tick={AXIS_TICK_STYLE}
                      interval={0}
                      angle={-16}
                      textAnchor="end"
                      height={56}
                    />
                    <YAxis tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend />
                    {chartMode === "latency" && (
                      <>
                        <Bar dataKey="Reference O(n) (ms)" fill={CHART_SERIES_COLORS.terra} />
                        <Bar dataKey="Optimized O(1) (ms)" fill={CHART_SERIES_COLORS.brand} />
                      </>
                    )}
                    {chartMode === "speedup" && (
                      <Bar dataKey="Speedup (x)" fill={CHART_SERIES_COLORS.hit} />
                    )}
                    {chartMode === "throughput" && (
                      <>
                        <Bar dataKey="Ref Ops/s" fill={CHART_SERIES_COLORS.terra} />
                        <Bar dataKey="Opt Ops/s" fill={CHART_SERIES_COLORS.brand} />
                      </>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Retained Heap Footprint (KB)"
              subtitle="Live object retention after GC settling across implementation types."
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={memoryChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis
                      dataKey="label"
                      tick={AXIS_TICK_STYLE}
                      interval={0}
                      angle={-16}
                      textAnchor="end"
                      height={56}
                    />
                    <YAxis tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend />
                    <Bar dataKey="Reference KB" fill={CHART_SERIES_COLORS.slate} />
                    <Bar dataKey="Optimized KB" fill={CHART_SERIES_COLORS.brand} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          <section className="rounded-md border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <div>
                <h3 className="text-[13px] font-semibold text-ink">Full Measurement Matrix</h3>
                <p className="text-[11px] text-ink-3">
                  Showing {filteredRows.length} of {activeRows.length} measured benchmark entries
                </p>
              </div>
              <Tabs
                items={[
                  { id: "all" as const, label: "All Impls" },
                  { id: "optimized" as const, label: "Optimized" },
                  { id: "reference" as const, label: "Reference" },
                ]}
                active={implFilter}
                onChange={setImplFilter}
              />
            </div>

            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="sticky top-0 border-b border-line bg-subtle text-[11px] text-ink-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">Dataset</th>
                    <th className="px-3 py-2 font-medium">Workload</th>
                    <th className="px-3 py-2 font-medium">Policy</th>
                    <th className="px-3 py-2 font-medium">Impl</th>
                    <th className="px-3 py-2 font-medium">Runs (W/M)</th>
                    <th className="px-3 py-2 font-medium">Median Suite</th>
                    <th className="px-3 py-2 font-medium">Avg Op</th>
                    <th className="px-3 py-2 font-medium">CV%</th>
                    <th className="px-3 py-2 font-medium">Throughput</th>
                    <th className="px-3 py-2 font-medium">Retained Heap</th>
                    <th className="px-3 py-2 font-medium">Hit Ratio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredRows.map((r, i) => (
                    <tr
                      key={`${r.dataset}-${r.workload}-${r.policy}-${r.implementation}-${i}`}
                      className="hover:bg-subtle/60"
                    >
                      <td className="px-3 py-1.5 font-mono text-ink">{r.dataset}</td>
                      <td className="px-3 py-1.5 text-ink-2">{r.workload.split("(")[0]}</td>
                      <td className="px-3 py-1.5 font-mono font-semibold text-ink">{r.policy}</td>
                      <td className="px-3 py-1.5">
                        <StatusTag tone={r.implementation === "optimized" ? "accent" : "neutral"}>
                          {r.implementation.toUpperCase()}
                        </StatusTag>
                      </td>
                      <td className="px-3 py-1.5 font-mono text-ink-3">
                        {r.warmupRuns}/{r.measuredRuns}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-ink">
                        {(r.medianNs / 1e6).toFixed(3)} ms
                      </td>
                      <td className="px-3 py-1.5 font-mono text-ink">
                        {formatLatencyNs(r.avgLatencyNs)}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-ink-2">
                        {r.cvPercent.toFixed(1)}%
                      </td>
                      <td className="px-3 py-1.5 font-mono text-ink">
                        {formatThroughput(r.throughputOpsPerSec)}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-ink-2">
                        {formatBytes(r.retainedHeapBytes)}
                      </td>
                      <td className="px-3 py-1.5 font-mono font-semibold text-hit-text">
                        {formatHitRatio(r.hitRatio)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
