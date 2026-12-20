import type {
  ApiErrorBody,
  ApiValidationDetail,
  BenchmarkRequest,
  BenchmarkSuitesResponse,
  CapacityPlanResponse,
  CapacityScenarioId,
  ClusterAllocResult,
  ClusterWorkloadInput,
  CompareRequest,
  CompareResponse,
  CpuAlgorithm,
  CpuProcessInput,
  CpuScheduleResult,
  DistributedSimResponse,
  EdgeFailureEventInput,
  EdgeNodeInput,
  ExperimentRunSummary,
  HealthResponse,
  LbAlgorithm,
  LbFailureEventInput,
  LbServerInput,
  LbSimResult,
  LiveBenchmarkResponse,
  MemoryAllocResult,
  MemoryBlockInput,
  OptimizeCapacityRequest,
  OptimizeCapacityResponse,
  RedisCompareJavaResponse,
  RedisEvictionPolicy,
  RedisHealthResponse,
  SavedBenchmarkResponse,
  SimulateRequest,
  SimulateResponse,
  SimulateWorkloadRequest,
  SimulateWorkloadResponse,
  TraceAnalyzeResponse,
  WorkloadRequest,
  WorkloadResponse,
} from "../types/resora";

const rawBase = (import.meta.env.VITE_API_BASE as string | undefined) ?? "";
export const API_BASE = rawBase.trim().replace(/\/+$/, "");

const WORKSPACE_STORAGE_KEY = "resora-workspace-id";

export function getWorkspaceId(): string {
  try {
    const existing = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{1,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().replace(/-/g, "")
        : `ws_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, generated);
    return generated;
  } catch {
    return "default";
  }
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;
  details?: ApiValidationDetail[];

  constructor(
    message: string,
    status: number,
    options?: { isNetworkError?: boolean; details?: ApiValidationDetail[] }
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.isNetworkError = options?.isNetworkError ?? false;
    this.details = options?.details;
  }
}

function buildUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  allowNonOkJson?: boolean
): Promise<T> {
  const url = buildUrl(path);
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Resora-Workspace": getWorkspaceId(),
        ...init?.headers,
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    const targetHint = API_BASE || "Vite proxy (/api -> http://127.0.0.1:8000)";
    throw new ApiError(
      `Unable to reach RESORA backend at ${targetHint}. Ensure FastAPI is running.`,
      0,
      { isNetworkError: true }
    );
  }

  let parsed: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ApiError(
        `Unexpected non-JSON response from backend (HTTP ${response.status}).`,
        response.status
      );
    }
  }

  if (allowNonOkJson && parsed && typeof parsed === "object") {
    return parsed as T;
  }

  if (!response.ok) {
    const errBody = parsed as Partial<ApiErrorBody> | null;
    const message =
      errBody && typeof errBody.error === "string" && errBody.error.trim()
        ? errBody.error
        : `Request failed with HTTP ${response.status}`;
    throw new ApiError(message, response.status, {
      details: Array.isArray(errBody?.details) ? errBody.details : undefined,
    });
  }

  return parsed as T;
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/health", { method: "GET", signal }, true);
}

export function runSimulate(
  payload: SimulateRequest,
  signal?: AbortSignal
): Promise<SimulateResponse> {
  return requestJson<SimulateResponse>("/api/cache/simulate", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function runCompare(
  payload: CompareRequest,
  signal?: AbortSignal
): Promise<CompareResponse> {
  return requestJson<CompareResponse>("/api/cache/compare", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function generateWorkload(
  payload: WorkloadRequest,
  signal?: AbortSignal
): Promise<WorkloadResponse> {
  return requestJson<WorkloadResponse>("/api/cache/workload", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function simulateWorkload(
  payload: SimulateWorkloadRequest,
  signal?: AbortSignal
): Promise<SimulateWorkloadResponse> {
  return requestJson<SimulateWorkloadResponse>("/api/cache/simulate-workload", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function optimizeCapacity(
  payload: OptimizeCapacityRequest,
  signal?: AbortSignal
): Promise<OptimizeCapacityResponse> {
  return requestJson<OptimizeCapacityResponse>("/api/cache/optimize-capacity", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function runLiveBenchmark(
  payload: BenchmarkRequest,
  signal?: AbortSignal
): Promise<LiveBenchmarkResponse> {
  return requestJson<LiveBenchmarkResponse>("/api/cache/benchmark", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function fetchBenchmarkSuites(
  signal?: AbortSignal
): Promise<BenchmarkSuitesResponse> {
  return requestJson<BenchmarkSuitesResponse>("/api/cache/benchmarks/suites", {
    method: "GET",
    signal,
  });
}

export function fetchSavedBenchmark(
  suite: string,
  signal?: AbortSignal
): Promise<SavedBenchmarkResponse> {
  const qs = new URLSearchParams({ suite });
  return requestJson<SavedBenchmarkResponse>(`/api/cache/benchmarks/saved?${qs.toString()}`, {
    method: "GET",
    signal,
  });
}

export function fetchHistory(
  module?: string,
  signal?: AbortSignal
): Promise<{ ok: true; runs: ExperimentRunSummary[] }> {
  const qs = module ? `?${new URLSearchParams({ module }).toString()}` : "";
  return requestJson<{ ok: true; runs: ExperimentRunSummary[] }>(`/api/history${qs}`, {
    method: "GET",
    signal,
  });
}

export function saveHistoryRun(payload: {
  module: string;
  title: string;
  summary: Record<string, unknown>;
  payload: Record<string, unknown>;
}): Promise<{ ok: true; run: ExperimentRunSummary }> {
  return requestJson<{ ok: true; run: ExperimentRunSummary }>("/api/history", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteHistoryRun(id: number): Promise<{ ok: true; deletedId: number }> {
  return requestJson<{ ok: true; deletedId: number }>(`/api/history/${id}`, {
    method: "DELETE",
  });
}

export function clearHistoryRuns(): Promise<{ ok: true; deletedCount: number }> {
  return requestJson<{ ok: true; deletedCount: number }>("/api/history", {
    method: "DELETE",
  });
}

export function historyCsvDownloadUrl(): string {
  const qs = new URLSearchParams({ workspace: getWorkspaceId() }).toString();
  return buildUrl(`/api/history/export.csv?${qs}`);
}

export function fetchSampleTrace(
  kind: "zipf_burst" | "sequential_scan" | "malformed_demo"
): Promise<{ ok: true; filename: string; csvText: string }> {
  return requestJson<{ ok: true; filename: string; csvText: string }>(
    `/api/traces/samples?kind=${kind}`
  );
}

export function analyzeTraceCsvText(payload: {
  csvText: string;
  allowInvalidRows?: boolean;
  traceName?: string;
}): Promise<TraceAnalyzeResponse> {
  return requestJson<TraceAnalyzeResponse>("/api/traces/analyze-csv", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function analyzeTraceCsvFile(
  file: File,
  allowInvalidRows = false
): Promise<TraceAnalyzeResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("allow_invalid_rows", String(allowInvalidRows));
  const url = buildUrl("/api/traces/analyze-file");
  const resp = await fetch(url, { method: "POST", body: form });
  const body = await resp.json();
  if (!resp.ok) {
    throw new ApiError(body?.error || `HTTP ${resp.status}`, resp.status);
  }
  return body as TraceAnalyzeResponse;
}

// -------- Module A: Resource Allocator --------
export function compareCpuScheduling(payload: {
  cpuCores: number;
  algorithms: CpuAlgorithm[];
  quantum: number;
  agingInterval: number;
  processes: CpuProcessInput[];
}): Promise<{ ok: true; mode: "cpu"; results: CpuScheduleResult[] }> {
  return requestJson("/api/allocator/cpu/compare", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function compareMemoryAllocation(payload: {
  totalMemoryMb: number;
  requests: MemoryBlockInput[];
}): Promise<{ ok: true; mode: "memory"; results: MemoryAllocResult[] }> {
  return requestJson("/api/allocator/memory/compare", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function compareClusterAllocation(payload: {
  cpuCapacity: number;
  memoryCapacityMb: number;
  workloads: ClusterWorkloadInput[];
}): Promise<{ ok: true; mode: "cluster"; results: ClusterAllocResult[] }> {
  return requestJson("/api/allocator/cluster/compare", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// -------- Module D: Load Balancing Lab --------
export function simulateLoadBalancer(payload: {
  algorithm: LbAlgorithm;
  servers: LbServerInput[];
  numRequests: number;
  rpsPerTick: number;
  baseDurationTicks: number;
  durationJitter: number;
  clientPoolSize: number;
  seed: number;
  failureEvents: LbFailureEventInput[];
}): Promise<{ ok: true } & LbSimResult> {
  return requestJson("/api/lb/simulate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function compareLoadBalancers(payload: {
  algorithmA: LbAlgorithm;
  algorithmB: LbAlgorithm;
  servers: LbServerInput[];
  numRequests: number;
  rpsPerTick: number;
  baseDurationTicks: number;
  durationJitter: number;
  clientPoolSize: number;
  seed: number;
  failureEvents: LbFailureEventInput[];
}): Promise<{ ok: true; verdict: string; results: LbSimResult[] }> {
  return requestJson("/api/lb/compare", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// -------- Module F: Redis Lab --------
export function fetchRedisHealth(): Promise<RedisHealthResponse> {
  return requestJson<RedisHealthResponse>("/api/redis/health");
}

export function scanRedisKeys(
  pattern = "*",
  limit = 100
): Promise<{
  ok: true;
  truncated: boolean;
  keys: { key: string; ttlSeconds: number; type: string }[];
}> {
  const qs = new URLSearchParams({ pattern, limit: String(limit) });
  return requestJson(`/api/redis/keys?${qs.toString()}`);
}

export function getRedisKey(key: string): Promise<{
  ok: true;
  key: string;
  found: boolean;
  value: string | null;
  ttlSeconds: number;
  rttMs: number;
}> {
  return requestJson(`/api/redis/key?${new URLSearchParams({ key }).toString()}`);
}

export function setRedisKey(payload: {
  key: string;
  value: string;
  ttlSeconds?: number;
}): Promise<{ ok: true; key: string; rttMs: number }> {
  return requestJson("/api/redis/key", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteRedisKey(key: string): Promise<{ ok: true; deletedCount: number }> {
  return requestJson(`/api/redis/key?${new URLSearchParams({ key }).toString()}`, {
    method: "DELETE",
  });
}

export function configureRedisPolicy(payload: {
  maxmemoryMb?: number;
  policy?: RedisEvictionPolicy;
}): Promise<{ ok: true; updatedConfig: Record<string, string> }> {
  return requestJson("/api/redis/config", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function runRedisExperiment(payload: {
  experiment: string;
  policy?: RedisEvictionPolicy;
  ttlSeconds?: number;
}): Promise<{ ok: true; experiment: string; steps: string[]; metrics: Record<string, unknown> }> {
  return requestJson("/api/redis/experiment", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function compareRedisWithJava(payload: {
  requests: string[];
  javaAlgorithm: "FIFO" | "LRU" | "LFU";
  javaCapacity: number;
  redisPolicy: RedisEvictionPolicy;
}): Promise<RedisCompareJavaResponse> {
  return requestJson<RedisCompareJavaResponse>("/api/redis/compare-java", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// -------- Module E: Capacity Planner --------
export function runCapacityPlan(payload: {
  scenario: CapacityScenarioId;
  workloadType: "zipfian" | "recency" | "uniform" | "sequential";
  universeSize: number;
  baseRps: number;
  serverCount: number;
  cpuCoresPerServer: number;
  memoryGbPerServer: number;
  cachePolicy: "FIFO" | "LRU" | "LFU";
  cacheCapacitySlots: number;
  lbAlgorithm: LbAlgorithm;
  allocationStrategy: "FCFS" | "PRIORITY" | "WEIGHTED_FAIR";
  assumptions: {
    costPerCpuCoreHr: number;
    costPerGbRamHr: number;
    costPerGbCacheHr: number;
    cacheHitLatencyMs: number;
    originMissLatencyMs: number;
    cpuPerOriginReq: number;
    ramMbPerConcurrentReq: number;
    entrySizeBytes: number;
  };
}): Promise<CapacityPlanResponse> {
  return requestJson<CapacityPlanResponse>("/api/capacity/plan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// -------- Distributed Systems Lab --------
export function simulateDistributed(payload: {
  edges: EdgeNodeInput[];
  originRttMs: number;
  ttlTicks: number;
  replicationMode: "none" | "invalidate_on_write" | "async_replicate";
  replicationLagTicks: number;
  numRequests: number;
  writeRatio: number;
  keyUniverse: number;
  seed: number;
  failureEvents: EdgeFailureEventInput[];
}): Promise<DistributedSimResponse> {
  return requestJson<DistributedSimResponse>("/api/distributed/simulate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
