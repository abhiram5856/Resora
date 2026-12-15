import { useState } from "react";
import { CacheComparePanel } from "../components/cache/CacheComparePanel";
import { CacheSimulatorPanel } from "../components/cache/CacheSimulatorPanel";
import { CapacityOptimizerPanel } from "../components/cache/CapacityOptimizerPanel";
import { WorkloadLabPanel } from "../components/cache/WorkloadLabPanel";
import { PageHeader, Tabs } from "../components/ui/Primitives";
import type { CacheSubTab, PolicyName } from "../types/resora";

const SUBTABS: { id: CacheSubTab; label: string }[] = [
  { id: "simulator", label: "Simulator & Ops" },
  { id: "compare", label: "Policy Comparison" },
  { id: "optimizer", label: "Capacity Optimizer" },
  { id: "workloads", label: "Workload Lab" },
];

interface CacheEnginePageProps {
  injectedTrace?: { keys: string[]; target: "compare" | "optimizer"; nonce: number } | null;
}

export function CacheEnginePage({ injectedTrace }: CacheEnginePageProps) {
  const [subTab, setSubTab] = useState<CacheSubTab>(() =>
    injectedTrace ? injectedTrace.target : "simulator"
  );
  const [selectedPolicy, setSelectedPolicy] = useState<PolicyName>("LRU");
  const [capacityInput, setCapacityInput] = useState<string>("2");
  const [sequenceInput, setSequenceInput] = useState<string>(() =>
    injectedTrace ? injectedTrace.keys.join(", ") : "A, B, A, C, A, D, E, A"
  );
  const [optimizerSequence, setOptimizerSequence] = useState<string | undefined>(() =>
    injectedTrace?.target === "optimizer" ? injectedTrace.keys.join(", ") : undefined
  );
  const [lastNonce, setLastNonce] = useState<number>(injectedTrace?.nonce ?? -1);

  if (injectedTrace && injectedTrace.nonce !== lastNonce) {
    setLastNonce(injectedTrace.nonce);
    const joined = injectedTrace.keys.join(", ");
    setSequenceInput(joined);
    if (injectedTrace.target === "optimizer") setOptimizerSequence(joined);
    setSubTab(injectedTrace.target);
  }

  function handleSendToSimulator(seq: string, cap: number) {
    setSequenceInput(seq);
    setCapacityInput(String(cap));
    setSubTab("simulator");
  }

  function handleSendToComparison(seq: string, cap: number) {
    setSequenceInput(seq);
    setCapacityInput(String(cap));
    setSubTab("compare");
  }

  function handleSendToOptimizer(seq: string) {
    setOptimizerSequence(seq);
    setSubTab("optimizer");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cache Engine"
        description="Algorithm experimentation environment for FIFO, LRU, LFU (LinkedHashSet buckets), MRU, Random, and TTL — step execution, trace comparisons, and capacity sweeps."
        actions={<Tabs items={SUBTABS} active={subTab} onChange={setSubTab} />}
      />

      {subTab === "simulator" && (
        <CacheSimulatorPanel
          capacityInput={capacityInput}
          onCapacityChange={setCapacityInput}
          selectedPolicy={selectedPolicy}
          onPolicyChange={setSelectedPolicy}
          sequenceInput={sequenceInput}
          onSequenceChange={setSequenceInput}
          onSendToComparison={handleSendToComparison}
        />
      )}

      {subTab === "compare" && (
        <CacheComparePanel
          capacityInput={capacityInput}
          onCapacityChange={setCapacityInput}
          sequenceInput={sequenceInput}
          onSequenceChange={setSequenceInput}
        />
      )}

      {subTab === "optimizer" && (
        <CapacityOptimizerPanel externalSequence={optimizerSequence} />
      )}

      {subTab === "workloads" && (
        <WorkloadLabPanel
          onSendToSimulator={handleSendToSimulator}
          onSendToComparison={handleSendToComparison}
          onSendToOptimizer={handleSendToOptimizer}
        />
      )}
    </div>
  );
}
