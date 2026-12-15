package com.resora.simulation;

import com.resora.benchmarks.PolicyRegistry;
import com.resora.cache.CachePolicy;
import java.util.*;

/**
 * Evaluates multiple cache capacities against an identical request sequence,
 * computes marginal hit-ratio gains, detects diminishing returns, and explains trade-offs.
 */
public final class CapacityOptimizer {
    private CapacityOptimizer() {}

    public record CapacityPoint(
            String algorithm,
            int capacity,
            double hitRatio,
            double missRatio,
            long hits,
            long misses,
            long evictions,
            long expirations,
            double marginalHitGainPerSlot,
            long estimatedMemoryBytes,
            double avgLatencyNs,
            double throughputOpsPerSec
    ) {}

    public record DiminishingSummary(
            String algorithm,
            int kneeCapacity,
            double kneeHitRatio,
            double peakHitRatio,
            int peakCapacity
    ) {}

    public record Recommendation(
            String algorithm,
            int capacity,
            double hitRatio,
            long estimatedMemoryBytes,
            String objective,
            boolean metObjective,
            String reason,
            String tradeOffs,
            String memoryAssumptions
    ) {}

    public record Result(
            int totalRequests,
            String implementation,
            List<Integer> capacities,
            List<CapacityPoint> points,
            List<DiminishingSummary> diminishingSummary,
            Recommendation recommendation
    ) {}

    public static Result optimize(
            List<String> requests,
            List<Integer> capacities,
            List<String> algorithms,
            String implementation,
            int entrySizeBytes,
            String objective,
            double targetHitRatio,
            Long maxMemoryBytes,
            int ttlTicks,
            long seed
    ) {
        List<Integer> sortedCaps = capacities.stream().distinct().sorted().toList();
        if (sortedCaps.isEmpty()) throw new IllegalArgumentException("at least one capacity is required");
        if (sortedCaps.get(0) < 0) throw new IllegalArgumentException("capacities must be >= 0");

        List<CapacityPoint> allPoints = new ArrayList<>();
        List<DiminishingSummary> summaries = new ArrayList<>();

        for (String algo : algorithms) {
            List<CapacityPoint> algoPoints = new ArrayList<>();
            CapacityPoint prev = null;
            for (int cap : sortedCaps) {
                CachePolicy cache = PolicyRegistry.create(algo, implementation, cap, ttlTicks, seed);
                SimulationResult sim = SimulationRunner.run(cache, implementation, requests, false, entrySizeBytes);
                double marginal = 0.0;
                if (prev != null && cap > prev.capacity()) {
                    marginal = (sim.stats().hitRatio() - prev.hitRatio()) / (cap - prev.capacity());
                }
                CapacityPoint pt = new CapacityPoint(
                        algo,
                        cap,
                        sim.stats().hitRatio(),
                        sim.stats().missRatio(),
                        sim.stats().hits(),
                        sim.stats().misses(),
                        sim.stats().evictions(),
                        sim.stats().expirations(),
                        marginal,
                        sim.memoryEstimate().estimatedBytes(),
                        sim.avgLatencyNs(),
                        sim.throughputOpsPerSec());
                algoPoints.add(pt);
                allPoints.add(pt);
                prev = pt;
            }
            summaries.add(summarizeDiminishing(algo, algoPoints));
        }

        Recommendation rec = recommend(allPoints, summaries, objective, targetHitRatio, maxMemoryBytes, entrySizeBytes, implementation);
        return new Result(requests.size(), implementation, sortedCaps, allPoints, summaries, rec);
    }

    private static DiminishingSummary summarizeDiminishing(String algo, List<CapacityPoint> pts) {
        CapacityPoint peak = pts.stream()
                .max(Comparator.comparingDouble(CapacityPoint::hitRatio)
                        .thenComparing(Comparator.comparingInt(CapacityPoint::capacity).reversed()))
                .orElse(pts.get(0));

        if (pts.size() <= 2) {
            CapacityPoint knee = pts.get(0).hitRatio() >= peak.hitRatio() ? pts.get(0) : peak;
            return new DiminishingSummary(algo, knee.capacity(), knee.hitRatio(), peak.hitRatio(), peak.capacity());
        }

        CapacityPoint first = pts.get(0);
        CapacityPoint last = pts.get(pts.size() - 1);
        double minHr = pts.stream().mapToDouble(CapacityPoint::hitRatio).min().orElse(0);
        double maxHr = peak.hitRatio();
        if (maxHr - minHr < 1e-6) {
            return new DiminishingSummary(algo, first.capacity(), first.hitRatio(), peak.hitRatio(), peak.capacity());
        }

        double minCap = first.capacity();
        double capSpan = Math.max(1.0, last.capacity() - minCap);
        double hrSpan = maxHr - minHr;

        // Kneedle-style perpendicular distance from chord joining (minCap, first.hr) -> (maxCap, last.hr)
        double x1 = 0.0, y1 = (first.hitRatio() - minHr) / hrSpan;
        double x2 = 1.0, y2 = (last.hitRatio() - minHr) / hrSpan;
        double dx = x2 - x1, dy = y2 - y1;
        double denom = Math.hypot(dx, dy);

        CapacityPoint bestKnee = peak;
        double bestDist = -1.0;
        for (CapacityPoint p : pts) {
            double x = (p.capacity() - minCap) / capSpan;
            double y = (p.hitRatio() - minHr) / hrSpan;
            double dist = denom == 0 ? 0 : Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1) / denom;
            if (y >= y1 && dist > bestDist) {
                bestDist = dist;
                bestKnee = p;
            }
        }
        return new DiminishingSummary(algo, bestKnee.capacity(), bestKnee.hitRatio(), peak.hitRatio(), peak.capacity());
    }

    private static Recommendation recommend(
            List<CapacityPoint> allPoints,
            List<DiminishingSummary> summaries,
            String objective,
            double targetHitRatio,
            Long maxMemoryBytes,
            int entrySizeBytes,
            String implementation
    ) {
        String obj = objective == null ? "balanced_knee" : objective.trim().toLowerCase(Locale.ROOT);
        CapacityPoint chosen;
        boolean met = true;
        String reason;
        String tradeOffs;

        switch (obj) {
            case "max_hit_ratio" -> {
                chosen = allPoints.stream()
                        .max(Comparator.comparingDouble(CapacityPoint::hitRatio)
                                .thenComparing(Comparator.comparingInt(CapacityPoint::capacity).reversed()))
                        .orElseThrow();
                reason = String.format(Locale.ROOT,
                        "Selected %s at capacity %d because it achieves the highest hit ratio (%.2f%%) across all tested configurations.",
                        chosen.algorithm(), chosen.capacity(), chosen.hitRatio() * 100.0);
                tradeOffs = String.format(Locale.ROOT,
                        "Maximizing hit ratio requires an estimated %s of cache memory; smaller capacities may yield nearly similar hit rates with lower memory cost.",
                        formatBytes(chosen.estimatedMemoryBytes()));
            }
            case "target_hit_ratio" -> {
                List<CapacityPoint> hitting = allPoints.stream()
                        .filter(p -> p.hitRatio() >= targetHitRatio)
                        .sorted(Comparator.comparingInt(CapacityPoint::capacity)
                                .thenComparingLong(CapacityPoint::estimatedMemoryBytes)
                                .thenComparing(Comparator.comparingDouble(CapacityPoint::hitRatio).reversed()))
                        .toList();
                if (!hitting.isEmpty()) {
                    chosen = hitting.get(0);
                    reason = String.format(Locale.ROOT,
                            "%s at capacity %d is the smallest configuration reaching the %.1f%% hit-ratio target (measured %.2f%%).",
                            chosen.algorithm(), chosen.capacity(), targetHitRatio * 100.0, chosen.hitRatio() * 100.0);
                    tradeOffs = String.format(Locale.ROOT,
                            "Satisfies target using ~%s. Over-provisioning beyond %d slots yields diminishing returns per byte spent.",
                            formatBytes(chosen.estimatedMemoryBytes()), chosen.capacity());
                } else {
                    met = false;
                    chosen = allPoints.stream()
                            .max(Comparator.comparingDouble(CapacityPoint::hitRatio)
                                    .thenComparing(Comparator.comparingInt(CapacityPoint::capacity).reversed()))
                            .orElseThrow();
                    reason = String.format(Locale.ROOT,
                            "No tested configuration reached %.1f%%; best observed was %s at capacity %d (%.2f%%).",
                            targetHitRatio * 100.0, chosen.algorithm(), chosen.capacity(), chosen.hitRatio() * 100.0);
                    tradeOffs = "Increase the upper capacity sweep range or inspect trace working-set size in the Trace Analyzer.";
                }
            }
            case "memory_budget" -> {
                long budget = maxMemoryBytes == null ? 65_536L : maxMemoryBytes;
                List<CapacityPoint> within = allPoints.stream()
                        .filter(p -> p.estimatedMemoryBytes() <= budget)
                        .sorted(Comparator.comparingDouble(CapacityPoint::hitRatio).reversed()
                                .thenComparingInt(CapacityPoint::capacity))
                        .toList();
                if (!within.isEmpty()) {
                    chosen = within.get(0);
                    reason = String.format(Locale.ROOT,
                            "%s at capacity %d maximizes hit ratio (%.2f%%) within the %s memory budget (est. %s).",
                            chosen.algorithm(), chosen.capacity(), chosen.hitRatio() * 100.0,
                            formatBytes(budget), formatBytes(chosen.estimatedMemoryBytes()));
                    tradeOffs = "Strict memory cap avoids OOM/paging pressure at the cost of higher miss rate if the active working set exceeds budgeted slots.";
                } else {
                    met = false;
                    chosen = allPoints.stream()
                            .min(Comparator.comparingLong(CapacityPoint::estimatedMemoryBytes))
                            .orElseThrow();
                    reason = String.format(Locale.ROOT,
                            "Every tested capacity exceeded the %s budget; returning lowest-footprint option (%s, capacity %d, est. %s).",
                            formatBytes(budget), chosen.algorithm(), chosen.capacity(), formatBytes(chosen.estimatedMemoryBytes()));
                    tradeOffs = "Raise the memory budget, shrink payload size, or test smaller cache capacities.";
                }
            }
            default -> { // balanced_knee
                obj = "balanced_knee";
                DiminishingSummary bestSummary = summaries.stream()
                        .max(Comparator.comparingDouble(DiminishingSummary::kneeHitRatio)
                                .thenComparing(Comparator.comparingInt(DiminishingSummary::kneeCapacity).reversed()))
                        .orElseThrow();
                chosen = allPoints.stream()
                        .filter(p -> p.algorithm().equals(bestSummary.algorithm()) && p.capacity() == bestSummary.kneeCapacity())
                        .findFirst()
                        .orElse(allPoints.get(0));
                reason = String.format(Locale.ROOT,
                        "Knee-point diminishing-returns analysis selects %s at capacity %d (%.2f%% hit ratio vs %.2f%% peak at cap %d).",
                        chosen.algorithm(), chosen.capacity(), chosen.hitRatio() * 100.0,
                        bestSummary.peakHitRatio() * 100.0, bestSummary.peakCapacity());
                tradeOffs = String.format(Locale.ROOT,
                        "Expanding from %d to %d slots adds %.2f percentage points of hit ratio while raising estimated cache footprint to %s.",
                        chosen.capacity(), bestSummary.peakCapacity(),
                        (bestSummary.peakHitRatio() - chosen.hitRatio()) * 100.0,
                        formatBytes(allPoints.stream()
                                .filter(p -> p.algorithm().equals(chosen.algorithm()) && p.capacity() == bestSummary.peakCapacity())
                                .mapToLong(CapacityPoint::estimatedMemoryBytes).findFirst().orElse(chosen.estimatedMemoryBytes())));
            }
        }

        String assumptions = String.format(Locale.ROOT,
                "Assumes %d B/entry payload + %s structure overhead (%d B/slot for %s) and unit-weight requests over the evaluated trace.",
                entrySizeBytes, implementation, MemoryModel.structuralOverheadPerSlot(chosen.algorithm(), implementation), chosen.algorithm());

        return new Recommendation(
                chosen.algorithm(),
                chosen.capacity(),
                chosen.hitRatio(),
                chosen.estimatedMemoryBytes(),
                obj,
                met,
                reason,
                tradeOffs,
                assumptions);
    }

    private static String formatBytes(long bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return String.format(Locale.ROOT, "%.1f KB", bytes / 1024.0);
        return String.format(Locale.ROOT, "%.2f MB", bytes / (1024.0 * 1024.0));
    }
}
