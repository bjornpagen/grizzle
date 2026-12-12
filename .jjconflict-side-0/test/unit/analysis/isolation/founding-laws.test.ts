/**
 * A law holds at no write of a row under a sealed unit where one of its rules also matches a relation contained in a
 * relation under that unit at the same key (analysis/isolation/borrows.ts foundingBars): every served write of a row
 * under a sealed unit at a key is its founding there, so no row of the containment's target there is committed before
 * the founding commits. Another call's row of the contained relation there follows the founding: an immediate foreign
 * key passes only after it commits, at the end of the row's statement, before that call's judge runs; a containment
 * checked at COMMIT alone, which the judge, armed by the call's first capture, may precede at a snapshot that missed the
 * founding, holds where every writer of the contained relation borrows the unit shared at the key (the upkept arm's
 * borrow, borrows.ts takeUpkept), so the call and the founding are serial. The proof reads the written row, so a
 * ChangeSet's insert of a base fact and of a relation the law reads through a copy of it are held by it alike. qti-pie's
 * design T (T-LEDGER, grizzle-findings "A law over a sealed unit's base fact is refused at its founding
 * write"): TestMember a base fact of the sealed Package unit, the delivery level's checks over live relations of the
 * Learner unit joining a sitting's rows to TestMember, each matching TestSession at the package, which "Delivered shape"
 * contains in DeliveredTest, stored under Package; generate refused the publisher's founding, BorrowRefused, fault
 * `law`.
 *
 * The box: sealed P(p) holding Test(p, ok), Member(p, ip, doc, x) and Delivered(p), the founding's base facts, and
 * Shipped(p), Test's packages that ship, stored there; Offered(pkg) under no unit. A level above, unit L(l) holding
 * Session(l, s, p), contained at p in Delivered or in Shipped (`founded`, its `target` base or stored), in Offered at
 * its pkg (`elsewhere`) or nowhere (`none`), and Answer(l, ip, doc, n), mutable. Timed joins Session, Answer and the
 * content at (p) and (ip, doc), the content read as Member itself or as Copied (Member projected whole, a copy, read as
 * Member) (`read`); a check over Timed, live, its upkeep re-deriving a learner at every write. The publisher founds P at
 * p, inserting Test, Member and Delivered; the learner inserts Session and writes Answer: 2 × 3 × 2 = 12 cases.
 *
 * Oracle: the specification restated: generate serves every member exactly where Session is contained in Delivered
 * or Shipped at p (Delivered's an immediate foreign key, Shipped's checked at COMMIT, since P's founding stores
 * Shipped's rows there), the learner's start borrowing P shared at its Session's package; elsewhere it refuses the
 * publisher's founding at the check, fault `law` at Member, for an Answer another call writes unseen.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	login,
	mutable,
	on,
	relation,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import { defineConfig } from "#index.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import { file } from "#test/support/unit/cli/served-borrowed.fixtures.ts"

const Test = relation("Test", { p: int4, ok: bool }, ["p"])
const Member = relation("Member", { p: int4, ip: int4, doc: int4, x: int4 }, ["p", "ip", "doc"])
/** The packages offered, keyed by a field of another name, so it sits under no unit. */
/** The packages delivered, a base fact the founding inserts. */
const Delivered = relation("Delivered", { p: int4 }, ["p"])
const Offered = relation("Offered", { pkg: int4 }, ["pkg"])
const Session = relation("Session", { l: int4, s: int4, p: int4 }, ["l", "s"])
const Answer = relation("Answer", { l: int4, ip: int4, doc: int4, n: int4 }, ["l", "ip", "doc"])

type Target = "base" | "stored"
type Containment = "founded" | "elsewhere" | "none"
type Read = "member" | "copy"

interface Case {
	readonly target: Target
	readonly containment: Containment
	readonly read: Read
}

type Feature =
	| `target ${Target}`
	| `contained ${Containment}`
	| `read as ${Read}`
	| "served"
	| "start borrows P"

const caseGen: Gen<Case> = (s) => ({
	target: s.draw(element<Target>(["base", "stored"])),
	containment: s.draw(element<Containment>(["founded", "elsewhere", "none"])),
	read: s.draw(element<Read>(["member", "copy"]))
})

/** The case's schema and its two logins, the publisher's founding and the learner's writes. */
const boxOf = (c: Case) => {
	const name = `Founding_${c.target}_${c.containment}_${c.read}`
	const Base = schema(
		name,
		[Test, Member, Delivered, Offered],
		[unit.sealed("P", { p: int4 }, "keyed")]
	)
	/** The packages whose test ships: a filter of Test under P, stored there. */
	const Shipped = derived(
		"Shipped",
		query(Base).rule((r) => {
			const { p } = v(Test, "t")
			return r.match(Test, { p, ok: true }).find({ p })
		})
	)
	/** Member projected whole: a copy, read as Member itself. */
	const Copied = derived(
		"Copied",
		query(Base).rule((r) => {
			const { p, ip, doc, x } = v(Member, "m")
			return r.match(Member, { p, ip, doc, x }).find({ p, ip, doc, x })
		})
	)
	const containment = (() => {
		switch (c.containment) {
			case "founded":
				return c.target === "base"
					? [contained(on(Session, "p"), on(Delivered, "p"))]
					: [contained(on(Session, "p"), on(Shipped, "p"))]
			case "elsewhere":
				return [contained(on(Session, "p"), on(Offered, "pkg"))]
			case "none":
				return []
		}
	})()
	const Content = schema.extend(
		[Base],
		`${name}_1`,
		[Shipped, Copied, Session, Answer],
		[unit("L", { l: int4 }, "keyed"), mutable(Answer), ...containment]
	)
	/** Each answer of a learner's sitting beside its member's bound, the content read as the case says. */
	const Timed = derived(
		"Timed",
		query(Content).rule((r) => {
			const { l, s, p } = v(Session, "s")
			const { ip, doc, n } = v(Answer, "a")
			const { x } = v(Member, "m")
			const sat = r.match(Session, { l, s, p }).match(Answer, { l, ip, doc, n })
			switch (c.read) {
				case "member":
					return sat.match(Member, { p, ip, doc, x }).find({ l, ip, doc, n, x })
				case "copy":
					return sat.match(Copied, { p, ip, doc, x }).find({ l, ip, doc, n, x })
			}
		})
	)
	const S = schema.extend(
		[Content],
		`${name}_2`,
		[Timed],
		[check("In_time", Timed, (t) => Logic.le(t.n, t.x))]
	)
	const publisher = role(S, "publisher", wholeEntriesOf(S), {
		writes: { Test: "insert", Member: "insert", Delivered: "insert" },
		contexts: [],
		scope: {}
	})
	const learner = role(S, "learner", wholeEntriesOf(S), {
		writes: { Session: "insert", Answer: "write" },
		contexts: [],
		scope: {}
	})
	return {
		S,
		logins: [
			login(S, "pub", [publisher], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(publisher, {
						publish: ChangeSet.empty(publisher)
							.insert(Test, [{ p: 1, ok: true }])
							.insert(Member, [{ p: 1, ip: 2, doc: 3, x: 4 }])
							.insert(Delivered, [{ p: 1 }])
					})
				]
			}),
			login(S, "app", [learner], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(learner, {
						start: ChangeSet.empty(learner).insert(Session, [{ l: 1, s: 1, p: 1 }]),
						answer: ChangeSet.empty(learner).put(Answer, [{ l: 1, ip: 2, doc: 3, n: 4 }])
					})
				]
			})
		]
	}
}

const run = (c: Case, pc: PropertyCase<Feature>) =>
	Effect.gen(function* () {
		pc.note(`target ${c.target}`)
		pc.note(`contained ${c.containment}`)
		pc.note(`read as ${c.read}`)
		const { S, logins } = boxOf(c)
		const config = yield* Effect.flatMap(
			resolveConfig(
				defineConfig({
					installations: () => Promise.resolve({ schemas: [S], logins }),
					migrations: "migrations",
					rolePrefixBytes: 0,
					planAdvice: "pinned",
					connection: Effect.succeed(offlineOwner)
				}),
				file
			),
			loadedConfig
		)
		const configured = defined(config.schemas[0], "the configured schema")
		const compiled = yield* Effect.fromResult(compileSchema(configured))
		const draft = yield* Effect.result(
			draftSchema(
				compiled,
				emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
				[],
				noDeclarations,
				silentPhases
			)
		)
		const shown = Formatter.format(c)
		if (c.containment === "founded") {
			assert.ok(
				Result.isSuccess(draft) && draft.success.served.kind === "logins",
				`${shown}: every member is served, the check unable to hold at the founding, where ${Result.isFailure(draft) ? draft.failure.message : "its schema plans no login"}`
			)
			pc.note("served")
			const start = defined(
				draft.success.served.logins.get("app")?.roles.get("learner")?.members.get("start"),
				"the learner's start"
			)
			assert.ok(start.kind === "change", "start compiles one form")
			assert.ok(
				Arr.some(
					start.change.entry.compiled.locks.borrows,
					(b) => b.lock.kind === "unit" && b.lock.unit === "P" && b.mode === "shared"
				),
				`${shown}: the learner's start borrows P shared at its Session's package, so a founding and a start at one package are serial, where it borrows ${Formatter.format(start.change.entry.compiled.locks.borrows)}`
			)
			pc.note("start borrows P")
			return
		}
		const error =
			Result.isFailure(draft) && draft.failure.reason._tag === "DraftRefused"
				? draft.failure.reason.error.reason
				: undefined
		assert.ok(
			error?._tag === "BorrowRefused",
			`${shown}: the founding is refused by the borrow rules, where ${Result.isFailure(draft) ? draft.failure.message : "it is served"}`
		)
		assert.ok(
			Arr.some(
				error.refused,
				(r) =>
					r.member.login === "pub" &&
					Arr.some(
						r.faults,
						(f) => f.kind === "law" && f.relation === "Member" && f.occurrence === "Answer"
					)
			),
			`${shown}: the publisher's founding is refused at the check's read of Answer`
		)
	})

/** A law is held at a sealed unit's founding exactly where its rule matches a relation contained in that unit at its key. */
export const aLawHoldsAtNoFoundingOfASealedUnitWhoseRuleMatchesARelationContainedInThatUnitAtItsKey =
	property.exhaust(finite(caseGen), {
		box: "sealed P's founding of Test, Member and Delivered, Session contained in Delivered or the stored Shipped, in Offered or nowhere, the check's content read as Member or a copy of it",
		needs: {},
		situations: [
			"target base",
			"target stored",
			"contained founded",
			"contained elsewhere",
			"contained none",
			"read as member",
			"read as copy",
			"served",
			"start borrows P"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, pc) => (c: Case) => run(c, pc),
		oracle: {
			kind: "specification",
			name: "served exactly where Session is contained in P at p, its start borrowing P shared; else the founding is refused at the check's read of Answer"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t\t\t\t\t(o.makes === "absent" && !exposed(at, occurrences, mine)) ||\n\t\t\t\t\t\t\t\t(w.op === "insert" && foundingBars(at, law, occurrences, mine))\n',
				replacement: '\t\t\t\t\t\t\t\to.makes === "absent" && !exposed(at, occurrences, mine)\n',
				why: "no founding proof: a ChangeSet's insert of a base fact, and of a relation the law reads through its copy, founding the unit is refused at the law though no other call's sitting can join it before the founding commits, as qti-pie's design T was."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t((facts?.containments ?? []).some((c) => founds(n, c.to, c.pairs)) &&\n",
				replacement: "\t\t\t(false &&\n",
				why: "the founding proof read through immediate foreign keys alone: the founding of a package whose sittings are contained in the stored Shipped, checked at COMMIT, is refused though every start borrows the package shared, as design T's TestSession in DeliveredTest was."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\t\t\t\t\t\t\ttake(through.lock, "shared", site)\n',
				replacement: "\t\t\t\t\t\t\t\t\t\tvoid site\n",
				why: "the upkept arm's borrow not taken: a start borrows nothing of P, so one writing Answer before Session, its judge run before Shipped's check, commits past a founding unseen, the very borrow the founding proof of a containment checked at COMMIT reads."
			}
		]
	})
