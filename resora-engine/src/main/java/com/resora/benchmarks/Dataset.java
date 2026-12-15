package com.resora.benchmarks;

public enum Dataset {
    SMALL(1_000), MEDIUM(10_000), LARGE(100_000), STRESS(500_000);
    public final int requests;
    Dataset(int requests) { this.requests = requests; }
}
