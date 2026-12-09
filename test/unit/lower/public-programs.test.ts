/**
 * The optimized lowering of checked public programs builds only DAGs the validator admits.
 *
 * Each read is lowered as a template compiles it (program/compile.ts compileQuery): checked, its conservative artifact
 * lowered from the checked DAG, its optimized artifact from the checked DAG restated (everyParentTakes) and annotated
 * under the query's evidence (logical/annotate.ts queryEvidence). The optimized pipeline builds its DAG valid by
 * construction and checks nothing; the property reads the DAG it leaves back through the strict re-reader
 * (test/support/oracle/dag-validate.ts), so a rewrite that leaves a reader's checked claim unstated, an attachment's
 * delivered type or an order's keys, is the defect the re-reader raises, never a refusal of the program. The lowering
 * may refuse a program otherwise, which is not this property's subject, nor are the checker and the conservative
 * lowering.
 *
 * The rewrites this guards: an identity projection redirected onto its input hands its readers an input the demand pass
 * redefined, whose evidence the pass's analysis proves afresh (lower/optimize/simplify/rules.ts identityProjection). The readers that check that evidence are an option or bare attachment's child, by its card, and
 * a take, by the keys that make its order total. And a take whose wide payload is fetched late through a key of its
 * relation binds the rescan at every column of it the narrow stage carries, under every constant its occurrence states,
 * or the fetched rows prove no key its outer order covers (lower/optimize/late-fetch). And a rewrite that fixes a
 * further column of every arm of a union to a literal, a self-join removal, leaves the union keyed by the telling
 * columns its first analysis chose, which an order the checker completed over its key covers (ir/rel.ts Telling). The
 * reads are generated public programs (oracle/public/generate.ts), and planted ones beside them for the take over an
 * identity and the late fetch, which the generator's orders over every column rarely bring about. A third search holds
 * R07 (lower/optimize/closed) to its statement: a roster match a plain match also binds is dropped, and one an import
 * bound to its variable alone reads is lowered.
 *
 * Oracle: the strict DAG re-reader and the lowering's own audit (checkedLowering), a specification of a valid DAG; and
 * R07's statement, which no Closed occurrence may outlive.
 *
 * Features: an option or bare child, and a take, over an identity projection's input; a take's payload fetched late;
 * each roster form.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, followed, shuffled } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { closedId } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { Id } from "#test/support/ids.ts"
import { buildRoot, buildSchema } from "#test/support/oracle/public/build.ts"
import { caseSketchGen, resolveCase } from "#test/support/oracle/public/generate.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import {
	type HandleName,
	handleNames,
	lowered,
	type LoweringFeature,
	lowersValid,
	plantedGen,
	plantedRead,
	type RosterFeature
} from "#test/unit/lower/public-programs.fixtures.ts"

/**
 * The optimized lowering of checked public programs builds no DAG that breaks a rule for a generated read.
 *
 * Budget: 300 runs and 300 steered cases, what its suite stated before it became a property
 * (test/unit/lower/public-programs.test.ts:266 at 8cad5bce, its runs and its coverage's cases).
 */
export const theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead =
	property.explore(followed(caseSketchGen, resolveCase), {
		needs: {},
		budget: { floor: 75, steered: 300 },
		situations: [
			"an option or bare child over an identity projection's input"
		] satisfies ReadonlyArray<Reached<LoweringFeature>>,
		check:
			(_, n: Case<LoweringFeature>) =>
			([, c]) =>
				Effect.sync(() => {
					const built = buildSchema(c.schema)
					for (const read of c.reads) {
						if (read.kind === "query") {
							lowersValid(built.schema, buildRoot(built, built.schema, read.query), n, () =>
								printCase(c)
							)
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "the strict DAG re-reader and the lowering's audit (checkedLowering)"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.2.1.2.1.1.1.2.1.0.1.1.1.1.1.0.1.1.0.1.2.1.1.1.0.0.1.2.1.0.1.0.0.1.2.1.0.1.0.1.2.0.1.2.0.1.0.1.1.1.0.0.0.1.1.1.0.3.0.1.c.se.qqz.18px.1.alg.3.ybo.11z.11d3.db7.ds2.1aqq.9kq.dej.8zs.65k.1.7tr.f4z.106w.prf.7ke.xuy.fdr.vsu.179z.1egw.yna.usg.zs9.158c.1.3.do4.0.1bex.f96.1a9y.1114.jm9.7eg.3w.fat.gzq.4x5.eub.4yp.1418.1eew.vru.9qz.gyr.m0z.165f.m30.zh.1ehg.lbb.1dve.1egg.cfv.kyi.4b5.837.2wo.0.3me.riz.ik2.4tp.ne.1egh.mp9.d5t.1aql.ett.dpw.dw.12en.1aok.2i4.llv.xa4.wi6.pbn.zt.wlj.18w9.4rd.swo.10oo.14vg.aip.19uj.13my.1c1j.ae.7cg.61.1hd.1918.3b.bsy.fqr.6sb.1efr.18fp.n6u.ib4.1ch7.ohu.73s.14aw.14cq.2g.fk4.1ehm.c.fd6.sz2.jwa.1eke.u9n.yip.l7y.esb.1.1590.sxw.17zc.cfs.hel.0.0.1.40t.qws.io7.1.42k.19ky.1.nel.0.1.3dy.f37.qji.cw7.zh8.1.1e3z.19pw.7xv.anw.1alz.cym.hso.pwl.oja.1j.1ci3.fzd.7.0.j4x.1ek4.sve.zi7.1d64.8ei.1.12ki.128u.ekr.49l.2.ft.ta3.17gj.16fm.up1.22x.9ox.1dfa.1ego.drz.1d4a.b8u.2v7.j52.1csx.11wj.r4l.16y8.17g6.1433.p9y.1eka.2b7.64m.15im.c9v.9cf.1yu.9.r8k.cny.gp9.6x.zw.65v.si1.181e.1af0.u43.e4.1bir.1ekf.1bqe.u4y.oas.ruq.yit.10o9.1ekc.yoo.6um.1dws.18n9.1n.jxw.11u4.g6i.d5x.12sb.evj.as0.hwj.2.m6d.16xs.a4j.yy0.f2j.ud9.96j.14zb.14kp.gxe.r8l.19cy.1bm1.1.b3w.yh.mig.2r6.2ru.1au3.1cz7.1.1cjw.azq.12ef.1bej.1a98.uaq.8p9.9b8.hzk.112f.hpc.1b7u.6t.13e7.165k.12po.14vs.fbc.1ck9.8gq.1.7bz.lh9.pi4.wuy.itn.11gq.13ki.acs.9tl.ybi.1bfe.xsr.113n.119x.dzi.6tn.174a.0.ma8.m3.bvk.pl.1352.7mx.sme.qxq.88a.dl2.2h4.j3.1eke.43e.ro5.10uu.1b2h.b7b.pay.jl7.z67.7.15yo.1ekf.1ekc.zrg.1ad1.opc.12v2.xq.tvs.8mj.1aau.1dt.1cuu.js7.fmk.1ff.swe.19wu.viz.17n1.tbo.1dfi.1l.4k1.2pz.vf3.vfz.3q2.mus.zay.0.jdk.cco.j6q.w0q.18pi.uvt.bme.hra.1bgb.prt.1di0.36.dr3.1egs.4tb.q04.17by.qtf.0.0.1.5.1.5.2.0.1.0.1.2.1.3.0.2.0.0.3.0.2.1.3.1.3.1.1.3.0.0.4.2.1.0.0.0.0.0"
				),
				reason:
					"a union of two rules each reading DateEq's CharacterLength under a different Arrayoverlap, and a second occurrence of DateEq at Diagonal (a key) equated to it, ordered by InetMerge alone: the union's key (InetMerge) rests on the Diagonal key's rows fixing Arrayoverlap apart (ir/keys.ts KeyedSeparation), and once the existence pass made the second occurrence a semi-join's right, the left column's provenance named only the left's scan, so the annotated union lost the key; a semi-join's left column paired with a right column is read from the right's witnessing row too (logical/props.ts SemiJoin provenance; N-FX)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.3.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0"
				),
				reason:
					"a union of two counts grouped by Bool, each arm at Bool = 0 (1) and Bool = $p0_0 ($p0_1), its result ordered by column0, the key its arms' literals tell apart: the constant columns read Bool as the parameter, `$p0_0 = 0` left and column0 projected as $p0_0, so since fafc65db0a, whose claims are each pass's output's analysis, the union proved no key in column0 and the order broke the DAG's rule (rotating 0xb475cf76, case 150). A column's canonical value is its most specific name, a literal over a parameter (lower/optimize/propagate fixings)",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.4.0.0.0.0.0.0.0.35s.0.0.0.0.0.0.3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.xpn.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.guu.0.1.0.0.0.0.0.0.0.0.0.2.0.6bk.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.1.0.1.0.2.2.1.0.1.0.0.0.0.0.0.0.0"
				),
				reason:
					"a union of two arms, Bool's Red (Green) beside Rel0x0, keyed by Bool, and the relation parameter rel2_0 at its Bool and field1, side0 the literal 0 (1), its result ordered by (column0, side0), the key the arms' column0 and their literals make: R02 reads Rel0x0 as an existence test of rel2_0's rows, and the semi-join kept none of its key's determination of field1, so, since fafc65db0a's claims are their output's analysis, each arm was keyed by (column0, column1) alone and the order no total order of what the DAG proves (rotating 0xc1c125c3, case 89, red at fafc65db0a's own tip, main d3bb3996b lowers it). A semi-join keeps its right side's dependencies among its paired columns (logical/props.ts pairedDependencies)",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.0.1.0.1.0.0.1.0.0.1.2.1.2.1.0.0.1.2.1.2.1.0.1.0.1.2.1.0.1.2.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.3.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.2.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.xpn.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.guu.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.2.2.2.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1"
				),
				reason:
					"a union of two rules over Rel0x0 at Bool = $p2_0 ($p2_1), each finding column0 and column1 copies of Bool and column2, taken first by (column1, column2): the checker completed the order over the key (column0, column2), column1 of column0's class, and constant propagation made both copies the arm's parameter, two outputs of one value no class held, so each arm, and the union, lost column0 = column1 and the take's order covered no key of what the DAG proves (rotating 0xb0cdb3bd, case 10). A projection's outputs of one parameter or one outer column, values known only by their names, are equal as copies of one column are (logical/props.ts projectProps, unknownValue)",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.0.0.1.0.1.0.0.1.0.1.2.1.0.1.0.1.2.1.0.1.2.1.2.0.1.0.1.0.1.2.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.b8k.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.2.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.cn4.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.1.0.0.0.1.0.0"
				),
				reason:
					"an attached child's take(1) by Bool over a scan of Rel0x0, keyed by Bool, whose fixed0 is bound to Bool's variable and held at $p1_0: constant propagation states Bool = $p1_0 beside Bool's binding and reads the projected Bool as $p1_0, so the projection no longer copied the key, and the region, whose key Bool its binding gave, proved no key the order covers, so the take's order was no total order of what the DAG proves (rotating 0x72128525, case 175). A column a constant fixes is given by the constant, whether or not a variable is bound to it too (logical/props.ts regionProps givenBy)",
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.2.1.0.0.1.0.1.2.1.2.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.2.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.2.2.2.2.0.2.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"an array attachment ordered by Bool whose child, a fold of Rel0x0 by fixed0 and field0, is correlated to its parent at fixed0, which the parent holds at $p1_2: constant propagation states fixed0 = $p1_2 beside its binding and reads the child's projected fixed0 as $p1_2, so the projection no longer copied the fold's key, and the fold, whose fixed0 its binding alone gave, was keyed by (fixed0, field0) with fixed0 unfixed, so the attachment's order was no total order of what the DAG proves (rotating 0x2f0300f6, case 25). A column a constant fixes is a determinant of its own, which gives the variables bound to it (logical/props.ts regionProps fixings)",
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:2.0.1.0.0.1.0.1.0.1.2.1.0.1.2.0.1.0.1.2.1.2.1.0.1.0.1.0.0.1.0.0.1.0.0.1.0.1.0.1.2.1.0.1.0.1.2.1.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.mh4.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"a match of Rel0x0, keyed by Bool, a text of the pattern ^.{0,2}$, and by its handle field0, at Bool = $p0_0, finding {Bool, column0, column1} taken first by all three and paged by one: constant propagation read the found Bool as the parameter at Bool's refined text, a copy of the filter's parameter under its label e2, so the projection and the filter held two expressions labelled e2, and a comparison parameter stood at a refined text: the DAG broke its rules of one expression under each label and of a comparison parameter at its base type (rotating 0x89ec980f, case 82). A parameter read at a column's refined text is held (ir/expr.ts ParamRole), an expression of its own built under a fresh label (lower/optimize/propagate heldAs)",
				since: "2026-12-02"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:1.0:2.1.0.0.1.0.1.0.1.0.0.1.0.1.2.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.2.0.1.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.cn4.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"a match of Rel0x0, keyed by Bool and by its float8 field0, finding {Bool, column0, column1, column2} with column0 its field0 and column1 its handle field1, named stage0, an array attachment counting Rel0x0 at field0 = p.column0, ordered by all four and paged by one: the conservative statement's set boundary, its rows a set of facts, is grouped by each target and by column0's zero sign (ir/compare.ts factSet), and the refined output's domain cast (conservative/refined.ts castBody) cast its handle target column1 where the GROUP BY read column1 uncast, so the core claimed its facts and was grouped by an expression none of its targets is (G-LAWS, PAGE-NEGZERO-DISTINCT). A core edited target by target is grouped as it now reads, its targets and each zero sign of a target as it now reads (ir/compare.ts regroupedFacts)",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:1.0:3.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.0.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.2.1.0.0.1.2.1.0.1.0.0.1.2.1.2.1.0.1.2.1.0.1.0.1.0.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0"
				),
				reason:
					"two matches of Rel0x0, keyed by Bool, finding its float8 field0 as column0, named stage0, an array attachment matching Rel0x0 twice at field0 = p.column0, taken first by all four, and in it an attachment at Bool = p.Bool: the conservative statement reads a float in its canonical form (x + '0'::double precision, no -0 in any row) as a derived table's column, and a set boundary over that table, its rows a set of facts, was grouped by the column's zero sign, which splits nothing, as ir/compare.ts factSet read noNegativeZero off the boundary's own target, the derived table's column; the audit, reading a target through the derived table it names (verify/rows.ts deliveredAt), refused it (G-LAWS, FACTSET-THROUGH-PROJECTION). A target naming a derived table's column is no -0 where that table's core delivers it in its canonical form (sql/build.ts noNegativeZeroOver)",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:2.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.1.2.1.2.1.0.0.1.0.1.0.1.0.0.1.0.1.0.1.2.1.2.1.0.1.2.1.2.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.3.0.0.0.0.1beo.pa8.0.0.0.0.0.2.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.guu.0.0.0.guu.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a match of Rel1x0, keyed by (Bool, field0) and by its handle field1, at Bool = $p0_0, finding its vector field0 as Bool, taken first by (column0, column1, Bool) and ordered again by (Bool, column0, column1): the checker completed the outer order to Bool, a key once the constant fixes the stored Bool, and the late fetch read the vector again through field1 with none of the occurrence's constants, so the fetched rows proved no key but column0 and the outer order was no total order of what the DAG proves (rotating 0xd2e56e51, case 344). A late fetch reads its relation again under the constants its occurrence states (lower/optimize/late-fetch Plan occurrence)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.3.0.0.0.3.0.0.0.0.0.0.0.1.0.3.1.1.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.35s.0.0.0.0.0.0.2.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.1.1.0.0"
				),
				reason:
					"a union of two arms, each Rel0x0, keyed by Bool and by field0, matched again at its key field0 with range40 at [0,1) ([1,3)), side0 the literal 0 (1), its result ordered as the checker completed it over (Bool, side0), Bool a key of each arm and side0 the literal telling the arms apart: the self-join removal reads the second match as the first's row, so each arm fixes column2 to its range too, and the union's analysis chose its telling columns again, column2 now first in heading order, so the union proved (Bool, column2) and (column0, column2) alone and the completed order was no total order of what the DAG proves (rotating 0x4fe8e3ce, case 229). A union keeps the telling columns its first analysis chose (ir/rel.ts Telling)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.0.0.0.pa8.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"read 1, a union of two arms, each Rel0x0 at Bool = $p1_0 ($p1_2) matched again at its key field1 with field0 = $p1_1 ($p1_3), filtered at field0 = 0 (1), its result ordered by Bool, the key its arms' literals tell apart: the self-join removal holds field0 at $p1_1 in the region, and the filter's `field0 = 0` was read as `$p1_1 = 0`, so the union proved no key in Bool and the order broke the DAG's rule (N-SQL, rotating 0x12301692, case 111). A filter's conjunct keeps the column it fixes at a literal (lower/optimize/propagate readFilter, literalFixings)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.2.1.0.0.1.0.1.2.1.0.0.0.1.0.1.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.1.3.xpn.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.5ma.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.1.0.0.0.0"
				),
				reason:
					"a union of two counts of Rel2x0's rows grouped by Bool, keyed by Bool, and field0, Bool held at $p0_0 ($p0_1) and fixed0 at 0 (1), its result's order completed over the key the arms' scans of Rel2x0 at its key Bool told apart, fixed0 apart (ir/keys.ts KeyedSeparation): constant propagation reads each arm's Bool as its parameter, no column of the scan, so the optimized union proved no key the order covers (red at N-FX's first keyed separation, floor stream 0xc03843a6, case 24). A column an arm fixes per evaluation tells no rows apart by its scan (logical/props.ts unionProps keyedSeparation)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\t\t...pairs.flatMap((pair) => (pair.left === c ? provenanceOf(right, pair.right) : []))\n",
				replacement: "",
				why: "A semi-join's provenance the left's alone: the kept case's union reads its InetMerge from DateEq's Diagonal key through a semi-join's right, and without that provenance no keyed separation tells its arms apart, so the order by InetMerge covers no key."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: "\t\t\t\t\t\t\t\t\t...literalFixings(c, node.input),\n",
				replacement: "",
				why: "A filter's literal fixing reads its column as the value its input holds it at: the kept case's `field0 = 0`, over a region a self-join removal holds field0 at $p1_1 in, is read as `$p1_1 = 0`, so each arm holds Bool at a parameter of its own, the union proves no key in Bool, and its result's order by Bool is no total order (0x12301692, case 111)."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\t\t\t\t(e) => fixedNames(a, e.column).length > 0 || fixedNames(b, e.column).length > 0\n",
				replacement: "\t\t\t\t\t\t() => false\n",
				why: "A keyed separation read through a column an arm fixes per evaluation: Rel2x0's counts at Bool = $p0_0 and $p0_1, fixed0 apart, keyed by Bool, whose order constant propagation leaves no total order of what the optimized DAG proves; the kept case fails."
			},
			{
				file: "packages/engine/src/lower/optimize/late-fetch/index.ts",
				original:
					"\t\tconstants: plan.occurrence.constants.map((k) => ({ column: k.column, expr: restated(k.expr) }))\n",
				replacement: "\t\tconstants: []\n",
				why: "A late fetch reads its relation again under no constant: the kept case's rescan of Rel1x0 through field1 leaves the stored Bool free, which $p0_0 fixes in the occurrence it re-reads, so the fetched rows are keyed by column0 alone and the outer order on Bool is no total order of what the DAG proves."
			},
			{
				file: "packages/engine/src/ir/compare.ts",
				original:
					"\treturn { ...edited, groupBy: [...edited.targets.map((t) => t.expr), ...signs] }\n",
				replacement: "\treturn edited\n",
				why: "A core edited target by target keeps its GROUP BY: the set boundary of the kept case whose attachment counts Rel0x0 at field0 = p.column0, whose handle target column1 the refined output's domain cast casts, is grouped by column1 uncast, and the audit refuses a core that claims its facts and is grouped by an expression none of its targets is."
			},
			{
				file: "packages/engine/src/ir/compare.ts",
				original:
					"\tconst signs = zeroSigns(columns.filter((c) => !noNegativeZeroOver(c.target.expr, from)))\n",
				replacement: "\tconst signs = zeroSigns(columns)\n",
				why: "A float in its canonical form keeps its zero sign as a term of a set of facts: a read whose head merges a float, its canonical zero +0 in every row, is grouped by that zero's sign, which splits nothing, and the audit refuses a core grouped by the sign of a target that is no -0 in any row."
			},
			{
				file: "packages/engine/src/sql/build.ts",
				original: "\t\treturn delivered !== undefined && noNegativeZero(delivered.expr)\n",
				replacement: "\t\treturn false\n",
				why: "A derived table's column is read as itself, never as the expression its core delivers: in the kept case whose attachment matches Rel0x0 twice at field0 = p.column0, the set boundary over the derived table delivering a float in its canonical form is grouped by that column's zero sign, and the audit refuses a core grouped by the sign of a target its derived table delivers as no -0 in any row."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\tconst needs = constant.get(c)\n",
				replacement: "\t\t\tconst needs = varsAt.has(c) ? undefined : constant.get(c)\n",
				why: "A column a constant fixes and a variable is bound to is given by the variable: the kept case's region, whose key Bool propagation states at $p1_0 beside its binding, proves no key once the projection reads Bool as $p1_0, and the take's order on Bool is no total order of what the DAG proves."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\tfor (const d of [...determinantsOf(src), ...fixings]) {\n",
				replacement: "\t\tfor (const d of determinantsOf(src)) {\n",
				why: "A column a constant fixes gives nothing beyond the source's own determinants: the second kept case's fold, whose fixed0 propagation states at $p1_2 beside its binding, is keyed by (fixed0, field0) with fixed0 unfixed, and the attachment's order on Bool is no total order of what the DAG proves."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: "\t\treturn f === undefined || literal.has(f.column)\n",
				replacement: "\t\treturn f === undefined\n",
				why: "A column a conjunct equates with a literal read as the parameter another conjunct equates it with: the kept union's arms project the parameters, no literal tells them apart, and its order on column0 is no total order of what the DAG proves."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\tconst value = name === undefined ? undefined : unknownValue(name)\n",
				replacement: "\t\t\tconst value = undefined\n",
				why: "A projection's outputs of one parameter are no class: the kept union's arms, whose copies of Bool constant propagation made the parameter, lose column0 = column1, and the take's order on (column1, column2) covers no key of what the DAG proves."
			},
			{
				file: "packages/engine/src/query/build/rule.ts",
				original: "\t\t\tif (!ref.scope.active) {",
				replacement: "\t\t\tif (ref.scope.active) {",
				why: "Operator mutant (negation) at packages/engine/src/query/build/rule.ts:311 in finishRule: `!ref.scope.active` becomes `ref.scope.active`; the property fails (lane CATCH, grizzle 0baff5d6)."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: '\t\t\t? ed.expr({ ...value, role: "held", type: column })\n',
				replacement: '\t\t\t? { ...value, role: "held", type: column }\n',
				why: "A parameter read at a column's refined text is an expression under its own label: in the kept case whose Bool is a text of the pattern ^.{0,2}$, the projection reads the found Bool as a copy of the filter's $p0_0, labelled e2 as the filter's is, and the DAG holds two expressions under one label."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: '\t\t\t? ed.expr({ ...value, role: "held", type: column })\n',
				replacement: "\t\t\t? ed.expr({ ...value, type: column })\n",
				why: "A parameter read at a column's refined text is held, never a comparison's: in the kept case whose Bool is a text of the pattern ^.{0,2}$, the projection reads the found Bool as a comparison parameter at Bool's refined text, and the DAG holds a comparison parameter at a refined text."
			}
		]
	})

/** The optimized lowering of checked public programs builds no DAG that breaks a rule for a planted read. */
export const theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAPlantedRead =
	property.exhaust(finite(plantedGen), {
		needs: {},
		situations: [
			"an option or bare child over an identity projection's input",
			"a take over an identity projection's input",
			"a take's payload fetched late"
		] satisfies ReadonlyArray<Reached<LoweringFeature>>,
		check: (_, n: Case<LoweringFeature>) => (p) =>
			Effect.sync(() => {
				const { schema: planted, read } = plantedRead(p)
				lowersValid(planted, read, n, () => Formatter.format(p))
			}),
		oracle: {
			kind: "specification",
			name: "the strict DAG re-reader and the lowering's audit (checkedLowering)"
		},
		box: "takes of the first one to three items over every found column set, filtered or not, ordered by each found column either way; routes with one to three scans of Stop in a child that finds nothing; and takes of the first one to three probes by time and route, ordered again by reading and time",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/late-fetch/index.ts",
				original:
					"\t\t\t...plan.alsoCarried.map(([source, col]) => ({ column: source, var: varOf(col) }))\n",
				replacement: "",
				why: "A late fetch binds the rescan at its key and payload alone: a planted take of probes fetches the vector reading through Probe's key route and leaves at, which the narrow stage carries, free in the rescan, so the fetched rows are keyed by route alone and the outer order on (reading, at) is no total order of what the DAG proves."
			}
		]
	})

/**
 * The optimized lowering of checked public programs lowers a roster match an import bound to its variable reads, and
 * drops one a plain match also binds.
 *
 * Budget: 40 runs and 40 steered cases, what its suite stated before it became a property
 * (test/unit/lower/public-programs.test.ts:336 at 8cad5bce, its runs and its coverage's cases).
 */
export const theOptimizedLoweringOfCheckedPublicProgramsLowersARosterMatchAnImportBoundToItsVariableReadsAndDropsOneAPlainMatchAlsoBinds =
	property.explore(
		(source) => {
			/** Two to four distinct handles in any order: one, and one to three of the others. */
			const first = source.draw(element(handleNames))
			const handles: readonly [HandleName, ...HandleName[]] = [
				first,
				...source.draw(
					shuffled(
						Arr.filter(handleNames, (h) => h !== first),
						{ min: 1, max: 3 }
					)
				)
			]
			return { handles, twin: source.draw(boolean) }
		},
		{
			needs: {},
			budget: { floor: 10, steered: 40 },
			situations: [
				"an import bound to a variable only a roster match binds",
				"roster match dropped beside a plain binder"
			] satisfies ReadonlyArray<Reached<RosterFeature>>,
			check:
				(_, n: Case<RosterFeature>) =>
				({ handles, twin }) =>
					Effect.sync(() => {
						const Tier = closed.ordered("Tier", handles)
						const Item = relation("Item", { id: Id, tier: closedId(Tier) }, ["id"])
						const Plant = schema("Plant", [Tier, Item], [])
						/** The items of the tier a parameter names, by their tier. */
						const ofTier = query(Plant).rule((r) => {
							const { tier } = v(Item, "item")
							return r
								.match(Item, { tier })
								.where(r.eq(tier, r.param("k", closedId(Tier))))
								.find({ tier })
						})
						const read = query(Plant).rule((r) => {
							const { id: x } = v(Tier, "tier")
							const matched = r.match(Tier, { id: x })
							const { id } = v(Item, "item")
							return (twin ? matched.match(Item, { id, tier: x }) : matched)
								.match(ofTier.bind({ k: x }), { tier: x })
								.find({ x })
						})
						const l = lowered(Plant, read)
						assert.ok(
							l.kind === "lowered",
							"the checker and the conservative lowering admit the read"
						)
						if (!l.optimized.ok) {
							assert.fail(`the optimized lowering refused: ${l.optimized.error.message}`)
						}
						if (!twin) {
							n.note("an import bound to a variable only a roster match binds")
							return
						}
						const dag = l.optimized.value.query.dag
						const closedSources = Arr.flatMap(topoOrder(dag), (node) =>
							node.kind === "MatchRegion"
								? Arr.filter(node.occurrences, (o) => o.source.kind === "Closed")
								: []
						)
						assert.deepEqual(
							closedSources,
							[],
							"R07 drops the roster match a plain match also binds"
						)
						n.note("roster match dropped beside a plain binder")
					}),
			oracle: {
				kind: "specification",
				name: "R07: a roster match a plain match also binds is dropped, one an import alone reads is lowered"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/closed/index.ts",
					original: "\t\tevidence === undefined ||",
					replacement: '\t\tevidence === undefined ||\n\t\tevidence.kind === "roster" ||',
					why: "R07 takes no roster occurrence for a membership, so a roster match a plain match also binds is kept; the public-programs-roster search fails."
				}
			]
		}
	)
