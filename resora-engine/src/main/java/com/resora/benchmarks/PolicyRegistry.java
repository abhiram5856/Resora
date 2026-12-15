package com.resora.benchmarks;

import com.resora.cache.CachePolicy;
import com.resora.cache.optimized.FifoOptimized;
import com.resora.cache.optimized.LfuOptimized;
import com.resora.cache.optimized.LruOptimized;
import com.resora.cache.optimized.MruOptimized;
import com.resora.cache.optimized.RandomOptimized;
import com.resora.cache.optimized.TtlOptimized;
import com.resora.cache.reference.FifoReference;
import com.resora.cache.reference.LfuReference;
import com.resora.cache.reference.LruReference;
import com.resora.cache.reference.MruReference;
import com.resora.cache.reference.TtlReference;
import java.util.List;
import java.util.Locale;
import java.util.function.IntFunction;

public final class PolicyRegistry {
    private PolicyRegistry() {}

    public record Entry(String policy, String implementation, IntFunction<CachePolicy> factory) {}

    /** Core benchmark policies with reference + optimized implementations. */
    public static final List<String> CORE_POLICIES = List.of("FIFO", "LRU", "LFU");

    /** All supported RESORA cache policies. */
    public static final List<String> ALL_POLICIES = List.of("FIFO", "LRU", "LFU", "MRU", "RANDOM", "TTL");

    public static List<Entry> corePairs() {
        return List.of(
                new Entry("FIFO", "reference", FifoReference::new),
                new Entry("FIFO", "optimized", FifoOptimized::new),
                new Entry("LRU", "reference", LruReference::new),
                new Entry("LRU", "optimized", LruOptimized::new),
                new Entry("LFU", "reference", LfuReference::new),
                new Entry("LFU", "optimized", LfuOptimized::new));
    }

    public static List<Entry> deterministicPairs(int ttlTicks) {
        return List.of(
                new Entry("FIFO", "reference", FifoReference::new),
                new Entry("FIFO", "optimized", FifoOptimized::new),
                new Entry("LRU", "reference", LruReference::new),
                new Entry("LRU", "optimized", LruOptimized::new),
                new Entry("LFU", "reference", LfuReference::new),
                new Entry("LFU", "optimized", LfuOptimized::new),
                new Entry("MRU", "reference", MruReference::new),
                new Entry("MRU", "optimized", MruOptimized::new),
                new Entry("TTL", "reference", c -> new TtlReference(c, ttlTicks)),
                new Entry("TTL", "optimized", c -> new TtlOptimized(c, ttlTicks)));
    }

    public static Entry get(String policy, String implementation) {
        String p = policy.toUpperCase(Locale.ROOT);
        String impl = implementation.toLowerCase(Locale.ROOT);
        return new Entry(p, impl, cap -> create(p, impl, cap, 5, 42L));
    }

    public static CachePolicy create(String policy, String implementation, int capacity, int ttlTicks, long seed) {
        String p = policy == null ? "" : policy.trim().toUpperCase(Locale.ROOT);
        String impl = implementation == null ? "optimized" : implementation.trim().toLowerCase(Locale.ROOT);
        int effectiveTtl = ttlTicks > 0 ? ttlTicks : 5;

        return switch (p) {
            case "FIFO" -> "reference".equals(impl) ? new FifoReference(capacity) : new FifoOptimized(capacity);
            case "LRU" -> "reference".equals(impl) ? new LruReference(capacity) : new LruOptimized(capacity);
            case "LFU" -> "reference".equals(impl) ? new LfuReference(capacity) : new LfuOptimized(capacity);
            case "MRU" -> "reference".equals(impl) ? new MruReference(capacity) : new MruOptimized(capacity);
            case "TTL" -> "reference".equals(impl)
                    ? new TtlReference(capacity, effectiveTtl)
                    : new TtlOptimized(capacity, effectiveTtl);
            case "RANDOM" -> {
                if ("reference".equals(impl)) {
                    throw new IllegalArgumentException("RANDOM policy only provides an optimized O(1) implementation");
                }
                yield new RandomOptimized(capacity, seed);
            }
            default -> throw new IllegalArgumentException(
                    "unknown algorithm '" + policy + "' (use FIFO, LRU, LFU, MRU, RANDOM, or TTL)");
        };
    }
}
