/**
 * Live PostgreSQL 19 verification that a `g.load`'s stage refuses a row whose filled payload columns belong to an arm
 * other than its tag, whether or not arms share a physical cell slot (`Lower.LoadStage.sumStaged`).
 *
 * Root `LoadArm` holds sum `Event` over arms `a { n }`, `t { s }`, `f {}` and `b { n }`. Laid out fresh, every arm with
 * fields stands in a slot of its own. Expanded online from `a`, `t`, `f` by `b`, arm `b` shares `a`'s slot. In either
 * layout the stage holds one array column per field of each arm, so a row can be staged by hand (the client's encoder
 * never writes one) with any subset of the arms' columns filled under any tag: the apply function applies it exactly
 * when the filled arms are the tag's own arm alone (none for the fieldless arm), and refuses every other row with the
 * sum's own domain check (SQLSTATE 23514 on domain `Event`), storing nothing.
 *
 * Oracle: the sum's value space (a value is its tag's arm whole, every other arm absent).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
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
 * @owner the load's foreign-arm test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "load-sum-foreign-arm",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadArm"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["event.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

/** The sum's arms with fields, in the order the cases name them, and its tags. */
const payloadArms = ["a", "b", "t"] as const
const tags = ["a", "b", "t", "f"] as const

type Tag = (typeof tags)[number]

/**
 * The load program's name: another before the expansion than after it, so the whole schema's stage is laid out anew
 * (a stage is named by its program and its input alone).
 */
const load = (whole: boolean): string => (whole ? "loadItems" : "loadBefore")

/** The schema: whole (arm `b` declared), or before its expansion (arms `a`, `t` and `f` alone). */
const schemaText = (whole: boolean): string => `import * as g from "@bjornpagen/grizzle/schema"

export const EventKind = g.unorderedEnumeration("EventKind", ${whole ? `["a", "t", "f", "b"]` : `["a", "t", "f"]`})

export const Event = g.sum(
	"Event",
	EventKind,
	{
		a: { n: g.natural },
		t: { s: g.str.bytes(8) },
		f: {}${whole ? ",\n\t\tb: { n: g.natural }" : ""}
	},
	{
		a: g.noCheck,
		t: g.noCheck,
		f: g.noCheck${whole ? ",\n\t\tb: g.noCheck" : ""}
	}
)

export const Item = g.relation("Item", { id: g.int8, event: Event }, (r) => [r.id])

export const ${root} = g.schema("${root}", [Item], [])

export const ${load(whole)} = g.updateProgram(
	"${load(whole)}",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const loader = g.principal(
	"loader",
	${root},
	[],
	[],
	[${load(whole)}],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const loaders = g.loginRole("loaders", ${root}, [loader], 4, 10_000)
`

/**
 * Stages, for the tag given as its first argument, one row per subset of the payload arms given as its second (a
 * subset's arms' columns each holding one element, every other array empty), each in a transaction of its own rolled
 * back, and prints per subset what the apply function answered and how many rows it stored. The stage, its columns,
 * its apply function, the tags' codes and each array column's arm are read off the generated module's own load.
 */
const stagingScript = Arr.join(
	[
		`import { readFileSync } from "node:fs"`,
		`import pg from "pg"`,
		`const tag = process.argv[1]`,
		`const arms = JSON.parse(process.argv[2])`,
		`const text = readFileSync("./event.schema.g.js", "utf8")`,
		`const copy = /COPY \\\\"__grizzle__${root}\\\\"\\.(st__[a-z0-9]+) \\(([^)]*)\\) FROM STDIN/.exec(text)`,
		`if (copy === null) throw new Error("the generated module states no stage")`,
		`const types = new Map([...text.matchAll(/\\{ name: "(c__\\d+)", type: "([a-z0-9]+(?:\\[\\])?)" \\}/g)].map((m) => [m[1], m[2]]))`,
		`const handles = /c\\.handle\\(e\\.event\\.tag, \\{([^}]*)\\}/.exec(text)`,
		`if (handles === null) throw new Error("the generated module states no tag codes")`,
		`const codes = new Map([...handles[1].matchAll(/"?([a-z]+)"?: (\\d+)/g)].map((m) => [m[1], Number(m[2])]))`,
		`const apply = /SELECT \\* FROM \\\\"__grizzle__${root}\\\\"\\.(a__[a-z0-9]+)\\(\\)/.exec(text)`,
		`if (apply === null) throw new Error("the generated module states no apply function")`,
		`const fieldArms = [...text.matchAll(/c\\.armField\\(e\\.event, "([a-z]+)"/g)].map((m) => m[1])`,
		`const arrays = [...types.keys()].filter((c) => c !== "c__0")`,
		`if (arrays.length !== fieldArms.length) throw new Error("the stage's array columns are not its arms' fields: " + arrays.length + " vs " + fieldArms.length)`,
		`const element = (type) => type === "text[]" ? "{x}" : "{5}"`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const out = []`,
		`for (let mask = 0; mask < 1 << arms.length; mask++) {`,
		`  const filled = arms.filter((_, i) => (mask >> i & 1) === 1)`,
		`  const values = arrays.map((c, i) => filled.includes(fieldArms[i]) ? element(types.get(c)) : "{}")`,
		`  await db.query("BEGIN ISOLATION LEVEL READ COMMITTED")`,
		`  await db.query("SET LOCAL grizzle_r.claims = '{}'")`,
		`  await db.query('INSERT INTO "__grizzle__${root}".' + copy[1] + ' (__o, __document, __settled, "id", c__0, ' + arrays.join(", ") + ") VALUES (1, 1, false, 1, $1::int2, " + arrays.map((c, i) => "$" + (i + 2) + "::" + types.get(c)).join(", ") + ")", [codes.get(tag), ...values])`,
		`  const refused = (await db.query({ text: 'SELECT * FROM "__grizzle__${root}".' + apply[1] + "()", rowMode: "array" })).rows`,
		`  const stored = Number((await db.query('SELECT count(*)::int AS n FROM "${root}"."Item"')).rows[0].n)`,
		`  await db.query("ROLLBACK")`,
		`  out.push({ filled, verdict: refused.length === 0 ? "Applied" : "Refused:" + refused[0][2] + ":" + refused[0][4], stored })`,
		`}`,
		`await db.end()`,
		`console.log(JSON.stringify(out))`
	],
	"\n"
)

/** What the sum's value space says of each subset of the payload arms staged under `tag`, in the script's order. */
const expectedOf = (tag: Tag): Printed =>
	Array.from({ length: 1 << payloadArms.length }, (_, mask) => {
		const filled = Arr.filter(payloadArms, (_, i) => ((mask >> i) & 1) === 1)
		const whole = tag === "f" ? filled.length === 0 : filled.length === 1 && filled[0] === tag
		return {
			filled,
			verdict: whole ? "Applied" : "Refused:23514:Event",
			stored: whole ? 1 : 0
		}
	})

const layouts = ["own-slots", "shared-slot"] as const

type Layout = (typeof layouts)[number]

type Drawn = Readonly<{ layout: Layout; tag: Tag }>

const box = finite<Drawn>((source) => ({
	layout: source.draw(element(layouts)),
	tag: source.draw(element(tags))
}))

export const loadRefusesAnotherArmsStagedPayload = property.exhaust(box, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...layouts] satisfies ReadonlyArray<Reached<Layout>>,
	check:
		({ db, checkout }, c: Case<Layout>) =>
		({ layout, tag }) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(layout)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-load-arm-${layout}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
					const ok = Effect.fn("ok")(function* (argv: ReadonlyArray<string>) {
						const r = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
						assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
					})
					if (layout === "shared-slot") {
						yield* fs.writeFileString(`${dir}/event.schema.ts`, schemaText(false))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					}
					yield* fs.writeFileString(`${dir}/event.schema.ts`, schemaText(true))
					yield* ok(["migrate", "new", "grizzle.config.ts", "whole"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					const staged = yield* node(
						dir,
						stagingScript,
						[tag, JSON.stringify(payloadArms)],
						member,
						database,
						asSuperuser
					)
					assert.equal(staged.status, 0, `staging: ${Arr.join(staged.lines, "\n")}`)
					assert.deepEqual(
						printedJson(staged),
						jsonOf(expectedOf(tag)),
						`${layout}, tag ${tag}: a staged row applies exactly when its filled arms are its tag's arm alone`
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "A sum's value is its tag's arm whole and every other arm absent: a load's stage refuses any other row with the sum's domain check"
	},
	box: "(layout: own-slots | shared-slot) x (tag: a | b | t | f), each with every subset of the payload arms' staged columns filled",
	show: ({ layout, tag }) => `${layout}, tag ${tag}`,
	kept: [],
	kills: []
})
