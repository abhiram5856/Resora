package com.resora;

import com.resora.cache.CachePolicy;
import com.resora.simulation.CacheOperation;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

final class TestSupport {
    private TestSupport() {}

    static boolean access(CachePolicy c, String key) {
        if (c.get(key) != null) return true;
        c.put(key, key.hashCode());
        return false;
    }

    static List<String> sequence(String kind, int n, long seed) {
        Random rnd = new Random(seed);
        List<Integer> ids = new ArrayList<>(n);
        List<String> out = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            int id = switch (kind) {
                case "uniform" -> rnd.nextInt(60);
                case "skewed" -> rnd.nextInt(rnd.nextInt(60) + 1);
                case "sequential" -> i;
                case "loop" -> i % 12;
                case "recent" -> (i > 0 && rnd.nextInt(10) < 7)
                        ? ids.get(i - 1 - rnd.nextInt(Math.min(i, 5)))
                        : rnd.nextInt(60);
                default -> throw new IllegalArgumentException("unknown kind " + kind);
            };
            ids.add(id);
            out.add("K" + id);
        }
        return out;
    }

    static List<CacheOperation> mixedOperations(int n, int keySpace, long seed) {
        Random rnd = new Random(seed);
        List<CacheOperation> ops = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            String key = "K" + rnd.nextInt(keySpace);
            int roll = rnd.nextInt(10);
            if (roll < 5) ops.add(new CacheOperation("GET", key, null));
            else if (roll < 8) ops.add(new CacheOperation("PUT", key, i));
            else ops.add(new CacheOperation("DELETE", key, null));
        }
        return ops;
    }
}
