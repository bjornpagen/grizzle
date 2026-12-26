/**
 * Live PostgreSQL 19 verification that an online sum expansion keeps every value whatever place the new arm takes
 * among the declared ones and whichever installed slot it shares (`Logical.SumCell.fitPrior`).
 *
 * Root `SumOrder` holds sum `Event` over arms `e { n }`, `k {}` and `p { s }`. Each case installs it, writes one row
 * of every arm through the generated client, then expands it online by one arm: named and declared before every
 * installed arm, between them, or after them all, and holding a natural (it shares `e`'s slot), a string (it shares
 * `p`'s slot) or nothing. The expanded cell keeps the installed layout (the installed arms' codes and slots stand,
 * the new arm's code follows them), so it is not the cell a fresh installation of the expanded schema lays out; the
 * values are the same ones. Through the expanded client every row written before reads as it was written, a row of
 * every arm written after reads as it was written, and drafting again writes nothing.
 *
 * Oracle: the rows written (a sum's value is its tag and its tag's arm's fields).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the sum expansion order test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-sum-expand-order",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "SumOrder"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["event.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

/** Where the new arm stands among the installed ones, by its name and by its place in the declaration alike. */
const places = ["first", "middle", "last"] as const

type Place = (typeof places)[number]

/** What the new arm holds: a natural as arm `e` does, a string as arm `p` does, or nothing. */
const payloads = ["natural", "string", "none"] as const

type Payload = (typeof payloads)[number]

/** An arm as the schema declares it: its tag and its fields' declaration. */
type Arm = Readonly<{ tag: string; fields: string }>

const installed: ReadonlyArray<Arm> = [
	{ tag: "e", fields: "{ n: g.natural }" },
	{ tag: "k", fields: "{}" },
	{ tag: "p", fields: "{ s: g.str.bytes(8) }" }
]

/** The new arm's tag: it sorts where it is declared. */
const newTag = (place: Place): string => ({ first: "b", middle: "m", last: "z" })[place]

/** The new arm. */
const newArm = (place: Place, payload: Payload): Arm => ({
	tag: newTag(place),
	fields: { natural: "{ n: g.natural }", string: "{ s: g.str.bytes(8) }", none: "{}" }[payload]
})

/** The expanded sum's arms in their declared order. */
const expanded = (place: Place, payload: Payload): ReadonlyArray<Arm> => {
	const at = { first: 0, middle: 1, last: installed.length }[place]
	return [...Arr.take(installed, at), newArm(place, payload), ...Arr.drop(installed, at)]
}

/** The schema over `arms`. */
const schemaText = (
	arms: ReadonlyArray<Arm>
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const EventKind = g.unorderedEnumeration("EventKind", [${Arr.join(
	Arr.map(arms, (arm) => `"${arm.tag}"`),
	", "
)}])

export const Event = g.sum(
	"Event",
	EventKind,
	{
${Arr.join(
	Arr.map(arms, (arm) => `\t\t${arm.tag}: ${arm.fields}`),
	",\n"
)}
	},
	{
${Arr.join(
	Arr.map(arms, (arm) => `\t\t${arm.tag}: g.noCheck`),
	",\n"
)}
	}
)

export const Item = g.relation("Item", { id: g.int8, event: Event }, (r) => [r.id])

export const ${root} = g.schema("${root}", [Item], [])

export const readItems = g
	.query("readItems", ${root})
	.scans(Item)
	.rule((r) => {
		const { id, event } = r.vars({ i: Item }).i
		return r.atom(Item, { id, event }).project({ id, event })
	})
	.orderBy((h) => [g.asc(h.id)])

export const addItems = g.updateProgram(
	"addItems",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${root},
	[],
	[readItems],
	[addItems],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const writers = g.loginRole("writers", ${root}, [writer], 4, 10_000)
`

/** A row as a case states it: its id, its tag, and its arm's field (`-` where the arm holds none of that name). */
type Row = Readonly<{ id: string; tag: string; n: string; s: string }>

/** The row of `arm` under `id`: its natural the id itself, its string spelled from it. */
const rowOf = (arm: Arm, id: number): Row => ({
	id: `${id}`,
	tag: arm.tag,
	n: Str.includes("n:")(arm.fields) ? `${id}` : "-",
	s: Str.includes("s:")(arm.fields) ? `s${id}` : "-"
})

/**
 * Writes the rows given as its first argument through the generated client, then prints every row the relation holds,
 * in id order.
 */
const clientScript = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./event.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.writers, deploymentId: "sum-order", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const p = G.principal(T.writers.roles.writer, {})`,
		`const items = JSON.parse(process.argv[1]).map((row) => ({ id: BigInt(row.id), event: { tag: row.tag, ...(row.n === "-" ? {} : { n: BigInt(row.n) }), ...(row.s === "-" ? {} : { s: row.s }) } }))`,
		`must("write", await call(G.write(T.addItems, { items }, p)))`,
		`const all = must("read", await call(G.read(T.readItems, {}, p)))`,
		`console.log(JSON.stringify(all.map((r) => ({ id: String(r.id), tag: r.event.tag, n: r.event.n === undefined ? "-" : String(r.event.n), s: r.event.s === undefined ? "-" : r.event.s }))))`
	],
	"\n"
)

type Drawn = Readonly<{ place: Place; payload: Payload }>

const box = finite<Drawn>((source) => ({
	place: source.draw(element(places)),
	payload: source.draw(element(payloads))
}))

export const expandedSumKeepsEveryValueWhereverTheNewArmStands = property.exhaust(box, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...payloads] satisfies ReadonlyArray<Reached<Payload>>,
	check:
		({ db, checkout }, c: Case<Payload>) =>
		({ place, payload }) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(payload)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({
						prefix: `grizzle-sum-order-${place}-${payload}-`
					})
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
					const ok = Effect.fn("ok")(function* (argv: ReadonlyArray<string>) {
						const r = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
						assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
						return r
					})
					const written = Effect.fn("written")(function* (
						rows: ReadonlyArray<Row>,
						all: ReadonlyArray<Row>,
						what: string
					) {
						const ran = yield* node(
							dir,
							clientScript,
							[JSON.stringify(rows)],
							member,
							database,
							asSuperuser
						)
						assert.equal(ran.status, 0, `${what}: ${Arr.join(ran.lines, "\n")}`)
						const expected: Printed = Arr.map(all, (row) => ({ ...row }))
						assert.deepEqual(printedJson(ran), jsonOf(expected), what)
					})
					const before = Arr.map(installed, (arm, i) => rowOf(arm, i + 1))
					const arms = expanded(place, payload)
					const after = Arr.map(arms, (arm, i) => rowOf(arm, i + 11))
					yield* fs.writeFileString(`${dir}/event.schema.ts`, schemaText(installed))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					yield* written(before, before, "the installed sum reads every row as written")
					yield* fs.writeFileString(`${dir}/event.schema.ts`, schemaText(arms))
					yield* ok(["migrate", "new", "grizzle.config.ts", "expand"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					yield* written(
						after,
						[...before, ...after],
						`${place}, ${payload}: the expanded sum reads every row, written before or after, as written`
					)
					const again = yield* ok(["migrate", "new", "grizzle.config.ts", "again"])
					assert.deepEqual(again.lines, [], "drafting the expanded sum again writes nothing")
					assert.deepEqual(
						yield* fs.readDirectory(`${dir}/migrations/${root}`),
						["1_v1", "2_expand"],
						"the expansion is the one migration after the installation"
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "A sum's value is its tag and its tag's arm's fields: an online expansion changes no value, wherever the new arm stands"
	},
	box: "(the new arm's place: first | middle | last) x (its payload: natural | string | none)",
	show: ({ place, payload }) => `${place}, ${payload}`,
	kept: [],
	kills: []
})
