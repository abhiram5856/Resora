package com.resora.cache.model;

import java.util.List;

public record StepRecord(
        int step,
        String operation,
        String key,
        boolean hit,
        String evictedKey,
        String expiredKey,
        List<String> state
) {
    public StepRecord(int step, String key, boolean hit, String evictedKey, List<String> state) {
        this(step, "ACCESS", key, hit, evictedKey, null, state);
    }
}
