package com.resora;

import com.resora.benchmarks.*;
import com.resora.cache.CachePolicy;
import com.resora.cache.optimized.FifoOptimized;
import com.resora.cache.reference.FifoReference;
import com.resora.workloads.ZipfianWorkload;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class BenchmarkTest {
    @Test void medianAndSummaryStatistics() {
        assertEquals(3.0, TimingSummary.of(new long[]{5, 1, 3}).medianNs());
        assertEquals(2.5, TimingSummary.of(new long[]{4, 1, 3, 2}).medianNs());
        TimingSummary t = TimingSummary.of(new long[]{2, 4, 4, 4, 5, 5, 7, 9});
        assertEquals(4.5, t.medianNs(), 1e-9);
        assertEquals(5.0, t.meanNs(), 1e-9);
        assertEquals(Math.sqrt(32.0 / 7), t.stdDevNs(), 1e-9);
    }

    @Test void verifierDetectsBrokenImplementation() {
        CachePolicy broken = new FifoReference(5) {
            @Override public void put(String key, Integer value) { /* intentionally broken */ }
        };
        CachePolicy good = new FifoOptimized(5);
        String[] req = {"A", "B", "A", "C", "A"};
        assertThrows(IllegalStateException.class,
                () -> CorrectnessVerifier.verify(broken, good, req, req.length));
    }

    @Test void runnerAndReports(@TempDir Path dir) throws IOException {
        BenchmarkConfig cfg = new BenchmarkConfig(1, 3, 1, 50, 200, Integer.MAX_VALUE);
        List<BenchmarkResult> results = new BenchmarkRunner(cfg)
                .run(Dataset.SMALL, n -> new ZipfianWorkload(n, 200, 42, 1.0));
        assertEquals(6, results.size());
        for (String p : PolicyRegistry.CORE_POLICIES) {
            BenchmarkResult ref = results.stream().filter(r -> r.policy().equals(p) && r.implementation().equals("reference")).findFirst().orElseThrow();
            BenchmarkResult opt = results.stream().filter(r -> r.policy().equals(p) && r.implementation().equals("optimized")).findFirst().orElseThrow();
            assertEquals(ref.hits(), opt.hits(), p);
            assertEquals(ref.misses(), opt.misses(), p);
            assertEquals(ref.evictions(), opt.evictions(), p);
        }

        Path csv = dir.resolve("out/b.csv"), json = dir.resolve("out/b.json");
        ReportWriter.writeCsv(results, csv);
        ReportWriter.writeJson(results, cfg, json);
        assertEquals(7, Files.readAllLines(csv).size());
        assertTrue(Files.readString(json).contains("\"results\""));
    }

    @Test void invalidConfigRejected() {
        assertThrows(IllegalArgumentException.class, () -> new BenchmarkConfig(-1, 3, 1, 10, 10, 100));
        assertThrows(IllegalArgumentException.class, () -> new BenchmarkConfig(1, 0, 1, 10, 10, 100));
        assertThrows(IllegalArgumentException.class, () -> new BenchmarkConfig(1, 3, -1, 10, 10, 100));
        assertThrows(IllegalArgumentException.class, () -> new BenchmarkConfig(1, 3, 1, 0, 10, 100));
    }
}
