package com.resora.cache.optimized;

import com.resora.cache.BaseCache;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * O(1) average LFU implementation using HashMap, frequency buckets, and LinkedHashSet
 * for deterministic least-recently-used tie-breaking within equal-frequency buckets.
 */
public class LfuOptimized extends BaseCache {
    private static final class Entry {
        final String key;
        Integer value;
        int freq = 1;

        Entry(String key, Integer value) {
            this.key = key;
            this.value = value;
        }
    }

    private final Map<String, Entry> map = new HashMap<>();
    private final Map<Integer, LinkedHashSet<String>> buckets = new HashMap<>();
    private int minFreq = 0;

    public LfuOptimized(int capacity) { super("LFU", capacity); }

    @Override
    public Integer get(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        Entry e = map.get(key);
        if (e == null) { misses++; return null; }
        hits++;
        touch(e);
        return e.value;
    }

    @Override
    public void put(String key, Integer value) {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(value, "value must not be null");
        lastEvictedKey = null;
        Entry e = map.get(key);
        if (e != null) {
            e.value = value;
            touch(e);
            return;
        }
        if (capacity == 0) return;
        if (map.size() == capacity) evict();
        Entry fresh = new Entry(key, value);
        map.put(key, fresh);
        buckets.computeIfAbsent(1, f -> new LinkedHashSet<>()).add(key);
        minFreq = 1;
    }

    @Override
    public boolean delete(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        Entry e = map.remove(key);
        if (e == null) return false;
        LinkedHashSet<String> bucket = buckets.get(e.freq);
        bucket.remove(key);
        if (bucket.isEmpty()) {
            buckets.remove(e.freq);
            if (minFreq == e.freq) {
                minFreq = buckets.isEmpty() ? 0 : Collections.min(buckets.keySet());
            }
        }
        deletes++;
        return true;
    }

    private void touch(Entry e) {
        LinkedHashSet<String> old = buckets.get(e.freq);
        old.remove(e.key);
        if (old.isEmpty()) {
            buckets.remove(e.freq);
            if (minFreq == e.freq) minFreq++;
        }
        e.freq++;
        buckets.computeIfAbsent(e.freq, f -> new LinkedHashSet<>()).add(e.key);
    }

    private void evict() {
        LinkedHashSet<String> bucket = buckets.get(minFreq);
        String victimKey = bucket.iterator().next(); // oldest in lowest-freq bucket (LRU tie-break)
        bucket.remove(victimKey);
        if (bucket.isEmpty()) buckets.remove(minFreq);
        map.remove(victimKey);
        lastEvictedKey = victimKey;
        evictions++;
    }

    @Override
    public void reset() {
        map.clear();
        buckets.clear();
        minFreq = 0;
        resetCounters();
    }

    @Override
    public List<String> getCacheState() {
        List<Integer> freqs = new ArrayList<>(buckets.keySet());
        Collections.sort(freqs);
        List<String> keys = new ArrayList<>(map.size());
        for (int f : freqs) keys.addAll(buckets.get(f));
        return keys;
    }
}
