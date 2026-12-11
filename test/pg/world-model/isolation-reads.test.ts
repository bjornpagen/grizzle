import { constant, oneOf } from "@bjornpagen/testing/gen"
import { ReplayToken } from "@bjornpagen/testing/property"
import { reads, readsRequired } from "#test/pg/world-model/isolation-reads.fixtures.ts"
import {
	dbSession,
	directTransaction,
	docsChainedRealities,
	docsInstalls,
	leadsOf,
	noCheck,
	programProperty
} from "#test/support/worlds/drive/suite.ts"
import { docsUnionInstall } from "#test/support/worlds/model/bases/docs.ts"

/** The worlds model: isolation, reads: every role reads exactly its world. */
export const isolationReads = programProperty({
	installs: oneOf([docsInstalls, constant(docsUnionInstall)]),
	focus: reads,
	steps: 10,
	required: readsRequired,
	realities: docsChainedRealities,
	lead: leadsOf(directTransaction(readsRequired), dbSession(readsRequired)),
	check: noCheck,
	kept: [
		{
			token: ReplayToken(
				"test/pg/world-model/isolation-reads.test.ts#isolationReads:-:0.1.1.h.0.0.1.3.3.0.1.0.0.3.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.2.0.2.0.1.4m.4.b.3.6.0.5.0.0.4c.b.8.0.3.aw6.1.1.0.0.1.4.5.0.1.2.1.0.1.0.1d3.0.0.1.2.2.1.0.1.3.1.2.6.2.1.1.2.2.1.1.1.2.1.2.3.0.4.1.0.1.1.6.0.d0edjm.1.1jihrv0.1.prh0xa.1.1fxhy1b.1.19qt0f0.1.14d2pv9.1.17hzyei.1.18echrv.1.10rdcqt.1.10757x1.1.1cj176j.1.1kcra2c.1.1g4k2kw.1.3pmywe.1.1932c6u.1.1e9m65w.1.1dvxyo2.1.1r4t7c8.1.15praig.1.6x4480.1.1eoswr.1.sflbc0.1.15obq1p.1.1fgaipd.1.10sf47w.1.f1x6b7.1.1kedf9c.1.f30syh.1.zo7q9m.1.1gviily.1.1xv8cwt.1.e3jk7y.1.ym32wg.1.1tu8unb.1.1icrnay.1.16xz4iq.1.10d3ro1.1.1fg7a3k.1.whowwa.1.1jpj6zg.1.19fg5kx.1.vwlo09.1.1mskd5g.1.1wma27f.1.10j451n.1.k604c4.1.1o52zrx.1.1uspgty.1.escaru.1.127rubh.1.10s7ttu.1.1rlo146.1.14ywo7a.1.1dmffec.1.1hos63r.1.1dt9cph.1.1ntxzw3.1.p5fu9t.1.1usgu4k.1.1hc91i8.1.10f67fz.1.1syfxca.1.1xwq9u7.1.tnj8q7.1.1k2wiw.1.15qzal1.1.14qehll.1.160pjny.1.1sq7go9.1.12lz3px.1.10isjpt.1.syvsdi.1.1i7ueou.1.euz263.1.phgl5b.1.17x4rnl.1.1oq6a0a.1.s2odtm.1.hwqrqe.1.lg3rxt.1.1p93c3b.1.a7jtji.1.4rs5ez.1.1cw286z.1.g3jjfq.1.10oyauy.1.1crmzju.1.lye4k5.1.qewo2n.1.fgt90u.1.1t96gyw.1.1fv8yek.1.1o17ckp.1.if04fc.1.98ud5t.1.199nthp.1.9ll1qt.1.2dy9ly.1.2eu981.1.y4izcp.1.1t2c1mx.1.1q5t2kj.1.jf2sxq.1.n2o38u.1.3aqcqx.1.r6913g.1.137ibyb.1.1xlzlmd.1.1vqphn7.1.dfp6le.1.1pi3yk1.1.7dp524.1.mfi9e7.1.5zj6y.1.1ow87x3.1.1p3sodg.1.1powan3.1.1x2mzfr.1.aexooq.1.1frtux9.1.1fnor1o.1.1u9whe5.1.1gn0ro8.1.hg0see.1.x0c4nc.1.1gt012z.1.c7ez.1.1106w6o.1.4myzro.1.u6b7l8.1.19uz088.1.uo2ouf.1.32kylj.1.kunwzm.1.1hn7km8.1.lw09l4.1.qc7n9a.1.122nqhx.1.opu68.1.1hszt4r.1.efqh9p.1.rr31zf.1.w7a5dc.1.wbc5gt.1.ifvekb.1.53lmz4.1.1m25uvj.1.1k0854p.1.160r6ko.1.fwwvfb.1.1a2dfxv.1.1sml2xx.1.1esoz75.1.so2pub.1.17utrx.1.ko97lp.1.1x1jtyw.1.19wd3mb.1.1xhsbiq.1.15hn72.1.ny0ao8.1.1xnrue3.1.cqfix1.1.l408ff.1.x1n1n0.1.1qmdizd.1.shcsw0.1.2g4slq.1.o9bsbr.1.kud83y.1.18nobib.1.1lid7vv.1.yzt1i1.1.htjktu.1.5wjx9w.1.1yzw0l1.1.18d9i59.1.yzq9vp.1.1l1684w.1.19d3f45.1.1eloio8.1.1l4j7df.1.ozcy4b.1.svrs7j.1.1hnwed5.1.n6zt6s.1.1ef4fwy.1.12nmc6k.1.3zq9pe.1.1w63x5t.1.5wiupu.1.i024yv.1.iw9mqq.1.1s0yw5c.1.1qnxb24.1.1j7ncc1.1.1b2d8bl.1.9gw8yv.1.1jb15fp.1.1wpttxf.1.o2g771.1.1tw7vzj.1.16fkxj5.1.msnutc.1.1e7ciy4.1.k52e1d.1.1yemt02.1.1k1mhmd.1.15eic4d.1.yhtbmc.1.18lunm9.1.18bwu5h.1.1yg3evq.1.nrx8f9.1.1oigase.1.yvqifs.1.1b96f44.1.l755bv.1.1y9opt9.1.gxfa76.1.vtey12.1.12fyc8f.1.gg7lj3.1.n2dtci.1.1k4utje.1.1n85yro.1.3xw8ru.1.1epumf4.1.1ph9160.1.gbgwh0.1.a1f8x2.1.wk72xf.1.11gvr2y.1.qpkldo.1.8clri2.1.1hxxn73.1.hdrqg5.1.18faoi7.1.1ap8n0z.1.1h1y69d.1.1dxdcte.1.1c0xypv.1.9nfuyk.1.h4yd9z.1.1rhs6w2.1.17oto1w.1.1gpt6of.1.w18fs2.1.1o4sobt.1.56j0bp.1.gnkidk.1.1sju0wz.1.uvtynt.1.v9ocmx.1.n5admx.1.1g65k4c.1.1o507s7"
			),
			reason:
				"a role holding HTTPRoute whole reads its table by Direct SQL under a predicate that raises at a row's id (lane F-LOCKCUT, VIEW-INLINE): the role holds SELECT on the table's declared columns, so the read sees every row and the predicate raises, where the model refused every table read of a role that writes none of it",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/check/recursion/scan.ts",
			original: "\t\t\t? reads(source.name)\n",
			replacement: "\t\t\t? undefined\n",
			why: "A recursion's step that names a role's query entry of several rules reads it through the entry's view as a relation, which the scan never reads as a union, so the step compiles with PostgreSQL inlining the union into every step, where it is refused as RecursionRefused, unionStep: the defect this property met at trunk's TEST_SEED=2219874524 (replay isolationReads:400080000.22), which 0dd538e30 fixed."
		},
		{
			file: "test/support/worlds/execute/session.ts",
			original:
				'\t\t\t\tcase "page":\n\t\t\t\t\treturn [\n\t\t\t\t\t\tpagedMember(\n\t\t\t\t\t\t\twhole.orderBy(\n\t\t\t\t\t\t\t\t...argumentsOf(Arr.map(read.order, (k) => [k.field, k.direction] as const))\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t)\n\t\t\t\t\t]\n',
			replacement: '\t\t\t\tcase "page":\n\t\t\t\t\treturn []\n',
			why: "A role's login declares no page it declares in its workload, so the installation holds no index a page under a declared order reads through but by chance: a page action's read, compiled under the snapshot, is refused at an index the installation lacks (UninstalledIndex)."
		}
	]
})
