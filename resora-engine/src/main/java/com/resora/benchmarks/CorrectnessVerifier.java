package com.resora.benchmarks;

import com.resora.cache.CachePolicy;
import com.resora.simulation.CacheOperation;
import java.util.List;
import java.util.Objects;

public final class CorrectnessVerifier {
    private CorrectnessVerifier() {}

    private static boolean access(CachePolicy c, String key) {
        if (c.get(key) != null) return true;
        c.put(key, 1);
        return false;
    }

    public static void verify(CachePolicy reference, CachePolicy optimized, String[] requests, int length) {
        reference.reset();
        optimized.reset();
        for (int i = 0; i < length; i++) {
            String key = requests[i];
            boolean refHit = access(reference, key);
            boolean optHit = access(optimized, key);
            if (refHit != optHit) {
                fail(reference, i, key, "hit/miss differs (reference=" + refHit + ", optimized=" + optHit + ")");
            }
            if (!Objects.equals(reference.getLastEvictedKey(), optimized.getLastEvictedKey())) {
                fail(reference, i, key, "evicted key differs (ref=" + reference.getLastEvictedKey()
                        + ", opt=" + optimized.getLastEvictedKey() + ")");
            }
            if (!Objects.equals(reference.getLastExpiredKey(), optimized.getLastExpiredKey())) {
                fail(reference, i, key, "expired key differs");
            }
            if ((i % 1000 == 0 || i == length - 1) && !reference.getCacheState().equals(optimized.getCacheState())) {
                fail(reference, i, key, "cache state differs: ref=" + reference.getCacheState()
                        + " vs opt=" + optimized.getCacheState());
            }
        }
        if (!reference.getStats().equals(optimized.getStats())) {
            throw new IllegalStateException(reference.name() + ": final statistics differ: ref="
                    + reference.getStats() + " vs opt=" + optimized.getStats());
        }
    }

    public static void verifyOperations(CachePolicy reference, CachePolicy optimized, List<CacheOperation> operations) {
        reference.reset();
        optimized.reset();
        for (int i = 0; i < operations.size(); i++) {
            CacheOperation op = operations.get(i);
            String kind = op.op().toUpperCase();
            switch (kind) {
                case "GET" -> {
                    Integer r = reference.get(op.key());
                    Integer o = optimized.get(op.key());
                    if (!Objects.equals(r, o)) fail(reference, i, op.key(), "GET value differs");
                }
                case "PUT" -> {
                    int val = op.value() == null ? 1 : op.value();
                    reference.put(op.key(), val);
                    optimized.put(op.key(), val);
                }
                case "DELETE" -> {
                    boolean r = reference.delete(op.key());
                    boolean o = optimized.delete(op.key());
                    if (r != o) fail(reference, i, op.key(), "DELETE result differs");
                }
                default -> {
                    boolean r = access(reference, op.key());
                    boolean o = access(optimized, op.key());
                    if (r != o) fail(reference, i, op.key(), "ACCESS hit/miss differs");
                }
            }
            if (!Objects.equals(reference.getLastEvictedKey(), optimized.getLastEvictedKey())) {
                fail(reference, i, op.key(), "evicted key differs");
            }
            if (!Objects.equals(reference.getLastExpiredKey(), optimized.getLastExpiredKey())) {
                fail(reference, i, op.key(), "expired key differs");
            }
            if (!reference.getCacheState().equals(optimized.getCacheState())) {
                fail(reference, i, op.key(), "state differs: ref=" + reference.getCacheState()
                        + " vs opt=" + optimized.getCacheState());
            }
        }
        if (!reference.getStats().equals(optimized.getStats())) {
            throw new IllegalStateException(reference.name() + ": final statistics differ after mixed ops");
        }
    }

    private static void fail(CachePolicy c, int step, String key, String why) {
        throw new IllegalStateException(c.name() + " reference and optimized disagree at step "
                + step + " (key " + key + "): " + why);
    }
}
