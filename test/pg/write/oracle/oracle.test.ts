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
 * - Property: every generated write's outcome, counts, refusal and stored state agree three ways; and the optimized
 *   program applied again with every relation input copied into its session's stage (runtime/write/transport.ts
 *   narrowed) gives exactly the Bind reading's outcome, failure and stored cells (harness.ts runCase, readings.ts),
 *   a flight that stages nothing sends no COPY and names no pg_temp, every session holds a stage of the installation's
 *   (heading, rank) pairs only, each made once, and no stage holds a byte after a flight that committed (stages.ts).
 * - Oracle: a second implementation, the brute-force add-wins transition, and a differential against the conservative
 *   realization.
 * - Situations: writeSituations (index.ts), each a witness case must reach.
 * - Case deadline: a whole write run a case, measured (oracle.fixtures.ts writeRunDeadline).
 * - Kills: the compiler and runtime bugs the old suites 0, 1 and 3 caught (their plants, now kills): a staged member
 *   slot's carrier taken from another slot of the same heading, a removal that weighs as an addition and a cancelled
 *   fact kept in the Z-set (core/zset.ts), which leave a later stratum's removal of an earlier addition, or a fact
 *   removed and re-added in one stratum, added, and two orderings of the scheduler; and
 *   lane CATCH's kill from the mutation tester's old oracle subset: the checker never finding the match of a bind map
 *   whose variables are all bound; and lane COPY-PROOF's: a session that never empties the stages of a flight that did
 *   not commit, inputs of one heading unranked into one stage, and a transport that stages every call.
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
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:2.3.h2j.1cuv.o1h.61c.19qf.1bb.1sw.fub.ben.s1o.6ob.1ekf.88c.4yx.i17.bfk.sfp.11qz.0.187x.tl8.138.mmt.6ui.4b.8a6.1.f08.z7z.omw.wsq.srd.zi1.rih.7at.t3w.1ekc.15n3.12ql.gzv.1a36.lyg.1.15nn.hyp.10ae.15p1.hb1.q13.4p.olf.1dtk.7dy.dnh.k7k.19ii.0.3.5.0.0.2.1.0.0.1.0.1.0.0.0.0.0.1.c.euw.0.2.hkl.19.kcb.vcu.jrn.4e9.18aj.30g.1bs1.53y.2.c9z.li.f9r.1133.515.g5t.6c.6mr.1.1ekd.0.2.2.12ck.7.2.7.we.fy9.176m.28g.1bqz.jbt.7.nnh.z0n.o4c.1e7q.12md.l0a.1.1d55.11vj.2.1b.3.11t4.2.1iv.2.694.2.cg3.8.2.5.m1m.3.ctq.g4f.dkc.13zq.7.onk.5.1ejw.16by.fcl.vyb.0.15d1.23.3.cfe.1.1cfv.2.gme.2.j8v.2.deq.0.0.1edz.1.1ek9.jxz.0.1.1aas.1.d6w.8.0.0.2.0.0.0.0.0.1.0.0.uel.3.3fe.n1v.c6m.imd.f5v.2uh.12r8.1ebz.1ef3.i3m.2a.1e79.1cq2.yb1.1309.5.vkb.7dx.12o9.i0p.1d5t.188j.6w1.ygr.ara.f2q.qyh.snz.h2f.hwf.y0k.1612.au0.ovz.10kt.pbu.dvr.3k2.lqd.p9w.70v.4.g5y.1ek4.x76.15zg.9c7.2.422.1cen.g6y.15cd.nk6.sjw.1ek5.1ekf.1eke.a6g.rwv.0.18pj.ces.1.3.0.2.1.9dv.5.0.1.qc4.x48.4.1636.0.17fh.1.eoz.0.hwg.2.1ei0.2.0.1.thj.1dy7.2.1eeg.2.vlr.1.nqi.3.l8y.1.2.12gk.3.1.5.1eja.90q.vrk.h42.1bxw.8tk.0.18dk.4yj.0.vfh.1.mhr.1.1blu.1.qbw.1.18f8.2.0.1eez.1.qp1.5.0.0.0.3.1.0.0.3.0.0.0.ged.0.0.3.zei.m1u.4m3.5.1dg9.e4y.101r.1d4z.llg.hnk.8i4.19gl.f2l.1aj.10eu.0.1.0.zh2.9.1.1.14rg.4tv.x5d.1789.1.15mz.1.ap7.5vq.0.t2b.4.u73.4.1ayx.2.1bos.0.8.1.0.0.0.0.0.0.3.1.1.0.nwx.1.ub1.1ekf.emq.wq0.12yv.1.1eke.rq8.1b4s.1b6p.1eke.5.3qs.cy5.dz6.hg.r1m.h4k.evx.14to.lbs.127x.48j.erf.s4y.twj.8v5.180o.re1.1ekf.wuo.hlp.1bo.uln.129h.7qs.abv.0.1.0.132s.5.3.7.nr.n2t.1dnu.rsl.lfc.wvo.7.13s3.1c8t.45y.y3j.1ekf.1dih.2.c17.wm5.17t1.pm8.l03.7qw.1.1dp3.107i.4.1e2n.1.b2t.0.yjy.0.nrd.2.67n.0.0.lua.0.5li.1ekb.0.0.9ln.1.n0g.3.0.0.0.0.1.0.0.2.0.0.0.15lf.4.k15.10cf.ukq.imd.us4.r5l.upw.1583.1dlb.irb.1989.bmn.4zj.12e3.0.wpa.j1y.t9c.fzj.3dd.4.115p.10m3.yej.b5a.rf2.gh5.12tg.185r.d8m.upc.1ar2.a38.543.1ekf.iwd.36p.fvi.193e.9u2.4u6.3.cvr.1agt.wbb.pjs.1u.ecw.oa7.p9g.1ekf.1bwr.c.5hj.2gx.1ejk.s8h.0.2.2.1b06.8.2.1.tpc.y31.146o.1chg.dsu.17ub.2.17fq.1dyc.1cpu.8z3.12ka.69c.1.hxd.14vx.2.1d99.4.1ek1.0.7ql.2.1732.1.6tg.3.2.7.rvz.tb6.4ol.2.elv.jb9.0.531.624.8nj.13tq.q3l.1a6m.1.10iu.1ek2.0.13a4.2.11nv.2.p87.1.3ck.2.rfz.2.0.bi5.0.108q.13kl.2.0.1cni.0.epj.0.1.2.1.0.0.0.1.3.0.1.3.1a3x.2.x65.klx.m9b.186y.4dp.10gi.cmh.y1o.1ak9.19wd.0.3.1eka.143p.cit.18h1.yru.5of.1cgh.mzk.d.y1g.dtd.12iq.1197.1dt5.1egx.0.1.2.e.7.1.5.ila.ae8.10f3.19gt.ddu.1ctg.0.1506.19ca.1.eph.3.8ll.4.uvd.1.pij.1.16kz.2.1.ye4.1.1c02.2.2.1.1.1.0.1.2.3.2.3.3.es8.5.bo7.2vp.2l0.m9y.q7y.l1n.rxv.0.idt.iye.m39.e5.17e4.xk1.19cm.x61.18l.19qu.120.voj.z51.opd.5og.10cg.vpa.3.trk.e4v.17qt.jfy.nsr.p2b.94w.1bg5.s97.j7o.2vk.tw3.bm3.y3h.93f.4.15bj.vjj.13i4.1cwz.a6p.19ie.8vk.kk.urn.1c23.i72.ewu.gxo.hzr.5ew.1ejf.1833.1dxx.2ez.h18.0.2.1.ku8.4.1.4.37w.8qo.irq.jes.bwl.1ba9.1.1a8t.owb.2.ja.0.yrk.1.sk7.0.tpt.2.k89.6.2.3.6l8.v1k.1ekb.dqj.dn7.yfn.1.13zy.1eke.j3u.1ha.1ddg.3u6.1.s6e.iha.2.88.3.1agv.1.11hy.0.2sq.1.1c0k.2.1.n9r.1.10bn.2.1.3.0.1.0.0.1.3.0.0.3.7ku.1.1ej3.3gs.lnb.b4u.ho8.0.2.1984.13w0.152u.jf.m1r.azk.16v7.nbd.1c7v.14od.0.2.1.3qq.3.3.2.108j.ky.5e7.xob.7b9.7lh.3.nlf.tzq.1c1v.18jk.7io.hf3.5.14ir.ws5.9go.27.2jn.1b8q.0.u6x.kgh.4.1bsg.3.ci2.1.jff.2.al.2.sw5.6.3.2.1158.ds6.1cx0.1304.140c.785.5.bew.mt0.16wv.2m4.1ehd.17es.6.sjz.jw6.1kj.16wk.8jt.nqx.0.143d.x4f.3.ci3.2.1ejr.0.kv7.2.9ae.0.8.2.1.1.3.0.3.1.1.1.1.3.87v.3.ykn.bm2.7l5.0.d3n.3y3.yrz.gs2.yrm.1cfu.y61.12tf.17ik.8gy.z37.3.i2r.10sg.12l4.12od.rbh.v45.0.1dhe.jmm.ixd.w8s.ict.e2o.gxm.1ecl.1.19sw.wy9.rr5.1x7.1eib.0.0.3.zh0.1.1.6.1.wr3.qen.2.1.scc.1.15b5.dfl.1.0.1219.1.r7u.5.2.0.2.2.2.0.0.3.0.0.1.5wk.4.pv9.is.yrt.abu.1o4.cv1.zph.5.16t7.3t.77.1c9l.1b5z.1ejm.kcr.1ekb.zmn.hfs.828.19zd.4.3z9.1ekf.d3.9vo.6rd.15ej.113.ggo.5i8.etk.18cm.105g.1ejl.wvi.hyt.7rp.ozo.oe9.e30.kq5.1.8zv.22.dg8.1egz.x2k.0.2.2.132g.5.0.0.1aqe.kd6.0.ngc.2.k6y.1.2he.0.107d.1.13qj.8.3.3.b.e31.1.4r2.16jc.3sq.1.1k.5s1.7od.182f.y6s.146o.6.zk3.j92.cas.alt.1cs8.gks.0.164y.69q.1.zlf.3.y.0.z4g.1.3ur.2.zvj.0.0.dxe.0.9p1.e3.2.1.1.1.1ed.5.2.2.3.1.1.3.1.1.1.2.2.oyr.3.g9p.wrr.1cvd.wl1.pwr.oap.rje.3y.nas.nlu.19yo.r0d.10br.id7.yq7.1.bs5.r4.znc.1.b8a.3.etc.17mw.rhq.td8.4ip.h7j.py3.169z.lqj.3d0.fcy.bom.1us.cat.nao.0.0.1.18zv.2.0.1dtf.0.273.0.1.1.1.0.0.3.2.0.3.3.0.10cs.1.g1v.q41.12hi.9q0.esg.0.4.hfl.67b.21m.vop.izh.23x.1597.1.gnp.i6p.t0d.1c6q.158d.mv.6rd.o50.14gj.f.432.dyl.1.2.1.0.1cjb.9.2.0.1dep.ph.13us.9m6.1dtj.w5q.6.s2m.11ge.0.2p.10hz.1dxt.0.149n.14xy.0.m1v.2.een.0.tzn.4.10bl.0.0.1.0.3.2.0.0.0.2.0.0.0.0.0.0.0.0.1.1.0.1.0.0.0.0.1.1.1.0.1.0.1.1.0.1.1.1.0.1.1.1.0.0.0.0.1"
			),
			reason:
				"a read-back `state G0R2 where a = $p0` of mutable G0R2 (a bool, b numeric(5, 2), c code), primary key [a, c] and candidate key (a, b), over facts at a false whose b order (-2.25, 0, 10) differs from their c order (H0, H1, H2), p0 false: with a fixed, each key adds one field, so the result key is the one whose added field is the least name, b, by which the database delivers it; the oracle ordered every read-back by its relation's primary key, c (lane RESULT-ORDER, found by lane ARRAY-AGG-NULL, red at main 6a2f8a27)",
			since: "2026-12-10"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:3.3.zxp.1ei1.d6d.eil.re6.95g.i3a.w3s.8x5.5g3.8hk.3bk.11s4.5le.287.9kc.uoi.zz9.1ekf.bk4.1bti.uvi.gsu.16zq.a77.17vb.0.bs5.171d.msa.15wb.cxt.ye1.kmb.1eg8.5r2.58e.1bwu.1bdk.1div.1ddw.jyt.2.14w8.0.ixr.1.ox0.1at6.137m.v5r.bkl.151p.hvr.eqw.1bf7.x55.io2.c38.19go.qk6.adt.2rm.ibx.gvl.byj.dtn.zml.thp.b2h.b0r.3.12du.1639.w2p.1ai7.1ej7.k9i.pfh.lsj.1edi.j5z.1d4a.1ak9.1d0o.fct.l4n.11xf.q42.1aii.opj.w5w.h4y.ldm.102k.23x.zp4.8nb.pn1.5u2.cyh.jb8.cwj.104c.tm.kk3.ynr.1drh.l57.5y4.ru1.bvv.7gh.19z7.1.4.1.0.3.0.0.0.0.1.1.0.3.0.2.4.2.7.i9h.1.1ek9.1cq2.1292.1b4q.4zw.1.8.17kz.i1g.1bw1.1029.1.12d1.u.13ir.x1u.14v2.1.2.1.2.ggz.4.1.6.um2.cyo.qlx.rk.ffy.6p.1.4q5.6c3.1.a46.2.1dzf.4.5o6.2.16ay.3.1.1c2v.6.2.0.3hq.10bi.e7i.1ekc.129v.1d2e.6.148y.9h6.1c6l.11aw.173i.1cla.1.1d3t.13aa.4.12n8.3.1ctl.4.ai6.4.f2x.0.1ejp.7.0.0.8c7.aqq.2.t9w.2.ypx.4.svl.2.ub4.1.2ek.8.3.0.1dtz.wof.upx.s0z.17w4.ihu.7.eal.1abp.69x.12w5.10ko.jya.5.p9c.15fz.ybx.xqd.126i.v45.0.10m0.e8g.2.vts.0.ome.0.1e3q.0.usa.0.3.0.0.3.0.2.0.3.0.1.0.0.rk5.2.112y.der.1dmd.6p.sye.ea8.1ej5.g4z.pn4.1bca.5.18kk.xsh.iag.1bhq.pht.1ekf.sso.i09.15yd.y51.p4a.hk8.1c2g.v2q.awh.7qx.lqh.fc3.1e9s.p0j.1eei.gt7.m3k.y2p.u8b.2.lpc.177n.ze3.6xk.1ekf.ssu.ahk.8d5.tw6.1bk0.0.0.0.0.0.2.0.0.1.0.0.2.0.0.0.wuh.3.18pq.5m.4m0.ybk.cii.zzq.pwd.1ekf.jim.uq3.fdi.1b3y.1e1w.t9b.dlz.0.4.8ha.x9b.yrf.1ekb.rol.nef.g30.b.1dek.28x.km1.13m8.prn.m16.1bf5.11um.hnf.r9n.m85.a9l.1.3.1.0.nok.3.3.1.se8.1dme.axv.15gv.l2s.xxy.1.9r0.70k.vd6.am3.8jm.7lu.5.tn.19en.sp0.z23.yht.7po.0.7cx.91l.4.1ah5.4.vz6.0.7lm.0.vqj.3.2.12ni.8.0.1.pzr.1589.4.1bzu.0.2yh.4.1eke.1.fi3.2.18ei.5.3.0.jl1.yyo.e3o.ap0.u6t.2af.6.2l5.jcg.run.fg9.47.678.0.1ekf.13ty.6nj.1c6r.fhy.1apn.1.gg2.iie.0.lwq.1.1ekf.3.i9a.3.f78.1.ieh.5.1.3.o6o.10eq.17e0.jpu.1edm.13kn.0.pi.o9h.1.uss.3.10r5.1.cwl.3.t84.0.1.1ek8.0.0.2.1.40e.7.1.1.0.1.0.2.1.2.0.2.0.jaq.5.1dku.1d3c.cyu.49t.u0n.rxj.r5c.cf6.136l.18qj.gmq.1ckg.iy1.16sy.9if.cbb.c5h.9jh.etd.owp.iwt.1cya.197p.5.m1p.3.cf3.l7d.1ejp.or.1134.0.r5i.19ka.5kb.wpm.11cu.9qt.pbp.1mo.ekh.1.hub.ds4.1bxl.gi3.1d4m.1.2.0.2.0.6dq.9.2.6.ilr.6pm.1622.bz2.119j.12uj.3.td0.136q.gr4.ugo.7gw.a.1.13hd.c.3.cey.0.9b1.1.12xj.3.0.1.dxe.3.1.7.r2u.108m.jb7.c94.hsd.yux.1.y9o.de1.4.thd.3.4x4.1.hhu.0.fbh.2.4s7.0.0.ujv.0.xwl.j92.2.0.16rr.0.ybg.5.0.0.0.0.0.0.0.0.0.1.0.1r.3.ucb.a.o7l.bpn.zwe.cnt.10ej.sl5.5sl.1e0b.16ur.b.74y.1dy0.65z.2.g17.ea6.85.e22.7ye.c79.9kp.iiv.15pv.sm4.3.14al.f9x.qel.782.trh.j95.jcd.zrg.efz.1ek2.1eke.76d.zo4.ghf.34y.0.1.0.teg.2.1.3.jvd.v36.cr3.1eke.u0q.9bf.0.1dny.6an.4.s6g.4.vd5.1.qdv.1.19ud.3.193v.0.0.nsa.0.55g.l9i.1.1.bpb.0.1cr5.12kd.2.0.1030.1.slj.5.0.2.0.0.0.3.2.0.0.0.2.13gm.5.1tv.sn1.v4r.19k7.160i.j96.kql.1253.1eaf.11ue.10qr.r7p.1.l4i.1e9.z8z.1eja.1ekf.a12.moo.tkk.16s.lih.1eef.xyi.5.gnd.vvc.194m.zpl.1938.caz.6st.4fm.18sz.4sa.9x3.1ch6.35n.p51.hvh.gz8.s47.ybp.cxo.cbo.73j.70q.n9v.my5.kfr.2.1eke.cu8.1ej1.ytq.1ai1.lr5.a9l.um5.nok.jd7.1.2.0.1.0.16lp.8.3.5.vka.1eg6.mf8.iyx.xmb.1d1c.1.ssb.ix.45q.iy.13sn.ys3.3.l3p.jw8.vbx.lmu.1608.gwr.1.ucg.u0b.3.myu.4.vd8.3.tmg.2.157g.1.1dk8.0.1.1bp.0.t95.5.0.2.0.0.0.0.1.0.0.1.0.gzq.0.0.2.3vt.rtd.4.6.p9k.13k8.1078.360.7pc.exh.0.3.2.mou.4.1.1.va1.1ejz.1714.br.1dur.1ei1.0.0.m1k.1.iin.1.1d9u.3.kqf.0.1b1h.1.4ob.8.3.0.nkq.128i.y0a.por.1ejo.lsx.0.7qa.jc5.6nd.c0s.w99.rgt.1.1c6.6o.19pm.1dzr.5t8.1aqm.0.bwk.oam.3.6sm.2.13ue.2.1ck7.3.1ek9.2.ih3.1.0.0.ltn.1637.4.lxg.4.8eq.2.1e7f.3.3l.3.bbd.2.1.1dfr.0.18km.8x3.2.0.12hs.1.uug.j7l.2.0.s3u.1.a7q.6.1.0.3.1.3.2.0.0.3.0.0.1.kwr.kn5.1clz.1128.jo4.4.wuu.4e4.1afv.s9.2q.518.175c.16vp.1adb.13n1.ae4.104l.14p8.pzz.17ra.xb5.jzg.180q.gs0.1ekf.1.94w.ulh.1bpp.hy.lvh.0.0.1.0.1.1.0.0.r.5x.0.0.0.1.1.1.1.0.0"
			),
			reason:
				"a read-back `state G1R0 where a = $p0` of G1R0 (a int4, b uuid, c int4, d bool), primary key [a, b, c] and candidate key (a, d), p0 1, over two facts at a 1 whose c order (1, 3) differs from their d order (true, false): with a fixed, the primary key adds b and c, the candidate d alone, so the result key is (a, d), the one adding fewest fields though b is the least name, and the database delivers d false before true; the oracle ordered every read-back by its relation's primary key (lane RESULT-ORDER, seed 0x8fed9e31, case 14, red at main 908e0bd8)",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:2.2.18cq.xdo.1dp4.hwe.qbf.10ia.kfn.bp4.a.1ej2.b2n.3aw.11xj.ff5.8is.gcs.tjw.jij.1dt1.410.1ejy.6ne.12xr.18kc.11mz.11et.1ekf.79y.1.15e3.85y.1co7.1ei3.12f9.1dwq.m2l.fv.1ddc.kqw.1s0.sdk.bo.13rv.2.4.0.0.3.2.0.1.0.0.0.1.1.1.1.0.2.5.whw.1.ns1.p52.h8s.26t.abg.0.3.9no.91h.1e3u.6ld.m7c.mwu.16x6.u8z.168f.51z.15uj.6l7.15za.1eje.15u6.1.2.1.0.7gn.9.3.3.hkb.23r.25a.r7y.wph.12tj.0.1an.uym.1ekf.mhp.q21.259.6.lzj.15r8.d5r.1bqu.em6.12ni.0.fyg.17d9.3.1a2m.3.nth.0.195g.3.ssl.1.1.dvd.6.2.6.m1o.td8.bl2.esp.1crk.14s6.0.n0c.gsx.4jb.694.13y1.hfh.1.u2i.xvx.1.zwk.1.16ex.1.43r.3.u8z.3.2z0.1.0.1ddi.0.m62.a3a.0.1.t6f.0.cnm.1ehx.0.1.13nm.1.abe.9.2.2.1.1.2.0.3.3.1.2.0.1avj.4.19qw.1ckq.10wi.12r1.1ekd.1ccg.7o9.en.f2s.1eb6.12p9.1ekc.17uy.mer.hv4.a4x.9bw.h6v.93i.bs6.4.125l.pk4.1da4.p1n.c9y.0.qjs.2.u65.wxo.p1n.nas.8sz.7cd.1ek9.14sf.kqz.fif.18cl.ajf.0.0.3.1.14ll.3.1.5.10qj.6md.bfg.153o.1cj7.hbs.1.a1h.18dv.0.9xi.2.989.2.1ei1.4.q2r.0.yd1.9.0.1.7m6.2.0.y20.1.13zt.1.1cg0.0.1ei1.0.cii.6.2.7.1ekf.kfm.7jw.16t.ypb.8xb.0.1cz9.1c2v.1ea4.3fi.gjq.1ek9.1.m6c.1ckz.3.o.2.1.2.h.0.1bip.1.18lb.1.0.7hf.1.16o5.4.1.1.1.1.3.1.3.2.0.2.2.1de3.3.14bk.pds.1eej.dwf.o62.1o1.ir7.chs.v4f.gbo.14kk.drb.9y2.mpn.2.0.2.188x.e15.2u3.dqo.1ekf.zya.ec8.96j.14ou.8bu.0.2.2.1ejk.3.1.6.hax.18xo.1eee.11be.13lx.xx3.0.p5q.cuo.4.3db.4.4w7.2.xdf.1.aw0.1.8zl.6.3.3.78.14cu.15vo.1dp6.1d39.8f4.4.1229.gq2.nka.149x.u9z.aj8.6.upo.1b8j.6dw.1bfl.uwe.kiu.0.1994.joo.4.392.0.4xi.1.okc.0.fy3.2.3cj.0.1.vxn.0.18am.92p.2.1.1.1.1933.7.2.0.1.2.0.0.3.0.0.2.2.84v.5.cr9.13nf.g9v.d28.1eed.xeh.16ze.iau.149.qyo.wo.594.1eke.17x3.vxs.f44.16bt.eb9.1ekf.pkg.ubd.138s.1byj.hn.2bg.3.1ekf.5mb.mp6.ozz.ls2.2fb.11ge.7no.gyy.1eic.rz8.36o.lv8.bwk.1d99.2.vr1.3zb.h9p.1a70.1gr.7g.e.cbe.wn9.6fw.0.1.1.eh4.5.2.4.y24.bch.akj.1dve.czc.7.1.lhp.17kb.lxa.hng.pfp.3t6.1.2.hkk.0.gok.4.j9t.2.gv2.3.1ehy.2.mui.1.1.klo.1.1bii.1e8v.2.0.587.0.ikv.4.1.2.2.3.0.2.0.0.0.1.3.10u7.2.12uy.iql.lr4.1bai.c4g.dp2.1dhm.1clt.dcg.vk7.0.3.0.ggq.uyx.13b5.14rs.14f9.syk.h.1bh5.ucz.fjh.jl5.lij.elk.sw4.0.1.2.ua6.2.3.3.1bsd.137a.28o.yg1.2c.ufc.5.15x3.xv.bln.1dep.ms3.h9t.4.1ekf.1ei5.iyd.1b31.1435.aw.1.3mm.7jk.4.pfe.3.lvh.1.1egy.3.is6.0.9.2.2.0.1.1.1.3.3.2.0.2.0.0.0.1.0.0.1.1.1.1.0.x.bm.1.0.1.0.1.0.0.1.0.1"
			),
			reason:
				"a read-back `state G1R0 where a = $p0` of mutable G1R0 (a int8, b memo, c int4, d numeric(3, 0)), primary key [a, d] and candidate key (a, c), after a put at a 3 that keeps a fact by its candidate key (deleteThenInsert) and a deletion at a 0, p0 3: with a fixed, each key adds one field, so the result key is (a, c), c the lesser name, and the database delivers c 2 before c 3 where d orders them 10 after 2; the oracle ordered every read-back by its relation's primary key (lane RESULT-ORDER, red at main e1910595)",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.11xc.47q.0.0.l2j.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.guu.0.0.0.0.1.0.pa8.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.1"
			),
			reason:
				"an insert of G1R1(a int8, b, c int4, d bool), keyed by a in its unit and by key(on(select(G1R1, d), b, c)), projected from G1R1 at `a = $p0`, `insert G1R1 project G1R1 where a = $p0 find { a: a, b: b, c: c, d: d }`: the insert's check of the selected key reads G1R1 by its law column `CASE WHEN d THEN b END`, which its read binds since 7bfb8630, and the borrow rules key that read by a learned lookup of G1R1 at the key's UNIQUE; the lock plan named the lookup's columns through the role's whole view, fields alone, and generate refused the change with MalformedDescription 'physical: no field G1R1.__b_fb7grmys65' (found by lane RESULT-ORDER at seed 0x2feb7012, case 419, shrunk; lane PHYS-NAMES)",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:3.2.32b.6wi.wq9.ssp.4an.34o.14bk.1ehb.h8.r8g.ebp.0.27o.r9p.24z.1ble.1cs5.1awb.13ep.vi1.19mz.cs2.qzu.10td.7no.88.1eju.67b.2.edv.2on.1ekf.18k4.1ek7.ukt.5ot.g7k.r4x.107s.yh6.upy.2tc.161r.1cyr.ucj.34h.1dun.m7n.h32.1973.gfn.plt.1eap.odf.1e6u.skl.shb.3.5r4.16zy.521.24f.114n.eo6.2zj.nne.17au.9c9.1cek.lww.1ah3.19i8.2ea.1ecl.163y.c8i.1h0.nk3.12i.zog.xon.18om.uyk.rc0.e3u.2ea.it4.12pw.nmn.10z7.ucq.hxy.12zb.p28.6fp.nqc.11oc.hbz.tvq.9l4.0.0.2.1.3.0.3.0.1.0.1.1.3.1.2.2.2.a.ufv.3.1ehi.1adw.1.k3i.12f1.1c4l.1blf.es8.8rs.rjr.144z.1ba2.mlt.1jp.d4j.4.e4i.145y.13ww.1fn.y6l.161j.15t6.i7a.d99.m1r.fax.7n7.squ.1cg6.fkd.13hr.13lr.4qi.1dcb.t70.0.0.3.0.9pq.1.1.6.jxw.to5.ah1.nax.12v5.127i.1.118b.18zb.3.r20.1.14xt.3.181w.1.1ek5.2.17y0.3.2.1.zwk.1ead.f7n.5zk.178y.105e.1.3lr.i5o.b3u.1dlv.17t9.va7.0.4mn.15t9.1.7zn.3.1bui.0.1c0k.2.az.1.48r.7.1.0.1auu.xv9.l1x.i28.c55.1bej.0.1dwx.185l.2.50.4.xol.3.pe0.0.i9p.1.e1u.0.1.ml7.1.6nm.8.2.0.2.2.1.2.2.0.0.2.3.6jk.5.wak.19k3.d6z.1a4w.2dv.u05.p20.mag.11gv.k.t5x.tna.gof.3wo.23x.2yc.b1y.bgv.h67.lo5.ayi.l61.13xc.9q1.1lm.5.5vs.0.l2f.15z7.17ij.5v5.fzs.nzf.1edg.gi5.1bf7.8la.10qr.1a8b.8g8.mjc.1d91.72e.13eh.6w8.ejn.1ejm.qid.199o.8fa.5.21l.kuc.i2o.197x.gnr.i4g.5f9.115i.1r.iwx.pd9.v4r.g9o.l91.u8j.jwb.8lp.15v8.hoe.1eep.19ry.guz.x1a.tij.1.0.3.2.1ejo.3.2.7.aht.w4a.23f.dcr.ha1.114j.6.rht.tas.v69.d.19c9.ks5.1.clm.11q8.1.j5t.4.741.4.8re.3.ki1.2.udb.2.1.7.90u.f1a.s9a.lvj.nbz.587.0.qvb.19fr.2.5un.4.dvl.3.dnk.1.dw3.0.i0o.1.0.0.2md.12xi.3.10ao.4.11r9.3.a01.3.18ir.3.phu.0.0.1629.0.8ro.1ek6.1.0.tyu.0.57i.qfw.2.0.vks.1.9j.7.1.0.1.2.0.3.2.0.2.0.0.2.3.twn.9df.933.jqk.1bvz.5jy.7oq.a.c.dmv.1ekf.16oe.313.smk.v96.1.13mo.1e12.1dbu.1bi8.evl.0.1.3.0.0.3.0.csy.6.1.4.65l.rak.lh1.qmh.epm.6.0.mnn.w8d.1.1.4.di4.3.393.4.rn8.1.squ.8.3.7.a5e.14s4.fv1.1ekd.l7.shv.1.51p.17y8.16tr.toj.t5x.15in.1.6bw.b5x.105q.33.gev.9yg.1.1xy.rae.0.4b1.1.19s2.2.pos.1.c85.1.1ax1.5.3.1.y93.b.1btd.grn.1ajs.19ts.4.1ejq.f3j.rcd.1am9.1eiv.u0o.0.1azl.iq6.9y2.e.e3x.hxh.1.12ip.i7n.3.1e8k.0.14yi.0.j5u.2.1eib.2.7p1.2.1.19w5.1.cmt.108v.1.1.vnv.1.c52.3.1.2.3.0.0.0.0.0.0.1.1.nyq.2.1bdq.1c54.16pd.d10.apx.76v.tih.cr1.ra.19s1.0.0.0.0.1.rjy.0.0.1ej5.0.uqh.3.2.2.3.1.0.1.0.2.1.3.1.12tu.1.zti.1837.y7g.zpj.a9.5.10od.dzi.1aoo.1ap8.1a3f.4do.1ehd.fje.z4e.pcs.1ay1.15xt.ksf.c2y.ane.jz.91e.r2r.wcm.1z6.wfu.11tq.1e31.qpz.7zy.0.1.2.3.1.p53.6.1.2.1ej9.6s0.qqo.s58.fft.hqp.1.jj9.1chh.3.1cx5.3.1eke.1.x00.4.hfe.0.bmp.7.2.2.zwb.11xs.usq.19q3.174w.pna.3.199g.obj.pnm.8vc.ho3.vyt.1.n0.14yn.4.13zp.3.18e6.2.gks.4.141z.2.ahy.7.2.2.b76.11go.mi8.nqw.m81.oak.5.169k.atx.1eih.15y2.1cxg.grb.0.10ho.rfe.2.uxp.4.1902.1.6au.4.z5f.3.2.7.7.2.5.1ekf.k09.y1i.j0t.htl.6p0.5.pzl.ccw.wsp.v1w.12gq.vdx.0.16yw.te7.0.v2t.3.ybe.3.13di.4.10iv.0.d30.3.2.7.uvk.9iu.6.3ji.1ee9.r5.0.38a.go6.jlt.uis.eyy.gbd.0.d3u.1170.0.mhe.4.f56.4.x0.1.z6u.1.45.4.3.3.q.7yr.13eb.1ekb.o61.3hu.5.1.16gx.p7y.xr0.119f.13gl.3.1ejw.rl2.kf1.11e1.3ll.sd9.1.1c1r.xun.1.kvt.3.dgg.0.3ej.4.1bla.3.10e.1.1.cuy.1.1t2.qww.2.1.17tc.0.1aeh.6.0.0.6zj.1.u82.7.2.1.3.3.3.1.2.1.0.1.3.1895.1.xpq.8dn.16xn.9hj.14nc.0.0.0.0.3.5t2.1.1.7nv.1.129n.r0z.2.1.aoo.1.tz3.bw6.2.1.uim.1.4z2.0.2.1.2.0.1.3.2.0.2.1.3.zvb.0.5.jq.smz.q3m.npn.fkj.3bp.62f.rkw.1ek3.6kr.v17.smv.qpp.56l.mp4.8jr.16tn.knh.1bjy.10v7.177o.ym5.137o.1aj4.cto.4.y.too.lgl.15wd.0.143i.1e9c.1u4.19nk.b4p.1cyf.d.l3h.nrp.ysp.svi.f.glj.g89.ei3.0.3.1.11v7.5.0.0.nub.4x1.4.swb.3.vzl.4.e0d.4.51p.1.3cn.0.0.0.1b75.pzw.4.1eag.3.8q.0.faf.4.kac.2.rff.5.0.0.10qk.14eh.1.nde.2.ano.0.z3p.2.1eke.3.chu.1.0.lwt.1.rd4.7b1.0.0.15zz.1.1eka.4os.1.1.1ej3.1.9ll.0.2.0.1.1.3.0.1.3.3.1.3.1ekf.1.1eke.1czp.10og.nv6.9w0.1.ory.161e.11mv.123z.3mf.5.n2g.fp9.52p.3er.ayd.w9w.yk0.8fr.hq8.bub.6zl.hsa.wq5.99i.zz2.13rz.14xq.15ro.vjt.wh6.16up.15sv.3n9.nkt.40n.0.2.2.qyj.0.1.0.17h1.17mf.1ekf.b4e.w3f.3h.0.ade.18wq.3.c0w.0.jrf.0.ol.4.knd.1.3h8.0.3.1.sca.ta.pmn.4hu.zkl.1ekc.6.xur.102z.zmh.1cji.xtw.mov.5.19br.15n.k6s.z46.3fa.1db9.1.1dz4.cnu.2.1bjo.1.15h2.2.1g8.1.1e82.3.ydg.1.0.zlj.0.73p.3py.0.1.5ok.1.1ejf.1eeh.2.0.92w.1.1d8r.0.1.2.3.1.2.0.3.0.2.3.2.w52.3.q0b.yf.u5q.16cz.n2q.5s3.16fx.1579.15vz.yzs.zag.zi8.cy4.1dvw.4zq.5.11ci.188z.19ue.1e89.12v7.jij.6x.1ix.1l.1.19bs.1bdi.j5a.9o9.ypw.1ehj.1e1n.1bi6.1c1p.n1t.1d8.te7.17ow.uob.mw6.2.1eis.4ed.fqm.19l5.qju.16.jaf.1d6a.mhf.1duo.0.2.0.zvi.5.1.5.nqf.16q7.w4v.peg.90m.xno.0.yzn.1ekc.1.12ic.4.odr.0.hc1.0.7xe.0.wev.5.2.5.ajb.39.13oa.1d7e.bbc.cs5.3.1byv.1bim.76c.8bn.xx1.urx.0.5d8.2bw.0.9wj.0.1kc.1.4db.4.10d.1.18yj.2.1.ewe.0.81k.9.2.2.0.3.1.2.3.1.1.0.0.14i.1.11h3.f44.18gz.1e36.1ejn.2.9sg.ccb.b7h.17l.x3u.vqg.u3s.140f.12i4.lj5.4.1790.z5w.6wp.1a2h.1dgl.r8x.1.2sa.1een.10hu.0.16ff.jpb.wqp.1a0c.cvk.vtz.16db.1a45.kpl.1.2.2.1.l3d.5.3.0.pvt.gc4.d5s.19ek.1aiw.wxa.7.7im.1cb1.3gi.1djm.eq7.yjv.7.1v7.13tf.j0o.tu.78v.19.0.nsd.1eke.3.14bz.1.x21.1.1cxy.1.7va.2.557.8.1.3.pke.hvc.1axc.1cfi.auq.rg8.0.4q.epg.1.n2y.0.1td.4.5m.4.928.2.2.no7.4.3.6.n19.ezl.rnj.9p0.xdl.hiq.3.hie.4jk.d2.qoq.p6c.bhp.2.47w.ry2.f9s.cps.116b.14zz.0.19a1.l6m.4.wcr.3.loj.3.be4.2.9cy.0.9g4.8.0.1.1ekf.79l.3.d2h.3.grf.2.kfi.2.13px.2.mc9.2.1.hir.0.131d.1q.1.1.0.1.4f4.0.0.0.0.0.0.0.0.0.0.0.0.3.nv0.7p9.2e.tph.15lk.18jg.378.12df.12eg.7.w8h.xnc.47m.1ejz.4a8.0.3.v4y.189s.174c.l5s.493.oga.quv.s9b.18hk.1boa.13yf.4u4.asq.1aj3.1ekf.1.1.1.0.1.1.0.2.d.sa.1.1.1.1.0.0.1.0.1.0.1.0.0.1.0.0.0.1.1.1.1"
			),
			reason:
				"two inserts of G1R1(a numeric(5, 2), b, c int4, d bool), keyed by a in its unit and by key(on(select(G1R1, d), b, c)), each projected from G1R1 at a parameter (`find { a: a, b: $p1, c: c, d: d }` and `find { a: a, b: b, c: c, d: $p3 }`), in one stratum: one INSERT over the UNION ALL of their rows, whose check of the selected key reads G1R1 at the UNION's columns, which keyValue held at no one value, so the change was refused BorrowRefused (unit a_numeric(5,2), a missing, binds nothing), where each insert alone compiles; the read is now keyed at each choice of the UNION's arms (analysis/isolation/borrows.ts armBindings). Found by lane RESULT-ORDER at seed 0x2feb7012, case 419, unshrunk (lane PHYS-NAMES)",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/write/oracle/oracle.test.ts#writeOracle:-:1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.11xc.0.0.0.0.0.0.0.pa8.0.0.pa8.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.cn4.0.0.0.cn4.0.0.0.1.2.0.0.1.pa8.2.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
			),
			reason:
				"a read-back `state G0R1 where a = $p0` of G0R1 (a, b, c, d int4), primary key [a, d] and candidate key (a, c), over { a: 0, b: 0, c: 0, d: 1 } and { a: 0, b: 0, c: 1, d: 0 }, p0 0: with a fixed, each key adds one field, so the result key is (a, c), c the lesser name, and the database delivers c 0 before c 1 where d orders them the other way; the oracle ordered every read-back by its relation's primary key, d (lane ORACLE-ORDER, seed 0xcff96cfb, case 204 shrunk, red at 92492635, before cdb81edc)",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/grizzle/src/adapter/wire/session.ts",
			original: '\t\t\t\tsteps.push({ _tag: "empty", stage })\n',
			replacement: "",
			why: "A session leaves the stages a flight that did not commit filled holding its rows, dead, until a later staged flight commits: the planted scoped merge's bound reading, run on that session after a refused staged call, commits and finds a stage of 8192 bytes, where every committed flight leaves every stage empty (lane COPY-PROOF, stages.ts emptiedProblems)."
		},
		{
			file: "packages/engine/src/write/program/stages.ts",
			original: "\t\t\tranks.set(heading, k + 1)\n",
			replacement: "\t\t\tranks.set(heading, k)\n",
			why: "Inputs of one heading in one write are no longer ranked, so they share one stage name: the census counts the installation's 8 (heading, rank) pairs in 6 names (lane COPY-PROOF, stages.ts censusProblems)."
		},
		{
			file: "packages/engine/src/runtime/write/transport.ts",
			original: '\t\treturn flight > transport.#flightBytes ? "staged" : "bound"\n',
			replacement: '\t\treturn "staged"\n',
			why: "Every call stages its inputs whatever its size, so the Bind reading under the transport in force sends COPYs and statements naming pg_temp, which a flight that stages nothing never does (lane COPY-PROOF, harness.ts runCase)."
		},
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
			why: "The two-flight property counts only a refusal of COMMIT itself as one at COMMIT, not one of the write's SET CONSTRAINTS ... IMMEDIATE before it (run.ts sendsImmediate): a deferred containment that statement refuses is diagnosed in a flight of its own ending ROLLBACK, which the property reads as a third flight of the attempt, failing the kept insert of G0R1 {0} over no fact of G0R0."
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
