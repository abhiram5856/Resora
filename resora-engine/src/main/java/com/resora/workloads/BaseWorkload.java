package com.resora.workloads;

abstract class BaseWorkload implements WorkloadGenerator {
    protected final int numRequests;
    protected final int universeSize;
    protected final long seed;

    protected BaseWorkload(int numRequests, int universeSize, long seed) {
        if (numRequests < 0) throw new IllegalArgumentException("numRequests must be >= 0");
        if (universeSize < 1) throw new IllegalArgumentException("universeSize must be >= 1");
        this.numRequests = numRequests;
        this.universeSize = universeSize;
        this.seed = seed;
    }

    protected static String key(int id) { return "P" + id; }
}
