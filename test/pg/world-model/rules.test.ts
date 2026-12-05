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
		}
	]
})
