package com.resora.cache.reference;

import com.resora.cache.BaseCache;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedList;
import java.util.List;
import java.util.Objects;

public class MruReference extends BaseCache {
    private static class Entry {
        final String key;
        Integer value;
        Entry(String key, Integer value) { this.key = key; this.value = value; }
    }

    private final LinkedList<Entry> entries = new LinkedList<>(); // tail = MRU (next eviction victim)

    public MruReference(int capacity) { super("MRU", capacity); }

    @Override
    public Integer get(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        for (Iterator<Entry> it = entries.iterator(); it.hasNext(); ) {
            Entry e = it.next();
            if (e.key.equals(key)) {
                it.remove();
                entries.addLast(e);
                hits++;
                return e.value;
            }
        }
        misses++;
        return null;
    }

    @Override
    public void put(String key, Integer value) {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(value, "value must not be null");
        lastEvictedKey = null;
        for (Iterator<Entry> it = entries.iterator(); it.hasNext(); ) {
            Entry e = it.next();
            if (e.key.equals(key)) {
                e.value = value;
                it.remove();
                entries.addLast(e);
                return;
            }
        }
        if (capacity == 0) return;
        if (entries.size() == capacity) {
            lastEvictedKey = entries.removeLast().key;
            evictions++;
        }
        entries.addLast(new Entry(key, value));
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

    @Override public void reset() { entries.clear(); resetCounters(); }

    @Override
    public List<String> getCacheState() {
        List<String> keys = new ArrayList<>(entries.size());
        for (Entry e : entries) keys.add(e.key);
        Collections.reverse(keys); // MRU first -> state[0] is next eviction victim
        return keys;
    }
}
