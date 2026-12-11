# Open work

The known open items at main, each with its symptom, where it lives, what was measured and the planned fix. Every item
here is correct as grizzle stands unless it says otherwise: the engine items cost plan work, write or compile time,
locks, SQL or served file size, a refusal's clarity or a lawful write's refusal, never a wrong result. Paths are
relative to the repository root; engine paths are under `packages/engine/src/`.

## 1. Engine limitations a consumer could notice

### Slower plans and larger SQL

- **COUNTED-EMPTY-KEY-TIE.** With no plan advice (planAdvice absent), a probe of a relation's primary key planned
  while its table is counted empty (pg_class relpages above 0 and reltuples 0, as a VACUUM that meets a load still
  open counts it, its indexes alike) takes a declared key's index over the primary key's and filters, whether that
  index leads with the primary key's fields or, since laws/model/plan.ts keyedApart, with a field the probe does not
  bind: the key's index costs no row there. Witness: test/pg/migrate/key-order.fixtures.ts with Reference holding its
  20,000 rows counted empty (test/support/advice.ts countedAt) is red at both orders. A session planning after such a
  VACUUM, before migrate or grizzle vacuum-analyze restates the count (adapter/migrate/statistics.ts), meets it; the
  load's own session planned before it. The fix is the no-advice plan law's (lane F-LOCKCUT): a count no VACUUM during
  a load leaves at 0, or a probe no other index can serve.
- **NO-ADVICE-INDEX-LAW.** laws/model/plan.ts keyedApart orders a declared scalar candidate key's UNIQUE apart from its
  relation's primary key alone; the law it is one case of is open (lane F-LOCKCUT, research/f-lockcut/law2 jt-review):
  a UNIQUE another law plans (projectedKey, storedKey, a reference's target, plan.ts judgedUnique and model.ts
  uniqueOrders) and an access or reverse index may still lead with fields a primary key's probe binds; a key led by a
  field an earlier candidate key leads with ties that key's probe; a read whose prefix mixed the primary key's fields
  with the key's (or an order on the key's) loses the key's index and plans another, possibly led by the primary key's
  fields (none in qti-pie's TIMEBACK-PERF timeback, whose indexes and reasons are unchanged); and a leading column
  analyzed at one distinct value prices a skip scan at a descent, within the fuzz of the key's probe. The law: no index
  but the one a probe's request chose leads with columns that probe binds, refused at compile otherwise.

- **CHAIN-CROSS-APART.** lower/optimize/cte-policy keyedRegionChain can still nest two fan-out reads each bound only by
  the read's own values, then probe what relates them: a region reading a package's files (one unit's rows, rank
  `unit`) and a text's slots in no unit (a key's prefix, rank `prefix`), each at a head row's value, with each slot's
  target joining them, starts at the files, then reads every slot beside each file (placement breaks the tie with the
  target), then probes the target per pair: (files) × (slots) descents where from the slots each target and each file
  is a key. qti-pie's Timeback met it (replyOf, replyAt, testItemsOf: 6,561 descents at 81 media) only because its
  slots' unit counted no code held at a value (fixed: a single read's unit is held by bound or constant fields); a
  schema whose slots are in no unit, or in a unit of a key no longer than the files', still meets it. Three rules were
  tried and refused, each with a counter-region (Neon, research/REPLY-PLAN/design): preferring a candidate after which
  no pending stored read is left apart from the key steps it reaches (a1: X(p, u) in unit U(p), C(k, u, v) key (k, u,
  v), Y(k, v) key (k, v), at p and k: the rule starts at C, a prefix of N rows, where X then C then Y reads 3 rows,
  since the closure over key steps alone misses that X narrows C); starting at a root of the rest (a2: X(a, z) key (a,
  z), C(a, y, z) key (a, y), at a: the root C reads its n rows where X then C reads 1 + m); and, between two candidates
  that bound alike, the one joined to the chain before one apart from it (qti-pie's ledger: a learner's part ends of a
  stage, apart, narrow the test's members, joined, which read first are every member probed for its part end). No
  rule over the ranks alone decides it; the candidates are a declared fact that bounds a prefix's rows (a text's slots
  are its own, never the store's), or the region's reader stating the bound its rows meet. Witness to build first:
  test/pg/lower-shapes/slot-chain.fixtures.ts with its slots in no unit, red at main.

- **SELECTIVE-ELEMENT-NO-FACT.** test/pg/lower-shapes/read-once.test.ts's kept case of nine items
  (`7f.0:0.0.0.0.0.0.0.0.0`) is red at main. Its terms region (seven elements of Node) is read per term at three
  element values (purpose, source, id), each Node.value, on no declared key (Node's is (pkg, path, at); the derived
  terms declare only their whole heading), so lower/optimize/cte-policy keyedRegionChain starts it nowhere and the
  read is joined from its root, a Seq Scan of every document per term: 52 runs of 600 rows. A chain started at a seek of
  a value of no key's column (a draft, rank prefix at half a column, its index the seek's own access) removed that scan
  but kept the case red: no declared fact says which value is selective, so it started at purpose, which every package
  shares, 52 runs of 150 rows, where the law asks fewer than the 150 packages stored; seeded at id it reads about 10 a
  run (two terms every package states, 150 each; the rest about the share). The draft also broke
  test/unit/lower/shapes/region.test.ts (paths of no key, seed 0x3ff23c30 case 6: a whole chain past its start whose
  later steps are bound by literal key columns alone, a cross product) and
  test/unit/lower/conservative/existence-at-keys.test.ts ("through a fold over a region that reads it twice at a
  parameter", the left sides' CTEs no longer hold the outer row), so it was not landed. In real QTI one taxon id can
  stand under two purposes, so no narrower key is true. Candidates for the lowering's owner: the intersection of the
  value seeks as the chain's first step, which needs counts showing it beats 150 rows a run under a generic plan; or the
  read-once law stating its bound over declared facts only. A chain step bound by literal key columns alone, joined to
  no step before it, is a second gap the draft exposed.

- **CONTAIN-DERIVED-PROBE.** A containment between a stored read and a derived table's stored read, beside an
  equality a hash class serves joining that derived table to another item, is still filtered after joining:
  test/pg/physical/serving.test.ts's case `:-:0.4.1.1.1.1.1.1.1.1.1.2.1.1.1.1.1.0.0.0.0.1.1.1.2.1.2.1.0.0.1.1.1.1.1.1.1.2.1.0.1.2.1.2.1.0.0.1.1.0.1.1.0.1.1.0.1.1.1.1.0.0.1l.o2.iqu.bcs.2.z5m.4.1a5p.3lm.19w6.l7a.9yz.467.sei.tq1.x85.l5j.k86.1cjy.1696.3.wjg.x3v.s06.f7x.17dx.x3.1ehj.1ekf.vpe.4w.ibs.5s6.6nw.fnu.rdz.1eic.5h3.6fy.1bh6.22x.lh.eke.1992.4pt.yj8.4cz.1mw.kmc.1crx.694.19gk.3dr.15rh.rql.19yo.ncf.1732.7di.6al.1dyt.27q.9kg.16xr.2.ls.8sz.1dvr.14za.1mm.v17.7rk.4.1afe.2g.kdg.wz8.pzr.p9w.g3e.jpf.bcz.11ri.irb.l13.c.e83.13wu.103a.eri.gtd.25e.hnc.r1d.2xj.11qs.t4p.145o.162p.kxq.16us.aa2.gmc.s2f.152c.j98.ujh.zzd.ugc.c8r.1e7p.12q8.in.12bt.170a.11q4.7oe.7mb.11v.1e7l.ulg.e85.11td.11x3.uph.1d72.cg.12xk.2sq.3.3.1c.0.bs9.16c8.amg.11l3.1eke.bx9.m4f.1ekf.1d3t.1ej5.jsq.3.1eh7.2nb.15j7.26e.oik.ih7.1bz0.6g7.v8q.mak.af.ckg.ndr.wrs.7om.120b.l30.bw0.216.5yy.e7w.4uj.3ym.13tx.u89.180j.ryt.z7o.t6n.bg9.1ejk.l8h.1xe.8wn.t8l.paa.jd2.8i.1cb.139g.1ekf.fy0.13qr.lay.12w7.jxp.22v.13xq.1ro.eks.4mj.hl4.1dzv.8kr.owo.yeu.p1j.525.aty.u72.nx4.1g.1b02.2gs.3q5.j36.16dr.13x4.it3.169s.pup.1cv9.93e.1e13.5hq.niy.17r1.3zl.13j7.1.10sr.b2u.1dhj.aq4.0.1.1dqx.125s.5nk.otu.lmr.i77.19su.0.0.1.c95.jw6.0.1.6hb.1ekf.fip.19p2.58.d8h.g0s.17n4.1ejg.96l.fyy.rwb.k7k.0.12fh.wk3.11uz.hr2.11d.c9o.2.2c.12fa.tna.1ekf.82b.7zl.7j.kzv.1.1b8a.wi4.t74.1cuw.6ta.n3d.a6d.axk.cr6.7o6.19la.p8k.cx6.151b.1xf.163b.wj7.hn5.h7.bhv.q1w.q6s.1dc6.cpt.lpt.1ro.d3f.xhc.u32.1053.xhe.0.r2w.17gw.qxh.1.ipn.tz5.16w8.nok.1e.o9m.6vi.2.ejq.6mj.1eke.kr1.ec0.1bs5.dkm.226.61l.13be.onk.1ek5.mie.193v.126r.13ar.81p.o.m07.t91.13ul.1749.n3f.ktu.0.eij.13ew.0.2.14kj.wzu.1ee.ac5.2.ozq.q.wk4.qlv.2.5tv.wei.kg2.od6.12bx.1eiz.bl9.13kr.rjv.109p.ocw.xhv.ns9.1ekf.1cmp.fkf.1ec0.ldw.1ekf.1d83.2j8.14gt.wx9.jl.erg.ha1.143l.3k6.rmu.14hb.rm0.151r.3xj.u1y.156c.ccu.rsy.1awv.9yw.ip0.1827.1cet.x89.18k4.1e1.xnl.oi9.1bv2.9ge.61b.1ekd.18m.sm.f4i.10r4.12j9.y53.0.1.1.950.6hl.16jo.10w0.5kg.8sa.0.1.1d3u.wpu.2mu.0.0.0.rss.i05.19k0.3.1ba7.8e6.8rc.c2w.1ci4.596.14pi.18bp.8nl.1.2q6.1edt.12te.ou6.1.2yk.67z.ubz.xui.ihm.qwb.1eid.r58.axy.1e6r.10tf.flb.18pz.5sh.syb.1aa9.12o6.hb3.vx.18z3.3b.lha.1ekf.1cjv.6lv.1t8.1858.cwo.16vl.qw7.pcz.0.18dx.lh2.o2p.0.t0c.qc0.1u6.11b0.uat.dwn.2.j7a.16aj.jyr.1aix.doo.11vj.5xe.y6x.1eke.lsp.1ek8.19nh.1b4f.wul.k21.upn.13ok.1.cq8.h14.1ekc.i8y.864.1ek0.hh4.1a9r.6na.lg7.0.1dxn.pxd.wqr.pgt.1eka.3zx.w8r.1ege.o9.13po.1ajc.x02.kk.usz.vth.zx1.8bp.17ko.184k.19we.2.1dp5.smp.npm.oex.1bh4.p0c.1is.7me.163b.jy9.0.0.0.0.0.2.ue0.13nw.mu9.183i.56v.1t.dgx.13ly.j41.e4a.cd7.1blx.efc.mnt.1de8.16rn.15ci.n5r.0.1938.o6b.1bl3.1e76.3.1amw.bmb.j4e.gtl.3x8.x6w.del.vny.tud.1.0.115l.6z9.g5o.1.1eke.u2k.gab.n6p.zvh.15yr.7ax.1e8k.5bp.w19.10jl.1ah2.hrw.isy.12t7.mdp.hkp.n7n.xgv.vkj.a43.kj6.1a8s.1cmk.1bpo.z70.2vv.aqy.1133.24h.h6w.0.o8j.130r.1edt.2.yts.c12.exx.hm6.12ig.1bzv.1dd7.1b3n.2.1a6z.1abl.x5j.1yq.1efk.1.1ekf.19bd.1b8e.rs7.r0a.1cee.1158.m0k.7lu.11v0.27z.1.1a5q.6i9.20e.xvy.usl.10rx.gc1.1a7j.1kt.1ekb.8v.0.116r.205.7xr.13jz.9u9.15a5.13e9.19.2ph.183g.36k.bwo.1dtv.93o.fip.fsv.m9e.tqg.kfd.2.qwj.100v.ra.n3x.2sm.14vv.f2g.9g3.109g.12u.0.1.13ad.1.0.0.0.1.k6t.10ed.kvh.4ka.u7o.ghz.b9y.1cae.c4a.ip0.1egq.4ec.1bkv.0.ov.4sm.4g.105j.1ejp.16cm.2.w9c.1.u5z.1egg.9aw.1bqw.kq9.pbl.2.72g.hfw.18c8.rwk.1bor.0.1aj6.3cn.1ekf.3fu.62i.10wb.mfa.rxj.f9b.1ejp.rl5.6u9.afh.icd.q00.oo8.vlw.82c.7i.r0y.8y3.13wy.1ekf.9xt.9qk.10kz.11l9.b5l.eur.16z7.gch.114h.1ejr.31k.1aqn.eds.1brs.wce.e54.t3q.3.16ff.f3q.zic.vfm.19l9.ygg.wlr.dey.g0y.14hk.0.oum.j2c.h3p.jl4.0.mpq.1bew.1cok.2.b7w.mtf.2x1.skx.7od.ilf.ra6.10vg.2.593.b58.gu6.hbz.qqa.1e7s.1b89.tus.9z9.b1q.9ae.1ega.onp.1btv.18u8.6t0.vj1.2.n4m.bb0.198o.ov6.188i.72q.2.mrk.vs7.1d8i.lla.660.10z1.13il.8sg.1e0n.m4x.cu9.tsg.rb2.ar.bsk.de3.k27.1nn.5d5.pri.1d8v.18f4.zxv.10nb.knr.ns5.no8.z9f.174r.kk3.1cfb.1cfa.2xv.1e5e.iar.88g.m9y.ot.19h9.16z9.1dwj.1dap.l3k.9t1.kev.g3b.7jz.150w.zv1.ojt.ddm.bce.lru.137w.1a8m.0.1.kt1.tqi.11nk.11cn.1e80.1eke.2md.1.1xh.0.3.hre.3pd.11od.88d.nl0.1eev.1.1d50.1ekb.8wj.1.i42.bob.0.0.z9r.sft.1aqn.2.s1p.rkl.8vh.wwh.1aq5.56z.wk6.1a1v.2.2g.5cm.wiu.17pi.gui.1zn.rfu.1bom.2.jwr.mts.9et.ud0.ml9.tdo.k4o.1cqf.i9a.19vb.jeu.1eke.qs6.y7r.e4i.4pa.7cv.hen.wty.1eje.stc.15fb.bfa.wmz.vg2.rms.t6u.dtl.1wu.4o4.bhq.m17.8y2.0.1ant.z21.113w.11sv.b0.ljr.ia4.2nu.25.1eig.1522.hxz.yct.l43.151u.y2f.v20.gnu.d0u.pa4.n9.vjz.2kv.6b7.9r5.t5i.123c.1ek3.2.l48.17na.i1j.xjb.1da2.1daa.1c1e.1cmv.j8z.7dd.6y0.1ccu.pi.0.1ekf.gn9.16jq.fbi.c.y12.2.1asa.t0i.jq1.tue.8as.111v.sg1.7d8.jxx.1ek5.mx2.jgm.1d8f.1al0.obp.8vx.1hr.1eg6.15am.h4q.12h5.r5a.1ejm.113t.1ek7.3.1200.qk.9ay.19bv.12ny.1bzc.cd9.35l.1aad.ibl.duf.noc.nv0.u2i.1eju.j79.4ky.10h7.1edy.kl3.uu6.17pb.15a1.j43.igv.1dxr.dmf.6fw.1198.hgz.t2k.t1e.dkl.a29.1e1j.1dao.ygq.lj3.1eeu.ybh.mam.x1a.177f.dop.1abq.nwm.11mo.el5.14fv.1bgx.kwe.n20.cyd.vjq.ykd.t02.zfm.zke.js1.2pv.1.nr7.44d.18s1.tee.14yd.z13.1c6p.8bw.te3.ogg.n0e.156k.jre.rlh.zcf.2b9.bss.e9p.1ni.13wv.1581.ok2.160a.zi6.180.haa.2u.1ble.12a9.ry3.bsc.bbx.1.5nc.2dm.134n.rtu.6lq.0.0.1.aog.4a9.rar.1.w9f.lkd.1.bpt.0.2.y6.15fz.ynt.7ft.13kd.emi.1482.kms.pgk.ksa.2.mj0.d2b.6ni.1e7k.hcw.nrz.jxq.1ek7.4ie.grm.sqt.1ca2.i2f.fb4.vm2.a2w.6a.56b.bhq.dcg.kvs.1bou.19df.1.uh0.12fp.1csb.e2t.1311.ch3.mub.2.3ph.3gz.1cev.501.15u3.6.7uf.wk8.1.q6i.14go.15zb.es9.1ekf.pkx.wt3.k7z.1cyg.150k.vin.1iv.7rq.1ekf.1182.y0k.9wg.xw7.7w7.4dl.1b6j.cis.4b2.1bbq.4.6fl.mz5.y5m.6hk.29x.1cjk.1.fr6.9um.pia.pec.tqh.wet.59x.e38.3.f9v.5xd.qh9.rcc.a50.1ba9.sb9.2an.tdr.1.1511.vvt.11vx.n2s.j1x.1bxe.mj4.25j.172t.3fz.muy.16im.17gd.1ahj.37n.12r5.slq.jfa.8ov.gkx.0.es6.68n.y5q.0.e23.13y9.1ekd.4hj.bef.178a.1dlz.mxb.c3s.15gy.t5a.jyb.1.1dsm.19hw.1ekf.km3.1dyq.1a2n.sbw.19ht.btt.txb.q7k.28w.pc.wwu.1ek5.181w.bo.s5h.q98.u7a.a6v.8r8.mug.12ks.11nz.2.vqu.dby.xeo.1js.1das.1.17j5.qug.3xl.133r.99k.0.0.0.0.1.471.0.1.xc5.ash.ok9.12m8.inw.1.yva.dtx.umc.6fq.pnb.3jr.s26.1a1.h3.17.8k2.11b2.rsg.3.dq9.wb8.wqh.2kc.1awl.13g.1ej4.4.1ej5.1.d27.171k.1do0.pxc.2.10df.1czj.unu.1ehy.x9q.o7k.urq.ztd.74d.13c1.131t.wcw.17fa.dt.pi9.6x2.1ekc.1664.10f9.s63.tg7.12x8.jjw.fai.1asv.17nt.493.7ts.129.43.z9t.1c5t.yi9.1745.123d.113v.ngl.139x.j7g.1daf.3d.1ix.zhk.ibi.8o7.ibw.nlq.g23.ad0.hzc.vht.g6e.vt7.tpo.ndk.7ei.9uc.106w.sny.g5u.g5r.7v0.0.hbs.1cr0.qnf.3.127f.f1w.crh.x3p.97b.ljd.1190.11n2.1dya.2.lia.fvv.nyg.2bd.p7u.25z.btb.997.17hi.1eke.arl.2os.ons.36.649.1ek8.1bhc.15h2.1ekd.1c1r.l7o.13k9.2s.17rp.2.le7.7tx.1anz.eaw.1e7f.t80.3t6.1efc.cjb.1cqy.odg.10o2.19l.1byd.sn.32n.17jr.xtm.18ct.15ng.1eke.16p.r9c.ai.3ig.bki.th0.fuw.l5t.tg2.r7a.2.1cms.let.100c.76u.1.v5w.tt0.1c50.prf.w1z.18yb.y0x.p7w.11sy.fd7.182b.ivo.6fe.ots.w4h.rxr.19tb.e3g.1ch6.1eke.hs7.ueq.56q.ayv.f2y.1yb.0.1cnh.ysp.10gf.q.1.141l.11r.149x.1eei.1cg7.0.1.p2i.0.3.7k8.k8o.4oj.1amn.vgf.666.0.1.6rm.c1l.1.p.1.0.xc0.5k4.tba.2.19nr.qqd.10ul.ia4.9ai.219.w2.2n5.1.n4e.6c7.8ig.1406.1.1dlr.8m6.swx.1d4n.14yj.4lc.x9d.jg9.gt.8ir.zz0.2fu.13bu.9qz.aek.h5c.19z9.vpp.s.1374.137i.t3w.grd.aks.ime.bs4.14io.168k.1dc9.15te.108p.0.hrw.e5j.12mp.1.tza.1dvv.199j.3.17q0.1.1b5u.2.ko9.gm9.1l.102e.his.uvv.3f6.tr3.eey.vqe.5bm.13b6.8.dtr.1.rl7.8xv.2.coq.fuq.oje.8vn.1ddi.j.7b9.cv0.11ke.eeb.1bc2.wdb.1ekf.o7i.15aj.128d.ewy.cv2.16p1.ctd.11t2.cwc.13m9.fdq.1ehx.j7e.18lg.136i.b8m.4ak.r.ed4.1dlp.8t.13a4.byp.1ekf.1d02.puh.4s0.17sl.16rj.anf.124n.1cez.gyb.ybg.qfd.1chb.n2u.1g2.it4.onq.uks.hdo.f47.qvl.14z1.i4r.5v4.ngr.5qx.0.1.6lf.11p5.ytt.1ap3.fzu.3fd.12ka.0.0.1.16pb.12y1.0.1.kgp.6m9.jgr.104l.bpb.1eke.vi6.535.7f5.4mw.yc8.zov.1axs.1.13q0.140z.bdk.wq9.qdd.fr5.11vf.1.us9.12jf.mb4.18aq.2.yar.1ehg.mop.cuf.17cp.zj0.6vi.8nj.t.146v.6xd.etj.dv1.hb0.kfj.j5e.1d7j.13ym.kop.x.132q.2y7.ou7.1e87.j50.rsa.22b.1du6.jjz.tf2.11ng.1181.1a5k.17d2.wvc.11lx.msf.19re.y5l.wzy.1a4i.5sh.e8w.135x.187e.3hr.e58.rdx.tdp.9s.gkf.swh.cu7.u9g.o2e.17gt.1c9p.tsn.w14.gm.s1y.1du.0.1eke.14wq.iaf.3.twa.11bz.hzf.uzl.5ct.t1e.fg5.1bvp.1ha.1.9q.oso.lva.1tu.e4x.hzg.9xu.xtb.p0r.17gp.zur.9ve.c81.3.sdu.14yt.juy.16da.7qe.t5o.13i8.13aw.1gd.16i2.3qk.lw3.f9l.4id.83k.5v9.12wz.1aci.rg3.x7t.lfy.8p9.11x6.13zg.1ee4.1ejk.183p.ub8.o71.ojd.7.14oc.itd.163l.10n5.hje.ys3.5et.5z0.n51.xrs.1bij.1dom.r10.99n.i.17zz.wb.6rz.1dyp.5tp.aje.kw8.12h3.yht.mda.gov.cl6.unh.1c6w.196z.342.2eu.17h2.k5s.z45.1bw7.toj.y6y.vh8.4.3ky.oak.i1o.2fe.tj6.1e07.9b.ku6.1atp.htm.4wv.qjx.12la.1cu1.3ab.flz.kkk.jbx.2tb.95v.ncx.9vy.2.yz3.4h7.f8h.xit.92s.711.dei.193z.14k1.qsv.1.d21.16cz.1698.8x7.pk3.17vn.xb3.1.1ek2.0.1.jlj.j84.0.0.1.qti.0.2.sep.18ic.ks1.7yt.xeo.du6.dxg.1p.ygq.11pv.2.18dl.9fo.eba.7ue.1aff.ugo.19g0.si8.ifo.1508.llc.nnx.5.2j5.q17.law.3a.15ug.19qc.124u.dgn.23q.14bt.1.ysq.iai.19ou.173t.uvl.134m.12cu.2.1ech.sct.13jr.3t4.hc0.h9w.1bg2.b98.1.quw.13pt.5cm.zo8.15d1.av7.180s.w2e.bbb.yv3.14sl.onh.1cd5.18u0.su6.dox.qg2.xh1.1am0.d3n.mjs.mtw.4vg.hgj.138w.k6z.3qt.15bq.s5j.exw.1blb.1.60.rsr.5oc.p8x.1dg0.zra.ktn.185o.3.ew2.eog.i1g.7cm.190d.17o3.1uk.1egy.udm.2.1dva.3p5.qdx.qk9.lvn.1y.lii.1eia.1ed0.5ee.18zs.12fb.1o6.dw1.xo2.mwd.14fx.1.190l.1d2f.1ji.1czu.xq9.npi.1dwu.pfj.112t.i0t.j70.479.mnm.sra.rtv.zo8.ipe.j9d.4c3.25d.27.11oa.cxm.kxi.18cq.rsr.38c.5zu.wt8.3xp.nty.2.le0.o5r.11ld.p4.7u5.73l.15iz.4ti.khl.1d1l.1.jqk.14hv.ojh.fjz.888.1ekf.19u.0.0.1.1ekc.y6e.0.2.1bdc.kgx.9xz.1dzj.ave.19p4.gjh.zep.1.hjy.1e2h.m.18y6.1ee7.j2t.ujg.zhu.1371.sd1.9aj.19d1.1e5w.1ekb.3.10qs.1e8x.w1h.rbh.ddo.y8n.o2j.5gs.zy5.1.aaf.pvb.n86.71i.2.1ekf.cft.3aw.2t.12kt.fl.vd4.1cht.bbo.1dk4.p3s.1ejx.32o.gjf.1dlk.14al.6.2go.1dtr.fmj.88s.124t.z33.owy.13td.78u.xc9.10o5.nuo.149o.18zu.u8f.156i.67x.ux1.2bc.rep.ca1.17ja.jn0.11dr.va7.yu2.jcz.6v8.1djp.1doe.oxb.i99.1bk9.125j.s1d.nej.kws.r5s.1r.hbc.14pr.10cn.6xd.c0u.1eka.2.tu7.cun.kku.x0m.14yd.fvn.1bf9.unf.k18.vi.1t9.c4p.zvn.0.1eav.1dh4.sot.i3a.46d.19fg.2.3gz.1dx2.23.11i3.19fq.f73.fq.ijp.14te.ew.zbq.r4k.13iu.9wd.720.14nu.tr3.17ga.lnl.3b.zmf.10w.wh1.1bth.szs.huk.1efz.2y2.1v6.q42.4r5.c12.ktb.cog.3zw.pnb.19jd.hj.kx5.5oa.1ekf.r6x.jfq.18hk.tkw.11qi.1dpr.1dy9.i7y.9fe.v3n.y69.7qo.v5q.ch.vud.4.33j.cwy.nbo.tfo.lpi.bxw.1cqd.mc4.ziw.1ai6.13zp.3ax.1dsj.ifz.ght.znw.1eil.po3.ci.11tu.1dxu.11gj.zhz.14dp.c5a.zgt.1.0.1.1.0.1.0.0.4.5.4.5.3.1.1.1.5.4.5.5.5.0.1.3.2.4.2.4.1.2.1.0.2.0.0.4.1.1.4.1.1.0.0.2.2.1.0.0.0.0.0.5.4.1.0.0.0.0.0.0.1.2.0.0.0.0.2.1.0.0.0.1.1.0.0.4.5.0.0.0.1.1.1.0.0.0.3.3.0.0.5.0.5.5.1.0.5.0.0.2.2.0.1.0.0.0.0.1.1.0.0.2.4.0.1.0.0.2.4.4.3.1.1.0.5.2.2.0.1.0.0.1.4.0.0.0.0.0.4.5.2.5.0.0.2.4.1.0.1.5.0.0.2.0.1.0.3.0.5.5.0.0.5.1.2.4.0.1.3.2.5.2.1.5.2.2.0.2.0.2.2.0.0.1.5.0.0.0.0.2.1.0.0`, red at main 33443a16, "its Nested Loop filters
  r6.bool @> r9.percentile_cont_interval_final after joining" (Law 2), r6 keyed by parameters, r9 a fenced derived table
  of the containment's element joined to r7 by `tick_0`. sql/bind.ts containedBounds binds such a containment of two
  stored reads of one level, and itemReach counts it as reaching, but derivedEntry still joins r9 as a set (its
  conjuncts' hash class serves the `tick_0` equality), so the containment is never pushed into r9's read.
- **NOT-EQUAL-PROBE.** A `<>` joining two reads is filtered after joining, where a split probe of the later read's
  B-tree (`x < $v` and `x > $v`, as sql/bind.ts splits a seek around a point its level fixes) reads O(n log m + K) for
  K unequal pairs against the nested loop's Θ(nm) whatever K (Neon, ~/.cache/grizzle/neon-raw/SERVING-ADVICE/design-1/
  split-q2a: Breaks, both sides concentrated on one handle the witness). test/pg/physical/serving.test.ts's case
  `:-:0.2.1.0.1.0.1.2.1.1.1.0.1.0.1.2.0.1.0.0.0.1.2.1.0.1.2.1.0.1.1.1.1.1.0.1.2.1.0.1.0.1.1.1.1.1.0.1.0.1.0.1.0.1.1.0.1.1.1.1.1.1.0.0.1.0.1.0.4.3.0.1k.sf.c4q.1908.3.102y.2.10wl.1bvj.a88.16rm.e8u.11yc.4hv.2.13sb.110h.sq9.cv7.t5z.136s.h1q.175d.sjm.1d9x.j6j.hv4.1eeb.d7n.lax.6dj.zkp.qg6.sja.3rm.xeb.a5.96d.8xq.16b7.1by.m1s.1e9t.12m7.2.dq9.1z0.fzb.877.tgz.xmk.dj6.2.18ps.oso.gh6.ky.apj.1ek9.17nu.10e1.3su.rcu.hob.3yg.v6g.d42.dyb.s53.112z.fdq.1o.x7d.jax.lwg.5fm.v0w.jpy.1eke.2rb.c7i.7gx.3.uza.qby.12ta.qlu.xvk.p69.krk.80s.dc.1ek0.3.r2q.11wg.ofw.12gr.yxm.hwt.16g7.16sy.dgw.18gk.589.1vw.eo8.ba8.2nm.m2c.5pa.10gq.5.qaw.pdf.ku7.1ek1.171h.19qc.19x9.12ig.t6d.rhu.ca1.76z.mzz.yhr.vhi.lb0.15pt.wls.1.15wb.wee.lau.358.3.3.tms.1a52.18zp.jz4.asp.17nw.9fi.ngh.7ap.cut.13el.1ekf.moq.5nn.18c.vec.j.i1x.gsr.prh.3uq.3xy.1dje.10br.tjh.zv4.17r7.0.wz6.hdc.3ns.13dw.17z5.edd.l0w.bc7.268.g7n.yx6.z60.4am.11xw.zqt.126x.iwi.1e8r.u3u.14zt.fhm.1e4b.112z.9.d9t.1ek4.1eir.ki6.14ow.dj.z4n.y24.i51.16gm.1bpp.od1.jcz.1ajf.1cac.8yj.1d6g.nh9.34k.329.18o7.ajs.7as.9jr.1e22.8mw.jsn.h23.mhw.11h5.11k2.jg2.1ehv.6iq.18pz.ism.wu9.1ekf.vtk.dup.12hd.1.dmh.uiv.6vf.emf.npj.1.o0u.160m.fod.1aip.3v7.g3x.jl3.0.1.pjl.dm7.k0v.0.1.190g.0.2.a9j.qik.13jh.5vc.lix.tmo.3mj.19z4.1dlk.jly.2.1a39.14cl.lnu.vcl.1hg.1bmw.bt9.pbk.18g8.zt9.r2o.e8.z8d.gds.pl5.ybm.irb.ok1.1and.4wj.6vf.pll.l4q.2.1dl2.u2m.iln.jz4.10yw.ltz.ahb.2.2.1eg9.8y9.5yo.b9b.9bq.19kd.m3.unx.2.wih.g.1br2.zkb.o8g.3p9.19xq.oj3.z52.1181.18e4.10nt.204.a84.2d2.1i1.sni.1egl.b9g.if9.1500.i9r.1eh0.1cql.si1.1ejw.19bp.pju.1982.1505.agh.1b43.2o.10xe.18zu.xf.75h.107o.ya5.upt.9r7.19dg.159k.pem.f0u.0.tj7.130u.6jz.1907.4t.1xe.rk4.15dm.1dn6.fl0.12ld.uh2.11s1.1c.kmx.r6h.0.1121.11pq.18zf.1.jr5.5lz.c2p.z0m.9i7.3zp.ul1.1.60u.1a8x.16sx.k.gc0.y38.1981.2rv.u33.5pd.ftv.zyw.16kx.a1n.17dr.22b.9mq.11u8.c3f.hq0.3.4yq.1dpv.aat.121i.pas.fgw.536.n4z.qkh.14sx.1anc.17zb.kmv.17m5.1o.dhk.1c27.iru.1wf.zr1.367.48.phu.sfe.11as.1o9.ssg.1ekf.1eke.15tw.13a.m83.19ls.15of.11sh.2ks.8n0.1ejc.f0b.1100.1coi.1eke.19j5.4fm.mru.2.1cd2.m77.184k.ajk.3.7ds.1pk.w4c.1ekf.17yn.blg.ada.1cji.1e66.gb1.2v6.0.164v.8bm.10x2.99.2rc.aw5.el1.1oy.14x5.14ee.3d6.jza.9ow.10ux.1ar6.8cu.cyz.ifg.1bck.5i2.7rx.14lr.15gv.5my.7wi.107c.j1t.hkj.cok.10cl.n7u.glw.v8z.thv.14zi.11ci.1b7r.7wp.eiu.1ekf.13g.0.1e0o.t8h.gh6.sbd.bzf.166.qgm.1665.j.3p3.rdw.vaf.15fj.1ql.18p8.13ug.krn.m3y.19rb.qr5.10nz.vyl.y34.ozx.11o1.1dnb.c2.1cfa.1ejm.pcc.zwx.5a2.f9o.eah.vj2.y86.10ca.j9u.7nw.2.zyi.atb.5ie.bu6.njp.mne.bx7.cb3.2m0.h0o.0.1.rwo.0.3.u4y.13k6.l23.18dq.2xq.tls.1.18yt.67o.rj.1.3vw.zju.1.569.0.1.1ai1.50c.143z.bf1.xn5.1.e30.sex.vop.d5p.1eke.p5c.1bq5.1cp.scp.1e0l.1db7.ryl.mwh.1.14be.hfc.xzr.13xy.fbl.2g1.l9k.2.7m5.11ar.hik.56.ik4.14fq.14d0.ffa.2.1870.1eka.cmq.opt.1542.14hz.he0.1b9j.87l.1cli.13g0.7p9.3fd.f2d.a7y.1bm.n9t.17ek.22e.11g8.5.5p9.1eje.v74.6q5.db3.32m.1d26.16k3.rmv.izr.8t2.2uh.17z4.16w7.bbb.21f.nco.17h1.19iy.4kk.jrr.ug9.hla.ak9.2fo.hui.9x3.n08.c.88o.ztl.xzl.1arh.11h5.afw.p7t.3kd.lp4.b7.f19.wqh.0.klu.12yo.10kw.0.xlm.1dp8.do8.ndj.iin.6yr.1.2do.ff0.kno.el.bu.14lj.1dmj.bfc.19mp.fq8.21.5zy.5no.3.g5r.18o1.9xx.s5c.6.21r.679.ut3.871.i27.usb.10v3.iyn.1a4f.1ej2.841.l6o.qo1.114v.7mn.bcy.1ekf.13a4.zjf.17b9.ciz.1cn2.1d.9f0.4tv.g9m.10lx.6.e5x.119g.12nc.oj7.c6v.3c9.yr5.rcv.1wm.iin.yn8.d8b.5bm.1b2j.19dh.4.zc6.18ji.u1o.9gm.oyx.4eo.1224.xf6.17to.4ep.fvo.l6o.3rp.ysg.vo4.e5h.14sl.scl.t7z.0.ltu.nph.vz0.dlz.1dgo.ztl.14wm.1c2m.1nw.6ho.lgo.acz.b2i.b.t7l.17tl.ely.cdm.5i0.29p.111v.w3w.1bxo.c5w.1.11xo.1ekf.6yt.18wz.fz5.0.0.1.13lm.pgn.ofk.1.1dxr.xwl.0.2.149j.14it.1ejv.4jf.14f5.1ekf.1.qrh.e.0.iim.omo.nfx.1an.1ek0.1aw2.tk.obe.8ip.1dko.b8p.nt0.cpk.3.1d2n.1e2p.fzy.sjx.1dlo.1qs.170o.yx7.1213.1.ljq.1e2a.eg5.1d8w.1.5.1ejy.126j.16fu.ku.nvt.185v.wpo.15pb.hl6.881.l11.3xz.1ak6.14yw.11ju.10ea.u4y.1e3m.3ma.1d9o.4dc.kl2.1doj.11l.gcg.0.1e6j.19sk.5ub.deq.2.14si.5z1.dyi.40.15cn.1ekf.57j.r69.2rh.1dcl.4l2.nud.1bkz.2.qxy.6bt.xwr.11b2.mnb.xn.m33.tqw.1.130p.rm2.o8x.aym.pvp.xuc.wt3.1j8.885.10pr.13rr.ucf.6a1.1.8nj.fum.ohs.ijp.dua.145d.2or.u01.19si.1ekc.kuu.2i5.7zg.1ehb.4ni.kup.11wu.o6b.njw.0.pe1.16wo.604.ysi.41j.1akn.134t.zny.18ry.fby.mbe.1.1e61.12rs.8q5.151y.oxx.0.1.gmz.0.3.5bm.png.jeo.ceo.9q.1das.0.0.0.2.1eke.1buw.qmd.1dti.1blj.uur.9.di.a7y.p6i.2fj.5t1.zs8.1dmf.1eke.bq0.ckd.leu.mwh.i10.ohw.lp4.7yg.2.iir.785.1eey.13v7.4xl.7ga.g2k.19d5.2.yav.8yr.l4o.fbo.1a3j.0.1dju.15ai.1.vlw.1a8f.qwi.6s5.on.x30.1d9k.j.1eke.jl5.17k9.b.h4.1445.vks.jav.2b.j18.9ty.16gw.1c08.daj.nja.1bgs.21h.19x3.nuu.1d5z.n9g.1818.5.2.bpv.xqk.y0h.1567.1at9.w1j.1dce.18b.6pb.s35.q7h.gki.17pn.1.1ek7.uvs.136w.2ae.1130.ja7.qdz.2.8ik.15uw.h6e.hsc.ogl.egx.ki4.y6y.137.1boc.13d0.enr.6no.a7h.gjj.h8k.61w.2.10jg.18qg.thw.ipz.piy.16dr.xkg.19ra.c6s.opj.1866.19xe.15tz.1yc.t3.13bg.1dkn.11l7.12u0.42o.x9w.1fa.3cw.nzr.119x.qwd.1eke.ks7.6tg.n2i.10p8.167s.lxf.tuu.16ge.1kn.tt9.gzt.7ea.f5x.ona.q8i.rwy.bxk.8hn.53w.l1u.5kd.47u.5ns.1d71.1bzm.zuk.bmf.2kg.1di4.4p7.ois.3gp.yif.g4s.i9p.0.0.0.1.voa.1dc0.147l.0.0.2.9y7.r6x.g8u.1db9.1dxm.1n5.ot4.ych.vib.133o.vja.144m.pez.anf.7dh.az7.bt5.8rk.f2j.gtu.7f0.rge.1dia.0.plp.z95.1d49.iyr.1bm6.egg.1.1bk3.tyc.du8.11.1.1djd.1cc6.f13.zd0.hqj.4ap.zdm.xf4.rva.vvc.3ce.1efp.5dr.5fn.6xb.74w.1cjn.1953.wsd.13g0.c1h.qri.1ekb.16za.6pv.g2v.hyu.us7.1ekf.ydz.1e5t.0.19eg.r6m.kxz.0.8re.670.1df7.gcr.lc1.11od.2.lis.1743.9vk.lv8.mdh.14qr.xr5.tkc.1ejj.13oe.t4w.hk1.hlz.1clz.14o0.xyz.164c.fbz.pl8.1ah3.gh7.10bi.k45.wzi.133r.2.10ca.1chb.1at9.1c7j.qge.dqf.2x5.1ega.17ks.15z.eky.5w4.bo.f.tbc.s6x.39q.qf3.dvh.8z0.sk3.dfq.1cbu.4au.15xk.19df.42.149f.wyy.197r.1ek4.lbn.775.ihu.wkw.b60.0.2b.14re.cz4.9zu.0.12xf.nmj.1bv0.o5m.y6s.1ap9.1a32.q5b.17wu.tal.ltk.5hk.3tc.lod.6hr.dm2.1e8b.1ebt.bjy.62i.2.g77.1b8d.t2d.ph7.ujh.wzl.1d4m.7vj.164l.zfc.0.0.0.1.8v2.5z5.1.2ce.0.1.18jk.vd7.ocl.hw.1.2.166e.13rq.1acd.0.n8y.riy.x9y.14cb.19g.x23.183m.1duh.17p.chl.huv.vql.1c6h.10cf.15q8.17u2.n0a.303.x20.2.mkm.13ej.10dq.1ekf.gm3.2fs.13u3.y25.1.iw6.7ik.kt2.d9a.2.bpx.10fn.kr0.tfb.5ir.kh1.pkr.41z.p9w.1ek7.nuv.3jw.1czb.d.12sn.hnf.a.43i.yrr.1am3.uk3.ihx.3q0.niq.1a48.9ia.wvv.7te.sal.16ud.ce4.n2d.zet.0.ga.9w4.18g3.kqx.b.jcp.8cb.fcz.q4b.bl8.jek.fvw.4xs.43h.7.1aao.i9a.1c3j.4zm.183.8hg.12uj.b.1e8a.135v.129h.19zg.gd0.1.n9f.1cp4.10ne.wp7.mqv.183w.j35.1bjf.1.zkf.e43.12zr.b74.168c.f05.x71.1.cp9.knt.rqc.2kx.kcz.ikm.cnm.15ub.6ts.d5l.io0.z6z.1e9g.4me.8s4.s9k.6g4.4.po7.0.3.lm7.ei7.ts.skf.69d.15x0.1eg.qon.2cv.bwp.11hu.17g9.tyb.p9f.1adl.f.wox.191q.1ar4.uk9.yk0.znu.16cf.1ctf.15tu.qvy.19ku.h0s.oyb.7.aa.ka.wqz.1dw1.12xo.1dpj.kcn.34v.d0p.uea.1e18.1aba.4i7.ei0.74q.0.11x3.1ekf.ble.gao.gdc.sv0.v7z.2tn.123d.7ku.3v.ypb.1.ore.17rw.hxj.1azh.zke.a4x.dey.1nm.pax.17ha.jni.6c7.16cy.ngf.45o.lcp.pyi.99l.et6.bi.12ht.13i9.t0g.1do7.vde.lzb.1b8w.1ng.14lt.6ks.2kt.2.11u5.743.kpc.zmd.jst.qmt.dov.24x.2wh.jl8.1.fbp.soj.dkq.lq.84m.riq.foq.0.0.1.ipo.kwn.0.1.15vr.ctb.src.10r7.13mw.vqb.6xi.16ah.1dje.2ho.ovo.3.f1q.0.mr5.6v7.1bhs.15wg.yly.rel.2.1efb.ea.pb8.1ek1.xtn.18zv.8nw.4ln.1.19ka.1e2m.2jh.thc.a86.9pm.1eha.tz1.j8l.eea.92m.1buo.11tb.feb.3uw.msf.q8s.1.lqs.15q4.yxt.1ehg.16uz.vi9.3ub.ydl.17jt.yup.xg8.vy9.inf.0.szo.3bo.6hj.3.v8j.4me.x8z.1c9p.15cd.g5o.xlb.ptd.1ek8.1.al.3d.z5e.1abj.e61.35v.0.pji.42q.1dv1.p7.g43.yyg.1ac1.bqa.t5h.vpg.1bik.16xz.xca.0.16ss.118w.jio.2.10k6.g0a.1ekd.jxm.3.1azj.m74.2v.ifg.16f6.70q.16fx.dkk.16tx.1da.ps0.fkh.mp5.11m3.11fx.e78.1eke.gyp.zfs.pwe.ffg.r4w.zlm.1ds0.1bqr.jhy.62g.9nm.d8w.1894.k11.16yj.6i7.pt6.sz0.21z.8pv.uqb.vwc.bx0.15tj.1dbx.55e.o2p.1.9nw.1ekf.sod.5g5.geu.tca.k2a.1c0d.29i.hvz.v76.145y.aq8.w9y.iu8.eef.1ba5.1o.55f.liw.1dkv.10qk.sgx.14a2.cr5.11ru.1ekb.dc7.5ny.n.n1e.2a5.1eke.kyc.1ekf.130v.3w2.16xy.fii.n87.164n.q9c.11pt.60f.1736.a3q.2d2.39.0.0.1.1egg.0.3.ug5.1ehy.9pp.17g2.xg6.oxp.1.vq0.i99.1hv.0.1.19q5.0.1.jnz.dgt.v6f.llf.yc8.0.8e9.lg.13k4.2.gh4.yy6.10te.jd.mbl.u5l.avb.chu.2.ne6.1bcd.f37.3rt.24i.y46.vcp.1b3o.2.knb.bca.1jr.wbc.cac.1e4h.1ejd.1b57.h2b.j3h.tt3.jxf.vlq.95c.1ehu.qa9.rqt.hr5.qk.1d9v.2al.1a69.2lm.3ke.1ek0.9oi.tj7.gp4.pqx.u6w.okj.v.11wx.16sz.1eh2.vy.h2u.xan.19jh.wdw.qfo.cl1.o4n.do7.s9t.5qy.rgu.vn2.124b.9f1.1w8.csw.uj2.744.8qy.fuk.xgu.1v4.zk6.18gw.ao9.16ax.1.gjh.puy.oom.182o.x4f.g8h.d14.6n3.3.4lv.16hu.1ejo.16ja.10ks.1ejv.vuz.swm.kfg.1.4kh.9bo.7im.ytj.3z0.fkx.1b65.wyb.qiy.zzf.2mt.5am.1ekf.2.3cl.joz.1c9n.wlj.1244.ahr.u3p.48l.1azs.ch1.2hn.1bu5.1efm.1a9y.2t1.1ko.1eby.18s1.12be.1fx.15el.1dh9.7cq.t7.nif.mon.13eq.vsr.f0b.2of.oqr.19fb.3o8.19po.qda.6v1.1czp.p28.xha.fcv.mgz.dnk.fgz.17dd.10q8.s7v.of3.f88.bd8.reh.16ge.cxv.17or.li0.3t.1t.1ee7.dno.10gz.xz1.136c.n8c.0.0.1.a4g.1.1.w3y.2.16mb.1.l30.oxh.0.0.hw2.1di4.5t.2.kof.ilm.2av.13pj.1ej4.fh3.gh5.joo.2.by9.eau.x85.16vt.nhx.qgd.w54.152b.1.mhk.h22.1ekd.1bh.16g6.9yj.v48.pek.r2t.t87.wnk.zdm.thd.q86.2zx.inb.irx.1cnf.162d.ndx.ebg.4ch.7.75d.6gm.x1t.ein.12ol.wg9.vne.1.1.lxo.vqa.156.vue.u0n.tiz.50s.1ed8.1.23c.kwh.hl3.kpz.1bff.90l.143x.1.4nx.34x.17nn.hkc.vf7.jo9.jlw.19p7.p.n63.121o.4nl.1dsp.1.1.i4b.13wb.5bp.1c3p.glu.1ek8.lkv.10jl.d6b.vn2.wf7.170b.1ekf.o01.125o.1782.14eo.ftx.1ekd.x5e.1aog.jr4.nts.gks.18zp.cbh.i8k.2cn.5td.3u.0.0.0.0.1.17xv.1e17.0.0.u8k.17fi.dvj.3.6.1ekc.xyw.tnc.35p.rct.qli.1d81.mlm.2.i3.1ar3.ygn.an8.3d4.6e7.98f.kw8.2.135l.12s9.3us.6ag.19.pmo.blg.5hs.17bj.fqx.grz.16wc.162y.5dd.so1.jcp.15p7.3aq.5l1.10dx.y9u.6qh.8b1.1ahj.5g.db.19kl.0.13vu.1ec5.1b7z.16p.w6.aje.tnv.v2h.16o9.l9z.2pk.6y7.xot.m6m.1eak.2qm.pjb.tkj.7bt.qid.kv3.dsp.dwx.h8h.i7f.hfr.8mz.lgm.tp6.vc5.fcz.pss.1egj.st0.0.gdk.2yh.2r3.1.97y.ghm.t55.twm.p4n.vuf.18w5.1.pg3.xan.ezr.1198.19vq.h2z.o8s.l36.122w.11gw.kj1.hty.ejo.2.1eji.1cje.1e3b.c75.t0n.576.epp.bnl.3m2.mkz.5jt.1.105c.3g.9we.1a2r.12ma.14h7.8ew.rhi.f2t.92e.x4s.1wz.l8.qx9.3zi.nzp.19u3.nqx.15kx.ngd.8hu.6s0.10wk.s.xgk.153j.3yi.bq3.b.p5l.15yb.10u3.1ekf.1axg.6wz.g1.3ka.kty.5zn.foz.qzm.3.1eka.1dsb.s0k.1clf.1e90.17d0.bie.8b7.1.396.3fy.6mc.1bei.3z6.1.zbh.6tt.17qk.17tq.skr.2r7.10tu.1.1466.0.3.191.gan.5ni.fyf.123k.b57.0.0.0.0.qdj.svw.u4a.0.37l.14pv.rzp.4n0.1th.2c.2.1pi.3yn.193u.10n7.132c.b12.xka.487.1.1ehf.693.oab.m9d.1ehx.10rb.m7q.tld.tzc.ei8.k0b.co2.73o.sh2.ty3.145b.ls8.l5z.slg.4mk.3nr.yx4.1efd.c9z.1dj8.9q1.50u.fka.1bn6.4be.ufe.1.10r8.11nh.ykb.3q.slr.11d1.yos.103p.2.kv3.j.12y7.197j.7lw.87s.15mp.djo.1.2ke.1eke.m6d.174x.1dg.18ku.117y.73.pht.174o.nso.18om.n29.15sj.5.18cy.1g6.g23.1did.kgu.w51.vh9.2go.1d09.16yu.1amc.peu.1eke.0.dm0.q74.9m9.ahw.dk1.z72.ep9.dgy.1ahh.0.7k2.k9p.38v.9mu.xjn.p53.1dsl.9cd.1bt1.h38.8o5.5r6.bxj.5qh.11rq.14n4.x99.18r1.1b7e.l50.1agz.b8k.1jd.x3g.l92.f18.dv.1dcp.mdq.rfe.gh9.iut.15ub.rvl.vdp.6rg.c3w.7xb.9gw.13yp.huf.1.1.1.1.1.1.0.1.0.1.1.1.0.0.1.0.1.0.0.0.1.0.1.1.0.0.0.0.1.0.1.1.0.1.1.1.1.0.1.0.0.0.0.2.0.2.0.0.0.1.1.1.0.0.0.0.1.0.1.1.0.1.0.1.0.0.0.0.0.0.0.0.1.0.1.1.1.1.0.1.0.0.1.0.0.0.1.1.1.0.1.1.1.0.0.1.0.0.0.1.1.1.2.1.1.1.1.0.0.1.0.1.0.0.1.1.0`, red at main 33443a16, "its Nested Loop filters r3.bool <> r2.regexeqsel after joining": read 1 asks
  every pair of TextGe and TsqueryLe rows whose handles differ, as written, no key lost.
- **FOLD-MAX-ORDERED.** A max or min fold per group over a term that keeps its field's order reads every row of each
  group: test/pg/physical/serving.test.ts's kept case `:-:0.2.1.2.1.0.0.1.0.1.0.1.0.0.1.0.1.0.1.2.0.1.0.1.1.0.1.0.0.1.…` (the page-law kept case of
  2026-12-11) reads B1's `r.max(Logic.when(Num.within(tick0, -100, 100), <tick0 through numeric(1000, 40)>, <tick0 as
  numeric>))` at each parent's Bool as `SELECT bool, max(...) FROM b_1 GROUP BY bool`, a Seq Scan of the whole table
  (167 pages at the volume). Both arms are tick0's value, so the max is the term at the greatest tick0 of each Bool,
  one backward descent of a B-tree on (bool, tick0) per group (2 × (3 × 2 + 3) pages for three handles). grizzle
  proves no term order-preserving, so the fold reads each group whole; the page law bounds that read as whole.
- **KEYSET-REST-DISTINCT.** The key sets `lower/conservative/keys.ts` `keySetCore` decides read as they are where
  their proof holds (a part's parent keys, a driven semi-join's keys, a key set a node is computed at), but four
  builders over keys still deduplicate whatever proves their rows a set: `lower/shapes/region/index.ts`'s chain key
  set CTE over the held rows (`SELECT DISTINCT <keys> FROM held`), `lower/shapes/attach/index.ts`'s `prefixRows` over
  the parent keys' prefix, `lower/conservative/context.ts` `restrictedBy`'s membership rows (`= ANY (ARRAY(SELECT
  DISTINCT k.c FROM cte AS k))`), and `lower/shapes/share/keyed.ts` `atKeys` and `body`'s `factSetCore` over a fold or
  a union read at a key set, a set wherever its node is one at each key. Witness:
  `test/unit/lower/shapes/key-set-sources.test.ts`'s "a fold read at the accounts a person holds", whose key sets read
  plain and whose fold at them is `SELECT DISTINCT` over its account and count. Fix: give each its proof (the chain an
  FD closure over its held occurrences, as keyed.ts `#sourceKeys` closes a key source's atoms; the prefix the parent's
  key at it; a membership its CTE's key; the rows at a key set their node's set) and read each through `keySetCore`.
- **NARROWED-REGION-CONSTANT.** `lower/optimize/propagate/index.ts` `restrict` places an occurrence constant
  (`k1 = $1`) on a region whose one occurrence binds fewer columns than its source's heading, so
  `lower/conservative/context.ts` `fixedAbove` finds no fixed column and the reading Filter states `k1 = $1` again one
  level up. `sql/pull-up.ts` `asSet` merges the two where the reader flattens; a fenced reader keeps both. Fix: carry
  propagate's constant as the restriction walk's entry so `heldUnder` sees it, or have `fixedAbove` read a narrowed
  occurrence's bindings.
- **SITE-POINT-TWICE.** A row site's read keeps every `equal` entry the region's restriction holds at one column of
  its source (`lower/shapes/region` `siteEqualities`, `chainKeySets`'s `held`): a class the restriction fixes through
  two of its variables states the column twice, at one value (`c = $1 AND c = $1`, which the binder binds once,
  `sql/bind.ts` `conjunctsOf`) or at two (`c = $1 AND c = $2`, an empty read the binder folds to `WHERE false` only
  where both fold to constants, `contradictoryClass`). No failing case is known; it costs SQL size only. Fix: route a
  column's `equal` entries through `sql/build.ts`'s point rule (`atPoints`, `distinctConjuncts`): one entry for one
  point, and the empty read for two.
- **EXISTS-DUP-PAIRS.** A level can state one equality both ways (`a = b` and `b = a`) in a per-row EXISTS body: once
  from the semi-join's condition pushed into the right side, once from the right side's own region condition.
  PostgreSQL folds them into one equivalence class, so only planning work and SQL size grow. Measured on qti-pie after
  the semi-join condition became one predicate: 688 and 156 duplicated pairs in the pantry's `02-structure` and
  `04-validate`, 688 and 200 in the ledger's. Fix: take an equality and its reverse as one identity where the
  semi-join's conjuncts meet the right side's region condition (`lower/conservative/semi-join/exists.ts`).
- **WRITE-KEYED-AMONG-PER-COLUMN.** `write/probe.ts` `keyedAmong` restricts a write's stored join by one
  `col = ANY (ARRAY(SELECT DISTINCT h.k FROM held h))` per key column (`amongHeld`). The join's equalities keep the
  written rows exact, but over a key of several columns an index scan reads the cross product of the arrays. On the
  read side the same shape read 90,000 rows with a temp spill in 47.6 ms for 300 held pairs, where one tuple
  membership read 300 rows in 2.6 ms; not measured on the write side. Callers: `write/delete/exact.ts`,
  `write/family/additions.ts`, `write/family/keyset.ts` `heldAmong` and `rowsAmong`. Fix: state the key tuple's
  membership as a level's `among` (`sql/identity.ts` `withAmong`) so the binder makes it the driving item, as reads do.
- **SEMIJOIN-ITEM.** The plan model has no semi-join item (`sql/advice.ts` header). `sql/bind.ts` fences every positive
  EXISTS into a per-row SubPlan (`OFFSET 0`); a k-column `among` becomes a driving `(SELECT DISTINCT ...)` FROM item,
  arity 1 `= ANY(ARRAY(...))`. A later unification adds a semi-join item to `sql/plan.ts`, `sql/advice.ts` and the
  binder's levels through pg_plan_advice's `SEMIJOIN_UNIQUE` / `SEMIJOIN_NON_UNIQUE`, giving the among and the positive
  EXISTS one stated form.
- **ANTI-JOIN-PER-ROW.** An anti-join whose left side is read whole probes its right side once per left row, where a
  hash anti-join reads each side once: |L| × h pages against the bound |L| + |R|. Measured on serving's kept case of
  `r.match(Rel0x0, { Bool: v0, tick0: v1 }).where(r.not(Rel1x0, { tick0: v1 }))`, 20,000 rows on each side, with every
  table skewed, never vacuumed, counted empty, analyzed and large: the Seq Scan of rel_0_x_0 read its 109 pages and its
  `NOT EXISTS(SubPlan exists_1)` ran 20,000 Index Only Scans of rel_1_x_0's B-tree of tick_0, 47,808 pages, where a
  Hash Anti Join reads about 220. This is about 200 times the bound. `lower/conservative/semi-join/exists.ts`
  `existenceTest` correlates the right side inside a fenced step on purpose: PostgreSQL never pulls a sublink whose FROM
  reads the outer query up into a join (subselect.c convert_EXISTS_sublink_to_join), so the planner plans the right
  side once. A bare EXISTS that it pulls up plans the parameterizations of every subset of the right side's relations:
  17 s for one anti-join over 56 relations on edullm's ledger grade write, and past 8.5 minutes and 43.8 GB for the
  statement's 32. The page law holds the per-row form, since each probe is a keyed read. Fix to weigh: a form whose
  planning stays bounded and still leaves PostgreSQL the hash anti-join, such as a right side whose rows are read once
  as a set (`atLeftKeys`'s shape, its keys the left side's whole column) where the left side is read whole, or the
  anti-join as a plan item that pg_plan_advice states (`HASH_JOIN` over an anti-join's sides beside SEMIJOIN-ITEM).
- **PAGE-SEEK-BOUNDS-REST.** A page's seek past an anchor splits a run of several keys where its leading key is bounded
  by the window's own conditions on the side the run starts at (`lower/shapes/page/seek.ts` `seekRanges`), since a
  backward nbtree scan of `available <= now AND ROW(available, step) < ROW($a, $s)` starts at the scalar bound and reads
  every entry between the anchor and now. The bounds are read from a driven part's prefix and interval alone
  (`lower/shapes/page/driver.ts` `driverBounds`). A window read as it stands reads none (`unbounded`): a condition of
  D's own bounding its leading order column on its seek's side, `available <= now` over D read as it stands, leaves its
  seek one row comparison that starts at the scalar bound. That case is not handled. No failing case is known: no
  generated window read as it stands bounds its leading order field on its seek's side. Fix: draw such a window, and
  read the bounds per conjunct of every filter on the path from D's root to each order column's occurrence, so one
  decider answers for every D.
- **TAKE-RANGE-CEILING.** A take ordered by columns ahead of the key its range bounds reads the range by a seek and
  sorts the M rows it matches (`sql/bind.ts` `walksFrom`, `orderedOf`), 2 × (h + M) pages, past h + k where the range
  is wide and the take small. No one index of such a read both bounds its range and orders its take: a walk of the
  order's index, the range its filter or a skip scan's condition, reads h + k pages where the range is wide but up to
  the whole index where it is selective. `test/pg/lower-shapes/take-range.test.ts`'s range of every id reads its M
  rows and sorts them for one. No failing case: the page law admits 2 × (h + M). Fix to weigh: where the order's
  columns ahead of the ranged key are few-valued (a code, a bool), walk past them by PostgreSQL 19's skip scan, one
  descent for each of their values, |values| × (h + k) pages; `test/pg/physical/page-law.ts` `searchesOf` counts an
  evaluation's one search or an array's descents, but no skip scan's, so `walksFrom` refuses that walk until the law
  counts them.
- **TAKE-WALK-OTHER-BOUNDS.** `walksFrom` judges an ordered walk by the one range Binder `#oneAccess` takes
  (`sql/bind.ts`), but `orderedOf` is asked before the read's Allen relation and its network containment, and
  `orderedIndex` admits a membership of any order column past the walk's boundary. A walk no condition of its read
  bounds gives way to the read in no order, sorted, where its scan would filter its entries (Binder `tableEntry`,
  `unboundedWalk`, `#walkFilter`); but a walk an equality or a bound starts still walks where the relation, the
  containment or another condition is selective, a filter of each entry from its start, up to every entry its index
  condition reaches where its Allen or network index would read the relation's candidates alone. A nearest search
  (`nearest`) is offered whatever the read ranges. No failing case is known. Fix: one decider of where a walk starts
  over every condition the read's accesses take, so a walk another access reads fewer rows than is refused alike.
- **ALLEN-2D-CELLS.** The Allen table spells 868 masks by key arms, each arm one B-tree's seek from either range, and
  the other 7,324 by a range formula (`allen/table.generated.ts`, `scripts/gen/allen/generate.ts`): each of those holds
  `overlaps`, `during`, `contains` or `overlappedBy` where no arm inside it does, a cell that ranges both endpoints of
  the probed range strictly, a box over (lower, upper) that no one B-tree seeks. GiST range_ops serves those masks,
  each disjunct a descent whose candidates its other atoms recheck (sql/bind.ts OneAccess `rechecks`), and the page
  law gives such a read 2×(S×h+R), R its candidates (test/pg/physical/page-law.ts `paidOf`); but a GiST descent over a
  box has no index-backed worst-case bound on PostgreSQL 19, its pages bounded by no count of the rows the box holds. A
  range tree over (lower, upper) would read O(log² n + k).
- **NOT-BETWEEN-ARMS.** `sql/bind.ts` `decomposed` reads `x BETWEEN low AND high` as its two comparisons, as
  PostgreSQL's parser writes it (parse_expr.c transformAExprBetween), but leaves a negated BETWEEN, `NOT (x BETWEEN low
  AND high)` (a rule's `Logic.not` of a between), a filter. PostgreSQL reads it as `x < low OR x > high` (clauses.c
  negate_clause through the AND), an OR whose two arms an index of x may serve by a BitmapOr, so where such an index
  exists the plan may differ from the one the binding states. No failing case is known: the generated workloads draw no
  negated between. Fix: read it as that OR in `decomposed`, so `armsOf` reads it by its arms as any OR, and draw a
  negated between in test/support/oracle/public/generate.ts.
- **BOUNDS-PAIRWISE.** `sql/bind.ts` `contradictoryClass` finds a level empty where two bounds of one class meet no
  common value (`meets`). Each bound is a comparison of a member column with a constant the binding folds: a number, a
  boolean, a text or a UUID (`constantsOrder`, `spelledOrders`). So it misses four kinds of empty level, and binds
  each as a range that PostgreSQL plans a scan of: a chain through a comparison of two columns
  (`x < y AND y < 3 AND x > 5`); a cycle through a strict comparison (`x < y AND y <= x`); two bounds at one
  placeholder (`x >= $1 AND x < $1`); and bounds of any other literal type, such as a date or a timestamp, which
  `foldedConstant` leaves unfoldable (`d >= '2026-02-01' AND d < '2026-01-01'`). No failing case is known;
  `test/unit/sql/bounds-meet.test.ts` draws integer, text and UUID pairs. The per-level transitive order is built
  (`orderingOf`): its edges join the level's classes and the values it fixes through comparisons of one declared type,
  and the comparisons it implies range the level's reads (`Ordering` `implied`, `test/unit/sql/implied-bounds.test.ts`);
  its `contradictory` is still the pairwise test. Fix: read `contradictory` off that order, a strict edge on a cycle,
  or a class whose bounds through the order's paths, columns and placeholders, meet no common value; and an order for
  each literal type the binding folds.

- **COUNTED-QUERY-REST** (lane COUNTED-QUERY). A counted family's member inserted by a query is drawn by the family's
  scan, its owner the stratum inserts inserted by that statement (write/frontend/compile.ts strataScanned), while a
  family every source of which is an array keeps the host's fresh fill (runtime/write/bind.ts freshOwners, write/family/
  additions.ts HostDrawn): two engines of one rule, each group drawn by one. Design round (research/COUNTED-QUERY/
  design-r1, two Neon calls agreeing) settles the end state: the scan draws every counted group, every owner a stratum
  inserts beside appends to its counted families is inserted by the family statement, and freshOwners, HostDrawn,
  FreshGroups `drawn`, FilledRows `fresh` and the slots' carried counts are deleted. Its pieces, each refused today
  with `UnsupportedOperation` where a query states the family's rows: an owner put beside the appends (its insert half
  folded, its stored half recounted), an owner that nests a sequence or is nested under another insert (folded from
  its nested rows), an insert by a query through a query entry (the entry's fill over the query's rows), and a folded
  owner whose members copy a column its count settles (ir/fill.ts settledCopies: the scan draws the settled column
  over the new count and the owner's other fields from the statement's own owner rows, a GroupStart of its own beside
  `kept` and `whole`). On the cluster, test/pg/write/counted-query runs one shape (an owner and its members by
  queries, closed or mutable, in a unit); a differential of fill schemas written by queries (test/pg/write/fresh-groups'
  instances) is refused by the borrow certification, `direct` faults at the family statement's group reads, where the
  call's stated rows are founded (analysis/isolation/borrows.ts foundedGroups) and a query's are not: a read binding
  equal to an inserted row's at a field proves nothing of the row (research/COUNTED-QUERY/review-r2/r4-borrows).

### Slower writes and migrations

- **READ-AFTER-OTHER-INSERT.** An insert statement reads its own relation only before its INSERT (sql/after-insert.ts
  noReadAfterInsert, an ICE in write/insert/protocol.ts buildInsert); the same rule applied to every emitted statement
  fires on a family's additions statement (write/family/additions.ts), whose seam CTE reads the member before each
  group's first drawn slot (the owner and index start - 1) for the seam UPDATE, after the members' INSERT: the UPDATE
  is no reader's, so PostgreSQL runs it, and the seam read with it, after the main query (execMain.c
  ExecPostprocessPlan), once every member is inserted (seen in test/unit/write/changeset/insert-all, owner,
  fill-order). The read is one per group, so a prefix index the planner may tie to walks at most that group's new
  members: linear in the call's rows, never quadratic. A rule by WITH listing order refuses this lawful statement and
  proves no evaluation order (Neon PUBLISH-REGRESS/slice-c-ice, claim 3: CTEs run lazily, unreferenced modifying CTEs
  last); the sound rule is one of data flow, every read of a relation in a statement drained by the source of each
  INSERT into it before that INSERT inserts (as the held requests are), which needs a design round before code. The
  bound: each read of a relation in a statement meets no entry the statement inserted. Owner: PUBLISH-REGRESS.
- **NO-ADVICE-KEY-TIE.** With no plan advice (planAdvice `absent`, PlanetScale), a keyed probe planned while its table
  is empty or of unknown size ties between its key's unique index and any index whose prefix it binds, and PostgreSQL
  keeps the index made last: qti-pie's createTestPublished at 20,000 references ran its COMMIT judge of the rule
  `xml_slot fill in xml_slot_reference` through (xml, extractor, start, name) with place a filter, 10,000 rows filtered
  a probe, 31 s (quadratic in the call's references). Analysed, the same probe takes the primary key. The bound: a
  keyed probe reaches its key's index whatever the statistics. Owner: F-LOCKCUT (the no-advice plan law).

- **SHARED-DERIVATION.** A derived relation that only its schema's laws read is live where its upkeep would run at
  served writes (analysis/derived/storage.ts, `unserved`): no table, each law over it judged on its definition at the
  keys a write touched. The judge derives it again in the statement of every law over it, so its base tables are read
  once for each law: Timeback's ChangeStep (DocumentChange joined to its predecessor) is live, and each of its 6 checks
  re-derives it, 2 reads of document_change a law, 12 for the 6; qti-pie's itemsMetadataWrite went from 12 to 29
  document_change descents a key. The bound: one derivation of each live relation a judge run at the written keys,
  shared by every law over it, its reads independent of the number of laws. Witness, a ratchet that passes today:
  test/unit/physical/live-laws.test.ts holds the judge's reads of Change for 1, 3 and 6 checks over Step (Change joined
  to the change before it) at 2, 6 and 12; the fix lowers every count to the one law's, 2, and restates them there.
  Owner: F-DELTA with F-PROBE-SHARE.
- **UPDATE-OWNER-HALF.** An update of a family's owner (`ownerPut`) sends its held check as a statement of its own and
  then its insert protocol's put half, which inserts nothing once the held check passed; where its payload is updated
  in place, the check could fold into that UPDATE ... FROM as an update's `updateFrom` does (write/put/statement.ts
  buildUpdateFrom `missing` `refused`) and the put half go. Owner: F-TRANSITION.
- **TRANSITION-ROW-LOCAL.** Every law over entered(R) or step(R) is judged at COMMIT: the rule judge captures R's rows
  whole on both sides at every write of R and judges the law over the call's netted delta (analysis/theory/query.ts
  TransitionRule), though a law a put's own statement decides could be refused there, over the statement's RETURNING
  old/new (write/put/statement.ts, an outer verdict over the data-modifying CTE, never a guard in its WHERE). Unblocked:
  F-A1's per-flight due set has landed (write/schedule/due.ts dueSet, held on each CompiledWrite as `due`), its
  `decided` disposition asked of a `Decide` only where the write that makes the part due is the flight's one write of
  every relation the part reads, by its own statements, so the statement's rows are the call's net change of them; every
  compile passes `judgedAtCommit` today. The arm supplies the Decide that names the statement (an ON CONFLICT DO UPDATE
  or UPDATE ... FROM returning old/new; under F-PUT-2's plain INSERT, write/insert/statement.ts Arbitration `plain`, a
  unit relation's insert returns no OLD), and the judge stops capturing R and judging a part the due set says a
  statement decided (F-A1 step 4). Owner: F-TRANSITION.
- **XID-BUDGET.** No test holds a write call's transaction ids: today every student write call takes exactly one and a
  read none (measured on qti-pie's result composition, research/agent-raw/f-xid VERDICTS.md), but a call that changes
  nothing still takes one, through the rule judge's bookkeeping (F-A1 step 4, F-JUDGE). Once that bookkeeping is gone: a
  budget property over generated programs, pg_snapshot_xmax before and after each flight, holding at most one per write
  call, none per read and none per call that changes no row (X-1, lane F-XID).

- **RECURSION-DELTA.** A rule over a recursion outside a sealed unit is refused at compile time (analysis/theory/query.ts
  Flattener #stage): no probe reads a recursion, and its whole read over a unit that grows across transactions is no
  rule's strategy (analysis/theory/unit.ts wholeRule). No consumer states one today (F-DELTA's census of metis, its qti-pie
  ledger and pantry, 2026-12-11). The sound delta form (research/agent-raw/f-delta/r3-recursion, Neon): store the
  recursion under the unit's exclusive borrow and keep it by semi-naive insertion and delete-and-rederive, its seeds
  and steps partitioned at the checker, each step's self matches and forward and backward join keys carried with the
  covering indexes they need, then probe the rule over the stored relation's netted delta. Its reads are bounded by the
  facts a write derives or withdraws, never by the unit: an unrelated or redundant write reads nothing, a leaf added or
  removed O(1) for a unary walk and O(depth) for an ancestor pair, a chain cut the facts it removes, which is inherent;
  plain delete-and-rederive over-deletes on a graph of alternative paths, which local re-anchoring bounds. Built where a
  consumer states such a rule.

- **ARM-FOLD** (owner F-DELTA). A probed rule's block runs one statement for each side of its relations a write touched
  (physical/ddl/rules.ts probedBlock), where a whole judgement of the rule ran one: qti-pie's beacon, a put of
  PartClock beside Presence, runs some 24 statements more a call than main's whole rules did, +1 to 2 ms of a 6 ms
  call in concurrent pairs, every guard missing and every excess statement a rule's second or third written arm. A
  learner's save judged whole grows with the learner (11 ms of judging at 300 response snapshots, 19 to 34 at 1,000)
  where probes stay at 7 to 10, so the probes stand; the regression is the arms. Fix: fold a rule's co-written arms
  into one statement without planning or starting an unwritten arm (research/agent-raw/f-delta r9 to r11: a UNION ALL
  over every arm pays every empty arm's locks and executor start a call; Neon's two-phase dispatch over the written
  arms; the decider a measurement of a statement's SPI cost beside an empty arm's start). The budget
  test/unit/physical/rule-parts aProbedRulesBlockRunsItsCountedStatementsAWrite counts 3 for a rule of three written
  arms; the fold lowers it to 1.

- **PROBE-WALK-DEPTH.** A probed rule over a chain of definitions, each one rule joining `uses` reads of the level
  below, spells `uses (uses^depth - 1)` reads of the leaf's table in each probe statement (test/unit/physical/judge-size
  chainReadsOf: each level's gained facts computed once, each occurrence reading its arm's other matches where they
  stand, each the level below unfolded at its keys); the whole rule's `uses` reads every row of the written unit. No
  probe keyed by the written rows does better than `uses^depth - 1` without recursion (the walk a fact holds is
  `uses^depth` rows, one lookup a row: research/agent-raw/f-probe-share d4-lb-b). A recursive walk (WITH RECURSIVE
  back from the written row by (doc, parent), then forward by (doc, start)) reads the table at two FROM items for a
  walk-shaped chain, but only by recognizing a chain of distinct definitions as one walk. No consumer has such a chain
  (census 2026-12-11: qti-pie pantry's 93 and ledger's 272 probed rules at definition depth 0; metis reads no one-rule
  joining definition twice in a rule). grizzle check reports every probed rule of definition depth above 0 as a notice,
  so the first schema that grows one surfaces it.

- **SUSPENSION-CANDIDATES.** A write that withdraws facts through a negation reads its probe's candidates at the
  fields the negation binds alone (analysis/theory/query.ts movedOf, relaxedOf): the arm's other matches and the
  comparisons that bound the candidates are dropped, so a suspension of a learner's visit, negated by a session's
  snapshots (qti-pie's SessionSnapshot), re-checks every snapshot of the learner, where only the snapshots of that
  visit, at or after its beginning, can lose a fact. Measured in test/pg/laws/rule-unit-slope's fixture: a suspension
  of a fresh visit begun after every snapshot read 1,041 snapshot rows at 1,041 snapshots against 17 at 21, linear in
  the learner's unit, where its candidates are none. Whole judging read the unit whole at every write; probes read it
  at such a write alone. Fix: keep in the relaxed candidate the matches and comparisons that bind a candidate's fields
  from the written row (the visit's beginning, then the snapshots at or after it), each read by a key range; a
  suspension at a visit's end, which can withdraw only the snapshots after it, reads none (research/agent-raw/f-delta,
  s07 #3).

- **ONE-TRIP-FOLLOW-UPS.** A write call is one flight, each statement one execution over every fact. Left, verified
  in research/one-trip (Neon round, verdicts.md per slice): (a) the borrow statement still projects its recorded lock
  arrays' text to the host (write/borrow/statement.ts recordedBorrowQuery), as carrier fills did; (b) a member slot's
  binary arrays are encoded once per statement that sends them (runtime/write/bind.ts encodeSlot), not once per call;
  (c) carriers are transaction-local text settings: a whole call's carrier is array_out's text, at most MaxAllocSize,
  held in GUC memory to COMMIT and parsed again by each reader (write/carriers/carriers.ts WriteCarrier); (d) a refused
  call's witness binds the call again from the caller's facts, reading them a second time (apply/run.ts encodedInputs
  `again`): judging the witness over the encoded arrays the flight already holds would keep read-once within the heap
  budget (research/one-trip/q01-read-once-witness); (e) measure and explain ready a call with hostInputs, apply with
  encodedInputs; (f) a hidden occupant's diagnosis resends every statement, where those up to the refused one decide
  it; (g) the host's witness judgement is O(N) over the call's rows before it chooses one (runtime/write/witness.ts).

- **FRAME-RESIDUE.** A Db transaction's frame, per transaction, beside its program's statements (own PG 19.0 cluster,
  fsync on, one client, backend CPU; research/agent-raw/f-frame, verdicts.md): BEGIN/COMMIT
  +7 us; the fence, its own LOCK ... NOWAIT statement, +8.3 us; the entry, ~20 us: its admission a read of the
  ledger head (physical/ddl/ledger.ts snapshotAdmission, +3.6 us, the fingerprint sent as hex text and decoded each
  time where a bytea parameter would compare it as it is), the claims entry (+22 us alone; lane F-CLAIMS), the role
  (+10.6 us) and the advice setting; the borrow (lane F-BORROW); SET CONSTRAINTS ... IMMEDIATE +7 us, kept only because
  foreign keys are DEFERRABLE INITIALLY DEFERRED (F-JUDGE decides). Each further cut is A1's (item A1-CALL-COST): one
  autocommit call of the flight's SECURITY DEFINER function, its first statement a static LOCK ... NOWAIT of an empty
  per-snapshot relation (a plan-level lock would queue behind a waiting migrate at Bind, and DROP FUNCTION takes no lock
  a running call holds), no SET clause on the function, the borrow one lock expression where its cardinality is static;
  reads keep the ledger fence, and the same per-snapshot relation would drop their head read. A beacon's extend as one
  autocommit statement needs six compile-time proofs (research/agent-raw/f-frame/r1/d5-onestmt; N-PM's p7-s t2a
  item 7).
- **DRIVEN-WRITE-TARGET.** An UPDATE ... FROM or DELETE ... USING whose target another item of its statement binds at a
  key (a count's upkeep taking its changed groups out, `physical/ddl/rules.ts` `countedCalls`; served deletes and
  recounts at held keys, `write/probe.ts` `joinedAtKey`) binds the target as the inner of a nested loop through its key
  index (`sql/bind.ts` Binder `written`), and advice pins the index and the join, never the parameterization: under
  counted-empty statistics on a key index three levels deep PostgreSQL scans it whole each driving row and filters the
  key in the join (qti-pie's submit, NO-ADVICE-AUDIT 2026-12-10: two counted upkeeps 2.4 s each, 6.5M rows filtered to
  write 20, 99% of a 4.2 s submit; reproduced at 2^19 rows a table on stock 19.0). Fix, ready (lane F-KEYED-UPDATE,
  owner): the target found by a LATERAL probe at its key delivering its ctid and read at that ctid, a TID scan, the key
  an index condition of the probe by necessity; exact under READ COMMITTED's EvalPlanQual because every such write runs
  under an exclusive borrow an earlier statement took (PG 19 nodeTidscan.c `TidRecheck` drops a row whose ctid moved).
  It reads the target's ctid, which PostgreSQL checks against table-level SELECT alone, so it lands with F-A1 step 2a, every
  write a SECURITY DEFINER flight of the NOLOGIN writer role, which holds table SELECT on every UPDATE or DELETE target;
  granted to logins before it, a family owner recounted apart and a member a copy chain writes would expose columns
  their column grants withhold (Neon, research/agent-raw/f-keyed-update). Proof: test/pg/physical/keyed-writes.test.ts
  (every upkeep routine of two counts in every pg_class state, 2^19 rows a table: the old shape breaks Law 2 counted
  empty), held with the change.
- **LAWS-NEED-REFERENCE.** A derived relation no served read reaches that reads a sealed unit by reference stays stored
  for its laws (core/causes.ts LawsNeed `reference`, analysis/derived/storage.ts storedFor): a law judged on its
  definition at the sealed unit's founding write joins rows of units no borrow of that write holds, refused
  BorrowRefused (qti-pie's StageAtPartEnd, WithdrawnAtPartEnd, ClosingAtEventEnd, LevelDue). Fix: the judge discharges
  that write per arm by the sealed-reference theorem storedUnit already proves (a founding write to S adds no row of
  P contained in S, so the arm's delta is empty), one shared function for both (Neon
  research/F-UPKEEP-2/p5-design/b-law-only-classes); the class then goes live and test/types/examples/laws-stored's
  list shrinks. Lane F-JUDGE.
- **LAWS-NEED-COUNTED.** A count no served read reaches stays stored for its laws (LawsNeed `counted`): a containment
  over its aggregate is judged by no probe inside one unit (qti-pie's `contained CnCount(type, parts) in CnParts(type,
  parts)`, UnsupportedLawFamily when CnCount is live), and a law judged on its definition counts the group again where
  the upkeep moves the count by one. Fix: the judge takes a rule whose violation sits in one sealed unit whole
  (F-DELTA's WholeRule; CnCount's containment over pantry's sealed Package unit is one), and reads a count's group by
  its delta elsewhere (J-1 in research/n-pm/slas.md). Lane F-DELTA.
- **LAWS-NEED-CONTENT.** A relation over a sealed or frozen unit no served read reaches stays stored for its laws
  (LawsNeed `founded`, `frozen`): its upkeep runs at the founding write alone, where a law judged on its definition at
  every served write derives the content again. Fix: the judge proves the law at the founding write alone where no
  later write changes the content, as the upkeep does; content a learner-unit law reads at a served write stays probed
  by key. Lane F-DELTA.
- **SERVED-ENTRY-IMPORTS.** schema/reach.ts servedImportsOf collects the closed imports of a program's own queries, never
  those inside a role's query entry the program reads or writes through (its view's definition), so such an import is
  admitted as no served canonical relation and its view reads it in place (Neon research/F-UPKEEP-2/p5-review
  c3-readback, c3-bound #2); and entryReads resolves a name no entry holds against the caller's base where baseSpelled
  reads the role's own base (#3). Fix: one walk of a program's reads through its role (readThrough) that yields both the
  relations and the closed imports a statement reads, the views' among them. Lane F-UPKEEP-2.
- **HISTORY-CLOSED-SNAPSHOT.** An attempt costs O(history): ClosedSnapshot, each snapshot of a member beside the
  member's attempt, reads the package's members by reference and only its law reads it, so it is stored as a relation
  read by reference, and the attempt that closes an item gains a row for every snapshot of it. Red case:
  test/pg/history/graded.test.ts, case `answer` (the history invariant, test/support/history-invariant.ts): at 2,047
  grown saves the attempt inserts about 2,040 rows into ClosedSnapshot's table where a fresh learner's inserts 2, and
  its upkeep reads the item's every snapshot (idx_tup_read). qti-pie at grizzle b3efd10a: answer 114 -> 721 WAL
  records a call at 300 saves. Owner: lane F-UPKEEP-2 (the `reference` law-only stored class deleted: such a relation
  goes live, its law judged through the sealed-reference theorem).
- **HISTORY-PART-SNAPSHOT.** A part's end costs O(history), the same way: PartSnapshot, each snapshot of a part's member
  beside the part's end, stored by reference, gains a row for every snapshot of the part at the end. Red case:
  test/pg/history/graded.test.ts, case `submit`. qti-pie at grizzle b3efd10a: submit 1,496 -> 2,711 WAL records a call
  at 300 saves. Owner: lane F-UPKEEP-2, the same fix.
- **UPKEEP-ONE-MERGE.** A checked delta form's upkeep is two calls (its lost facts' union checked against every arm it
  meets, then its gains) and a changed fact is a DELETE beside an INSERT; the bound is one keyed delta per written row.
  Neon (F-UPKEEP-neon/lost-query/split-b): a hidden per-arm provenance column (bit i: arm i derives the fact) so a lost
  candidate re-checks no untouched arm, and one MERGE per stored relation over the write's keys (update in place,
  delete at no arm, insert); also meet the candidates against the stored table before the negations (a phantom
  candidate is checked today). Lane F-UPKEEP.
- **LOST-GATED-WITNESS.** Since cdbe4784 a checked form's lost facts are checked once over the union of their
  candidates (analysis/theory/query.ts lostQuery), so the check of a group of several candidates is an outer rule over
  the union, which navigation reads over steps; test/pg/derived/upkeep-flat's kill of `read.where.some(gatedInside)` in
  analysis/theory/navigate.ts (Unended's check at the fact probing End at each session) now survives: only a group of
  one candidate, checked in place, still reaches `gatedInside` from an upkeep. Fix: a witness with one gated candidate,
  or check every group as its union (one representation, Neon lost-query b5) and delete `gatedInside` if nothing else
  reaches it (test/unit/analysis/navigation.test.ts and test/pg/laws/rule-aggregate.test.ts quote the same line).
- **UPKEEP-ZERO-ROW-LOCKS.** An upkeep call that runs (its deltas hold a row) and changes nothing still opens, and so
  locks, its stored table and every index of it (H-6, relations locked per write; qti-pie SCHEMA-AUDIT G4).
- **PAGE-KEYS-LIVE-CASE.** test/pg/lower-shapes/page-keys keeps SittingStatusOne and DashboardEntry stored through copy
  readers; no case reads a page over their live definitions, the path step 1 made the default for relations read by
  laws alone (STORED-LIVE's note).

- **MARKER-SHARED-HEAP** (owner F-A1). The rule judge's arm still inserts one row per transaction into the shared
  UNLOGGED marker heap (physical/ddl/rules.ts `logged`, sql/ast.ts CreateJudgeMarker) and deletes it at once by tuple id,
  so relation extension (Lock:extend) under many concurrent writers is reduced, one row in and out where the log took
  rows, a head and their deletion, but not impossible by construction: an arm finding no page with room extends the
  heap. F-A1's inline-capture flights remove it, writing no shared heap per transaction for the judge's bookkeeping.
- **FOUNDING-MARK-UNDER-A1** (owner F-A1). A sealed unit's upkeep takes its founded form, its INSERT alone gated by
  what its rules need of the run's deltas, only at keys the run's transaction founded and no earlier run of it read,
  each run marking the keys it touched in the founding table (physical/ddl/seal.ts FoundingProbes, one HOT UPDATE per
  key founded): a run after an earlier one in the same transaction, by SET CONSTRAINTS ALL IMMEDIATE, keeps them by the
  unit form. Under A1 a flight is a whole transaction judged once at its end, so its one-run premise holds by
  construction there; the mark is then needed only for a direct SQL writer that runs SET CONSTRAINTS ALL IMMEDIATE and
  writes on, and F-A1 decides then whether that path keeps it.
- **WITHDRAWN-ALONE-REACH.** Since rules over an open unit are judged by their probes, analysis/theory/unit.ts
  `withdrawnAlone` (and the Required `along` it reads) narrows only a whole rule's region over a sealed unit holding a
  mutable relation, which a sealed unit refuses, and an upkeep's region. Turning it off changed none of qti-pie's
  generated migrations (pantry and ledger at 427763f8, F-DELTA's census); metis is not yet measured. Measure metis's
  generated migrations with it off, and delete it where they too change nothing.
- **JUDGE-APPEND-REPARSE.** Each capture appends a side's rows to its setting by reading the setting's whole text back as
  an array, appending, and writing it again (physical/ddl/rules.ts `appendedTo`), so k captures of one table in a
  transaction parse O(k²) rows of text. A capture's own numbered setting, joined by its netting, would parse each once.
- **JUDGE-CALLS.** A judged transaction calls one function per capture of each statement, table and event, the
  judge, a netting per walked table, a part per part due, and in each of them the judge's prefix once
  (physical/ddl/rules.ts): qti-pie's 20-item submit spent 12.4 ms in 86 judge calls, 4.1 ms in 40 captures and 2.1 ms
  in nettings of a 34 ms call whose bound is 7 to 10 ms (F-UPKEEP's breakdown, cdbe4784). Per-call overhead, not data
  access: the bound is one judge call per statement or stratum, its parts inlined, with the judge's law that a COMMIT
  plans only what its written tables reach (test/pg/laws/judge-entry.test.ts) kept.

- **FK-MUTABLE-TARGETS.** Three kinds of containment still land as PostgreSQL foreign keys into a target a write changes
  (neon-r2 laws-model #4), where FOREIGN-KEYS F1 (approved 2026-11-28) holds a native foreign key only where PostgreSQL
  checks it unplanned, a target no write deletes or re-keys (`laws/model/plan.ts` `targetChanges`). One function
  classifies every containment (`containmentDischarge`, its first rung `targetDischarge`, every family axis's too), and
  each such kind is an arm of `Unjudged`, its discharge's `native` `changing` arm: a PERIOD coverage (`coverage`), a
  containment with a pred term (`pred`: `x - 1` is an exact integer the checker casts to natural only where x is above
  zero, so a probe cannot bind it at the target's natural as a total value), and a family axis over law columns
  (`lawColumns`: the predecessor and last axes, `FamilyPlan.axes`, still typed `NativeAxis`, into the member, mutable
  for a mutable owner's copy family, and an owner axis carrying a fold's hidden accumulator, `#ownerCopies`'
  `lawColumnsDischarge`). A delete or re-key of such a target runs PostgreSQL's RESTRICT check, its RI query planned by
  the server and advised by nothing grizzle states (a counted-empty table's 10,463 buffers for a read whose bound is 2,
  metis's Test 7,006 against 100). Fix, arm by arm until `Unjudged` is gone: each the rows holder's (RuleHolder `rows`),
  which needs the rule probes over what these sides read and the judge cannot yet: a coverage rule kind
  (`range_agg(t.range) @> s.range` at each source row's key, and each lost target row's sources rechecked), and probes
  reading a side's law columns (‹p›, ‹s›, ‹pn›, a hidden accumulator) as stored columns, a pred term among them at its
  ‹p›. Then AxisPlan's predecessor and last are AxisPlan, not NativeAxis. Proof: test/pg/laws/judged-containment's
  oracle and budget extended to each kind (the budget's Σ (h + 1) pages per written row), and the families and fin
  suites with the axes judged.
- **EMPTY-STAGED-SLOTS.** A flight stages every member slot two statements read into a session carrier of its own,
  empty or not (`write/program/slot-carriers.ts` `withStagedSlots`). pantry's publish creates and fills 241 carriers
  in every flight, 900 statements where 418 would do, and their creation costs 0.72 to 0.77 s of server CPU per
  publish, though many of a package's 244 member slots are empty (one package's flight executed 316 of its program's
  417 statements, the rest skipped for empty members). A slot's emptiness is known when the flight is bound. Fix: a
  flight stages only its non-empty slots, and a reader of an empty slot reads the empty set with no carrier, decided
  per flight from the bound facts. It needs the write oracle's staged features beside an empty staged slot, and a
  publish's carriers measured before and after.
- **CONTENT-ADDRESS-REPLACE.** A replace of a content-addressed relation reads every content it compares: pantry's
  replace of Entry reads every stored entry's content of the package (detoasted) for its D EXCEPT A, and every met
  row's content for its exact-repeat probe. Comparing a digest in place of its content treats sha256 as injective, so
  the schema states it first, as a law that the address field determines the content field, and the compiler compares
  by the address only where the schema says so, never because it recognises `Crypto.sha256` in a generated field
  (today the digest is only a generated field). Then three compile-only steps: (a) an anchored deletion beside its
  stratum's additions, a delete member whose head is the written fields anchoring on its occurrence, which
  `write/delete/anchor.ts` refuses today (its head must be the whole heading) and `write/schedule/plan.ts` allows only
  with no addition to except: `DELETE FROM entry r3 WHERE <the member's conditions on r3> AND NOT EXISTS (SELECT 1
  FROM <A's slot carrier> a WHERE a.key = r3.key AND a.address = r3.address)`, A's address computed once at its
  carrier's fill (`write/program/slot-carriers.ts`) by the generated column's own expression, so no stored content is
  read; (b) the insert's exact-repeat probe compares the address, not the content (`write/insert/protocol.ts`, the met
  rows `occupantVerdict` judges); (c) a deletion returns the stored address for its outcome (`write/delete/exact.ts`
  `returnedColumn`), not `encode(sha256(r3.content))`. A fresh publish gains nothing: its D is empty and nothing is
  met.
- **GUARDED-LANDINGS.** A whole-package delete's COMMIT runs PostgreSQL's deferred NO ACTION checks, one per deleted
  row and per foreign key into its table whose referenced columns all hold a value there (ri_triggers.c
  RI_FKey_pk_upd_check_required), two SPI queries each (ri_Check_Pk_Match, then ri_restrict). RESTRICT is never
  deferrable and refuses a replace in place, a partial UNIQUE is no foreign key's target, and statement order changes
  nothing, every check firing at COMMIT. Measured deleting one package of edullm's QTI install on a production-shaped
  cluster: the checks took 45.2 s of backend CPU against 5.2 s for the deletes, 2,452,343 checks of which 4.8% found a
  referencing row, 2,307,514 of them on qti.node (22,622 rows; 95 of its 129 foreign keys reference plain NOT NULL
  columns and fire for every row). Every probe is an index probe, about 18.6 µs a check. Design: each landing UNIQUE
  replaces the column `start` by a law column `CASE WHEN kind IN (S) THEN start END`, S the union, over the
  containments landing there, of the values each source's paired column can hold, so a row no source can meet is null
  there and PostgreSQL queues no check for it; no foreign key is dropped, and an S derived too narrow refuses a write,
  never weakens one. Emulated (79 foreign keys re-pointed at 10 guarded landings, S read from the stored rows), the
  checks fell to 19.6 s (-57%) and 998,994 (-59%). S has three static sources: a tag constant, a declared row check
  fixing the paired field, and a containment of the source's key into a selected side of the target at a key. From the
  catalog alone S is derivable for 16 of the 51 overlay sources into node and 11 of the 17 into (package, path, start,
  kind); a landing with one source underivable stays unguarded or splits off one UNIQUE more, and the 16 node foreign
  keys that pair no kind need the third source. edullm's DDL for it is unpriced: about 10 stored columns on qti.node
  (a rewrite under ACCESS EXCLUSIVE), about 10 UNIQUEs replaced, and 79 foreign keys dropped and added again.
- **ONE-STATEMENT-PER-STRATUM.** The write executor keeps member and shared sub-query carriers (a temporary table per
  write) and the sequential realization, with UnorderableStratum refusing what it cannot order. Making every stratum
  one statement (sibling data-modifying CTEs reading the stratum's state) deletes both, but rewrites the insert, put,
  delete and entry protocols, about 4,000 to 5,000 lines.
- **UNIQUE-PROBE-SUCCESS-COST.** Each insert probes every unique object besides its arbiter for every row, beside
  PostgreSQL's own check, about doubling unique-index work on success. `ON CONFLICT DO NOTHING` with no target
  arbitrates every unique and exclusion object at PostgreSQL's one check, and only the rows it skipped, the met rows,
  need classifying: a stored occupant at each object in law order, else a row the same INSERT returned, else an
  occupant the snapshot cannot see. Soundness to settle first: the arbitration skips a row committed past the
  snapshot, which no read of the statement can name, so a met row unclassified there is an unseen occupant whose
  constraint is unknown; and the borrow rules read a targetless arbitration and its met read as opaque
  (`program/isolation/extract.ts`), so they must learn both before any member uses it.
- **DOOMED-LAWS-AT-DATA-STEPS.** A migration drops the old laws it replaces only in its removal files, after the
  reviewer's data steps. edullm's identity migration retracts about half its imports in a data step while 224 old
  foreign keys and 41 rule triggers still stand, so every deleted row queues an after-trigger event per key in memory;
  edullm drops them in its own data step and makes the drafted drops `IF EXISTS`. Fix: draft the drops of every
  foreign key and rule trigger that nothing after the data-step slot reads before that slot (never a primary key or
  UNIQUE: the fills join through the old keys' indexes), with a property that no doomed RI or rule trigger stands at a
  data step; then edullm deletes its workaround at its next migration.
- **MIGRATION-COST-GUIDANCE.** docs/operations.md does not say what a migration costs a small instance: its
  transaction's WAL and the pages it reads, not the database's size. edullm's identity migration ran 5 h in one
  transaction on a db.t4g.medium (4 GB, 3,000 IOPS gp3): every set-based backfill over node was disk-bound (83%
  DataFileRead), the WAL nearly filled the 200 GiB volume, the instance crash-looped, and the migration rolled back
  whole, where a rehearsal on a full-memory local copy ran the slowest step in 265 s against 1 h 50 min live. Fix: the
  guidance prices a folder by the rows its transaction rewrites and the pages it reads.

- **BYTES-SLICED-LZ4 (decision).** grizzle delivers a bytes value in 16 MiB chunks (codec/delivery.ts
  bytesChunkLength), each a slice of the stored value, and a compressed value's slice decompresses it from its start,
  so a delivery's decompression is quadratic in its chunks under either method; under lz4 each slice also fetches the
  whole compressed datum (detoast.c detoast_attr_slice bounds the fetch by pglz_maximum_compressed_size alone), and
  lz4_compress_datum refuses a value within about 4 MiB of 1 GiB (LZ4_compressBound past MaxAllocSize, XX000) where
  pglz stores it uncompressed. The bytes columns state lz4 like every compressible type, which is what stock
  PostgreSQL 19 built with lz4 does by default and what codec/delivery.ts's evidence was measured under. The bound is
  STORAGE EXTERNAL on a bytes column: each chunk a slice of O(chunk) bytes read and none decompressed, its values never
  compressed. Bjorn decides whether bytes give up compression for that.

### Served files and the live wire

- **SERVED-CODEGEN.** A login's served file (`served/<login>.json`) holds concrete SQL text (`Prepared<EmittedText>`,
  `CutText` fragments, the prologue, session and live statements, the plan advice) beside every role's runtime IRs
  (`DecoderForm`, `HostFill`, `ExprTable`, `WitnessData`, `ServedRefusals`, `ServedMatchers`, `RoleWire`,
  `ServedWire`) in one file, in the `~`-revived shared JSON format (`served/json.ts`, `core/share.ts`,
  `served/difference.ts`, `core/format.ts`). On the README's schemas the `~` and `~a` wrappers alone are 10 to 18% of
  the bytes, SQL 27 to 31%, write binding and meta 34 to 37%, and refusals 9 to 20%. pantry's author_app file (14.9
  MB) costs 294 to 350 ms of CPU and about 81 MB of heap to parse, revive and build every closure at load
  (`packages/grizzle/src/adapter/served/load.ts` `loadServed`), and metis's 24 to 28 logins total 67 to 69 MB. Three
  axes to weigh: (1) lazy splitting, the error-only refusals and witness data (read only at a refusal) and the
  HTTP-only wire (read only by `httpHandler`) out of the boot path, and each member's closures built at its first
  call; (2) targeted JS and SQL codegen: SQL constants, `CutText` builders, monomorphic row decoders in place of
  `DecoderForm` and `runtime/read/record.ts`, parameter and wire codecs, and `ExprTable` expressions over thin runtime
  primitives, deleting `compiledExpr`'s walk and the `~` codec; (3) `ServedMatchers` (linear-time NFA tables, never a
  JS RegExp) and the error-path witness data and key laws kept as compact data. Four constraints to settle first: a
  statically imported multi-MB generated `.ts` brings back tsgo's blowup in a consumer's program (metis's 69 MB cost
  4.5M types, 3.4 GB and 18.2 s; `test/unit/cli/served-types.test.ts`), so either consumers accept generated `.js` and
  `.d.ts` under `migrations/*/served/` or `served/<login>.ts` stays a thin typed facade over a computed import; V8's
  JSON.parse beats parsing equal object literals for large static tables, so JS literals under NODE_COMPILE_CACHE are
  measured against JSON on author_app and metis first; in-process `compileServed`
  (`packages/grizzle/src/adapter/public/compile.ts`) keeps one backend, never both the runtime interpreters and a
  codegen backend (Kleene logic, exact numeric and money, -0, `HostFill`), tests taking an in-process evaluator such
  as `new Function` where production loads static modules with no eval; and generated role and slot names
  (`SlotCommand`, `roleNameOf`) stay parameterized by the role space.
- **SERVED-REPEATS.** Every repeated shape of a login's served file and OpenAPI document is written once wherever a
  reference can stand, but some are written again where none can. Measured on pantry's author_app as the bytes a
  reference would save over every repeat longer than it: about 397 KB of the served file's 14,908,504 bytes (2.7%),
  and about 166 KB of the OpenAPI document's 819,464 (20%). In the served file, the revive marker lists (`~`), 88,011
  lists of 509 distinct, 334,095 bytes, need the format to read a marker as part of the record or array it marks, so
  one reference stands for both (a record's keys and marker one frame the table holds); the roster handles spelled in
  `rosters` and again in a WireScalar's `handles`, 62,785 bytes, need a WireScalar that names its roster and reads the
  handles from the file's rosters. In the OpenAPI document, the `properties` maps a fact's closed object and the role
  witness's key object share, 144 maps each written twice, 98,871 bytes, need an allOf core for closed objects
  (`allOf` over a shared core, with `unevaluatedProperties: false`); the roster handles spelled in a schema's `enum`
  and again in the wire's `handles`, 14 lists and 63,099 bytes, need the same WireScalar, each roster's handles
  written once in the document. Once these land, the "each shape once" properties (`test/unit/served/file.test.ts`,
  `test/unit/live/openapi.test.ts`) extend to these positions.
- **WIREPASS.** The live wire decodes PostgreSQL's JSON (a served statement aggregates attachments as JSON,
  `lower/shapes/attach`) into host values and encodes them again in `carrierWire`'s spellings (`live/wire.ts`: int8,
  numeric and money as strings, bytes as base64), a decode and an encode per row on every read. Fix: the served
  statement builds the wire's spellings itself (int8 cast to text inside the JSON build, and so on per carrier), so
  the server forwards PostgreSQL's bytes into the SSE data line untouched. The live diff compares rows, which works on
  bytes only where spelling is canonical both ways: `carrierWire` already reads one value per spelling, and must also
  write one spelling per value (float specials, -0, numeric trailing zeros, date and range forms). Oracle: byte
  equality with today's encoding over every carrier.

### Compile cost

- **SCHEDULE-PAIRWISE.** `write/frontend/schedule.ts` `scheduleStratum` tests every ordered pair of plain actions on
  different relations with a `references.some`, and scans every reference for each action and family statement pair,
  though an edge exists only between two relations a reference joins: pantry's import stratum (157 actions, 241 family
  statements, 80 immediate references) makes about 2.0M and 3.0M such calls, almost all false. Fix: group the actions
  by relation and the references by (from, to) once, walk the references joining their relation groups, and look an
  action and statement pair's references up by its two relations; in the same cut, statements keyed by (relation,
  step) in place of a `statements.find` per lookup, and a ready count per vertex in place of `remaining.find` with
  `every` per placement. The schedule stays byte-identical: `follows` is a Set no reader takes the order of, so equal
  edge sets give the same schedule and the same refusal text.
- **LAW-MODEL-COMPILE-COST.** qti-pie asks that compiling the law model and building its Qti schema value cost less.
  No profile at main names where the time goes yet.
- **DETERMINED-SITES-SHAPES.** `analysis/isolation/borrows.ts` `determinedSites` chooses the UNIONs two fields share
  together and each field's own within it, so a read's work is the shared choices times the sum of each field's own;
  three shapes still enumerate a product, each a compile that grows exponentially, none drawn by a test or held by a
  consumer: a class of many UNIONs one field alone holds at distinct rows (its own choices are their arms' product), many
  UNIONs each shared by two fields (the shared choices are their product), and fields held at some choices and not
  others (`heldPatterns` doubles on each). Fix: a field's value over a class's own UNIONs as the least of each member's
  values (equalValues' order) taken member by member, the shared UNIONs split into the components the fields they bind
  join and only those a determined key's fields reach, and the held sets ranked by the key each determines, then
  `test/unit/analysis/isolation/determined-sites.test.ts` drawing each shape with its growth bound.

### Coarser locks

- **KEYED-SET-PRECISION.** A put moving a member of two counted families of one owner borrows the owner's unit
  exclusively at each written row's group in both families: four over-locked keys (old and new group of each).
  Sound for the SQL emitted, since the merged member UPDATE (`write/family/removals.ts` `mergedWrite`) writes every
  family's `__index_*`/`__next_*` columns at every row any source reaches. Where: `analysis/isolation/borrows.ts`
  `groupPlaces`. Witness of today's keys: `test/unit/program/isolation/family-moves.test.ts`, the two-families
  property. Fix in three layers: (1) `mergedWrite` sets each column keep-unless-reached by its own cell's sources,
  linearly, e.g. `CASE WHEN (pk, group) IN (SELECT <arm key, arm group> FROM <arms>) THEN a2.c ELSE t2.c END` (a hashed
  subplan; a correlated COALESCE over a CTE is quadratic); (2) a keyed form in `program/isolation/extract.ts` whose `at`
  admits stored bindings; (3) `groupPlaces` keys each family's place by the sets that are not other families' kept
  columns. Re-aim the family-moves oracle and its kills to assert the four keys absent.
- **SIBLING-RESIDUAL-PRECISION.** `analysis/isolation/borrows.ts` `keyAt` keys a site's UNIONs through `keyUnder`,
  memoized by (choice, spent, level). Under an arm that a lookup keys, a later sibling UNION the arm does not reach is
  never split, so where one of its arms finds a lookup under fewer held lookups the site keeps the lookup at the arm's
  choice: sound, possibly borrowing a unit it need not. No witness of a difference is known (an exhaustive keying agreed
  on all 1,038 keyings of the fill-order put that motivated `keyUnder`). Splitting those UNIONs restores the product
  across siblings the restriction removed: 1,006,499 choices in 210 s against 17,178 in 3 s on that put.
- **KEYIN-PROVABLE-BOUND.** `keyUnder` has no proven bound on its calls. The bound Π_f(1 + arms_f) is asserted only on
  the hand-built nested box of `test/unit/analysis/isolation/arm-keys.test.ts`. Over the fill order's three puts
  (1,353 keyings) 72 exceed their Π, worst 4.04x, mostly keyings that end missing: a missing subtree is keyed again
  under each level a choice meets it at. Per put the sums hold with room (17,178 calls against Σ Π 323,246). Idea: key
  a missed (choice, spent) once across levels, or derive the level from the choice so the memo key is (choice, spent),
  then bound the calls by the assignments of each field's UNION tree.
- **LOCK-TOAST-EXACT.** `deploy/locks/demand.ts` counts a table's TOAST relations by what it may hold (`Toast`:
  `none`, `maybe`, `held`). Two places count `maybe` where PostgreSQL's answer is exact. A table of the previous
  installation that dropped a column gets `maybe` for each attribute number past its live columns (`droppedToast`,
  SnapshotHeading `attnums`), since no snapshot record keeps a dropped column's type. A numeric of no precision is
  `maybe` (`builtinStorage` holds every numeric as `modified`, which `storageToast` counts `maybe`), though PostgreSQL
  always gives a table of such a column a TOAST table. Both over-count, never under-count: a drop or rewrite of such a
  table counts two TOAST relations it may not hold, and an ALTER giving it a text column counts two it may not make.
  Fix: record in SnapshotHeading what each table holds of TOAST as the draft leaves it, the asks of the columns it
  drops folded in (the draft knows their types), and seed `droppedToast` from that record; read a numeric of no
  precision as a `varlena` in `builtinColumn`.
- **MIGRATION-ATOMIC-GROUPS.** A migration file is one transaction, so its lock demand is every statement's at once.
  Fix: a migration file is a sequence of atomic groups committed under the fence, so lock demand is bounded by the
  largest group, and generate states each served member's largest admissible input and its lock demand.

### Lawful writes refused

- **GATE-POLICY-LOOKUP.** An insert through a query entry withholds each request a visible stored row holds the key of
  (`write/insert/protocol.ts` buildInsert, the NOT EXISTS over the target at the request's key, since f494bdee; a plain
  INSERT under a unit since f93b55a0), and that probe reads the target under the role's row policy, so the policy's
  reads over the stored row are borrow sites (`program/isolation/extract.ts` Walk #policed): where the entry's rule
  reads another relation at a field of the row (MyNote's Doc at the note's `doc`), the borrow looks the target up at the
  request's key to learn it, a lookup, a shared lock of that relation's unit at the stored row's value and a
  LookupMoved recheck; where the role holds the target only through the entry, the insert is refused at compile,
  OutsideRole (test/unit/write/role-lookups.test.ts, the note inserts under MyNote alone or named); and a pure set's
  put takes Visit's rows lock (test/unit/write/put-admission.test.ts, Tag's put). The cost is accepted (lane
  BORROW-SHARE, main's ruling (B)): reading the gate's policy as a refusal is sound only where an ON CONFLICT DO SELECT
  meets the hidden row at the same key (42501, the key law), not under a plain INSERT, whose 23505 is an
  UnseenOccupant, a transient where every serial order refuses by the key law (Neon s6, BREAKS); and an owner-run gate
  granted to the entry's roles is a payload oracle on rows the policy hides (Neon s2-callable, BREAKS). The design that
  would remove the cost, for a later design round: an owner-run gate gated on the entry's filter over its own
  arguments, `CASE WHEN <filter>(args) THEN EXISTS (<the stored row at the key equal at every field>) ELSE false END`,
  SECURITY DEFINER with its search_path set on the function, which reads the other relation at the request's own
  fields alone and so reveals nothing a hidden row holds, since a row equal to an in-entry request is in the entry.
  Raw Neon answers: ~/.cache/grizzle/research/BORROW-SHARE (s2-callable, s5a-hidden-repeat, s5b-doc-race,
  s6-unique-probe, SUMMARY.md).

- **NARROWED-COPY-WRITER.** A role that writes a family's member through a filtered entry of its own and updates the
  member's owner, whose update rewrites the member's copies of it (`physical/ddl/roles.ts` copyGrants), holds one policy
  on the member, its entry's (tableWriters keeps an entry's writer alone), so the copy write misses the members the
  filter leaves out and the member's containment refuses the owner's update at COMMIT wherever one lies outside it.
  Lawful where the owner's own filter implies the member's along the family's axis (owner and members filtered alike),
  which the role's policies then admit whole. Fix: decide it at compile, as `addRole`'s owner holds decide an owner
  entry against its families' filters (`covers`): a role whose owner writer's filter does not cover its member writer's
  along the copied axis is refused, naming the role, both entries and the member, counting copy UPDATEs `copyGrants`
  leaves out as already held by the entry, and a held owner's own writer (holdMembership) never taken for an entry.
  Reached by no consumer (research/neon-cutover/mig-roles-ddl/consumers-own-3.md).
- **CALL-KEYED-NESTING.** A nested insert (an owner whose rows nest members) whose owner's primary key is wholly the
  call's one value, every key field computed by `insertAllComputed` or a key generation over computed fields alone, dies
  at `write/family/nesting.ts` keyedOf, which keys the call's owner rows by the key beyond its stamped fields and holds
  that nonempty (NestingData `primary`), a defect where one owner a call is lawful and two are two facts of one key.
  Fix: an empty rest is a key every row of the call shares, the owner rows at most one fact. Reached by no consumer;
  test/unit/write/computed-key-generation's box leaves the case out, naming this item.
- **KEYGEN-OVER-COMPUTED-AND-STATED.** A key generation reading a field `insertAllComputed` computes beside a field the
  rows state is refused as `UnsupportedOperation` where the write compiles (`write/frontend/compile.ts`
  strataComputed): it is neither the host's, which fills a key generation from a row's fields before any key is
  compared, nor the call's one value. Fix on a consumer's ask: the statement fills it after the call's record stamps its
  computed reads (`write/insert/stamp.ts` stampedInput), the host comparing the key at its stated reads.
- **RESOLVE-REFERENCE-NFC.** `Text.resolveReference` is proved in NFC only where its operands' code points are all
  stable starters: RFC 3986 resolution cuts and joins at `/`, `?`, `#` and `:`, each a boundary before and after, so it
  likely keeps any text in NFC, but no proof says so yet, and a generated resolution of any text is refused as
  `notNfc` (test/unit/physical/library.test.ts resolves printable ASCII meanwhile).
- **GENERATED-NFC-CLOSED-ROWS.** A generated text's proof (`check/nfc.ts`) shapes a closed relation's payload read
  (C.at) by its field's type, never by the rows the relation holds, so a join before or after a closed text whose type
  admits combining marks is refused as `notNfc` though every row it holds joins at a boundary. No consumer generation
  is refused. Fix: C.at shaped by its column's rows.
- **ACCUMULATED-TEXT-NFC.** A text a write computes that no generation proof covers, an accumulated concat fold's
  running text (qti-pie's `piecesWas` and `piecesAfter`), a call's computed field or a query's head copied into a
  stored field, is refused as `textNotNfc` at the write where it is in no NFC (R3-UTF8-3's CHECK and
  `runtime/write/fill.ts` storedComputed), never proved at compile. A concat fold whose every step joins at a boundary
  (each piece but the first opening with white space) could be proved as a generation is.
- **CORRELATED-MARK.** An existence read as a value, `r.exists` or `r.not` inside a filter's `r.or`, under its `Logic.not`
  or in a head term, is a mark join (`ir/rel.ts` MarkJoin), whose right side reads nothing of the rule's region but the
  columns its bindings correlate (SemiJoinRight), so one whose source reads the region beyond them is refused there:
  an import whose bind map reads it, or a call, a split or a series over its values, as `r.not(r.rest(text, prefix),
  {})` over a region text. The same `r.not` as a conjunct of the filter is an AntiJoin, whose right side may read the
  region (`check/checker.ts` `#relational`), so `absent` stays a node of its own: cut over to `not(exists)`, it would
  refuse those lawful conjuncts. Fix: a correlated (LATERAL) right side for the mark join and the semi-join, read per
  left row, then `absent` as `not(exists)` everywhere, one existence node.
- **READBACK-CROSSING.** A read-back rides the one statement that makes every side it reads whole where the state it
  reads is settled there, and otherwise runs after the last stratum over each side carried there in a session carrier
  the statement making it fills from its RETURNING (`write/schedule/plan.ts` `placeReadBacks`). A side two statements
  make, or one a statement of another stratum nets (one relation in two strata, an owner put's UPDATE and insert
  half), is refused as ReadBackCrossesStatements. Three follow-ups, each on a consumer's ask: a side two statements
  make, carried out of both and netted in the read-back's statement as `runtime/write/net.ts` nets it; a mutable put
  read back on both sides as one `ON CONFLICT DO UPDATE` with `RETURNING old`; and an owner put's added side in one
  statement, its UPDATE and insert half touching disjoint keys. A read-back keyed by its delta's columns certifies
  only once the borrow rules bind a read through a RETURNING column, a carrier's column and a semi-join to its own
  rows; until then such a member's reads at a unit's rows fault for want of the unit's key.
- **ONE-STRATUM-FAMILY-EDITS.** A ChangeSet writes a family's members in one stratum, refused by its type
  (`types/changeset/changeset.ts`, its vocabulary `core/refusals.ts`) and when it compiles
  (`write/frontend/compile.ts` `editingStrata`), and refills only in the first stratum beside every edit
  (`refilledAt`). Every family write is per-stratum SQL (`write/program/compile.ts` `familyProgram`), each planned
  from its own stratum's edits and refills and reading the state its statement finds, and a write no statement draws
  is refused when it compiles (StaleDerivedRead `passed`, `rewritten`, `edits`), so two editing strata and a refill
  after an earlier stratum are believed lawful, unverified. Fix: lift both refusals, the type's and its vocabulary
  entry together, with a property on PostgreSQL drawing two strata that edit one family's members and a refill in a
  later stratum against its model; the refusals' advice (`a ChangeSet of its own`) then becomes ChangeSet.sequence.
- **REFILL-TREE.** A change that reaches a stored tree's values (a node's copy of its parent's, a sibling's
  predecessor copy or fold, a parent's ends or last copy) is refused when it compiles (StaleDerivedRead, cause `tree`;
  `write/frontend/refill.ts` `stratumRefill`). The designed form, in the stratum's removals statement
  (`write/family/removals.ts`): a WITH RECURSIVE walk from each changed tree's root down, one tree level per
  iteration, each iteration redrawing the children of the previous level's nodes as one group with the redraw scans
  the removals statement already builds for an ordered or counted group (`write/family/scan.ts`), the parent's copies
  read from the previous level's rows and the siblings' predecessor copies and folds stepped within the level; then
  one pass grouping the walk's rows by parent for each parent's ends and last copies; then one UPDATE of every node
  whose values change. No node moves, so slots, counts and intervals stay. About 500 to 900 lines with a tree variant
  of the scan; the families swarm's tree kept case and `test/support/families/fill.ts` `writesVerdict`'s `tree` arm
  turn back into refills when it lands.
- **REFILL-CHAINED.** A value that reads what a refill itself changes (an owner's end or last copy, a member's
  predecessor copy or fold plane) is refused when it compiles (StaleDerivedRead, cause `chained`; `stratumRefill`).
  The design, in `write/family/removals.ts` and `write/frontend/refill.ts`, has three parts: (1) riders of riders, the
  removals statement's two rider levels (the edited members, then those riding their redraws) generalized to the
  refill closure's order, each redrawn family's scan the next level's root rows, about 150 lines; (2) a redraw order
  within one relation, so a family whose fold steps a plane another family of the same relation redraws scans that
  redraw's output, not the stored rows, about 150 lines; (3) riders rooted at the removals statement's own recount, an
  owner's ends and last copies as it writes them, read by the owner's own families or carried into another family's
  members, like the additions statement's recount roots, about 200 lines. No recursion: the closure holds no cycle.
  `writesVerdict`'s `chained` arm turns back into refills when it lands.
- **REFILL-EDIT.** A value a member relation's put, delete or append reaches beyond the two the flight refills (a
  re-placed owner's members' copies, and its own family's members' copy of an append's recount) is refused when it
  compiles (StaleDerivedRead, cause `edit`; `write/frontend/refill.ts` `memberWay`). The design: (1) generalized edit
  riders, an edit's root rows its own put-updated rows for a change of its caller fields and its redraw scan for a
  redrawn index or copy, carried along a chain of owner axes to a fold, predecessor or last copy, about 150 to 250
  lines; (2) recount-rooted riders, the additions and removals statements' recounts feeding rider members updated in
  the same statement, about 200 to 300 lines. They are REFILL-CHAINED's parts (1) and (3), so whoever builds one
  builds both, leaving its part (2) apart. Its riders also serve the three ways no statement draws today, each refused
  when it compiles (`stratumRefill`): a plain put whose cascade passes a member its stratum puts or deletes
  (StaleDerivedRead `passed`), a member's write whose refilled member its stratum puts or deletes (`rewritten`), and a
  member two edited relations reach (`edits`). `writesVerdict`'s `edit` arm turns back into refills when they land.
- **WHOLEDEL.** A delete of a relation that owns a family and is no family's member is refused when it compiles where
  a relation nested under it is a member of a family whose owner no delete of the stratum removes
  (`write/frontend/compile.ts` `unitBelow`). That rule does not stop partial groups; the family's owner, predecessor
  and last axes do, at commit, and a stratum that adds a delete naming zero rows of the other owner passes the rule
  today. Under it no program of the platform fixture can delete a WorkspaceLimit: its charges nest CreditDebit, a
  member of CreditGrant.debits too, so setCaps cannot remove the months not given and
  `test/schedules/platform/cap.test.ts` has no arm that removes a month. With the rule at commit, setCaps would
  compile, removing a month without debits whole with its charges, and refusing one with debits at commit on
  grantDebits. It is a specification change (docs/schema.md "Families", and `test/pg/write/whole`'s required feature
  "the delete without the other relation's refused"), and no consumer needs it.

### Refusals that say less than they could

- **OPERAND-ORDER.** A comparison's builder refuses every JavaScript boolean among its operands when it builds the
  call (`scalar/compute/builders.ts` `comparison` and `between`, `booleanLiteral` before `call.operand`) and types the
  operands only at `finishPredicate`, where TypeScript checks a call's arguments in order and reports the first it
  refuses. So `Logic.between(cell.small, 0n, true)` and `Logic.between(cell.small, cell.int, true)` are refused for the
  boolean by the engine and for the lower bound by the types (`test/types/compute/compute.test.ts#compute`, token
  `:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.4.2.0.0.0.0.1.5.0.1.e`,
  red since its generator reached it at b4e5fe29). Fix by construction: the engine types a call's operands in call
  order, each judged whole (its boolean refusal, then its type opposite the term) before the next, so its refusal
  names the first bad argument TypeScript names; the rules' and row checks' `between` (`query/build/terms.ts`,
  `schema/terms.ts`) refuse both bounds' booleans first alike. Moving only the boolean check per operand is not enough:
  a typed term opposite is type-checked only at `finishPredicate`.
- **FAMILY-REMOVALS-UNIQUE-WITNESS.** Every insert probes each unique object it does not arbitrate in its own
  statement, a family's additions and a planner's row insert included (`write/family/statements.ts` `candidateGate`),
  so a stated row meeting one is refused with its key. A family's removals statement does not
  (`write/family/removals.ts`): its re-placing INSERT and its UPDATEs in place of a put's caller fields still raise
  PostgreSQL's 23505, whose witness the host names only where every row holds one value (`runtime/write/witness.ts`
  `uniqueJudgement`), so a put of a member moving a secondary key onto a stored one is refused with an `unreported`
  witness, against docs/errors-and-concurrency.md's witness specification. Fix as `candidateGate` does, with two
  catches: the statement deletes first, so a snapshot probe sees its own deleted rows and must pass over the keys it
  deletes; and an UPDATE's uniqueness is checked row by row, so a swap of two members' values is refused where the
  final state is lawful, as a plain relation's put avoids. No consumer puts a member.
- **ARBITER.** A request that conflicts at two keys beside its arbiter, which a renaming of their fields swaps, is
  refused by one law, chosen in law order, which for keys of one shape is their fields' names: no rule naming one law
  is free of names there. Five places choose so: `write/insert/unique.ts` `probeOrder` (keys of one width and
  predicate keep law order); `runtime/write/normalize.ts` `keyConflictIn` (the host's same-key check tries the keys in
  law order); `write/insert/protocol.ts`'s `every` arbitration (a met row is classed at the first object in law order
  that met it); `write/refusal.ts`'s guard (several arms raise the first by rank, then by DETAIL, whose text holds the
  field names); and `runtime/write/witness.ts` `statedKey` (the first declared key a fact carries whole). Fix: a
  probe's refusal names every object the refused fact conflicts at, a DETAIL of several laws decoded at runtime into
  Refused's laws, and the oracle (`test/support/oracle`) states that set. It changes the SQL every consumer is served.
- **CHECK-THROUGH-ENTRY.** A query entry's write states its slot's facts to the host (`write/frontend/compile.ts`
  ActionInfo `stated`), read into its target by `targetFact`, so a table CHECK or a domain refusing a fact written
  through it is judged on the host, its witness the key the caller wrote in the entry's words. A field the entry fixes
  to a claim is not among them: bind does not hold the Db's claims, so a CHECK that reads such a field is unjudged, and
  a fact whose target key holds one states no key whole and names no witness (`runtime/write/witness.ts` `statedKey`):
  Note(holder, id, score) with a CHECK on score, written through MyNote(id, score) its holder fixed to a claim, names
  an `unreported` witness. Fix: bind fills each claim-fixed field from the Db's claims, as the fill does
  in SQL (neon-r3 dup-witness#2). No production write of qti-pie meets it: its roles write whole entries only
  (pantry's `Author` and `MediaAuthor` by `wholeEntriesOf`, checks' `Loader` its relations), none through a query
  entry.
- **FAMILY-MEMBER-EMPTY-SELECTION.** `select(R, () => Logic.and([]))` as a family member is refused by the types and
  admitted by the engine, which reads the empty conjunction as the relation; and a tree over a selection may print the
  tree's refusal beside the member refusal, since `types/schema/statements.ts` `SideShowsKeyed` reads no selection.
  Apart from both, a primary key over a set is refused as UnrepresentableKey.

### Consumer asks

- **Series sums (metis G-10).** A sum over a derived relation that matches a series is refused as an upkeep
  (`UnsupportedLawFamily`: a series is read only by a unit-local rule). metis asks for a delta form so such a sum is
  stored and upkept, a cast to a natural number grizzle proves (the floor of a never-negative sum), and a public
  numeric term type generic over its origin.
- **LAW-NAME-TYPED (qti-pie Q3).** A law's entry name is a string, so a refusal compared with a name its schema does
  not declare compiles. Fix: type it by the names the schema declares (`law<const N>`, `LawNameOf<S>`), so such a
  comparison fails to compile and qti-pie's `LedgerLawName` goes.
- **PATTERNS-AS-DATA (qti-pie Q8).** A conjunction of patterns held as a closed row's value (`str.patterns`), matched
  as every member's `~` and compiled into the CHECK as each key's patterns ANDed, so pantry's DFA product over XSD
  patterns (about 690 lines, and about 1.2 MB of install SQL for NCName) goes.
- **INSTALLATION-MAP (qti-pie Q10).** `installationMapOf`, a hard cutover of `plannedQueriesOf`, giving an
  installation's tables, keys, functions and laws, and which constraint holds which laws, as data, with served
  explains that plan judge blocks in their own frame; pantry's census, key-copy and merged-axes tests read them from
  the migration's SQL and the statements' predicates today.
- **REFUSAL-PREVIEW (qti-pie Q10).** `refusalPreview(S)`, a ChangeSet's refusals on the host, agreeing with the
  database's.
- **NESTED-RULE-READ.** A derived relation a rule's side reads, whose definition matches or negates a query or derived
  relation that aggregates, orders and takes, attaches, approximates or recurses, or negates one that negates in turn,
  type-checks and is refused only at runtime, UnsupportedLawFamily from `analysis/theory/query.ts`'s Flattener,
  because RuleRead (`types/derived/derived.ts` `RuleReadOf`) reads the definition's own arms and never what they match
  or negate. Fix: `r.match` and `r.not` record in the rule's facts the refusals of the source they read (a derived
  relation's own RuleRead, a query value's arms' refusals, and for `r.not` whether those arms negate, which UnionArm
  would then carry), `find` carries their union into the arm it makes, and ArmRefusal adds them in the engine's words,
  linear in the matches and filters; then the schema agreement's `derivedProbe` (`test/support/agreement/schemas.ts`)
  draws a matched and a negated query that aggregates, and one that negates in turn, as faults.
- **TREE-ROOT-COPY-SOURCE.** A tree root's copy along its owner axis starting from a field of another relation its
  root keys (an included fragment's root reading its Document's context), so pantry derives every fact in the database
  and its host fold goes; wanted only if pantry's schema cutover needs it.
- **PER-PROGRAM-STALE.** Per-program fingerprints in the ledger guard, read by one probe, and overlay logins compiled
  over the committed layout, so a migration stales only the programs whose inputs changed.
- **COPY-UNIT.** `copyUnit`, a unit's copy under a new key, lawful wherever its source is.
- **RULE-ORDINAL.** `r.ordinal(order…)`, a row's 1-based place in its group, lowered to one WindowAgg.
- **DRAWN-RANDOM.** `drawn.random`, a random value the database draws at the write, beside the other `drawn` mints.
- **GENERATE-FILL.** `grizzle generate --fill 'R(field)=<value>'`, recorded in meta.json, so a redraft keeps a fill.
- **COUNT-OF-MATCH.** `r.countOf(R, binding)`, the count of a correlated match, 0 where it matches nothing, stored
  with O(1) upkeep per parent, so a zero-including tally is one rule.
- **COMPILE-SNAPSHOT.** A public `compileSnapshot(login)` on `@bjornpagen/grizzle/compile`, the snapshot.json value
  generate would write for the login's base serving the login, so `compileServed` can compile a level's login offline
  under its own installation. It must be the one composition generate's draft runs
  (`packages/grizzle/src/cli/generate.ts` `plannedLogins`), never a second copy beside
  `test/support/compiled-served.ts` `compiledSnapshot`. Asked by pantry's scan test, which compiles a probe under
  Qti's snapshot and is rightly refused UncoveredRead.
- **INTERRUPT-OUTCOME.** An interrupted call ends only once the server has ended its flight
  (`packages/grizzle/src/adapter/wire/batch.ts` `abandon`), so a read-back after it sees the outcome, unless the
  connection stayed silent through two rounds in a row: then `abandon` destroys it, and a COMMIT the server already
  read can still land after the read-back. The caller cannot tell the two apart, since both exits are the interruption
  alone: Effect's runtime replaces whatever an interrupted fiber's uninterruptible region ends with by its
  interruption. Ask: a settled-or-unknown outcome the caller can read beside the interruption.
- **ORDERED-BIND.** `Query.bind` exists only on a plain query, so an Ordered with attachments cannot be a bound
  import; edullm ports pantry's document scan as a child under its own parent instead.
- **DERIVEDWRITE.** A ChangeSet insert's source is given rows (`r.relation` inputs) or a rule over stored relations
  with no aggregate, arithmetic or ranking term, so a write that computes its rows from state reads them first.
  edullm's Start reads a child's greatest attempt at the test and the test's pools in start order with their variants,
  computes attempt = greatest + 1 (0 with none) and each pool's variant at `attempt mod count(variants)` on the host,
  then inserts Sitting and Served: three round trips, about 120 ms server-side, where one statement is estimated at 40
  to 50 ms. The design: source terms, an aggregate over a correlated match with an empty-match default
  (`coalesce(max(attempt) + 1, 0)`), integer `+` and `mod`, and an ordinal within a group under an order
  (`row_number() OVER (PARTITION BY pool ORDER BY start)`), compiled into one `INSERT … SELECT` per stratum; a
  certificate stating the derived key's read of the relation the write inserts into as an aggregated read of the
  written relation, which either proves it safe through the key arbiter (two concurrent calls derive one key, and the
  arbiter absorbs the second as an exact repeat) or refuses the member; and a read-back of the row the write met
  (`delta.met`), so a double Start's loser lands on the winner's sitting with no read member. With it edullm's Start
  is one apply, its two reads and host rotation gone. Without it, edullm can cache a published test's pools per
  instance (published content is write-once until a wipe, which mints new ids), removing one of the three round trips.
- **GENERIC-RULE-HEADINGS.** A query rule generic over relations of different headings, `<R extends typeof A | typeof
  B>(r: R) => query(S).rule((q) => { const x = v(r, "x"); return q.match(r, x)…find(x) })`, is refused where A and B
  share no heading: `v` infers its heading from R's constraint (`types/query/query.ts` VConstructor, `R &
  HeadedBy<F>`), and `match` its kind, name, heading and key (`types/query/rule.ts` RuleMatch, `types/query/terms.ts`
  SourceShows), so the first relation's heading wins and the rest are refused. It fails closed. Typing the variables
  from R itself does not flow through TypeScript: keyed by `Minted<R["heading"], …>`, `x.f` stays a deferred
  conditional and `eq` refuses a parameter; distributed over R, every reader that walks a head's keys reads `keyof` of
  the conditional as string, so the rule comes back `Query<S, unknown, …>`; a record keyed by `keyof R["heading"]`,
  each field distributed over R, defers field access again. A fix restates every head reader generic-safe (HeadTerms,
  the Carriers constraint on Hc in Query, Ordered, Finished, ArmOf and UnionHeading, attach's parent variables,
  FinishedHead's evidence readers, and match's NoExcess, DeadConstants and Bindings checks), then re-measures every
  type-cost law. It waits for a caller that needs a generic helper `ChangeSet.deleteWhere` cannot express.
- **COMPUTED-NUMERIC-TYPE.** A computed numeric written into a plain numeric field is refused when it compiles but
  admitted by the TypeScript types; a computed-numeric SQL tag in the types would refuse it there too.
- **HOST-JUDGED-PATTERN-LAW.** An application's own XSD pattern is matched by its whole automaton, admitted only
  within `regexDfaLimits` (`packages/text/src/regex/whole.ts` WholeMatcher), but `Xml.isPattern` judges the grammar
  alone, in SQL (`physical/ddl/library.ts` xsdPatternDefinition), which cannot determinize: a row the database admits as
  a pattern may still be refused by the host's matcher, so the refusal stands where the application builds its matcher
  (qti-pie's admission), not at the database boundary. Fix: a host-judged law, the write path judging the admission on
  the host by construction, so the database refuses exactly what the host would.
- **COMPILE-SPACE-QUADRATIC.** `ir/pattern-space.ts` pastCompileSpace, the gate a schema's own pattern passes before
  PostgreSQL compiles it, cuts its alphabet by a refinement whose work is the segments each set holds, quadratic in a
  pattern's distinct classes and charged to no bound: `[^c1][^c2]…[^cN]` takes 4.1 s to refuse at N = 4,000 (16 KB)
  and 47 s at N = 16,000 (64 KB) (N-NUMBERS M8). Only a schema's author writes such a pattern, at compile. Fix: charge
  the partition's segments before it is cut, as the whole matcher's construction does (`packages/text/src/regex/whole.ts`),
  and refuse past the bound.
- **LAZY-MATCHER-SCHEMA-PATTERNS.** The compiler's membership of a schema's own patterns (`packages/text/src/regex/match.ts`
  Matcher) determinizes where texts reach it, a transition costing the configurations its subset holds, up to the
  product of the counts around a state (`nfa.ts` configurationsOf, at most PostgreSQL's compile space for an admitted
  pattern), and its cache holds up to twice that many subsets: `(a{1,100}){1,100}`, whose configurations number 10,205,
  read 2,000 code points in 11.6 s and 1.7 GB (lane MATCHER-DOS). A schema's patterns are its author's, so no
  application value reaches this, but a row evaluated on the host pays it. Fix: the whole automaton within the
  analysis's bounds where the pattern is admitted, as an application's pattern is matched, or counting-set automata.

### Security

- **STAMP-REACH.** Every role that inserts into a relation with a clock or a place holds EXECUTE on its head's stamp,
  `<schema>.__stamp_*` (physical/ddl/roles.ts), a SECURITY DEFINER its served insert calls with key arrays, so a
  role calls it directly at keys of its choosing. It forges nothing: it sets no stamped head, its unstamped heads read as
  none, and its row locks reach no further than the unit's advisory borrow, which every role takes. Its result holds a
  key and its stamp alone (write/insert/stamp.ts stampOutput), never the head's stamper. Two residues stand:
  - a place's stamp is one past its group's greatest place, so a role learns the size of another tenant's group;
  - a call inserts unstamped head rows at any key, without bound.
  The fix is lane F-A1's step 2a. Under it, each program's NOLOGIN writer, through its definer flight function, holds
  the only EXECUTE on the stamps, and no login or theory role holds any. The witness lands with 2a: red at main, green
  there. For a clock scope, a place group and both, a theory role and a login calling a `__stamp_*` directly get 42501,
  and no served call observes another key's stamper or another group's greatest place.

### Open soundness questions (no failing case)

- **STORAGE-TOAST-DRIFT.** The drift check reads a table's storage parameters as one fact, `storage <s>.<t>`
  (pg_class.reloptions of the table, adapter/admission/drift.ts), never its TOAST table's: an immutable relation's
  `toast.autovacuum_freeze_min_age = 0` (physical/ddl/fill.ts frozenAtFirstVacuum) reset outside a migration goes unseen,
  and only that TOAST table's freezing slows. Fix: describe a table's TOAST options in the same fact.
- **CLAIM-UNDEFINED-ABSENT.** The host claims decoder (`adapter/db/claims.ts` nestedClaim, expiryOf) reads a
  payload's own property whose value is `undefined` as absent: `{ act: undefined }` gives the claim object `act` no
  fact, and `{ exp: undefined }` a Db that never expires, where a present field of a claim object holding `undefined`
  is refused (contextFact tests `has` first) and an attested fact's member likewise (attestedFacts). JSON states no
  `undefined`, so only a verify that builds its payload in JavaScript reaches it. Fix: read presence by `has`, so a
  present `undefined` claim object is notAnObject and a present `undefined` `exp` ExpiryRefused, one rule with the
  fields'.
- **CLAIM-EXP-OBJECT.** `context.claim(name, claim, fields)` (`schema/world.ts` contextClaimBuilder) admits any
  claim name, `exp` among them, but the decoder reads the top-level `exp` as the Db's expiry, a number, and a claim
  object as an object, so a context reading its fields from the claim object `exp` holds no fact under any payload
  the decoder admits. Fix: refuse a claim object named by a top-level claim the decoder reads otherwise (`exp`) where
  the context is declared.
- **CONTEXT-FACT-UNDEFINED.** `adapter/db/claims.ts` contextFact answers a context with no fact as `undefined`
  (`Fact | undefined`), a "nothing found" spelled as absence; the decoder's ClaimObject already names `absent`. Fix: a
  tagged result (a fact, or none) that tokenFacts switches on, under the optional-members ratchet.

- **HIDDEN-OCCUPANT-DEFECT** (to verify: it may hide a real defect). A hidden occupant's diagnosis flight
  (`adapter/apply/run.ts:684` hiddenOccupant) classifies the statement refusal it meets with classifyServerError and
  hands the result to `adapter/outcomes/index.ts:451` hiddenOccupantRefusal, which answers undefined for every kind but
  `rejected` (`:457`), so a `defect` classification (a roster domain's 23514 met when the write runs again at READ
  COMMITTED) falls back to the write's own 42501 ExecutionFailure instead of dying, against "a defect stays a defect".
  Found by a Neon review of R3-FAILURES's pub-db landing; no case reaches it yet. Fix: hiddenOccupant dispatches on the
  classification's kind, a defect dying as every other classified defect does.
- **CALL-ERROR-DEAD.** `adapter/live/call-error.ts:733` applyCallError's TransportFailure arm tests
  isServerReport(reason) after isAcquireRefusal, where the reason is ConnectionLost or DriverFailure, never a
  ServerReport: the branch never runs, and the predicate accepts it only because it takes `{ readonly _tag: string }`.
  Found by the same review. Fix: delete the branch and type isServerReport and isInputRefusal by ReadReason |
  ExecutionReason, so the compiler refuses a call on a union that holds no server report.
- **CLASSIFIED-REFUSAL-ARMS.** `adapter/outcomes/index.ts:95` Classified keeps `rejected` and `outside` beside
  `failed`, though ApplyError now holds InvariantRejected and OutsideWorld, so one refusal has two spellings and the
  laws are put in canonical order only when the error is built (run.ts classifiedFailure). No producer makes the second
  spelling. Fix: Classified is `failed` (TransientFailure | ExecutionFailure | InvariantRejected | OutsideWorld) or
  `defect`, classifyServerError builds the refusals, and commitRefusal and hiddenOccupantRefusal read InvariantRejected.
- **HOST-REJECTION-VALUE.** A refusal the host judges as it binds a write travels as a success value
  (`adapter/apply/run.ts:252` boundWrite's `{ kind: "rejected" }`, through encodedInputs `:444`) until hostRejection
  (`:1084`) makes it an InvariantRejected. Fix: boundWrite fails with InvariantRejected itself, deleting HostInputs'
  rejected arm and hostRejection.

- **CLOSED-PATTERN-ADMITTED.** A closed relation's str.pattern values are admitted where the relation is checked
  (`check/closed.ts` payloadPatterns), but its rows keep each as a text literal (`analysis/schema.ts` #cells), so the
  ARE dictionary its constants plan (`physical/ddl/constants.ts` plannedAre) prints each through
  `scalar/regex/admit.ts` closedPayloadAre, which parses the text again and defects where it does not parse, where
  every other print site reads an `AdmittedSpelling` (`ir/pattern.ts`) and parses nothing it could refuse. No case
  reaches the defect: an unadmitted value refuses the relation first. Fix: #cells admits a str.pattern field's value in
  the compile's pattern table and the rows hold its pattern value (`ir/expr.ts` TypedLiteral `pattern`), so the
  dictionary, the host's reads and check/closed.ts read the admission, and closedPayloadAre is matchAre; a change of
  the dictionary's keys or order is shown in the byte-identity diff and named as the canonical change it is.
- **GATE-SOME.** `analysis/isolation/borrows.ts` `gateOf` passes a write after an unowned fact where it reads any one
  gated carrier (`some`). Unreachable today: a fill's rows come from absence only through an ungrouped aggregate's 0,
  an outer join's NULL or a scalar subquery's NULL, and the grammar has none of them. If it ever gains one, the gate
  takes `every` over the carriers the write reads that a fill wrote after the first fact.
- **TAKE-ORDER-COVERS.** A take's or an ordered result's completed order (`ir/rel.ts` CompletedOrder, GroupOrders)
  names its columns but not the key they cover, so whether it is total is derived again wherever it is asked
  (`logical/order.ts` completeOrder, `test/support/oracle/dag-validate.ts` requireTotalOrder), and a rewrite that
  narrows a take's input (the late fetch, `lower/optimize/demand`) keeps a claim the order rests on without knowing which
  one. REWRITE-TAKE-ORDER's red, the late fetch narrowing away the stated column of a stage's key held through another
  of its minimal keys, is fixed where every narrowing keeps each claim its columns still hold (`ir/keys.ts`
  claimsWithin, heldKey); no failing case is left. Fix: a completed order carries its cover (the heading, a declared
  key, or the KeyClaim it completes over), so a narrowing that drops the cover cannot build the take and the validator
  reads the cover instead of searching for one.
- **COPY-BACK-INTO-ROOT.** An owner write whose copy flow reaches a relation that copies back into the owner's own
  relation is an internal compiler error, "copy writes of R whose relations copy back into it"
  (`write/family/copies.ts` `copyWrites`), for every producer of an owner write but the removals: the removals
  statement merges each relation's updates into one write (`write/family/removals.ts` `mergingOf`, `mergedWrite`), the
  copies into the root's own relation among them, while the additions' recount and a put's update write the root and
  only then its copies. No witness yet: two families whose copies carry an owner's field into a member and that
  member's into the owner, written by an insert or a put of the owner. Fix: every producer merges its relation's update
  with the copies into it, as the removals do, so no copy write follows the write of the relation it copies into.
- **DELETE-ENTRY-DOMAIN.** A deletion through a query entry conforms its described sources to the entry fill's
  relation parameter (`write/frontend/compile.ts`, `substitute(entry.fill, entryRowsParam, …)`), which
  `write/frontend/entry.ts` `fillQuery` declares at each head field's own desc, refined. So a value outside a head
  field's domain, read from a wider column, is cast into the domain at the fill and raises its check (23514), where a
  deletion compares its member and such a value matches no fact. The whole and unit paths read a deletion's sources at
  `write/insert/statement.ts` `readHeading` (lane S-WRITE's DELETE-COMPARE-HEADING); this door is the class's last. No
  witness yet: a role's query entry over a target whose head field is a narrow text, and a deletion through it whose
  query reads that field from a wider one. Fix: `fillQuery` takes the action's operation and declares the parameter at
  `readHeading(op, …)`'s types, so a deletion's fill reads its facts as it compares them.
- **REDRAFT-NO-TRANSACTION.** `deploy/ledger/decide.ts` `decideFolder` refuses a redraft whose next file runs outside
  a transaction (`redraftUnverifiable`), but it reads the redraft's file at that ordinal. If the started draft's file
  there ran outside a transaction and the redraft's runs inside one, the ledger cannot tell whether the old one partly
  ran: no row records what the started draft's files were. Fix: the ledger records a begun row before a no-transaction
  file's first statement (or the folder row records which ordinals the started draft ran outside a transaction), and
  `decideFolder` refuses a redraft over any begun but unfinished file. No consumer is exposed: QTI's install resumes
  at a transactional file.
- **KEY-SET-COMPARISONS.** A key stated over a view whose fields map onto exactly a declared key's set merges into
  that key (`laws/model/model.ts` `nativeIdentity`), but ownership (`schema/own.ts` `distinctKeys`) does not refuse it
  as it refuses two declared keys over one set; and `analysis/theory/laws.ts` `keyedWithin` keeps a field-set
  comparison of its own instead of KeyColumnSet. Cleanup, with no failing case.
- **CLOSED-FACT-CARDINALITY.** The engine proves a key from a closed relation's contents, any column whose values are
  distinct across its facts (`logical/props.ts`, `ir/keys.ts` `distinctColumn`), and an attachment's cardinality
  follows from it; the types key a closed relation by its declared key alone and carry none of its facts (a domain
  value like `Cents(1n)` is not in its type), so the attachment agreement lets the types be stricter than the engine
  exactly where a proof reads closed facts. Two ways to make them equal: cardinality proofs use declared keys only
  (the engine admits less, and the types match exactly), or closed relations carry their rows' literal types (the
  types prove more, but domain-typed columns stay out). No consumer needs either; the owner's call.
- **QSET.** A query's IR keeps its sets in the order they were written, so two queries equal but for that order are
  two queries: there is no `Canonical<QueryDesc>`. The decoder door cannot canonicalize at `ir/desc.ts`
  `exprDescShape`, since neither door reorders domain or generated expressions, so imports need bottom-up
  `Canonical<QueryDesc>` admission with a second expression family for non-query positions. The builder, the checker
  over Named and the attach-stage consumers are unwritten.
- **SETFP.** A schema's fingerprint still depends on the written order of three sets: `str.and`'s arguments
  (`text/field.ts` keeps them in order into FieldDesc.patterns), a contained statement's term pairs (the canonicalizer
  in `schema/own.ts` orders a side's selection, never its terms), and and, or and IN nested under cond, when, cast or
  compute, which the canonicalizer leaves as they are. Beside them, hardening only: SchemaDesc relations and
  statements, domain facts, closed slots, login roles, field records (a built description creates columns in declared
  order, a decoded one in name order, under one fingerprint) and role entry lists (nothing digests RoleDesc list
  order).

### Format crossings (core/crossing.ts)

- **CROSSING-PROPERTY.** test/pg/migrate/crossing.test.ts installs its schema (crossing.fixtures.ts: a closed roster, a
  unit, a unit-local stored derived relation with checks, a served query drafting expression indexes) at the roster's
  first pin, 95f9bdfb, by that commit's own command line (test/support/pg/migrate/previous.ts, its tree built once in
  the cache and renamed into place), writes data, crosses by this grizzle's generate, and holds check, migrate, drift,
  the catalog and rows of a fresh install, and a follow-up migration; its kills are generate's crossing, capturesAlone
  and classesFromRanks. Left: (1) the walk: draw the schema from T-MIGRATE-FUZZ2's lawfulWalkDrawGen rather than one
  fixed shape, with data beyond two fixed rows written once (a zero step, negative numerics, boundary rows, updates and
  deletes before the crossing), so each step that rewrites a record is reached and killed: a query entry over a context
  (S-UNIONFENCE's world-union box) for offsetZeroIsBarrier, and an approximate search, a CASE over an operand, a
  variant, a generated column or collation, a foreign key or seal, and several units for the steps no fixed shape
  reaches; (2) the crossed directory replayed from an empty database; (3) logWithoutSides is unobservable
  (CROSSING-EXACT); (4) every crossing is entered only from 95f9bdfb's record, never from a record a later pin wrote
  (crossingFrom past the first `from`), so each step reads only its predecessor's output; (5) the data before the
  crossing is written through this grizzle's plan of the schema, which holds only while the cutover installed the same
  physical layout; (6) the cutover's configuration (crossing.test.ts cutoverConfiguration) restates the harness's live
  configuration and its Effect values in the cutover's shape, rather than plain connection facts built by the cutover
  tree's own Effect; (7) the follow-up is checked only by its commands, with no catalog or rows oracle.
- **CROSSING-EXACT.** A crossed record is trusted as this format's (deploy/snapshot/read.ts crossSnapshot), so a member
  the current type lacks passes: logWithoutSides restated `unchanged` leaves CreateJudgeLog's old `sides` in the record
  and nothing notices (the crossing property passes). Main's ruling: the record's decode is exact, an unknown member
  refused with its path named, so a missing step fails the crossing at decode; every crossing step and committed
  fixture it breaks is the same latent tolerance. It needs a runtime layout of the snapshot's type (with
  CROSSING-TYPED-LAYOUTS), which no reader holds today.
- **CROSSING-TYPED-LAYOUTS.** A step maps an old record's JSON, and the crossed record is trusted as this format's
  (deploy/snapshot/read.ts crossSnapshot): no type states the old layout. Neon (research/agent-raw/c-format/design):
  a layout type per crossed format, held to its `from` by record-shape, and steps typed from one to the next.
- **CROSSING-LEDGER-ABI.** A change to the ledger's tables or columns the runner reads or writes (deploy/ledger) cannot
  ride the crossing's ordinary folder: the runner writes the old ledger before and during that folder. None is in
  flight (dca4d587's `started` predates 95f9bdfb). Such a change needs its own crossing step before it lands.
- **CROSSING-CODEC.** An old pair's seal is checked under its format's domain by this grizzle's canonical writer
  (core/fingerprint.ts snapshotSealAt): a change of the canonical text or its revivers must step the seal too.

## 2. Test-suite cost with known causes

- **PRIVILEGES-CASE-COST.** `test/pg/world-model/privileges.test.ts#privilegesTamperMigrated` takes about 0.83 s of
  CPU per case with seats (1,547 cases, 1,287 s, measured by phase over a fuzz run; 2.05 s before them), where a small
  world's migrate and a few statements should take tens to hundreds of milliseconds. By phase: the drive 718 s, of it
  the real migrate's draft (`test/support/worlds/execute/index.ts` `migrate`, `draftNext`) 270 s over 985 migrates,
  its run 124 s and each landed version's plan (`versionPlanOf`) 94 s; the install's apply 303 s; taking or making a
  seat 196 s; staging 9 s. Keyed by identity (seat, snapshot object, target spec, step), the migrate's drafts recur
  in under 3% of a worker's migrates (59 drafts, 58 distinct), since the drawn target specs and the snapshots reached
  are fresh objects; keyed by structure (canonical JSON of target and snapshot), 70 drafts are 42 distinct, so a
  structural key would save about 40% of the draft, some 8% of a case. The rest needs a cheaper draft: `draftNext`
  runs a whole configured compile and generate (install-migrate.ts `generatedDrafting`) for each migrate, the served
  workload included. Plan: (1) a canonical structural key for InstallSpec and DeploySnapshot (RegExp matchers and
  bigints spelled), checked equal to identity where both hold; (2) the draft and versionPlanOf cached by it per seat;
  (3) the remaining compile cost per migrate profiled against its bound. The property overruns its 60 s CPU guard
  under load: `test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:1da6916.11:~rtxvgf6.0`.
- **DRAFT-KEY-CASE-COST.** `test/unit/cli/draft-key.test.ts`'s twins property runs about 280 cases (its own stopping
  rule's), each three bin runs in processes of their own: 3.7 s of CPU a case, 1,047 s in all. A `grizzle draft-key`
  run is 0.75 s of CPU, 0.5 s of it Node's ESM loader resolving (0.3 s: package.json scope lookups and stats) and
  compiling the roughly 107 modules the configuration's import loads (`cli/main.ts` `configAt`), where hashing the
  roster's inputs should take tens of milliseconds. The traced `grizzle generate` is 1.36 s and loads about 1,000
  modules. 0.3 s of that is the read trace's probe, one call-site capture for each of the roughly 6,900 times Node's
  loader reads WATCH_REPORT_DEPENDENCIES (twice per module job, 20 to 60 frames deep). Options: a configuration
  import that loads fewer modules, and a probe that records a reading whose first frame is Node's own by its variable
  alone with one shallow capture, since the twins check reads such a reading's module only to word a refusal.
- **Laws situation vocabulary.** The education suites note every role's situations; a vocabulary of the suite's own
  focus roles, with roleless actions (migrate, tamper, drift, direct SQL) noted as `<kind> <outcome>`, measured at
  school-admin 767 cases / 346 CPU-s (from 7,299 / 1,959), importer 919 / 539 (from 6,957 / 3,512) and analyst
  574 / 401 (from 3,216 / 3,005). Blocked on the teacher suite: with the narrower notes no witness reaches "teacher
  write accepted" (about 1% of the teacher's applies are accepted, and the steered phase keeps seeds only on new notes).
  Options: block-coverage guidance (the testing library's `guide: { blocks }`), a larger teacher budget, or a lead aimed
  at one valid teacher write.
- **ORACLE-RUN-ROUND-TRIPS.** `test/support/oracle/runner.ts` keeps RunOptions' `fresh` schema kind and
  `defaultRunOptions`, which a primitive running several judged sides over one install (none exists yet) would delete
  with its callers' spreads; and the query oracle pipelines neither `captureRows`' describe and capture pair
  (`test/support/oracle/install/capture.ts`) nor `explainStatements`' round trip per statement
  (`test/pg/oracle/optimized/support.ts`).
- **PAGE-COMPILE-FOLD.** `test/unit/page/compile.test.ts` holds the page compiler's refusal of a bounded heterogeneous
  union, which folds into `test/unit/page/total.test.ts`, and the file goes.
- **CLOSURE-KEY-CEILING (measured, not a task).** A closure-keyed gate re-judges, per landing, a mean 42.2% of the
  1,767 test modules over the 554 landings of 2026-12-10 (p50 62%, p90 85%; the runner's own walk, toolchain
  runner/closure.ts walkOf, against LAND-AFFECTED's landed files). Splitting hubs cannot move it much: with all ten
  most-loaded hubs (core/format.ts, sql/print.ts, core/causes.ts, sql/ast.ts, core/crossing.ts, plan/runtime.ts,
  check/checker.ts, core/errors.ts, sql/bind.ts, ir/desc.ts) loaded by no test, it is 40.5%; with every engine facade
  (plan/*.ts, index.ts) deleted and each importer loading the defining modules, 41.3%. The format split (cc94c104,
  core/format-version.ts) took it from 43.1% to 42.2%. The cause is the tests, not the hubs: the median test module
  loads 653 of the engine's 731 modules, so an edit anywhere in the compiler pipeline re-judges the roughly 1,100
  modules that compile a schema. Only a key finer than a file closure goes below about 40%, and executed-function keys
  measured equal to closure keys (hub top-level edits dominate). The scripts (closures, graph walk, share and
  what-if simulations) are under ~/.cache/grizzle/research/hub-fanin/.
- **WORLD-STATE-READ-CONNECTION.** The world-model suites' state check opens a superuser connection per step
  (`test/support/substrate/substrate.ts` `asSuperuserRead`), where one read connection per realization, its reads
  pipelined, would do.

## 3. Test gaps

### Surviving kills

- **REVERSE-RUN-WITNESS.** `laws/model/plan.ts` plannedReverse's B-tree over the longest leading bounded run that fits,
  else a hash index (`btreeRun`, `createdDatum`), has no witness: test/unit/laws/model/reverse-index.test.ts drew it
  over containments into closed targets, which plan no reverse index since ReverseProbe, and a containment into a target
  a write changes is judged by its probes unless a pred term or a coverage keeps its foreign key. Witness: the property
  over a pred term's containment into a mutable target, its referencing columns drawn as before.
- **BYTES-HALF-KILL.** `scalar/regex/inclusion.ts` bytesHalf's measure of the inner language's longest member within its
  bound (bytesWithin) has no witness in `test/unit/compute/transformed-guard.test.ts`'s byte cast property: comparing
  the operand's bound in its place survives, since a text's type now carries the longest member within its bound
  wherever the analysis builds the cut's automaton (`text/refinement.ts` withinBytes), so the bound is the measure there,
  and a cast whose operand's bound passes the target's is refuted either way. The measure differs only for a bound at or
  past regexDfaMaxStates bytes, whose cut the analysis states by `octet_length` alone, over a language whose longest
  member within that bound is shorter than it. Witness: such an operand cast into the longest member's bytes, or the
  measure goes and bytesHalf reads the bound.
- **STANDING-KILLS.** Both kills of `test/pg/write/standing-reads/standing-reads.test.ts` survive:
  `lower/conservative/semi-join/exists.ts` ("A right side read per left row is lowered where it stands") and
  `lower/optimize/cte-policy/index.ts` ("A right side no value of the statement restricts is tested as a set").
- **BOUND-CLASSES-KILLS.** Two of six kills of `test/unit/program/isolation/bound-classes.test.ts` survive: dropping
  `enclosingBinding` after `carriedBinding`, and `namedAfter` returning `scope`. With either, the UNION arm carries R's
  stored `id`, and `statementFacts`' held fixpoint resolves it to R's read bound by the walk's scope, so W's id is bound
  either way. Needs an arm whose R read is not itself bound at the same column, or the kills name a path the fixpoint
  subsumes and the code goes.
- **ATROW-SUBLINK-KILL.** `lower/optimize/cte-policy/index.ts`'s guard that a row's values reach an existence test's
  right side only where it is no semi-join its right side drives, no test at the left side's keys and one that holds
  at a row (`rightAtLeft`, `holdsAtRow`) has no witness: its kill in `test/pg/oracle/optimized/per-evaluation.test.ts`
  read a region holding a key set's two CTEs inside the EXISTS, and a region lowered inside a sub-link now holds no
  key set (lower/shapes/region heldChain `atRowsBefore`); ten minutes of per-evaluation fuzz under the mutation found
  no red. Witness: a right side holding a CTE of its own at the left row (a share read twice), or the guard goes.
- **HELDBY-KILL.** `write/frontend/compile.ts`'s owner-copy need (`heldBy(f.owner, to)`) has no witness: a fill-order
  case whose members copy an owner's generated column in the stratum that inserts the owner, orderable only by reading
  the generation's inputs from the owner's input rows.
- **COPY-ORDER-KILL.** `write/family/copies.ts` `copyOrder`'s order has no witness: reading a copy flow's relations
  in the flow's order, not each after every relation whose copies into it feed a column its own hops carry (`feeds`),
  passes every kept case, `test/pg/write/fill-order/fill-order.test.ts`'s `:-:f` (a put of R0 whose hop into R2 comes
  before its hop into R1 and R1's into R2) among them, where the flow's order already reads each relation after the
  copies that feed its own hops. Witness: a flow that reaches a relation before another relation whose copy into it
  feeds a copy it carries on, R0 copying into R2 before R1 and R1 into R2 a column R2 copies into R3. Plan: apply the
  mutation, fuzz the fill-order properties for a failing case, keep its token.

### Unclassified reds

- **SERVING-JOIN-ORDER.** A run of test/pg/physical/serving.test.ts at main c3076532 failed with "the served read
  read0, statement 1: PostgreSQL planned JOIN_ORDER("PG_STAT_GET_FUNCTION_SELF_TIME"@r1 r3@r1) at a level grizzle did
  not name" and a NESTED_LOOP_MATERIALIZE(r3@r1) line of the same kind (Law 1), no token kept. The upper-case name is a
  whole view's alias (sql/naming.ts wholeViewAlias), its table a dictionary name of a catalog function in the
  installation's own schema, which shadows nothing. Five runs of the file at main 70bdda16 (four seeds) and c3076532 did
  not reproduce it.
- **SERVING-RANGE-JOIN-FILTER.** `test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded`
  has been falsified on a Nested Loop that filters `v1.range_40 = r6.c9` after joining: two rules over one relation at
  two `fixed0` values and an empty closed copy, sharing a range4 variable, each a count, ordered, take 1, paged by 1.
  Either the advice omits an index over the range column for an equality join (ENGINE) or the oracle demands an index
  condition for a join with an empty closed relation (FIXTURE). Recheck at main first: the serving population has since
  been sized per read.
- **PUT-SPLIT-WITNESS.** `test/pg/write/oracle/oracle.test.ts#writeOracle` is red at main 766b33b4, found by lane
  S-WRITE's fuzz and shrunk: `mutable G1R1(a: int4, b: bool, c: int4) key [a, c] key(a, b)` with the partial
  key `key(on(select(G1R1, b), a))`, the stored fact `{ a: 3, b: true, c: 3 }`, one stratum of `put G1R1 param $rp0`
  and `delete G1R1 scoped where a = $p1 and key not in $rp0`, `rp0` `[{ a: 3, b: true, c: 1 }, { a: 3, b: true, c: 0 }]`
  and `p1` 3; the put targets `uniqueSplit` (its candidate key). Both realizations refuse it naming
  `__g_1_r_1_key_a_b…`, key(a, b), with the witness `G1R1 { a: 3 }`, which is the partial key's, and the oracle, which
  expects either key's refusal, finds "the witness key G1R1 { a: 3 } is not G1R1(a, b)". The refusal pairs one key's
  constraint with another key's witness, which reads as the engine's (ENGINE); not traced.

### Harness

- **LAW2-OPCLASS.** test/support/advice.ts Law 2 reports every comparison a Join Filter states between two relations'
  columns (comparisonsIn), whatever its operator, and heldOperator holds a hand list of operators no commutator serves
  (`uncommuted`). Derived from operator-class facts instead, it reports a conjunct exactly where an index of the inner
  read could hold it: the operator, or its commutator with the inner column first, a search member (pg_amop
  `amoppurpose = 's'`) of an opfamily of an access method the installation creates, whose opclass takes the inner
  column's type; `= ANY` only under `amsearcharray`, B-tree alone (Neon, ~/.cache/grizzle/neon-raw/SERVING-ADVICE/
  design-1/split-q2b). EXPLAIN's text carries no operator OID and no types, so the check needs the bound statement's
  typed conjuncts or a catalog lookup by the scans' relations. Under that rule `<>` of two int2 columns is still reported
  (btree_gist's strategy 6), as NOT-EQUAL-PROBE owes it, and `range @> x` with x the inner scalar is not.
- **STEPS-ONLINE.** `test/schedules/migrate/uninstall.fixtures.ts` enumerates every interleaving of a migrate and an
  uninstall from a hand-kept count of each command's steps (`stepsOf`), a step being one gated MigrationSession call;
  a new flight of the migrate (sizesUnknown, f733d792) failed every case until the count was restated. The count is no
  plan's: one transaction per drafted file, three for the drift check, and the sign-in, orphan and replication
  flights by the targets' shape. Fix: exhaust the race's choices online, drawing whose step runs only where both wait
  (an effectful backtracking exhaust in the toolchain's property runner), so the box is every reachable interleaving
  with no count to keep; each command's step count held to an unraced run of it, measured once as the property's
  need; one combinator wrapping every MigrationSession call, which both the gate and the count read; and a kill that
  releases the apply lock before sizesUnknown, which only an interleaving after the migrate's tenth step reaches.
  `race`'s `decisions[next] ?? 0` fallback goes with it.
- **OFFLINE-LOCKS.** `test/support/worlds/execute/offline.ts` is a second compile path: it judges no borrow fault and
  does no regrouping, and it compiles some inserts generate refuses (an arbitration lookup of an immutable target whose
  law key leaves out its unit's key). No suite reaches the gap, since the worlds model follows generate. Fix: compile
  offline through the served compiler over generate's plan; `test/unit/write/entry-box` and `entry-owner` move with it.
- **Alone replays share a width-1 member.** Two failing properties of one run judged alone at once both take place 0
  of width 1 and share its member, sized for one worker. Contention can only fail or slow a case, so a misjudgment
  needs an alone replay to fail as another kind. If ever seen: a run-wide semaphore around the alone pool.
- **SEAL-LADDER-TWICE.** The worlds model's borrow rules are a second implementation of the engine's
  (`test/support/worlds/model/session/writes.ts` `readHold` against `analysis/isolation/borrows.ts` `factSeal` and
  `keyOf`). Both take the same ladder in the same order: unwritten, a point, a containment's seal, then the read's own
  key, a lookup of its own relation at a learned key (`determinedSites` `itself`), and its groups.
  `test/unit/world-model/step.test.ts`'s borrows and seal-shape properties check the model against generate. The
  model leaves out what its bases cannot reach. It has no `determinedSites` through a chain of containments into
  another relation, since it looks up only the read's own relation (`holdWays`). It has no `counted` seal and no family
  places, since its bases declare no family. A base that reaches any of these will judge apart from generate until the
  model learns it. Option: export the ladder's rungs and their order as one table that `factSeal`, `keyOf` and the
  model all read, leaving each rung's test to each side.
  The model's point (`pointAt`) also takes a read that binds a field to a value the call gives, which `factSeal`
  refuses as a point. No base's world tells the two apart: no seal shape binds an input at an immutable relation's
  key, and the refusal's kill survived every test, so the model leaves the refusal out until a world reaches it. A
  seal read of that shape in `sealReads` would witness it.
- **NAME-CLASH.** Two concepts share the name `ServedInput`: `live/program.ts`'s public `ServedInput<X>` and
  `packages/grizzle/src/adapter/served/login.ts`'s login input `{login, owned}`. One needs a name of its own.
- **SERVING-NEEDED-BOOLEAN.** `test/pg/physical/serving`'s needed check can call a needed B-tree unneeded: a generated
  range predicate binding a boolean whose name sorts first, with a range after it planned beside the GiST index it
  creates and nothing reordering that index, under a boolean loaded half and half, since btree_gist splits the boolean
  cleanly. A false red of the suite, never a false claim of the engine. The Shift and Rota kept cases pin the
  mechanism with a skewed boolean.
- **TEST-ONLY-EXPORTS.** Exports only tests read (CompileReasonTag, TransientTag, queryValueDesc, continued), code in
  production that only tests run, fallow's duplicates in test/, @internal tags in tests, and
  `test/unit/physical/domain-dedup.test.ts`'s property named by a plan label (W6.Q10) rather than by what it holds.
- **TEST-LAYOUT.** The tests live in the root's test/; they move into packages/*/test, with their mutate and fallow
  paths and the docs.
- **MUTATE-BASE.** The toolchain's `toolchain-test mutate` judges every mutant of the files it names.
  A `--base <ref>` judging only the mutants on lines changed since `<ref>` would make checking a change mutate what it
  changed; it is the toolchain's to add.
- **FILL-ROW-HANDLE.** `test/support/families/fill.ts` follows a row across a stored instance and its restatement by
  its `id` field (`writtenRows`' byId map, every memberOf owner, `instanceFacts`), and names a tree's root fields by
  its root's id (`rootValuesOf`), so the reinsert suite (`test/pg/write/reinsert`, `test/support/families/again.ts`
  `renamedInPlace`) never renames a tree's root: that states its whole tree again under another root, its nodes' ids
  kept, a second tree PostgreSQL holds beside the stored one, which the model merges into one. A tree's primary key
  holds its drawn start, which shifts with every node added before it, so the key cannot be the handle either. Fix:
  split a model handle from the `id` field through fill.ts and the swarm suites, and draw a root's rename again.
- **ENTRY-42Z01-ORACLE.** The positive path of `packages/grizzle/src/adapter/witness/classify.ts` `ReportedNames`, a
  42Z01 classified as outside-world for an entry the role writes through, has no unit-level oracle, since no test
  installation writes through a query entry.
- **LIMITS-VM-RECORDS.** Two test-oracle limits were measured on another machine and have no record:
  `test/support/power-pairs.ts` `powerWorkLimit` (a count, so the machine moves only its time) and
  `test/support/oracle/evaluate/power.ts` `bigintTriangleDigits` (a crossover of two exact ways). The test tiers' hang
  limit (`test/support/limits.ts` `hangLimit`) is provisional. `flightMaxBytes`' derivation (`core/wire.ts`) cites
  macOS refusing a write past INT_MAX with EINVAL, where Linux caps one write at 0x7ffff000 bytes and writes part of
  it.
- **PG-BUILD-FEATURES.** `scripts/pg/source.sh` names only the features it needs, so meson's auto-detection decides
  the rest per host (here it turns plpython, selinux, systemd and nls on and leaves libxml and uuid off). No test
  reads them (`test/support/kernel/catalog-alphabet.ts` reads only share/postgres.bki); pinning them would make the
  build the same on every host.
- **AIMING-READ-DATA.** The worlds generator's `Aiming.read` (`test/support/worlds/generate/weights.ts`) is a function
  each aim writes. As data, a Reading that is an action's own reads or the calls it reaches, read by one interpreter,
  every suite would share it: the suite's blocks, the education support and its compile test.
- **SHRINK-ITEMS.** The testing library's draw source marks structure for the shrinker by `open` and `close` (an
  array, its elements, a weighted choice). An items primitive takes their place, and both go.
- **AGREEMENT-BY-ROSTER.** The compute, changeset and query agreements pair the engine's refusal prose with the types'
  by prefix, and the checker's binding sites state prose ("a column the selected arms lack", "constants no arm
  delivers"); the agreements should pair refusals by roster.
- **ACTOR-RECORDING-DRIVER.** The schedules' `grizzleActor` (`test/support/schedules/actors.ts`) should learn a Db
  session's backend from a recording driver (BackendKeyData), per layer build. The change owes the lint gate, the
  payroll, queue, derived refreshers and races-tagged-arms suites, and its kill: a recorder recording the first
  session twice fails payroll at its actor.

## 4. Consumers at v1

metis, den and qti-pie are pinned to v1.0.1 with every installation regenerated from scratch. edullm is not: its
`staging` still pins qti-pie from 2026-11-20 (0655c9ee), about 990 qti-pie commits behind, and its own code uses APIs
that grizzle v1 and qti-pie have since removed. The redo, in order:

1. Infrastructure. `packages/qti-pie` gitlink to qti-pie's v1.0.1 commit (ffb90af8), submodules updated recursively.
   `pnpm-workspace.yaml`: add the package `packages/qti-pie/vendor/grizzle/packages/openapi`, add the catalog entries
   qti-pie needs (`@mdn/browser-compat-data`, `mathjax-full`, `mathlive`, `oxc-parser`, `quill`, `quill-delta`,
   `typescript-5.9` as `npm:typescript@5.9.3`), oxfmt to qti-pie's version. `vendor/toolchain` to grizzle's toolchain
   pin (`toolchain-pin:check` requires devtools and testing to match it). `pnpm install` for the lockfile. `turbo.json`:
   a `typecheck` task for each grizzle composite package (grizzle-text, grizzle-engine, grizzle-openapi, grizzle) with
   `dependsOn: ["^typecheck"]`, `outputs: ["types/**"]` and the vendored grizzle `tsconfig.base.json` and
   `tsconfig.json` among its inputs (composite packages typecheck with `-p` against their references' emitted types),
   and `NODE_COMPILE_CACHE` plus `pnpm_config_verify_deps_before_run` in `globalPassThroughEnv`. `package.json`: every
   `turbo run` becomes `toolchain-turbo run` (otherwise the testing workers resolve `packages/qti-pie` as the turbo
   root). After these steps every qti-pie and grizzle package typechecks inside edullm.
2. edullm's own code, about 1,000 type errors across 12 tasks:
   - root `oxlint.config.ts` and `toolchain.config.ts`: the devtools preset exports the types `RestrictedImports` and
     `RestrictedProperty`; rule overrides are `ActiveRules<string>`, so rules oxlint no longer knows must go; `jsPlugin`
     is gone; `toolchain.config.ts` needs `bannedPackages`, and `rejected.rules` changed shape.
   - qti-database (about 480): grizzle removed `Compute`, `pg`, `arm`, `alternatives` and the runtime's
     served and settled forms; pantry's schema is read by property, not index signature; pantry's `keyText`,
     `removeWrite` (author roles only insert) and `db/install.ts` are gone.
   - qti-app (about 275 of its own): `@qti-pie/plate`'s attempt and scoring API is gone (Attempt, attemptOf, begin,
     credit, encode/decode, scoreRecord and the rest); `PostedEntries` is `PostedResponses` from `plate/codec`; plate UI
     props changed (`ItemProps`, `validateResponses` removed, `PciHostFacts` needs `digest`); grizzle handles need
     their `OpenOptions` arguments.
   - learning-commons (about 150): grizzle's `Compute`, the decimal term, `refresh`, `WriteOutcome` and served forms;
     `factsDecoder` is `FactsDecoder`, `bits`/`Bits` are `bit`/`Bit`; the connection config is an Effect; testing/pg's
     `clusterUp` and the `sslRequest` transport are gone.
   - data-infrastructure (about 60), the testing API in sign-in, enrollment, timeback, pipeline and
     retest-loop-analysis (vitest `timeouts` removed, draw generators typed `Steered`, decoders' `runs` removed), and
     chemistry-import (pantry's `keyTextBytes`).
3. Migrations. grizzle v1 refuses edullm's two old-format migration folders,
   `packages/data/qti-database/install/migrations/qti` and `packages/data/learning-commons/migrations/learning_commons`.
   Empty each, run `grizzle generate` for one fresh init, and for each deployed installation (staging, then production)
   run `grizzle uninstall` and `grizzle migrate`. edullm `main` is production and moves only by `pnpm release ship`.

### Typed stored tables: two consumer measures

Typed stored tables (6f012b62) leave two measures that only a consumer's data or commit can give.

- **qti-pie's committed manifest bytes, before and after typed stored tables.** grizzle's figures were dumped from
  qti-pie 5fa6c9af; qti-pie measured 1,265,703 B and 10,415,872 B at grizzle 78ed34da on a commit grizzle's mirror
  does not hold. Given that qti-pie sha `<Q>`, grizzle dumps both sides from it (pantry's
  `packages/pantry/migrations/qti/manifest.json`, ledger's `packages/ledger/work/result-migrations/qti/manifest.json`):

  ```
  scripts/consumer-dump.sh side base c3076532 <workdir> <Q>
  scripts/consumer-dump.sh clone base new 6f012b62 <workdir>
  scripts/consumer-dump.sh generate base <workdir>
  scripts/consumer-dump.sh generate new <workdir>
  scripts/consumer-dump.sh diff <workdir>
  ```

- **The storedByColumns crossing's refill window on loaded data (QTI-service, timeback_trial).** The crossing drops,
  recreates typed and refills every stored table, each by its own fill, so its window is about a fresh migrate's
  `structure.stored` phase on the same data. A read-safe timing of exactly those fills: generate the timeback config
  afresh at grizzle 6f012b62 (its migrations folder emptied) in a scratch copy, `FOLDER` its new first folder, then

  ```
  awk 'BEGIN{RS="";n=0}
  /^CREATE TABLE "[^"]+"\."__stored_[a-z0-9]+" \(/{match($0,/"[^"]+"\."__stored_[a-z0-9]+"/);t=substr($0,RSTART,RLENGTH);n++;tmp[t]="fill_" n;sub(/^CREATE TABLE "[^"]+"\."__stored_[a-z0-9]+"/,"CREATE TEMP TABLE \"" tmp[t] "\"");print $0 "\n";next}
  /^INSERT INTO "[^"]+"\."__stored_[a-z0-9]+" \(/{match($0,/"[^"]+"\."__stored_[a-z0-9]+"/);t=substr($0,RSTART,RLENGTH);if(t in tmp){sub(/^INSERT INTO "[^"]+"\."__stored_[a-z0-9]+"/,"INSERT INTO pg_temp.\"" tmp[t] "\"");print "\\echo " t;print $0 "\n"}}' "$FOLDER/02-structure.sql" > fills.sql
  { printf 'BEGIN;\n\\timing on\n'; cat fills.sql; printf 'ROLLBACK;\n'; } | psql "$TIMEBACK_TRIAL_URL" -v ON_ERROR_STOP=1 > refill-timing.txt 2>&1
  ```

  It fills session temp tables of the declared types from the live sources under ACCESS SHARE, in one transaction
  ending in ROLLBACK; `refill-timing.txt` holds each stored table's `INSERT 0 <rows>` and `Time: <ms>`, whose sum is
  the window. A failed CREATE TEMP TABLE means the installed schema is not the one generated: regenerate at the
  installed version. A 23514 on an INSERT is a derived value outside its declared domain, which the crossing would hit
  too: a grizzle bug, to be reported with the table's name.

## 5. Upstream patches

Each folder under upstream/ holds a patch or a report for another project, with its evidence and notes. The owner
files each by hand; nothing in a folder has been sent.

- **UPSTREAM-AUDIT.** Every folder's patch is to be brought to maintainer quality before it is filed. Six folders have
  no CHECKLIST.txt: btree-gist-multibyte-penalty, disabled-trigger-hint-flags, generated-update-rebuild, node,
  pg_plan_advice and update-lock-mode-key-columns.
- **V8-END-ANCHOR-ASTRAL.** `upstream/v8-unicode-end-anchor-astral-class`: V8 14.6 (Node 26.13) answers a unicode-mode
  pattern ending in `$` over an astral class wrongly from an unanchored start; V8 fixed it on main (7d259d7c2090,
  issue 571871980). The folder holds a Node backport patch and issue.txt asking nodejs/node to backport it to v26.x.
  Once a Node release carries it (`node repro.js` exits 0), `packages/text/src/regex/print.ts` `toEcma` prints a
  pattern's body as it is, `startsAtStart` is deleted, and the folder goes.
- **SSI-SUMMARIZED-CONFLICT-OUT.** `upstream/ssi-summarized-conflict-out`: PostgreSQL's
  CheckForSerializableConflictOut tests no concurrency before pg_serial, so under a cluster-wide pinned xmin and a
  full SSI pool a SERIALIZABLE transaction that scans dead versions can fail with 40001 with no writer beside it. The
  patch is proven (its isolation spec fails unpatched and passes patched). No grizzle write runs SERIALIZABLE, so
  grizzle no longer meets the path: the owner files it with pgsql-hackers, after the archive and commitfest searches
  its CHECKLIST.txt leaves open, or deletes the folder.
- **NODE-ENCODEINTO.** `upstream/node`: TextEncoder.encodeInto underfills an exactly sized destination for text
  holding U+0400 to U+07FF (nodejs/node#65994, fixed by #65997, unreleased). grizzle no longer calls it:
  `codec/bytea.ts` `textArray` writes each element by grizzle-text's `writeUtf8`. The owner files the report or
  deletes the folder.
- **GENERATED-COLLATION-PLANNING.** `upstream/generated-column-collation-before-planning`: PostgreSQL 19 cannot choose
  a collation for a collatable function its planner folds in a generated column (42P22), a comparison of two texts
  that read no row, or a CASE's arm its folded condition selects, an AND, an OR or a BETWEEN (the AND of its two sides
  its parser builds) deciding it; grizzle folds on the host every subterm the planner folds (`physical/ddl/expr.ts`
  `plannedConstants`).
- **GENERATED-DOMAIN-PARTITION.** `upstream/generated-domain-check-partition-routing`: since 7c87284940 (in 18.0,
  17.5, 16.9, 15.13 and 14.18) an INSERT routed through a partitioned table fails with 42804 where a CHECK, an index
  expression or predicate, or a row security WITH CHECK reads a domain-typed stored generated column. A pgsql-bugs
  report with an unbuilt diff. It blocks partitioning edullm's 9 tables whose laws read such columns; once a release
  grizzle pins carries a fix, they can be partitioned.
- **PLPGSQL-LINENO.** `upstream/plpgsql-lineno-rescan`: PL/pgSQL rescans the source on every location-to-line lookup
  that goes back a line. No release carries the fix; grizzle prints each statement of a block on one line, so no
  lookup of its own goes back but the block's BEGIN (docs/operations.md "PostgreSQL known issues").
- **BTREE-GIST-MULTIBYTE.** `upstream/btree-gist-multibyte-penalty`: btree_gist's fix for multibyte text keys
  (b82d69abf6) is on master only. The folder holds the owner's unfiled text_utf8 placement test for master, and
  b82d69abf6 back-patched with that test for REL_19_STABLE. 19.0 shipped without it, and grizzle's pin, the unpatched
  release, pays it (docs/operations.md "PostgreSQL known issues").
- **GIST-COSTESTIMATE-COLUMN.** `upstream/gist-costestimate-column-position`: a pgsql-hackers reply to BUG #15408, for
  PostgreSQL 20.
- **RELCACHE-PLANNED-CHECK.** `upstream/relcache-planned-check-and-generation`: CHECK and generation expressions
  planned once per relcache entry. No release carries it: grizzle's pin, the unpatched release, pays it for every
  expression left inline, and a row function's call a row for every one installed as a row function
  (docs/operations.md "PostgreSQL known issues").
- **FALLOW-UNION-PROPERTY.** `upstream/fallow-unused-class-member-union-property`: fallow credits no class member
  called through a property of a union-typed value, so .fallowrc.json keeps `use` and `relationUse` among its
  usedClassMembers. File at fallow-rs/fallow, then drop the entries once repro.sh reports Cell.never alone.
- **ARKREGEX-ZWSP.** `upstream/arkregex-zero-width-space-marker`: ArkRegex reads a literal U+200B in a pattern as its
  own error or anchor marker, so grizzle's scan writes it as NUL and the host type writes it back
  (`types/fields/source.ts`, `types/fields/regex.ts`). File at arktypeio/arktype, then delete the stand-in once
  repro.sh reports the control alone.
- **FALLOW-MAP-IMPLEMENTS.** No folder yet: fallow reports class members read through a Map of the class as unused
  once the class implements an interface, FamilyEntry's `folds`, `fold` and `axes` (`analysis/theory/families.ts`),
  which the Normalizer reads through its Map of FamilyEntry (`analysis/theory/laws.ts`); dropping the implements
  clause alone does not clear it. A patch to fallow, then .fallowrc.json's usedClassMembers entry scoped to the class
  that implements RiddenFamily goes.
- **EFFECT-FILESYSTEM-RMDIR.** `upstream/effect-filesystem-remove-empty-directory`: Effect's FileSystem.remove refuses
  every directory unless `recursive` is set, so nothing removes a directory only while it is empty, and the CLI
  generator's writer (packages/cli-generator) leaves the empty directories a failed run created. Once FileSystem can,
  the writer removes exactly the directories it created, and only while they are empty.
- **TO-FILE.** The other folders each hold a patch or a report for the owner to file: choose-plan-name,
  disabled-trigger-hint-flags, effect-platform-node-undici-headers-timeout, generated-update-rebuild,
  pg19-overexplain-subplan-lag, pg_plan_advice, tsrs-nonblocking-stdout-drop and update-lock-mode-key-columns. Each
  folder's NOTES.txt says where grizzle meets it.
