package com.resora.simulation;

import com.resora.cache.model.CacheStats;
import com.resora.cache.model.StepRecord;
import java.util.List;

public record SimulationResult(
        CacheStats stats,
        List<StepRecord> steps,
        long executionTimeNs,
        double avgLatencyNs,
        double throughputOpsPerSec,
        MemoryModel.Estimate memoryEstimate,
        String timingNote
) {}
