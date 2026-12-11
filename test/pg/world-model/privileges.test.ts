import { ReplayToken } from "@bjornpagen/testing/property"
import {
	installs,
	outsideInstalls,
	outsideRequired,
	tamperMigratedRequired
} from "#test/pg/world-model/privileges.fixtures.ts"
import {
	dbSession,
	docsTenantRealities,
	drawnRealities,
	leadsOf,
	noCheck,
	programProperty,
	tamperThenMigrate
} from "#test/support/worlds/drive/suite.ts"

/**
 * Least privilege: a migrate over a tampered catalog either rewrites what was tampered with, ends refusing the drift it
 * leaves, or, where its folder drops or creates again an object the tamper removed, or drops a role the tamper granted a
 * privilege to, stops at that statement with its file rolled back and a report saying the installation may have
 * drifted, for each perturbation kind of the catalog
 * (docs/operations.md "Migrations": the run ends with the drift check): never an `ok` over a catalog that still departs from the
 * domain, a PUBLIC grant or an extra grant among them.
 */
export const privilegesTamperMigrated = programProperty({
	installs,
	focus: ["tamper", "migrate", "open-db", "drift"],
	steps: 4,
	required: tamperMigratedRequired,
	realities: drawnRealities,
	lead: tamperThenMigrate(tamperMigratedRequired),
	check: () => undefined,
	kept: [
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.8.0.1.0.2.0.0.0.1.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"row security enabled by hand on Doc, which the old installation already narrows, then a migration to one that narrows it no more: the migration's DISABLE ROW LEVEL SECURITY leaves Doc as the new installation states it, so the run ends ok, where the model kept the hand change standing and wanted the drift refused (STAMPRC5's red on d9a51ea25; the model's rowSecurityHealed)",
			since: "2026-11-25"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:3ffffff.9:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"row security enabled by hand on Org, which no role's entry narrows, and a migration that leaves it so: the drift check refuses the run, Org's row security the only fact that departs",
			since: "2026-11-25"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:3ffffff.1:2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				'education installed, a catalog tamper, then a migration whose roster AttendanceStatus leaves out "Present": the next installation\'s declared reads of the student\'s Attendance were drawn at "Present", which its own field still listed, and grizzle refused the read as MalformedDescription (STRANGER\'s red on 2978c439; invalid/migrations.ts withMembers)',
			since: "2026-11-30"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.2.0.0.0.0.0.0.7.2.0.2.2.0.0.1.2.2.1.3.3.3.6.0.0.3.2.2.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.2.0.0.0.0.0.1.0.8.0.1.0.1.0.1.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"row security forced by hand on Doc, which the old installation narrows, then a migration whose Structure creates alpha's key probe of viewClaimed again, its SQL body reading Doc: PostgreSQL's SQL validator rewrites the body as the function is created and refuses it under row security off (42501), where the model read no SQL function's body and wanted the drift refused (S-MODEL's red on 5c3bb1b5; compiled.ts statementRowSteps)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.1.6.3.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.b.0.1.0.5.0.2.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"UPDATE granted by hand on Doc's words to member, whose query entry holds UPDATE on Doc's owner alone, then a migration to an installation without member: member's column grant of UPDATE goes, so the migration's REVOKE UPDATE ON TABLE Doc takes every column's grant of it, the hand grant among them, and DROP ROLE member succeeds, so the run ends ok, where the model judged each column's grant apart and wanted the DROP ROLE refused, the migration drifted (S-ISO's red on 7bfb8630; the model's tableRevoked)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.2.0.0.0.0.0.0.8.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.1.2.3.0.0.1.0.0.0.0.aii32.0.17j2b01.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.1.o0lqyf.0.o2xzy7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1n2uw8z"
			),
			reason:
				"a whole entry's view of Doc redefined by hand under editor, then a migration to an installation without editor that keeps the whole view of Doc (alpha holds Doc whole), refused at drift, then a migration to one with no whole view of Doc, whose folder drops it: the run ends ok, where the model read the redefined view again through editor's entry in the installation migrated from, found none and kept the hand change standing (the coordinator's red at main a91b07a2, seed 0x339cde6c case 446; the model's healedBy)",
			since: "2026-12-09"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:0.0.8.2.2.2.0.3.0.1.3.2.2.2.0.3.2.3.2.0.1.1.3.1.1.2.2.0.2.1.2.17cq.1.36.0.9.0.1.0.1.1.1.1bz2.vpx.3.2g.1.5.1.0.0.2r.1.1.1.1.1.0.5p.0.c.1.1.0.1.0.1.14gw.23.0.1107.0.0.1.0.2.0.1.0.1.2.3.0.0.1.2.2.3.2.3.0.0.3.1.1.5.0.3.1.1bccav1.1.n9ii69.1.1f79oqn.1.k3o71h.1.lkj4wn.1.r5tegx.1.1qasuu0.1.1gv2z2x.1.e8pia9.1.1fhw5q2.1.56efec.1.1pdkza7.1.19aa8ej.1.12112ds.1.de87em.1.123q73v.1.fw1r9m.1.b0i81v.1.ps0sjn.1.1riwzqt.1.15m177w.1.8lw089.1.b5f2im.1.hk7mie.1.1hyxz2z.1.17jihq7.1.lhxme6.1.kdrs6p.1.hfmyou.1.1j2v2zd.1.9c4j93.1.1xenx24.1.siky3u.1.17xu8ax.1.yw1zqf.1.1enovu9.1.1xpu26b.1.bx0vwm.1.x2i5an.1.htry8.1.oko78x.1.s9d3yo.1.186mhry.1.nrmf6h.1.qimz7y.1.1nnsil9.1.jqtwoc.1.v1it6.1.odbn0k.1.12ozeom.1.1hib39a.1.1av0f6g.1.d1re4h.1.16xxrz8.1.2905mj.1.tst6ag.1.1nhtis3.1.1ji2qxb.1.gefei7.1.my49in.1.qu1ios.1.g921ib.1.1hsi7wm.1.f1z77w.1.owx9zg.1.1vmmpqk.1.whl6ef.1.12nyjs3.1.1st4zf8.1.1h869uy.1.a321v6.1.2vycl7.1.1wixb2d.1.1qaiq90.1.12ku95h.1.rtnamn.1.43sooz.1.1yphr8j.1.79svpk.1.1joi01q.1.vddt6x.1.1clifax.1.15u1u80.1.9sv03c.1.kvi8m.1.vxeik.1.rnrm6l.1.ns0dfg.1.18llt0h.1.yser1x.1.1ln63ey.1.89ra2t.1.z9bz2h.1.mtevsz.1.sp9jbb.1.6apquv.1.9zr4es.1.1uvfkj3.1.s6oo96.1.q3llq6.1.192vrda.1.1ralj57.1.10lnjeb.1.93xn5j.1.148x239.1.1c0d3cs.1.1j2o5ac.1.5twec8.1.1634bqe.1.2ydlhz.1.146af0b.1.1bumedh.1.1bu3t9l.1.1e304r4.1.p5psll.1.jfrza5.1.1kz1h90.1.1a4xtcs.1.1wwagp9.1.pqu93m.1.cbs501.1.1x7ojut.1.1jql20k.1.s4jl4c.1.7o5bls.1.1n7d56j.1.zlksz9.1.19ckw9a.1.tjp94h.1.tex6zu.1.139xvrq.1.xgyphc.1.146azch.1.q571te.1.z8aw59.1.18qw8nl.1.1mwmgh1.1.1pp1tw6.1.1cr38sv.1.1r2g1oe.1.8ufvsf.1.tv26rz.1.x84vys.1.r5c4u4.1.1qwf6v.1.110cv4.1.v3j4ek.1.qb2jpq.1.z1cey8.1.prf4e4.1.15kwf37.1.1m0z2st.1.1cskzo0.1.bokanv.1.3lz7iq.1.1hxusdm.1.1el7kw1.1.cfxks4.1.1a1snc0.1.mo8bns.1.paw38v"
			),
			reason:
				"two migrations that grow roster Tier by grown2, then grown3, then a Db opened over the stale snapshot, the one before the second: the login's programs, whose Tier holds grown3, compiled under that snapshot's codes, which hold no code for it, and the compile died at the defect \"grown3\" is a live handle of roster Tier (ir/codes.ts codeOf), where the model refuses the open at schema (R2-SCHEMA-A's red on 5caba2e4; adapter/served/compile.ts servedFor)",
			since: "2026-12-09"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.3.0.x5j4jv.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b5772s.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1bl97u.0.0.1.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.19mjvka"
			),
			reason:
				"the login web made SUPERUSER by hand, then grizzle drift with nothing pending: the executor ran it as grizzle migrate's runner (applyOnSession), whose survey refuses a login its identity may not alter at stage credentials, where grizzle drift (driftChecked) runs no file, signs no login in and reports the role attribute as drift, as the model wants (PRIV-TAMPER, R3-UTF8-2's red at 77873a8d; first bad 715632a7; execute/catalog.ts drift)",
			since: "2026-12-10"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:24df664.f:0.1.g.2.1.2.2.1.1.3.3.2.1.2.3.3.2.2.0.3.2.1.3.1.3.3.2.2.0.0.2.h8u.0.1659.1281.3.0.3.0.1r.0.a.0.3.0.f.0.1.f.5.4.1.3.0.0.1.1.0.0.1.2.5l.0.3.1.0.3.2.2.0.1.0.1.1.1.0.3.1.8.6.0.1.8.0.8.1.0.3.0.1.1.1.1.1.g6c.1ef5.3.0.4.0.6m.0.3.6.1.0.0.0.0.1.1.0.0.2.0.13.1.a.0.0.1.1.0.0.0.1.0.a.2.0.1.2.2.0.1.1.0.1.0.0.3.1.7.3s.0.1.2.3.1.0.4.1.0.0.1.1.4mz.1.0.0.0.1.0.0.1.4.8.0.1.0.ll.2.2f.0.0.0.0.0.1.0.0.2.4.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.2.1.5.0.1.1.ood1cd.1.1qq4kz2.1.1f39hf.1.1tmvayk.1.10wckz.1.zfn1e7.1.19euqvp.1.1t658h1.1.8ojggd.1.1p92lan.1.h5217u.1.14yuwje.1.y8q96j.1.1fnrwds.1.nqonjn.1.9rcu5z.1.1jdlqd6.1.phv85p.1.9te6ox.1.1boty0r.1.f3nbr1.1.1fciopw.1.1fm9viz.1.1e48osw.1.1i213ej.1.q0t4vt.1.1jyhal4.1.17ihcp.1.7f6x6x.1.t5ld98.1.sgak6d.1.9yqy49.1.1kd3qc8.1.z5ysbv.1.rs03yb.1.1e8sr0m.1.1p3vong.1.5s918w.1.15w37a7.1.88kue6.1.sgyetd.1.1g7gw67.1.1oe46tv.1.rz139g.1.dwaxt9.1.gfuhxx.1.1iay6jy.1.8gmy45.1.y1r8yb.1.2hqhse.1.foa3ez.1.1rjt9ps.1.1wswptd.1.1do6lxy.1.1pl90ed.1.8fgaod.1.1lpe8a8.1.uvbris.1.1dig4cz.1.lclw37.1.dxc6sg.1.1vy5vuh.1.16j0djx.1.1w7txng.1.1xprjzy.1.jg6r5f.1.1qtjd0k.1.1tjvaid.1.n5yfgn.1.lopc9w.1.1rmskd1.1.n338g0.1.6a2f9z.1.1fcgk7o.1.5kwojj.1.mxfb06.1.juih6w.1.1s79ma4.1.jjv0rx.1.1xb33z1.1.1fv54c9.1.11eroeq.1.s0u715.1.1ep1bkw.1.12qzxyu.1.1pt69km.1.chwsw.1.1hr0k6q.1.1jy4zwe.1.ymbc5m.1.1oat2yb.1.hb2pxj.1.1088qgo.1.1ivdn8b.1.1aijpx8.1.12e0zaf.1.jvit01.1.1rstys7.1.1gju5xu.1.1b3tnkh.1.1ucqugh.1.2ygpf3.1.1yjuiet.1.1yorq2y.1.yvd91m.1.1ebfo9g.1.1org0ai.1.mdnhi.1.1ae40r.1.qjt9y8.1.rj3sxq.1.11xn2fy.1.1i238w6.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"a writable query entry's membership over HTTPRoute and Doc under a Tenant claim, installed as gamma's key probes: the restriction walk held the membership row's VALUES, read twice in the region that reads HTTPRoute at the row's doc, as a MATERIALIZED CTE of that region's query, inside the probe's NOT EXISTS correlated with the probed row, which the structural audit refuses, a CTE derived again for every row the sub-link is read at (F-LOCKCUT's red at 8f926915, first bad e382cdb7). A membership's statement stands in its caller's EXISTS (context.ts rootSublinkDepth), and a query inside a sub-link opens no WITH of its own (context.ts CteHolding)",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/lower/conservative/context.ts",
			original: '\t\tcase "membership":\n\t\t\treturn 1\n',
			replacement: '\t\tcase "membership":\n\t\t\treturn 0\n',
			why: "A membership's statement is lowered as a statement of its own, inside no sub-link (context.ts rootSublinkDepth), so its queries open a WITH where its caller's EXISTS reads them, and gamma's key probe holds the membership row's VALUES in a MATERIALIZED CTE inside its NOT EXISTS correlated with the probed row, which the structural audit refuses"
		},
		{
			file: "test/support/worlds/execute/catalog.ts",
			original:
				'\t\trunFolders(substrate, owner, snapshot, folders, { kind: "runner" }, driftOnSession),\n',
			replacement:
				'\t\trunFolders(substrate, owner, snapshot, folders, { kind: "runner" }, applyOnSession),\n',
			why: "The world's grizzle drift with nothing pending runs grizzle migrate's runner instead (execute/catalog.ts drift), whose survey refuses a login made a superuser by hand at stage credentials, where grizzle drift reports the role attribute as drift; the property fails."
		},
		{
			file: "packages/grizzle/src/adapter/served/compile.ts",
			original:
				"\t\tEngine.map(servedCodebook(served.codes, rostersOf(login.owned.base)), () => served)\n",
			replacement: "\t\tEngine.ok(served)\n",
			why: "A login is served a snapshot's codes whatever rosters its base declares (adapter/served/compile.ts servedFor), so a Db opened over an older release's snapshot, whose roster has grown since, compiles its programs under codes that hold no code for the grown handle, and the compile dies at the defect of ir/codes.ts codeOf, where the open is refused at schema; the property fails."
		},
		{
			file: "test/support/worlds/model/session/catalog.ts",
			original:
				'\t\tcase "trigger-disabled":\n\t\t\treturn t.object !== undefined && rewritten(from, to, t.object)\n\t}\n}\n',
			replacement:
				'\t\tcase "trigger-disabled":\n\t\t\treturn Option.exists(Option.fromUndefinedOr(perturbedObject(from, p)), (o) => rewritten(from, to, o))\n\t}\n}\n',
			why: "The model reads the world object a standing perturbation changed again from each installation it migrates from (model/session/catalog.ts healedBy), so a whole entry's view redefined under a role a migration since dropped is no object of that installation, and a migration whose folder drops the view is wanted to end refusing the drift, where it ends ok; the property fails."
		},
		{
			file: "test/support/worlds/model/session/compiled.ts",
			original:
				'\t\t\treturn s.language === "sql" ? readsOf((t) => t.expr(s.body), relationOf) : []\n',
			replacement: "\t\t\treturn []\n",
			why: "The model reads no SQL function's body as the function is created (model/session/compiled.ts statementRowSteps), so a migration that creates a key probe over a table whose row security was forced by hand is wanted to end refusing the drift, where PostgreSQL's SQL validator refuses the probe's CREATE (42501) in Structure; the property fails."
		},
		{
			file: "packages/grizzle/src/adapter/admission/drift.ts",
			original:
				'\t\t\t\t\t\tC.caseWhen(\n\t\t\t\t\t\t\t[{ when: c.col("relrowsecurity"), result: C.text("enabled") }],\n\t\t\t\t\t\t\tC.text("disabled")\n\t\t\t\t\t\t),\n',
			replacement: '\t\t\t\t\t\tC.text("disabled"),\n',
			why: "The drift check reads no table's relrowsecurity (adapter/admission/drift.ts), so a table's row security enabled or disabled by hand is no fact that departs, and a migrate over it ends ok; the property fails."
		},
		{
			file: "packages/grizzle/src/adapter/migrate/errors.ts",
			original: "\tif (catalogDeparted.has(failure.sqlstate)) {\n",
			replacement: "\tif (catalogDeparted.has(sqlstates.deadlockDetected)) {\n",
			why: "A migration statement over an object the catalog lacks is reported as any failed statement, its fix to edit the file, never that the installation may have drifted, so the operator of a migrate whose folder drops a policy dropped by hand (42704) is never pointed at grizzle drift."
		},
		{
			file: "test/support/worlds/model/rosters.ts",
			original: "\trosterIn(base, closed).members\n",
			replacement:
				"\tstaleCopies.getOrInsertComputed(closed, () => rosterIn(base, closed).members)\nconst staleCopies = new Map<string, Arr.NonEmptyReadonlyArray<string>>()\n",
			why: "A roster's members are read from a copy kept by the roster's name, the first version's, as each field of its handles carried one (model/rosters.ts rosterMembers): after a migration whose AttendanceStatus leaves out \"Present\", the next installation's declared get read of the student's Attendance is drawn at \"Present\", which grizzle refuses as MalformedDescription, and the migration dies realizing the student's reads."
		},
		{
			file: "test/support/worlds/model/session/catalog.ts",
			original:
				"\t(holdsTable(from, role, relation, privilege) && !holdsTable(to, role, relation, privilege)) ||\n\t(heldColumns(from, role, relation, privilege).length > 0 &&\n\t\tcolumnGrantChanged(from, to, role, relation, privilege))\n",
			replacement:
				"\tholdsTable(from, role, relation, privilege) && !holdsTable(to, role, relation, privilege)\n",
			why: "The model's REVOKE of a privilege on a table runs only where the table's privilege goes (model/session/catalog.ts tableRevoked), never where a column grant of it changes, so a column grant made by hand beside a role's column grant of the privilege on other columns is wanted to stop the DROP ROLE of a migration that drops the role, where the migration's REVOKE ON TABLE of the role's column grant takes it and the run ends ok; the property fails."
		}
	]
})

/**
 * Facts outside a role's world: over realities holding facts no entry of the writing role holds (the owner loads them),
 * every write a role makes through its entries meets them as the serial semantics says (docs/access.md "Writing through
 * a role"): a row outside the entry is never deleted, changed or returned, a delete of one does nothing, an insertion or
 * a put at its key is refused by the key's law, and every read-back holds the entry's rows alone. Every statement of a
 * write runs as the writer, who sees and writes every row (physical/ddl/writer.ts), so the entry is the statements' own
 * (write/stored.ts Reach). The model judges each call; each write form grizzle plans (an insertion, an exact deletion,
 * a put's targets held to an entry, a read-back) is a situation, the model's restatement of the plan held to the plan
 * grizzle compiled at every apply (drive/index.ts judged, model/session/forms.ts). The family forms are
 * privileges-families.test.ts's: the model states no family.
 */
export const privilegesOutsideFacts = programProperty({
	installs: outsideInstalls,
	focus: ["open-db", "apply", "read", "close"],
	steps: 10,
	required: outsideRequired,
	realities: docsTenantRealities,
	lead: leadsOf(dbSession(outsideRequired)),
	check: noCheck,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/write/stored.ts",
			original:
				"\treach[tableOf].held.map((c) => c.holds((f) => col(alias, w.names.column(reach.relation, f.name))))\n",
			replacement: "\t[]\n",
			why: "No statement of an action holds the rows it reaches to the entry it writes through (write/stored.ts heldAt): the keeper's delete through BigOpening of an opening of a room of fewer than two seats, outside the entry, deletes it, where for the keeper it does not exist."
		}
	]
})
