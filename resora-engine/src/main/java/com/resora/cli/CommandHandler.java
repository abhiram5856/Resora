package com.resora.cli;

import com.resora.benchmarks.*;
import com.resora.cache.CachePolicy;
import com.resora.cache.model.CacheStats;
import com.resora.simulation.*;
import com.resora.workloads.*;
import java.util.*;
import java.util.function.IntFunction;

public final class CommandHandler {
    static final int MAX_STEP_REQUESTS = 50_000;
    static final int MAX_WORKLOAD_REQUESTS = 1_000_000;

    public Map<String, Object> handle(Request r) {
        if (r.command == null) throw new IllegalArgumentException("'command' is required");
        return switch (r.command) {
            case "simulate" -> simulate(r);
            case "compare" -> compare(r);
            case "workload" -> workload(r);
            case "optimize_capacity" -> optimizeCapacity(r);
            case "benchmark" -> benchmark(r);
            default -> throw new IllegalArgumentException(
                    "unknown command '" + r.command
                            + "' (use simulate, compare, workload, optimize_capacity or benchmark)");
        };
    }

    private Map<String, Object> simulate(Request r) {
        List<CacheOperation> ops = resolveOperations(r);
        boolean steps = wantSteps(r, ops.size());
        int capacity = requireCapacity(r);
        String algo = policyName(r.algorithm);
        String impl = implName(r.implementation);
        int ttl = r.ttlTicks == null ? 5 : r.ttlTicks;
        long seed = r.seed == null ? 42L : r.seed;
        int entrySize = r.entrySizeBytes == null ? MemoryModel.DEFAULT_ENTRY_SIZE_BYTES : r.entrySizeBytes;
        return simulateOne(algo, impl, capacity, ops, steps, ttl, seed, entrySize);
    }

    private Map<String, Object> compare(Request r) {
        List<CacheOperation> ops = resolveOperations(r);
        boolean steps = wantSteps(r, ops.size());
        int capacity = requireCapacity(r);
        String impl = implName(r.implementation);
        int ttl = r.ttlTicks == null ? 5 : r.ttlTicks;
        long seed = r.seed == null ? 42L : r.seed;
        int entrySize = r.entrySizeBytes == null ? MemoryModel.DEFAULT_ENTRY_SIZE_BYTES : r.entrySizeBytes;

        List<String> algorithms = (r.algorithms == null || r.algorithms.isEmpty())
                ? PolicyRegistry.CORE_POLICIES
                : r.algorithms.stream().map(CommandHandler::policyName).toList();

        List<Map<String, Object>> results = new ArrayList<>(algorithms.size());
        for (String a : algorithms) {
            results.add(simulateOne(a, impl, capacity, ops, steps, ttl, seed, entrySize));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("capacity", capacity);
        out.put("implementation", impl);
        out.put("totalRequests", ops.size());
        out.put("results", results);
        return out;
    }

    private Map<String, Object> workload(Request r) {
        if (r.type == null) throw new IllegalArgumentException("'type' is required (uniform, zipfian, recency, sequential)");
        if (r.numRequests == null) throw new IllegalArgumentException("'numRequests' is required");
        if (r.universeSize == null) throw new IllegalArgumentException("'universeSize' is required");
        if (r.numRequests > MAX_WORKLOAD_REQUESTS) {
            throw new IllegalArgumentException("numRequests must be at most " + MAX_WORKLOAD_REQUESTS);
        }
        int n = r.numRequests, u = r.universeSize;
        long seed = r.seed == null ? 42 : r.seed;
        WorkloadGenerator g = switch (r.type.toLowerCase(Locale.ROOT)) {
            case "uniform" -> new UniformWorkload(n, u, seed);
            case "zipfian" -> new ZipfianWorkload(n, u, seed, r.skew == null ? 1.0 : r.skew);
            case "recency" -> new RecencyBiasedWorkload(
                    n, u, seed,
                    r.repeatProbability == null ? 0.7 : r.repeatProbability,
                    r.window == null ? 10 : r.window);
            case "sequential" -> new SequentialWorkload(n, u);
            default -> throw new IllegalArgumentException("unknown workload type '" + r.type + "'");
        };
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("description", g.description());
        out.put("requests", g.generate());
        return out;
    }

    private Map<String, Object> optimizeCapacity(Request r) {
        List<String> requests = requireRequests(r);
        List<Integer> capacities = (r.capacities == null || r.capacities.isEmpty())
                ? List.of(5, 10, 25, 50, 100, 250)
                : r.capacities;
        for (Integer c : capacities) {
            if (c == null) throw new IllegalArgumentException("'capacities' must not contain null");
        }
        List<String> algorithms = (r.algorithms == null || r.algorithms.isEmpty())
                ? PolicyRegistry.CORE_POLICIES
                : r.algorithms.stream().map(CommandHandler::policyName).toList();
        String impl = implName(r.implementation);
        int entrySize = r.entrySizeBytes == null ? MemoryModel.DEFAULT_ENTRY_SIZE_BYTES : r.entrySizeBytes;
        String objective = r.objective == null ? "balanced_knee" : r.objective;
        double targetHit = r.targetHitRatio == null ? 0.75 : r.targetHitRatio;
        int ttl = r.ttlTicks == null ? 5 : r.ttlTicks;
        long seed = r.seed == null ? 42L : r.seed;

        CapacityOptimizer.Result res = CapacityOptimizer.optimize(
                requests, capacities, algorithms, impl, entrySize, objective, targetHit, r.maxMemoryBytes, ttl, seed);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("totalRequests", res.totalRequests());
        out.put("implementation", res.implementation());
        out.put("capacities", res.capacities());
        out.put("points", res.points());
        out.put("diminishingSummary", res.diminishingSummary());
        out.put("recommendation", res.recommendation());
        return out;
    }

    private Map<String, Object> benchmark(Request r) {
        BenchmarkConfig cfg = new BenchmarkConfig(
                r.warmupRuns == null ? 5 : r.warmupRuns,
                r.measuredRuns == null ? 15 : r.measuredRuns,
                r.memoryRuns == null ? 5 : r.memoryRuns,
                r.capacity == null ? 100 : r.capacity,
                r.universeSize == null ? 1000 : r.universeSize,
                Integer.MAX_VALUE);
        long seed = r.seed == null ? 42 : r.seed;
        Map<String, IntFunction<WorkloadGenerator>> available =
                StandardWorkloads.create(cfg.universeSize(), seed);
        List<String> datasets = (r.datasets == null || r.datasets.isEmpty()) ? List.of("SMALL") : r.datasets;
        List<String> workloads = (r.workloads == null || r.workloads.isEmpty())
                ? new ArrayList<>(available.keySet()) : r.workloads;

        BenchmarkRunner runner = new BenchmarkRunner(cfg);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String d : datasets) {
            Dataset ds;
            try {
                ds = Dataset.valueOf(d.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("unknown dataset '" + d + "' (use SMALL, MEDIUM, LARGE, STRESS)");
            }
            for (String w : workloads) {
                IntFunction<WorkloadGenerator> factory = available.get(w.trim().toLowerCase(Locale.ROOT));
                if (factory == null)
                    throw new IllegalArgumentException("unknown workload '" + w + "' (use " + available.keySet() + ")");
                for (BenchmarkResult br : runner.run(ds, factory)) rows.add(ReportWriter.toMap(br));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("results", rows);
        return out;
    }

    private static Map<String, Object> simulateOne(
            String algorithm, String impl, int capacity, List<CacheOperation> ops,
            boolean includeSteps, int ttlTicks, long seed, int entrySizeBytes) {
        CachePolicy cache = PolicyRegistry.create(algorithm, impl, capacity, ttlTicks, seed);
        SimulationResult res = SimulationRunner.runOperations(cache, impl, ops, includeSteps, entrySizeBytes);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("algorithm", algorithm);
        out.put("implementation", impl);
        out.put("capacity", capacity);
        out.put("stats", statsMap(res.stats()));
        out.put("executionTimeNs", res.executionTimeNs());
        out.put("avgLatencyNs", res.avgLatencyNs());
        out.put("throughputOpsPerSec", res.throughputOpsPerSec());
        out.put("memoryEstimate", MemoryModel.toMap(res.memoryEstimate()));
        out.put("timingNote", res.timingNote());
        out.put("steps", res.steps());
        return out;
    }

    private static Map<String, Object> statsMap(CacheStats s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("totalRequests", s.totalRequests());
        m.put("hits", s.hits());
        m.put("misses", s.misses());
        m.put("evictions", s.evictions());
        m.put("expirations", s.expirations());
        m.put("deletes", s.deletes());
        m.put("hitRatio", s.hitRatio());
        m.put("missRatio", s.missRatio());
        return m;
    }

    private static List<CacheOperation> resolveOperations(Request r) {
        if (r.operations != null) {
            List<CacheOperation> out = new ArrayList<>(r.operations.size());
            for (CacheOperation op : r.operations) {
                if (op == null || op.key() == null || op.op() == null) {
                    throw new IllegalArgumentException("each operation must include non-null 'op' and 'key'");
                }
                out.add(op);
            }
            return out;
        }
        List<String> reqs = requireRequests(r);
        List<CacheOperation> ops = new ArrayList<>(reqs.size());
        for (String key : reqs) ops.add(CacheOperation.access(key));
        return ops;
    }

    private static List<String> requireRequests(Request r) {
        if (r.requests == null) throw new IllegalArgumentException("'requests' is required (array of strings)");
        for (String s : r.requests)
            if (s == null) throw new IllegalArgumentException("'requests' must not contain null");
        return r.requests;
    }

    private static int requireCapacity(Request r) {
        if (r.capacity == null) throw new IllegalArgumentException("'capacity' is required");
        return r.capacity;
    }

    private static boolean wantSteps(Request r, int size) {
        boolean steps = r.includeSteps == null || r.includeSteps;
        if (steps && size > MAX_STEP_REQUESTS) {
            throw new IllegalArgumentException("too many requests (" + size
                    + ") for a step trace: send at most " + MAX_STEP_REQUESTS
                    + " or set includeSteps to false");
        }
        return steps;
    }

    private static String policyName(String s) {
        if (s == null) throw new IllegalArgumentException("'algorithm' is required");
        String p = s.trim().toUpperCase(Locale.ROOT);
        if (!PolicyRegistry.ALL_POLICIES.contains(p)) {
            throw new IllegalArgumentException(
                    "unknown algorithm '" + s + "' (use FIFO, LRU, LFU, MRU, RANDOM, or TTL)");
        }
        return p;
    }

    private static String implName(String s) {
        if (s == null) return "optimized";
        String i = s.trim().toLowerCase(Locale.ROOT);
        if (!i.equals("reference") && !i.equals("optimized")) {
            throw new IllegalArgumentException("unknown implementation '" + s + "' (use reference or optimized)");
        }
        return i;
    }
}
