package com.resora.simulation;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Analytical cache memory footprint estimator with explicit, transparent byte assumptions.
 * Complements MemoryMeter (actual JVM heap measurements in benchmarks) for interactive simulations.
 */
public final class MemoryModel {
    public static final int DEFAULT_ENTRY_SIZE_BYTES = 128;

    private MemoryModel() {}

    public record Estimate(
            long estimatedBytes,
            int capacitySlots,
            int activeEntries,
            int entryPayloadBytes,
            int structuralOverheadPerSlotBytes,
            int fixedStructureBytes,
            String assumptions
    ) {}

    public static int structuralOverheadPerSlot(String algorithm, String implementation) {
        String impl = implementation == null ? "optimized" : implementation.toLowerCase();
        String algo = algorithm == null ? "LRU" : algorithm.toUpperCase();
        if ("reference".equals(impl)) {
            return switch (algo) {
                case "LFU" -> 48; // LinkedList node + freq + lastUsed
                case "TTL" -> 48; // LinkedList node + expiresAtTick
                default -> 40;    // LinkedList$Node (24B) + Entry (16B)
            };
        }
        return switch (algo) {
            case "FIFO" -> 56;    // HashMap$Node (32B) + LinkedList$Node (24B)
            case "LRU", "MRU" -> 64; // HashMap$Node (32B) + DLL Node (32B)
            case "LFU" -> 96;     // HashMap$Node (32B) + Entry (24B) + LinkedHashSet entry/bucket (~40B avg)
            case "TTL" -> 88;     // HashMap$Node (32B) + DLL Node (32B) + LinkedHashMap$Entry (~24B)
            case "RANDOM" -> 48;  // HashMap$Node (32B) + ArrayList refs/Integer box (16B)
            default -> 64;
        };
    }

    public static Estimate estimate(String algorithm, String implementation, int capacity,
                                    int activeEntries, int entryPayloadBytes) {
        int payload = entryPayloadBytes > 0 ? entryPayloadBytes : DEFAULT_ENTRY_SIZE_BYTES;
        int overhead = structuralOverheadPerSlot(algorithm, implementation);
        int fixed = 96; // container object + backing array header baseline
        long effectiveEntries = Math.max(0, activeEntries);
        long bytes = capacity == 0 ? fixed : fixed + (effectiveEntries * (long) (payload + overhead));
        String assumptions = String.format(
                "Analytical model (64-bit JVM compressed OOPs): %d B payload/key + %d B %s/%s node overhead/entry + %d B base container. Not a live JVM GC measurement.",
                payload, overhead, algorithm.toUpperCase(), implementation.toLowerCase(), fixed);
        return new Estimate(bytes, capacity, activeEntries, payload, overhead, fixed, assumptions);
    }

    public static Map<String, Object> toMap(Estimate e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("estimatedBytes", e.estimatedBytes());
        m.put("capacitySlots", e.capacitySlots());
        m.put("activeEntries", e.activeEntries());
        m.put("entryPayloadBytes", e.entryPayloadBytes());
        m.put("structuralOverheadPerSlotBytes", e.structuralOverheadPerSlotBytes());
        m.put("fixedStructureBytes", e.fixedStructureBytes());
        m.put("assumptions", e.assumptions());
        return m;
    }
}
