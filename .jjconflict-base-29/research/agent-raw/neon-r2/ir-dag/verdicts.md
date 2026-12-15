# Verdicts: ir-dag
Status: exhausted | Cost: $0.00 recorded (usage not reported on length-0 calls)

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|

Every attempt ended `length` with 0 chars: the first call, then the one split the skill allows (split-a: dag.ts, dag-digest.ts, digest-lineage.ts, format-codec.ts (about 116 KB subject, no reference); split-b: desc.ts alone (about 186 KB, no reference, narrowed focus on description identity)). No findings to verify. The gateway sent no usage event on any of these calls, so neon-call recorded $0; the thinking tokens were still billed and their cost is not known. Two earlier versions of the splits were stopped within minutes of launch (the first oversized, the second built with a head cut short for ir-dag) and moved to ~/.cache/grizzle/aside/neon-r2-ir-batch/; they produced no call.log result. Further recovery (a narrower re-slice) needs the orchestrator's decision: the skill allows one split.
