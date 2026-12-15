package com.resora.simulation;

import com.resora.cache.CachePolicy;
import com.resora.cache.model.CacheStats;
import com.resora.cache.model.StepRecord;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class SimulationRunner {
    private static volatile long sink;

    private SimulationRunner() {}

    public static SimulationResult run(CachePolicy cache, List<String> requests, boolean includeSteps) {
        return run(cache, "optimized", requests, includeSteps, MemoryModel.DEFAULT_ENTRY_SIZE_BYTES);
    }

    public static SimulationResult run(CachePolicy cache, String implementation,
                                       List<String> requests, boolean includeSteps, int entrySizeBytes) {
        List<CacheOperation> ops = new ArrayList<>(requests.size());
        for (String key : requests) {
            ops.add(CacheOperation.access(key));
        }
        return runOperations(cache, implementation, ops, includeSteps, entrySizeBytes);
    }

    public static SimulationResult runOperations(CachePolicy cache, String implementation,
                                                 List<CacheOperation> operations,
                                                 boolean includeSteps, int entrySizeBytes) {
        cache.reset();
        List<StepRecord> steps = includeSteps ? new ArrayList<>(operations.size()) : List.of();
        int step = 0;

        for (CacheOperation op : operations) {
            step++;
            StepOutcome outcome = executeOne(cache, op);
            if (includeSteps) {
                steps.add(new StepRecord(
                        step,
                        outcome.opName,
                        op.key(),
                        outcome.hit,
                        cache.getLastEvictedKey(),
                        cache.getLastExpiredKey(),
                        cache.getCacheState()));
            }
        }

        CacheStats finalStats = cache.getStats();
        int activeEntries = cache.getCacheState().size();

        // Measure pure execution loop cleanly without StepRecord snapshot allocation overhead.
        cache.reset();
        long startNs = System.nanoTime();
        long checksum = 0;
        for (CacheOperation op : operations) {
            if (executeOne(cache, op).hit) checksum++;
        }
        long elapsedNs = Math.max(1L, System.nanoTime() - startNs);
        sink += checksum;

        int count = operations.size();
        double avgLatencyNs = count == 0 ? 0.0 : (double) elapsedNs / count;
        double throughputOpsPerSec = count == 0 ? 0.0 : count / (elapsedNs / 1e9);
        MemoryModel.Estimate mem = MemoryModel.estimate(
                finalStats.algorithm(), implementation, cache.capacity(), activeEntries, entrySizeBytes);
        String timingNote = "Single-run JVM wall-clock measurement excluding step-trace snapshot overhead. Use BenchmarkRunner for multi-run warmed medians.";

        return new SimulationResult(finalStats, steps, elapsedNs, avgLatencyNs, throughputOpsPerSec, mem, timingNote);
    }

    private record StepOutcome(String opName, boolean hit) {}

    private static StepOutcome executeOne(CachePolicy cache, CacheOperation op) {
        String kind = op.op() == null ? "ACCESS" : op.op().trim().toUpperCase(Locale.ROOT);
        return switch (kind) {
            case "ACCESS" -> {
                boolean hit = cache.get(op.key()) != null;
                if (!hit) cache.put(op.key(), op.value() == null ? 1 : op.value());
                yield new StepOutcome("ACCESS", hit);
            }
            case "GET" -> new StepOutcome("GET", cache.get(op.key()) != null);
            case "PUT" -> {
                cache.put(op.key(), op.value() == null ? 1 : op.value());
                yield new StepOutcome("PUT", true);
            }
            case "DELETE" -> new StepOutcome("DELETE", cache.delete(op.key()));
            default -> throw new IllegalArgumentException("unknown cache operation '" + op.op() + "' (use ACCESS, GET, PUT or DELETE)");
        };
    }
}
