# Verdicts: w-schedule

Status: exhausted (Neon v2 ran out on thinking, no answer; no v3) | Cost: $0.00

Reviewed by NCUT-b05 against N-CUTOVER fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks | fillAt places a carried input's fill before every statement that reads its carrier, a stratum's share keyed at it included; but where that share's stratum writes what the input's query reads, settledFills raises an internal defect on a lawful write: own-1. |
| 2 | Holds | Sequential realization carries every described member from the stratum's start unless no earlier statement changes its reads (inlineSteps/changedBefore over copy hops and role views); a single statement requires distinct relations and lone write steps (realizationOf); read-backs ride only where settledAt holds, else run after the last stratum over carried sides. |
| 3 | Holds | A member read inline is read by the one statement and only where changedBefore says no earlier statement of the stratum writes what it reads; every other reading is a carrier filled by the stratum's first statement (sequentialSteps), and a share reached by another stratum is not carried in a sequential stratum (realizing.outside). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | A later part's bound rows that read what an earlier single stratum writes crash compile when that stratum's share is keyed at them | PROVED | refusal | `packages/engine/src/write/schedule/plan.ts :: planWrite (keyedInputs fillAt) / settledFills` | Land |

### own-1: A later part's bound rows that read what an earlier single stratum writes crash compile when that stratum's share is keyed at them

Location: `packages/engine/src/write/schedule/plan.ts :: planWrite (keyedInputs fillAt) / settledFills`

Evidence: A share of a single-statement stratum is keyed over every read of its node in the whole write DAG (lower/shapes/share/keys.ts), a later stratum's read at a carried input's carrier included; planWrite then fills that input first among the earlier stratum's steps (keyedInputs -> fillAt), and settledFills defects when the earlier stratum writes a relation the input's query reads. Probe (own-1.probe: test/unit/write/carrier-fill-order fixtures with the abandonment's `acting` bound to the sittings the stop just stopped, `match(Stop, {child, n})` in place of `match(Sitting, ...)`): ChangeSet.sequence(stop and proctor, ended.bind({acting})) dies: `grizzle internal invariant: role proctor, program stop: relation parameter acting's carrier read before its part, where a statement between writes Stop, which its query reads` (case 'the stop and its proctor, its event alone'). The program is lawful: the second part reads the state the first leaves.

Fix: Key a stratum's share only at the reads evaluated in that stratum's state (the key set a function of node and state), so no share reads a carrier of a later part; the cross-stratum keyedInputs fill and the settledFills defect it can trip both go.

Files: packages/engine/src/write/schedule/plan.ts, packages/engine/src/lower/shapes/share/keys.ts

Witness: The probe as a kept case of carrier-fill-order: acting bound to `match(Stop, {child, n})`, the stop and its proctor: compiles with every carrier filled before its reader (red at main: the defect above).
