package com.resora.workloads;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

public class RecencyBiasedWorkload extends BaseWorkload {
    private final double repeatProbability;
    private final int window;

    public RecencyBiasedWorkload(int numRequests, int universeSize, long seed,
                                 double repeatProbability, int window) {
        super(numRequests, universeSize, seed);
        if (repeatProbability < 0 || repeatProbability > 1)
            throw new IllegalArgumentException("repeatProbability must be in [0,1]");
        if (window < 1) throw new IllegalArgumentException("window must be >= 1");
        this.repeatProbability = repeatProbability;
        this.window = window;
    }

    @Override public String name() { return "RecencyBiased"; }

    @Override public String description() {
        return "RecencyBiased(requests=" + numRequests + ", universe=" + universeSize
                + ", seed=" + seed + ", p=" + repeatProbability + ", window=" + window + ")";
    }

    @Override
    public List<String> generate() {
        Random rnd = new Random(seed);
        int[] ids = new int[numRequests];
        List<String> out = new ArrayList<>(numRequests);
        for (int i = 0; i < numRequests; i++) {
            if (i > 0 && rnd.nextDouble() < repeatProbability) {
                int back = 1 + rnd.nextInt(Math.min(i, window));
                ids[i] = ids[i - back];
            } else {
                ids[i] = rnd.nextInt(universeSize);
            }
            out.add(key(ids[i]));
        }
        return out;
    }
}
