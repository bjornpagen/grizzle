/**
 * The schema barrel's builders refuse a JavaScript caller's argument past their own (public/schema.ts, schema/api.ts:
 * "A JavaScript caller's extra argument is refused; the types admit none"). The box is every function the barrel
 * exports, its members that are functions among them (relation.generated, closed.*, schema.extend, unit.sealed,
 * context.*), each a builder called here with its own arguments and one more, or a function of no such last
 * argument, its reason stated: so a builder the barrel gains is in the box, and refused or excused, the day it lands.
 * Oracle: the facade's own promise, restated.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, Record as Rec } from "effect"
import {
	accumulated,
	closedId,
	drawn,
	generated,
	int4,
	int8,
	natural
} from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import * as Sc from "#compiler/public/schema.ts"
import { throwsRefused } from "#test/support/assert.ts"

const R = Sc.relation("R", { id: int4, n: int4 }, ["id"])
const Kind = Sc.closed.ordered("Kind", ["a", "b"])
/** The owner of a counted family of Entry, and of an ordered one of Line, its sum accumulated. */
const Ledger = Sc.relation(
	"Ledger",
	{ id: int4, n: drawn(natural), lines: drawn(natural), t: accumulated(int8, 0n) },
	["id"]
)
const Entry = Sc.relation("Entry", { id: int4, ledger: int4, x: int8 }, ["id"])
const Line = Sc.relation("Line", { ledger: int4, at: drawn(natural) }, ["ledger", "at"])
const Node = Sc.relation(
	"Node",
	{
		root: int4,
		parent: drawn(natural),
		at: drawn(natural),
		children: drawn(natural),
		start: drawn(natural),
		end: drawn(natural)
	},
	["root", "start"]
)
const Numbered = Sc.relation("Numbered", { n: natural }, ["n"])
const entries = Sc.counted(Sc.on(Entry, "ledger"), Sc.fin(Ledger, "n"))
const S = Sc.schema("S", [R, Kind, Ledger, Entry, Line, Node, Numbered], [entries])
const named = { name: "named_law", source: "extra-arguments" } as const

/** A builder as a JavaScript caller holds it, any function. */
type Builder = (...args: ReadonlyArray<never>) => unknown

/** A builder's own arguments, one to four: a list of a fixed length, as each builder's parameters are. */
type Args =
	| readonly [unknown]
	| readonly [unknown, unknown]
	| readonly [unknown, unknown, unknown]
	| readonly [unknown, unknown, unknown, unknown]

/** A builder's own arguments and one more. */
type WithExtra =
	| readonly [unknown, string]
	| readonly [unknown, unknown, string]
	| readonly [unknown, unknown, unknown, string]
	| readonly [unknown, unknown, unknown, unknown, string]

/** A builder's own arguments and "extra" after them, the argument past its own a JavaScript caller passes. */
const withExtra = (args: Args): WithExtra => {
	switch (args.length) {
		case 1:
			return [args[0], "extra"]
		case 2:
			return [args[0], args[1], "extra"]
		case 3:
			return [args[0], args[1], args[2], "extra"]
		case 4:
			return [args[0], args[1], args[2], args[3], "extra"]
	}
}

/**
 * Each builder of the barrel by its path, and its own arguments, which build: a JavaScript caller calls it with one
 * more, which its typed parameters admit none of, so the call is untyped here.
 */
const builders: Readonly<Record<string, () => readonly [Builder, Args]>> = {
	relation: () => [Sc.relation, ["T", { id: int4 }, ["id"]]],
	"relation.generated": () => [
		Sc.relation.generated,
		[
			"T",
			{ id: int4, n: int4 },
			["id"],
			(row: { readonly n: never }) => ({ m: generated(int4, row.n) })
		]
	],
	"closed.ordered": () => [Sc.closed.ordered, ["T", ["a"]]],
	"closed.unordered": () => [Sc.closed.unordered, ["T", ["a"]]],
	"closed.zones": () => [Sc.closed.zones, ["T", ["Etc/UTC"]]],
	"closed.relation": () => [Sc.closed.relation, ["T", { k: closedId(Kind) }, ["k"], [{ k: "a" }]]],
	derivedName: () => [Sc.derivedName, [{ stem: "Den", path: ["drawn"] }]],
	derivedRoster: () => [Sc.derivedRoster, ["T", ["a"]]],
	derived: () => [
		Sc.derived,
		[
			"T",
			query(S).rule((r) => {
				const { id } = v(R, "r")
				return r.match(R, { id }).find({ id })
			})
		]
	],
	schema: () => [Sc.schema, ["T", [], []]],
	"schema.extend": () => [Sc.schema.extend, [[S], "T", [], []]],
	fragment: () => [Sc.fragment, [[], []]],
	rows: () => [Sc.rows, [{ n: int4 }]],
	row: () => [Sc.row, [Sc.rows({ n: int4 })]],
	key: () => [Sc.key, [Sc.on(R, "n")]],
	mutable: () => [Sc.mutable, [R]],
	race: () => [Sc.race, [R]],
	unit: () => [Sc.unit, ["U", { id: int4 }]],
	"unit.sealed": () => [Sc.unit.sealed, ["U", { id: int4 }]],
	series: () => [Sc.series, [Numbered]],
	check: () => [Sc.check, ["c", R, (x: Sc.RowScalars<typeof R>) => x.gt(x.n, 0)]],
	pred: () => [Sc.pred, ["n"]],
	select: () => [Sc.select, [R, (x: Sc.RowScalars<typeof R>) => x.gt(x.n, 0)]],
	contained: () => [Sc.contained, [Sc.on(R, "id"), Sc.on(R, "id")]],
	mirrors: () => [Sc.mirrors, [Sc.on(R, "id"), Sc.on(R, "id")]],
	fin: () => [Sc.fin, [Ledger, "lines"]],
	slots: () => [
		Sc.slots,
		[
			Sc.closed.relation("Model", { k: closedId(Kind), n: natural }, ["k"], [{ k: "a", n: 2n }]),
			"n"
		]
	],
	ordered: () => [Sc.ordered, [Sc.on(Line, "ledger", "at"), Sc.fin(Ledger, "lines")]],
	counted: () => [Sc.counted, [Sc.on(Entry, "ledger"), Sc.fin(Ledger, "n")]],
	tree: () => [Sc.tree, [Node, "parent", "at", "children"]],
	fold: () => [
		Sc.fold,
		[entries, Sc.Monoid.sum, Sc.on(Entry, "ledger", "x"), Sc.on(Ledger, "id", "t")]
	],
	law: () => [Sc.law, [named, R]],
	"context.claims": () => [Sc.context.claims, ["C", { n: int4 }]],
	"context.claim": () => [Sc.context.claim, ["C", "c", { n: int4 }]],
	"context.attested": () => [Sc.context.attested, ["C", { n: int4 }]],
	role: () => [Sc.role, [S, "r", { R }, { writes: {}, contexts: [], scope: {} }]],
	writesUnder: () => [Sc.writesUnder, ["insert", ["R"]]]
}

/**
 * The barrel's functions that take no argument past their own to refuse, each with its reason: a last parameter that
 * is a list by design, a builder of another barrel's, or a reader of a value that builds none.
 */
const excused: Readonly<Record<string, string>> = {
	on: "on(source, ...terms): its terms are its last parameter, a list",
	fn: "fn(name, definition, ...mints): its domains' keys are its last parameter, a list",
	"fn.body": "fn.body`...`: a template's placeholders are its last parameter, a list",
	records: "records(stem, query, owner, ownerKey, ...options): its options are its last parameter",
	recordsQuery:
		"recordsQuery(level, records): the records builder's own (program/records.ts), whose suite holds its arguments",
	recordsFacts:
		"recordsFacts(level, records): the records builder's own (program/records.ts), whose suite holds its arguments",
	login:
		"login(base, name, roles, options): program/workload/login.ts's, whose admission reads its options",
	wholeEntriesOf: "reads a schema's relations, building nothing",
	wholeWritesOf: "reads a schema's relations, building nothing",
	writableNamesOf: "reads a schema's relations, building nothing",
	insertableNamesOf: "reads a schema's relations, building nothing",
	schemaNameOf: "reads a level's installed name, building nothing",
	wholeSchemaNameOf: "reads a level's installed name, building nothing",
	roleSchemaNameOf: "reads a role's installed schema name, building nothing",
	conversionOf: "converts a name, building nothing",
	nameFaultText: "prints a name's fault, building nothing",
	parseDeclaredName: "parses a name, building nothing"
}

/** Every function the barrel exports by its path, and each function member of an export, a level deep. */
const functionPaths = (): ReadonlyArray<string> =>
	Arr.flatMap(Rec.toEntries(Sc), ([name, value]): ReadonlyArray<string> => {
		const members = Arr.flatMap(
			typeof value === "object" || typeof value === "function" ? Reflect.ownKeys(value) : [],
			(member) =>
				typeof member === "string" && typeof Reflect.get(value, member) === "function"
					? [`${name}.${member}`]
					: []
		)
		return [...(typeof value === "function" ? [name] : []), ...members]
	})

/** Each path in order, the first apart, so the box is a list of at least one. */
const [firstPath, ...otherPaths] = Arr.sort(
	Arr.dedupe([...functionPaths(), ...Rec.keys(builders), ...Rec.keys(excused)]),
	Order.String
)
const paths: ReadonlyArray<string> & Readonly<{ 0: string }> = [
	defined(firstPath, "a path of the box"),
	...otherPaths
]

/**
 * Every function the barrel exports is a builder that refuses an argument past its own, or one excused with its reason,
 * and none is both.
 */
export const everyBuilderOfTheSchemaBarrelRefusesAnArgumentPastItsOwn = property.exhaust(
	finite((source) => source.draw(element(paths))),
	{
		needs: {},
		situations: ["a builder", "excused"],
		check: (_, k: Case<"a builder" | "excused">) => (path) =>
			Effect.sync(() => {
				assert.ok(Arr.contains(functionPaths(), path), `${path} is a function the barrel exports`)
				const call = builders[path]
				const reason = excused[path]
				assert.ok(
					(call === undefined) !== (reason === undefined),
					`${path} is a builder called here or excused, never both and never neither`
				)
				if (call === undefined) {
					k.note("excused")
					return
				}
				k.note("a builder")
				const built = call()
				const builder = built[0]
				const args: Args = built[1]
				Reflect.apply(builder, undefined, args)
				throwsRefused(
					() => Reflect.apply(builder, undefined, withExtra(args)),
					"MalformedDescription",
					`${path} refuses an argument past its own`
				)
			}),
		oracle: {
			kind: "specification",
			name: "schema/api.ts: a JavaScript caller's extra argument is refused; the types admit none"
		},
		box: "every function public/schema.ts exports, its function members among them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/statements.ts",
				original: "\tif (extra.length > 0) {\n\t\tthrow malformed(builder, ",
				replacement: "\tif (extra.length > 1) {\n\t\tthrow malformed(builder, ",
				why: "A statement builder admits one argument past its own, dropping it: mutable(R, 'extra') builds."
			}
		]
	}
)
