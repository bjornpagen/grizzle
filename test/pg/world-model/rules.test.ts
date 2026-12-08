import { ReplayToken } from "@bjornpagen/testing/property"
import { domainRefusing, focus, installs, required } from "#test/pg/world-model/rules.fixtures.ts"
import { witnessesShowTheirOwn } from "#test/support/worlds/drive/acting.ts"
import {
	dbSession,
	drawnRealities,
	leadsOf,
	programProperty
} from "#test/support/worlds/drive/suite.ts"

/** The worlds model: rules: every law family meets writes through partial worlds, and range-keyed and pure-set entries write as the model says. */
export const rules = programProperty({
	installs,
	focus,
	steps: 10,
	required,
	realities: drawnRealities,
	lead: leadsOf(dbSession(required), domainRefusing),
	check: witnessesShowTheirOwn,
	kept: [
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.3.1.4.4.0.3.0.1.0.2.1.0.0.0.0.0.0.0.0.1.0.1.2.8.0.1.1eysxwt.1.aurxer.1.qepya6.1.1bhq2lh.1.xkhsa1.1.1s3gy56.1.12f90mc.1.1gcz56q.1.1svarad.1.uwstuu.1.1g9h1n8.1.jmxqeo.1.mlyfil.1.19rry57.1.djin9u.1.a54v4z.1.dvdb7x.1.1nf7eq8.1.t0ite5.1.6hlsdf.1.pontrn.1.p5t9w.1.1igas6z.1.1mhjcc1.1.1b0gzbs.1.7w58o4.1.1k032y8.1.7r8bei.1.1h8rfkq.1.m71wg2.1.14eptnt.1.ukiz8z.1.186vz1x.1.5797m9.1.1pif16d.1.196x9ms.1.d2y5b5.1.1ds0o4y.1.n5on3v.1.4d0eiv.1.1xjdruy.1.mwa6dr.1.pcm5pr.1.1vc28r3.1.14k0hix.1.k6ss88.1.1yjehih.1.7869gt.1.g3af7a.1.1a2zqjd.1.rv2oct.1.1kug4wh.1.1snojy9.1.5cmiqu.1.w2m0wy.1.f8e1ts.1.ocebdi.1.1j4wio2.1.yj4zv7.1.1jg1m53.1.1v3drza.1.rg6j4n.1.1gzn7zp.1.f27638.1.xvlge3.1.fj013b.1.1b4zciz.1.12suq2a.1.hvypwb.1.f5n9eg.1.1dmpmwc.1.9d3fk9.1.pd3ygq.1.1hwghui.1.10rfjh5.1.1fjdk9t.1.yzo545.1.15mrnsg.1.1w1s07o.1.egvs27.1.izxzrr.1.wf69fd.1.drbtw6.1.1xf9x7o.1.fid5yq.1.1rtey9h.1.90s3dz.1.mij9ow.1.q2xyio.1.fsn7h9.1.1durqyr.1.zu6i3f.1.1bd7ldy.1.1tyjotu.1.dovcun.1.2tygsg.1.1ohr0db.1.iklvwm.1.1rxe5qw.1.16ardle.1.ay37f.1.1d903oy.1.yoe6b0.1.ootb0v.1.nhybvj.1.85fmoq.1.1mcbv9f.1.18zjxjc.1.6vo36x.1.p776mz.1.1xzzl3.1.12f5byj.1.mlw5bv.1.vsu2jz.1.bmhp6x.1.1dxjr5b.1.1u0ybz0.1.1kaum44.1.1f7qc7z.1.1nmj7h5.1.1tzs4hi.1.1721viz.1.46ewcm.1.2b88ib.1.1m7v341.1.1n55rxn.1.lxsfy8.1.zkjcoc.1.1pyvkp1.1.1v6gwx2.1.t0f7fm.1.118o1a0.1.19moeir.1.1pazie2.1.1rbr4gh.1.jac00y.1.15yfx51.1.1nd2o99.1.1anj5v0.1.1vev8bn.1.16fxfyb.1.18nd6pk.1.17ganem.1.p81x49.1.f2oiq1.1.1quxxyj.1.q6pq2j.1.xd3ue5.1.12wgh8o.1.peahgp.1.42l6nd.1.1cknnih.1.6lenw8.1.1hm1e46.1.3bgut5.1.1v2ix8v.1.1lldf28.1.1fzdw3r.1.1xodgc1.1.6blkt4.1.kup0g2.1.19zp736.1.64g4da.1.1ctzqxh.1.mur212.1.c0xqmt.1.16hb2ev.1.7z200n.1.gc4sfc.1.4rhzup.1.z7w6f0.1.835yvc.1.1bkohqx.1.qooqgv.1.1g2u9p6.1.t6jhbo.1.z4l996.1.9ma7kp.1.61mwat.1.hqe9s5.1.12qfc6y.1.i8czyx.1.wxq8l4.1.2iiipt.1.d8b4ra.1.19o9crs.1.15omgjw.1.12ls5u.1.q6gu6q.1.1vuavs6.1.1elz3l0.1.14jcr7b.1.wllz8e.1.ekq9iz.1.10uoi03.1.l1mtp4.1.ygghzq.1.1c9e5ps.1.elll27.1.gfvhhc.1.q48o2j.1.1th404r.1.q2j3lu.1.i8gfcp.1.1r3y1t8.1.15o876i.1.co2kva.1.1mc5xsm.1.1n9cehl.1.131em6p.1.19d260n.1.10zgvg0.1.5ibmnr.1.g52l31.1.1bly17c.1.1tz0p0d.1.dwu3fc.1.q84g6v.1.1vuu8cm.1.1ldevfz.1.19hgzy8.1.qeif6u.1.1xma3ra.1.rm2hjy.1.mg0wle.1.1hzhb58.1.17xkuep.1.rc07y4.1.rpjory.1.sbwdll.1.1tz7zls.1.17khk9h.1.j6melh.1.bq77xj.1.14kqmlm.1.8vf66s.1.xy0d8g.1.1hhh2di.1.1agjq0e.1.193e7c2.1.xafofb.1.1u41nc8.1.ev396y.1.s7hkm8.1.jsc5ev.1.5ke0ow.1.8egqoa.1.14xh65k.1.10v4tqo.1.19kk78q.1.uuxquu.1.t0u2z2.1.1x36i8b.1.14u9ew7.1.1mzxn25.1.1uos1kx.1.repvfj.1.1i2fpsg.1.150qb0z.1.xagt8u.1.1ynu489.1.1sabeiu.1.1mh7y7e.1.xg2iax.1.f0vu4j.1.tdsw74.1.17prpn6.1.1qockpj.1.1u1gqs.1.1mbg7vv.1.rqm8h9.1.2goiyg.1.cy5hz7.1.9w8p34.1.w9jxrc.1.qfc7dk.1.1jjp49n.1.nfhkr8.1.15xwbme.1.1og6qbm.1.qbgufw.1.u9j65c.1.16jw6dz.1.18bba42.1.qa9n45.1.jwjgfw.1.1t4cfmc.1.1upvmd9.1.8p4rjv.1.1m71cki.1.1pyimnp.1.18984ub.1.1y32c41.1.cikdb7.1.15lyptq.1.1ixegv4.1.by1eo.1.s1fb4.1.5lrtc2.1.1q0gmro.1.17q62i7.1.dgwswg.1.11em2re.1.axvj61.1.qqmpnm.1.1fzuvx3.1.5a8lzf.1.fkzt60.1.104zw5p.1.mf87w9.1.1wsvkd.1.ewcpx3.1.p14une.1.snb6no.1.vtbj6k.1.xeobrg.1.16vbeuv.1.1bvkj0s.1.1i41607.1.6msca5"
			),
			reason:
				"TEST_SEED=0xde1b2d29 as drawn (RULES-RANGE-PK-HOST): one apply of two strata, a Talk insert whose key on event breaks against a stored row, then inserts of Opening at one room with hours [0,2) and [0,3); grizzle's host normalization refuses the second stratum's overlapping pair on Opening's range primary key, (room, hours) WITHOUT OVERLAPS, before any SQL is sent (write/normalize/normalize.ts hostPaired, since 7e9a6aa0), and the model compared a range primary key by equal values, found no host refusal, and wanted the first stratum's Talk refusal; the model's host check now asks every key by its values and then every range key, primary or candidate, by collision, in normalize.ts's order (firstConflict)",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.3.1.4.4.0.3.0.1.0.2.1.0.0.0.0.0.0.0.0.1.0.1.2.8.0.1.1eysxwt.1.aurxer.1.qepya6.1.1bhq2lh.1.xkhsa1.1.1s3gy56.1.12f90mc.1.1gcz56q.1.1svarad.1.uwstuu.1.1g9h1n8.1.jmxqeo.1.mlyfil.1.19rry57.1.djin9u.1.a54v4z.1.dvdb7x.1.1nf7eq8.1.t0ite5.1.6hlsdf.1.pontrn.1.p5t9w.1.1igas6z.1.1mhjcc1.1.1b0gzbs.1.7w58o4.1.1k032y8.1.7r8bei.1.1h8rfkq.1.m71wg2.1.14eptnt.1.ukiz8z.1.186vz1x.1.5797m9.1.1pif16d.1.196x9ms.1.d2y5b5.1.1ds0o4y.1.n5on3v.1.4d0eiv.1.1xjdruy.1.mwa6dr.1.pcm5pr.1.1vc28r3.1.14k0hix.1.k6ss88.1.1yjehih.1.7869gt.1.g3af7a.1.1a2zqjd.1.rv2oct.1.1kug4wh.1.1snojy9.1.5cmiqu.1.f8e1ts.1.ocebdi.1.1j4wio2.1.yj4zv7.1.1jg1m53.1.1v3drza.1.rg6j4n.1.1gzn7zp.1.f27638.1.xvlge3.1.fj013b.1.1b4zciz.1.12suq2a.1.hvypwb.1.f5n9eg.1.1dmpmwc.1.9d3fk9.1.pd3ygq.1.1hwghui.1.10rfjh5.1.yzo545.1.15mrnsg.1.egvs27.1.drbtw6.1.1xf9x7o.1.fid5yq.1.1rtey9h.1.90s3dz.1.mij9ow.1.fsn7h9.1.zu6i3f.1.1bd7ldy.1.1tyjotu.1.dovcun.1.2tygsg.1.1ohr0db.1.iklvwm.1.1rxe5qw.1.16ardle.1.ay37f.1.1d903oy.1.yoe6b0.1.ootb0v.1.nhybvj.1.85fmoq.1.1mcbv9f.1.18zjxjc.1.6vo36x.0.0.0.0.0.0.0.0.1.vsu2jz.0.0.0.0.1.1u0ybz0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"the same seed's shrink, its 217th case failing in the run (toolchain 881b22a3's best so far): the same pair of Opening's additions refused by its range primary key before the Talk statement runs, at step 8",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.1.0.0.3.2.8.0.0.0.2.0.0.0.0.0.2.0.0.0.5.1.5.0.4.3.1.fw7rx8.1.arsyx9.1.v4tbdj.1.1yhrjl6.1.ioqvsi.1.13qxboh.1.182g56k.1.14gy2cf.1.zsx69e.1.bf4v2e.1.10i01ry.1.8nvddf.1.tj45zs.1.19k57ij.1.3izqni.1.16yxiwj.1.kbjrc4.1.1icoe0t.1.1gwvdma.1.xnphnh.1.btthdq.1.1d7ynwp.1.1rhlc8g.1.2dqmr6.1.12ttrqe.1.1yqrmb0.1.1rs7xq6.1.1p9x03m.1.1hr8tt.1.15wwgyc.1.1cj8ni6.1.1kgou2e.1.qc8asz.1.bx1x2s.1.10rsupr.1.1ll4kjn.1.129xafl.1.8scrfn.1.1sk1qxd.1.1gmumv5.1.1eaqxox.1.1dug1i2.1.1wemkdi.1.u82uz8.1.xxztwr.1.mko8wd.1.1ve0pbw.1.1ntkm2t.1.14v8hxo.1.a09swc.1.1tr87fa.1.xclt88.1.1dvwqwd.1.fwigvy.1.yzgyzj.1.15beghp.1.1xb9fs6.1.1xzdv88.1.5ltqfe.1.2h8afz.1.12bdp2i.1.3bfotd.1.ynyzbv.1.1lw10fj.1.1yegdf6.1.1wg4j3x.1.14fe3fb.1.ueogx.1.1y9z8pz.1.1lyiu6r.1.1w8757n.1.1y062h5.1.12rgsyk.1.zapft6.1.1isbu2h.1.ul7x8h.1.y9wl9w.1.5jxyw3.1.1jvgra8.1.1dccsm7.1.k0in5v.1.at6bd6.1.3uc71m.1.1thtylw.1.1otkymu.1.rvmwiy.1.sn84nm.1.gcoh67.1.56ggt5.1.1hllktn.1.1y60vs9.1.kfm04s.1.bj9fzy.1.447joi.1.15ewa6k.1.xf4h2z.1.ik19p5.1.1oxtid1.1.1n7gs36.1.1oclkih.1.1bsa991.1.thtj6k.1.1qvpahl.1.16ojm65.1.hicbyc.1.1elb6ah.1.77wulr.1.c2dshu.1.rlw8nx.1.tee2e6.1.12rox8z.1.6x3kpf.1.17kvaus.1.1s7cq4e.1.hzht57.1.1187psg.1.rif2w1.1.inexd1.1.1fhtwdy.1.1st2zd6.1.23tr38.1.it3j0s.1.1i5oll6.1.1iq4cor.1.1sesa3l.1.1vju70s.1.1yuz4en.1.1y1sc7d.1.1y77nti.1.1p9dfex.1.1smlm0o.1.1hcrn2q.1.1pubb1u.1.1cd8c21.1.1dm0d1p.1.1gwy7um.1.agzcm8.1.6ignqo.1.7z8lzn.1.1gj720j.1.a11jw8.1.19ay7oo.1.199cevw.1.1e3gpt8.1.ulr2uy.1.11wijcc.1.luv3ek.1.vgdzzw.1.1s8ahjf.1.qcha7s.1.1ipqa0p.1.j20psx.1.9muj3i.1.1y22054.1.s1txu2.1.1sgh9wz.1.1bylxaa.1.1ih4fcu.1.1r31mb3.1.8quh4v.1.1y0zjf7.1.wu05pd.1.c1a2em.1.p7gf9o.1.1tj6d8h.1.1tr1g2d.1.1pibga2.1.1b2ttw0.1.1pg3uwp.1.13tnsx6.1.tjjqia.1.25b0uk.1.195qvi5.1.1arqu6m.1.1jgbk8o.1.1c8lib8.1.1pr0c2z.1.oxu3g0.1.1j9l3m8.1.1pmn0a3.1.19zau5o.1.1ftm7ch.1.16qfq76.1.1q45fti.1.7tlyur.1.ugvzmp.1.tc9c5e.1.1l2xy60.1.1rh1iks.1.1inkefb.1.17blmvb.1.eg01n1"
			),
			reason:
				"TEST_SEED=0xde1b2d29 as drawn past RULES-RANGE-PK-HOST (RULES-RANGE-PUT-SIDES): one apply whose second stratum deletes Opening's fact at one room and hours [4,5) and puts the same fact, its read-backs reading Room and Opening; Opening is a pure set keyed by a range, (room, hours) WITHOUT OVERLAPS, so its put has a displacing deletion (write/put/choose.ts differingOf: an occupant at the key may differ in its range), the stratum's removed side of Opening is two statements', and grizzle refuses the ChangeSet at compile (ReadBackCrossesStatements), where the model counted a pure set's put as an addition alone and wanted it accepted",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.1.0.0.3.2.8.0.0.0.2.0.0.0.0.0.2.0.0.0.5.1.5.0.4.3.1.fw7rx8.1.arsyx9.1.v4tbdj.1.1yhrjl6.1.ioqvsi.1.13qxboh.1.182g56k.1.14gy2cf.1.zsx69e.1.bf4v2e.1.10i01ry.1.8nvddf.1.tj45zs.1.19k57ij.1.3izqni.1.16yxiwj.1.kbjrc4.1.1icoe0t.1.1gwvdma.1.xnphnh.1.btthdq.1.1d7ynwp.1.1rhlc8g.1.2dqmr6.1.12ttrqe.1.1yqrmb0.1.1rs7xq6.1.1p9x03m.1.1hr8tt.1.15wwgyc.1.1cj8ni6.1.1kgou2e.1.qc8asz.1.bx1x2s.1.10rsupr.1.1ll4kjn.1.129xafl.1.8scrfn.1.1sk1qxd.1.1gmumv5.1.1eaqxox.1.1dug1i2.1.1wemkdi.1.u82uz8.1.xxztwr.1.mko8wd.1.1ve0pbw.1.1ntkm2t.1.14v8hxo.1.a09swc.1.1tr87fa.1.xclt88.1.1dvwqwd.1.fwigvy.1.yzgyzj.1.15beghp.1.1xb9fs6.1.1xzdv88.1.5ltqfe.1.2h8afz.1.12bdp2i.1.3bfotd.1.ynyzbv.1.1lw10fj.1.1yegdf6.1.1wg4j3x.1.14fe3fb.1.ueogx.1.1y9z8pz.1.1lyiu6r.1.1w8757n.1.1y062h5.1.12rgsyk.1.zapft6.1.1isbu2h.1.ul7x8h.1.y9wl9w.1.5jxyw3.1.1jvgra8.1.1dccsm7.1.k0in5v.1.at6bd6.1.3uc71m.1.1thtylw.1.1otkymu.1.rvmwiy.1.sn84nm.1.gcoh67.1.56ggt5.1.1hllktn.1.1y60vs9.1.kfm04s.1.bj9fzy.1.447joi.1.15ewa6k.1.xf4h2z.1.ik19p5.1.1oxtid1.1.1n7gs36.1.1oclkih.1.1bsa991.1.thtj6k.1.1qvpahl.1.16ojm65.1.hicbyc.1.1elb6ah.1.77wulr.1.c2dshu.1.rlw8nx.1.tee2e6.1.12rox8z.1.6x3kpf.1.17kvaus.1.1s7cq4e.1.hzht57.1.1187psg.1.rif2w1.1.inexd1.1.1fhtwdy.1.1st2zd6.1.23tr38.1.it3j0s.1.1i5oll6.1.1iq4cor.1.1sesa3l.1.1vju70s.1.1yuz4en.1.1y1sc7d.1.1y77nti.1.1p9dfex.1.1smlm0o.1.1hcrn2q.1.1pubb1u.1.1cd8c21.1.1dm0d1p.1.1gwy7um.1.agzcm8.1.6ignqo.1.7z8lzn.1.1gj720j.1.a11jw8.1.19ay7oo.1.199cevw.1.1e3gpt8.1.ulr2uy.1.11wijcc.1.luv3ek.1.vgdzzw.1.1s8ahjf.1.qcha7s.1.1ipqa0p.1.j20psx.1.9muj3i.1.1y22054.1.s1txu2.1.1sgh9wz.1.1bylxaa.1.1ih4fcu.1.1r31mb3.1.8quh4v.1.1y0zjf7.1.wu05pd.1.c1a2em.1.p7gf9o.1.1tj6d8h.1.1tr1g2d.1.1pibga2.1.1b2ttw0.1.1pg3uwp.1.13tnsx6.1.tjjqia.1.25b0uk.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"the same seed's shrink, its 21st case failing in the run (toolchain 881b22a3's best so far, the shrink stopped there): the same put and deletion of one Opening fact in one stratum, refused at compile by the crossing of Opening's removed side",
			since: "2026-12-05"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/rules.test.ts#rules:-:0.0.0.0.0.0.0.4.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1s.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.hw.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4mwk.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.6dpj.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1pj.0.r9v.0.0.0.0.0.0.0.1bd.0.0.0.0.0.0.0.i8h7.0.2zs0xk.0.2a38f.0.0.0.0.0.uznd5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"S-ISO's run at main 77e014cf (handoff/rules-merge-delete-22P02.tok, partly shrunk): a direct writer's MERGE deleting Event at one key no stored row holds, beside another Event row, under claims a read of which refuses (22P02) and a row security that reads them; its plan probes Event's key index, judges no row and reads no claim, so the world answers ok, where the model judged a MERGE by every row of its relation and allowed only the refusal (model/session/direct.ts scanned, MERGE-DELETE-JUDGES)",
			since: "2026-12-08"
		}
	],
	kills: [
		{
			file: "packages/engine/src/physical/indexes/coverage.ts",
			original:
				'\t\t{ kind: "keyed", method: "btree", within: keys },\n\t\t{ kind: "keyed", method: "gist", within: keys },\n',
			replacement: '\t\t{ kind: "keyed", method: "btree", within: keys },\n',
			why: "An insert through MyBooking asks whether its fact is stored at its key, a key lookup on Booking(room, during), whose key is a range key, its index GiST with during WITHOUT OVERLAPS: no B-tree of the installation serves it, and with no workload of a login reading so, the served compile of the write is refused as UninstalledIndex where the model allows only the containment's refusal (census 9, floor stream seed 0x2e96c4dd, case 2)."
		},
		{
			file: "packages/engine/src/runtime/write/normalize.ts",
			original: "\trelation: facts.relation,\n",
			replacement: "\trelation: facts.stated,\n",
			why: "Two facts of one key written through a query entry are refused as a key conflict named by the entry, where the key's constraint is on its stored relation's table, so the served refusal tables hold no table of it and the apply dies \"grizzle internal invariant: the installation stores relation MyBooking, which a write statement wrote\": the defect this suite met at TEST_SEED=665578811 (4f6206e6e), which d5bd99bdd fixed."
		},
		{
			file: "test/support/worlds/model/session/apply.ts",
			original:
				'\tconst checked = Arr.flatMap(keysOf(state.install.base, target), (key) => {\n\t\tconst law = keyLawOf(state, target, key)\n\t\treturn law === undefined || (law.kind === "rangeKey" && !carried.has(law.range))\n\t\t\t? []\n\t\t\t: [{ key, law }]\n\t})\n\tconst byValues = Arr.map(checked, ({ key, law }) => ({\n\t\tkey,\n\t\tlaw,\n\t\tagree: (a: HostFact, b: HostFact): boolean =>\n\t\t\tprojection(a, carriedOnly(key)) === projection(b, carriedOnly(key))\n\t}))\n\tconst byCollision = Arr.flatMap(checked, ({ key, law }) =>\n\t\tlaw.kind === "rangeKey"\n\t\t\t? [\n\t\t\t\t\t{\n\t\t\t\t\t\tkey,\n\t\t\t\t\t\tlaw,\n\t\t\t\t\t\tagree: (a: HostFact, b: HostFact): boolean =>\n\t\t\t\t\t\t\tcollide({ ...law, scalars: carriedOnly(law.scalars) }, a, b)\n\t\t\t\t\t}\n\t\t\t\t]\n\t\t\t: []\n\t)\n\tfor (const { key, law, agree } of [...byValues, ...byCollision]) {\n',
			replacement:
				'\tfor (const [position, key] of keysOf(state.install.base, target).entries()) {\n\t\tconst law = keyLawOf(state, target, key)\n\t\tif (law === undefined || (law.kind === "rangeKey" && !carried.has(law.range))) {\n\t\t\tcontinue\n\t\t}\n\t\tconst agree = (a: HostFact, b: HostFact): boolean =>\n\t\t\tlaw.kind === "rangeKey" && position > 0\n\t\t\t\t? collide({ ...law, scalars: carriedOnly(law.scalars) }, a, b)\n\t\t\t\t: projection(a, carriedOnly(key)) === projection(b, carriedOnly(key))\n',
			why: "The model's key check as it stood before RULES-RANGE-PK-HOST, one pass in which a range primary key's additions agree by equal values alone: Opening's two hours at one room, [0,2) and [0,3), agree on no value, so it finds no host refusal and wants the first stratum's Talk refusal, where grizzle's host normalization refuses the overlapping pair by Opening's primary key before any SQL: both kept cases of TEST_SEED=0xde1b2d29 fail ModelMismatch."
		},
		{
			file: "test/support/worlds/model/session/apply.ts",
			original: "\tconst displaces = spec === undefined || differingOf(spec).length > 0\n",
			replacement:
				"\tconst displaces = spec === undefined || Arr.some(spec.fields, (f) => !Arr.contains(spec.key, f.name))\n",
			why: "The model's put sides as they stood before RULES-RANGE-PUT-SIDES, a pure set's put an addition alone: Opening, keyed by (room, hours) WITHOUT OVERLAPS, is a pure set, so a stratum that deletes one of its facts and puts it has one maker of each side, the model wants the ChangeSet accepted, and grizzle refuses it at compile (ReadBackCrossesStatements): both of RULES-RANGE-PUT-SIDES's kept cases fail ModelMismatch."
		},
		{
			file: "test/support/worlds/model/session/direct.ts",
			original:
				"\t\tunderClaims(policyJudgment(policy), atKeys(relation, keys).length > 0, then)\n",
			replacement:
				"\t\tunderClaims(policyJudgment(policy), factsIn(session.view, relation).length > 0, then)\n",
			why: "A keyed write judged as though every plan scanned its table, a row at none of its keys among the rows it judges, the rule merge-delete held before MERGE-DELETE-JUDGES: the kept MERGE of Event at a key no row holds, beside another Event row, is a ModelMismatch, ok observed where the model allows only the claims' 22P02."
		}
	]
})
