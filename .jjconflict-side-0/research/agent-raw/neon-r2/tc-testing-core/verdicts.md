# Verdicts: tc-testing-core
Status: exhausted | Cost: $0.00 (sum across all attempts; every attempt reported no costInUSD)

Attempts: first call (16 files, 320 KB subject) `length` with 0 chars; split once, as the loop allows:
split-a (property, gen, shrink, source, tape, random, seeds; 122 KB; focus: does a replayed token reproduce exactly
the case it names, the shrunk case included) `length` with 0 chars; split-b (explore, swarm, enumerate, fuzz, oracle;
94 KB; focus: can a search claim coverage it did not explore) `length` with 0 chars. No further split is allowed, so
the slice is exhausted with no findings. interleave.ts, commands.ts, mutants.ts and mutate.ts were in neither half.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| - | (no findings: all three attempts cut off before any answer text) | - | call.log, split-a/call.log, split-b/call.log: `length 0 0` | - |
