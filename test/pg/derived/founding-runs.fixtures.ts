/** What the property of founding-runs.test.ts reads: its schema and template, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { array, element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, type Scope } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import {
	derivedTemplate,
	type OracleFixtureFailed,
	openedOver,
	snapshotOf
} from "#test/pg/derived/oracle/harness.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { TransactionRolledBack } from "#test/support/substrate/errors.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A document's items and its rare marks, each at a place of it, sealed in the document; Joined, each item beside a rare
 * mark at its place, a join that needs a row of each; Lone, each item with no rare mark at its place, which a later mark
 * withdraws; each stored in the document's unit, read by a law of its own.
 */
const foundingRunsAt = (name: string) => {
	const Item = relation("Item", { doc: int4, at: int4 }, ["doc", "at"])
	const Rare = relation("Rare", { doc: int4, at: int4 }, ["doc", "at"])
	const Base = schema(name, [Item, Rare], [unit.sealed("Doc", { doc: int4 }, "keyed")])
	const Joined = derived(
		"Joined",
		query(Base).rule((r) => {
			const { doc, at } = v(Item, "i")
			return r.match(Item, { doc, at }).match(Rare, { doc, at }).find({ doc, at })
		})
	)
	const Lone = derived(
		"Lone",
		query(Base).rule((r) => {
			const { doc, at } = v(Item, "i")
			return r.match(Item, { doc, at }).where(r.not(Rare, { doc, at })).find({ doc, at })
		})
	)
	return schema.extend(
		[Base],
		`${name}_1`,
		[Joined, Lone],
		[check("J", Joined, (j) => Logic.ge(j.at, 0)), check("L", Lone, (l) => Logic.ge(l.at, 0))]
	)
}

/** The installation, each case's clone of it. */
export const foundingRunsTemplate = derivedTemplate(
	import.meta,
	"founding runs",
	foundingRunsAt("founding_runs"),
	"founding runs",
	fixtureInstallation
)

/** The stored relations the property reads. */
const stored = ["Joined", "Lone"] as const

/**
 * One step of a founding transaction: an item or a rare mark inserted at a place of the transaction's document, or a
 * checkpoint, `SET CONSTRAINTS ALL IMMEDIATE` then `SET CONSTRAINTS ALL DEFERRED`, which runs the judge over the steps
 * before it, before COMMIT runs it again over the steps after.
 */
type Step = { readonly kind: "item" | "rare"; readonly at: 1 | 2 } | { readonly kind: "checkpoint" }

const stepGen: Gen<Step> = (s) => {
	const kind = s.draw(element(["item", "rare", "checkpoint"] as const))
	return kind === "checkpoint" ? { kind } : { kind, at: s.draw(element([1, 2] as const)) }
}

/** The cases: one to three founding transactions, each of its own document, each of one to six steps. */
export const foundingRunsGen: Gen<ReadonlyArray<ReadonlyArray<Step>>> = array(
	array(stepGen, { min: 1, max: 6 }),
	{ min: 1, max: 3 }
)

export type FoundingRunsFeature =
	| "a fact joined after a checkpoint"
	| "a fact withdrawn after a checkpoint"
	| "a founding with no checkpoint"

/**
 * The situations a transaction reaches: Joined gains a fact by a row written after a checkpoint whose other row stood
 * before it, or Lone loses one a checkpoint's run derived; or no checkpoint at all, one run at COMMIT.
 */
const featuresOf = (steps: ReadonlyArray<Step>): ReadonlyArray<FoundingRunsFeature> => {
	const items = new Set<number>()
	const rares = new Set<number>()
	const reached = new Set<FoundingRunsFeature>()
	let checked = false
	for (const step of steps) {
		if (step.kind === "checkpoint") {
			checked = true
			continue
		}
		const mine = step.kind === "item" ? items : rares
		const other = step.kind === "item" ? rares : items
		if (checked && !mine.has(step.at) && other.has(step.at)) {
			reached.add("a fact joined after a checkpoint")
		}
		if (checked && step.kind === "rare" && items.has(step.at) && !rares.has(step.at)) {
			reached.add("a fact withdrawn after a checkpoint")
		}
		mine.add(step.at)
	}
	if (!Arr.some(steps, (s) => s.kind === "checkpoint")) {
		reached.add("a founding with no checkpoint")
	}
	return [...reached]
}

/**
 * Runs each transaction of `transactions`, transaction t founding document t + 1, each step's statement in order, then
 * holds each stored relation to its definition after its COMMIT, in one read-only snapshot (oracle/harness.ts).
 */
export const foundingRunsRun = (
	installed: Installed,
	transactions: ReadonlyArray<ReadonlyArray<Step>>,
	reached: Case<FoundingRunsFeature>
): Effect.Effect<
	void,
	OracleFixtureFailed | CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const opened = yield* openedOver(installed)
		for (const name of stored) {
			assert.equal(
				opened.checked.canonicalNamed(name)?.holding.kind,
				"stored",
				`${name}, over the sealed document, is stored`
			)
		}
		const names = installed.names
		const table = (r: string) => {
			const t = names.relation(r)
			return `${quoteIdent(t.schema)}.${quoteIdent(t.name)}`
		}
		const col = (r: string, f: string) => quoteIdent(names.column(r, f))
		const sqlOf = (doc: number, step: Step): ReadonlyArray<string> => {
			switch (step.kind) {
				case "checkpoint":
					return ["SET CONSTRAINTS ALL IMMEDIATE", "SET CONSTRAINTS ALL DEFERRED"]
				case "item":
				case "rare": {
					const r = step.kind === "item" ? "Item" : "Rare"
					return [
						`INSERT INTO ${table(r)} (${col(r, "doc")}, ${col(r, "at")}) VALUES (${doc}, ${step.at}) ON CONFLICT DO NOTHING`
					]
				}
			}
		}
		for (const [t, steps] of transactions.entries()) {
			for (const feature of featuresOf(steps)) {
				reached.note(feature)
			}
			yield* transaction(
				s.admin,
				Arr.flatMap(steps, (step) => sqlOf(t + 1, step))
			)
			const snapshot = yield* snapshotOf(opened, stored, stored)
			for (const name of stored) {
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.map(snapshot.stored.get(name) ?? [], (r) => r.value),
					snapshot.defined.get(name) ?? [],
					`after transaction ${t}, ${name} holds its definition's rows`
				)
			}
		}
	})
