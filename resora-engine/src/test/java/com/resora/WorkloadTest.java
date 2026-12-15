package com.resora;

import com.resora.workloads.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class WorkloadTest {
    private static final int N = 10_000, U = 100;

    private static List<WorkloadGenerator> seeded(long seed) {
        return List.of(new UniformWorkload(N, U, seed),
                new ZipfianWorkload(N, U, seed, 1.0),
                new RecencyBiasedWorkload(N, U, seed, 0.7, 10));
    }

    private static int idOf(String key) { return Integer.parseInt(key.substring(1)); }

    private static double shareOfTopTen(List<String> seq) {
        int c = 0;
        for (String k : seq) if (idOf(k) < 10) c++;
        return (double) c / seq.size();
    }

    private static double repeatRate(List<String> seq, int window) {
        int repeats = 0;
        for (int i = 1; i < seq.size(); i++) {
            if (seq.subList(Math.max(0, i - window), i).contains(seq.get(i))) repeats++;
        }
        return (double) repeats / seq.size();
    }

    @Test void sameSeedGivesSameSequence() {
        for (WorkloadGenerator g : seeded(42)) assertEquals(g.generate(), g.generate(), g.name());
        List<WorkloadGenerator> a = seeded(42), b = seeded(42);
        for (int i = 0; i < a.size(); i++)
            assertEquals(a.get(i).generate(), b.get(i).generate(), a.get(i).name());
    }

    @Test void differentSeedGivesDifferentSequence() {
        List<WorkloadGenerator> a = seeded(1), b = seeded(2);
        for (int i = 0; i < a.size(); i++)
            assertNotEquals(a.get(i).generate(), b.get(i).generate(), a.get(i).name());
    }

    @Test void lengthAndKeyRange() {
        List<WorkloadGenerator> all = new ArrayList<>(seeded(42));
        all.add(new SequentialWorkload(N, U));
        for (WorkloadGenerator g : all) {
            List<String> seq = g.generate();
            assertEquals(N, seq.size(), g.name());
            for (String k : seq) {
                assertTrue(k.startsWith("P"), g.name());
                int id = idOf(k);
                assertTrue(id >= 0 && id < U, g.name() + " id " + id);
            }
        }
    }

    @Test void sequentialCycles() {
        assertEquals(List.of("P0", "P1", "P2", "P0", "P1", "P2", "P0"),
                new SequentialWorkload(7, 3).generate());
    }

    @Test void zeroRequestsGivesEmptyList() {
        assertTrue(new UniformWorkload(0, 10, 1).generate().isEmpty());
        assertTrue(new ZipfianWorkload(0, 10, 1, 1.0).generate().isEmpty());
        assertTrue(new RecencyBiasedWorkload(0, 10, 1, 0.5, 3).generate().isEmpty());
        assertTrue(new SequentialWorkload(0, 10).generate().isEmpty());
    }

    @Test void zipfianIsSkewed() {
        List<String> z = new ZipfianWorkload(20_000, 100, 42, 1.0).generate();
        Map<String, Integer> counts = new HashMap<>();
        for (String k : z) counts.merge(k, 1, Integer::sum);
        String mostFrequent = Collections.max(counts.entrySet(), Map.Entry.comparingByValue()).getKey();
        assertEquals("P0", mostFrequent);
        assertTrue(counts.get("P0") > 5 * counts.getOrDefault("P50", 1));
        assertTrue(shareOfTopTen(z) > 0.5);
        assertTrue(shareOfTopTen(new UniformWorkload(20_000, 100, 42).generate()) < 0.15);
    }

    @Test void recencyBiasedRepeatsRecentKeys() {
        double recent = repeatRate(new RecencyBiasedWorkload(10_000, 1000, 42, 0.7, 10).generate(), 10);
        double uniform = repeatRate(new UniformWorkload(10_000, 1000, 42).generate(), 10);
        assertTrue(recent > 0.65);
        assertTrue(uniform < 0.05);
    }

    @Test void customPreservesOrderAndCopiesInput() {
        List<String> input = new ArrayList<>(List.of("B", "A", "B"));
        CustomWorkload w = new CustomWorkload(input);
        input.add("Z");
        assertEquals(List.of("B", "A", "B"), w.generate());
    }
}
