package com.resora;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.resora.cli.Main;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CliTest {
    private static JsonObject call(String json, int expectedExit) {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int exit = Main.run(new ByteArrayInputStream(json.getBytes(StandardCharsets.UTF_8)),
                new PrintStream(buf, true, StandardCharsets.UTF_8));
        assertEquals(expectedExit, exit, buf.toString(StandardCharsets.UTF_8));
        return JsonParser.parseString(buf.toString(StandardCharsets.UTF_8)).getAsJsonObject();
    }

    private static final String SEQ = "[\"A\",\"B\",\"C\",\"A\",\"D\",\"B\"]";

    @Test
    void simulateIncludesTimingAndMemoryEstimate() {
        JsonObject r = call("{\"command\":\"simulate\",\"algorithm\":\"LRU\",\"capacity\":3,\"requests\":" + SEQ + "}", 0);
        assertTrue(r.get("ok").getAsBoolean());
        JsonObject stats = r.getAsJsonObject("stats");
        assertEquals(1, stats.get("hits").getAsInt());
        assertEquals(5, stats.get("misses").getAsInt());
        assertEquals(2, stats.get("evictions").getAsInt());
        assertTrue(r.get("avgLatencyNs").getAsDouble() >= 0);
        assertTrue(r.get("throughputOpsPerSec").getAsDouble() > 0);
        assertTrue(r.getAsJsonObject("memoryEstimate").get("estimatedBytes").getAsLong() > 0);
        assertEquals(6, r.getAsJsonArray("steps").size());
    }

    @Test
    void explicitOperationsSupportGetPutDelete() {
        String ops = "[{\"op\":\"PUT\",\"key\":\"A\",\"value\":10},{\"op\":\"GET\",\"key\":\"A\"},"
                + "{\"op\":\"DELETE\",\"key\":\"A\"},{\"op\":\"GET\",\"key\":\"A\"}]";
        JsonObject r = call("{\"command\":\"simulate\",\"algorithm\":\"LFU\",\"capacity\":2,\"operations\":" + ops + "}", 0);
        assertTrue(r.get("ok").getAsBoolean());
        JsonObject stats = r.getAsJsonObject("stats");
        assertEquals(1, stats.get("hits").getAsInt());
        assertEquals(1, stats.get("misses").getAsInt());
        assertEquals(1, stats.get("deletes").getAsInt());
        JsonArray steps = r.getAsJsonArray("steps");
        assertEquals(4, steps.size());
        assertEquals("DELETE", steps.get(2).getAsJsonObject().get("operation").getAsString());
        assertEquals("[]", steps.get(3).getAsJsonObject().get("state").toString());
    }

    @Test
    void compareSupportsExtendedPolicies() {
        JsonObject r = call("{\"command\":\"compare\",\"capacity\":3,\"algorithms\":[\"FIFO\",\"LRU\",\"LFU\",\"MRU\",\"RANDOM\",\"TTL\"],\"requests\":" + SEQ + "}", 0);
        assertEquals(6, r.getAsJsonArray("results").size());
    }

    @Test
    void optimizeCapacityCommandReturnsCurveAndRecommendation() {
        JsonObject r = call("{\"command\":\"optimize_capacity\",\"capacities\":[1,2,3],\"algorithms\":[\"LRU\",\"LFU\"],\"requests\":" + SEQ + "}", 0);
        assertTrue(r.get("ok").getAsBoolean());
        assertEquals(6, r.getAsJsonArray("points").size());
        assertEquals(2, r.getAsJsonArray("diminishingSummary").size());
        assertTrue(r.getAsJsonObject("recommendation").has("reason"));
    }

    @Test
    void badRequestsReturnExitOne() {
        String[] bad = {
                "{\"command\":\"explode\"}",
                "{\"command\":\"simulate\",\"algorithm\":\"UNKNOWN\",\"capacity\":3,\"requests\":[\"A\"]}",
                "{\"command\":\"simulate\",\"algorithm\":\"LRU\",\"capacity\":-1,\"requests\":[\"A\"]}",
                "{\"command\":\"simulate\",\"algorithm\":\"RANDOM\",\"implementation\":\"reference\",\"capacity\":2,\"requests\":[\"A\"]}",
                "{not json",
                "   "
        };
        for (String json : bad) {
            JsonObject r = call(json, 1);
            assertFalse(r.get("ok").getAsBoolean(), json);
            assertFalse(r.get("error").getAsString().isEmpty(), json);
        }
    }
}
