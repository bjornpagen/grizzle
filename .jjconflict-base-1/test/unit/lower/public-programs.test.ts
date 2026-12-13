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
 * redefined, whose evidence the pass's analysis proves afresh (lower/optimize/simplify/rules.ts identityProjection). The readers that check that evidence are a bare attachment's child, by its card, and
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
 * Features: a bare child, and a take, over an identity projection's input; a take's payload fetched late;
 * each roster form.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, followed, shuffled } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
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
		situations: [] satisfies ReadonlyArray<Reached<LoweringFeature>>,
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
					"a union of two counts grouped by Bool, each arm at Bool = 0 (1) and Bool = $p0_0 ($p0_1), its result ordered by column0, the key its arms' literals tell apart: the constant columns read Bool as the parameter, `$p0_0 = 0` left and column0 projected as $p0_0, so since fafc65db0a, whose claims are each pass's output's analysis, the union proved no key in column0 and the order broke the DAG's rule (rotating 0xb475cf76, case 150). `$p0_0 = 0` is a value attribute fixed to both, so the projected parameter holds 0 too (logical/props.ts ValueClasses, equalValues)",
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
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:2.1.0.0.1.0.1.0.1.0.0.1.0.1.2.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.2.0.1.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.cn4.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"a match of Rel0x0, keyed by Bool and by its float8 field0, finding {Bool, column0, column1, column2} with column0 its field0 and column1 its handle field1, named stage0, an array attachment counting Rel0x0 at field0 = p.column0, ordered by all four and paged by one: the conservative statement's set boundary, its rows a set of facts, is grouped by each target and by column0's zero sign (ir/compare.ts factSet), and the refined output's domain cast (conservative/refined.ts castBody) cast its handle target column1 where the GROUP BY read column1 uncast, so the core claimed its facts and was grouped by an expression none of its targets is (G-LAWS, PAGE-NEGZERO-DISTINCT). A core edited target by target is grouped as it now reads, its targets and each zero sign of a target as it now reads (ir/compare.ts regroupedFacts)",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:3.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.0.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.2.1.0.0.1.2.1.0.1.0.0.1.2.1.2.1.0.1.2.1.0.1.0.1.0.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0"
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
					"read 1, a union of two arms, each Rel0x0 at Bool = $p1_0 ($p1_2) matched again at its key field1 with field0 = $p1_1 ($p1_3), filtered at field0 = 0 (1), its result ordered by Bool, the key its arms' literals tell apart: the self-join removal holds field0 at $p1_1 in the region, and the filter's `field0 = 0` was read as `$p1_1 = 0`, so the union proved no key in Bool and the order broke the DAG's rule (N-SQL, rotating 0x12301692, case 111). A filter's conjunct of two values is a value attribute fixed to both, one value class with the region's field0 (logical/props.ts ValueClasses, equalValues)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.2.1.0.0.1.0.1.2.1.0.0.0.1.0.1.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.1.3.xpn.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.5ma.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.1.0.0.0.0"
				),
				reason:
					"a union of two counts of Rel2x0's rows grouped by Bool, keyed by Bool, and field0, Bool held at $p0_0 ($p0_1) and fixed0 at 0 (1), its result's order completed over the key the arms' scans of Rel2x0 at its key Bool told apart, fixed0 apart (ir/keys.ts KeyedSeparation): constant propagation reads each arm's Bool as its parameter, no column of the scan, so the optimized union proved no key the order covers (red at N-FX's first keyed separation, floor stream 0xc03843a6, case 24). A projection's value a constant names is read from the scan its column reads (logical/props.ts projectProps namedProvenance)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.1.0.1.2.1.0.1.2.1.1.1.2.1.0.0.1.2.1.1.1.1.1.2.0.1.2.1.1.1.1.1.2.1.0.1.2.1.1.1.2.0.0.1.2.1.1.1.2.1.1.0.0.1.1.1.0.1.2.0.1.2.k.8q.qxe.1e57.1.akd.2.s3g.fak.e.par.k2s.17ko.jz7.4.x7g.12hx.ref.puu.n6.17ev.15j2.lkj.3kp.6a1.97o.13eb.t5z.18h0.0.112f.nys.wtq.1ek8.iui.d2t.9v7.12mp.1a3g.2.y0f.6n.1eke.13j2.trj.dm.yv0.wx7.85q.1c0t.wzk.13kc.2w6.3bs.vq1.1260.7k2.x.iu5.fts.zcq.ldr.9dz.vwc.119s.275.14qc.1ekd.k1y.bk1.6q.3.3.1ekd.nx2.17bd.fxu.z8y.uix.xci.7i3.zwo.uoh.1.yiq.ty5.s40.gdg.1d8y.cl4.sen.o4s.8cc.shh.ef7.1clw.1081.19dw.14xd.mlc.grr.msx.toj.mc1.17g2.lac.467.1e7c.1ek8.mj1.1bfu.smf.13fl.14x8.6g0.wvi.p8f.34.dys.tav.pqa.wl2.17wt.kb4.ebe.15vs.13i7.pk4.1333.14e8.ihj.11sl.1afp.i9e.of6.18tx.35w.fq2.jvf.dw9.uuk.8fn.q4r.1lg.rof.cx3.hz2.f.10zb.1dsz.13il.156e.q6n.1ejw.1131.g53.wlo.1b4x.194e.gcw.kc7.nbe.7m6.1deu.k8f.7hm.0.0.0.1.9fs.iqg.1eh2.1.1egs.149s.0.2.c.61q.11vy.h5a.1oy.qbf.423.2dx.n0p.wzl.2jk.3.x14.1576.fln.1e7j.1ehc.nqd.fvd.z0h.itx.1204.1ek5.3.1bec.sxq.m8h.3ki.3ki.mb6.16jy.mls.5ij.2.qih.n7d.ati.wtd.kfx.77r.byu.d0t.2.1dnr.bui.xm2.498.afa.19lv.19g4.1egl.9e3.9rm.1ejt.4xt.1eid.ddd.1d1e.zjk.mxu.q5r.cbr.as3.nvw.ag9.39b.jo2.zvt.1bbr.1ba5.29u.w9b.uww.fut.gxt.g9j.thp.wih.9up.uee.1cgi.199s.12c6.g46.z6f.1ekd.5a9.jwj.1di1.5rm.u4a.oca.ih2.1cnd.1bcv.16j1.6.sl2.10z1.bvl.m.q5e.7.h4j.8wv.1.y5w.d6k.t86.vrp.9ve.7e8.xwq.6kg.0.1cse.1e6r.q72.18o4.9hx.1e6.2.jo1.5za.d0i.6.1vp.x8h.ngi.y03.hr9.19ye.kb1.21x.139y.19jw.18vs.xx3.w9n.haa.3ku.yp9.xri.zc7.16xu.su3.0.1ay3.19lk.gpg.0.l3j.rcg.av7.4.5ir.fqs.z6e.ljz.hf8.12ro.wkv.7fr.3.d0d.1j0.4u7.a2z.8d5.ywk.foj.bbw.5sa.13r.5br.qdp.uim.192w.10ca.rr8.h6u.ese.u2t.1e95.82x.820.79l.1e68.12ry.13uq.uvn.15qj.1508.zqq.9fj.p30.169q.mwr.n.uei.5c5.bt1.y3a.ba8.2it.qms.pdn.54c.2p9.4p6.u0h.zey.47k.m2x.171l.19yn.1w7.1bpe.6ui.3h.16vb.gxh.sfy.msn.16jf.vqp.m6w.2oc.16ig.p1e.hxx.wiz.mi.1ekf.1887.d.lqy.1e2f.1d9g.m7d.eew.gks.329.14f9.q57.18rj.xn1.i3z.qvi.f6p.18d3.u5q.1b8g.173x.15z9.w5l.16z8.2.45y.jem.11az.wgx.gi8.17nb.iog.178b.ngz.isd.0.1.1eh5.1.1.1cie.3.4ow.1.aow.h4d.0.2.o8u.6.1ekf.1338.13z.67.1c3a.10je.4hj.9fv.hmq.ok9.154s.fnh.1o7.gt5.7db.vm.kzy.d98.ol8.uqu.67u.3.11ri.587.f8n.vmb.761.wjq.eh5.vo9.82w.1.l79.1baw.1ca3.ci9.1.0.d.1by0.a4o.14vv.g97.9fb.t0.14q4.5bc.opo.lkh.1aec.xl0.u5b.13o3.ulg.3ew.1a.103u.19k4.b74.1d2b.bzq.nn1.tyz.hn0.ri8.12nu.760.1eke.2.2ar.vyc.o6y.cis.cs.yem.2im.16gs.ep7.jg1.jnl.cj8.f5p.0.pbe.cpl.1ekf.ydn.15u1.xe2.2.1bm9.6u1.9ef.x7d.g2e.gwo.d25.jh5.17jk.1ejx.cr7.1cru.nov.sq.13re.1212.17ry.4jz.kow.9tt.m1x.981.8h8.108o.2.9on.30y.18iy.13z3.jup.12cz.imi.d9.sux.v6v.gx2.x3m.t.m4d.x3h.pwq.n4a.1ekf.ucj.118m.1ee7.1024.10kb.n8m.t0p.sje.rie.69r.hg2.2g.11jj.2.kg3.ttf.seo.p3z.1.12ou.7u5.y5y.2jr.go2.tox.meq.1hy.1abx.17ae.5gt.w4y.2.17rw.1ko.qx7.vhx.1c0o.7rx.156m.qnd.10jc.11je.w7n.b0m.2bv.12m6.8z.1ekc.1edv.1ek2.2.62z.r61.1b5h.1ef1.iyb.s9n.jb4.a0.yp8.qnm.0.1.17og.1.0.0.1.13sl.0.2.r38.178a.4v3.tzd.vyp.10t2.xv8.hy6.1cip.moc.0.vzn.8ai.4sf.1.s.7rn.976.1ce0.5zu.1av1.1eka.1.119v.wf5.1eke.pz.2.wvj.19ry.1e81.12hy.9lv.ww.9vq.3fd.6ix.7tf.1ej2.pge.16ur.1dm0.1bi6.10e.2b.mdz.1act.ofm.d2y.gcl.46m.4rz.rj2.1eib.1cfl.nc1.w2g.1boj.yc4.10ih.183u.1ekf.13j2.46h.mfq.tmb.10yq.qxv.12fd.1een.18lr.1e8r.1ek2.cmm.1dzq.t8j.1489.2tr.icd.alz.1ek9.16k6.1eit.4na.wk8.621.7v9.lo.1n.ia1.1.80h.1372.1eke.1cs0.6m1.iwh.ru8.1z.3.5xl.ge3.4l6.uif.17ms.14.wss.jy0.iao.1.1acc.h81.5qo.15og.197f.2nv.ib.kuw.4ot.12ju.1ekb.1fx.6v7.3.1ejq.s5d.urk.1ejh.9xt.17yh.ym4.r6q.78s.nv2.198n.1b4.rop.i6w.v.e9a.3.4r7.6jk.25s.ve3.mwn.7tw.es7.1v0.1alo.1ekd.1dv0.cf2.ktp.tz1.yfv.ge2.1b97.5x.124z.p.11gu.1dg7.wnk.ipg.joe.1dyk.ucm.axb.aur.1ek9.11b6.iz.wft.49c.wm8.ze6.16h7.1c94.167s.l1m.e55.1ant.smn.euq.gou.156y.gcd.8t.wlg.os9.r8m.w95.aws.28u.ta5.8tq.6wj.18qg.10z6.lx7.oyp.1dt1.16yd.wvk.7ls.jd1.138p.15of.j8t.wwg.117g.vq7.1bxm.6wf.855.1bhp.1.2tc.9cz.qgi.skn.728.1.sk4.8dm.bnj.39j.bfu.89g.2j7.1.b1v.0.3.1ejn.bc4.5x.15vl.fbi.5f5.0.0.1.182z.0.1.4co.x4z.zxh.107.175v.2.1a45.96y.ik7.1bzh.1a31.op.1wx.5un.n5o.j08.198c.110c.1e76.1ebh.18fk.b32.dnh.14fx.udg.l4b.c.ema.b1u.0.1amv.an0.yi1.cmu.10ay.1dj1.1.4x3.1ekd.pf7.x5z.2.aiy.3.19oy.82x.n86.1e8j.1ekf.eqa.112j.oqg.10nu.iop.t0a.so2.12cx.f24.149k.1bwi.1dzp.18km.64n.1hf.1cwn.10mn.14yy.173z.xq0.152u.15uv.17qe.iq0.1sp.axl.17g4.apx.1ejw.lxl.11aq.p6n.kgm.143r.we7.q71.g6m.16qi.1bt4.0.1558.1d5x.j7h.o27.h13.19c2.iom.jpa.yex.i5b.lj.98l.hy3.oba.kxz.1.ec0.b.psw.xp0.oco.a2q.1dbg.10v4.1.1u9.xsa.17b9.90.g5w.5yw.haf.2.41.1ejl.xeq.sqs.9be.6pv.f1t.1dv6.0.1be3.odn.5fl.kqv.13yy.xdz.wa.c2t.2.1ejo.df6.4rg.2qh.oaq.5to.o0c.fpg.766.0.x8y.r7q.2g2.d6.hvy.djq.fqw.nj1.62k.107o.ydi.f1r.1cx5.98h.fui.2tu.6qh.11p2.1sx.dro.0.atc.4m3.127n.1ehi.url.j9h.4x8.f6q.2dz.j9t.5o2.cd4.nqy.s0b.127j.q2l.16k.xhg.11xc.15gf.17yj.xou.wsv.ns.dc.pkv.17am.thf.1dj.q04.ibm.1.vdd.1eef.d1r.otd.6mc.0.1.xgu.0.1.118g.4fj.1.1ec8.1e7y.9qh.1.16rd.43h.0.1.p0i.pmv.u49.129i.mbr.1x8.16td.znv.1bjy.iny.y62.1ekf.7xr.0.ri9.v0p.1e8t.3rd.2x.e45.2.m1.i76.47u.89.w5a.1csg.93x.o.1.ydv.atf.y5x.hf4.an4.qot.8xj.lvv.um7.824.ij2.1135.heo.s1r.0.880.1eke.5qf.138x.1my.lpp.drt.wm1.qe6.15y0.19ev.du.mw3.5lx.2.5mq.0.1ddg.5hy.0.0.t1s.pr6.1dva.18fo.orf.103l.1.2c.6yz.tch.11rc.lqx.z0l.17rn.3di.9tz.myy.dun.bqn.1091.3.1eje.lan.5ia.1590.z53.aa9.fhp.zz6.jsk.112k.7pb.4zx.1cft.10x6.1ej6.12vb.j8b.1cny.7nn.3xl.1ejz.q3i.y26.pwr.jft.b99.1c8m.3fh.e6a.w7g.1976.16c.yyi.12nz.lku.1017.4nb.fw9.bzy.19ln.aiu.19qx.4hs.j.ow8.1c72.fl5.m88.11nd.1aou.1ds3.68p.1cq0.pkj.9vu.td2.uke.182e.9mn.1cz2.ymc.ypl.fuu.xhl.f3d.tcq.129f.1eke.af5.mym.eeb.1coe.avc.18id.1abh.8x5.yws.7hx.25w.ffq.n.goz.lv.w0u.lt3.6u7.1ein.6qp.qto.1e5j.12cd.uq7.1267.0.0.1.17o0.0.2.141v.bl4.yr6.191h.1.8a7.155k.2m2.0.0.0.frw.ojk.dol.3.ine.1bj4.16gl.o1h.feq.8m6.eyx.se7.17ol.2.ui.a0.iwi.332.186v.fnj.18c7.yev.1.13jf.o9g.14mo.1dqj.16o3.1e9s.5mj.8.zil.tl0.dy9.1c7f.10sr.mx0.ocy.7n0.mkx.1eeq.15b.15jc.2jg.7vb.bx8.bni.qot.103y.1ek8.vgz.1cbq.fib.12l0.2.100l.inb.1e9n.4st.a.eun.6.3kz.bbo.f6b.6cd.187j.849.1.1dwe.1ej9.cbs.t7.uz1.385.63a.2.l04.gkc.17th.2we.15jn.1cxd.139i.137x.66g.lc2.hjv.432.o3g.het.1016.144w.iy.13rr.0.czo.w7r.1c09.b5w.6w3.wtd.2.1a2s.uj5.hfl.10yi.vad.1c51.1a91.1qg.3eb.6.1eb6.jpw.p2.1ek5.121n.17i9.1cs8.v6k.1eh.o83.inb.94c.1nz.127x.4wl.1buj.102p.9mv.1n.vq0.fwg.hzo.56f.15wn.poi.kif.4g9.qed.1e5y.qt6.tha.1cv2.e0f.1ekd.qhk.68e.alm.r3c.wfd.d.vdt.29q.10qr.6m9.f.hbd.17v8.1672.zlb.10uc.7o9.8cg.0.0.1.26w.0.3.64.5yk.10pj.u6w.vjl.1bk8.0.0.0.2.32.6bp.1d8z.1a7o.1eke.1asr.155x.rw6.n8u.6qy.rby.xha.jzs.11ni.qw7.92a.ns.15sc.zya.bj4.d2u.14du.12yn.3.k3f.o3n.1b5y.x71.18zq.16yd.65f.1d5u.np8.2.7cn.rwd.6tc.dac.tbt.pw0.13lp.829.2.j12.l28.t8u.9sq.f1u.e52.msa.17tc.imz.dd9.c8v.l6g.1dfu.167t.1ej3.rny.1cxr.16o8.15ws.3rl.640.tms.7lk.imd.6ms.1091.pwh.twp.4fh.1dns.5nc.1dka.6t9.1344.5zw.1.dzs.v7l.ey4.75b.1432.qbe.ek0.18du.1b3f.89k.1ak8.kmc.wuz.nfa.nax.0.8bv.14q0.yet.cwo.dkt.1agi.1o.1bpa.eoz.r06.1.1cky.od6.gs5.6ff.c6.10ii.ps8.vru.2.p3v.12uw.14p7.p0y.vdb.ri7.suw.1ekc.2.dm2.9sl.4uv.34.hms.dv.18es.1ejt.1d82.kok.st6.irx.17c7.quw.tc9.7v9.1248.dyg.hf0.171k.ewa.7rk.ls4.1q.1.fpy.rce.bh5.ge8.1v0.w5y.1dpi.kfv.ued.hdu.1ejs.jmy.iib.mii.tyj.4wk.cw6.0.djm.p.17l7.1bza.1ehy.142z.l22.1a7x.19t1.ylj.2n2.dum.1ag.7xs.gwe.qau.hhy.nvy.5sc.hop.121j.r9t.1bl5.i9d.q65.b.1aty.109q.9ds.khj.ms7.5n5.7t.78t.vcz.11rq.kcy.1ddb.mt6.dtv.778.k1o.mkf.ynl.lak.84z.10q1.8fi.37j.vd9.15hc.3jb.fwz.2b.10eq.b32.m8k.eed.1dr8.azl.ozo.19ip.8nl.13l7.13mp.1eke.s6c.p4v.1bp0.sgi.hp0.0.0.4.1.2.3.4.0.5.5.1.3.5.4.1.2.0.1.1.0.1.5.4.1.5.0.1.0.1.2.4.5.4.4.5.3.1.4.5.1.5.3.1.2.2.1.0.1.2.1.1.0.1.5.1.0.2.1.2.0.4.2.4.1.3.1.0.0"
				),
				reason:
					"a take of a union of two arms, each DateIn matched twice at its key (Regoperout, Oidlarger), range80 at [-3,8) ([5,6)), ordered as the checker completed it over (column0 desc, PgStatGetTuplesReturned), the columns the arms read DateIn's key at: the self-join removal leaves each arm at most one row, so its arms list no key, and constant propagation reads a key column as the parameter it is held at, so the union's candidates held no keyed read and a fixed column was skipped by its keyed separation, and the optimized take's order was no total order of what the DAG proves (rotating 0x239bbba7). A union tries each arm's read of a stored key, and a projection's named value keeps the scan its column reads (logical/props.ts unionProps, projectProps namedProvenance)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/public-programs.test.ts#theOptimizedLoweringOfCheckedPublicProgramsBuildsNoDAGThatBreaksARuleForAGeneratedRead@small-stack:-:4.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.0.1.0.1.2.0.1.0.1.2.1.2.0.1.0.1.0.1.0.1.0.1.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.cn4.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.1.a44.0.0.0.0.0.0.1.0.0.0.0.1.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.cn4.0.0.0.0.0.0.0.1.a44.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.2.0.1.0"
				),
				reason:
					"read 1, a union of two arms, each Rel0x0 at field0 = 0f (1f) and field1 = $p1_0 ($p1_1), field1 matched to an interior query's Bool fixed to Red, ordered by (column0, Bool): constant propagation read each arm's projected Bool as its parameter, and the projection's Bool lost Red, which every arm's held alike, so the union's key fell to (Bool, column0), the completed order cut to column0 covered none, and the DAG broke its rule (latent since 3e504f03). A projection's dropped field1 keeps its names, and the parameter it shares joins Bool to its class (logical/props.ts ValueClasses)",
				since: "2026-12-11"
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
				file: "packages/engine/src/logical/props.ts",
				original: '\t\t\t\tfixedColumn(at, { kind: "equalValues", expr: c, operand: 1 })\n',
				replacement: "",
				why: "A filter's conjunct of two values fixes its value attribute to one of them alone: the kept case's `field0 = 0`, over a region a self-join removal holds field0 at $p1_1 in, is read as `$p1_1 = 0`, whose value attribute holds $p1_1 but not 0, so each arm's Bool, the parameter, is no class with 0, the union proves no key in Bool, and its result's order by Bool is no total order (0x12301692, case 111)."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\treturn col === undefined ? namedProvenance(c) : provenanceOf(input, col)\n",
				replacement: "\t\t\treturn col === undefined ? [] : provenanceOf(input, col)\n",
				why: "A projection's named value read from no scan: Rel2x0's counts at Bool = $p0_0 and $p0_1, fixed0 apart, keyed by Bool, project Bool as its parameter after constant propagation, so no keyed separation reads it from Rel2x0's key and the optimized union's order covers no key; the kept case fails."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\t\t\t\treturn at.every((c) => c !== undefined) ? [inHeading(at)] : []\n",
				replacement: "\t\t\t\t\t\t\treturn []\n",
				why: "A union's candidates no arm's key read: the kept case's arms, at most one row each after the self-join removal, list no key, so the union never tries (PgStatGetTuplesReturned, column0), the columns its arms read DateIn's key at, and the take's order completed over them covers no key of what the DAG proves."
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
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\tif (join(first.column, column)) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "Two attributes one value names are no class: the projection's Bool, read as the parameter its filter's field1 is fixed to, never takes field1's Red, so the arms' Bool agree on no name, the union proves no key in column0, and its order is no total order (the witness of ValueClasses, latent since 3e504f03)."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\t\tcolumn: hiddenColumnOf(input, column) ?? column,\n",
				replacement: "\t\t\t\t\tcolumn,\n",
				why: "A projection's hidden attribute holds no name of the input attribute it names: the dropped field1 of each arm's projection, fixed to Red and its parameter in the input, gives the projected parameter nothing, so the union proves no key in column0 and its order is no total order."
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
			"a bare child over an identity projection's input",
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
		box: "takes of the first one to three items over every found column set, filtered or not, ordered by each found column either way; routes with one to three scans of Stop in a child that finds nothing; the stops with their depots; and takes of the first one to three probes by time and route, ordered again by reading and time",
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
								.where(Logic.eq(tier, param("k", closedId(Tier))))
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
