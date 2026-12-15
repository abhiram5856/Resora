package com.resora.cli;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonParseException;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

public class Main {
    public static void main(String[] args) {
        PrintStream out = new PrintStream(new FileOutputStream(FileDescriptor.out), false, StandardCharsets.UTF_8);
        System.exit(run(System.in, out));
    }

    public static int run(InputStream in, PrintStream out) {
        Gson gson = new GsonBuilder().serializeNulls().create();
        Map<String, Object> response = new LinkedHashMap<>();
        int exit = 0;
        try {
            String input = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            if (input.isBlank()) throw new IllegalArgumentException("empty input: send one JSON request on stdin");
            Request request = gson.fromJson(input, Request.class);
            if (request == null) throw new IllegalArgumentException("request must be a JSON object");
            Map<String, Object> body = new CommandHandler().handle(request);
            response.put("ok", true);
            response.putAll(body);
        } catch (JsonParseException e) {
            response.put("ok", false);
            response.put("error", "invalid JSON: " + e.getMessage());
            exit = 1;
        } catch (IllegalArgumentException e) {
            response.put("ok", false);
            response.put("error", e.getMessage());
            exit = 1;
        } catch (Exception e) {
            response.put("ok", false);
            response.put("error", "internal error: " + e);
            exit = 2;
            e.printStackTrace(System.err);
        }
        out.println(gson.toJson(response));
        out.flush();
        return exit;
    }
}
