package com.resora.cache.optimized;

import com.resora.cache.BaseCache;
import com.resora.cache.optimized.DoublyLinkedList.Node;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * O(1) amortized TTL + LRU cache using HashMap, sentinel DoublyLinkedList (LRU order),
 * and insertion-ordered LinkedHashMap (monotonically increasing expiry tick order).
 */
public class TtlOptimized extends BaseCache {
    private final int ttlTicks;
    private final Map<String, Node> map = new HashMap<>();
    private final DoublyLinkedList lruList = new DoublyLinkedList();
    private final LinkedHashMap<String, Node> expiryOrder = new LinkedHashMap<>();
    private long tick = 0;

    public TtlOptimized(int capacity) { this(capacity, 5); }

    public TtlOptimized(int capacity, int ttlTicks) {
        super("TTL", capacity);
        if (ttlTicks < 1) throw new IllegalArgumentException("ttlTicks must be >= 1");
        this.ttlTicks = ttlTicks;
    }

    public int ttlTicks() { return ttlTicks; }

    private void purgeExpired() {
        lastExpiredKey = null;
        Iterator<Map.Entry<String, Node>> it = expiryOrder.entrySet().iterator();
        while (it.hasNext()) {
            Node n = it.next().getValue();
            if (tick >= n.expiresAtTick) {
                it.remove();
                map.remove(n.key);
                lruList.remove(n);
                expirations++;
                lastExpiredKey = n.key;
            } else {
                break;
            }
        }
    }

    @Override
    public Integer get(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        tick++;
        purgeExpired();
        Node n = map.get(key);
        if (n == null) { misses++; return null; }
        hits++;
        lruList.moveToLast(n);
        return n.value;
    }

    @Override
    public void put(String key, Integer value) {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(value, "value must not be null");
        lastEvictedKey = null;
        tick++;
        purgeExpired();
        Node n = map.get(key);
        if (n != null) {
            n.value = value;
            n.expiresAtTick = tick + ttlTicks;
            lruList.moveToLast(n);
            expiryOrder.remove(key);
            expiryOrder.put(key, n);
            return;
        }
        if (capacity == 0) return;
        if (map.size() == capacity) {
            Node victim = lruList.removeFirst();
            map.remove(victim.key);
            expiryOrder.remove(victim.key);
            lastEvictedKey = victim.key;
            evictions++;
        }
        Node fresh = new Node(key, value);
        fresh.expiresAtTick = tick + ttlTicks;
        lruList.addLast(fresh);
        map.put(key, fresh);
        expiryOrder.put(key, fresh);
    }

    @Override
    public boolean delete(String key) {
        Objects.requireNonNull(key, "key must not be null");
        lastEvictedKey = null;
        tick++;
        purgeExpired();
        Node n = map.remove(key);
        if (n == null) return false;
        lruList.remove(n);
        expiryOrder.remove(key);
        deletes++;
        return true;
    }

    @Override
    public void reset() {
        map.clear();
        lruList.clear();
        expiryOrder.clear();
        tick = 0;
        resetCounters();
    }

    @Override public List<String> getCacheState() { return lruList.keys(); }
}
