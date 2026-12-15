package com.resora.benchmarks;

import com.resora.cache.CachePolicy;
import com.resora.cache.model.CacheStats;
import com.resora.workloads.WorkloadGenerator;
import java.util.ArrayList;
import java.util.List;
import java.util.function.IntFunction;

public class BenchmarkRunner {
    private record RunSample(long nanos, long allocatedBytes, long hits) {}

    private static volatile long sink;

    private final BenchmarkConfig config;

    public BenchmarkRunner(BenchmarkConfig config) { this.config = config; }

    public List<BenchmarkResult> run(Dataset dataset, IntFunction<WorkloadGenerator> workloadFactory) {
        WorkloadGenerator workload = workloadFactory.apply(dataset.requests);
        String[] requests = workload.generate().toArray(new String[0]);

        verifyAll(requests);

        boolean includeReference = requests.length <= config.maxReferenceRequests();
        List<PolicyRegistry.Entry> active = PolicyRegistry.corePairs().stream()
                .filter(e -> includeReference || e.implementation().equals("optimized"))
                .toList();
        int n = active.size();
        CachePolicy[] caches = new CachePolicy[n];
        for (int i = 0; i < n; i++) caches[i] = active.get(i).factory().apply(config.capacity());

        for (int r = 0; r < config.warmupRuns(); r++)
            for (int i = 0; i < n; i++) sink += timedRun(caches[i], requests).hits();

        long[][] nanos = new long[n][config.measuredRuns()];
        long[][] alloc = new long[n][config.measuredRuns()];
        for (int r = 0; r < config.measuredRuns(); r++) {
            for (int i = 0; i < n; i++) {
                RunSample s = timedRun(caches[i], requests);
                nanos[i][r] = s.nanos();
                alloc[i][r] = s.allocatedBytes();
                sink += s.hits();
            }
        }

        List<BenchmarkResult> results = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            PolicyRegistry.Entry e = active.get(i);
            CacheStats stats = caches[i].getStats();
            TimingSummary t = TimingSummary.of(nanos[i]);
            double latency = requests.length == 0 ? 0 : t.medianNs() / requests.length;
            double throughput = (requests.length == 0 || t.medianNs() == 0)
                    ? 0 : requests.length / (t.medianNs() / 1e9);
            long retained = MemoryMeter.retainedHeapBytes(
                    e.factory(), config.capacity(), requests, config.memoryRuns());
            results.add(new BenchmarkResult(dataset.name(), workload.description(), requests.length,
                    config.capacity(), e.policy(), e.implementation(),
                    config.warmupRuns(), config.measuredRuns(), t, latency, throughput,
                    retained, (long) TimingSummary.median(alloc[i]),
                    stats.hits(), stats.misses(), stats.evictions(), stats.hitRatio()));
        }
        return results;
    }

    private void verifyAll(String[] requests) {
        int length = Math.min(requests.length, config.maxReferenceRequests());
        for (String policy : PolicyRegistry.CORE_POLICIES) {
            CachePolicy ref = PolicyRegistry.get(policy, "reference").factory().apply(config.capacity());
            CachePolicy opt = PolicyRegistry.get(policy, "optimized").factory().apply(config.capacity());
            CorrectnessVerifier.verify(ref, opt, requests, length);
        }
    }

    private static RunSample timedRun(CachePolicy cache, String[] requests) {
        cache.reset();
        long allocBefore = MemoryMeter.allocatedBytes();
        long start = System.nanoTime();
        for (String key : requests) {
            if (cache.get(key) == null) cache.put(key, 1);
        }
        long end = System.nanoTime();
        long allocAfter = MemoryMeter.allocatedBytes();
        long allocated = allocBefore < 0 ? -1 : allocAfter - allocBefore;
        return new RunSample(end - start, allocated, cache.getStats().hits());
    }
}
