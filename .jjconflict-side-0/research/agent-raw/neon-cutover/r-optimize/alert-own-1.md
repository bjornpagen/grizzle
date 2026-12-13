# ALERT r-optimize#own-1 [data]

**R07 drops the key check of a one-fact closed relation fixed by a parameter: a read returns rows for a key the relation does not hold.**

- Where: packages/engine/src/lower/optimize/closed/index.ts :: rewriteMembership (the `fact !== undefined && more.length === 0` branch) with fixedAt.
- Trigger: a rule that matches a closed.relation holding exactly one fact, keyed by a roster of two or more handles, with a key field fixed by a parameter (or any constant that reads no column), next to another occurrence. membershipOf admits a constant key; for one fact rewriteMembership calls fixedAt, which fixes only key *variables* in the other occurrences, then removes the closed occurrence. The constant key's equality with the fact's key is lost.
- Evidence (PG 19.0, probe at fb02f4a4, `test/pg/reads/ncut-probe.test.ts`): Tier = closed.ordered(["Low","High"]); Price = closed.relation keyed by tier holding only {tier: "Low"}; `priced = match(Item,{id}).match(Price,{tier: r.param("t", Price.fields.tier)}).find({id})`. With Item {id 1}: t="Low" gives [{id 1}] (right); t="High" gives [{id 1}] (wrong: Price holds no High, expected []). Output: `PROBE priced Low [{"id":"1n"}] | priced High [{"id":"1n"}]`.
- Witness sketch: that probe as a property: for a one-fact closed relation keyed by a roster of 2 handles, every parameter value, the read is empty exactly where the parameter is not the fact's key (red at main for the other handle).
- Probe files: research/neon-cutover/r-optimize/own-1.probe/
