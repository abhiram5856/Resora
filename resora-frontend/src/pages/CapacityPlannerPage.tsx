import { useState } from "react";
import { Download, Layers, Loader2, Play, SlidersHorizontal } from "lucide-react";
import { downloadCsv } from "../utils/csvExport";
import { ChartPanel, PageHeader, StatStrip } from "../components/ui/Primitives";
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
import { ApiError, runCapacityPlan, saveHistoryRun } from "../services/api";
import type {
  CapacityPlanResponse,
  CapacityScenarioId,
  LbAlgorithm,
} from "../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  formatHitRatio,
} from "../utils/cacheHelpers";
import { AssumptionBadge, VerdictStrip } from "../components/shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../components/shared/StatusStates";

const SCENARIOS: { id: CapacityScenarioId; label: string }[] = [
  { id: "normal_traffic", label: "Normal Traffic" },
  { id: "traffic_spike", label: "Traffic Spike (3.5x)" },
  { id: "gradual_growth", label: "Gradual Growth (2.5x)" },
  { id: "resource_shortage", label: "Resource Shortage" },
  { id: "high_memory_demand", label: "High Memory Demand" },
  { id: "uneven_distribution", label: "Uneven LB Distribution" },
  { id: "sudden_server_failure", label: "Sudden Server Failure" },
];

export function CapacityPlannerPage() {
  const [scenario, setScenario] = useState<CapacityScenarioId>("traffic_spike");
  const [workloadType, setWorkloadType] = useState<"zipfian" | "recency" | "uniform" | "sequential">("zipfian");
  const [baseRps, setBaseRps] = useState(240);
  const [serverCount, setServerCount] = useState(3);
  const [cpuPerServer, setCpuPerServer] = useState(4);
  const [ramGbPerServer, setRamGbPerServer] = useState(8);
  const [cachePolicy, setCachePolicy] = useState<"FIFO" | "LRU" | "LFU">("LRU");
  const [cacheSlots, setCacheSlots] = useState(80);
  const [lbAlgo, setLbAlgo] = useState<LbAlgorithm>("LEAST_CONNECTIONS");
  const [allocStrategy, setAllocStrategy] = useState<"FCFS" | "PRIORITY" | "WEIGHTED_FAIR">("WEIGHTED_FAIR");

  // Configurable cost & latency assumptions
  const [costCpu, setCostCpu] = useState(0.045);
  const [costRam, setCostRam] = useState(0.008);
  const [costCache, setCostCache] = useState(0.015);
  const [missLatMs, setMissLatMs] = useState(45);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<CapacityPlanResponse | null>(null);

  async function executePlan() {
    setLoading(true);
    setError(null);
    try {
      const res = await runCapacityPlan({
        scenario,
        workloadType,
        universeSize: 500,
        baseRps,
        serverCount,
        cpuCoresPerServer: cpuPerServer,
        memoryGbPerServer: ramGbPerServer,
        cachePolicy,
        cacheCapacitySlots: cacheSlots,
        lbAlgorithm: lbAlgo,
        allocationStrategy: allocStrategy,
        assumptions: {
          costPerCpuCoreHr: costCpu,
          costPerGbRamHr: costRam,
          costPerGbCacheHr: costCache,
          cacheHitLatencyMs: 1.5,
          originMissLatencyMs: missLatMs,
          cpuPerOriginReq: 0.025,
          ramMbPerConcurrentReq: 24,
          entrySizeBytes: 1024,
        },
      });
      setPlan(res);
      saveHistoryRun({
        module: "capacity",
        title: `Capacity Plan: ${res.scenario.label} (${res.primaryBottleneck})`,
        summary: {
          completionRate: res.baseline.summary.workloadCompletionRate,
          bottleneck: res.primaryBottleneck,
        },
        payload: { scenario },
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Capacity planning failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Capacity Planning & Optimization"
        description="Connects Java cache sweeps, load balancing distribution, and compute node resource ceilings across failure and traffic-spike scenarios."
      />

      <section className="space-y-4 rounded-md border border-line bg-surface p-4">
        <div className="flex flex-wrap gap-1.5">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setScenario(sc.id)}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                scenario === sc.id
                  ? "border-brand bg-brand-soft font-semibold text-brand-text"
                  : "border-line bg-subtle text-ink-2 hover:text-ink"
              }`}
            >
              {sc.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Workload Shape</span>
            <select
              value={workloadType}
              onChange={(e) => setWorkloadType(e.target.value as "zipfian" | "recency" | "uniform" | "sequential")}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs"
            >
              <option value="zipfian">Zipfian</option>
              <option value="recency">Recency</option>
              <option value="uniform">Uniform</option>
              <option value="sequential">Sequential</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Base RPS</span>
            <input
              type="number"
              min={1}
              value={baseRps}
              onChange={(e) => setBaseRps(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Backend Servers</span>
            <input
              type="number"
              min={1}
              value={serverCount}
              onChange={(e) => setServerCount(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Cores / Server</span>
            <input
              type="number"
              min={1}
              value={cpuPerServer}
              onChange={(e) => setCpuPerServer(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">RAM GB / Server</span>
            <input
              type="number"
              min={1}
              value={ramGbPerServer}
              onChange={(e) => setRamGbPerServer(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Cache Policy &amp; Slots</span>
            <div className="flex gap-1">
              <select
                value={cachePolicy}
                onChange={(e) => setCachePolicy(e.target.value as "FIFO" | "LRU" | "LFU")}
                className="w-1/2 rounded-lg border border-line bg-subtle px-1.5 py-1.5 text-xs"
              >
                <option value="LRU">LRU</option>
                <option value="LFU">LFU</option>
                <option value="FIFO">FIFO</option>
              </select>
              <input
                type="number"
                min={0}
                value={cacheSlots}
                onChange={(e) => setCacheSlots(Math.max(0, Number(e.target.value) || 0))}
                className="w-1/2 rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs tabular-nums"
              />
            </div>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">LB Strategy</span>
            <select
              value={lbAlgo}
              onChange={(e) => setLbAlgo(e.target.value as LbAlgorithm)}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs"
            >
              <option value="LEAST_CONNECTIONS">Least Connections</option>
              <option value="ROUND_ROBIN">Round Robin</option>
              <option value="WEIGHTED_ROUND_ROBIN">Weighted RR</option>
              <option value="IP_HASH">IP Hash</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Allocator</span>
            <select
              value={allocStrategy}
              onChange={(e) => setAllocStrategy(e.target.value as "FCFS" | "PRIORITY" | "WEIGHTED_FAIR")}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs"
            >
              <option value="WEIGHTED_FAIR">Weighted Fair</option>
              <option value="PRIORITY">Priority</option>
              <option value="FCFS">FCFS</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">$/vCPU-hr</span>
            <input
              type="number"
              step="0.005"
              value={costCpu}
              onChange={(e) => setCostCpu(Number(e.target.value) || 0.045)}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">$/GB-RAM-hr</span>
            <input
              type="number"
              step="0.002"
              value={costRam}
              onChange={(e) => setCostRam(Number(e.target.value) || 0.008)}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">$/GB-Cache-hr</span>
            <input
              type="number"
              step="0.005"
              value={costCache}
              onChange={(e) => setCostCache(Number(e.target.value) || 0.015)}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Origin Latency (ms)</span>
            <input
              type="number"
              value={missLatMs}
              onChange={(e) => setMissLatMs(Number(e.target.value) || 45)}
              className="w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-xs tabular-nums"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={() => void executePlan()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Evaluate Capacity Plan
          </button>
        </div>

        {error && <ErrorBanner message={error} />}
      </section>

      {loading && <LoadingPanel title="Running Java cache sweep & integrated capacity model..." />}

      {!loading && !plan && (
        <EmptyStateCard
          icon={Layers}
          title="Select a traffic/failure scenario and evaluate capacity"
          description="RESORA evaluates real cache hit-ratio curves alongside backend server CPU, RAM, and load-balancing behavior."
        />
      )}

      {!loading && plan && (
        <>
          <VerdictStrip
            tone={plan.baseline.summary.shortagePeriods > 0 ? "warn" : "success"}
            title={`Primary Bottleneck: ${plan.primaryBottleneck}`}
            detail={`Completion: ${formatHitRatio(plan.baseline.summary.workloadCompletionRate, 1)} · Measured Cache Hit: ${formatHitRatio(plan.cacheModel.measuredHitRatio, 1)} · Peak Node CPU ${plan.baseline.summary.peakNodeCpuPct}% · RAM ${plan.baseline.summary.peakNodeRamPct}%`}
            action={
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `resora-capacity-plan-${plan.scenario.id}.csv`,
                    [
                      "section",
                      "period_or_option",
                      "incoming_rps_or_completion",
                      "origin_rps_or_shortages",
                      "peak_cpu_pct",
                      "peak_ram_pct",
                      "latency_ms",
                      "est_hourly_cost_usd",
                    ],
                    [
                      ...plan.baseline.periods.map((p) => [
                        "timeline",
                        `period_${p.period}`,
                        p.incomingRps,
                        p.originMissRps,
                        p.peakNodeCpuPct,
                        p.peakNodeRamPct,
                        p.effectiveLatencyMs,
                        "",
                      ]),
                      ...plan.alternatives.map((a) => [
                        "alternative",
                        a.option,
                        `${(a.workloadCompletionRate * 100).toFixed(1)}%`,
                        a.shortagePeriods,
                        a.peakNodeCpuPct,
                        a.peakNodeRamPct,
                        a.avgEffectiveLatencyMs,
                        a.estimatedHourlyCostUsd.toFixed(4),
                      ]),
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

          <StatStrip
            items={[
              {
                label: "Workload Completion",
                value: formatHitRatio(plan.baseline.summary.workloadCompletionRate, 1),
                detail: `${plan.baseline.summary.shortagePeriods} shortage periods`,
                tone: plan.baseline.summary.shortagePeriods > 0 ? "warn" : "positive",
              },
              {
                label: "Measured Cache Hit",
                value: formatHitRatio(plan.cacheModel.measuredHitRatio, 1),
                detail: `${plan.cacheModel.policy} @ cap ${plan.cacheModel.capacitySlots}`,
                tone: "accent",
              },
              {
                label: "Peak Node CPU / RAM",
                value: `${plan.baseline.summary.peakNodeCpuPct}% / ${plan.baseline.summary.peakNodeRamPct}%`,
                detail: `Avg latency ${plan.baseline.summary.avgEffectiveLatencyMs} ms`,
              },
              {
                label: "Baseline Est. Hourly",
                value: `$${plan.baseline.summary.estimatedHourlyCostUsd.toFixed(4)}/hr`,
                detail: `Avg incoming ${plan.baseline.summary.avgIncomingRps} RPS`,
              },
            ]}
          />

          <section className="space-y-2 rounded-md border border-line border-l-4 border-l-brand bg-surface p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <SlidersHorizontal className="h-4 w-4 text-brand-text" />
              Capacity Recommendations
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-ink">
              {plan.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
            <AssumptionBadge label="Cost Model Disclaimer" text={plan.costDisclaimer} />
          </section>

          <ChartPanel
            title={`Scenario Timeline (${plan.scenario.label})`}
            subtitle="Node Peak CPU %, Peak RAM %, and Workload Completion % across demand intervals."
          >
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={plan.baseline.periods}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                  <XAxis dataKey="period" tick={AXIS_TICK_STYLE} />
                  <YAxis tick={AXIS_TICK_STYLE} unit="%" />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend />
                  <Line type="monotone" dataKey="peakNodeCpuPct" name="Peak CPU %" stroke={CHART_SERIES_COLORS.terra} strokeWidth={2} />
                  <Line type="monotone" dataKey="peakNodeRamPct" name="Peak RAM %" stroke={CHART_SERIES_COLORS.brand} strokeWidth={2} />
                  <Line type="monotone" dataKey="completionPct" name="Completion %" stroke={CHART_SERIES_COLORS.hit} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartPanel>

          <section className="rounded-md border border-line bg-surface">
            <div className="border-b border-line px-4 py-2.5">
              <h3 className="text-[13px] font-semibold text-ink">
                Cost vs Performance Trade-Off Alternatives (Analytical Estimates)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-subtle text-ink-3">
                  <tr>
                    <th className="px-3 py-2">Configuration Option</th>
                    <th className="px-3 py-2">Completion</th>
                    <th className="px-3 py-2">Shortage Periods</th>
                    <th className="px-3 py-2">Peak CPU</th>
                    <th className="px-3 py-2">Peak RAM</th>
                    <th className="px-3 py-2">Avg Latency</th>
                    <th className="px-3 py-2">Est. $/hr</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {plan.alternatives.map((alt) => (
                    <tr key={alt.option}>
                      <td className="px-3 py-2 font-semibold text-ink">{alt.option}</td>
                      <td className="px-3 py-2 text-hit-text font-semibold">
                        {formatHitRatio(alt.workloadCompletionRate, 1)}
                      </td>
                      <td className="px-3 py-2">{alt.shortagePeriods}</td>
                      <td className="px-3 py-2">{alt.peakNodeCpuPct}%</td>
                      <td className="px-3 py-2">{alt.peakNodeRamPct}%</td>
                      <td className="px-3 py-2">{alt.avgEffectiveLatencyMs} ms</td>
                      <td className="px-3 py-2 font-mono">${alt.estimatedHourlyCostUsd.toFixed(4)}</td>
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
