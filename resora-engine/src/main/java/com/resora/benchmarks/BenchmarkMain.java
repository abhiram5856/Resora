package com.resora.benchmarks;

import com.resora.workloads.WorkloadGenerator;
import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import java.util.function.IntFunction;

public class BenchmarkMain {
    public static void main(String[] args) throws IOException {
        Map<String, String> opt = parse(args);
        BenchmarkConfig d = BenchmarkConfig.defaults();
        BenchmarkConfig cfg = new BenchmarkConfig(
                Integer.parseInt(opt.getOrDefault("warmup", String.valueOf(d.warmupRuns()))),
                Integer.parseInt(opt.getOrDefault("runs", String.valueOf(d.measuredRuns()))),
                Integer.parseInt(opt.getOrDefault("memoryRuns", String.valueOf(d.memoryRuns()))),
                Integer.parseInt(opt.getOrDefault("capacity", String.valueOf(d.capacity()))),
                Integer.parseInt(opt.getOrDefault("universe", String.valueOf(d.universeSize()))),
                Integer.parseInt(opt.getOrDefault("maxReference", String.valueOf(d.maxReferenceRequests()))));
        List<Dataset> datasets = Arrays.stream(
                        opt.getOrDefault("datasets", "SMALL,MEDIUM,LARGE,STRESS").split(","))
                .map(s -> Dataset.valueOf(s.trim().toUpperCase())).toList();
        Path out = Path.of(opt.getOrDefault("out", "results"));
        long seed = Long.parseLong(opt.getOrDefault("seed", "42"));

        Map<String, IntFunction<WorkloadGenerator>> workloads =
                StandardWorkloads.create(cfg.universeSize(), seed);

        BenchmarkRunner runner = new BenchmarkRunner(cfg);
        List<BenchmarkResult> all = new ArrayList<>();
        for (Dataset ds : datasets) {
            for (Map.Entry<String, IntFunction<WorkloadGenerator>> w : workloads.entrySet()) {
                System.out.println("Running " + ds + " / " + w.getKey() + " ...");
                List<BenchmarkResult> part = runner.run(ds, w.getValue());
                all.addAll(part);
                for (BenchmarkResult r : part) {
                    System.out.printf(Locale.ROOT,
                            "  %-5s %-9s median=%.3f ms  %.1f ns/op  %.0f ops/s  CV=%.1f%%  hitRatio=%.4f%n",
                            r.policy(), r.implementation(), r.timing().medianNs() / 1e6,
                            r.avgLatencyNs(), r.throughputOpsPerSec(), r.timing().cvPercent(), r.hitRatio());
                }
            }
        }
        ReportWriter.writeCsv(all, out.resolve("benchmark.csv"));
        ReportWriter.writeJson(all, cfg, out.resolve("benchmark.json"));
        System.out.println("Wrote " + out.resolve("benchmark.csv") + " and " + out.resolve("benchmark.json"));
    }

    private static Map<String, String> parse(String[] args) {
        Map<String, String> m = new HashMap<>();
        for (int i = 0; i + 1 < args.length; i += 2) {
            if (!args[i].startsWith("--"))
                throw new IllegalArgumentException("expected --option value, got " + args[i]);
            m.put(args[i].substring(2), args[i + 1]);
        }
        return m;
    }
}
