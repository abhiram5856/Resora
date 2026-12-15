package com.resora.workloads;

import java.util.ArrayList;
import java.util.List;

public class SequentialWorkload extends BaseWorkload {
    public SequentialWorkload(int numRequests, int universeSize) {
        super(numRequests, universeSize, 0);
    }

    @Override public String name() { return "Sequential"; }

    @Override public String description() {
        return "Sequential(requests=" + numRequests + ", universe=" + universeSize + ")";
    }

    @Override
    public List<String> generate() {
        List<String> out = new ArrayList<>(numRequests);
        for (int i = 0; i < numRequests; i++) out.add(key(i % universeSize));
        return out;
    }
}
