package com.resora.cache.model;

public record CacheStats(
        String algorithm,
        int capacity,
        long totalRequests,
        long hits,
        long misses,
        long evictions,
        long expirations,
        long deletes
) {
    public CacheStats(String algorithm, int capacity, long totalRequests, long hits, long misses, long evictions) {
        this(algorithm, capacity, totalRequests, hits, misses, evictions, 0L, 0L);
    }

    public double hitRatio() {
        return totalRequests == 0 ? 0.0 : (double) hits / totalRequests;
    }

    public double missRatio() {
        return totalRequests == 0 ? 0.0 : (double) misses / totalRequests;
    }
}
