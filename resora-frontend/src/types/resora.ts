export type NavSectionId =
  | "overview"
  | "allocator"
  | "cache"
  | "trace"
  | "load-balancer"
  | "distributed"
  | "benchmarks"
  | "capacity"
  | "redis";

export type CacheSubTab =
  | "simulator"
  | "compare"
  | "optimizer"
  | "workloads";

export type PolicyName = "FIFO" | "LRU" | "LFU" | "MRU" | "RANDOM" | "TTL";
export type ImplementationMode = "optimized" | "reference";
export type WorkloadType = "uniform" | "zipfian" | "recency" | "sequential";
export type LiveDataset = "SMALL" | "MEDIUM";
export type OptimizeObjective =
  | "balanced_knee"
  | "target_hit_ratio"
  | "memory_budget"
  | "max_hit_ratio";

export interface CacheOperationItem {
  op: "ACCESS" | "GET" | "PUT" | "DELETE";
  key: string;
  value?: number;
}

export interface HealthResponse {
  ok: boolean;
  platform: string;
  jarPresent: boolean;
  javaFound: boolean;
  javaVersion: number | null;
  javaOk: boolean;
  sqliteOk: boolean;
  modules: Record<string, string>;
}

export interface ApiValidationDetail {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  ok: false;
  error: string;
  details?: ApiValidationDetail[];
}

export interface CacheStats {
  totalRequests: number;
  hits: number;
  misses: number;
  evictions: number;
  expirations: number;
  deletes: number;
  hitRatio: number;
  missRatio: number;
}

export interface MemoryEstimate {
  estimatedBytes: number;
  capacitySlots: number;
  activeEntries: number;
  entryPayloadBytes: number;
  structuralOverheadPerSlotBytes: number;
  fixedStructureBytes: number;
  assumptions: string;
}

export interface StepRecord {
  step: number;
  operation: string;
  key: string;
  hit: boolean;
  evictedKey: string | null;
  expiredKey: string | null;
  state: string[];
}

export interface SimulateRequest {
  algorithm: PolicyName;
  capacity: number;
  requests?: string[];
  operations?: CacheOperationItem[];
  implementation?: ImplementationMode;
  includeSteps?: boolean;
  ttlTicks?: number;
  seed?: number;
  entrySizeBytes?: number;
}

export interface SimulationPolicyResult {
  algorithm: PolicyName;
  implementation: ImplementationMode;
  capacity: number;
  stats: CacheStats;
  executionTimeNs: number;
  avgLatencyNs: number;
  throughputOpsPerSec: number;
  memoryEstimate: MemoryEstimate;
  timingNote: string;
  steps: StepRecord[];
}

export interface SimulateResponse extends SimulationPolicyResult {
  ok: true;
}

export interface CompareRequest {
  capacity: number;
  requests?: string[];
  operations?: CacheOperationItem[];
  algorithms?: PolicyName[];
  implementation?: ImplementationMode;
  includeSteps?: boolean;
  ttlTicks?: number;
  seed?: number;
  entrySizeBytes?: number;
}

export interface CompareResponse {
  ok: true;
  capacity: number;
  implementation: ImplementationMode;
  totalRequests: number;
  results: SimulationPolicyResult[];
}

export interface WorkloadRequest {
  type: WorkloadType;
  numRequests: number;
  universeSize: number;
  seed?: number;
  skew?: number;
  repeatProbability?: number;
  window?: number;
}

export interface WorkloadResponse {
  ok: true;
  description: string;
  requests: string[];
}

export interface SimulateWorkloadRequest extends WorkloadRequest {
  capacity: number;
  algorithms?: PolicyName[];
  implementation?: ImplementationMode;
  ttlTicks?: number;
  entrySizeBytes?: number;
}

export interface SimulateWorkloadResponse {
  ok: true;
  workloadDescription: string;
  numRequests: number;
  capacity: number;
  implementation: ImplementationMode;
  results: SimulationPolicyResult[];
}

export interface OptimizeCapacityRequest {
  requests?: string[];
  workload?: WorkloadRequest;
  capacities: number[];
  algorithms: PolicyName[];
  implementation?: ImplementationMode;
  entrySizeBytes?: number;
  objective?: OptimizeObjective;
  targetHitRatio?: number;
  maxMemoryBytes?: number;
  ttlTicks?: number;
  seed?: number;
}

export interface CapacityPoint {
  algorithm: PolicyName;
  capacity: number;
  hitRatio: number;
  missRatio: number;
  hits: number;
  misses: number;
  evictions: number;
  expirations: number;
  marginalHitGainPerSlot: number;
  estimatedMemoryBytes: number;
  avgLatencyNs: number;
  throughputOpsPerSec: number;
}

export interface DiminishingSummary {
  algorithm: PolicyName;
  kneeCapacity: number;
  kneeHitRatio: number;
  peakHitRatio: number;
  peakCapacity: number;
}

export interface CapacityRecommendation {
  algorithm: PolicyName;
  capacity: number;
  hitRatio: number;
  estimatedMemoryBytes: number;
  objective: OptimizeObjective;
  metObjective: boolean;
  reason: string;
  tradeOffs: string;
  memoryAssumptions: string;
}

export interface OptimizeCapacityResponse {
  ok: true;
  totalRequests: number;
  implementation: ImplementationMode;
  capacities: number[];
  workloadDescription?: string;
  points: CapacityPoint[];
  diminishingSummary: DiminishingSummary[];
  recommendation: CapacityRecommendation;
}

export interface BenchmarkRequest {
  datasets?: LiveDataset[];
  workloads?: WorkloadType[];
  capacity?: number;
  universeSize?: number;
  seed?: number;
  warmupRuns?: number;
  measuredRuns?: number;
  memoryRuns?: number;
}

export interface BenchmarkRow {
  dataset: string;
  workload: string;
  requests: number;
  capacity: number;
  policy: PolicyName;
  implementation: ImplementationMode;
  warmupRuns: number;
  measuredRuns: number;
  medianNs: number;
  meanNs: number;
  minNs: number;
  maxNs: number;
  stdDevNs: number;
  cvPercent: number;
  avgLatencyNs: number;
  throughputOpsPerSec: number;
  retainedHeapBytes: number;
  allocatedBytesPerRun: number;
  hits: number;
  misses: number;
  evictions: number;
  hitRatio: number;
}

export interface BenchmarkSuitesResponse {
  ok: true;
  suites: string[];
}

export interface BenchmarkEnvironment {
  javaVersion?: string;
  jvm?: string;
  os?: string;
  cpuCores?: string;
  maxHeapMB?: string;
  gc?: string;
  generatedAt?: string;
}

export interface BenchmarkSuiteConfig {
  warmupRuns?: number;
  measuredRuns?: number;
  memoryRuns?: number;
  capacity?: number;
  universeSize?: number;
}

export interface SavedBenchmarkResponse {
  ok: true;
  suite: string;
  tool?: string;
  environment?: BenchmarkEnvironment;
  config?: BenchmarkSuiteConfig;
  results: BenchmarkRow[];
}

export interface LiveBenchmarkResponse {
  ok: true;
  results: BenchmarkRow[];
}

export interface ExperimentRunSummary {
  id: number;
  module: string;
  title: string;
  summary: Record<string, unknown>;
  createdAt: string;
}

export interface TraceRowDiagnostic {
  lineNumber: number;
  rawRow: string;
  category: string;
  reason: string;
}

export interface TraceValidationReport {
  valid: boolean;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  truncatedErrors: number;
  detectedColumns: string[];
  errors: TraceRowDiagnostic[];
}

export interface TraceAnalysis {
  summary: {
    totalRequests: number;
    uniqueKeys: number;
    repeatAccessRatio: number;
    top10PercentKeyShare: number;
    temporalLocalityWindow10: number;
    totalPayloadBytes: number | null;
    avgPayloadBytes: number | null;
    distinctClients: number;
    operationCounts: Record<string, number>;
  };
  topKeys: { key: string; count: number; sharePercent: number }[];
  popularityDistribution: { rank: number; key: string; count: number }[];
  workingSetCurve: { requestsProcessed: number; uniqueWorkingSet: number }[];
  activityTimeline: { bucket: string; requests: number; uniqueKeys: number }[];
  reuseDistance: {
    warmAccesses: number;
    coldMisses: number;
    medianReuseDistance: number | null;
    p90ReuseDistance: number | null;
    histogram: { bucket: string; count: number }[];
    lruEffectivenessCurve: {
      capacity: number;
      estimatedHitRatio: number;
      estimatedHits: number;
    }[];
    effectivenessAssumption: string;
  };
  classification: {
    label: string;
    rationale: string;
    recommendedCachePolicy: string;
  };
  metricDefinitions: Record<string, string>;
  replay: {
    keys: string[];
    truncated: boolean;
    clientIds: string[];
  };
}

export interface TraceAnalyzeResponse {
  ok: true;
  traceName: string;
  status: "analyzed" | "analyzed_with_warnings" | "validation_failed" | "rejected_no_valid_rows";
  validation: TraceValidationReport;
  analysis: TraceAnalysis | null;
}

// -------- Module A: Resource Allocation Engine --------
export type CpuAlgorithm = "FCFS" | "SJF" | "PRIORITY" | "ROUND_ROBIN";
export type MemoryAlgorithm = "FIRST_FIT" | "BEST_FIT";
export type ClusterAlgorithm = "FCFS" | "PRIORITY" | "WEIGHTED_FAIR";

export interface DecisionLogItem {
  tick: number;
  action: string;
  targetId: string;
  reason: string;
}

export interface CpuProcessInput {
  id: string;
  arrivalTime: number;
  burstTime: number;
  priority: number;
}

export interface CpuScheduleResult {
  mode: "cpu";
  algorithm: CpuAlgorithm;
  makespan: number;
  metrics: {
    cpuUtilization: number;
    avgWaitingTime: number;
    avgTurnaroundTime: number;
    avgResponseTime: number;
    throughput: number;
    contextSwitches: number;
    completionRate: number;
    jainsFairnessIndex: number;
  };
  starvationWarnings: string[];
  processes: {
    id: string;
    arrivalTime: number;
    burstTime: number;
    priority: number;
    startTime: number;
    finishTime: number;
    waitingTime: number;
    turnaroundTime: number;
    responseTime: number;
  }[];
  gantt: { coreId: number; processId: string; startTick: number; endTick: number }[];
  timeline: { tick: number; activeCores: number; waitingCount: number; cpuUtilizationPct: number }[];
  decisionLog: DecisionLogItem[];
  simulationAssumption: string;
}

export interface MemoryBlockInput {
  id: string;
  sizeMb: number;
  arrivalTick: number;
  durationTicks: number;
}

export interface MemoryAllocResult {
  mode: "memory";
  algorithm: MemoryAlgorithm;
  totalMemoryMb: number;
  metrics: {
    avgMemoryUtilization: number;
    peakMemoryUtilization: number;
    avgExternalFragmentation: number;
    allocationSuccessRate: number;
    allocatedCount: number;
    rejectedCount: number;
  };
  rejectedRequests: { id: string; tick: number; sizeMb: number; cause: string; reason: string }[];
  snapshots: {
    tick: number;
    segments: { startMb: number; sizeMb: number; status: "allocated" | "free"; id: string }[];
  }[];
  timeline: {
    tick: number;
    allocatedMb: number;
    freeMb: number;
    utilizationPct: number;
    externalFragmentationPct: number;
    freeHoleCount: number;
  }[];
  decisionLog: DecisionLogItem[];
  simulationAssumption: string;
}

export interface ClusterWorkloadInput {
  id: string;
  cpuDemand: number;
  memoryDemand: number;
  priority: number;
  weight: number;
  arrivalTick: number;
  durationTicks: number;
}

export interface ClusterAllocResult {
  mode: "cluster";
  algorithm: ClusterAlgorithm;
  makespan: number;
  metrics: {
    avgCpuUtilization: number;
    avgMemoryUtilization: number;
    allocationEfficiency: number;
    avgWaitingTime: number;
    avgTurnaroundTime: number;
    throughput: number;
    completionRate: number;
    contentionTicks: number;
    underutilizedTicks: number;
    overutilizedTicks: number;
    jainsFairnessIndex: number;
  };
  unschedulable: { id: string; reason: string }[];
  starvationWarnings: string[];
  timeline: {
    tick: number;
    cpuUsed: number;
    memoryUsedMb: number;
    cpuUtilizationPct: number;
    memoryUtilizationPct: number;
    runningCount: number;
    waitingCount: number;
  }[];
  decisionLog: DecisionLogItem[];
  simulationAssumption: string;
}

// -------- Module D: Load Balancing Lab --------
export type LbAlgorithm =
  | "ROUND_ROBIN"
  | "WEIGHTED_ROUND_ROBIN"
  | "LEAST_CONNECTIONS"
  | "RANDOM"
  | "LEAST_RESPONSE_TIME"
  | "IP_HASH";

export interface LbServerInput {
  id: string;
  capacity: number;
  weight: number;
  baseLatencyMs: number;
  latencyPenaltyPerConnMs: number;
  initialStatus: "healthy" | "down";
}

export interface LbFailureEventInput {
  atRequestIndex: number;
  serverId: string;
  newStatus: "healthy" | "down";
}

export interface LbSimResult {
  algorithm: LbAlgorithm;
  metrics: {
    totalRequests: number;
    succeededRequests: number;
    failedRequests: number;
    failureRate: number;
    avgSimulatedLatencyMs: number;
    p95SimulatedLatencyMs: number;
    maxServerUtilizationPct: number;
    unbalancedWorkloadPct: number;
  };
  servers: {
    id: string;
    capacity: number;
    weight: number;
    assignedRequests: number;
    sharePercent: number;
    failedRequests: number;
    peakActiveConnections: number;
    peakUtilizationPct: number;
    avgUtilizationPct: number;
    avgSimulatedLatencyMs: number;
    finalStatus: string;
  }[];
  timeline: Record<string, number>[];
  eventsLog: {
    requestIndex: number;
    tick: number;
    serverId: string;
    fromStatus: string;
    toStatus: string;
    droppedInFlight: number;
  }[];
  playbook: { name: string; whenBest: string; whenPoor: string };
  simulationAssumption: string;
}

// -------- Module F: Redis Integration Lab --------
export type RedisEvictionPolicy =
  | "noeviction"
  | "allkeys-lru"
  | "allkeys-lfu"
  | "volatile-lru"
  | "volatile-lfu"
  | "volatile-ttl"
  | "allkeys-random";

export interface RedisHealthResponse {
  ok: true;
  connected: boolean;
  redisUrl: string;
  pingRttMs?: number;
  redisVersion?: string;
  uptimeSeconds?: number;
  error?: string;
  setupHint?: string;
  memory?: {
    usedMemoryBytes: number;
    usedMemoryHuman: string;
    usedMemoryPeakHuman: string;
    maxmemoryBytes: number;
    maxmemoryHuman: string;
    maxmemoryPolicy: string;
    memFragmentationRatio: number;
  };
  stats?: {
    keyspaceHits: number;
    keyspaceMisses: number;
    hitRatio: number;
    evictedKeys: number;
    expiredKeys: number;
    totalCommandsProcessed: number;
  };
  config?: Record<string, string>;
  approximationNotes: string[];
}

export interface RedisCompareJavaResponse {
  ok: true;
  totalRequests: number;
  javaEngine: {
    algorithm: string;
    capacitySlots: number;
    hits: number;
    misses: number;
    hitRatio: number;
    evictions: number;
    avgLatencyNs: number;
  };
  redisLab: {
    policy: string;
    byteBudgetBytes: number;
    hits: number;
    misses: number;
    hitRatio: number;
    evictions: number;
    avgLatencyMs: number;
    totalTimeMs: number;
  };
  approximationNotes: string[];
}

// -------- Module E: Capacity Planning --------
export type CapacityScenarioId =
  | "normal_traffic"
  | "traffic_spike"
  | "gradual_growth"
  | "resource_shortage"
  | "high_memory_demand"
  | "uneven_distribution"
  | "sudden_server_failure";

export interface CapacityPlanResponse {
  ok: true;
  scenario: { id: CapacityScenarioId; label: string; description: string };
  cacheModel: {
    policy: string;
    capacitySlots: number;
    measuredHitRatio: number;
    recommendedKnee: CapacityRecommendation;
    sweepPoints: CapacityPoint[];
  };
  baseline: {
    periods: {
      period: number;
      incomingRps: number;
      originMissRps: number;
      healthyServers: number;
      peakNodeCpuPct: number;
      peakNodeRamPct: number;
      completionPct: number;
      effectiveLatencyMs: number;
      bottleneckActive: boolean;
    }[];
    summary: {
      avgIncomingRps: number;
      workloadCompletionRate: number;
      shortagePeriods: number;
      peakNodeCpuPct: number;
      peakNodeRamPct: number;
      avgEffectiveLatencyMs: number;
      estimatedHourlyCostUsd: number;
    };
  };
  alternatives: {
    option: string;
    workloadCompletionRate: number;
    shortagePeriods: number;
    peakNodeCpuPct: number;
    peakNodeRamPct: number;
    avgEffectiveLatencyMs: number;
    estimatedHourlyCostUsd: number;
  }[];
  primaryBottleneck: string;
  recommendations: string[];
  costDisclaimer: string;
}

// -------- Distributed Systems Lab --------
export interface EdgeNodeInput {
  id: string;
  region: string;
  cacheCapacity: number;
  baseRttMs: number;
  initialStatus: "healthy" | "down";
}

export interface EdgeFailureEventInput {
  atRequestIndex: number;
  edgeId: string;
  newStatus: "healthy" | "down";
}

export interface DistributedSimResponse {
  ok: true;
  replicationMode: "none" | "invalidate_on_write" | "async_replicate";
  metrics: {
    totalRequests: number;
    edgeHits: number;
    edgeHitRatio: number;
    originRequests: number;
    originTrafficReduction: number;
    staleReads: number;
    crossRegionFailovers: number;
    allEdgeOutages: number;
    avgLatencyMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    baselineNoEdgeAvgLatencyMs: number;
  };
  edges: {
    id: string;
    region: string;
    capacity: number;
    finalStatus: string;
    routedRequests: number;
    hits: number;
    misses: number;
    staleReads: number;
    evictions: number;
    expirations: number;
    avgLatencyMs: number;
  }[];
  timeline: {
    requestIndex: number;
    edgeHitRatioPct: number;
    originTrafficPct: number;
    latencyMs: number;
    baselineOriginMs: number;
  }[];
  eventsLog: { tick: number; edgeId: string; fromStatus: string; toStatus: string }[];
  simulationAssumption: string;
}
