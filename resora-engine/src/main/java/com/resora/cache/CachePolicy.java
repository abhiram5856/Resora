package com.resora.cache;

import com.resora.cache.model.CacheStats;
import java.util.List;

public interface CachePolicy {
    String name();
    int capacity();
    Integer get(String key);
    void put(String key, Integer value);
    boolean delete(String key);
    void reset();
    CacheStats getStats();
    List<String> getCacheState();
    String getLastEvictedKey();
    default String getLastExpiredKey() {
        return null;
    }
}
