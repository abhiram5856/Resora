package com.resora.cache.optimized;

import com.resora.cache.BaseCache;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;

/**
 * O(1) Random Replacement cache using HashMap index table + swap-with-last ArrayLists.
 * Seeded deterministically so experiments and comparisons are reproducible.
 */
public class RandomOptimized extends BaseCache {
    private final long seed;
    private Random rng;
    private final Map<String, Integer> indexMap = new HashMap<>();
    private final List<String> keys = new ArrayList<>();
    private final List<Integer> values = new ArrayList<>();

    public RandomOptimized(int capacity) { this(capacity, 42L); }

    public RandomOptimized(int capacity, long seed) {
        super("RANDOM", capacity);
        this.seed = seed;
        this.rng = new Random(seed);
    }

    @Override
    public Integer get(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        Integer idx = indexMap.get(key);
        if (idx == null) { misses++; return null; }
        hits++;
        return values.get(idx);
    }

    @Override
    public void put(String key, Integer value) {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(value, "value must not be null");
        lastEvictedKey = null;
        Integer existingIdx = indexMap.get(key);
        if (existingIdx != null) {
            values.set(existingIdx, value);
            return;
        }
        if (capacity == 0) return;
        if (keys.size() == capacity) {
            int victimIdx = rng.nextInt(capacity);
            lastEvictedKey = keys.get(victimIdx);
            removeAt(victimIdx);
            evictions++;
        }
        int newIdx = keys.size();
        keys.add(key);
        values.add(value);
        indexMap.put(key, newIdx);
    }

    @Override
    public boolean delete(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        Integer idx = indexMap.get(key);
        if (idx == null) return false;
        removeAt(idx);
        deletes++;
        return true;
    }

    private void removeAt(int idx) {
        int last = keys.size() - 1;
        String removedKey = keys.get(idx);
        if (idx != last) {
            String movedKey = keys.get(last);
            keys.set(idx, movedKey);
            values.set(idx, values.get(last));
            indexMap.put(movedKey, idx);
        }
        keys.remove(last);
        values.remove(last);
        indexMap.remove(removedKey);
    }

    @Override
    public void reset() {
        indexMap.clear();
        keys.clear();
        values.clear();
        rng = new Random(seed);
        resetCounters();
    }

    @Override
    public List<String> getCacheState() {
        return new ArrayList<>(keys);
    }
}
