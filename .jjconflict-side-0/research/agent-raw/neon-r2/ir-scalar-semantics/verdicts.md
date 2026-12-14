# Verdicts: ir-scalar-semantics
Status: exhausted | Cost: $0.00 recorded (usage not reported on length-0 calls)

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|

Every attempt ended `length` with 0 chars: the first call, then the one split the skill allows (split-a: evaluate.ts, lower.ts, float.ts (about 118 KB) with types.ts as reference; split-b: builders.ts, bounds.ts, native.ts, closed.ts, total.ts (about 124 KB) with types.ts as reference). No findings to verify. The gateway sent no usage event on any of these calls, so neon-call recorded $0; the thinking tokens were still billed and their cost is not known. Two earlier versions of the splits were stopped within minutes of launch (the first oversized, the second built with a head cut short for ir-dag) and moved to ~/.cache/grizzle/aside/neon-r2-ir-batch/; they produced no call.log result. Further recovery (a narrower re-slice) needs the orchestrator's decision: the skill allows one split.
