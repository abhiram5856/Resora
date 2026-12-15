package com.resora.workloads;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class CustomWorkload implements WorkloadGenerator {
    private final List<String> requests;

    public CustomWorkload(List<String> requests) {
        this.requests = List.copyOf(requests);
    }

    public static CustomWorkload fromCommaSeparated(String text) {
        if (text == null || text.isBlank()) return new CustomWorkload(List.of());
        return new CustomWorkload(Arrays.stream(text.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList());
    }

    @Override public String name() { return "Custom"; }
    @Override public String description() { return "Custom(requests=" + requests.size() + ")"; }
    @Override public List<String> generate() { return new ArrayList<>(requests); }
}
