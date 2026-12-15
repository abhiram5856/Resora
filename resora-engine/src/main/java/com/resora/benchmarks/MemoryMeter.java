package com.resora.benchmarks;

import com.resora.cache.CachePolicy;
import java.lang.management.ManagementFactory;
import java.lang.ref.Reference;
import java.util.function.IntFunction;

final class MemoryMeter {
    private MemoryMeter() {}

    private static final com.sun.management.ThreadMXBean THREADS = init();

    private static com.sun.management.ThreadMXBean init() {
        java.lang.management.ThreadMXBean bean = ManagementFactory.getThreadMXBean();
        if (bean instanceof com.sun.management.ThreadMXBean t && t.isThreadAllocatedMemorySupported()) {
            t.setThreadAllocatedMemoryEnabled(true);
            return t;
        }
        return null;
    }

    static long allocatedBytes() {
        return THREADS == null ? -1 : THREADS.getThreadAllocatedBytes(Thread.currentThread().getId());
    }

    static long retainedHeapBytes(IntFunction<CachePolicy> factory, int capacity,
                                  String[] requests, int repeats) {
        if (repeats <= 0) return 0L;
        long[] samples = new long[repeats];
        for (int r = 0; r < repeats; r++) {
            settle();
            long before = usedHeap();
            CachePolicy cache = factory.apply(capacity);
            for (String key : requests) {
                if (cache.get(key) == null) cache.put(key, 1);
            }
            settle();
            long after = usedHeap();
            Reference.reachabilityFence(cache);
            samples[r] = Math.max(0, after - before);
        }
        return (long) TimingSummary.median(samples);
    }

    private static void settle() {
        for (int i = 0; i < 3; i++) System.gc();
        try { Thread.sleep(50); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    private static long usedHeap() {
        Runtime rt = Runtime.getRuntime();
        return rt.totalMemory() - rt.freeMemory();
    }
}
