package com.resora.cache.optimized;

import com.resora.cache.BaseCache;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

public class FifoOptimized extends BaseCache {
    private final Map<String, Integer> map = new HashMap<>();
    private final Deque<String> queue = new LinkedList<>();

    public FifoOptimized(int capacity) { super("FIFO", capacity); }

    @Override
    public Integer get(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        Integer v = map.get(key);
        if (v == null) { misses++; return null; }
        hits++;
        return v;
    }

    @Override
    public void put(String key, Integer value) {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(value, "value must not be null");
        lastEvictedKey = null;
        if (map.containsKey(key)) { map.put(key, value); return; }
        if (capacity == 0) return;
        if (map.size() == capacity) {
            String oldest = queue.pollFirst();
            map.remove(oldest);
            lastEvictedKey = oldest;
            evictions++;
        }
        map.put(key, value);
        queue.addLast(key);
    }

    @Override
    public boolean delete(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        if (map.remove(key) != null) {
            queue.remove(key);
            deletes++;
            return true;
        }
        return false;
    }

    @Override public void reset() { map.clear(); queue.clear(); resetCounters(); }

    @Override public List<String> getCacheState() { return new ArrayList<>(queue); }
}
