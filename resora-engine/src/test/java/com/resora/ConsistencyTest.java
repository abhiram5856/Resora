package com.resora;

import com.resora.benchmarks.CorrectnessVerifier;
import com.resora.cache.CachePolicy;
import com.resora.cache.model.CacheStats;
import com.resora.cache.optimized.*;
import com.resora.cache.reference.*;
import com.resora.simulation.CacheOperation;
import org.junit.jupiter.api.Test;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.function.IntFunction;
import static com.resora.TestSupport.access;
import static org.junit.jupiter.api.Assertions.*;

class ConsistencyTest {
    private record Pair(String name, IntFunction<CachePolicy> reference,
                        IntFunction<CachePolicy> optimized) {}

    private static final List<Pair> PAIRS = List.of(
            new Pair("FIFO", FifoReference::new, FifoOptimized::new),
            new Pair("LRU",  LruReference::new,  LruOptimized::new),
            new Pair("LFU",  LfuReference::new,  LfuOptimized::new),
            new Pair("MRU",  MruReference::new,  MruOptimized::new),
            new Pair("TTL",  c -> new TtlReference(c, 7), c -> new TtlOptimized(c, 7)));

    private static final String[] KINDS = {"uniform", "skewed", "sequential", "loop", "recent"};
    private static final int[] CAPACITIES = {0, 1, 2, 3, 5, 10, 50};

    @Test
    void referenceMatchesOptimizedEverywhere() {
        for (Pair p : PAIRS) {
            for (String kind : KINDS) {
                List<String> seq = TestSupport.sequence(kind, 1500, 7);
                for (int cap : CAPACITIES) {
                    CachePolicy ref = p.reference().apply(cap);
                    CachePolicy opt = p.optimized().apply(cap);
                    String where = p.name() + " " + kind + " cap=" + cap;
                    int step = 0;
                    for (String key : seq) {
                        String at = where + " step=" + step++;
                        assertEquals(access(ref, key), access(opt, key), at);
                        assertEquals(ref.getLastEvictedKey(), opt.getLastEvictedKey(), at);
                        assertEquals(ref.getLastExpiredKey(), opt.getLastExpiredKey(), at);
                        assertEquals(ref.getCacheState(), opt.getCacheState(), at);
                    }
                    assertEquals(ref.getStats(), opt.getStats(), where);
                }
            }
        }
    }

    @Test
    void referenceMatchesOptimizedOnMixedGetPutDelete() {
        List<CacheOperation> ops = TestSupport.mixedOperations(2000, 15, 99);
        for (Pair p : PAIRS) {
            for (int cap : new int[]{0, 1, 2, 5, 10}) {
                CorrectnessVerifier.verifyOperations(p.reference().apply(cap), p.optimized().apply(cap), ops);
            }
        }
    }

    @Test
    void invariantsHoldForNonExpiringPolicies() {
        List<Pair> nonTtl = PAIRS.subList(0, 4);
        for (Pair p : nonTtl) {
            for (IntFunction<CachePolicy> factory : List.of(p.reference(), p.optimized())) {
                for (String kind : KINDS) {
                    List<String> seq = TestSupport.sequence(kind, 1200, 13);
                    for (int cap : CAPACITIES) {
                        checkInvariants(factory.apply(cap), seq, p.name() + " " + kind + " cap=" + cap);
                    }
                }
            }
        }
    }

    private static void checkInvariants(CachePolicy c, List<String> seq, String label) {
        long prevEvictions = 0;
        int step = 0;
        for (String key : seq) {
            access(c, key);
            step++;
            CacheStats s = c.getStats();
            List<String> state = c.getCacheState();
            String at = label + " step=" + step;

            assertEquals(step, s.totalRequests(), at);
            assertEquals(s.totalRequests(), s.hits() + s.misses(), at);
            assertTrue(state.size() <= c.capacity(), at + " over capacity");
            assertEquals(state.size(), new HashSet<>(state).size(), at + " duplicate keys");

            String evicted = c.getLastEvictedKey();
            if (evicted != null) {
                assertFalse(state.contains(evicted), at + " evicted key still cached");
                assertEquals(prevEvictions + 1, s.evictions(), at);
            } else {
                assertEquals(prevEvictions, s.evictions(), at);
            }
            prevEvictions = s.evictions();
        }
        CacheStats s = c.getStats();
        long expected = c.capacity() == 0 ? 0 : s.misses() - c.getCacheState().size();
        assertEquals(expected, s.evictions(), label + " eviction count");
    }

    @Test
    void sameSequenceDifferentPolicies() {
        List<String> seq = List.of("A", "B", "C", "A", "A", "D", "B");
        Map<String, long[]> expected = Map.of(
                "FIFO", new long[]{3, 4, 1},
                "LRU",  new long[]{2, 5, 2},
                "LFU",  new long[]{2, 5, 2});
        for (var entry : expected.entrySet()) {
            Pair pair = PAIRS.stream().filter(p -> p.name().equals(entry.getKey())).findFirst().orElseThrow();
            for (IntFunction<CachePolicy> f : List.of(pair.reference(), pair.optimized())) {
                CachePolicy c = f.apply(3);
                for (String k : seq) access(c, k);
                CacheStats s = c.getStats();
                assertArrayEquals(entry.getValue(), new long[]{s.hits(), s.misses(), s.evictions()},
                        entry.getKey() + " mismatch");
            }
        }
    }
}
