package com.resora;

import com.resora.simulation.CapacityOptimizer;
import com.resora.workloads.ZipfianWorkload;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CapacityOptimizerTest {
    @Test
    void balancesHitRatioAndDetectsMonotonicLruCurve() {
        List<String> reqs = new ZipfianWorkload(1000, 100, 42L, 1.1).generate();
        CapacityOptimizer.Result res = CapacityOptimizer.optimize(
                reqs,
                List.of(2, 5, 10, 25, 50, 100),
                List.of("FIFO", "LRU", "LFU"),
                "optimized",
                128,
                "balanced_knee",
                0.75,
                null,
                5,
                42L);

        assertEquals(18, res.points().size());
        assertNotNull(res.recommendation());
        assertTrue(res.recommendation().metObjective());
        assertFalse(res.recommendation().reason().isBlank());
        assertFalse(res.recommendation().memoryAssumptions().isBlank());

        // LRU obeys stack inclusion property: hit ratio is non-decreasing with capacity
        List<CapacityOptimizer.CapacityPoint> lruPts = res.points().stream()
                .filter(p -> p.algorithm().equals("LRU"))
                .toList();
        for (int i = 1; i < lruPts.size(); i++) {
            assertTrue(lruPts.get(i).hitRatio() >= lruPts.get(i - 1).hitRatio() - 1e-12);
        }
    }

    @Test
    void respectsTargetHitRatioAndMemoryBudgetObjectives() {
        List<String> reqs = new ZipfianWorkload(500, 50, 7L, 1.2).generate();
        CapacityOptimizer.Result targetRes = CapacityOptimizer.optimize(
                reqs, List.of(1, 5, 15, 40), List.of("LRU", "LFU"),
                "optimized", 128, "target_hit_ratio", 0.55, null, 5, 42L);
        assertTrue(targetRes.recommendation().metObjective());
        assertTrue(targetRes.recommendation().hitRatio() >= 0.55);

        CapacityOptimizer.Result budgetRes = CapacityOptimizer.optimize(
                reqs, List.of(2, 10, 50), List.of("FIFO", "LRU"),
                "optimized", 256, "memory_budget", 0.5, 4096L, 5, 42L);
        assertTrue(budgetRes.recommendation().metObjective());
        assertTrue(budgetRes.recommendation().estimatedMemoryBytes() <= 4096L);
    }
}
