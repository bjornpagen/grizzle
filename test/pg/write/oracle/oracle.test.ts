/**
 * The three-way write oracle (test/support/oracle/write): generated write runs, each a generated schema installed in
 * the case's own database and opened once as one Db, whose write cases compare db.apply, the conservative realization
 * and the brute-force add-wins result.
 *
 * A case is one write run (index.ts runWrite): its schema (schema.ts), whether its tables carry planner statistics, a
 * plan perturbation (../perturb.ts), how each case's second reading stores its facts (../gen/restorage.ts), one to
 * twelve write cases and, where the schema holds the planted group, the planted cases after them (harness.ts). The run
 * installs its schema, checks the installation's privileges, and runs its cases in order on one Db, so the Db's server
 * statements outlive each program: the in-case sequence is the system under test. Its swarm decisions are the case's
 * own draws, so they replay and shrink with it, a failing run shrinking its schema and dropping its cases down to the
 * one that fails.
 *
 * - Property: every generated write's outcome, counts, refusal and stored state agree three ways.
 * - Oracle: a second implementation, the brute-force add-wins transition, and a differential against the conservative
 *   realization.
 * - Situations: writeSituations (index.ts), each a witness case must reach.
 * - Case deadline: a whole write run a case, measured (oracle.fixtures.ts writeRunDeadline).
 * - Kills: the compiler and runtime bugs the old suites 0, 1 and 3 caught (their plants, now kills): a staged member
 *   slot's carrier taken from another slot of the same heading, a removal that weighs as an addition and a cancelled
 *   fact kept in the Z-set (core/zset.ts), which leave a later stratum's removal of an earlier addition, or a fact
 *   removed and re-added in one stratum, added, and two orderings of the scheduler; and
 *   lane CATCH's kill from the mutation tester's old oracle subset: the checker never finding the match of a bind map
 *   whose variables are all bound.
 *
 * The four old suites were one property under four labels, each a floor stream of its own: the runner's own streams
 * and its budget replace them. Their two kept cases (suite 1's) drew their schemas' resolution mid-case, from tapes
 * the old engine recorded, so their values alone replay neither; each is dropped with the situations that pin its
 * regression: a parameter outside its field read after a stratum that breaks a key ("outcome refused at bind" under
 * "parameters bound" and "strata:3"), and a refused side judged under the draws its sequences record ("lagging
 * identical netted", "lagging differing" and "counts under the realization's draws").
 */
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { writeRunDeadline } from "#test/pg/write/oracle/oracle.fixtures.ts"
import { CurrentRestorage } from "#test/support/oracle/gen/restorage.ts"
import {
	isPerturbed,
	printPerturbation,
	CurrentPerturbation
} from "#test/support/oracle/perturb.ts"
import { CaseFailed, type WriteOracleFeature } from "#test/support/oracle/write/harness.ts"
import { perturbedRunGen, runWrite, writeSituations } from "#test/support/oracle/write/index.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Generated write runs agree three ways: db.apply, add-wins and the conservative realization. */
export const writeOracle = property.explore(perturbedRunGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	caseDeadline: writeRunDeadline,
	situations: writeSituations,
	check:
		({ substrate }, c: Case<WriteOracleFeature>) =>
		([[w, perturbation, restorage], resolved]) =>
			runWrite(w, resolved, c).pipe(
				Effect.provideService(CurrentPerturbation, perturbation),
				Effect.provideService(CurrentRestorage, restorage),
				Effect.scoped,
				Effect.mapError((e) =>
					isPerturbed(perturbation)
						? new CaseFailed({ report: `${e.report}\n${printPerturbation(perturbation)}` })
						: e
				),
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "second-implementation",
		name: "the brute-force add-wins transition and the conservative realization"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:3ffffffffffffffff.0:1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				'The planted scoped merge, `put G1R3 $rp0` beside `delete G1R3 scoped where a = $p1 and key not in $rp0` over G1R3 {-1, -1, ""} and {-1, -2, ""}, rp0 {-1, -1, "x"} and {-1, -3, "y"}, p1 -1: one MERGE, whose target the binding read at the tuple id an inner probe at its key found, `USING <rp0> CROSS JOIN LATERAL (<G1R3 at the key> LIMIT 1) ON ctid`, which dropped (-1, -3), a key G1R3 did not hold, before WHEN NOT MATCHED could insert it; the optimized program committed {-1, -1, "x"} alone (main f9cb21bb, since the binding\'s cutover 2d024bca); and its planted arms "toast change" (case 9 of 26) and "deletion meeting nowhere" (case 24), an ON CONFLICT DO UPDATE over a held key whose rows returned no occupant, so the optimized program counted G1R3 and G1R9 +1 -0 put 0 where put 1 (since 1aac34f8, lane L-REFUSAL6); and its planted arm "unorderable stratum" (case 23 of 27), insert G1R12, put G1R13 and delete G1R12 in one stratum through contained(G1R13(a, b, c) computed, G1R12(a, b, c)), which the oracle ordered as an immediate foreign key where since da8e539d the engine holds a computed containment into a mutable target by its row probes at COMMIT, ordering nothing, so the stratum compiled; the arm now orders through contained(G1R13(a, pred(b), c), G1R12(a, b, c)), whose pred term keeps its immediate foreign key, and is refused UnorderableStratum (lane NC-PLAN-REFUSALS)',
			since: "2026-11-27"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.2.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				"a read-back of G0R1's removed facts at the owner, `a = $p0`, attaching G0R0, both deleted at that owner in one stratum their containment orders, over G0R0 and G0R1 empty, p0 0, runs after the writes over its delta carried out of G0R1's deletion, whose carrier's fill is a data-modifying CTE no part of the statement reads, with no RETURNING; and that fill, the carrier's held array after the side's rows, states the rows' empty answer, COALESCE(array_agg(x), '{}'), where since 88e05ba6 it printed a bare array_agg in its ungrouped query, which the structural audit refuses (lane ARRAY-AGG-NULL)",
			since: "2026-12-02"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.1.0.0.9.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				"a put of no fact beside the deletion of its scope's absent keys, `put G0R1 $rp0` and `delete G0R1 scoped where a = $p1 and key not in $rp0` over G0R1 {0}, rp0 empty and p1 0: the deletion removes {0}, which the MERGE absorbing it left, sent only where its put input held a fact, the optimized program answering unchanged where the conservative one deletes",
			since: "2026-12-02"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:20000008004000.1b:1.2.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.pa8.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"an insert of G0R1 {0} over no fact of G0R0, contained(G0R1(a), G0R0(a)) deferred: the write's SET CONSTRAINTS ... IMMEDIATE, sent last before COMMIT, is refused with 23503, a refusal at COMMIT the runtime diagnoses in a second flight that ends ROLLBACK; the single-flight property, which counted only a refusal of COMMIT itself as one, read the diagnosis as the attempt's second flight (lane G-WRITE)",
			since: "2026-12-04"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.cn4.0.1652.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.1.1.0.5.0.0.0.0.0.0.2.14gd.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				"a field-equality deletion `delete G0R2 where { a: $p0, b: $p1 }` over G0R2 {0, 0}, b float8, p0 0 and p1 -0: deleteWhere is `=`, under which -0 equals 0, so both realizations delete {0, 0}, as PostgreSQL does; the expectation matched each field by a fact's identity, -0 apart from 0, and answered unchanged (lane G-WRITE)",
			since: "2026-12-04"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.2.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.11xc.0.0.0.l2j.0.0.0.0.0.0.0.0.0.0.5.0.3.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.pa8.5.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				"an insert of G0R1 (a, b, c int4, d bool, key [a, b, c, d]) projected from G0R1 at `a = $p0`, under the selected key key(on(select(G0R1, d), a, b)): the key's immediate check reads G0R1 at `__a_<h> = $1 AND b = $2`, the law column `CASE WHEN d THEN a END`, which extract bound only where the read arbitrates, so the check bound b alone and the borrow rules refused the change at install, unit a_integer's a unbound where it binds b; every read now binds a law column under its identifier, which the borrow rules read at a, the unit at p0 (program/isolation/extract.ts fields, analysis/isolation/borrows.ts fieldBinding; lane S-ISO)",
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.3.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.11xc.0.0.0.l2j.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.3.0.2.0.1.1.0.0.0.0.0.0.0.0.1.0.0.0.0.1.2.1.0.guu.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1"
			),
			reason:
				"mutable G0R1 (a, b, c int4, d bool, key [a, b, c, d]) under the selected key key(on(select(G0R1, d), a, b)), beside G0R0 (a, b) and G0R2 (a): its writer's statement 1 met the same refusal at install, the key's check at the law column bound at b alone, unit a_integer's a unbound where it binds b (lane S-WRITE's find, lane S-ISO)",
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.1.pa8.cn4.0.8ff.0.0.0.0.0.0.0.0.0.0.0.1.0.1.2.3.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.2.1.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.1.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.pa8.0.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.5.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				'two deletions of G0R0 in one stratum, `delete G0R0 []` beside `delete G0R0 project G0R0 where a = $p0 find { a: a, b: b, c: a }` over G0R0 {"abcd", 0, ""}, c of the narrow text `^.{0,3}$` read from a, a text6, and p0 "abcd": the union of their sources was conformed to the heading G0R0\'s facts are written at, casting "abcd" into c\'s domain, which refused it (23514), where a deletion compares its member and a value outside a domain matches no fact, so both realizations answer unchanged (lane S-WRITE)',
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.2.11xc.0.0.0.8ff.0.0.0.0.0.0.0.0.0.pa8.0.0.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.pa8.0.0.0.1.2.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.5.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1"
			),
			reason:
				'two deletions of G0R0 in one stratum, `delete G0R0 []` beside `delete G0R0 project G0R1 where a = $p0 find { a: a, b: a, c: a, d: c }` over an empty G0R0 and G0R1 {0, 0, "abcd"}, d a text under a pattern read from G0R1\'s c, a text6, and p0 0: the conservative realization conformed the union of their sources into d\'s domain, whose pattern refused "abcd", where a deletion compares its member and a value outside a domain matches no fact, so both realizations answer unchanged (lane S-LOWER, red at main ff54af38; the class of the kept case above)',
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.2.pa8.0.0.8ff.0.0.0.0.0.0.0.0.0.0.cn4.0.cn4.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.2.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.1.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.pa8.0.0.0.0.0.2.1.0.5.0.0.0.0.0.0.0.0.0.0.0.0.1.0.5.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1"
			),
			reason:
				'two deletions of G0R0 in one stratum, `delete G0R0 []` beside `delete G0R0 project G0R1 where a = $p0 find { a: a, b: a, c: b }` over an empty G0R0 and G0R1 {0, "abcd"}, c a text under a pattern read from G0R1\'s b, a text6, and p0 0: the conservative realization conformed the union of their sources into c\'s domain, whose pattern refused "abcd" as an invariant, where a deletion compares its member and a value outside a domain matches no fact, so both realizations answer unchanged (lane S-HOSTLAW, seed 0x2d55bdd0, case 337, red at main af38334a; the class of the kept cases above)',
			since: "2026-12-08"
		}
	],
	kills: [
		{
			file: "packages/engine/src/sql/build.ts",
			original: '\tfirstNonNull([arrayAggregate(value, order), lit.text("{}", array)])',
			replacement: "\tarrayAggregate(value, order)",
			why: "An ungrouped query's array of its rows states no empty answer (sql/build.ts rowsArray), so a carried side's fill, the held array after its statement's rows (write/carriers/carriers.ts carrierStash), prints a bare array_agg, NULL over no row: the structural audit refuses the optimized write statement of the kept read-back of G0R1's removed facts."
		},
		{
			file: "packages/engine/src/physical/indexes/engine.ts",
			original: "\t\t\trequest,\n\t\t\tfault:\n",
			replacement: '\t\t\trequest: { ...request, relation: "G0R0" },\n\t\t\tfault:\n',
			why: "An undigested lookup's refusal names another relation than the one it reads: the write oracle matches the refusal by its relation and its field (harness.ts undigestedJudged, neon-r2 h-write-oracle#b6), where a field alone, the names a..d every relation shares, passed it."
		},
		{
			file: "packages/engine/src/write/insert/protocol.ts",
			original: "\t\tconst checks: ReadonlyArray<Probed> = probed.checks\n",
			replacement: "\t\tconst checks: ReadonlyArray<Probed> = []\n",
			why: "An insert probes none of its relation's unique objects besides the arbiter while its statement still names them unseen (InsertResult `unseen`): a lone write of a fact a stored fact occupies at a candidate key meets PostgreSQL's 23505 there, an UnseenOccupant with no concurrent transaction, where the add-wins transition refuses it by that key's law."
		},
		{
			file: "packages/engine/src/write/put/statement.ts",
			original:
				"\t\t\t\t\t? spec.relation.uniques.checks\n\t\t\t\t\t: unnormalized(spec.relation.uniques.checks),\n",
			replacement: "\t\t\t\t\t? []\n\t\t\t\t\t: [],\n",
			why: "A put in place, ON CONFLICT DO UPDATE, probes none of its relation's unique objects besides the arbiter while its result still names them unseen (PutResult `unseen`): the planted arm \"projected put\", a lone put of a new key at a projected key over key fields alone that a stored fact occupies, meets PostgreSQL's 23505 there, an UnseenOccupant with no concurrent transaction, where the add-wins transition refuses it by that key's law."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original: '\t\t\treturn ["SELECT", "INSERT"]',
			replacement: '\t\t\treturn ["SELECT", "INSERT", "DELETE"]',
			why: "A writer of a closed relation, which its insert list names (wholeWritesOf), holds DELETE on its table again (physical/ddl/roles.ts entryPrivileges): the run's privilege check, a closed table's DELETE a problem, fails."
		},
		{
			file: "packages/engine/src/write/program/slot-carriers.ts",
			original: "\tconst carrierSteps = staged.map((s) => fillOf(s))",
			replacement:
				"\tconst carrierSteps = staged.map((s) => {\n\t\tconst other = slotReaders(placed).find(\n\t\t\t(o) => o.first.slot !== s.first.slot && sameHeading(o.first, s.first)\n\t\t)\n\t\treturn fillOf(other === undefined ? s : { ...s, first: { ...s.first, slot: other.first.slot } })\n\t})",
			why: "A staged member slot's carrier is filled from another slot of the same heading (write/program/slot-carriers.ts), so every statement that reads the carrier reads that slot's facts: the optimized program's outcome or stored state leaves the conservative realization's, as the planted arm \"twin replaces\" stages two carriers of one heading."
		},
		{
			file: "packages/engine/src/core/zset.ts",
			original: "export const weightOf = { added: 1, removed: -1 } as const",
			replacement: "export const weightOf = { added: 1, removed: 1 } as const",
			why: 'A removal weighs as an addition (core/zset.ts weightOf), so a later stratum\'s removal no longer cancels an earlier stratum\'s addition of the same fact, nor a stratum\'s removal its identical addition; the property fails on the planted arm "added then removed" ("expected unchanged, got accepted").'
		},
		{
			file: "packages/engine/src/core/zset.ts",
			original: "\t\t\tnet.delete(key)",
			replacement: "\t\t\tnet.set(key, { weight, value: next.value })",
			why: 'A fact whose weights sum to 0 stays in the Z-set (core/zset.ts addInto), so a fact a stratum both removes and adds identically, or one a later stratum removes, is counted under its tag; the property fails on the outcome ("expected unchanged, got accepted").'
		},
		{
			file: "packages/engine/src/write/frontend/schedule.ts",
			original: "\t\t\tif (removes(xa) && removes(ya)) {\n\t\t\t\tx.follows.add(y)\n\t\t\t}\n",
			replacement: "",
			why: "The scheduler no longer runs a referencing relation's removals before the referenced one's across an immediate foreign key, so a stratum the keys order in a cycle compiles where the oracle expects UnorderableStratum."
		},
		{
			file: "packages/engine/src/write/frontend/schedule.ts",
			original:
				'\tphaseOf(a.action) < phaseOf(b.action) && !(a.meeting === "nowhere" && a.action.op === "delete")',
			replacement: "\tphaseOf(a.action) < phaseOf(b.action)",
			why: 'The scheduler runs a deletion where facts meet nowhere before every addition of its relation, so it refuses the planted arm "deletion meeting nowhere", which only that exception orders.'
		},
		{
			file: "packages/engine/src/check/checker.ts",
			original: "\t\t\tconst found = pending.find((q) => waiting(q).length === 0)",
			replacement: "\t\t\tconst found = pending.find((q) => waiting(q).length === (-1))",
			why: "Operator mutant (bound) at packages/engine/src/check/checker.ts:2568 in <module>: `0` becomes `(-1)`; the property fails (lane CATCH, grizzle 0baff5d6, against the mutation tester's oracle subset scripts/dev/mutate/oracle/writes.test.ts, which this property replaces)."
		},
		{
			file: "packages/grizzle/src/adapter/apply/run.ts",
			original: "\treturn detail === undefined ? unreproduced : unmatchedKey(unmatched, detail)",
			replacement: "\treturn unreproduced",
			why: "The diagnosis of a refusal at COMMIT reads no row: a deferred containment the final state breaks is refused at COMMIT with an unreproduced witness, where the expectation is the primary key of a source fact naming no target fact."
		},
		{
			file: "packages/engine/src/write/unmatched.ts",
			original: "\t\t\t\t\tunmatched\n",
			replacement: "\t\t\t\t\tlit.bool(true)\n",
			why: "A deferred foreign key's witness query names the least row of its table whatever it references: a deferred containment's refusal at COMMIT is witnessed by the least source fact, one naming a target fact where the source holds such a fact below every unmatched one, where the expectation is a source fact naming none."
		},
		{
			file: "packages/grizzle/src/adapter/apply/run.ts",
			original: "\t\t...statements,\n\t\toneShotStatement(unmatched.sql, [])\n",
			replacement: "\t\t...statements.slice(0, -1),\n\t\toneShotStatement(unmatched.sql, [])\n",
			why: "The diagnosis of a refusal at COMMIT sends the write's statements before its last one, not through it: its witness query reads a state the write's last statement never reached, so a deferred containment the final state breaks is witnessed by no row or by another, where the expectation is the primary key of a source fact naming no target fact."
		},
		{
			file: "test/support/oracle/write/run.ts",
			original: "(atCommit || sendsImmediate(pipeline[index], immediate))",
			replacement: "atCommit",
			why: "The single-flight property counts only a refusal of COMMIT itself as one at COMMIT, not one of the write's SET CONSTRAINTS ... IMMEDIATE before it (run.ts sendsImmediate): a deferred containment that statement refuses is diagnosed in a second flight ending ROLLBACK, which the property reads as the attempt's second flight, failing the kept insert of G0R1 {0} over no fact of G0R0."
		},
		{
			file: "test/support/laws/model.ts",
			original: "\tif (judgedInto(target.relation)) {\n",
			replacement: "\tif (false) {\n",
			why: "The host discharge drops its first rung: a plain or computed containment into a mutable target, which grizzle's own row triggers judge at COMMIT, is held by the oracle as its foreign key, so the planted child's containment into its mutable parent is expected refused by a foreign key where grizzle refuses it at COMMIT naming no witness, and no case is refused by a containment the rule judge holds."
		},
		{
			file: "test/support/laws/model.ts",
			original: "\t\t!alike\n\t) {\n",
			replacement: "\t\tfalse\n\t) {\n",
			why: "The host discharge drops its computes rung: a containment whose source selection computes, which grizzle holds by its foreign key over the selection's generated column, is expected judged at COMMIT where it is unit-local, so the planted member's computed containment into the mutable pure set, which grizzle refuses at the statement that breaks it, is expected to wait for COMMIT."
		},
		{
			file: "test/support/laws/model.ts",
			original: "\t\t(plain &&\n",
			replacement: "\t\t(false &&\n",
			why: "The host discharge drops its keyed rung: a plain containment into a closed target a key holds apart, which grizzle holds by its foreign key, immediate into a pure set it references whole, is expected judged at COMMIT where it is unit-local, so a stratum that breaks it, which PostgreSQL refuses at that stratum's end, is expected to run on to a later stratum that repairs it."
		},
		{
			file: "packages/engine/src/write/frontend/compile.ts",
			original:
				"\t\t\t\t\t\t\t\t\t: sourceOf(reads, relation.name, readHeading(act.op, carried))\n",
			replacement: "\t\t\t\t\t\t\t\t\t: sourceOf(reads, relation.name, carried)\n",
			why: "A deletion's sources are conformed to the heading its relation's facts are written at, not the one it compares them at (insert/statement.ts readHeading): the kept two deletions of G0R0 cast a member's \"abcd\" into c's narrow text, whose domain refuses it, where the deletion matches no fact and answers unchanged."
		}
	]
})
