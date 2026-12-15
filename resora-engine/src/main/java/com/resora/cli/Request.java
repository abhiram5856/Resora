package com.resora.cli;

import com.resora.simulation.CacheOperation;
import java.util.List;

class Request {
    String command;
    String algorithm, implementation, type, objective;
    Integer capacity, numRequests, universeSize, window, ttlTicks, entrySizeBytes;
    Integer warmupRuns, measuredRuns, memoryRuns;
    Long seed, maxMemoryBytes;
    Double skew, repeatProbability, targetHitRatio;
    Boolean includeSteps;
    List<String> requests, algorithms, datasets, workloads;
    List<Integer> capacities;
    List<CacheOperation> operations;
}
