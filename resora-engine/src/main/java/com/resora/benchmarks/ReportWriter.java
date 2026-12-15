package com.resora.benchmarks;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

public final class ReportWriter {
    private ReportWriter() {}

    private static final List<String> COLUMNS = List.of(
            "dataset", "workload", "requests", "capacity", "policy", "implementation",
            "warmupRuns", "measuredRuns", "medianNs", "meanNs", "minNs", "maxNs", "stdDevNs",
            "cvPercent", "avgLatencyNs", "throughputOpsPerSec", "retainedHeapBytes",
            "allocatedBytesPerRun", "hits", "misses", "evictions", "hitRatio");

    private static List<Object> row(BenchmarkResult r) {
        TimingSummary t = r.timing();
        return List.<Object>of(r.dataset(), r.workload(), r.requests(), r.capacity(),
                r.policy(), r.implementation(), r.warmupRuns(), r.measuredRuns(),
                t.medianNs(), t.meanNs(), t.minNs(), t.maxNs(), t.stdDevNs(), t.cvPercent(),
                r.avgLatencyNs(), r.throughputOpsPerSec(), r.retainedHeapBytes(),
                r.allocatedBytesPerRun(), r.hits(), r.misses(), r.evictions(), r.hitRatio());
    }

    public static Map<String, Object> toMap(BenchmarkResult r) {
        Map<String, Object> m = new LinkedHashMap<>();
        List<Object> values = row(r);
        for (int i = 0; i < COLUMNS.size(); i++) m.put(COLUMNS.get(i), values.get(i));
        return m;
    }

    public static void writeCsv(List<BenchmarkResult> results, Path file) throws IOException {
        StringBuilder sb = new StringBuilder(String.join(",", COLUMNS)).append('\n');
        for (BenchmarkResult r : results) {
            sb.append(row(r).stream().map(ReportWriter::csvField).collect(Collectors.joining(",")))
              .append('\n');
        }
        write(file, sb.toString());
    }

    public static void writeJson(List<BenchmarkResult> results, BenchmarkConfig cfg, Path file)
            throws IOException {
        StringBuilder sb = new StringBuilder("{\n  \"tool\": \"RESORA Cache Engine benchmark\",\n");
        sb.append("  \"environment\": {");
        sb.append(environment().entrySet().stream()
                .map(e -> jsonString(e.getKey()) + ": " + jsonString(e.getValue()))
                .collect(Collectors.joining(", "))).append("},\n");
        sb.append("  \"config\": {\"warmupRuns\": ").append(cfg.warmupRuns())
          .append(", \"measuredRuns\": ").append(cfg.measuredRuns())
          .append(", \"memoryRuns\": ").append(cfg.memoryRuns())
          .append(", \"capacity\": ").append(cfg.capacity())
          .append(", \"universeSize\": ").append(cfg.universeSize()).append("},\n");
        sb.append("  \"results\": [\n");
        for (int i = 0; i < results.size(); i++) {
            List<Object> values = row(results.get(i));
            sb.append("    {");
            for (int c = 0; c < COLUMNS.size(); c++) {
                if (c > 0) sb.append(", ");
                sb.append(jsonString(COLUMNS.get(c))).append(": ").append(jsonValue(values.get(c)));
            }
            sb.append("}").append(i < results.size() - 1 ? "," : "").append('\n');
        }
        sb.append("  ]\n}\n");
        write(file, sb.toString());
    }

    private static Map<String, String> environment() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("javaVersion", System.getProperty("java.version"));
        m.put("jvm", System.getProperty("java.vm.name"));
        m.put("os", System.getProperty("os.name") + " " + System.getProperty("os.arch"));
        m.put("cpuCores", String.valueOf(Runtime.getRuntime().availableProcessors()));
        m.put("maxHeapMB", String.valueOf(Runtime.getRuntime().maxMemory() / (1024 * 1024)));
        m.put("gc", ManagementFactory.getGarbageCollectorMXBeans().stream()
                .map(b -> b.getName()).collect(Collectors.joining(" + ")));
        m.put("generatedAt", Instant.now().toString());
        return m;
    }

    private static void write(Path file, String text) throws IOException {
        if (file.getParent() != null) Files.createDirectories(file.getParent());
        Files.writeString(file, text);
    }

    private static String number(double d) { return String.format(Locale.ROOT, "%.6f", d); }

    private static String csvField(Object v) {
        String s = v instanceof Double d ? (Double.isFinite(d) ? number(d) : "") : String.valueOf(v);
        if (s.contains(",") || s.contains("\"") || s.contains("\n"))
            return "\"" + s.replace("\"", "\"\"") + "\"";
        return s;
    }

    private static String jsonValue(Object v) {
        if (v instanceof String s) return jsonString(s);
        if (v instanceof Double d) return Double.isFinite(d) ? number(d) : "null";
        return String.valueOf(v);
    }

    private static String jsonString(String s) {
        StringBuilder sb = new StringBuilder("\"");
        for (char ch : s.toCharArray()) {
            switch (ch) {
                case '"':  sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                default:
                    if (ch < 0x20) sb.append(String.format("\\u%04x", (int) ch));
                    else sb.append(ch);
            }
        }
        return sb.append('"').toString();
    }
}
