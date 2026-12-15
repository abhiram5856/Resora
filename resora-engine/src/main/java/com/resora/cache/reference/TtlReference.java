package com.resora.cache.reference;

import com.resora.cache.BaseCache;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedList;
import java.util.List;
import java.util.Objects;

/**
 * Deterministic tick-based TTL + LRU reference cache (O(n) scan).
 * Each operation advances logical clock by 1 tick; entries expire when currentTick >= expiresAtTick.
 */
public class TtlReference extends BaseCache {
    private static class Entry {
        final String key;
        Integer value;
        long expiresAtTick;
        Entry(String key, Integer value, long expiresAtTick) {
            this.key = key;
            this.value = value;
            this.expiresAtTick = expiresAtTick;
        }
    }

    private final int ttlTicks;
    private final LinkedList<Entry> entries = new LinkedList<>(); // head = LRU
    private long tick = 0;

    public TtlReference(int capacity) { this(capacity, 5); }

    public TtlReference(int capacity, int ttlTicks) {
        super("TTL", capacity);
        if (ttlTicks < 1) throw new IllegalArgumentException("ttlTicks must be >= 1");
        this.ttlTicks = ttlTicks;
    }

    public int ttlTicks() { return ttlTicks; }

    private void purgeExpired() {
        lastExpiredKey = null;
        for (Iterator<Entry> it = entries.iterator(); it.hasNext(); ) {
            Entry e = it.next();
            if (tick >= e.expiresAtTick) {
                it.remove();
                expirations++;
                lastExpiredKey = e.key;
            }
        }
    }

    @Override
    public Integer get(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        tick++;
        purgeExpired();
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
        tick++;
        purgeExpired();
        for (Iterator<Entry> it = entries.iterator(); it.hasNext(); ) {
            Entry e = it.next();
            if (e.key.equals(key)) {
                e.value = value;
                e.expiresAtTick = tick + ttlTicks;
                it.remove();
                entries.addLast(e);
                return;
            }
        }
        if (capacity == 0) return;
        if (entries.size() == capacity) {
            lastEvictedKey = entries.removeFirst().key;
            evictions++;
        }
        entries.addLast(new Entry(key, value, tick + ttlTicks));
    }

    @Override
    public boolean delete(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        tick++;
        purgeExpired();
        for (Iterator<Entry> it = entries.iterator(); it.hasNext(); ) {
            if (it.next().key.equals(key)) {
                it.remove();
                deletes++;
                return true;
            }
        }
        return false;
    }

    @Override
    public void reset() {
        entries.clear();
        tick = 0;
        resetCounters();
    }

    @Override
    public List<String> getCacheState() {
        List<String> keys = new ArrayList<>(entries.size());
        for (Entry e : entries) keys.add(e.key);
        return keys;
    }
}
