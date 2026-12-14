# Verdicts: w-frontend-rest

Status: exhausted (Neon v2 ran out on thinking, no answer; no v3) | Cost: $0.00

Reviewed by NCUT-b05 against N-CUTOVER fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | Actions are ordered by phase per relation and by immediate references across (schedule.ts scheduleStratum); every member reads the stratum's starting state through plan.ts (inline only where no earlier statement changes its reads, carriers otherwise). |
| 2 | Holds | stratumRefill refuses every path it cannot refill from the slot's facts (StaleDerivedRead query/queryCascade/passed/rewritten/edits); a removals statement that refills from a plain put runs before that put and reads the put's facts (schedule.ts orderFamilyWrite refilledFrom). |
| 3 | Breaks | Instants stay consistent (one stamping statement per head per stratum, refuseStampsApart), but refuseStampedStatements counts every step of an action, its precheck included, as a stamping statement, so it refuses lawful inserts: own-1. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | An insert that stamps a clock is refused (stampedApart statements) for any role whose claims bind the relation's unit | PROVED | refusal | `packages/engine/src/write/frontend/instants.ts :: refuseStampedStatements (called from write/schedule/plan.ts :: planWrite with statements = d.steps.length)` | Land |

### own-1: An insert that stamps a clock is refused (stampedApart statements) for any role whose claims bind the relation's unit

Location: `packages/engine/src/write/frontend/instants.ts :: refuseStampedStatements (called from write/schedule/plan.ts :: planWrite with statements = d.steps.length)`

Evidence: planWrite passes `statements: d.steps.length` per action, and opsOf gives an insert held to claims [precheck, insert] (plan.ts precheckOf/checksOf): 2 steps, so a clock the insert stamps counts 2 > 1 and is refused, although only the insert statement stamps. Probe (own-1.probe, run in a workspace at fb02f4a4): SignIn {user, at: instant, method} keyed [user, at] in unit User; role writer with contexts [Session], writes SignIn insert. scope {User: Session's user}: `insert(SignIn, [])` and an insert from a query are both refused InstantRefused {relation SignIn, field at, rule stampedApart, clock SignIn.at, apart statements}; scope {} : both compile. So every claims-scoped role that inserts a clocked relation whole cannot compile the write.

Fix: Count the statements that stamp, not the action's steps: the stamps belong to the write step (WriteOpStep insert already carries `stamps`; putInsert's half), so refuseStampedStatements reads the planned write steps that carry head stamps and the `statements` count disappears.

Files: packages/engine/src/write/frontend/instants.ts, packages/engine/src/write/schedule/plan.ts

Witness: test/unit/write: the probe's schema and role, `ChangeSet.empty(writer).insert(SignIn, [])` compiled through changeLoginOrRefused/membersOrRefused: compiles (red at main with InstantRefused stampedApart statements).
