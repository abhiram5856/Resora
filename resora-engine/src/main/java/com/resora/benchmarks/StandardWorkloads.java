package com.resora.benchmarks;

import com.resora.workloads.*;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.IntFunction;

public final class StandardWorkloads {
    private StandardWorkloads() {}

    public static Map<String, IntFunction<WorkloadGenerator>> create(int universe, long seed) {
        Map<String, IntFunction<WorkloadGenerator>> m = new LinkedHashMap<>();
        m.put("uniform",    n -> new UniformWorkload(n, universe, seed));
        m.put("zipfian",    n -> new ZipfianWorkload(n, universe, seed, 1.0));
        m.put("recency",    n -> new RecencyBiasedWorkload(n, universe, seed, 0.7, 10));
        m.put("sequential", n -> new SequentialWorkload(n, universe));
        return m;
    }
}
