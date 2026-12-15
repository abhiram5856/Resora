import { useState } from "react";
import { Download, HardDrive, Loader2, Play, Plus, Trash2 } from "lucide-react";
import { downloadCsv } from "../utils/csvExport";
import {
  Button,
  ChartPanel,
  PageHeader,
  StatStrip,
  StatusTag,
  Tabs,
} from "../components/ui/Primitives";
import {
  Area,
  AreaChart,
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
  compareClusterAllocation,
  compareCpuScheduling,
  compareMemoryAllocation,
  saveHistoryRun,
} from "../services/api";
import type {
  ClusterAllocResult,
  ClusterWorkloadInput,
  CpuAlgorithm,
  CpuProcessInput,
  CpuScheduleResult,
  MemoryAllocResult,
  MemoryBlockInput,
} from "../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  formatHitRatio,
} from "../utils/cacheHelpers";
import { AssumptionBadge, VerdictStrip } from "../components/shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../components/shared/StatusStates";

type AllocatorTab = "cpu" | "memory" | "cluster";

const DEFAULT_CPU: CpuProcessInput[] = [
  { id: "P1", arrivalTime: 0, burstTime: 7, priority: 1 },
  { id: "P2", arrivalTime: 1, burstTime: 2, priority: 4 },
  { id: "P3", arrivalTime: 2, burstTime: 4, priority: 2 },
  { id: "P4", arrivalTime: 3, burstTime: 1, priority: 5 },
];

const DEFAULT_MEM: MemoryBlockInput[] = [
  { id: "H1", sizeMb: 100, arrivalTick: 0, durationTicks: 2 },
  { id: "G1", sizeMb: 50, arrivalTick: 0, durationTicks: 15 },
  { id: "H2", sizeMb: 60, arrivalTick: 0, durationTicks: 2 },
  { id: "G2", sizeMb: 90, arrivalTick: 0, durationTicks: 15 },
  { id: "Fit55", sizeMb: 55, arrivalTick: 3, durationTicks: 8 },
  { id: "Big90", sizeMb: 90, arrivalTick: 4, durationTicks: 5 },
];

const DEFAULT_CLUSTER: ClusterWorkloadInput[] = [
  { id: "API-Batch", cpuDemand: 6, memoryDemand: 4096, priority: 1, weight: 1, arrivalTick: 0, durationTicks: 5 },
  { id: "ML-Score", cpuDemand: 4, memoryDemand: 3072, priority: 4, weight: 3, arrivalTick: 1, durationTicks: 4 },
  { id: "Search-Q", cpuDemand: 2, memoryDemand: 2048, priority: 3, weight: 2, arrivalTick: 1, durationTicks: 3 },
  { id: "Oversized", cpuDemand: 12, memoryDemand: 2048, priority: 5, weight: 2, arrivalTick: 2, durationTicks: 2 },
];

export function ResourceAllocatorPage() {
  const [tab, setTab] = useState<AllocatorTab>("cpu");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // CPU state
  const [cpuCores, setCpuCores] = useState(1);
  const [quantum, setQuantum] = useState(2);
  const [agingInterval, setAgingInterval] = useState(0);
  const [cpuProcesses, setCpuProcesses] = useState<CpuProcessInput[]>(DEFAULT_CPU);
  const [cpuResults, setCpuResults] = useState<CpuScheduleResult[]>([]);
  const [activeCpuIdx, setActiveCpuIdx] = useState(0);

  // Memory state
  const [totalMemMb, setTotalMemMb] = useState(300);
  const [memRequests, setMemRequests] = useState<MemoryBlockInput[]>(DEFAULT_MEM);
  const [memResults, setMemResults] = useState<MemoryAllocResult[]>([]);

  // Cluster state
  const [clusterCpu, setClusterCpu] = useState(8);
  const [clusterMemMb, setClusterMemMb] = useState(8192);
  const [clusterWorkloads, setClusterWorkloads] = useState<ClusterWorkloadInput[]>(DEFAULT_CLUSTER);
  const [clusterResults, setClusterResults] = useState<ClusterAllocResult[]>([]);

  async function runExperiment() {
    setLoading(true);
    setError(null);
    try {
      if (tab === "cpu") {
        const algos: CpuAlgorithm[] = ["FCFS", "SJF", "PRIORITY", "ROUND_ROBIN"];
        const res = await compareCpuScheduling({
          cpuCores,
          algorithms: algos,
          quantum,
          agingInterval,
          processes: cpuProcesses,
        });
        setCpuResults(res.results);
        setActiveCpuIdx(0);
        saveHistoryRun({
          module: "allocator",
          title: `CPU Scheduling (${cpuCores} core, ${cpuProcesses.length} procs)`,
          summary: { bestAvgWait: Math.min(...res.results.map((r) => r.metrics.avgWaitingTime)) },
          payload: { mode: "cpu" },
        }).catch(() => {});
      } else if (tab === "memory") {
        const res = await compareMemoryAllocation({
          totalMemoryMb: totalMemMb,
          requests: memRequests,
        });
        setMemResults(res.results);
      } else {
        const res = await compareClusterAllocation({
          cpuCapacity: clusterCpu,
          memoryCapacityMb: clusterMemMb,
          workloads: clusterWorkloads,
        });
        setClusterResults(res.results);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Allocation simulation failed.");
    } finally {
      setLoading(false);
    }
  }

  const activeCpu = cpuResults[activeCpuIdx];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Resource Allocation Engine"
        description="Discrete-event models for CPU scheduling, contiguous RAM fitting, and cluster multi-resource admission."
        actions={
          <Tabs
            items={[
              { id: "cpu" as const, label: "CPU Scheduling" },
              { id: "memory" as const, label: "Memory (First / Best Fit)" },
              { id: "cluster" as const, label: "Cluster Multi-Resource" },
            ]}
            active={tab}
            onChange={setTab}
          />
        }
      />

      {/* Configuration Panel */}
      <section className="space-y-4 rounded-md border border-line bg-surface p-4">
        {tab === "cpu" && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">CPU Cores</span>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={cpuCores}
                  onChange={(e) => setCpuCores(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">RR Quantum (ticks)</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={quantum}
                  onChange={(e) => setQuantum(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">Priority Aging (0=off)</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={agingInterval}
                  onChange={(e) => setAgingInterval(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    setCpuProcesses((prev) => [
                      ...prev,
                      { id: `P${prev.length + 1}`, arrivalTime: 0, burstTime: 3, priority: 2 },
                    ])
                  }
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink hover:border-brand"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Process
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle text-ink-3">
                  <tr>
                    <th className="px-3 py-2">Process ID</th>
                    <th className="px-3 py-2">Arrival Tick</th>
                    <th className="px-3 py-2">Burst Ticks</th>
                    <th className="px-3 py-2">Priority (higher = urgent)</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {cpuProcesses.map((p, i) => (
                    <tr key={`${p.id}-${i}`}>
                      <td className="px-3 py-1.5">
                        <input
                          value={p.id}
                          onChange={(e) =>
                            setCpuProcesses((prev) =>
                              prev.map((x, idx) => (idx === i ? { ...x, id: e.target.value } : x))
                            )
                          }
                          className="w-24 rounded border border-line bg-subtle px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={p.arrivalTime}
                          onChange={(e) =>
                            setCpuProcesses((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, arrivalTime: Number(e.target.value) || 0 } : x
                              )
                            )
                          }
                          className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="number"
                          min={1}
                          value={p.burstTime}
                          onChange={(e) =>
                            setCpuProcesses((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, burstTime: Math.max(1, Number(e.target.value) || 1) } : x
                              )
                            )
                          }
                          className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="number"
                          min={1}
                          value={p.priority}
                          onChange={(e) =>
                            setCpuProcesses((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, priority: Math.max(1, Number(e.target.value) || 1) } : x
                              )
                            )
                          }
                          className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setCpuProcesses((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev))
                          }
                          className="cursor-pointer text-ink-3 hover:text-miss"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "memory" && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">Total Contiguous RAM (MB)</span>
                <input
                  type="number"
                  min={16}
                  value={totalMemMb}
                  onChange={(e) => setTotalMemMb(Math.max(16, Number(e.target.value) || 16))}
                  className="w-40 rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setMemRequests((prev) => [
                    ...prev,
                    { id: `M${prev.length + 1}`, sizeMb: 40, arrivalTick: 2, durationTicks: 6 },
                  ])
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink"
              >
                <Plus className="h-3.5 w-3.5" /> Add Memory Request
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle text-ink-3">
                  <tr>
                    <th className="px-3 py-2">Block ID</th>
                    <th className="px-3 py-2">Size (MB)</th>
                    <th className="px-3 py-2">Arrival Tick</th>
                    <th className="px-3 py-2">Duration Ticks</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {memRequests.map((m, i) => (
                    <tr key={`${m.id}-${i}`}>
                      <td className="px-3 py-1.5 font-mono">{m.id}</td>
                      <td className="px-3 py-1.5">
                        <input
                          type="number"
                          min={1}
                          value={m.sizeMb}
                          onChange={(e) =>
                            setMemRequests((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, sizeMb: Math.max(1, Number(e.target.value) || 1) } : x
                              )
                            )
                          }
                          className="w-24 rounded border border-line bg-subtle px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={m.arrivalTick}
                          onChange={(e) =>
                            setMemRequests((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, arrivalTick: Number(e.target.value) || 0 } : x
                              )
                            )
                          }
                          className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="number"
                          min={1}
                          value={m.durationTicks}
                          onChange={(e) =>
                            setMemRequests((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, durationTicks: Math.max(1, Number(e.target.value) || 1) } : x
                              )
                            )
                          }
                          className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setMemRequests((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev))
                          }
                          className="cursor-pointer text-ink-3 hover:text-miss"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "cluster" && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">Cluster CPU Capacity</span>
                <input
                  type="number"
                  min={1}
                  value={clusterCpu}
                  onChange={(e) => setClusterCpu(Math.max(1, Number(e.target.value) || 1))}
                  className="w-36 rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-2">Cluster RAM (MB)</span>
                <input
                  type="number"
                  min={256}
                  value={clusterMemMb}
                  onChange={(e) => setClusterMemMb(Math.max(256, Number(e.target.value) || 256))}
                  className="w-36 rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setClusterWorkloads((prev) => [
                    ...prev,
                    {
                      id: `Job-${prev.length + 1}`,
                      cpuDemand: 2,
                      memoryDemand: 1024,
                      priority: 2,
                      weight: 1.5,
                      arrivalTick: 1,
                      durationTicks: 3,
                    },
                  ])
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink"
              >
                <Plus className="h-3.5 w-3.5" /> Add Workload
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle text-ink-3">
                  <tr>
                    <th className="px-3 py-2">Workload</th>
                    <th className="px-3 py-2">CPU</th>
                    <th className="px-3 py-2">RAM (MB)</th>
                    <th className="px-3 py-2">Priority</th>
                    <th className="px-3 py-2">Weight</th>
                    <th className="px-3 py-2">Arrival</th>
                    <th className="px-3 py-2">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {clusterWorkloads.map((w, i) => (
                    <tr key={`${w.id}-${i}`}>
                      <td className="px-3 py-1.5 font-mono">{w.id}</td>
                      <td className="px-3 py-1.5">{w.cpuDemand}</td>
                      <td className="px-3 py-1.5">{w.memoryDemand}</td>
                      <td className="px-3 py-1.5">{w.priority}</td>
                      <td className="px-3 py-1.5">{w.weight}</td>
                      <td className="px-3 py-1.5">{w.arrivalTick}</td>
                      <td className="px-3 py-1.5">{w.durationTicks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={() => void runExperiment()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run Strategy Comparison
          </button>
        </div>

        {error && <ErrorBanner message={error} />}
      </section>

      {loading && <LoadingPanel title="Simulating allocation strategies..." />}

      {/* CPU Output */}
      {!loading && tab === "cpu" && cpuResults.length > 0 && activeCpu && (
        <div className="space-y-5">
          <VerdictStrip
            tone="success"
            title={`Lowest Avg Wait: ${[...cpuResults].sort((a, b) => a.metrics.avgWaitingTime - b.metrics.avgWaitingTime)[0].algorithm}`}
            detail={cpuResults
              .map((r) => `${r.algorithm}: wait=${r.metrics.avgWaitingTime.toFixed(2)}t, tat=${r.metrics.avgTurnaroundTime.toFixed(2)}t`)
              .join(" · ")}
            action={
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    "resora-cpu-scheduling-comparison.csv",
                    [
                      "algorithm",
                      "makespan_ticks",
                      "cpu_utilization",
                      "avg_waiting_time",
                      "avg_turnaround_time",
                      "avg_response_time",
                      "throughput",
                      "context_switches",
                      "jains_fairness_index",
                    ],
                    cpuResults.map((r) => [
                      r.algorithm,
                      r.makespan,
                      r.metrics.cpuUtilization.toFixed(4),
                      r.metrics.avgWaitingTime.toFixed(3),
                      r.metrics.avgTurnaroundTime.toFixed(3),
                      r.metrics.avgResponseTime.toFixed(3),
                      r.metrics.throughput.toFixed(4),
                      r.metrics.contextSwitches,
                      r.metrics.jainsFairnessIndex.toFixed(4),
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

          <StatStrip
            items={[
              {
                label: "Selected Strategy",
                value: activeCpu.algorithm,
                detail: `${cpuCores} cores · makespan ${activeCpu.makespan} ticks`,
                tone: "accent",
              },
              {
                label: "CPU Utilization",
                value: formatHitRatio(activeCpu.metrics.cpuUtilization, 1),
                detail: `${(activeCpu.metrics.completionRate * 100).toFixed(0)}% completed`,
                tone: "positive",
              },
              {
                label: "Avg Waiting / Turnaround",
                value: `${activeCpu.metrics.avgWaitingTime.toFixed(2)}t / ${activeCpu.metrics.avgTurnaroundTime.toFixed(2)}t`,
                detail: `Response ${activeCpu.metrics.avgResponseTime.toFixed(2)}t`,
              },
              {
                label: "Jain Fairness / Ctx Switches",
                value: `${activeCpu.metrics.jainsFairnessIndex.toFixed(3)} / ${activeCpu.metrics.contextSwitches}`,
                detail: `Throughput ${activeCpu.metrics.throughput.toFixed(3)} proc/tick`,
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartPanel
              title="Strategy Comparison (Wait vs Turnaround)"
              subtitle="Identical arrival and burst workload evaluated across all 4 CPU algorithms."
            >
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={cpuResults.map((r) => ({
                      algorithm: r.algorithm,
                      "Avg Wait": Number(r.metrics.avgWaitingTime.toFixed(2)),
                      "Avg Turnaround": Number(r.metrics.avgTurnaroundTime.toFixed(2)),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis dataKey="algorithm" tick={AXIS_TICK_STYLE} />
                    <YAxis tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend />
                    <Bar dataKey="Avg Wait" fill={CHART_SERIES_COLORS.terra} />
                    <Bar dataKey="Avg Turnaround" fill={CHART_SERIES_COLORS.brand} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <section className="space-y-3 rounded-md border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13px] font-semibold text-ink">
                    Scaled Core Gantt Timeline ({activeCpu.algorithm})
                  </h3>
                  <p className="text-[11px] text-ink-3">
                    Horizontal execution slices from tick 0 to {activeCpu.makespan}
                  </p>
                </div>
                <div className="flex gap-1">
                  {cpuResults.map((r, idx) => (
                    <button
                      key={r.algorithm}
                      type="button"
                      onClick={() => setActiveCpuIdx(idx)}
                      className={`cursor-pointer rounded border px-2 py-1 font-mono text-[11px] font-medium ${
                        idx === activeCpuIdx
                          ? "border-brand bg-brand text-white"
                          : "border-line bg-subtle text-ink-2 hover:text-ink"
                      }`}
                    >
                      {r.algorithm}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                {Array.from({ length: cpuCores }, (_, coreId) => {
                  const coreSlices = activeCpu.gantt.filter((g) => g.coreId === coreId);
                  const totalTicks = Math.max(1, activeCpu.makespan);
                  return (
                    <div key={coreId} className="flex items-center gap-2.5 text-xs">
                      <span className="w-14 shrink-0 font-mono text-[11px] text-ink-3">
                        Core {coreId}
                      </span>
                      <div className="relative h-7 flex-1 overflow-hidden rounded border border-line bg-canvas">
                        {coreSlices.map((s, idx) => {
                          const leftPct = (s.startTick / totalTicks) * 100;
                          const widthPct = Math.max(
                            2,
                            ((s.endTick - s.startTick) / totalTicks) * 100
                          );
                          return (
                            <div
                              key={`${s.processId}-${idx}`}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              title={`${s.processId}: [${s.startTick}, ${s.endTick}] (${s.endTick - s.startTick} ticks)`}
                              className="absolute top-0.5 bottom-0.5 flex items-center justify-center overflow-hidden rounded-xs border border-brand-line bg-brand-soft px-1 font-mono text-[10px] font-semibold text-brand-text"
                            >
                              {s.processId}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between pl-16.5 font-mono text-[10px] text-ink-3">
                  <span>t = 0</span>
                  <span>t = {Math.round(activeCpu.makespan / 2)}</span>
                  <span>t = {activeCpu.makespan}</span>
                </div>
              </div>
            </section>
          </div>

          <section className="rounded-md border border-line bg-surface">
            <div className="border-b border-line px-4 py-2.5">
              <h3 className="text-[13px] font-semibold text-ink">
                Allocation Decision Audit Log ({activeCpu.algorithm})
              </h3>
            </div>
            <div className="max-h-52 overflow-y-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="sticky top-0 border-b border-line bg-subtle text-[11px] text-ink-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">Tick</th>
                    <th className="px-3 py-2 font-medium">Action</th>
                    <th className="px-3 py-2 font-medium">Target</th>
                    <th className="px-3 py-2 font-medium">Scheduling Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {activeCpu.decisionLog.map((d, i) => (
                    <tr key={i} className="hover:bg-subtle/60">
                      <td className="px-3 py-1.5 font-mono text-ink-3">t={d.tick}</td>
                      <td className="px-3 py-1.5 font-mono font-semibold text-brand-text">{d.action}</td>
                      <td className="px-3 py-1.5 font-mono text-ink">{d.targetId}</td>
                      <td className="px-3 py-1.5 text-ink-2">{d.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <AssumptionBadge label="Simulation Model" text={activeCpu.simulationAssumption} />
        </div>
      )}

      {/* Memory Output */}
      {!loading && tab === "memory" && memResults.length > 0 && (
        <div className="space-y-5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  "resora-memory-allocation-comparison.csv",
                  [
                    "algorithm",
                    "total_memory_mb",
                    "avg_utilization",
                    "peak_utilization",
                    "avg_external_fragmentation",
                    "allocation_success_rate",
                    "allocated_count",
                    "rejected_count",
                  ],
                  memResults.map((r) => [
                    r.algorithm,
                    r.totalMemoryMb,
                    r.metrics.avgMemoryUtilization.toFixed(4),
                    r.metrics.peakMemoryUtilization.toFixed(4),
                    r.metrics.avgExternalFragmentation.toFixed(4),
                    r.metrics.allocationSuccessRate.toFixed(4),
                    r.metrics.allocatedCount,
                    r.metrics.rejectedCount,
                  ])
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink hover:border-brand hover:text-brand-text"
            >
              <Download className="h-3.5 w-3.5" />
              Download Memory CSV
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {memResults.map((res) => (
              <section key={res.algorithm} className="space-y-3 rounded-md border border-line bg-surface p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-[13px] font-semibold text-ink">{res.algorithm}</h3>
                  <StatusTag tone={res.metrics.rejectedCount === 0 ? "positive" : "danger"}>
                    Success {formatHitRatio(res.metrics.allocationSuccessRate, 1)} ({res.metrics.rejectedCount} rejected)
                  </StatusTag>
                </div>

                <div className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded border border-line bg-canvas text-xs tabular-nums">
                  <div className="p-2.5">
                    <p className="text-[11px] text-ink-3">Peak Util</p>
                    <p className="font-mono font-semibold text-ink">{formatHitRatio(res.metrics.peakMemoryUtilization, 1)}</p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-ink-3">Avg Ext Frag</p>
                    <p className="font-mono font-semibold text-evict-text">{formatHitRatio(res.metrics.avgExternalFragmentation, 1)}</p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-ink-3">Allocated</p>
                    <p className="font-mono font-semibold text-ink">{res.metrics.allocatedCount}</p>
                  </div>
                </div>

                {res.snapshots.slice(-1).map((snap) => (
                  <div key={snap.tick} className="space-y-1.5">
                    <p className="font-mono text-[11px] text-ink-3">
                      Contiguous RAM Map (tick={snap.tick}, total={res.totalMemoryMb} MB)
                    </p>
                    <div className="flex h-7 w-full overflow-hidden rounded border border-line">
                      {snap.segments.map((seg, idx) => (
                        <div
                          key={idx}
                          style={{ width: `${(seg.sizeMb / res.totalMemoryMb) * 100}%` }}
                          title={`${seg.id}: ${seg.sizeMb} MB @ ${seg.startMb} MB`}
                          className={`flex items-center justify-center truncate border-r border-card/40 text-[10px] font-semibold ${
                            seg.status === "allocated"
                              ? "bg-brand text-white"
                              : "bg-subtle text-ink-3"
                          }`}
                        >
                          {seg.sizeMb >= 30 ? `${seg.id} (${seg.sizeMb})` : ""}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {res.rejectedRequests.length > 0 && (
                  <div className="rounded-lg border border-miss-line bg-miss-soft p-2.5 text-xs text-miss-text">
                    {res.rejectedRequests[0].reason}
                  </div>
                )}
              </section>
            ))}
          </div>
          <AssumptionBadge label="Memory Model" text={memResults[0].simulationAssumption} />
        </div>
      )}

      {/* Cluster Multi-Resource Output */}
      {!loading && tab === "cluster" && clusterResults.length > 0 && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-ink">Cluster Strategy Comparison</h3>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                downloadCsv(
                  "resora-cluster-allocation-comparison.csv",
                  [
                    "algorithm",
                    "makespan",
                    "avg_cpu_utilization",
                    "avg_memory_utilization",
                    "allocation_efficiency",
                    "avg_waiting_time",
                    "contention_ticks",
                    "completion_rate",
                    "jains_fairness_index",
                  ],
                  clusterResults.map((r) => [
                    r.algorithm,
                    r.makespan,
                    r.metrics.avgCpuUtilization.toFixed(4),
                    r.metrics.avgMemoryUtilization.toFixed(4),
                    r.metrics.allocationEfficiency.toFixed(4),
                    r.metrics.avgWaitingTime.toFixed(3),
                    r.metrics.contentionTicks,
                    r.metrics.completionRate.toFixed(4),
                    r.metrics.jainsFairnessIndex.toFixed(4),
                  ])
                )
              }
            >
              <Download className="h-3.5 w-3.5" />
              Download Cluster CSV
            </Button>
          </div>

          <div className="overflow-x-auto rounded-md border border-line bg-surface">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-line bg-subtle text-[11px] text-ink-3">
                <tr>
                  <th className="px-3 py-2 font-medium">Strategy</th>
                  <th className="px-3 py-2 font-medium">Efficiency</th>
                  <th className="px-3 py-2 font-medium">Avg CPU / RAM</th>
                  <th className="px-3 py-2 font-medium">Contention Ticks</th>
                  <th className="px-3 py-2 font-medium">Avg Wait</th>
                  <th className="px-3 py-2 font-medium">Jain Fairness</th>
                  <th className="px-3 py-2 font-medium">Makespan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {clusterResults.map((res) => (
                  <tr key={res.algorithm} className="hover:bg-subtle/60">
                    <td className="px-3 py-2.5 font-mono font-semibold text-ink">{res.algorithm}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-brand-text">
                      {formatHitRatio(res.metrics.allocationEfficiency, 1)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-ink-2">
                      {formatHitRatio(res.metrics.avgCpuUtilization, 0)} / {formatHitRatio(res.metrics.avgMemoryUtilization, 0)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-evict-text">{res.metrics.contentionTicks}</td>
                    <td className="px-3 py-2.5 font-mono text-ink">{res.metrics.avgWaitingTime.toFixed(2)} ticks</td>
                    <td className="px-3 py-2.5 font-mono text-ink">{res.metrics.jainsFairnessIndex.toFixed(3)}</td>
                    <td className="px-3 py-2.5 font-mono text-ink-2">{res.makespan}t</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ChartPanel
            title="Weighted Fair Cluster CPU & Memory Utilization Over Time"
            subtitle="Percentage of cluster cores and memory occupied at each discrete tick."
          >
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={clusterResults[clusterResults.length - 1].timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                  <XAxis dataKey="tick" tick={AXIS_TICK_STYLE} />
                  <YAxis domain={[0, 100]} unit="%" tick={AXIS_TICK_STYLE} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend />
                  <Area type="monotone" dataKey="cpuUtilizationPct" name="CPU %" stroke={CHART_SERIES_COLORS.brand} fill={CHART_SERIES_COLORS.brand} fillOpacity={0.18} />
                  <Area type="monotone" dataKey="memoryUtilizationPct" name="RAM %" stroke={CHART_SERIES_COLORS.terra} fill={CHART_SERIES_COLORS.terra} fillOpacity={0.14} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartPanel>
          <AssumptionBadge label="Cluster Model" text={clusterResults[0].simulationAssumption} />
        </div>
      )}

      {!loading &&
        ((tab === "cpu" && cpuResults.length === 0) ||
          (tab === "memory" && memResults.length === 0) ||
          (tab === "cluster" && clusterResults.length === 0)) && (
          <EmptyStateCard
            icon={HardDrive}
            title="Configure workload & click Run Strategy Comparison"
            description="Compare CPU scheduling, contiguous RAM allocation, or multi-resource cluster admission side by side."
          />
        )}
    </div>
  );
}
