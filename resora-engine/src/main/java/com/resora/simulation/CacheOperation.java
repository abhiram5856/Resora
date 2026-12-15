package com.resora.simulation;

public record CacheOperation(String op, String key, Integer value) {
    public static CacheOperation access(String key) {
        return new CacheOperation("ACCESS", key, 1);
    }
}
