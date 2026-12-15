import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Download, Play, Trash2 } from "lucide-react";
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
  Button,
  ChartPanel,
  StatStrip,
} from "../components/ui/Primitives";
import {
  clearHistoryRuns,
  deleteHistoryRun,
  fetchHistory,
  fetchSavedBenchmark,
  historyCsvDownloadUrl,
  runCompare,
} from "../services/api";
import type {
  BenchmarkRow,
  CompareResponse,
  ExperimentRunSummary,
  HealthResponse,
  NavSectionId,
} from "../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  PRESET_SEQUENCES,
  formatHitRatio,
  formatLatencyNs,
  pairBenchmarkRows,
} from "../utils/cacheHelpers";
import { downloadCsv } from "../utils/csvExport";

interface OverviewPageProps {
  health: HealthResponse | null;
  onNavigate: (id: NavSectionId) => void;
}

function SystemArchitectureDiagram({
  onNavigate,
}: {
  onNavigate: (id: NavSectionId) => void;
}) {
  const nodes: { id: NavSectionId; x: number; y: number; w: number; title: string; sub: string }[] = [
    { id: "trace", x: 16, y: 24, w: 120, title: "Trace Analyzer", sub: "CSV & Reuse Dist" },
    { id: "load-balancer", x: 168, y: 24, w: 120, title: "Load Balancer", sub: "6 Routing Policies" },
    { id: "cache", x: 320, y: 24, w: 126, title: "Cache Engine", sub: "Java O(1) / Capacity" },
    { id: "allocator", x: 168, y: 112, w: 120, title: "Resource Allocator", sub: "CPU / RAM / Cluster" },
    { id: "distributed", x: 320, y: 112, w: 126, title: "Distributed Lab", sub: "Edge PoPs & Sync" },
    { id: "redis", x: 478, y: 24, w: 114, title: "Redis Lab", sub: "Live RESP Instance" },
    { id: "capacity", x: 478, y: 112, w: 114, title: "Capacity Planner", sub: "Bottleneck Model" },
  ];

  return (
    <div className="rounded border border-line bg-card p-3">
      <div className="mb-2 flex items-center justify-between text-[11px] text-ink-3">
        <span className="font-medium text-ink-2">Interactive Systems Architecture</span>
        <span>Click any subsystem to open</span>
      </div>
      <svg viewBox="0 0 608 184" className="w-full" role="img" aria-label="RESORA systems pipeline diagram">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--cx-border-strong)" />
          </marker>
        </defs>

        {/* Flow connectors */}
        <line x1="136" y1="50" x2="168" y2="50" stroke="var(--cx-border-strong)" strokeWidth="1.5" markerEnd="url(#arrow)" />
        <line x1="288" y1="50" x2="320" y2="50" stroke="var(--cx-border-strong)" strokeWidth="1.5" markerEnd="url(#arrow)" />
        <line x1="446" y1="50" x2="478" y2="50" stroke="var(--cx-border-strong)" strokeWidth="1.5" markerEnd="url(#arrow)" />
        <line x1="228" y1="76" x2="228" y2="112" stroke="var(--cx-border-strong)" strokeWidth="1.5" markerEnd="url(#arrow)" />
        <line x1="383" y1="76" x2="383" y2="112" stroke="var(--cx-border-strong)" strokeWidth="1.5" markerEnd="url(#arrow)" />
        <line x1="288" y1="138" x2="320" y2="138" stroke="var(--cx-border-strong)" strokeWidth="1.5" markerEnd="url(#arrow)" />
        <line x1="446" y1="138" x2="478" y2="138" stroke="var(--cx-border-strong)" strokeWidth="1.5" markerEnd="url(#arrow)" />

        {nodes.map((n) => (
          <g
            key={n.id}
            onClick={() => onNavigate(n.id)}
            className="cursor-pointer"
          >
            <rect
              x={n.x}
              y={n.y}
              width={n.w}
              height="52"
              rx="4"
              fill="var(--cx-subtle)"
              stroke="var(--cx-border-strong)"
              strokeWidth="1"
            />
            <text
              x={n.x + 10}
              y={n.y + 22}
              fill="var(--cx-ink)"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="IBM Plex Sans, sans-serif"
            >
              {n.title}
            </text>
            <text
              x={n.x + 10}
              y={n.y + 39}
              fill="var(--cx-ink-3)"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {n.sub}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function OverviewPage({ health, onNavigate }: OverviewPageProps) {
  const [runs, setRuns] = useState<ExperimentRunSummary[]>([]);
  const [savedBenchRows, setSavedBenchRows] = useState<BenchmarkRow[]>([]);
  const [quickCompare, setQuickCompare] = useState<CompareResponse | null>(null);
  const [activePresetId, setActivePresetId] = useState<string>(PRESET_SEQUENCES[0].id);
  const [loadingPreset, setLoadingPreset] = useState<boolean>(false);

  useEffect(() => {
    fetchHistory()
      .then((res) => setRuns(res.runs))
      .catch(() => {});

    fetchSavedBenchmark("e1-cap100")
      .then((res) => setSavedBenchRows(res.results))
      .catch(() => {});

    const first = PRESET_SEQUENCES[0];
    runCompare({
      capacity: first.capacity,
      requests: first.requests,
      algorithms: ["FIFO", "LRU", "LFU", "MRU", "TTL"],
      implementation: "optimized",
      includeSteps: false,
    })
      .then((res) => setQuickCompare(res))
      .catch(() => {});
  }, []);

  async function runHomePreset(presetId: string) {
    const preset = PRESET_SEQUENCES.find((p) => p.id === presetId) ?? PRESET_SEQUENCES[0];
    setActivePresetId(preset.id);
    setLoadingPreset(true);
    try {
      const res = await runCompare({
        capacity: preset.capacity,
        requests: preset.requests,
        algorithms: ["FIFO", "LRU", "LFU", "MRU", "TTL"],
        implementation: "optimized",
        includeSteps: false,
      });
      setQuickCompare(res);
    } catch {
      // ignore transient error
    } finally {
      setLoadingPreset(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      await deleteHistoryRun(id);
      setRuns((prev) => prev.filter((r) => r.id !== id));
    } catch {
      // ignore transient error
    }
  }

  async function handleClearAllRuns() {
    try {
      await clearHistoryRuns();
      setRuns([]);
    } catch {
      // ignore transient error
    }
  }

  const pairedBench = useMemo(() => pairBenchmarkRows(savedBenchRows), [savedBenchRows]);

  const peakSpeedup = useMemo(() => {
    return pairedBench.reduce<{ label: string; speedup: number }>(
      (best, row) =>
        row.speedup && row.speedup > best.speedup
          ? { label: `${row.policy} · ${row.dataset} ${row.workloadShort}`, speedup: row.speedup }
          : best,
      { label: "e1-cap100", speedup: 0 }
    );
  }, [pairedBench]);

  const stressLatencyChart = useMemo(() => {
    return pairedBench
      .filter((r) => r.dataset === "STRESS" && (r.workloadShort === "Zipfian" || r.workloadShort === "RecencyBiased"))
      .map((r) => ({
        name: `${r.workloadShort.replace("Biased", "")} · ${r.policy}`,
        "Ref O(n) ms": r.reference ? Number((r.reference.medianNs / 1e6).toFixed(1)) : 0,
        "Opt O(1) ms": r.optimized ? Number((r.optimized.medianNs / 1e6).toFixed(1)) : 0,
      }));
  }, [pairedBench]);

  const liveHitChart = useMemo(() => {
    if (!quickCompare) return [];
    return quickCompare.results.map((r) => ({
      policy: r.algorithm,
      "Hit Ratio %": Number((r.stats.hitRatio * 100).toFixed(1)),
    }));
  }, [quickCompare]);

  const zipfLfu = savedBenchRows.find(
    (r) => r.dataset === "STRESS" && r.workload.startsWith("Zipfian") && r.policy === "LFU" && r.implementation === "optimized"
  );
  const recLru = savedBenchRows.find(
    (r) => r.dataset === "STRESS" && r.workload.startsWith("Recency") && r.policy === "LRU" && r.implementation === "optimized"
  );

  return (
    <div className="space-y-6">
      {/* Editorial Product Introduction + Interactive Architecture Visualization */}
      <section className="grid grid-cols-1 gap-6 border-b border-line pb-6 lg:grid-cols-[1.1fr_1.2fr]">
        <div className="space-y-3">
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            RESORA — Intelligent Resource Management &amp; Systems Optimization
          </h1>
          <p className="text-xs leading-relaxed text-ink-2">
            RESORA is an interactive engineering workbench for studying how caching policies, CPU/memory schedulers, load balancers, and edge topologies behave under competing workloads and failures.
          </p>
          <p className="text-xs leading-relaxed text-ink-2">
            Cache policies and benchmarks execute directly on a Java 17+ engine (<code>resora-engine.jar</code>), trace analytics compute exact reuse distances from uploaded CSVs, Redis experiments run against a live Redis 7 instance, and scheduling/network labs expose explicit discrete-event simulation assumptions.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button variant="primary" onClick={() => onNavigate("cache")}>
              Cache Engine <ArrowRight className="h-3.5 w-3.5" />
            </Button>
            <Button variant="secondary" onClick={() => onNavigate("trace")}>
              Analyze CSV Trace
            </Button>
            <Button variant="secondary" onClick={() => onNavigate("benchmarks")}>
              Benchmark Studio
            </Button>
            {savedBenchRows.length > 0 && (
              <Button
                variant="ghost"
                onClick={() =>
                  downloadCsv(
                    "resora-e1-cap100-benchmarks.csv",
                    ["dataset", "workload", "policy", "implementation", "median_ns", "avg_latency_ns", "throughput_ops_s", "hit_ratio"],
                    savedBenchRows.map((r) => [
                      r.dataset,
                      r.workload,
                      r.policy,
                      r.implementation,
                      r.medianNs,
                      r.avgLatencyNs.toFixed(2),
                      r.throughputOpsPerSec.toFixed(1),
                      r.hitRatio.toFixed(4),
                    ])
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                Suite CSV
              </Button>
            )}
          </div>
        </div>

        <SystemArchitectureDiagram onNavigate={onNavigate} />
      </section>

      {/* Single Hairline-Divided Telemetry Strip */}
      <StatStrip
        items={[
          {
            label: "Peak O(1) Speedup (e1-cap100)",
            value: peakSpeedup.speedup > 0 ? `${peakSpeedup.speedup.toFixed(1)}x` : "--",
            detail: peakSpeedup.label,
            tone: "accent",
          },
          {
            label: "STRESS 500k Hit Ratio",
            value:
              zipfLfu && recLru
                ? `${formatHitRatio(recLru.hitRatio, 1)} / ${formatHitRatio(zipfLfu.hitRatio, 1)}`
                : "--",
            detail: "LRU Recency / LFU Zipfian",
            tone: "positive",
          },
          {
            label: "Java Engine Runtime",
            value: health?.jarPresent ? `JDK ${health.javaVersion ?? "17+"}` : "Offline",
            detail: `SQLite: ${health?.sqliteOk ? "Connected" : "Unavailable"}`,
          },
          {
            label: "Recorded Runs",
            value: runs.length,
            detail: "Stored locally in SQLite",
          },
        ]}
      />

      {/* Side-by-Side Live Engine & Benchmark Visualizations */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartPanel
          title="Live Java Cache Policy Comparison"
          subtitle="Executed on resora-engine.jar — select a sequence preset to re-run."
          action={
            <div className="flex flex-wrap gap-1">
              {PRESET_SEQUENCES.slice(0, 3).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={loadingPreset}
                  onClick={() => void runHomePreset(p.id)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                    activePresetId === p.id
                      ? "border-brand bg-brand-soft text-brand-text"
                      : "border-line bg-subtle text-ink-2 hover:text-ink"
                  }`}
                >
                  <Play className="h-2.5 w-2.5" />
                  {p.label}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={liveHitChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                <XAxis dataKey="policy" tick={AXIS_TICK_STYLE} />
                <YAxis domain={[0, 100]} unit="%" tick={AXIS_TICK_STYLE} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend />
                <Bar dataKey="Hit Ratio %" fill={CHART_SERIES_COLORS.brand} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {quickCompare && (
            <div className="mt-2 flex items-center justify-between border-t border-line pt-2 font-mono text-[11px] text-ink-2">
              <span>
                cap={quickCompare.capacity} · {quickCompare.totalRequests} ops ·{" "}
                {quickCompare.results[0] ? formatLatencyNs(quickCompare.results[0].avgLatencyNs) : ""}/op
              </span>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `resora-quick-compare-${activePresetId}.csv`,
                    ["policy", "capacity", "hits", "misses", "evictions", "hit_ratio"],
                    quickCompare.results.map((r) => [
                      r.algorithm,
                      r.capacity,
                      r.stats.hits,
                      r.stats.misses,
                      r.stats.evictions,
                      r.stats.hitRatio.toFixed(4),
                    ])
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 font-sans font-medium text-brand-text hover:underline"
              >
                <Download className="h-3 w-3" /> Export CSV
              </button>
            </div>
          )}
        </ChartPanel>

        <ChartPanel
          title="Asymptotic Latency: Reference O(n) vs Optimized O(1)"
          subtitle="Saved benchmark suite e1-cap100 (500,000 requests, capacity=100)."
          action={
            <button
              type="button"
              onClick={() => onNavigate("benchmarks")}
              className="cursor-pointer text-[11px] font-medium text-brand-text hover:underline"
            >
              Open Benchmark Studio →
            </button>
          }
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stressLatencyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                <XAxis dataKey="name" tick={AXIS_TICK_STYLE} />
                <YAxis tick={AXIS_TICK_STYLE} unit=" ms" />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend />
                <Bar dataKey="Ref O(n) ms" fill={CHART_SERIES_COLORS.slate} radius={[2, 2, 0, 0]} />
                <Bar dataKey="Opt O(1) ms" fill={CHART_SERIES_COLORS.brand} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartPanel>
      </div>

      {/* Experiment Run Log Table */}
      <section className="overflow-hidden rounded border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle px-4 py-2">
          <h2 className="text-xs font-semibold text-ink">Experiment Run Log</h2>
          <div className="flex items-center gap-2">
            <a
              href={historyCsvDownloadUrl()}
              download="resora-run-log.csv"
              className="inline-flex items-center gap-1 rounded border border-line bg-card px-2.5 py-1 text-[11px] font-medium text-ink hover:border-brand hover:text-brand-text"
            >
              <Download className="h-3 w-3" />
              Download Run Log CSV
            </a>
            {runs.length > 0 && (
              <Button variant="danger" size="sm" onClick={() => void handleClearAllRuns()}>
                Clear Log
              </Button>
            )}
          </div>
        </div>

        {runs.length === 0 ? (
          <p className="px-4 py-5 text-xs text-ink-2">
            No runs recorded yet. Execute any module simulation or sweep to log entries here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-subtle/50 text-ink-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Timestamp</th>
                  <th className="px-4 py-2 font-medium">Module</th>
                  <th className="px-4 py-2 font-medium">Experiment</th>
                  <th className="px-4 py-2 text-right font-medium">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {runs.slice(0, 12).map((r) => (
                  <tr key={r.id} className="hover:bg-subtle/40">
                    <td className="px-4 py-2 font-mono text-[11px] text-ink-3">
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] uppercase text-ink-2">
                      {r.module}
                    </td>
                    <td className="px-4 py-2 font-medium text-ink">{r.title}</td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(r.id)}
                        className="cursor-pointer rounded p-1 text-ink-3 hover:bg-subtle hover:text-miss"
                        title="Delete run"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
