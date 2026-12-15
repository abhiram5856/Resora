# CacheX JMH Microbenchmark Cross-Check

Optional [OpenJDK JMH](https://github.com/openjdk/jmh) module providing forked JIT microbenchmarks and `-prof gc` allocation-rate verification for `cachex-algorithms`.

## Build & Run

1. Install `cachex-algorithms` into the local Maven repository:
   ```bash
   cd ../cachex-algorithms
   mvn install -DskipTests
   ```
2. Package the JMH uber-jar (`target/benchmarks.jar`):
   ```bash
   cd ../cachex-jmh
   mvn package
   ```
3. Run with GC allocation profiler (`-prof gc`):
   ```bash
   java -Xms1g -Xmx1g -jar target/benchmarks.jar -prof gc -rf json -rff results/jmh-results.json
   ```

## Cross-Check Results (`Zipfian`, 10k requests, `cap=100`, `Fork(1)`, 3 warmup / 5 measured)

Comparing forked JMH (`-prof gc`) against the custom `BenchmarkRunner` (`MEDIUM / Zipfian`, `results/e1-cap100/benchmark.csv`) on the unified linked-list architecture:

| Policy | Impl | JMH Latency (ns/op) | Custom Median (ns/op) | JMH Alloc (`gc.alloc.rate.norm`) | Custom `ThreadMXBean` Alloc/op |
|---|---|---:|---:|---:|---:|
| FIFO | reference | 719.7 ± 108.0 | 464.7 | 23.33 B/op | 23.33 B/op |
| LRU | reference | 855.2 ± 143.7 | 670.3 | 34.28 B/op | 34.28 B/op |
| LFU | reference | 590.5 ± 132.8 | 358.2 | 20.80 B/op | 20.80 B/op |
| FIFO | optimized | 39.4 ± 10.2 | 31.5 | 27.21 B/op | 27.20 B/op |
| LRU | optimized | 40.2 ± 12.3 | 34.2 | 27.39 B/op | 27.38 B/op |
| LFU | optimized | 73.9 ± 18.0 | 55.0 | 111.21 B/op | 111.20 B/op |

Allocation bytes per operation match within **0.01 B/op**, confirming the accuracy of `ThreadMXBean` tracking, and reusing `DoublyLinkedList` nodes inside `LfuOptimized` eliminates per-hit bucket-entry wrapper allocations.
