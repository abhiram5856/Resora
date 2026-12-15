package com.resora.benchmarks;

public record BenchmarkResult(String dataset, String workload, int requests, int capacity,
                              String policy, String implementation,
                              int warmupRuns, int measuredRuns, TimingSummary timing,
                              double avgLatencyNs, double throughputOpsPerSec,
                              long retainedHeapBytes, long allocatedBytesPerRun,
                              long hits, long misses, long evictions, double hitRatio) {}
