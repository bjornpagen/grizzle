/**
 * The school system's laws hold for every writer, whatever it is handed. Programs over the education installation first
 * write once through every role that writes (support.ts everyWriterApplies), then draw every action kind with live,
 * stale and wild inputs: Dbs of every role opened with live, stale and wild tokens,
 * applies of lawful and law-breaking facts, direct SQL writers that take on roles, hand-set claims and write
 * at every isolation level, interruptions, migrations, catalog changes and wild JavaScript values. After every action
 * the stored facts are the model's, whose reality keeps every law of the base (the driver's laws-hold invariant), and
 * a witness a law shows a world names only values its caller submitted or holds whole.
 */
import { ReplayToken } from "@bjornpagen/testing/property"
import { educationTests, everyWriterApplies } from "#test/pg/education/support.ts"
import { everyAction } from "#test/support/worlds/drive/suite.ts"
import { everyRole } from "#test/support/worlds/generate/weights.ts"

const required = [
	"invariant:laws-hold",
	"a witness was shown",
	"teacher apply applied",
	"teacher apply invariant-rejected",
	"school_admin apply applied",
	"school_admin apply invariant-rejected",
	"importer apply applied",
	"student apply applied"
] as const

/**
 * Education: laws, a property for each suite:
 * - laws: every educational law holds for every writer under every invalid input.
 */
export const educationSuites = educationTests([
	{
		key: "laws",
		roles: everyRole,
		lead: everyWriterApplies(required),
		focus: everyAction,
		steps: 16,
		cases: 24,
		realization: "per-case",
		required,
		properties: [{ kind: "witnesses" }, { kind: "reach" }],
		kept: [
			{
				token: ReplayToken(
					"test/pg/education/education.test.ts#educationSuites/laws:-:0.0.0.0.0.0.1.0.0.0.0.0.1.1.1.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.3.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					'a migration whose roster AttendanceStatus leaves out "Present": the next installation\'s declared reads of the student\'s Attendance were drawn at "Present", which its own field still listed, and grizzle refused the read as MalformedDescription, where the model wanted the migration applied (STRANGER\'s red on 2978c439; invalid/migrations.ts withMembers)',
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/pg/education/education.test.ts#educationSuites/laws:-:0.0.1.1.0.2.9.0.0.0.0.0.0.0.0.0.0.0.0.0.6.0.1.1.c.3.1.u3i95g.1.10pqpix.1.owuayd.1.14bwq5a.1.1sg5c8w.1.iuzvrt.1.1md2cay.1.1u4nda.1.1qaq7in.1.1e7wgf9.1.go1a6j.1.187f36w.1.g5979j.1.10bf0tn.1.1wb5bkn.1.1w9y3o9.1.1ytfwee.1.hfl2f3.1.1bl2fnr.1.61jh2v.1.ytng33.1.1om9im1.1.168ib5a.1.gsbqvi.1.1tg3yfe.1.mzmfld.1.exemft.1.1259hjt.1.1maunpj.1.105sbjs.1.8oouyj.1.z0zccv.1.1yygwpn.1.3h0mtj.1.11r2l5.1.1wvx457.1.1xx0far.1.lcetzu.1.1y1tq0r.1.uk7hsm.1.1184vwx.1.ov3umk.1.8nj50n.1.usphsg.1.1ykww1x.1.1fppiqa.1.wg4rf3.1.gt2sfo.1.6i41dg.1.sabeeb.1.13ilr7i.1.160ovmh.1.dxt65c.1.1qeqfdf.1.cc831s.1.1ctdc64.1.vipx61.1.1e6lsq3.1.1aikj97.1.17v7w8k.1.1o6jaho.1.xrcouo.1.130d72l.1.8ngos3.1.1cb1uyj.1.2arkp8.1.zsjqeh.1.16q4ku2.1.fk7g16.1.3l4twk.1.13npfcw.1.1y6d71z.1.i9yqa0.1.1jmiqp.1.qruxqa.1.153nnvs.1.fsu6et.1.3m3j1i.1.1qyrpnz.1.1olsa9p.1.1jxmfnp.1.z3a7ms.1.18siy7l.1.bsg3sa.1.m530ya.1.achcti.1.1u1jjh8.1.1m9z9hk.1.sgqx1t.1.j7833s.1.162udo5.1.popw5y.1.bqmoam.1.167d5g0.1.14tnmaf.1.1uuxaib.1.yt8siv.1.vj3xxw.1.1cpl5n5.1.1i6auis.1.45x9i7.1.1p4bfpx.1.4v3q6b.1.j4tfpn.1.entpdf.1.mbljwp.1.al28jn.1.1vzqoj5.1.lgs9xp.1.12oam1k.1.8svvdt.1.15bh44f.1.3ob5h4.1.j3txyo.1.19yb3bh.1.3z14zy.1.10larxn.1.ued29m.1.pofhij.1.1al95d2.1.1yidrfy.1.1o8jhuy.1.jsmt3b.1.1xd9iow.1.1ry7cq4.1.1cbjkga.1.1weweye.1.ff5eth.1.1dnp3mq.1.euz1jx.1.1wxr9dz.1.1bd9id.1.9hmj8x.1.xc1rfs.1.976m2l.1.6ecc27.1.1pu5i8w.1.1cujry.1.10z3bxb.1.111mmbn.1.73k1nc.1.1v7u7zn.1.1ky2r2o.1.1rq5xh2.1.1ibgffw.1.1hlugbg.1.15o3buv.1.rmi2wh.1.1d9mr7y.1.1432xaj.1.1v6kln4.1.1uvdh6m.1.15j8vek.1.kzasdo.1.2cimaj.1.12x19o7.1.281ux8.1.1iff6c.1.v9g6ys.1.1lm0u9t.1.yeuxd7.1.1epe59d.1.onhkxh.1.mhksqi.1.d1xl50.1.4txgwx.1.1q0c81b.1.jhthc8.1.17jedtj.1.1k7ri5v.1.15v21dk.1.qcjwf4.1.lzv4lm.1.128yxoz.1.1h9k7i4.1.1qh8k8w.1.1mqp2gv.1.mpqtbz.1.1hesbcv.1.14rm68t.1.bueks.1.266vk3.1.m98rb5.1.rvewuf.1.1p6zzc9.1.dcl2z5.1.1yytkdh.1.188c10.1.jfzsct.1.1bhehgn.1.2euqs0.1.c0gwae.1.18iiz14.1.1wb2ag2.1.19tczmd.1.tnts53.1.7227v.1.1ccyigj.1.wmnsfc.1.d5haxw.1.18xjxsl.1.wmwd0u.1.1pidvbq.1.8m0dxd.1.17fy7v5.1.kxnjwt.1.18q3i91.1.90v1in.1.bamr4h.1.zc39me.1.1y3qfjc.1.150vcsl.1.79zocp.1.wd0pq7.1.rrva29.1.1bvqpo5.1.1edhqtd.1.6x7onc.1.1vb3kye.1.1xf3r5c.1.jg49jt.1.ct4jwj.1.7mva6e.1.k91d1w.1.1qbr316.1.15tifl6.1.1bnystj.1.aad686.1.p9c1ju.1.1dr161x.1.r2lr27.1.myzenq.1.staivg.1.10ogimu.1.1ljrbao.1.4787ft.1.1v46z0e.1.avxzcy.1.5qcvup.1.lfd6zz.1.su1oid.1.1e60ig6.1.1r1zb53.1.6930c9.1.yz4ypy.1.fz7clf.1.6ro8o.1.n1sxxu.1.1d88jyl.1.tt9i5o.1.uekj22.1.13n5ia2.1.1qwh1qt.1.1f3yza1.1.9k7ie9.1.9e0qkd.1.5kzi5e.1.e8atp9.1.1296489.1.aqxuzn.1.xvwd45.1.xmr75i.1.5n97hj.1.13uk6le.1.1g89br6.1.1mow3fy.1.be2z08.1.1q4fbdb.1.1ywe8ox.1.1nxr4je.1.zmv1d3.1.1epsp1j.1.1ppt29t.1.ye0syp.1.lm1fzo.1.1cgz19l.1.1f3szl7.1.v1tdep.1.1auyhej.1.1sonzvh.1.18hg2as.1.1pqf62e.1.ud8wxo.1.1qgve79.1.1o72ngy.1.1mh5qu7.1.qop4ip.1.qmm02q.1.die0jb.1.1mp2f0p.1.dxkze8.1.1ifgvbw.1.1udggy.1.bzkdnk.1.17ouqfx.1.77t0fg.1.1b9zo3d.1.yb956.1.9eqmo9.1.a00wsj.1.1cxykb7.1.1bpegwx.1.1dm7qud.1.10q77eg.1.gl3tqx.1.1uufgh4.1.1ic80s1.1.1pvvbpj.1.pet4q6.1.1ar5hus.1.nf0lgu.1.1djzagl.1.hxf3of.1.1wcotga.1.1e9zuaz.1.4zjge1.1.1rahp3d.1.1kpc79y.1.ic2v7k.1.1y9hb5f.1.f49tml.1.ogzc2v.1.2rmaye.1.1p6d1p8.1.10hup9p.1.1mi8z9w.1.nzimnv.1.1f0jick.1.1b75nke.1.1lc860r.1.1a3oj2e.1.1055v1f.1.1f9qs2f.1.60bvcj.1.13m54ku.1.1rrd6bc.1.owrybt.1.1sp7zbp.1.1m385p0.1.pqsttu.1.df8m7g.1.1ov652e.1.13yjh3r.1.1hzgvax.1.q6awfq.1.sp1smi.1.1prmol3.1.4lovlb.1.1owd97d.1.16gm0yw.1.1s44orm.1.trzrwp.1.1p11h3p.1.ozcsxc.1.gspakg.1.8dn01y.1.1qsye4c.1.1merbxo.1.1ln5a0z.1.1ydi40j.1.1p9uh83.1.1vch7xi.1.1egoi76.1.1dxee12.1.pi21mt.1.1m8h06a.1.1fl811h.1.j0pif3.1.dgm72l.1.1phakme.1.1vdzrlx.1.1fz4q8m.1.60b6zh.1.d6e5je.1.r9l88b.1.1kosjvz.1.45ot1f.1.1bpum75.1.m382e9.1.8ch81t.1.dixf85.1.1t6k3xg.1.rpe6kb.1.121ad40.1.py6t2e.1.1asnhjh.1.1d5izyj.1.fm8g7h.1.1033lwz.1.13l393l.1.1l85l9g.1.1pf5qh9.1.vrqj1f.1.o2w9ig.1.yieuxq.1.1b5cjgb.1.1sbx45n.1.1xd0tnt.1.n0bzs8.1.mg27jf.1.8eh8ur.1.jyrpmk.1.1e5nvnt.1.1lunxg7.1.hvg5nj.1.xpccy4.1.siyh9m.1.2nu6j7.1.1cvlepd.1.tck5oh.1.1cztwcl.1.1ixhukv.1.1oqcdlt.1.17d1x9o.1.5uqr91.1.ikevli.1.1yz09oi.1.1x7dz5k.1.pp2o6k.1.826cpj.1.2slnay.1.13jpr45.1.1t3y2x7.1.1muqt24.1.1k4ce38.1.gvn6p6.1.384nj9.1.1de47i8.1.1givsj2.1.1hfru6n.1.bgtk93.1.1alkrh1.1.jb13hd.1.qg3ce5.1.166i86v.1.1mq8a2j.1.1cskr5z.1.1wl6zuc.1.zjy144.1.1d9udph.1.fjzlwj.1.1504jqu.1.p6ke4w.1.cnxa9q.1.1lrb6x7.1.dhz7fn.1.gjf6gm.1.92uuq1.1.4wq9z3.1.1e76cwx.1.zmln69.1.53im52.1.1no59lj.1.1dm05b.1.fpfa7q.1.5ioz5a.1.f0e537.1.1m5ax4h.1.x05v5g.1.u0smea.1.1goni1v.1.1c5g629.1.ny5i9.1.1dfkx0w.1.1owekx3.1.cboozm.1.588sly.1.6w94v1.1.50g9uw.1.16q1gfm.1.1wltbxz.1.gn9cas.1.1te94ns.1.wprjl3.1.17b0j7n.1.9pjz1e.1.eqga1b.1.15lm436.1.dv6etv.1.omidd9.1.4n6yoq.1.cmdz4b.1.1t6rzp9.1.12gxx8a.1.bs9d5m.1.i598gl.1.uf1aq6.1.nw9xvq.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"action 18's migration adds a key over Assignment's teacher: the teacher's AttendanceBook, over the immutable Attendance beside its Enrollment and the teacher's Assignment and Teacher of the enrollment's section, reads Enrollment at the row Attendance's INSERT probes at its id, whose enrollment the probed row carries into Enrollment's id through the containment of Attendance's enrollment in it, so grizzle seals the read (analysis/isolation/borrows.ts containedSeal), no point there, and drafts the migration, refused at drift; the model sealed a read only where no lock key held it, held Enrollment at its section's group by lookups of Teacher and of Assignment at its new key, outside the role, and wanted the migration refused, OutsideRole (lane S-MODEL)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/education/education.test.ts#educationSuites/laws:-:0.0.0.0.0.0.0.2.2.2.1.1.0.3.3.3.3.2.2.3.8.1.3.0.9.3.0.0.1.suszok.1.1f1pff5.0.0.0.0.0.0.1.1i4ph0a.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.w3eqqy.1.1ahfwtn.1.155rojb.1.1lsxrot.1.i4a23d.0.0.0.0.0.0.0.0.1.1q4u0t4.1.o04oga.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1wor0oh.1.qy9ne4.1.x59jhq.0.0.0.0.1.1joulbw.0.0.0.0.0.0.1.1bpv3g3.1.19pjihd.0.0.0.0.0.0.1.qmt0tc.1.18ujhfw.0.0.0.0.0.0.1.1wj4rak.0.0.1.w2lihm.1.pigd25.0.0.0.0.0.0.0.0.0.0.0.0.1.1l8epys.0.0.0.0.0.0.0.0.0.0.1.185gciz.0.0.1.ysuxyc.0.0.1.1ioxfml.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.18dqm96.0.0.1.1gjx5ji.0.0.0.0.0.0.0.0.1.1em0r24.1.1pyhgt3.1.c2l5ah.1.w5vtqx.0.0.0.0.0.0.0.0.0.0.0.0.1.10efcc6.0.0.1.1dnvxlt.0.0.0.0.0.0.0.0.0.0.0.0.1.9l5gkt.1.18l46ng.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.5won7s.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.6gmgdl.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.zzwwnc.1.g0yjwo.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.tox8mx.0.0.0.0.0.0.1.hk3ztz.1.bfu33x.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1x5buuz.0.0.0.0.1.8xjah9.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.coxrty.0.0.0.0.1.120fvbk.0.0.0.0.1.wwqdz.0.0.0.0.0.0.0.0.0.0.1.16cm6n3.0.0.1.17fs5j9.0.0.0.0.0.0.0.0.0.0.1.1iqn8qr.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.868307.0.0.1.89ltox.0.0.1.14c2vdx.1.g6y0rs.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"action 13's migration, which grizzle drafts and applies, where the model wanted it refused when it compiles: its next installation's writes read an immutable relation a containment seals, which the model's borrow rules judged by a ladder of their own, apart from grizzle's (the class of the token above; the full suite's red at ff54af38, replayed by S-MODEL; model/session/writes.ts readHold)",
				since: "2026-12-07"
			}
		],
		kills: [
			{
				file: "test/support/worlds/model/rosters.ts",
				original: "\trosterIn(base, closed).members\n",
				replacement:
					"\tstaleCopies.getOrInsertComputed(closed, () => rosterIn(base, closed).members)\nconst staleCopies = new Map<string, Arr.NonEmptyReadonlyArray<string>>()\n",
				why: "A roster's members are read from a copy kept by the roster's name, the first version's, as each field of its handles carried one (model/rosters.ts rosterMembers): after a migration whose AttendanceStatus leaves out \"Present\", the next installation's declared get read of the student's Attendance is drawn at \"Present\", which grizzle refuses as MalformedDescription, and the migration dies realizing the student's reads."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original: "\t\tcontainedAt(base, supply, target, o, relation, row.held) &&\n",
				replacement: "\t\tfalse &&\n",
				why: "A read a containment seals is held only at a lock key (model/session/writes.ts containedAt, readHold): the teacher's AttendanceBook, an entry over the immutable Attendance under its key over (enrollment, day), reads Enrollment at the row Attendance's INSERT probes at its id, whose enrollment the probed row carries into Enrollment's id through the containment of Attendance's enrollment in it, a read grizzle seals (analysis/isolation/borrows.ts containedSeal), and the model refuses the kept cases' migrations, where grizzle drafts them."
			}
		]
	}
])
