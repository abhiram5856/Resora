package com.resora.cache.reference;

import com.resora.cache.BaseCache;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedList;
import java.util.List;
import java.util.Objects;

public class LfuReference extends BaseCache {
    private static class Entry {
        final String key;
        Integer value;
        int freq = 1;
        long lastUsed;
        Entry(String key, Integer value) { this.key = key; this.value = value; }
    }

    private final LinkedList<Entry> entries = new LinkedList<>();
    private long clock = 0;

    public LfuReference(int capacity) { super("LFU", capacity); }

    private Entry find(String key) {
        for (Entry e : entries) if (e.key.equals(key)) return e;
        return null;
    }

    @Override
    public Integer get(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        Entry e = find(key);
        if (e == null) { misses++; return null; }
        hits++;
        e.freq++;
        e.lastUsed = ++clock;
        return e.value;
    }

    @Override
    public void put(String key, Integer value) {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(value, "value must not be null");
        lastEvictedKey = null;
        Entry e = find(key);
        if (e != null) {
            e.value = value;
            e.freq++;
            e.lastUsed = ++clock;
            return;
        }
        if (capacity == 0) return;
        if (entries.size() == capacity) {
            Entry victim = entries.getFirst();
            for (Entry c : entries) {
                if (c.freq < victim.freq
                        || (c.freq == victim.freq && c.lastUsed < victim.lastUsed)) {
                    victim = c;
                }
            }
            entries.remove(victim);
            lastEvictedKey = victim.key;
            evictions++;
        }
        Entry fresh = new Entry(key, value);
        fresh.lastUsed = ++clock;
        entries.addLast(fresh);
    }

    @Override
    public boolean delete(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        for (Iterator<Entry> it = entries.iterator(); it.hasNext(); ) {
            if (it.next().key.equals(key)) {
                it.remove();
                deletes++;
                return true;
            }
        }
        return false;
    }

    @Override public void reset() { entries.clear(); clock = 0; resetCounters(); }

    @Override
    public List<String> getCacheState() {
        List<Entry> sorted = new ArrayList<>(entries);
        sorted.sort(Comparator.comparingInt((Entry e) -> e.freq)
                .thenComparingLong(e -> e.lastUsed));
        List<String> keys = new ArrayList<>(sorted.size());
        for (Entry e : sorted) keys.add(e.key);
        return keys;
    }
}
