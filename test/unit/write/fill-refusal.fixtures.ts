/** What the properties of fill-refusal.test.ts read: its spaces, models and helpers. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Effect } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { Logic, Type } from "#compiler/public/compute.ts"
import {
	accumulated,
	closedId,
	domain,
	drawn,
	generated,
	int2,
	int8,
	natural
} from "#compiler/public/fields.ts"
import {
	closed,
	contained,
	counted,
	fin,
	fold,
	Monoid,
	mutable,
	on,
	ordered,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { type CompiledWrite, compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { type FixtureSchema, testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf, uuidOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** The kinds Weights gives a weight, every one of them. */
const Kind = closed.ordered("Kind", ["light", "heavy"] as const)

const Weights = closed.relation(
	"Weights",
	{ kind: closedId(Kind), weight: int8 },
	["kind"],
	[
		{ kind: "light", weight: 1n },
		{ kind: "heavy", weight: 2n }
	]
)

const tallKey = Symbol("RefusalTall")

/** A count over smallint bounded by its carrier alone, 32767, which no CHECK states. */
const Tall = domain(tallKey, "RefusalTall", int2, (n) => Logic.ge(n, 0))

/** The greatest value of smallint, Tall's carrier: a family one member past it has a count no smallint holds. */
const smallintMost = 32767

/**
 * Where a value past its column's carrier is drawn, each read by an owner's generated field `g`:
 * - `count`: an ordered family's count over Tall, its owner inserted with its members nested, which the walk draws;
 *   each member copies `g`, so the walk evaluates `g` over the count as it fills the first member; a member's own
 *   generated `w` is its kind's weight;
 * - `fold end`: a counted family's sum of its members' quantities, its owner inserted beside its members' puts, which
 *   the owner's fresh fill draws, `g` over the sum among the columns it draws.
 */
const places = ["count", "fold end"] as const

type Place = (typeof places)[number]

/** Where an owner whose every field fills, one heavy member its own, stands beside the owner past the carrier, in
 * their key order: none, before, after. */
const neighbours = ["none", "before", "after"] as const

type NeighbourAt = (typeof neighbours)[number]

interface RefusalCase {
	readonly place: Place
	readonly neighbour: NeighbourAt
}

export const caseGen: Gen<RefusalCase> = (source) => ({
	place: source.draw(element(places)),
	neighbour: source.draw(element(neighbours))
})

const Owner = relation.generated("Owner", { id: Id, n: drawn(Tall, tallKey) }, ["id"], (r) => ({
	g: generated(int8, Type.cast(r.n, int8))
}))

const Member = relation.generated(
	"Member",
	{
		id: Id,
		owner: Id,
		at: drawn(Tall, tallKey),
		kind: closedId(Kind),
		copied: accumulated(int8, 0n)
	},
	["id"],
	(r) => ({ w: generated(int8, Weights.at("weight", r.kind)) })
)

const countSchema = schema(
	"FillRefusalCount",
	[Kind, Weights, Owner, Member],
	[
		ordered(on(Member, "owner", "at"), fin(Owner, "n")),
		contained(on(Member, "owner", "copied"), on(Owner, "id", "g"))
	]
)

const Account = relation.generated(
	"Account",
	{ id: Id, kind: closedId(Kind), n: drawn(natural), total: accumulated(int8, 0n) },
	["id"],
	(r) => ({
		g: generated(int8, Logic.cond(Logic.ge(r.total, 0n), Weights.at("weight", r.kind), 0n))
	})
)

const Entry = relation("Entry", { id: Id, owner: Id, qty: int8 }, ["id"])

const entries = counted(on(Entry, "owner"), fin(Account, "n"))

const foldSchema = schema(
	"FillRefusalFold",
	[Kind, Weights, Account, Entry],
	[
		entries,
		fold(entries, Monoid.sum, on(Entry, "owner", "qty"), on(Account, "id", "total")),
		unit("Row", { id: Id }, "keyed"),
		mutable(Account),
		mutable(Entry)
	]
)

/** A quantity two of which sum past bigint, Account.total's carrier. */
const half = 2n ** 62n

/**
 * A case's ChangeSet: the owner past the carrier at key 1 or 2, and where the case has one, an owner with one heavy
 * member at the other key, whose every field fills.
 */
const changeOf = (c: RefusalCase): { readonly schema: FixtureSchema; readonly value: unknown } => {
	const past = c.neighbour === "before" ? uuidOf(2) : uuidOf(1)
	const beside = c.neighbour === "before" ? uuidOf(1) : uuidOf(2)
	const withNeighbour = c.neighbour !== "none"
	switch (c.place) {
		case "count": {
			const owners = [
				{
					id: past,
					n: Array.from({ length: smallintMost + 1 }, (_, i) => ({
						id: uuidOf(100 + i),
						kind: "light"
					}))
				},
				...(withNeighbour ? [{ id: beside, n: [{ id: uuidOf(99), kind: "heavy" }] }] : [])
			]
			return {
				schema: countSchema,
				value: ChangeSet.empty(countSchema).insert(Owner, owners)
			}
		}
		case "fold end": {
			const accounts = [
				{ id: past, kind: "light" },
				...(withNeighbour ? [{ id: beside, kind: "heavy" }] : [])
			]
			const facts = [
				{ id: uuidOf(100), owner: past, qty: half },
				{ id: uuidOf(101), owner: past, qty: half },
				...(withNeighbour ? [{ id: uuidOf(99), owner: beside, qty: 0n }] : [])
			]
			return {
				schema: foldSchema,
				value: ChangeSet.empty(foldSchema).insert(Account, accounts).put(Entry, facts)
			}
		}
	}
}

/** What the host's bind of a write comes to: bound, refused by an encoding failure for its reason, or by another refusal. */
type BindOutcome =
	| { readonly kind: "bound" }
	| { readonly kind: "encoding"; readonly reason: string }
	| { readonly kind: "other"; readonly what: string }

/** A case's write compiled and bound on the host, over reads that find nothing stored. */
export const bindOutcome = (c: RefusalCase) =>
	Effect.sync((): BindOutcome => {
		const change = changeOf(c)
		const reality = writeOver(succeeded(testArtifacts(change.schema, testCompile)))
		const program: CompiledWrite = succeeded(
			compileWrite(checking(change.schema), descOf(change.value), reality)
		)
		const bound = bindWrite(
			flightOf(servableWrite(program, unitBracket), program.frontend.codes, noAdvice),
			{
				members: collectInputs(program.binding.groups, parsedOf(change.value).inputs),
				params: {},
				transport: inForce(bindFrame)
			}
		)
		if (!bound.ok) {
			return bound.error._tag === "EncodingFailure"
				? { kind: "encoding", reason: bound.error.reason._tag }
				: { kind: "other", what: bound.error._tag }
		}
		return bound.value.kind === "bound"
			? { kind: "bound" }
			: { kind: "other", what: bound.value.kind }
	})

export type RefusalSituation =
	| "a count past its carrier, read by a generated field"
	| "a fold's end past its carrier, read by a generated field"
	| "an owner whose every field fills before it"
	| "an owner whose every field fills after it"
