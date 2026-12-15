package com.resora.workloads;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

public class UniformWorkload extends BaseWorkload {
    public UniformWorkload(int numRequests, int universeSize, long seed) {
        super(numRequests, universeSize, seed);
    }

    @Override public String name() { return "Uniform"; }

    @Override public String description() {
        return "Uniform(requests=" + numRequests + ", universe=" + universeSize + ", seed=" + seed + ")";
    }

    @Override
    public List<String> generate() {
        Random rnd = new Random(seed);
        List<String> out = new ArrayList<>(numRequests);
        for (int i = 0; i < numRequests; i++) out.add(key(rnd.nextInt(universeSize)));
        return out;
    }
}
