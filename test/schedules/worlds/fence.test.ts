import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	caseGen,
	cases,
	fenced,
	type FenceFeature,
	situations
} from "#test/schedules/worlds/fence.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Worlds schedule: the ledger's fence a Db never waits on a migration, which waits only for the transaction in flight.
 *
 * Its pre-conversion budget: runs cases, coverage cases 4 * cases (test/schedules/worlds/fence.test.ts at d8eed1786).
 */
export const worldsScheduleTheLedgersFenceADbNeverWaitsOnAMigrationWhichWaitsOnlyForTheTransactionInFlight =
	property.explore(caseGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<FenceFeature>>,
		check:
			({ substrate }, c: Case<FenceFeature>) =>
			(fc) =>
				Effect.provideServiceEffect(
					Effect.scoped(fenced(fc, c)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "second-implementation",
			name: "the worlds model in the state a running migration leaves, every call answered while the migration waits behind the transaction in flight"
		},
		budget: { floor: Math.ceil(cases / 4), steered: 4 * cases },
		kept: [
			{
				token: ReplayToken(
					"test/schedules/worlds/fence.test.ts#worldsScheduleTheLedgersFenceADbNeverWaitsOnAMigrationWhichWaitsOnlyForTheTransactionInFlight:ff.1:0.1.1.7.1.0.0.2.0.3.0.0.3.1.0.0.0.0.1.1.6.0.1.12fz7ex.1.1plfj56.1.8b11cr.1.1dw8ucp.1.vdtifg.1.1063vja.1.1b26i1f.1.l7at29.1.1coesyq.1.1cj37hp.1.194x3qh.1.5v152x.1.n7cd9d.1.7eb7u0.1.9660dm.1.1wttklc.1.rtpidi.1.1e8we5t.1.11ptp03.1.1m9yd28.1.1wm01ow.1.17fj83t.1.1lh44sd.1.1r49rth.1.12jlmgi.1.5x6klk.1.2stux5.1.1msb7sh.1.1sg3jay.1.1o73z6q.1.1dwx5pd.1.oucdzh.1.1doztyt.1.znod0f.1.dbplry.1.1q5jg6x.1.1dbzon3.1.11n306k.1.1yho397.1.1l4cfqn.1.1x0mkmp.1.d4iebp.1.1wr3d90.1.d5vygt.1.1ky2oeh.1.1j0r94q.1.18ojyhc.1.o6a22j.1.86fyhv.1.pvq7pp.1.1qgwvbi.1.1azui9f.1.t1xa9z.1.1riych5.1.hqfc7u.1.5pxfo7.1.87xo5v.1.1hr3ag0.1.tlnze0.1.1xcdrov.1.y6wdhg.1.pt30ds.1.1vj4o9w.1.1o1uco.1.1iz7jp1.1.4cc86t.1.tbevzl.1.1pl6gzc.1.1u5v8q4.1.1ygd69l.1.1kfbltw.1.7lbqrk.1.cds6yp.1.791py2.1.1ceg3om.1.qcucvx.1.1dlbon1.1.byw638.1.150zv50.1.13sm5o3.1.dglg9t.1.t8iie0.1.12q4lxr.1.h096vf.1.usb8zq.1.12oueag.1.1wnt0s4.1.14g0ivq.1.4y166g.1.18izrcx.1.1w4u3io.1.1inlke7.1.6q2zwq.1.emb0o6.1.6hvsqj.1.1luuzq7.1.k2ic6u.1.6kog6i.1.km4t7v.1.1rif3lt.1.try2s7.1.1i2imbh.1.ifpfhq.1.z88doa.1.cavx02.1.agyukq.1.1pq7z3p.1.73b06t.1.tz2l6o.1.s2pu8g.1.18oqenk.1.17cw4x8.1.fdedtn.1.1k7jchw.1.xexw78.1.1rh6om6.1.1sbeyqd.1.s73xox.1.1lxm85y.1.1n7qzsd.1.4mjxbb.1.33kks0.1.1dwpve.1.1m8uc95.1.1ukjfha.1.1gjwyn4.1.1da2hju.1.1bgbdsw.1.1m6bd79.1.1tyogrq.1.1ffi1k6.1.1o569qd.1.1kkf7fq.1.1kllxl9.1.h1ryz1.1.jifdtn.1.1r7hs7.1.1wa1a4m.1.dr8g9k.1.qf8620.1.1gl3tna.1.yu9h5y.1.1okvkb.1.11dwxik.1.c5d4tg.1.ej99vk.1.ytiho6.1.h4tk92.1.1sbocvs.1.6tmh1j.1.wmleus.1.1rv0taq.1.15vjl65.1.1hssam5.1.nf0u24.1.pqrcwx.1.wp72x8.1.1fceksv.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"the case held its worker's owner, its substrate's admin and observer, its psql writer and four sessions of its pools when its world's stored read asked for a ninth connection, past the worker's guessed budget of 8, a pool at its 4-CPU allowance and two sessions widened by its substrate's two, and the case died ConnectionBudgetExhausted before its schedule ran (main 48c44406; test/support/substrate/connections.ts workerConnections)",
				since: "2026-12-07"
			}
		],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: 'fence: emitted(ledgerLock(schema, "ACCESS SHARE", "nowait")),',
				replacement: 'fence: emitted(ledgerLock(schema, "ACCESS SHARE", "wait")),',
				why: "The fence's ledger lock waits: a Db's transaction queues behind the migration's exclusive lock of the ledger instead of meeting StaleSnapshot migrating at once."
			},
			{
				file: "test/support/substrate/connections.ts",
				original: "\treturn Math.floor(admitted / Math.ceil(workers / members))\n",
				replacement: "\treturn testPoolMax + 2\n",
				why: "A worker's connection budget is guessed again, one pool and two sessions (testPoolMax + 2, the guess the kept case died of before each substrate's sessions widened it), where it is the member's share of what it admits (substrate/connections.ts workerConnections): the kept case holds its worker's owner, its substrate's admin and observer, its psql writer and its world's stored read beside its pools' sessions, past the guess at a CPU allowance of 4 or fewer, and dies ConnectionBudgetExhausted before its schedule runs."
			}
		]
	})
