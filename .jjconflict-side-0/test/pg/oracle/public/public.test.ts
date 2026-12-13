/**
 * The public-boundary differential (suite.ts): programs generated as calls to grizzle's public builders, installed
 * through their migration, read through Db as the schema's full role in every public form, every decoded nested result
 * against the reference evaluator's per-parent delivery, every cell text's trusting conversion against its strict
 * reading, and every read read again, exactly as it first answered, over its facts stored otherwise.
 *
 * Oracle: the reference evaluator's per-parent delivery, the kernel's strict reader of each cell, the read itself under
 * another storage order and spelling, and, of which installations grizzle refuses, docs/limits.md's rule ("Keys and
 * indexes") applied to each read's own filters and orders (test/support/oracle/public/seek.ts).
 *
 * Features: suite.ts's situations, every program form and identifier kind, and each decline of the reference.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type PublicFeature,
	publicCase,
	publicCases,
	publicSituations
} from "#test/pg/oracle/public/suite.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Agrees with the reference on generated programs, read through every public form, each case installing its program's
 * schema through its migration on a database of its own, as each case of the search installed its own.
 *
 * It searches with the runner's budget (runner/limits.ts searchRuns, steeredCases). Its kills plant a delivery in no
 * stated order, a CTE several reads read lowered at one read's kept rows (the interior count's kept case), and each side of the refusals docs/limits.md states of an index of a text of no byte bound, which its
 * aimed witnesses reach (suite.ts aims): seek.ts missing an equality in a connective, a membership, a range, a take seek
 * or a page seek, so grizzle's refusal reads as one of an installation the rule admits, and grizzle admitting one, so
 * its installation reads as one the rule refuses. Issue #3's catch, which two kept cases hold, was cured by a
 * representation, the value-only Numeric (scalar/values/decimal.ts), which no one-line mutant plants again: with the
 * mean's trim_scale dropped (lower/conservative/group/index.ts aggregateExpr scaleFree) every witness passed (lane
 * CULL-ORACLE's pubkill.log, 2026-11-23).
 */
export const agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm = property.explore(
	publicCases,
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: publicSituations satisfies ReadonlyArray<Reached<PublicFeature>>,
		check:
			({ substrate }, c: Case<PublicFeature>) =>
			(resolved) =>
				publicCase(resolved, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the reference evaluator's per-parent delivery, and the read itself under another storage"
		},
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.3.1.0.1.0.1.0.0.0.1.0.1.0.1.2.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.2.1.2.0.0.1.0.1.0.1.0.1.2.1.0.1.2.1.0.1.0.1.0.1.2.1.0.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.18y7.0.0.0.0.1.0.0.0.0.0.2.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"an existence test held onto a row its plan reads by no index at the row's key (a vector key): the held read was sought as no read of the plan was, an internal compiler error, where only a row the plan reads by an index at its key is held (sql/same-row.ts Holding)",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.2.1.0.1.2.0.1.0.1.2.1.2.0.1.0.0.1.0.1.1.1.2.1.1.1.1.1.1.1.2.1.0.1.1.1.1.1.1.1.2.1.2.1.0.1.0.1.2.1.2.1.0.0.1.0.1.1.0.1.1.0.0.0.0.1.1.0.0.2.0.1b.p8.h9c.gxh.1.tfl.1.1ekc.4sg.jh6.ztp.0.2.1.j7q.14nw.mul.16wf.aft.1b9s.phz.1n.18ui.vth.fle.257.1ho.jln.aky.2x6.4g1.18q.3.13pj.50n.18f4.1ehd.16iu.eyi.1cbo.os1.1dph.tl2.mf6.1j.0.1.17ub.9ch.306.1dyz.9un.165y.12d7.0.0.0.0.0.5cq.vd8.15l2.0.1bjt.1cxi.hry.166k.ue6.blo.1.zx.1487.rdq.lhj.1.4of.wz5.adz.144c.83m.fly.18y7.f2y.eq0.dlt.ze0.fow.18k4.jxj.fhk.oy6.m45.s1o.jaz.mk7.159a.vu9.17gv.18mx.nif.3yn.gyp.1aqm.nsz.1bsc.1eez.0.yo0.gx.z8w.0.46g.42r.12a6.3bm.n9f.56a.1.l1h.w1r.12nb.1ejy.230.h5s.e7o.11xy.ygt.wij.1dbi.2sb.58r.rl4.1bp7.0.uev.ybx.6ar.1dly.0.1dtd.335.zaz.0.18j8.1djj.uhl.m40.hzh.19y5.15q2.14iq.5gv.16rb.wpi.w1n.1.epj.6qu.11nk.12nn.3ci.x3y.lcg.4hf.7.h73.1b7o.h5j.bg7.mug.rz8.uig.nf9.1ccu.1dm.gyh.2js.3dt.1csp.3.kw1.14rj.1ekd.hd3.6zm.sf0.mu9.0.0.0.0.0.0.0.wbz.po4.fgz.0.154o.php.100e.68u.xmn.ox4.1.7pd.yi5.1awe.2.1.hh7.dey.16r4.15mc.8kb.pv0.n7m.1dbo.17qg.gxi.hs1.15b5.axx.mst.1.jg0.myg.1dpu.7sh.dtj.aem.mkx.sv0.y9u.10ky.14tf.12ha.1a68.22f.r38.18bk.0.13hz.6bk.auq.0.25f.11kb.otb.9kk.4fj.ziw.1.7md.ymk.16bm.1dy6.1hv.148t.1h7.4js.13o0.urv.12j7.aul.15mq.1cfk.ik.1dxq.17u9.1cik.iiz.y0e.0.scs.1de8.19n.0.cfy.0.ztb.ai0.xl9.19ca.1kw.10hw.wsw.6s4.tg4.vvr.k4i.16md.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.dd9.19cr.1duu.m6z.omm.0.0.0.1.1.1.0.1.1.1.0.1.1.0.1.1.1.1.0.1.1.0.1.1.0.0.0.1.1.1.1.0.0.0"
				),
				reason:
					"a read keyed at a walked row in a derived table whose query orders by its column: the bound same-row fold renamed the core's columns to the walked row's and left the query's ORDER BY reading the folded read, which the statement no longer binds (print scope, 42P01; red on lane PERKEY-BOUND before sql/same-row.ts foldedBeneath's ordered cores)",
				since: "2026-12-12"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:f20000a00860000.23:1.1.1.2.0.0.1.1.1.0.1.1.1.0.1.1.1.0.1.2.1.1.0.1.1.1.0.1.1.1.1.1.2.1.0.1.0.1.2.1.2.0.1.2.1.0.1.1.1.0.1.0.1.0.0.0.1.1.2.r.sf.1eg7.194t.2.3z5.1.15mn.mjg.vr1.m8b.0.i5s.1.f8.tsw.6ap.fg7.0.2.1.56z.lch.jhj.3.12gz.7.13d6.1p7.aqa.tj.119q.bov.xse.11pe.x9k.8t8.1dv5.x9b.jyy.3b9.w4k.104z.pc.vrn.16bc.157k.1002.kb4.3hi.c3g.avr.0.0.0.0.0.0.0.932.1ej3.1cqy.0.185a.rpq.zwv.16gq.10yb.quc.1.dbj.t07.724.i3t.1.126m.8yn.13j.fdx.1c7f.1dr1.15zx.zgo.191f.fa8.dqa.13me.hud.3mr.mz8.fyp.11pp.188n.14a6.9wj.z.9gr.176q.68s.6li.fzd.mv8.ct5.jvr.5.d2q.0.qdp.kmd.4ow.0.3fc.lyu.0.0.1b6j.ain.1.uyn.1ekc.12m7.zl.a2l.12qf.brr.fzb.674.3l.78l.pkl.kn.3by.ip4.13ri.18fb.19u6.17bh.18vg.0.kya.kz1.iw4.0.22.csd.14rg.ago.gy7.mj8.1d61.17kd.m1d.abk.16d3.192c.1.1eit.110j.19pf.1dys.15n0.26.184h.1edn.sb2.16tx.145i.190r.1j.nof.3f.15nx.4wp.lk6.7va.8po.1r7.nq1.xad.u57.sfr.1014.ihl.1amm.bcp.hv8.o65.0.0.1.73k.0.1.ykr.1df8.0.0.0.0.12ga.cfu.h1.0.1au4.1d3o.3oa.52c.5p7.13hu.1.ej1.182x.h4n.1b2q.1.1eja.bok.1b01.13ki.13zb.hrf.195m.1ehd.1e8e.ysv.mdx.mof.14gi.wew.q54.11q9.1cvx.2.jy.2.1czz.47e.vls.pk.o7k.1e85.pj.7xx.eab.312.3dt.0.1ed.t1c.dx7.0.2.ftm.xbc.1e5g.mn0.ok8.1.n9r.zyi.14nt.1b6l.hp8.3rd.gn8.h5l.4c.70z.379.1aw8.3sw.e2x.13nu.1ejy.lou.1ebb.je7.vil.0.6sa.in2.j.0.t5c.12jn.sh4.103p.1ekf.ul2.96i.l36.bsy.1dj7.1a7o.p7u.16rf.2d.10ph.12qj.b0j.10wy.1e0p.8z5.1ekf.92e.l14.5o8.1ekf.pbk.13zh.pr4.sct.x2u.0.c0c.18pk.ktn.8lr.11t5.1e7h.i6d.amx.1eir.yov.uz5.1apm.kmx.vn7.14su.x3j.n22.ufi.ets.km.i0j.bb3.2pu.880.14ik.3nx.17up.7s3.hd.aig.rry.1ek6.acf.6we.1c6b.fpx.0.0.1.1.0.1.1.1.1.0.0.1.1.0.1.0.0.0.0.1.1.1.0.2.3.2.0.1.0.0.0"
				),
				reason:
					"a sum over a stored read keyed at a row its reader walks: the bound same-row fold read the summed column as the walked row's, moving the aggregate to the walk's level, inside a FROM (\"aggregate functions are not allowed in FROM clause of their own query level\"), where the reference reads no row (red on lane PERKEY-BOUND before sql/same-row.ts aggregatesOver)",
				since: "2026-12-12"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.4.1.0.1.0.1.2.1.1.1.1.1.2.1.1.1.0.1.0.1.2.0.1.0.0.1.1.1.2.1.0.1.0.1.1.1.0.1.0.1.1.1.1.1.0.1.0.1.2.0.0.0.0.0.1.1.1.1.3.0.2.0.1.1e.r8.dtd.136i.3.1ekf.3.14ov.12u8.f9a.942.mzm.11n8.10bg.4w2.1ekd.4dq.0.10gj.1.r4j.qef.1e31.vqd.0.8oa.2.12we.ewy.1ejd.19pb.rni.ztt.woy.0.1.2.60.eo0.7ef.9e0.1dk9.16x2.o9v.arb.7z3.xd.17qh.2w5.17lp.wx3.1204.1a3i.lj.f2g.f5y.116y.k8e.b0j.12ct.gey.1.kne.1bhe.mn6.11g6.1dx8.7kn.9y0.txy.465.5ly.bko.ws6.14ko.ucx.um7.7hj.68t.13c7.11nq.1ek6.3y.6om.1e3f.y3f.z86.ejj.pp4.159c.pet.15v2.1c4.18bz.bjf.2ab.1d9z.1dw8.5o2.0.0.0.0.0.0.0.x5s.vrr.1ae5.0.5bn.188r.tfr.h1x.18r.16y2.1.lca.18bd.kso.phb.1.wfx.13av.91p.971.ce8.133r.10ry.c3.42b.iuy.10ch.na.jtl.1120.63d.jkl.nfg.8nf.xor.18ya.l72.15ek.6au.jb7.t5t.l78.aze.f65.12wc.14ev.hjy.0.10i3.1715.16rh.0.105m.jer.1ekf.1063.12pi.rh1.1.c09.ec0.1dhl.ues.1e53.xby.rhn.jy7.3a9.a2h.10x0.17i9.l9p.ekq.f6d.19sb.l08.jst.1auv.8sv.0.e80.rid.24j.0.5q7.1d4q.mu7.e7t.iei.jae.1eiw.vlu.hde.w68.wkp.yr1.1cd3.80n.8.13rw.xqf.l4d.12.3ey.td3.o3f.gcr.nln.1hy.fjw.5fs.eoy.io.13yd.136k.1bny.4ba.128h.1637.15ln.123h.im6.w0g.r35.n5f.zha.13ma.7yl.8gd.1d6n.e12.64l.zsz.ccs.zzd.1695.xyz.0.pdl.1lx.nqk.zbd.ayp.6bh.5ev.10gu.psq.hr7.trs.jls.mva.1.0.1.1.1.0.1.0.0.0.0.2.0.5.4.5.0.4.3.2.2.1.0.2.0.0.0.1.0"
				),
				reason:
					"an equality lookup of a text of no byte bound inside an interior stage: a read matches r.interior over Textnlike, binding its prose field SpgPolyQuadCompress, its head's, to a value, so grizzle refuses the lookup on Textnlike(SpgPolyQuadCompress, tick0) as UnrepresentableKey, where the oracle's refusals (oracle/public/seek.ts ruleRefusals) read stored matches alone and predicted admission (red at 630b67e8; L-REFUSAL5)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.4.0.1.0.1.0.1.0.1.0.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.0.1.2.1.0.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.4.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Rel0x0 { Bool: int4, field0: prose, ... } key [Bool], read by two arms each matching field0 to a literal of a quote and a backslash, its key unbound: grizzle refuses the lookup as UnrepresentableKey, undigestedText of no digest at Rel0x0(field0), the settled rule on a text of no byte bound (docs/limits.md, Keys and indexes), where the oracle predicted only a page seek's refusal and read it as an installation the oracle admits (census X12, the suite's run at 0ac7bde7, seed 0x3d3c8bec case 36; lane PHYS)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:20000.11:3.0.1.1.1.1.0.1.2.0.1.1.1.1.1.0.0.0.1.0.0.1.0.1.2.1.2.1.0.1.1.0.0.1.1.1.2.1.2.0.1.1.1.1.1.0.0.0.1.2.1.1.1.1.1.0.1.0.0.0.0.0.1.0.1.2.4.4.0.1d.bq.lfi.3a5.1.1aoa.4.733.1avs.z5h.1ekb.wc2.w0g.1a27.rzg.ktu.2r6.pow.93a.1awk.2.bc.z5b.1m.1dt1.q5.1dfc.15bu.1eka.6w9.1aqk.18s0.qsm.jzl.1cqc.zdu.zwu.ruq.767.cn9.7q8.8ic.1c6b.en2.ydk.1ekc.ggr.dbn.m4h.2.1.bx2.18r2.16tg.m8u.6wu.skp.mx2.ut6.vi0.sfh.lsc.x3a.h6x.g39.0.1at7.nqa.1d3d.fa9.93y.1ecu.nru.m6u.4au.vqg.ltb.ed5.i2k.1a30.12hg.cbh.0.1.yu4.5oj.evf.tuw.ffb.v27.u6l.0.0.1.9d7.q3v.0.2.79a.1ejq.10d4.jfx.kui.uz8.s4d.40q.1ddv.ezf.fgn.f5s.15sg.1auv.ts9.13u3.f.mpz.drc.1eke.309.8bj.10j7.0.ohe.ib1.b79.z27.14kz.15j7.2.3gr.6tt.dzl.1c8b.jrw.avs.j7e.144l.1.1e.8h2.fns.10xe.lp7.z2i.1ejd.t94.v9l.v1n.yyk.17u4.bbe.9q3.1ci6.jf8.gw7.io6.17w1.xd2.1c5f.1.41.2zc.14qd.3xi.ssi.rut.ehg.s3z.hnw.1.512.m63.1b8g.2uu.bcl.yg.11e0.pap.2.4mf.8b0.10k5.v19.1ei9.za9.14bu.x4l.1.e29.ugw.m.w4p.tyc.jcg.k1b.7ez.rs0.smd.13pg.12g5.lvc.0.shz.mi7.ng4.17h2.4e8.xcq.0.121q.pci.4j0.1.156y.tzx.imn.s98.3.104a.3lz.xxh.8yo.inc.12qd.g8d.vhn.10h3.1788.h3d.1ekf.nyt.111o.mfx.gni.gwv.2ph.16fy.z1i.ruj.p42.1do6.6jg.18rq.edp.inx.dr2.3d7.11n5.d18.4.d0e.eoi.13ls.w3l.5im.1ejb.sbm.13oj.b9v.uyx.n.g19.1bg.6h1.kfo.br5.1b5j.1eip.pec.rih.1eiu.29g.1dwk.u6i.lu6.gr5.giy.1ek2.16xv.um9.1r3.ic2.4ac.qch.zfb.2bs.pih.hxo.1b71.quu.o0w.vwu.1e0p.l.ocn.fkb.12az.l6f.uza.dg0.tf8.14d5.5t5.1bbu.14d2.6ag.9m6.qpn.8ui.guj.nrf.0.1.13jx.e4p.7lr.34u.68t.bhk.1dxp.1.pk.0.1.1eke.kk7.1.n8x.16gk.q3j.1.54z.n35.1.1ek5.1.0.1d8u.x6u.exk.2.13yq.143p.aqh.2.1c72.qjd.1b9w.sf6.2.nqp.52t.3f8.otc.t74.xi0.1dio.1als.2.z0w.14gl.lz7.1bsx.1fv.hkd.v7d.1eg2.12fb.1aa.l4n.1ejp.by.0.kzd.ie9.i23.43h.2ax.fxg.29s.ynx.1d8f.r52.13bm.437.6oq.8yk.1eke.1c20.3ir.13n3.1ekf.s.1ekd.pxi.5o8.42d.cra.65a.12mr.ozd.69o.tht.0.c0e.1.1dl7.141q.hm7.1wq.uyu.10lb.ywz.1ebi.50.hgx.2l6.2.ygr.193m.ir5.1.107l.15v.m0x.9ok.1d5j.sgi.4em.bi6.3.hn9.1bdv.r5a.lw1.wc1.xih.194v.4p5.jo1.1.13x.j0a.yfv.tf5.coi.6ma.caj.9zu.2qf.1ax8.56r.9ua.18bu.2.4at.qf.uom.160c.11jc.pi3.5pc.xfq.ahu.5.183t.19ku.1722.1dro.gr.fyu.tcq.a5p.aoq.36l.si3.ulk.ro0.113.cbu.11yr.1eju.49h.l0w.xnj.11bs.14ud.ike.1p8.1bo6.10cp.fkg.ef.1sf.ucb.1arw.gjg.s82.16f6.16tt.xtk.hku.x0l.10r0.10p7.54s.110x.wnt.qlr.2p4.1ec3.bxr.yhg.2ve.1a11.rbg.oze.1.1eie.d00.10r4.xe0.1ekc.0.0.1.1bb9.zlj.sb9.0.0.0.z0l.nrx.lxz.3.14hx.bqp.ml4.afv.18nl.8ge.2wq.3c9.ely.1.yj4.1.a.bzh.1.t2n.mpu.3.1av4.1d0p.18ox.16q0.axx.0.17y2.9ny.p8q.d73.xj3.1a3l.uyq.868.gml.ui3.myx.1934.7vl.158a.w72.18ln.15wx.19wc.153l.7j9.1ck6.441.1.c1g.klv.1ckg.r1c.2t8.yt.xqk.2oo.0.18ez.197s.eqe.r3r.7z5.z1.2.43d.1byo.35.8b3.1ekb.1e17.39g.lcs.c7m.vt7.6kr.zpn.0.pfj.0.35p.g97.1qm.1ek3.ell.oex.3jc.gsa.0.8ni.3.u5k.xeg.fbu.14v8.ynw.aru.kvg.nas.184i.15hn.9nx.22v.5mx.hzx.15hc.5hf.1edu.11s9.hq1.f2b.iqv.agn.6aw.ii7.5c8.y5.g1p.15i5.885.ph.afw.gox.klo.1dnw.wbt.1ed2.axh.1ca1.1e26.5n0.k7r.yyn.aw0.14b6.1bxn.4wf.e4n.18av.jm.xnq.11ze.shz.m7b.wms.1ejx.dyo.1ae7.6uc.1e1w.o94.jvh.11tq.1680.12kx.lxr.k57.6m9.1dvl.10wr.ibn.1ef9.a.31w.o56.hno.fzg.53w.xks.4ul.16wm.6s6.375.p0f.16ra.k1o.5r1.f6b.1xw.nkn.94c.1dyt.tb0.126m.1.404.1bu2.bim.old.gyr.0.0.0.1.i80.16d0.1.6kl.0.1.i9o.11pb.7e9.19hf.1r3.2.ke.wpq.esa.p97.7t2.77u.gtc.poe.fwi.pkq.8sj.ynz.k6.zp4.krh.hmx.b27.t1x.ojo.1blg.2h9.wt1.13m7.0.b8k.smr.4h5.5x2.k9n.sab.1.15em.14ok.1d5r.e5p.1.19j.1ag9.sr1.1ekf.n0h.12ff.1eb3.pxx.9vr.hii.l51.6r8.1ek8.16pt.el9.pg8.16y5.1eff.p3j.5jz.z6x.els.137.8ux.3y6.9me.phv.zm6.6ta.168t.1ca5.0.18b9.qe2.o52.2.1bhe.1ekb.ju.uhh.i39.6rx.7ky.tco.2.4a8.73d.ii3.2t.4gc.kr0.phn.dpa.112q.13va.1d9d.7g2.15al.coi.15gw.1abi.lk8.k9h.1.prp.lxr.1180.mn2.tth.2.vn.ok3.vvu.1ejx.1d2d.5d.uac.5t.qan.wzy.1t.cln.an.1dad.4b.myw.d88.10yn.mei.9as.1d2z.11ro.199h.pgz.fq6.1c9n.18vf.11eh.1d2s.w9m.15wt.1.h3f.1j1.my6.npj.1.143x.15da.r63.fsp.j4o.krr.1bav.scm.ux5.ob5.181g.oni.1ei2.15e4.1e2p.t66.a4j.q2i.1121.18nf.195q.r8t.jxn.1ejz.yro.vem.1e26.99o.iks.6t8.2cp.1.1cp5.107x.f6r.ycx.r8f.1.ace.1ekf.fht.4f9.1ek3.ahi.18a8.0.0.1.1312.w2r.1.fzs.0.2.15tb.15bn.uo3.1069.123j.4hq.11az.3gi.o11.3ln.2.1ace.afl.pvt.1e0v.eal.te3.vn9.6i6.9tk.1456.hug.uco.1bne.zg6.j4m.v05.jjn.n71.t2c.ddn.qbd.wr6.1dwt.0.at1.q3y.i2x.17hd.10tw.afn.1.zui.le2.3k.1ei8.1.q5a.u7l.hsn.0.a13.h0t.0.1142.q36.bjv.fr7.5v7.19z4.1adj.4vq.v7c.fm5.krb.9ck.1aut.93f.wnm.133p.588.180u.16xj.7p.omx.11qa.2b.1aut.1.g58.4ld.13zr.ke.11zn.16pb.obr.2la.3.spq.wqb.1cxo.14ja.93z.18w6.zn8.8fz.r9d.2.1cce.cm.14i4.9k.7rw.p29.5yx.17ij.4va.m5l.gcd.3a.huo.1ctn.di2.19aw.1bw6.2.hza.19vv.1cnw.12y3.qkv.1cm8.13o6.h4q.0.sa6.i6x.l8.ofe.ja5.8er.140w.gpj.bza.85p.1bz2.6v4.16eh.14ag.4k2.sdi.i10.xos.pjk.g0v.e61.9h4.1ek0.9po.1eke.7a4.19cl.9iz.2ct.j62.hla.19c5.s2x.rmh.lij.6rl.5xy.1e1z.u7m.w4n.10io.19t1.jwk.x0p.18vz.16aa.s20.qkp.m4x.tt.bgk.7de.e1v.2.6xv.7ye.f2c.110s.16l8.8wg.s47.7zn.1l3.1dmr.1.3to.13gp.98w.k8m.145r.bx9.626.1.15sh.1.0.1.155.1bo3.0.1.7rp.91o.19e8.10p6.1cw7.mh2.51n.8rg.av4.uv5.yp6.128d.86m.3.dqv.1dib.6ud.1ekb.81o.f8d.f24.126v.1dm9.1.16hz.1cne.zea.12en.1.f06.yeb.15wt.g25.6z8.99.70r.gr9.34b.iib.wg9.unp.17o8.e70.z4n.rpb.uh7.lwi.1.p2s.uak.1ee5.ntw.6u6.wza.19na.p3p.1ed1.lsq.c3r.1u1.2.efg.5.woo.dp6.u64.x1y.1d0o.10ln.vys.zq7.1cms.6fa.o42.0.6u7.wut.1dop.xvm.18k9.18uh.2.nlp.y0x.l1p.15zg.d4n.qk4.1dq1.1ekf.1ea5.152i.15go.3kg.1ekf.0.1ecm.gcu.19ho.h2d.ppi.kmh.zzz.c22.y4a.4ss.h9c.3mz.k4r.pxa.6vi.13vv.1gx.ha1.jjg.10a2.zdh.ut5.8ns.1a5i.z8n.nh9.e.1.a67.17kq.28d.bl6.k1f.18p7.2wv.ppo.0.nze.1.1bfd.l.35c.knm.m8g.8eb.0.1cnb.m2t.1a1j.pme.hza.w5u.6zw.68x.sdr.1049.k95.1cjt.463.1e7g.70m.oip.nmf.6z2.j4m.65e.84o.14b5.1cut.1ek9.0.1.1.0.0.1.1.1.1.0.1.0.1.1.0.1.1.2.1.0.0.0.0.0.1.1.1.1.1.0.0.0.0.0.1.0.0.1.0.1.0.1.0"
				),
				reason:
					"a page ordered by unbounded prose first, under its relation's key: grizzle refuses its page seek as UnrepresentableKey, undigestedText of no digest, which the oracle predicts, where it read that fault as an installation that did not install (TC5's kill census at c37fc1f7, steered phase seed 0xf16ae0b0, case 73)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:1"
				),
				reason: "issue #3's shrunk case: Task's 0 in two spellings, collapsed under its plan",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:2"
				),
				reason: "issue #3's mean over 0 at display scale 24, 0, 1 and 3, under every setting",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:3fffffffffffff.1:0.2.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.0.1.0.1.2.0.1.0.0.1.0.1.0.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.xpn.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"lane REDS11's floor case 1, shrunk: a recursive read's read-back over a relation of closed ids, whose certification walked its recursive CTE's self-reference until the stack overflowed in generate",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:8000280200000.15:0.2.1.0.1.0.1.0.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.2.0.1.2.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.pa8.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"lane REDS11's floor case 20, shrunk: a paged read ordered by Rel0x0's key, then a text of no byte bound and a closed id, whose page seek asked an index over all three, refused as UnrepresentableKey, where the key orders the read alone",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:3fffffffffffff.1:0.2.1.0.1.0.1.0.1.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"lane REDS11's floor case 1 after the order's cut, shrunk: Rel0x0 read ordered by its key Bool and a closed id, take(1), a result of at most one row whose completed order is empty, so its optimized statement states no outer ORDER BY, which the order law demanded of every ordered read",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:7fffffffffffff.4:0.4.0.1.0.1.0.0.1.0.0.1.0.1.2.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.0.1.0.0.1.0.1.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.2.0.0.0.0.1beo.0.0.0.0.1.0.18y7.0.0.0.1.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"lane PARKED's floor case 7, shrunk: r.not(Rel0x0, { field0: v5, range40: v6 }), equalities of a vector(3) and an int4 range, which asked a GiST index of the vector through btree_gist and was refused as UnrepresentableKey (no btree_gist class of vector), where a B-tree of the two columns serves it: a range's equality is a B-tree's (sql/bind.ts matchOperators)",
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.3.0.3.0.18y7.0.0.0.pa8.0.35s.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.3.0.2.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0"
				),
				reason:
					"lane S-PLAN's GiST red, the coordinator's handoff at aa64a085, not shrunk: Rel0x0 { Bool: vector, ..., range80: range8 } read at a vector literal and its range80 holding another read's int8 (r.pointIn), an Allen relation after the vector's equality, whose GiST request (Bool, range80) was refused as UnrepresentableKey (no btree_gist class of vector) where a GiST index of range80 serves it, the vector's equality a filter beside it: a GiST entry leaves out an equality its class holds no datum of, as a B-tree's leaves out one that overfills it (schema/representability.ts lookupEntry)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.4.1.0.1.0.1.0.0.1.0.1.0.1.0.1.2.1.0.0.1.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.4.0.0.0.0.0.0.0.35s.0.0.0.0.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.8ff.xpn.0.pa8.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.1.0.0"
				),
				reason:
					"lane S-TYPECLI's interior count, shrunk from the coordinator's handoff: one fact of Rel0x0 and two rules, each a match of Rel0x0 binding v9 at field1, an interior and a second match of Rel0x0 at the same v9, counted, the first under `v7 = 0, v9 > 1, v7 = 1`, empty, the second under `v7 = 1, v9 > -1`: the two regions are one class of copies (cte-policy copyClasses), one NOT MATERIALIZED CTE whose body the first rule's region lowered with its filter's `field1 > 1` copied onto the second match's field1 (region/index.ts impliedBounds, its reader asked of the DAG), so the second rule read no row and the count none where the reference counted one. What a reader keeps is now its read's own (lower/conservative/context.ts Kept), and a body several reads read is lowered for none of them",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.4.0.1.2.1.0.1.1.1.2.1.2.0.1.2.1.2.1.1.1.0.1.1.1.0.1.1.1.0.1.2.1.2.1.2.1.2.1.0.1.1.1.2.0.1.0.1.0.0.0.0.1.0.1.0.0.0.0.2.1.1.1.4.5y.11dl.19f2.2.4jg.1.h6i.bo6.14cj.1ekf.0.xvl.4.b26.11st.dpx.d9.sab.1chy.8jb.17i0.lpp.yhz.sp1.1m.1aie.0.2.3.yfo.urq.h7a.lq4.176d.eys.1fh.kjl.1ccb.3rz.2n9.11he.az8.4yd.tew.13pd.x11.zmj.1dg3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.xyj.uyd.10iq.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.hsh.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.g7v.0.0.0.0.0.0.0.0.0.1.0.0.0.0.i.0.0.0.hd6.qvj.12ne.tfg.483.0.0.0.hbe.175d.pdo.14mg.0.hpu.a0.rg5.0.wjb.0.0.0.7fa.rkz.235.1ekc.12yb.1e9a.14d9.14rj.1.1621.lwv.544.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.zhs.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1dc.0.0.0.0.0.0.0.0.0.1.0.0.0.0.n6i.0.0.0.1h.te2.vnl.d34.n8t.0.0.0.5uw.119f.rjd.tve.0.ukw.14b3.mrw.1.q7v.8vj.uv5.1qd.1.13jh.a4h.gx7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.c6.0.1.1bu1.ilz.0.0.1.1c11.0.2.qh.q5c.11xt.1ajd.p1t.100i.12wp.f4c.a3.pup.0.162p.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.r0w.0.0.0.0.0.0.0.0.0.1.0.0.0.0.19bf.0.0.0.0.2iz.r63.k8c.9s5.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.19e0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.hxo.0.0.0.0.0.0.0.0.0.1.0.0.0.0.6br.0.0.0.1e9x.ox.0.0.0.1998.1bls.7t7.a7s.30i.rk1.167b.1bwf.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.mgz.1e01.oin.imh.17vs.0.0.0.0.4.2.1.0.1.0.0.0.2.4.0.0.4.1.2.2.3.3.4.0.4.1.3.4.3.4.0.0.1.0.1.1.0.0.1.0.0.3.4.3.1.0.1.0.4.2.0.0.0.0.4.4.4.2.1.0.0.0.1.1.1.1.1.0.1.4.0.4.0.0.0.1.1.0.0.1"
				),
				reason:
					"lane S-LOWER's fuzz red, shrunk: a public program whose statement declared $5 and whose text never used it, the one condition reading $5 read by the binding as true and stated nowhere, a slot PostgreSQL cannot type, so the lowering broke its promise that every placeholder of a statement is a slot its text uses. A condition the binding reads as true is now stated `true OR num_nonnulls(<its placeholders>) >= 0` beside them, which PostgreSQL folds to true (sql/bind.ts foldedText, the one way a condition leaves a level's text)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.4.1.1.1.0.1.2.1.1.1.1.1.2.1.0.1.2.1.0.1.2.1.1.1.2.1.2.0.1.2.1.2.1.1.1.2.1.1.0.0.1.1.1.1.1.1.0.0.0.0.0.1.0.0.1.1.2.0.4.0.1.1n.6f.ah6.182r.1.0.3.d4y.153l.o9i.11i8.16ez.17x5.rlz.nuf.11vb.j6x.5.11zr.1ekf.11dq.1ba.19zl.vxx.3.14rh.1e28.ktv.1c3n.dvz.1ot.fyh.1510.1bmy.1.z23.zxs.o4k.yx8.340.8l1.ngw.qh1.pmb.1eea.bpd.18sr.3yo.1e6.ylz.20t.2e6.ld0.1diq.suv.190p.mhf.13kv.m10.pix.1c8h.fdq.kzg.1aei.184g.8go.1b4c.10ja.11v1.19q1.cf9.p16.ef.cqu.1951.7dk.n3x.l7n.rxa.xhh.yj1.20z.3p4.1ejb.8bm.rk6.13s.77w.2.1.7rk.8cl.8qp.12ki.l.4je.j92.96l.183o.us4.1ek0.4v4.123e.19k2.1ek7.5i3.42x.klb.36g.dv0.kcw.1dr6.amt.12a5.yu8.f8y.dtp.665.qlx.8vh.qlu.1.vnq.4n0.x2f.zpz.c7o.0.1.1332.0.1.ync.dx.0.1.h8i.sfo.0.2.q9c.1dui.pm4.1ejb.ewq.14c0.6.n8w.1a6x.7li.19ly.dw6.1dgk.18ji.gxe.gyl.1ahb.13sv.1ay8.1ekc.v9f.a8k.5o4.2.659.o7e.o76.o4k.2r.sh2.1.r3p.1.17gv.h9u.1818.15m5.2.1bbf.k4n.8p1.olh.vzi.tz1.2p0.ns9.13fw.1iu.nzt.o76.18r5.3jh.2o7.73r.1c5b.19oe.180t.vk1.16lr.8yo.v1b.kum.qm3.cmv.1abg.39a.12bb.tpp.cvx.cdo.dfs.w71.c3x.at4.1ejn.1eik.1d0r.ogi.b7d.6cq.14vn.18vn.tpb.rbp.d3i.ei.lc8.i1v.ls2.uu2.19sq.wfy.ena.1ehv.ky1.cz2.kiv.1ah6.byv.1edg.0.1859.1de4.1e0p.3.10z0.h7m.ete.z2d.1t0.14ra.1214.uy4.15qq.1.mqc.1y8.r39.agq.jyr.sme.8h6.y1w.13f6.gs9.f86.j33.vut.ce5.89d.11s2.ehh.lup.1ld.2bm.3.144d.6xr.vb1.gjx.8od.6y2.4u4.1d53.hso.eb6.19c3.1cfl.v32.fik.veu.16tm.rx8.537.11g3.tij.14or.1cm1.1drp.utv.107r.12c3.law.1d1z.419.15uv.184p.7jo.k0w.4sk.gne.1c8a.1ge.svn.5h.jpp.pr5.chk.t28.15sr.tac.0.1ekf.gzt.1622.1eaa.qc4.15cb.kf4.otf.tv3.12y0.2uc.85d.3.8iz.q3.15ly.9m2.wd1.qdv.19bw.0.1696.wp.3jt.1pj.t8m.bxv.12j7.trq.1273.119s.bq2.puf.w7e.12ef.nji.1ut.q29.3.155t.10ph.1o.107l.k13.11a2.6l3.12ei.129s.fo8.nhr.16eg.16c6.1ek9.wbu.9x3.119m.382.v.4j.wkf.v2y.xej.z3g.tor.1dxn.ibd.10ip.18eo.dce.1c98.17a7.x24.vg8.e4b.9l4.a3.9kr.i3f.rng.tzz.mrl.8tw.ua6.uga.8rl.110n.h0q.esc.xag.17nk.zng.1ek0.6nv.f22.uyo.fs5.ejv.vsq.d43.m8c.j7v.y2i.b44.hzo.19px.16li.1.6i1.giv.e8o.1531.1ek4.1.138t.wld.wy1.e9f.exv.z0h.r5l.1.1.0.1.f2i.1a23.0.0.1.10qu.0.2.161j.1ekc.fhi.w4m.16xe.18xc.82q.2og.18b5.0.1.b11.jzb.tyy.5fq.65u.1drx.ayv.5p9.sgy.c9q.19d1.exy.oek.2.o9r.y2v.11e2.24q.15z5.r86.14w3.h41.2.jt8.11b0.a2h.zlx.h4d.0.14sz.857.2.1ap.v7y.qmb.f.y2w.7vd.1ctn.n4e.8sq.1cnq.cxy.wut.162j.o9l.17v3.t2i.xkx.mfe.q.ugr.ga6.qev.xeb.7t9.xun.g90.5ym.un7.17c6.1ejx.gb7.1e3i.11bj.swn.tej.1ek8.lrb.1az1.8ie.1ekf.ctz.c5o.y5u.12qv.1dqn.4s3.210.18eg.1ek4.qac.e.nib.c4g.qm.ack.8x1.bp9.8j.h1z.139.19wu.17fr.2.4gx.zik.yse.1azu.14ts.79z.mt5.n5a.1aur.she.1.tjj.12fs.3.jpj.176r.1893.eg8.1ejk.13cz.141o.m8d.xx9.1.q9e.rfh.1bdp.m3x.1ehv.98g.17g7.el2.18oq.kl.ihb.14b7.tl7.xa.1eka.x55.0.ic.dkh.1848.1.an2.1eio.1dc1.146i.f5m.1ek1.2qa.12n7.1xk.1dd1.mw.i5j.g7j.13n.kzz.1h4.17bl.2.zlb.5a2.13sm.u11.3.12i9.11io.hpo.1ccz.i5g.1c26.eo.2m1.4t.an.13ai.hm2.3a.q8n.xii.8is.2r9.y0c.f6z.7do.1c0p.bff.rsl.e4.s6t.zl.avb.1ekd.s4a.1dgg.wld.qsf.vxm.1188.q.2d9.33i.10lu.2b6.10an.3oo.vzi.1ek8.d48.b7k.q28.1e85.181e.xa.rxm.jen.ux5.vpg.1613.86h.19zz.edo.6vr.1ekf.42p.2kk.611.1bku.rxj.13e4.1alt.qab.gfl.wbr.1eju.yoh.f.x3z.bn7.rit.vf3.js6.wqi.1ekd.dq.17q3.lym.ckb.a2o.13ah.jv3.6dm.1a5s.h9l.1542.1ef1.1cpl.16iv.2.p5l.16n2.11p4.3y.nw5.9fn.igv.171f.gpa.q2d.1.90.189z.f08.2fj.18ki.xnj.vx2.1.g8g.1.0.0.0.0.8.1ei7.a6l.3.18us.1c63.8va.10d4.10z4.12s3.a5p.bwl.sfm.1.prf.uc1.82v.18ex.2.11y9.arm.xj5.1eip.qx2.10yq.f4a.e2f.r5i.naa.13rt.7.rv8.cdu.ipo.jcc.r7x.2i5.a1o.o8a.dd.14fz.fgz.qt0.fe9.117b.b8r.1ei2.smb.b2n.1ekd.o62.mly.lwh.c6x.op8.5tf.jy1.1c8a.12zf.1dkl.15ri.2c9.1a16.1c87.15b2.1b55.6b.19tx.ymd.z0g.1ekd.a7m.13yi.tup.ld3.69h.1eho.0.i3g.edx.f.0.uzf.pwt.10ab.3.3pj.9m9.wv9.1edv.e4x.1059.p5r.1d9a.vc2.1.1crw.km9.d0v.11qj.14qv.ae.i24.12e4.cjn.1bke.ht6.16sg.1anh.1.tmb.bv1.e79.6sv.t4u.89x.f1d.1clk.fgl.hxi.10hj.rrf.aou.1406.12pf.igl.kc0.h9h.1032.ghe.1ekd.x8a.1ekf.1d.ksh.5cz.njl.13.3d0.id4.sa6.0.1.1bkv.pi.xgo.ojw.1ekf.1ekd.15mm.0.0.1.3kl.1cp8.0.0.1bd6.rlz.s.0.793.v0i.yn7.1bic.12ql.gi0.1.mpv.axa.17va.ldw.2.9gk.151j.s21.410.17qs.104m.1ehs.qx6.15u1.15e7.8hi.m8u.u7o.x6c.ynp.kss.1awh.10va.ij5.ugc.1c7g.zid.knn.4.9qe.1awc.yru.1dk0.16ij.i1g.xkc.ql6.1784.1dbt.ymo.1eke.6tp.vi9.18zk.ezg.k9d.3jo.181j.15oa.g64.cy2.alg.1a1u.5j3.16ot.xdf.5sy.u60.v5g.111v.12wl.hpg.3.1bzo.111t.16wi.n9t.0.ffm.1ekf.1ee8.1.1899.15xk.1egn.yhm.g8w.vzd.17mw.1.9d2.14zd.zyx.669.2eg.f8y.j8w.z8k.m47.fdz.ube.svj.17ju.3.zmj.fnz.kas.1z0.1kd.1bhj.rle.l8b.15pw.1v.r6b.12az.dgi.197x.uim.17hs.2ai.qay.s8j.ig6.gvm.2.143r.7jb.1bck.op7.13wb.uj9.38s.11qz.1byj.12hl.d56.f4m.pix.eav.c1x.un0.vi4.kp8.xid.0.hi5.9x1.17zw.x40.816.124m.91h.rco.2v8.se7.sto.47f.ik9.dz2.fyl.17e.msa.5cy.1l1.bk3.4.oct.xre.1b1b.7jk.93r.p1i.pw9.prw.11q7.n53.4u6.s5b.e3y.2xx.k50.6su.9r0.k5y.p92.0.s5z.egp.kft.u8j.1lb.3.k9t.909.7yh.hdj.1.zqr.qq.1bay.17kp.csu.0.1.fu4.0.2.z31.9zu.oe2.1.1.36j.l4w.vg0.0.0.0.cjb.9je.o2i.2.15z2.54y.tzb.1cg3.80z.1ejq.8dz.p9r.1.2uj.1crs.3r4.yfw.1.ut2.1eju.jal.13g0.4vo.7.u1j.ii.hjy.9q3.npa.qp.9k6.l4d.1cs2.hw0.11yh.180.11ed.9ws.16id.mvt.xuo.y3w.zs2.kjs.nxk.21f.hqy.9iz.tjb.1.jry.wl0.17mj.hgf.1bbk.qdh.875.s8q.1.qs1.1ek2.1bxf.oc1.gbj.b0.1dwk.1.vhg.5su.161f.wlh.zx5.5pr.qk9.nb9.136k.wqx.1dn5.1ekf.aqn.2.186.cw5.1ejq.yi6.1cq9.hl0.990.uio.1am.1740.11zj.es5.1bp7.ebv.yci.4qg.5gv.143x.pp3.1dzu.3.ckz.8br.1eke.13v2.re8.wd1.e.2of.11iv.vkh.18q1.7ke.rgo.rau.15x8.qja.u0c.kfe.fqi.15dk.1bl.ghs.1ejy.1ekf.7yp.9p3.16af.c9u.v1z.4cq.38.1.p7e.197z.1tk.1gt.w1c.12lm.11q4.1dsj.vj8.1.yix.ivs.oll.3au.a.1.rcf.5gz.143i.1cfg.1ati.bi4.1e5h.0.0.0.1.cto.0.2.kcc.yuu.10oj.1ekd.x2q.1aib.s8o.kq8.3ap.1bx7.2.11h0.i6c.54d.4yo.1ebm.17z3.hd.13b0.1aqb.6ha.rxw.uxy.7.1a7o.9jo.1cp9.uav.9b1.oys.v70.19ya.fge.x0i.3.f1r.8ks.wwu.3sk.1csc.1ekf.17kr.zlm.19kj.1.12x5.vw4.19ej.sfp.1.5m9.1ee9.y2c.gbt.afx.1eke.auy.1ac7.3.6vj.1a9x.13ya.11lj.i03.16ob.yoy.1781.kir.kpv.uoe.1e1m.s2t.13jn.3ab.49i.1aal.1dca.124v.10el.2xr.vtr.2.1cbj.1ek6.7vq.1ekc.38p.a4v.14pn.1338.rte.wqg.146j.9ho.8se.1.evu.ji4.1bpp.75y.2z.ii6.r52.2.rw2.jku.ao9.6lf.1afm.4g8.yqu.r3s.mqz.4vu.h15.i68.5u6.4ca.9wr.qlh.x4p.75.v1x.19c0.cb4.c4p.k.p7h.8ui.wur.pny.r67.jb4.ecy.1890.oyq.0.u6j.1bc9.18hb.115y.1ahz.114d.b63.pyn.11va.po1.gu8.8iq.83m.xee.12qa.16js.ebx.198i.bzj.13th.15zr.1ajr.10r6.1abl.4w4.lb4.vd4.qw1.j1g.1b61.17go.1d3s.1e6o.j2j.jaw.1c37.nb3.dqe.gf1.1b09.uqj.13br.tc0.1nb.rb8.9ny.l9e.36.57g.u5f.qv3.1.0.3.4.1.2.0.1.0.2.0.5.5.4.2.0.1.2.0.4.2.4.0.2.0.1.5.5.4.1.3.4.4.3.0.4.4.0.0.1.0.0.0.2.1.0.5.4.3.2.3.1.2.1.0.1.1.0.4.2.2.5.2.0.2.0.2.4.5.1.0.0.1"
				),
				reason:
					"lane S-ATTACH's red, its handoff public-placeholders-at-main, not shrunk: the same class at two slots, $5 and $10 of twelve, each read only by a condition the binding read as true and stated nowhere (sql/bind.ts foldedText)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:f20000a00860000.23:1.0.1.0.1.1.1.0.1.0.1.1.1.2.1.2.1.1.1.1.1.1.1.2.0.1.0.1.1.1.2.0.1.0.1.0.1.1.1.0.1.2.0.1.2.1.0.1.0.1.0.0.0.0.0.0.2.2.1.2.p.6j.90z.b93.1.120q.2.2hl.12ev.c2o.11lr.2nk.8bo.z6h.3.59i.i.91s.q87.18b6.r89.ikg.v22.p5w.3t6.6ib.6q8.pit.4ah.1bo4.plf.dio.10sm.3mv.12fq.bv2.180a.1aw7.sf3.ffk.mqv.qxx.4ta.ip2.c.14pk.3ua.34h.gsh.f4g.9vf.8zn.3fh.7fk.11rk.4.5uj.3.3.m2m.19ku.19w8.5xo.4f6.1bh1.65r.0.1b2l.kzt.6zj.om7.173y.15bm.13sa.1bmf.1318.sql.194a.18dt.19bg.a3l.6rw.ta.5k2.12.1edd.17e0.9x.gqy.7y3.189b.cwu.1bpv.ewd.dbu.v6s.ytv.1707.wvh.xaq.6yo.12r9.p2h.55t.j8y.b87.2qj.18f3.aqb.4j6.ioe.7w4.1a59.197n.1clt.wyv.brh.14uw.1u4.zjn.ckq.c9e.1ekf.1bam.jep.vqp.r6r.f6a.1e8t.qco.14hl.gb0.18ol.2sw.1ejf.1dnr.fm9.1cdh.3zi.1ejr.178r.rkn.d6a.1b3p.197g.z6c.p2q.cjl.kq5.ipy.4iy.11mc.2.kyu.e4e.13fl.3mb.4.f4e.153v.15gv.4hx.4q4.1.18sk.f6j.141e.1a8k.1ebd.gaj.6f2.1.l5f.0.1.7q7.xxd.1.rsj.uaz.epp.1.qm2.4oc.1.p53.0.1.rlq.1e36.zeb.1cia.f15.0.be8.nx5.y6d.2.eqo.16di.wxu.110a.5t.605.w2l.161g.1.1ekd.12c2.1dju.tqj.1.z2o.0.csp.7rv.van.42k.15ho.jwy.b17.8vc.rpz.17t4.sfw.k8i.1e0r.rvy.97x.3k.d3x.t3e.l2e.1b6o.1464.sb5.3.e08.h68.94p.7yj.1ekf.12lu.1.1cc6.1duk.wkb.2xa.axu.wh2.7y.3.3.j2v.7e.3xm.1e2h.fvl.zpz.ekw.1ekf.kca.2.ztv.smo.13lk.w2x.10ie.1bcu.yh8.l5q.69.tao.ayp.1404.hwf.th8.1byd.15qc.c6j.uw2.17hl.1bbi.8fp.r72.2wq.1b2n.2.znd.161c.t3x.mcp.1gx.m4r.rfm.19cw.mns.rr4.j0j.dq7.2wx.1dlr.jq6.1cmc.9zo.12eq.hm9.175f.cfn.a3t.mja.b4h.144n.kpp.16gt.ui.iy1.1eke.12yx.1.4cj.t8l.12zk.12jh.3.coi.1ad8.co3.cjq.zdm.hso.p0.xsd.mjb.kpo.25j.38z.kv8.1eka.2gt.19gl.wth.1dwk.1ejt.1ek7.peb.x8h.1drv.bcd.1j9.16gz.4rx.1ctx.17ar.j5l.r1a.zox.1cwd.19ao.esg.176k.emm.11x.17qq.13lp.kln.vw8.tdh.3.nkr.c.afu.1eio.1brf.15gr.jx8.4n.sbq.voq.q5g.cqd.11f.1bst.voq.1dpi.s11.1sg.fxm.16qm.eyh.vy7.oqb.eyk.15x5.xfh.v5i.o6h.pg0.a45.17u.1d7u.r8z.30j.1c4t.eh0.rhl.15bc.1ejb.eec.q76.zfq.yn9.4u8.777.bod.jxv.ihx.khl.0.1.116q.1ekd.5ok.as2.a5u.ie3.10rb.0.1.14y4.1gf.zax.1.c1r.poj.1.19s0.0.2.n2r.18a5.3xg.5i5.17.od4.yfs.h69.61p.16yk.1.3aa.khd.7so.1eig.9zt.1bye.165y.z6v.1czx.1eke.516.ycp.mqd.3.5il.8wn.8x8.ad4.1707.gb8.17xq.bgu.72m.2.ej2.83d.q11.6vh.17j5.1.1ek0.4vn.2.6qt.iwa.m8y.whf.4zn.1d.1eke.555.1963.ajw.pv6.wcx.kaq.4tr.zzd.1ekf.10mw.123h.uw5.1bnt.s5f.7ts.tb.nbc.7ai.1ejp.inz.ud2.yvg.1cib.15n7.rbn.14bd.t0j.zcj.484.yks.drp.2ja.i6a.i.n40.1ekf.1vz.9ht.18wf.8j4.11bz.q6f.ylk.1eh9.16s3.1b87.1cjq.256.2d.6k0.1dl3.jt7.lde.18zq.18ou.2.9xe.kxc.1d0d.ec1.yf0.iif.d17.1.t26.1ekb.cyb.3ky.1e9q.2.2x2.14j3.ffi.160n.1574.18xt.ew8.gjk.2.15uf.m1b.10cs.k9e.19la.5eg.1drc.tx7.1aa.b1p.10zo.j4m.0.17go.127y.166h.0.1.q.ekc.y0o.3ib.1dzk.sva.egv.qbq.6yd.fwl.19f6.j27.vk9.3b9.znf.2sq.xfh.12yz.ejo.qsf.fuf.17sa.hgs.ntq.11jj.164.1559.1c6r.tv1.5n9.yur.2.13yc.133u.13eb.1ekc.9gg.41t.toe.bu9.1b3o.10bh.0.1.7p3.0.1.x91.z5w.1.bwi.ap6.axf.0.1.zzm.0.1.yp9.1bg8.tgt.16fu.wig.0.13c4.ko9.qei.2.8s8.13b2.154x.jo0.18be.sc7.tqn.bmh.2.5l8.36f.1da5.1868.jx0.xxs.15yx.1e5a.2.zw6.fyl.10k0.4jr.vna.1e1q.85g.1bmr.hit.vn0.1b9d.uyl.m7g.xpy.140t.0.9ll.h7a.enb.1c2e.lre.6pe.qzy.yzc.dne.28c.1cri.aqw.hc9.e27.9o9.19sw.1io.b0g.6jb.ft2.15hx.17hq.16es.1eh2.18zw.6tv.qm7.637.cs.adh.1dxu.14mg.4hk.zdx.1dr3.csj.m80.z7p.1e2v.bev.1ei.5q.10vw.458.xgf.1dld.1.1anj.1atr.ejn.2gg.r3.1ejz.4v2.8s6.3.1bo7.wg.nhb.q2c.mk4.16vr.lyp.14yb.3ia.2.2x6.a6n.s6j.14zt.r71.bpp.6z2.6k.17s5.164a.jzm.dsv.ltr.s9y.k4l.1adz.uu2.z79.1eh2.13c9.12ze.7of.laf.cyk.mh2.1.1eix.19u0.izs.n5p.1cw8.1a6n.31v.nnt.tw2.j2x.70j.1abk.qv0.nkc.1ekc.147u.udv.1ekf.ic6.pnp.t9r.13zl.e87.n6z.16o7.1dqx.1262.k1b.shs.1043.9zm.1.2ek.167n.3sa.dr9.kh8.0.0.1.3lk.gin.gdv.1.xbx.1cym.1.jjl.0.2.1cx5.u10.997.1dvd.bfj.thp.9qi.1bsl.16im.11j0.1.1b75.10nl.e27.241.aar.zhq.o9k.4xy.zd9.kew.vs4.y8o.168y.3.jh5.10ja.1d9u.scn.zji.12sp.r2v.8qk.534.2.16qr.113y.dlg.16b5.7fg.9u7.1ekf.1ej1.2.8wq.0.rqd.gdj.189g.jxn.evh.1cok.56.iwc.1eka.vzl.11qo.17be.12b8.2x0.65r.14m2.tuu.nrt.xsh.16lj.1ejy.m7d.18pp.dq1.pkz.18rl.jsp.1avs.frz.hmq.fva.kn7.2k7.wqg.19vf.59v.8k9.3dj.cg1.v5s.16l1.lxf.le4.fh2.k6c.17ib.601.cy4.nh6.uap.15t7.7hy.gyn.nxu.4xw.lkl.d2h.19dd.4w.14kb.2.5c2.8jv.o40.j7.e7l.2ix.wh8.2lt.atr.po2.18ss.i8c.1ace.1.1ei3.1b02.e5w.odm.lb7.1eke.14ho.2.12t.199i.cez.1dzj.1e.ycl.1pz.1e4o.11jw.104j.wgo.5ev.fi4.1cq2.n09.unq.1den.1e3t.tpa.lmy.x1l.hf0.11qf.doe.1.qak.sim.t7n.j6f.7bk.6g.48v.pae.14vf.fbn.7vg.qdq.2d0.1acv.13nk.1e77.432.2.1ekb.gb7.17xl.1cq5.3.1cmb.so0.wkz.smr.rvg.5au.182o.140l.1ei1.1amh.1dbh.1bvu.ca4.csr.14yg.1dx4.ue8.5n6.tia.13mn.141i.132y.s6e.tv1.e1r.x5q.15uv.jfu.gt7.k3x.bez.c.kqw.iuf.n3f.fgr.r8u.14yy.9d6.3f.37l.1edm.14ss.17bm.jx.10x7.pcj.4oc.xzb.4h1.8kx.ao.1bc8.8px.3i0.11bi.1dua.1220.g0.z3f.kne.z8n.nyk.twd.3j.13jz.ocj.1c8i.1eiy.1c4s.o9s.mye.7fx.t1s.1afo.14ht.15gm.1a8w.23c.k73.b8h.k5o.39i.122i.2.13on.izp.r3u.bli.15e4.qfj.1ekf.wmq.0.0.0.0.0.1.qma.0.2.1d5x.xv3.igv.14jo.x4w.1are.10xr.dfn.1zx.jj5.2.d2g.zq2.14d0.rzg.l57.nym.x93.1.1e2b.on7.bf9.qya.ro.udr.1704.er5.118r.ele.111n.1cuj.12e0.v08.84x.1.j3f.83f.1aih.dvl.g7n.110m.mtq.2.ck7.19n.fc9.nxo.14pu.h46.6fc.lkc.2.sb.1ejs.u3s.hpn.64j.bwt.dqm.8ho.jzg.1cin.1azq.1a3j.1.dvf.w5j.b12.18m9.pse.10vi.3g.p8f.19q0.f6r.1cht.25p.n7p.b5x.13uy.114c.1cp6.6aw.j5r.12iq.yz2.kie.twg.141d.akt.1aa3.bij.6zi.srs.bo7.9.bh.5dl.lmb.jyx.16ce.dtg.22y.1bzi.25z.yw.d4y.6wn.14x3.fp1.116r.xzm.fs3.s69.1.1eke.6ns.oku.93y.b63.18kh.j4k.s05.3.13l3.hk0.u2u.1e9y.1avd.1cv7.b1w.bov.1ebn.2.1ekd.1ao.ngk.1cl.jyd.c5.1abh.0.b9f.3me.qae.2kv.3i.1ejh.bu1.jpd.5qb.3.j1i.eo8.1ekf.1cwb.6bp.96a.dcm.1eke.pao.88.1iq.kyo.v06.14np.s7k.z46.ohv.vgz.184r.zif.yxx.149u.dku.dca.bw2.etq.sj3.dh2.5dd.2k6.8mm.3xv.10hr.15q4.ph3.59.lo2.16no.1c36.18q.4l6.19a3.nxj.f5g.ncb.1vs.1d2x.dqz.1l7.140f.1t8.10c4.q9t.r.jit.15t7.ose.1126.10d4.hiu.lht.jq3.131o.lv.2yu.11a4.7z7.19ph.10o1.cfh.11o1.1eka.17rt.1a0a.q6t.ars.5om.15kv.1cuf.1ekf.15qm.bxy.ys3.fzr.ljy.16vt.p6r.10mk.19nt.bj4.y26.to5.10c4.2.lyr.a4o.1ab1.1bcj.7ps.wkd.192l.yit.1.1dq8.0.1.yqh.0.2.a47.7n1.3aj.jul.1.ze1.18bd.1wc.1.euq.3ty.1.jus.0.2.hgy.15kx.61b.fxr.gej.yls.16is.b0f.h88.frn.1.17u9.muv.1c1a.5ip.157j.1ef7.18ec.13ni.au8.1ee1.wb4.nk.tgv.0.kju.1e8c.4f6.un6.fmz.v2h.2.1d91.10t9.1ekf.1e2n.h1d.jw.z7y.p2w.2.wd6.14o1.1ddo.ua9.84x.zlx.zg8.4wh.62a.9st.1e01.l89.z8d.40e.k69.3k1.drp.9h.1eie.1cb.1690.1ejx.9ea.16vq.jh5.l1j.2df.eex.16sb.8r3.g0o.1ce8.121x.t2l.p85.m0p.ksg.5rq.16qc.gz6.ah.ncs.11fb.1561.554.1dva.iyc.yi1.1dvn.bje.s5a.ubv.10wo.1ciu.ifl.2a4.17jd.11jw.f5d.1dmf.6p1.15wl.2.1ek8.c4r.kms.4z4.192y.2w0.qpy.5c3.gl1.1brj.9fa.cx5.1ea4.2.c8a.1c8x.1ea5.l12.oj9.t3h.1eju.kpx.1.9.14wu.1dqg.1ecm.euz.jb6.1ekf.2p2.vxr.br0.ufs.16k9.1eam.2.1ehv.yqz.4w8.yjm.zbj.19hy.1ejw.64k.1alo.1ii.1a69.xar.1046.uot.wel.139v.qtg.8jm.b02.1b1m.a5v.5n1.ciy.g0l.10kk.1auj.15j5.vbc.hoi.r4l.n7f.13kr.b8a.1gf.x3p.onh.xvx.eo0.r40.1dbq.k3w.1xw.l2t.vr1.ayu.q9f.xai.951.472.9hk.116b.19.v9m.9a0.10j9.mrg.c0n.izj.144i.fhr.1ejy.a5z.0.0.1.16ub.0.1.hlf.8k0.0.0.0.1.coj.8r0.191d.0.8lu.vd1.4ts.23x.9wv.b6n.w9u.4lr.gnf.2.jnu.1bcz.zjc.19n.jot.4y7.1c15.c2g.2.13lw.hji.hg2.5wg.12io.1ekf.pqs.lze.2.n7.6wm.19tp.hrn.1d21.8no.1wj.1eke.w8u.e9i.soh.1ek8.cs0.r3q.1dag.6si.ap5.dxg.1cvc.wpz.jmu.gqg.e68.15wc.agl.pxr.me3.a34.ty9.yv2.b2r.18pw.1eil.fzq.o5m.1nc.5s6.lnq.b2g.aq5.m8h.p8g.7gq.14tu.b46.1ce0.4qz.1ej9.c9.1buk.1ekf.13s.hb2.isn.wzn.gug.n9y.4ca.1ej6.1e2j.usi.txb.1.t92.x1d.b9.ved.1d7b.h19.r9v.tdu.1.15cl.66c.if8.d5u.z9r.1.1ehd.2.ngt.uey.1b2g.trg.16bg.tom.1aov.1bvj.n6q.qfw.bmc.1e3q.gr.f8b.1aru.8ko.5u.3.oz9.ow1.10sq.1572.15dr.1cl5.pc5.spd.xh3.7o3.1ao0.13s9.1ekf.xlw.pu9.8q5.nok.s9z.93e.123y.ds.6aw.r2r.6sd.1bxu.55n.gl2.ic5.4lz.ngv.c1r.5is.z7s.yzj.186x.17t4.obt.104.i61.1dfg.i9k.11t2.17d8.hzt.12az.19rn.zss.1eb8.wpn.2z6.1dg2.1cdt.0.vto.404.j33.1aj8.16k9.pb4.2.bpi.knw.1eka.1ekf.10jg.z4.1ebt.903.13hf.f3a.e0h.1ab0.1ccg.cjy.6.h8b.4ut.wpi.15ls.3ir.i5q.19kf.11bl.9ru.5rn.1ekf.tox.1ekf.hqr.med.8fu.rzb.u7z.2.dii.9xp.l1k.wg9.uv0.x9t.13us.14zk.796.19m8.0.0.1.1cr.76.5ke.0.0.1.foz.r1o.1e4j.yhf.3qn.10sb.154y.hz7.f79.cho.bwy.erf.2wv.3.tih.78i.hdh.wlm.bpa.by.ajd.a22.jt5.1.59n.hfo.3s5.1s4.1.1eg8.9ki.y2i.ach.15l7.815.q59.d1x.w4j.84j.o8x.y.ux1.zby.1ekf.1ale.ome.q.niy.5oo.zi6.nt8.wu1.hha.gf8.1w9.l57.g5t.ugc.su2.qxg.2.ezj.n0y.jbi.fvl.13iq.uy2.neb.16ao.r6t.19ug.y2k.znr.1d52.2.fc.10zs.qd5.xnp.k7g.qh9.vyx.g6u.2.14vy.14v.vlv.133x.3.1a3b.ul5.a7l.1715.89k.15bl.kpo.o.1egt.14ta.p3i.10ui.16ig.fri.1ehb.ept.iwi.95e.36u.0.3.859.18hs.16uq.149g.fx5.1777.tz4.1ag7.1.rxc.f3h.8rl.ml4.1dwu.16b.h1g.a.l4p.1097.hoj.o71.o.1b86.xo3.g3y.tgv.14ob.11mf.1eg6.wwt.7wm.69.6.9nk.1eka.1at5.15te.1370.13hz.cuq.wsl.1bln.mmn.19jk.gxv.o8u.1dnv.9wo.gfo.qqr.1cnt.ctc.19n1.1ekf.11er.14fb.1ek1.j4k.1tk.1a08.17zj.vf.4ty.1aks.rp2.10rv.7.1an0.vcp.quz.179h.cac.1245.3sf.1c3p.p55.1aod.2vf.177e.n.16ye.13xs.ct.17tg.rzl.j80.f8g.ty3.nre.qnv.8si.vrl.12ve.1.dbf.yso.jdb.ki8.15f3.0.1.p5p.0.1.kmi.ubd.0.0.1.2vq.0.2.v95.szw.bbq.600.u19.oz3.s5h.9d.ugi.yiv.0.1dos.wb4.16mo.3.sxf.x41.kjb.gqx.y8g.r2.1n.fzx.4t0.2.fe0.kzy.fur.1ee4.1a1l.18ap.1c6q.v6w.2.1851.1eka.i3t.vla.4yd.hfd.1eiz.5us.2e3.osl.r8o.ax5.3y7.104k.436.1eke.hej.vwy.lnh.149t.6b.1ana.m98.ora.z44.1st.9xz.1cq8.157c.gqv.18gu.r9q.swr.lbg.1eia.i6k.ibt.11fr.j4k.1au4.ihk.sg6.2yg.va5.g5y.bda.got.ig2.1c1i.rhd.g07.r0v.bpi.d52.u6b.136c.3ue.43g.ju.0.1blq.u8d.2.bzz.sct.181m.p0j.51y.uhr.tji.die.knr.13lx.scy.v8p.oz4.1.11ia.kir.g7t.12hf.4kx.jow.xq0.2.zgu.duh.1eax.156s.npl.x11.e7b.htf.oy5.1j9.16vp.w5z.zhx.88u.k9n.1jf.2tn.bt3.2p9.m5s.pjl.15ep.ecc.ff.0.ak4.v18.0.2.z2r.0.47z.166y.3.6.0.v5d.1dvy.eyk.tez.vl2.htq.1cm5.18cz.7.j0l.z9e.y4j.vy5.12l1.1dlf.ua3.1egt.16wz.rqf.18d9.kae.fd.jjs.5nq.11vd.17nd.13cy.uvh.19ul.oqo.c8a.t3t.1btx.her.12do.c2a.anp.elu.b.gjk.6h8.19wz.1ekf.1c8h.q6a.xqe.nd2.144f.ppj.dxy.vxz.47f.cuk.j8b.1a0j.12l1.frs.ywv.1cjr.eeo.y2v.22u.7um.12at.w9a.uo3.1d3g.109j.1513.146c.vie.1ddc.f4b.10wl.t5r.whk.15xy.xsw.bml.zhe.827.o98.s59.y41.35a.1dnn.1ejk.1c.1829.mbp.h7z.2.1ra.161m.28k.brq.1amq.1ean.z79.1dg8.1e6i.10wo.1.1cvf.1.6ra.8pq.14be.10ju.1brk.1.ldd.1.1.g79.5z8.1ejg.1.c67.ykm.1.1byd.0.2.prm.m17.167y.etj.0.af4.129.fj.vic.127e.0.4.16l7.1c0r.0.n9a.1c40.149n.bc.ajq.ld4.2.8sh.t8q.1756.fb5.18dh.12on.33m.or6.1.q73.y9k.19dn.9kb.bfx.15oi.mg3.1e1l.1bnc.5j5.qb8.613.mvu.1eai.qgh.ppo.cbs.15er.alo.16uf.1766.1v6.1e9n.cjf.1737.1e16.14g2.93o.14gd.1aey.7dc.1.f3a.763.gd5.12l6.41o.1c55.q38.ki2.1.177s.nkk.nq2.c9p.1c8r.0.hyv.2.h4q.j8w.1e7l.d34.53e.vn7.106q.hrx.6ca.38u.sm8.59a.l7h.4da.7lc.184f.b67.2.za4.1but.ee1.uic.1azh.n0j.12wx.rvn.1297.f6a.h0a.mqz.vyh.nr5.wzt.14iv.uir.17a9.ue2.jjm.1ku.3ng.9ut.dr9.6w9.tka.oqq.1zl.8j5.p39.17uh.uq6.14q4.qup.ba2.aeu.zf.5d3.9t3.15wo.148.pyp.cf2.167y.1ase.44m.s2a.6jf.7ge.18r1.d1u.21h.18nu.4wx.cok.bgd.u90.wog.1vf.8m2.paq.gvp.1.aj2.1ag5.uz6.emu.132a.1.12u1.kag.h26.19rr.1ek9.j5q.103p.0.1.12fp.972.w8w.1.x7a.vga.0.1.10cj.137u.1ehk.9x8.120y.7il.16it.1c0y.1d8s.uor.2b6.1eie.g4z.1.1c3d.hk8.or9.1cce.p6e.1dpz.iua.1.vud.14.1eev.rxm.1.1299.ran.139b.5j1.ty2.dgu.1ecf.12hz.91g.407.19we.h8m.uhg.x1o.199q.ras.svp.hqa.ryo.jcc.iiu.qq1.893.cbj.et9.19uh.tcz.76.1ekd.5ih.1chq.0.ufn.vg0.sup.2.kpb.4me.dkq.qny.sqw.tmk.1eke.190d.1.1e6r.ey0.1v2.lz8.b3h.1j.qcq.19yt.f6k.59h.48b.hep.19yr.3.e69.2ax.o1n.13gn.beh.jpm.m7u.l6p.1dqa.1256.qks.vfl.ai4.16gk.ve5.15ls.11ys.5ww.plr.5gs.5mb.pla.8b9.12ur.6rm.1eb1.1.rtb.lyg.13p1.2.s0j.1cva.ar.noe.19y9.hkp.tf6.we.oru.18xg.7j7.a0e.12wq.11ns.5qr.5li.18ws.ahp.osy.1dat.12.121a.mfw.17te.1dkj.1720.1lg.1dkh.21k.vw5.tu8.16rw.118n.3.w1y.1au1.kyb.xnd.17hh.e3y.v6h.nst.v72.7h1.nlk.4ah.f8r.17w1.1ejp.jid.15t7.141e.n4x.saw.1257.e3r.6lb.kvf.1ci3.zw6.1a8v.t6l.1.1da1.8as.p83.0.rs3.1.mvh.1eei.m6x.ct.1e4o.gjf.14qz.0.1.wij.vp0.qoi.0.1.jhw.0.1.17h.1e6s.e35.175y.2.0.lmm.w8s.g0f.3.124l.d72.4.glu.x4p.kh1.c0r.1cva.xqz.2.zq8.144b.aga.aqh.10q9.11dj.w9s.ol2.1.rph.1r.3cy.5yc.17jy.15tq.1a6k.3rn.jc8.1ca9.1n7.dqj.9i6.18u6.c0e.a3m.6am.14ef.nu1.27d.n1l.19vo.vfh.w8r.psn.j65.13hi.hta.2v3.13dg.el2.2.10bd.1du1.v25.bqk.ybq.131.2jn.r1m.1ekb.16x0.2.1bku.6d4.0.1eix.10bt.1.6qc.fem.1ekf.1.14sm.16a4.r1l.vqr.1167.8dg.emd.1dz0.1dbo.og.fs7.18bj.11r0.3.x4x.yi5.meu.9t6.1ekf.1ejz.1eff.me0.11hh.xtd.x6.uap.4wk.10su.107z.jb5.6ls.1ekf.ul0.dpa.7.108o.19tc.pwe.rv4.2q.1bgx.i0d.1rv.dht.1c4i.x13.dpa.64n.cij.1.18ym.h.ilc.1d.xfq.mad.13xs.gva.8ux.6c9.xgd.d5y.170h.18s7.14gy.96z.1azd.7.1bwl.164w.1843.lqo.15t4.tsk.del.rxz.6x1.ssv.e2v.1ejx.llo.4ks.1bub.vh3.1bn5.1sc.168h.6q6.0.17ck.17f8.fa.ood.hjj.17bb.ebs.qqu.y8c.vyr.3n5.lkt.m3t.3.xtb.myx.1rd.v.1.rbe.11yr.zp.11ab.19sd.1.9hu.32y.20b.zox.hmu.kzk.m7b.1.1a0h.0.2.1avd.auq.b19.1bkb.1.oa8.82d.i7w.0.1.kzd.1.1.1cj4.1cx0.8yb.wp0.10a2.qj5.1e3v.13ct.19mp.1cle.1ekf.8bd.1eiy.0.1d1a.6ty.ykt.jz4.1cs1.g08.1.vq.10k.y7k.rdo.1.v9k.th8.5dr.twm.5jj.ydk.10lr.1ek6.143a.urj.19ez.xjr.55e.4a2.jm4.r7t.4q8.tyz.cqe.9gb.u5s.otd.8a4.3ab.vz.fdi.w58.d00.11az.13ic.hij.0.668.1ek2.u5c.0.xgc.1ek8.1ta.19da.dmj.pks.1.vrx.6l.1c81.bh5.15oq.fst.sb6.18u2.9xy.9to.1ead.14pj.8fs.oad.9ij.532.7zo.2i1.62x.19ur.1756.l9b.1ehl.ynp.12a5.1d1q.lx5.uix.wd8.eg9.175o.18bd.nv7.1ei1.17ef.1i.iko.u5b.1cdk.1dyp.18gq.yd6.qfi.1.ltq.bgo.rqi.ky5.ngk.1d1h.1e3p.syd.7vg.7u0.1edl.1ik.w9l.12v2.hv9.kjp.aer.95m.5q3.rda.nbk.18jf.15y5.qpj.cir.6fh.vdy.1ccn.nt5.pun.ju0.vt.1.0.0.1.0.0.0.0.1.0.1.2.0.4.2.1.2.0.0.1.2.0.1.1.2.0.0.0.2.0.0.0.0.4.2.0.0.0.0.4.4.0.0.1.0.1.1.0.0.1.0.0.0.0.1.0.0.0.0.5.0.1.0.0.0.5.1.0.4.0.0.0.1.1.1.1.0.5.0.1.5.0.0.2.5.4.1.1.1.1.0.0.4.3.1.0.4.2.4.4.2.0.3.1.1.0.3.0.0.2.1.2.1.0.1.1.0.2.4.5.4.0.0.0"
				),
				reason:
					"lane R2-ORACLE's red, not shrunk: a query of two rules over TsvectorGe joined three times, with an attached child whose aggregate-less head sits over a total fold, its read and its read-back's write each refused by PostgreSQL (42803) where the fold read its key off its input region, not the parent's value (red at main 94d3f1f1; ir/rel.ts FoldOver total keys)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.0.h.0.0.1.0.0.0.1.0.0.0.0.0.1.0.1.1.0.0.2.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.1.1.1.1.0.3.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.1.0.0.0.0.6bk.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.xpn.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.1"
				),
				reason:
					"lane O-PROOF8's rotating-stream red at seed 0xda965431 case 573, not shrunk: an attached child counting the parent's Rel0x0 rows whose fixed0 is in [0], at a parent with none, which grizzle delivers its count 0, a total fold's one row, and the public oracle's meaning, which built every child fold as one row a group, delivered no child (red at main 6cd4df78; meaning.ts headFoldOf)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/public/public.test.ts#agreesWithTheReferenceOnGeneratedProgramsReadThroughEveryPublicForm:-:0.2.1.0.1.0.1.0.1.0.1.0.0.0.1.0.1.0.1.0.1.2.1.2.0.1.0.0.1.0.1.2.1.2.0.1.0.1.2.1.2.1.2.1.2.1.0.1.0.1.0.1.2.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.18y7.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0"
				),
				reason:
					"lane ATTACH-WHOLE's red, shrunk: an attached count of the parent's Rel0x0 rows at its key Bool, a vector, no key prefix binding it, so its groups are derived whole (cte-policy WholeChild total): a total fold's group read at its key by a bare = (GroupRead members, filledGroups' NOT EXISTS), which PostgreSQL refuses for a vector (operator does not exist: vector_ext.vector = vector_ext.vector), where the type's own equality (LowerContext equal) reads it",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: '\t\t\tif (q.orderBy.length > 0 && q.body.kind === "core") {\n',
				replacement: '\t\t\tif (q.orderBy.length < 0 && q.body.kind === "core") {\n',
				why: "A core whose query orders by its columns folded: the ORDER BY reads the folded read, which the statement no longer binds."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\tif (aggregatesOver(core, a)) {\n",
				replacement: "\tif (core.among.length < 0) {\n",
				why: "A leaf whose column a sum reads folded onto the walked row: the sum moves to the walk's level, inside a FROM, and the read fails where the reference reads no row."
			},
			{
				file: "packages/engine/src/lower/conservative/group/index.ts",
				original:
					"\t\t\tmembers: keys.map((k) =>\n\t\t\t\tcx.equal(columnType(node.heading, k.column), columnIn(input.map, k.column), k.value)\n\t\t\t)\n",
				replacement: "\t\t\tmembers: []\n",
				why: "A total fold read at an evaluation folds every row of its input (GroupRead members), every key's: the conservative lowering's child count, read beside each parent row, counts every parent's rows, where the reference counts the parent's own."
			},
			{
				file: "test/support/oracle/public/meaning.ts",
				original: '\t\t? { kind: "total", parent: outer.parent }\n',
				replacement: '\t\t? { kind: "groups" }\n',
				why: "The meaning's child fold one row a group wherever it stands (headFoldOf): an attached count at a parent with no child row delivers no child, where grizzle's total fold delivers its count 0."
			},
			{
				file: "test/support/oracle/public/seek.ts",
				original: '\t\tif (source.kind === "interior") {',
				replacement: '\t\tif (source.kind === "interior" && given.size < 0) {',
				why: "The refusals of a match's interior stage read no further, as before: the kept interior lookup of a prose field is predicted admitted, and grizzle's refusal fails the case's setup."
			},
			{
				file: "packages/engine/src/lower/conservative/deliver.ts",
				original: "\torder === undefined ? unordered : completedSegments(order, heading)\n",
				replacement: "\tunordered\n",
				why: "A delivered relation's rows sent in no stated order, its subquery's order assumed to survive the outer level, which PostgreSQL never promises: the order law refuses a read whose rows can stand in more than one order and whose statements state no ORDER BY."
			},
			{
				file: "test/support/oracle/public/seek.ts",
				original:
					'const binds = (j: Connective): boolean => j.kind === "and" || j.args.length === 1\n',
				replacement: "const binds = (j: Connective): boolean => j.args.length === 1\n",
				why: "The oracle reading an Logic.and's comparisons as no filter of the rule's, so it misses the equality a text of no byte bound is stated in inside a connective (docs/limits.md, Keys and indexes) and reads grizzle's refusal as one of an installation the rule admits."
			},
			{
				file: "test/support/oracle/public/seek.ts",
				original:
					"\tconst members: ReadonlyArray<InSet> = Arr.filter(rule.inSets, (s) => s.values.length > 0)\n",
				replacement: "\tconst members: ReadonlyArray<InSet> = []\n",
				why: "The oracle reading an Logic.in as no lookup, so it misses the membership a text of no byte bound is looked up by and reads grizzle's refusal as one of an installation the rule admits."
			},
			{
				file: "test/support/oracle/public/seek.ts",
				original: "\t\t...Arr.flatMap(rule.between, betweenSides)\n",
				replacement: "\t\t...Arr.flatMap(rule.between, () => [])\n",
				why: "The oracle reading an Logic.between as no range, so it misses the range a text of no byte bound is read by and reads grizzle's refusal as one of an installation the rule admits."
			},
			{
				file: "test/support/oracle/public/seek.ts",
				original:
					'\t...(q.bound.kind === "take" && seekRefused(takeOrder(q.heading, q.bound), queryKeys(q))\n',
				replacement: "\t...(false\n",
				why: "The oracle predicting no take's seek, so it misses a take whose order's keyed prefix holds a text of no byte bound and reads grizzle's refusal as one of an installation the rule admits."
			},
			{
				file: "test/support/oracle/public/seek.ts",
				original: '\t\t\t\t\t? ["page seek" as const]\n',
				replacement: "\t\t\t\t\t? []\n",
				why: "The oracle predicting no page's seek, so it misses a page whose order's keyed prefix holds a text of no byte bound and reads grizzle's refusal as one of an installation the rule admits."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tif (c.kind === "inList" && !c.not) {\n',
				replacement: '\tif (c.kind === "inList" && c.not) {\n',
				why: "A membership read as no lookup, so a read looking a text of no byte bound up by an Logic.in is admitted, read whole, where the rule refuses it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t? column !== undefined && !equal.has(r.key.column)\n",
				replacement:
					'\t\t\t\t? column !== undefined && column.kind !== "text" && !equal.has(r.key.column)\n',
				why: "A range of a text column read as no range, so a read ranging a text of no byte bound is admitted, read whole, where the rule refuses it."
			},
			{
				file: "packages/engine/src/lower/shapes/take/index.ts",
				original: '\t\t\tlimit: orderedLimit("take seek", orderBy, cx.boundExpr(node.bound))\n',
				replacement: '\t\t\tlimit: { kind: "count", count: cx.boundExpr(node.bound) }\n',
				why: "A take's LIMIT stated of no index order, so no index of its order is asked, and a take whose order's keyed prefix holds a text of no byte bound is admitted where the rule refuses its seek."
			},
			{
				file: "packages/engine/src/lower/shapes/page/rows.ts",
				original: '\t\t\tlimit: orderedLimit("page seek", orderBy, limit),\n',
				replacement: "\t\t\tlimit: rowCount(limit),\n",
				why: "A page's LIMIT stated of no index order, so no index of its order is asked, and a page whose order's keyed prefix holds a text of no byte bound is admitted where the rule refuses its seek."
			},
			{
				file: "packages/engine/src/schema/representability.ts",
				original: "\tgist: gistLookup,\n",
				replacement: "\tgist: wholeLookup,\n",
				why: "A GiST entry read as holding every column again, whatever its class: the GiST index of a read binding a vector beside a range's Allen relation keys the vector, which btree_gist has no class of, and PostgreSQL refuses to create it."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					"\t\t\treturn isNonEmpty(lead) && isNonEmpty(bound) ? { ...p, lead, bound } : undefined\n",
				replacement: "\t\t\treturn isNonEmpty(lead) && isNonEmpty(bound) ? p : undefined\n",
				why: "A GiST placement read as leaving nothing out again: the GiST index of a read binding a vector beside a range's Allen relation holds the range alone, its entry leaving the vector's equality out, and serves none of the placements its request states, the index engine's internal error."
			}
		]
	}
)
