package com.resora.workloads;

import java.util.List;

public interface WorkloadGenerator {
    String name();
    String description();
    List<String> generate();
}
