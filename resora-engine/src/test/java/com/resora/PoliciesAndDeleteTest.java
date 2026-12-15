package com.resora;

import com.resora.cache.CachePolicy;
import com.resora.cache.optimized.*;
import com.resora.cache.reference.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PoliciesAndDeleteTest {
    @Test
    void facultyTracesMatchExpectedEvictions() {
        // Faculty Example 1: A, B, A, C at capacity 2 -> FIFO evicts A, LRU evicts B
        for (CachePolicy fifo : List.of(new FifoReference(2), new FifoOptimized(2))) {
            for (String k : List.of("A", "B", "A", "C")) TestSupport.access(fifo, k);
            assertEquals("A", fifo.getLastEvictedKey());
        }
        for (CachePolicy lru : List.of(new LruReference(2), new LruOptimized(2))) {
            for (String k : List.of("A", "B", "A", "C")) TestSupport.access(lru, k);
            assertEquals("B", lru.getLastEvictedKey());
        }
        // Faculty Example 2: A, A, A, B, C, D at capacity 2 -> LFU retains A, evicts B then C
        for (CachePolicy lfu : List.of(new LfuReference(2), new LfuOptimized(2))) {
            for (String k : List.of("A", "A", "A", "B", "C", "D")) TestSupport.access(lfu, k);
            assertEquals("C", lfu.getLastEvictedKey());
            assertTrue(lfu.getCacheState().contains("A"));
        }
    }

    @Test
    void deleteSoleMinFreqKeyInLfuKeepsInvariantIntact() {
        for (CachePolicy lfu : List.of(new LfuReference(2), new LfuOptimized(2))) {
            lfu.put("A", 1);                  // freq 1
            lfu.put("B", 2);                  // freq 1
            assertEquals(20, lfu.get("B") == null ? 0 : 20); // B freq 2, minFreq=1 (A)
            assertTrue(lfu.delete("A"));      // sole entry in minFreq=1 deleted
            assertFalse(lfu.delete("A"));     // idempotent miss
            assertEquals(List.of("B"), lfu.getCacheState());
            assertEquals(1, lfu.getStats().deletes());
            lfu.put("C", 3);                  // C freq 1
            lfu.put("D", 4);                  // evicts C (freq 1), retains B (freq 2)
            assertEquals("C", lfu.getLastEvictedKey());
            assertEquals(List.of("D", "B"), lfu.getCacheState());
        }
    }

    @Test
    void mruBeatsLruOnCyclicScanSlightlyLargerThanCapacity() {
        List<String> scan = List.of("A", "B", "C", "D", "A", "B", "C", "D");
        CachePolicy lru = new LruOptimized(3);
        CachePolicy mru = new MruOptimized(3);
        for (String k : scan) {
            TestSupport.access(lru, k);
            TestSupport.access(mru, k);
        }
        assertEquals(0, lru.getStats().hits());
        assertTrue(mru.getStats().hits() > 0);
    }

    @Test
    void randomOptimizedIsSeedDeterministicAndSupportsDelete() {
        RandomOptimized r1 = new RandomOptimized(2, 123L);
        RandomOptimized r2 = new RandomOptimized(2, 123L);
        for (String k : List.of("A", "B", "C", "D", "A", "E")) {
            assertEquals(TestSupport.access(r1, k), TestSupport.access(r2, k));
            assertEquals(r1.getLastEvictedKey(), r2.getLastEvictedKey());
        }
        assertTrue(r1.delete(r1.getCacheState().get(0)));
        assertEquals(1, r1.getCacheState().size());
        assertEquals(1, r1.getStats().deletes());
    }

    @Test
    void ttlExpiresAfterConfiguredTicksAndResetsOnPut() {
        for (CachePolicy ttl : List.of(new TtlReference(3, 3), new TtlOptimized(3, 3))) {
            ttl.put("A", 1);                   // tick 1 -> expiresAt 4
            assertEquals(1, ttl.get("A"));     // tick 2 -> hit
            assertEquals(1, ttl.get("A"));     // tick 3 -> hit
            assertNull(ttl.get("A"));          // tick 4 -> expired!
            assertEquals("A", ttl.getLastExpiredKey());
            assertEquals(1, ttl.getStats().expirations());

            ttl.put("B", 2);                   // tick 5 -> expiresAt 8
            ttl.put("B", 22);                  // tick 6 -> refreshed expiresAt 9
            assertEquals(22, ttl.get("B"));    // tick 7 -> still alive
            assertEquals(22, ttl.get("B"));    // tick 8 -> still alive because re-put refreshed TTL
            assertNull(ttl.get("B"));          // tick 9 -> expired
        }
    }
}
