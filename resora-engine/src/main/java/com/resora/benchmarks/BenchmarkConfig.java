package com.resora.benchmarks;

public record BenchmarkConfig(int warmupRuns, int measuredRuns, int memoryRuns,
                              int capacity, int universeSize, int maxReferenceRequests) {
    public BenchmarkConfig {
        if (warmupRuns < 0) throw new IllegalArgumentException("warmupRuns must be >= 0");
        if (measuredRuns < 1) throw new IllegalArgumentException("measuredRuns must be >= 1");
        if (memoryRuns < 0) throw new IllegalArgumentException("memoryRuns must be >= 0");
        if (capacity < 1) throw new IllegalArgumentException("capacity must be >= 1");
        if (universeSize < 1) throw new IllegalArgumentException("universeSize must be >= 1");
        if (maxReferenceRequests < 1) throw new IllegalArgumentException("maxReferenceRequests must be >= 1");
    }

    public static BenchmarkConfig defaults() {
        return new BenchmarkConfig(5, 15, 5, 100, 1_000, Integer.MAX_VALUE);
    }
}
