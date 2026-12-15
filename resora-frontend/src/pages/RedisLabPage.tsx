import { useCallback, useEffect, useState } from "react";
import {
  Database,
  FlaskConical,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  ApiError,
  compareRedisWithJava,
  configureRedisPolicy,
  deleteRedisKey,
  fetchRedisHealth,
  getRedisKey,
  runRedisExperiment,
  scanRedisKeys,
  setRedisKey,
} from "../services/api";
import type {
  RedisCompareJavaResponse,
  RedisEvictionPolicy,
  RedisHealthResponse,
} from "../types/resora";
import { formatHitRatio } from "../utils/cacheHelpers";
import { Button, PageHeader } from "../components/ui/Primitives";
import { AssumptionBadge, VerdictStrip } from "../components/shared/InsightComponents";
import { ErrorBanner } from "../components/shared/StatusStates";

const EVICTION_POLICIES: RedisEvictionPolicy[] = [
  "allkeys-lru",
  "allkeys-lfu",
  "volatile-lru",
  "volatile-lfu",
  "volatile-ttl",
  "allkeys-random",
  "noeviction",
];

const EXPERIMENTS: { id: string; label: string }[] = [
  { id: "cache_aside", label: "Cache-Aside Pattern" },
  { id: "ttl_expiration", label: "TTL Expiration" },
  { id: "cache_invalidation", label: "Cache Invalidation" },
  { id: "hot_key", label: "Hot-Key Behaviour" },
  { id: "cache_miss", label: "Cache Misses" },
  { id: "eviction", label: "Eviction Behaviour" },
  { id: "memory_constraints", label: "Memory Constraints" },
];

export function RedisLabPage() {
  const [health, setHealth] = useState<RedisHealthResponse | null>(null);
  const [keys, setKeys] = useState<{ key: string; ttlSeconds: number; type: string }[]>([]);
  const [scanPattern, setScanPattern] = useState("*");

  const [keyInput, setKeyInput] = useState("resora:demo:sku1");
  const [valueInput, setValueInput] = useState('{"name":"Echo Dot","price":49}');
  const [ttlInput, setTtlInput] = useState("60");
  const [opOutput, setOpOutput] = useState<string | null>(null);

  const [policy, setPolicy] = useState<RedisEvictionPolicy>("allkeys-lru");
  const [expOutput, setExpOutput] = useState<{
    experiment: string;
    steps: string[];
    metrics: Record<string, unknown>;
  } | null>(null);

  const [cmpRequests, setCmpRequests] = useState("A, B, A, C, A, D, E, A, B, A");
  const [cmpJavaAlgo, setCmpJavaAlgo] = useState<"FIFO" | "LRU" | "LFU">("LRU");
  const [cmpJavaCap, setCmpJavaCap] = useState(3);
  const [cmpResult, setCmpResult] = useState<RedisCompareJavaResponse | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshHealth = useCallback(async () => {
    setError(null);
    try {
      const h = await fetchRedisHealth();
      setHealth(h);
      if (h.connected) {
        const scanned = await scanRedisKeys(scanPattern, 100);
        setKeys(scanned.keys);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to inspect Redis.");
    }
  }, [scanPattern]);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  async function handleSet() {
    setError(null);
    try {
      const ttl = Number.parseInt(ttlInput, 10);
      const res = await setRedisKey({
        key: keyInput,
        value: valueInput,
        ttlSeconds: Number.isFinite(ttl) && ttl > 0 ? ttl : undefined,
      });
      setOpOutput(`SET ${res.key} OK (${res.rttMs} ms)`);
      await refreshHealth();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "SET failed.");
    }
  }

  async function handleGet() {
    setError(null);
    try {
      const res = await getRedisKey(keyInput);
      setOpOutput(
        res.found
          ? `GET ${res.key} -> '${res.value}' (TTL=${res.ttlSeconds}s, ${res.rttMs} ms)`
          : `GET ${res.key} -> nil (MISS, ${res.rttMs} ms)`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "GET failed.");
    }
  }

  async function handleDelete(targetKey = keyInput) {
    setError(null);
    try {
      const res = await deleteRedisKey(targetKey);
      setOpOutput(`DEL ${targetKey} -> deleted ${res.deletedCount} key(s)`);
      await refreshHealth();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "DEL failed.");
    }
  }

  async function handleRunExperiment(expId: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await runRedisExperiment({ experiment: expId, policy, ttlSeconds: 2 });
      setExpOutput(res);
      await refreshHealth();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Experiment failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCompareJava() {
    setLoading(true);
    setError(null);
    try {
      const reqs = cmpRequests
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await compareRedisWithJava({
        requests: reqs,
        javaAlgorithm: cmpJavaAlgo,
        javaCapacity: cmpJavaCap,
        redisPolicy: policy,
      });
      setCmpResult(res);
      await refreshHealth();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Comparison failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Redis Integration Lab"
        description="Inspect a live local Redis instance via Docker Compose, inspect memory and eviction policy behavior, execute guided experiments, and contrast against Java exact caches."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void refreshHealth()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Status
          </Button>
        }
      />

      <VerdictStrip
        tone={health?.connected ? "success" : "warn"}
        title={
          health?.connected
            ? `Connected to Redis ${health.redisVersion} (${health.pingRttMs} ms PING RTT)`
            : `Redis Disconnected (${health?.redisUrl ?? "redis://127.0.0.1:6379/0"})`
        }
        detail={
          health?.connected && health.memory
            ? `Used ${health.memory.usedMemoryHuman} · Policy: ${health.memory.maxmemoryPolicy} · Hits/Misses: ${health.stats?.keyspaceHits}/${health.stats?.keyspaceMisses} · Evicted: ${health.stats?.evictedKeys}`
            : health?.setupHint || "Start Redis with 'docker compose up -d redis' to run live experiments."
        }
      />

      {error && <ErrorBanner message={error} />}

      {/* Interactive Redis Console + Key Inspector */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-md border border-line bg-surface p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <KeyRound className="h-4 w-4 text-brand-text" />
            Live Command Console (GET / SET / DEL / TTL)
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Key"
              className="rounded-lg border border-line bg-subtle px-3 py-1.5 font-mono text-xs text-ink sm:col-span-2"
            />
            <input
              value={ttlInput}
              onChange={(e) => setTtlInput(e.target.value)}
              placeholder="TTL (sec, optional)"
              className="rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs text-ink tabular-nums"
            />
          </div>
          <input
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
            placeholder="Value"
            className="w-full rounded-lg border border-line bg-subtle px-3 py-1.5 font-mono text-xs text-ink"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSet()}
              className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
            >
              SET (with TTL)
            </button>
            <button
              type="button"
              onClick={() => void handleGet()}
              className="cursor-pointer rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink"
            >
              GET
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="cursor-pointer rounded-lg border border-miss-line bg-miss-soft px-3 py-1.5 text-xs font-semibold text-miss-text"
            >
              DEL
            </button>
          </div>

          {opOutput && (
            <div className="rounded-lg border border-line bg-subtle p-2.5 font-mono text-xs text-ink">
              {opOutput}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
            <span className="text-xs font-medium text-ink-2">Lab Eviction Policy:</span>
            <select
              value={policy}
              onChange={(e) => {
                const next = e.target.value as RedisEvictionPolicy;
                setPolicy(next);
                void configureRedisPolicy({ policy: next }).catch(() => {});
              }}
              className="rounded-lg border border-line bg-subtle px-2.5 py-1 text-xs text-ink"
            >
              {EVICTION_POLICIES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </section>

        <section className="space-y-3 rounded-md border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Database className="h-4 w-4 text-brand-text" />
              Bounded Key Inspector (SCAN cap=100)
            </div>
            <input
              value={scanPattern}
              onChange={(e) => setScanPattern(e.target.value)}
              className="w-32 rounded border border-line bg-subtle px-2 py-1 font-mono text-xs"
              placeholder="Pattern *"
            />
          </div>

          <div className="max-h-52 overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-subtle text-ink-3">
                <tr>
                  <th className="px-3 py-1.5">Key</th>
                  <th className="px-3 py-1.5">Type</th>
                  <th className="px-3 py-1.5">TTL (s)</th>
                  <th className="px-3 py-1.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {keys.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-ink-3">
                      {health?.connected ? "No keys matching pattern." : "Connect Redis to inspect keys."}
                    </td>
                  </tr>
                ) : (
                  keys.map((k) => (
                    <tr key={k.key}>
                      <td className="px-3 py-1.5 font-mono text-ink">{k.key}</td>
                      <td className="px-3 py-1.5 text-ink-2">{k.type}</td>
                      <td className="px-3 py-1.5 tabular-nums text-ink-2">
                        {k.ttlSeconds === -1 ? "persistent" : `${k.ttlSeconds}s`}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDelete(k.key)}
                          className="cursor-pointer text-ink-3 hover:text-miss"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 7 Guided Redis Experiments */}
      <section className="space-y-4 rounded-md border border-line bg-surface p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <FlaskConical className="h-4 w-4 text-brand-text" />
          Controlled Redis Experiments
        </div>
        <div className="flex flex-wrap gap-2">
          {EXPERIMENTS.map((ex) => (
            <button
              key={ex.id}
              type="button"
              disabled={loading}
              onClick={() => void handleRunExperiment(ex.id)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink hover:border-brand disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3 text-brand-text" />}
              {ex.label}
            </button>
          ))}
        </div>

        {expOutput && (
          <div className="space-y-2 rounded-lg border border-brand-line bg-brand-soft/40 p-4 text-xs">
            <p className="font-semibold text-ink">Experiment Output: {expOutput.experiment}</p>
            <ul className="list-disc space-y-1 pl-5 text-ink-2">
              {expOutput.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
            <pre className="overflow-x-auto rounded bg-card p-2 font-mono text-[11px] text-ink-2">
              {JSON.stringify(expOutput.metrics, null, 2)}
            </pre>
          </div>
        )}
      </section>

      {/* Redis vs Custom Java Engine */}
      <section className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold text-ink">
          Compare Live Redis vs Custom Java Cache Engine
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            value={cmpRequests}
            onChange={(e) => setCmpRequests(e.target.value)}
            className="rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-ink sm:col-span-2"
          />
          <select
            value={cmpJavaAlgo}
            onChange={(e) => setCmpJavaAlgo(e.target.value as "FIFO" | "LRU" | "LFU")}
            className="rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink"
          >
            <option value="LRU">Java LRU (exact)</option>
            <option value="LFU">Java LFU (exact)</option>
            <option value="FIFO">Java FIFO (exact)</option>
          </select>
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              value={cmpJavaCap}
              onChange={(e) => setCmpJavaCap(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 rounded-lg border border-line bg-subtle px-2 py-2 text-xs text-ink"
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleCompareJava()}
              className="flex-1 cursor-pointer rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Compare
            </button>
          </div>
        </div>

        {cmpResult && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-line bg-subtle p-3.5 text-xs">
              <p className="font-bold text-ink">
                Java Engine ({cmpResult.javaEngine.algorithm}, exact cap={cmpResult.javaEngine.capacitySlots})
              </p>
              <p className="mt-1 text-ink-2 tabular-nums">
                Hit ratio: <strong>{formatHitRatio(cmpResult.javaEngine.hitRatio)}</strong> ({cmpResult.javaEngine.hits}H / {cmpResult.javaEngine.misses}M) · Evictions:{" "}
                {cmpResult.javaEngine.evictions} · {cmpResult.javaEngine.avgLatencyNs.toFixed(1)} ns/op
              </p>
            </div>
            <div className="rounded-lg border border-line bg-subtle p-3.5 text-xs">
              <p className="font-bold text-ink">
                Redis Server ({cmpResult.redisLab.policy}, byte budget ~{Math.round(cmpResult.redisLab.byteBudgetBytes / 1024)} KB)
              </p>
              <p className="mt-1 text-ink-2 tabular-nums">
                Hit ratio: <strong>{formatHitRatio(cmpResult.redisLab.hitRatio)}</strong> ({cmpResult.redisLab.hits}H / {cmpResult.redisLab.misses}M) · Evictions:{" "}
                {cmpResult.redisLab.evictions} · {cmpResult.redisLab.avgLatencyMs.toFixed(3)} ms/op RTT
              </p>
            </div>
          </div>
        )}

        <AssumptionBadge
          label="Important Architectural Distinction"
          text={(health?.approximationNotes ?? [
            "Redis uses approximated sampling-based LRU/LFU (maxmemory-samples) rather than exact linked-list eviction.",
          ]).join(" ")}
        />
      </section>
    </div>
  );
}
