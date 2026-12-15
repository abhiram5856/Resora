package com.resora.benchmarks;

import java.util.Arrays;

public record TimingSummary(double medianNs, double meanNs, double minNs,
                            double maxNs, double stdDevNs) {

    public double cvPercent() { return meanNs == 0 ? 0 : 100.0 * stdDevNs / meanNs; }

    public static double median(long[] samples) {
        if (samples.length == 0) return 0.0;
        long[] s = samples.clone();
        Arrays.sort(s);
        int n = s.length;
        return (n % 2 == 1) ? s[n / 2] : (s[n / 2 - 1] + s[n / 2]) / 2.0;
    }

    public static TimingSummary of(long[] samples) {
        long[] s = samples.clone();
        Arrays.sort(s);
        int n = s.length;
        double sum = 0;
        for (long v : s) sum += v;
        double mean = sum / n;
        double sq = 0;
        for (long v : s) sq += (v - mean) * (v - mean);
        double sd = n > 1 ? Math.sqrt(sq / (n - 1)) : 0;
        return new TimingSummary(median(s), mean, s[0], s[n - 1], sd);
    }
}
