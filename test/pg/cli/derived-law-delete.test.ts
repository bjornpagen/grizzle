/**
 * A law stated as an atom of a derived relation means its body's expansion, on stock PostgreSQL 19, through
 * `grizzle migrate new`, `grizzle generate` and the installed write functions: where a delete adds rows to the derived
 * relation (it reads the deleted relation under an antijoin), the law refuses the delete that leaves such a row and
 * admits the one that leaves none.
 *
 * Two installations hold the same relations, programs and laws. `LawDerived` states each law as one atom of a derived
 * relation; `LawWritten` writes the same body out over the stored relations. The derived relations are an antijoin of
 * two relations (`Unsettled`), a join under an antijoin (`StrictUnmarked`), a projection of such a relation
 * (`AuditedGroupUnmarked` of `AuditedUnmarked`), and an antijoin matching an attribute its head drops (`Unweighed`).
 * Each law has a guard relation of its own, so every law refuses alone in some state and no law hides another's probe.
 *
 * Every case is a sequence of writes run against both installations: inserts, deletes of `Mark` and of `Waiver`, a
 * delete of a `Mark` beside its `Item`, and a put and an update of `Mark`.
 *
 * Oracle: the written form's verdict (the SQLSTATE, the law named and the rows reported), and a model of the four laws
 * over a store: a write is refused exactly when the store it would leave holds a row of a law's body, with 23514, a
 * law that store breaks, and exactly that law's rows; a refused write leaves both installations' tables as they were.
 */

import { member as memberAt } from "@bjornpagen/grizzle-oracle/json"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	constant,
	element,
	type Gen,
	int,
	shuffled,
	type Weight,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	begin,
	client,
	grizzleDescribed,
	node,
	printedJson,
	projectOf,
	query,
	readRole,
	rowArraySql
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of the two installations may take.
 *
 * @limitKind provisional
 * @owner the derived-law-delete test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build: both forms described, drafted, generated and installed on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 120_000

/** How an installation states its laws: each as an atom of a derived relation, or with that relation's body written out. */
type Form = "derived" | "written"

const forms: ReadonlyArray<Form> = ["derived", "written"]

/** The root of the installation stating its laws in `form`. */
const rootOf = (form: Form): string => (form === "derived" ? "LawDerived" : "LawWritten")

/** A law of both installations. */
type Law = "NoUnsettled" | "NoStrictUnmarked" | "NoAuditedGroupUnmarked" | "NoUnweighed"

/** A write program of both installations. */
type Program =
	| "stock"
	| "restrict"
	| "audit"
	| "weigh"
	| "unmark"
	| "unwaive"
	| "discard"
	| "remark"
	| "reweigh"

const programs: ReadonlyArray<Program> = [
	"stock",
	"restrict",
	"audit",
	"weigh",
	"unmark",
	"unwaive",
	"discard",
	"remark",
	"reweigh"
]

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")
const WRITE_FUNCTION = regex('FROM ("__grizzle__[A-Za-z]+"\\.w__[a-z0-9]+)\\(')

/** Makes `CREATE ROLE` idempotent so standing cluster-wide roles never fail a template rebuild. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/**
 * The compile input of the installation stating its laws in `form`: an `Item` wants a weight, a `Mark` gives it one, a
 * `Waiver` excuses an unmarked item from `NoUnsettled`, and a group in `Strict`, `Audited` or `Weighed` puts its items
 * under that guard's law.
 */
const lawsInput = (form: Form): string => {
	const root = rootOf(form)
	const Groups = g.lockGroup("Groups", { grp: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Item = g.mutable(Groups, "Item", { grp: g.int8, k: g.int8, want: g.int4 }, (t) => [
		t.grp,
		t.k
	])
	const Mark = g.mutable(Groups, "Mark", { grp: g.int8, k: g.int8, weight: g.int4 }, (t) => [
		t.grp,
		t.k
	])
	const Waiver = g.mutable(Groups, "Waiver", { grp: g.int8, k: g.int8 }, (t) => [t.grp, t.k])
	const Strict = g.mutable(Groups, "Strict", { grp: g.int8 }, (t) => [t.grp])
	const Audited = g.mutable(Groups, "Audited", { grp: g.int8 }, (t) => [t.grp])
	const Weighed = g.mutable(Groups, "Weighed", { grp: g.int8 }, (t) => [t.grp])

	const Unsettled = g.derivedRelationKeyed(
		"Unsettled",
		(r) => {
			const { grp, k } = r.vars({ i: Item }).i
			return r
				.atom(Item, { grp, k })
				.select(r.antijoin(Mark, { grp, k }))
				.select(r.antijoin(Waiver, { grp, k }))
				.project({ grp, k })
		},
		(r) => [r.grp, r.k]
	)
	const StrictUnmarked = g.derivedRelationKeyed(
		"StrictUnmarked",
		(r) => {
			const { grp, k } = r.vars({ i: Item }).i
			return r
				.atom(Item, { grp, k })
				.atom(Strict, { grp })
				.select(r.antijoin(Mark, { grp, k }))
				.project({ grp, k })
		},
		(r) => [r.grp, r.k]
	)
	const AuditedUnmarked = g.derivedRelationKeyed(
		"AuditedUnmarked",
		(r) => {
			const { grp, k } = r.vars({ i: Item }).i
			return r
				.atom(Item, { grp, k })
				.atom(Audited, { grp })
				.select(r.antijoin(Mark, { grp, k }))
				.project({ grp, k })
		},
		(r) => [r.grp, r.k]
	)
	const AuditedGroupUnmarked = g.derivedRelationKeyed(
		"AuditedGroupUnmarked",
		(r) => {
			const { grp } = r.vars({ u: AuditedUnmarked }).u
			return r.atom(AuditedUnmarked, { grp }).project({ grp })
		},
		(r) => [r.grp]
	)
	const Unweighed = g.derivedRelationKeyed(
		"Unweighed",
		(r) => {
			const { grp, k, want } = r.vars({ i: Item }).i
			return r
				.atom(Item, { grp, k, want })
				.atom(Weighed, { grp })
				.select(r.antijoin(Mark, { grp, k, weight: want }))
				.project({ grp, k })
		},
		(r) => [r.grp, r.k]
	)

	const NoUnsettled =
		form === "derived"
			? g.denialConstraint("NoUnsettled", g.hidden, (r) => {
					const { grp, k } = r.vars({ u: Unsettled }).u
					return r.atom(Unsettled, { grp, k }).project({ grp, k })
				})
			: g.denialConstraint("NoUnsettled", g.hidden, (r) => {
					const { grp, k } = r.vars({ i: Item }).i
					return r
						.atom(Item, { grp, k })
						.select(r.antijoin(Mark, { grp, k }))
						.select(r.antijoin(Waiver, { grp, k }))
						.project({ grp, k })
				})
	const NoStrictUnmarked =
		form === "derived"
			? g.denialConstraint("NoStrictUnmarked", g.hidden, (r) => {
					const { grp, k } = r.vars({ u: StrictUnmarked }).u
					return r.atom(StrictUnmarked, { grp, k }).project({ grp, k })
				})
			: g.denialConstraint("NoStrictUnmarked", g.hidden, (r) => {
					const { grp, k } = r.vars({ i: Item }).i
					return r
						.atom(Item, { grp, k })
						.atom(Strict, { grp })
						.select(r.antijoin(Mark, { grp, k }))
						.project({ grp, k })
				})
	const NoAuditedGroupUnmarked =
		form === "derived"
			? g.denialConstraint("NoAuditedGroupUnmarked", g.hidden, (r) => {
					const { grp } = r.vars({ u: AuditedGroupUnmarked }).u
					return r.atom(AuditedGroupUnmarked, { grp }).project({ grp })
				})
			: g.denialConstraint("NoAuditedGroupUnmarked", g.hidden, (r) => {
					const { grp, k } = r.vars({ i: Item }).i
					return r
						.atom(Item, { grp, k })
						.atom(Audited, { grp })
						.select(r.antijoin(Mark, { grp, k }))
						.project({ grp })
				})
	const NoUnweighed =
		form === "derived"
			? g.denialConstraint("NoUnweighed", g.hidden, (r) => {
					const { grp, k } = r.vars({ u: Unweighed }).u
					return r.atom(Unweighed, { grp, k }).project({ grp, k })
				})
			: g.denialConstraint("NoUnweighed", g.hidden, (r) => {
					const { grp, k, want } = r.vars({ i: Item }).i
					return r
						.atom(Item, { grp, k, want })
						.atom(Weighed, { grp })
						.select(r.antijoin(Mark, { grp, k, weight: want }))
						.project({ grp, k })
				})

	const Laws = g.schema(
		root,
		[
			Item,
			Mark,
			Waiver,
			Strict,
			Audited,
			Weighed,
			Unsettled,
			StrictUnmarked,
			AuditedUnmarked,
			AuditedGroupUnmarked,
			Unweighed
		],
		[Groups, NoUnsettled, NoStrictUnmarked, NoAuditedGroupUnmarked, NoUnweighed]
	)

	const stock = g.updateProgram(
		"stock",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ items: g.tuplesOf(Item), marks: g.tuplesOf(Mark), waivers: g.tuplesOf(Waiver) })
			.changes((u, p) => [
				u.insert(Item, p.items),
				u.insert(Mark, p.marks),
				u.insert(Waiver, p.waivers)
			]),
		[],
		[],
		() => []
	)
	const restrict = g.updateProgram(
		"restrict",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ groups: g.tuplesOf(Strict) })
			.changes((u, p) => [u.insert(Strict, p.groups)]),
		[],
		[],
		() => []
	)
	const audit = g.updateProgram(
		"audit",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ groups: g.tuplesOf(Audited) })
			.changes((u, p) => [u.insert(Audited, p.groups)]),
		[],
		[],
		() => []
	)
	const weigh = g.updateProgram(
		"weigh",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ groups: g.tuplesOf(Weighed) })
			.changes((u, p) => [u.insert(Weighed, p.groups)]),
		[],
		[],
		() => []
	)
	const unmark = g.updateProgram(
		"unmark",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ marks: g.keysOf(Mark) })
			.changes((u, p) => [u.delete(Mark, p.marks)]),
		[],
		[],
		() => []
	)
	const unwaive = g.updateProgram(
		"unwaive",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ waivers: g.keysOf(Waiver) })
			.changes((u, p) => [u.delete(Waiver, p.waivers)]),
		[],
		[],
		() => []
	)
	const discard = g.updateProgram(
		"discard",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ items: g.keysOf(Item), marks: g.keysOf(Mark) })
			.changes((u, p) => [u.delete(Item, p.items), u.delete(Mark, p.marks)]),
		[],
		[],
		() => []
	)
	const remark = g.updateProgram(
		"remark",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ marks: g.tuplesOf(Mark) })
			.changes((u, p) => [u.put(Mark, p.marks)]),
		[],
		[],
		() => []
	)
	const reweigh = g.updateProgram(
		"reweigh",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ marks: g.tuplesOf(Mark) })
			.changes((u, p) => [u.update(Mark, p.marks)]),
		[],
		[],
		() => []
	)

	const writer = g.principal(
		"writer",
		Laws,
		[],
		[],
		[stock, restrict, audit, weigh, unmark, unwaive, discard, remark, reweigh],
		[],
		[],
		[
			g.policy(Item, g.allTuples),
			g.policy(Mark, g.allTuples),
			g.policy(Waiver, g.allTuples),
			g.policy(Strict, g.allTuples),
			g.policy(Audited, g.allTuples),
			g.policy(Weighed, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", Laws, [writer], 4, 10_000)

	const module = `${root}.schema.ts`
	const described = descOf(repoRoot, [
		{ module, export: root, value: Laws },
		{ module, export: "stock", value: stock },
		{ module, export: "restrict", value: restrict },
		{ module, export: "audit", value: audit },
		{ module, export: "weigh", value: weigh },
		{ module, export: "unmark", value: unmark },
		{ module, export: "unwaive", value: unwaive },
		{ module, export: "discard", value: discard },
		{ module, export: "remark", value: remark },
		{ module, export: "reweigh", value: reweigh },
		{ module, export: "writer", value: writer },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", `${root} describes cleanly`)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** The module `./<root>.schema.g.js` imported, each named program's statement text printed as one JSON line. */
const statementsPrinter = (root: string): string =>
	Arr.join(
		[
			`import * as m from "./${root}.schema.g.js"`,
			`console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((n) => [n, m[n].calls.writer.statement.text]))))`
		],
		"\n"
	)

/**
 * Both installations in one database, and `public.law_program` naming each program's write function: the generated
 * module states it, the catalogue names it by a hash alone.
 */
const lawsTemplate = Template.database({
	declaredIn: import.meta,
	name: "derived-law-delete",
	content:
		"LawDerived and LawWritten installed: four laws over antijoins, as atoms of derived relations and written out",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const { dir, descs } = yield* projectOf(
				repoRoot,
				Arr.map(forms, (form) => [rootOf(form), lawsInput(form)] as const)
			)
			for (const argv of [
				["migrate", "new", "grizzle.config.ts", "init"],
				["generate", "grizzle.config.ts"]
			]) {
				const ran = yield* grizzleDescribed(repoRoot, dir, descs, argv, target.member, target.name)
				assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
			}
			const admin = yield* client(target.member, target.name)
			yield* query(
				admin,
				"CREATE TABLE public.law_program (root text NOT NULL, program text NOT NULL, fn text NOT NULL, PRIMARY KEY (root, program))"
			)
			for (const form of forms) {
				const root = rootOf(form)
				const initDir = `${dir}/migrations/${root}/1_init`
				const files = Arr.sort(
					Arr.filter(yield* fs.readDirectory(initDir), (name) => SQL_FILE.test(name)),
					Order.String
				)
				for (const file of files) {
					const sql = yield* fs.readFileString(`${initDir}/${file}`)
					yield* Effect.promise(() => admin.query(installable(sql)))
				}
				const printed = yield* node(
					dir,
					statementsPrinter(root),
					programs,
					target.member,
					target.name,
					asSuperuser
				)
				assert.equal(
					printed.status,
					0,
					`importing ${root}'s generated module: ${Arr.join(printed.lines, "; ")}`
				)
				const statements = printedJson(printed)
				for (const program of programs) {
					const text = memberAt(statements, program).pipe(
						Option.filter((v): v is string => typeof v === "string"),
						Option.getOrElse(() => assert.fail(`${root}'s ${program} has no statement text`))
					)
					const fn = defined(
						WRITE_FUNCTION.exec(text)?.[1],
						`${root}'s ${program} calls a write function: ${text}`
					)
					yield* Effect.promise(() =>
						admin.query("INSERT INTO public.law_program (root, program, fn) VALUES ($1, $2, $3)", [
							root,
							program,
							fn
						])
					)
				}
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

/** A key of `Item`, `Mark` and `Waiver`. */
interface Key {
	readonly grp: number
	readonly k: number
}

/** A tuple of `Item`. */
interface Item extends Key {
	readonly want: number
}

/** A tuple of `Mark`. */
interface Mark extends Key {
	readonly weight: number
}

/** What both installations hold, as the model keeps it. */
interface Store {
	readonly items: ReadonlyArray<Item>
	readonly marks: ReadonlyArray<Mark>
	readonly waivers: ReadonlyArray<Key>
	readonly stricts: ReadonlyArray<number>
	readonly auditeds: ReadonlyArray<number>
	readonly weigheds: ReadonlyArray<number>
}

const emptyStore: Store = {
	items: [],
	marks: [],
	waivers: [],
	stricts: [],
	auditeds: [],
	weigheds: []
}

/** One call of a write program. A `discard` deletes each key's `Item` and its `Mark`. */
type Op =
	| {
			readonly kind: "stock"
			readonly items: ReadonlyArray<Item>
			readonly marks: ReadonlyArray<Mark>
			readonly waivers: ReadonlyArray<Key>
	  }
	| { readonly kind: "restrict" | "audit" | "weigh"; readonly groups: ReadonlyArray<number> }
	| { readonly kind: "unmark" | "unwaive" | "discard"; readonly keys: ReadonlyArray<Key> }
	| { readonly kind: "remark" | "reweigh"; readonly marks: ReadonlyArray<Mark> }

const sameKey = (a: Key, b: Key): boolean => a.grp === b.grp && a.k === b.k

const among = (keys: ReadonlyArray<Key>, key: Key): boolean =>
	Arr.some(keys, (other) => sameKey(other, key))

const without = <A extends Key>(
	tuples: ReadonlyArray<A>,
	keys: ReadonlyArray<Key>
): ReadonlyArray<A> => Arr.filter(tuples, (tuple) => !among(keys, tuple))

/** The store `op` leaves of `store`, were it admitted. */
const applied = (store: Store, op: Op): Store => {
	switch (op.kind) {
		case "stock":
			return {
				...store,
				items: [...store.items, ...op.items],
				marks: [...store.marks, ...op.marks],
				waivers: [...store.waivers, ...op.waivers]
			}
		case "restrict":
			return { ...store, stricts: [...store.stricts, ...op.groups] }
		case "audit":
			return { ...store, auditeds: [...store.auditeds, ...op.groups] }
		case "weigh":
			return { ...store, weigheds: [...store.weigheds, ...op.groups] }
		case "unmark":
			return { ...store, marks: without(store.marks, op.keys) }
		case "unwaive":
			return { ...store, waivers: without(store.waivers, op.keys) }
		case "discard":
			return {
				...store,
				items: without(store.items, op.keys),
				marks: without(store.marks, op.keys)
			}
		case "remark":
		case "reweigh":
			return { ...store, marks: [...without(store.marks, op.marks), ...op.marks] }
	}
}

/** A law a store breaks: the rows of its body, each as PostgreSQL writes the reported key, in text order. */
interface Broken {
	readonly law: Law
	readonly rows: ReadonlyArray<string>
}

const keyText = (key: Key): string => `(${key.grp},${key.k})`

const groupText = (grp: number): string => `(${grp})`

/** The laws `store` breaks, each with its body's rows. */
const brokenOf = (store: Store): ReadonlyArray<Broken> => {
	const unmarked = Arr.filter(store.items, (item) => !among(store.marks, item))
	const under = (guard: ReadonlyArray<number>) => (item: Item) =>
		Arr.some(guard, (grp) => grp === item.grp)
	const laws: ReadonlyArray<Broken> = [
		{
			law: "NoUnsettled",
			rows: Arr.map(
				Arr.filter(unmarked, (item) => !among(store.waivers, item)),
				keyText
			)
		},
		{ law: "NoStrictUnmarked", rows: Arr.map(Arr.filter(unmarked, under(store.stricts)), keyText) },
		{
			law: "NoAuditedGroupUnmarked",
			rows: Arr.dedupe(
				Arr.map(Arr.filter(unmarked, under(store.auditeds)), (item) => groupText(item.grp))
			)
		},
		{
			law: "NoUnweighed",
			rows: Arr.map(
				Arr.filter(
					Arr.filter(store.items, under(store.weigheds)),
					(item) =>
						!Arr.some(store.marks, (mark) => sameKey(mark, item) && mark.weight === item.want)
				),
				keyText
			)
		}
	]
	return Arr.filter(
		Arr.map(laws, (broken): Broken => ({
			law: broken.law,
			rows: Arr.sort(broken.rows, Order.String)
		})),
		(broken) => Arr.isReadonlyArrayNonEmpty(broken.rows)
	)
}

/** The store after `op` is called on `store`: what it leaves where that breaks no law, and `store` where it does. */
const after = (store: Store, op: Op): Store => {
	const left = applied(store, op)
	return Arr.isReadonlyArrayNonEmpty(brokenOf(left)) ? store : left
}

type Feature =
	| "a delete of a mark refused"
	| "a delete of a mark admitted"
	| "a delete of several marks refused for some"
	| "a delete refused by NoUnsettled alone"
	| "a delete refused by NoStrictUnmarked alone"
	| "a delete refused by NoAuditedGroupUnmarked alone"
	| "a delete refused by NoUnweighed alone"
	| "a delete refused under every law"
	| "a delete of a waiver refused"
	| "a delete of a waiver admitted"
	| "a mark deleted with its item"
	| "a put of a mark refused"
	| "a put of a mark admitted"
	| "an update of a mark refused"
	| "an update of a mark admitted"

/** What a law refusing a delete alone is noted as. */
const aloneOf = (law: Law): Feature => {
	switch (law) {
		case "NoUnsettled":
			return "a delete refused by NoUnsettled alone"
		case "NoStrictUnmarked":
			return "a delete refused by NoStrictUnmarked alone"
		case "NoAuditedGroupUnmarked":
			return "a delete refused by NoAuditedGroupUnmarked alone"
		case "NoUnweighed":
			return "a delete refused by NoUnweighed alone"
	}
}

/** What a call of `op` on `store` reaches, by the model alone. */
const reachedBy = (store: Store, op: Op): ReadonlyArray<Feature> => {
	const broken = brokenOf(applied(store, op))
	const refused = Arr.isReadonlyArrayNonEmpty(broken)
	switch (op.kind) {
		case "stock":
		case "restrict":
		case "audit":
		case "weigh":
			return []
		case "unmark": {
			const lawful = Arr.filter(
				op.keys,
				(key) =>
					!Arr.isReadonlyArrayNonEmpty(brokenOf(applied(store, { kind: "unmark", keys: [key] })))
			)
			const [only] = broken
			return [
				refused ? "a delete of a mark refused" : "a delete of a mark admitted",
				...(refused && Arr.isReadonlyArrayNonEmpty(lawful)
					? (["a delete of several marks refused for some"] as const)
					: []),
				...(only !== undefined && broken.length === 1 ? [aloneOf(only.law)] : []),
				...(broken.length === 4 ? (["a delete refused under every law"] as const) : [])
			]
		}
		case "unwaive":
			return [refused ? "a delete of a waiver refused" : "a delete of a waiver admitted"]
		case "discard":
			return ["a mark deleted with its item"]
		case "remark":
			return [refused ? "a put of a mark refused" : "a put of a mark admitted"]
		case "reweigh":
			return [refused ? "an update of a mark refused" : "an update of a mark admitted"]
	}
}

const groups = [1, 2] as const
const places = [1, 2, 3] as const
const levels = [1, 2] as const

const allKeys: ReadonlyArray<Key> = Arr.flatMap(groups, (grp) =>
	Arr.map(places, (k) => ({ grp, k }))
)

/** The level that is not `level`. */
const otherLevel = (level: number): number => (level === 1 ? 2 : 1)

const keyOf = (key: Key): Key => ({ grp: key.grp, k: key.k })

/** The mark that weighs `item` as it wants. */
const rightMark = (item: Item): Mark => ({ grp: item.grp, k: item.k, weight: item.want })

/** The mark that weighs `item` as it does not want. */
const wrongMark = (item: Item): Mark => ({
	grp: item.grp,
	k: item.k,
	weight: otherLevel(item.want)
})

/** One of `values`, which holds at least one. */
const oneOfThese =
	<A>(values: ReadonlyArray<A>): Gen<A> =>
	(s) =>
		Arr.getUnsafe(values, s.draw(int(0, values.length - 1)))

/** One or two of `values`, each at most once, which holds at least one. */
const someOf = <A>(values: ReadonlyArray<A>): Gen<ReadonlyArray<A>> =>
	shuffled(values, { min: 1, max: Math.min(2, values.length) })

const itemGen: Gen<Item> = (s) => ({
	grp: s.draw(element(groups)),
	k: s.draw(element(places)),
	want: s.draw(element(levels))
})

/** How a stocked item is settled: by a mark, a waiver, both, or neither (which `NoUnsettled` refuses). */
type Settlement = "marked" | "waived" | "both" | "bare"

const settlementGen: Gen<Settlement> = weighted<Settlement>([
	[5, constant<Settlement>("marked")],
	[3, constant<Settlement>("waived")],
	[3, constant<Settlement>("both")],
	[1, constant<Settlement>("bare")]
])

/** A stock of one or two items `store` lacks, each settled as drawn, no key inserted that `store` holds. */
const stockOf =
	(store: Store, free: ReadonlyArray<Key>): Gen<Op> =>
	(s) => {
		const drawn = Arr.map(s.draw(someOf(free)), (key) => {
			const item: Item = { ...key, want: s.draw(element(levels)) }
			const settlement = s.draw(settlementGen)
			const right = s.draw(int(0, 3)) > 0
			return { item, settlement, mark: right ? rightMark(item) : wrongMark(item) }
		})
		return {
			kind: "stock",
			items: Arr.map(drawn, (d) => d.item),
			marks: Arr.flatMap(drawn, (d) =>
				(d.settlement === "marked" || d.settlement === "both") && !among(store.marks, d.item)
					? [d.mark]
					: []
			),
			waivers: Arr.flatMap(drawn, (d) =>
				(d.settlement === "waived" || d.settlement === "both") && !among(store.waivers, d.item)
					? [keyOf(d.item)]
					: []
			)
		}
	}

/** A mark at each of one or two of `keys`, its weight drawn. */
const marksAt =
	(keys: ReadonlyArray<Key>): Gen<ReadonlyArray<Mark>> =>
	(s) =>
		Arr.map(s.draw(someOf(keys)), (key) => ({ ...keyOf(key), weight: s.draw(element(levels)) }))

/**
 * One call `store` admits or a law refuses, and nothing else refuses: it inserts no key the store holds, deletes and
 * updates only keys it holds, and names no key twice.
 */
const opOf =
	(store: Store): Gen<Op> =>
	(s) => {
		const free = Arr.filter(allKeys, (key) => !among(store.items, key))
		const guardless = (guard: ReadonlyArray<number>) =>
			Arr.filter(groups, (grp) => !Arr.some(guard, (held) => held === grp))
		const marked = Arr.filter(store.items, (item) => among(store.marks, item))
		const conditional: ReadonlyArray<readonly [Weight, ReadonlyArray<unknown>, Gen<Op>]> = [
			[6, free, stockOf(store, free)],
			[
				1,
				guardless(store.stricts),
				(d) => ({ kind: "restrict", groups: [d.draw(oneOfThese(guardless(store.stricts)))] })
			],
			[
				1,
				guardless(store.auditeds),
				(d) => ({ kind: "audit", groups: [d.draw(oneOfThese(guardless(store.auditeds)))] })
			],
			[
				1,
				guardless(store.weigheds),
				(d) => ({ kind: "weigh", groups: [d.draw(oneOfThese(guardless(store.weigheds)))] })
			],
			[
				6,
				store.marks,
				(d) => ({ kind: "unmark", keys: Arr.map(d.draw(someOf(store.marks)), keyOf) })
			],
			[3, store.waivers, (d) => ({ kind: "unwaive", keys: d.draw(someOf(store.waivers)) })],
			[2, marked, (d) => ({ kind: "discard", keys: Arr.map(d.draw(someOf(marked)), keyOf) })],
			[2, store.marks, (d) => ({ kind: "reweigh", marks: d.draw(marksAt(store.marks)) })]
		]
		return s.draw(
			weighted<Op>([
				[2, (d) => ({ kind: "remark", marks: d.draw(marksAt(allKeys)) })],
				...Arr.flatMap(conditional, ([weight, needed, gen]): ReadonlyArray<Weighted<Op>> =>
					Arr.isReadonlyArrayNonEmpty(needed) ? [[weight, gen]] : []
				)
			])
		)
	}

/** Between one and eight calls from the empty store, each drawn against the store the calls before it leave. */
const opsGen: Gen<ReadonlyArray<Op>> = (s) => {
	const length = s.draw(int(1, 8))
	const ops: Array<Op> = []
	let store = emptyStore
	for (let index = 0; index < length; index += 1) {
		const op = s.draw(opOf(store))
		ops.push(op)
		store = after(store, op)
	}
	return ops
}

/** A stock of the one item `item` with `marks` and `waivers`. */
const stocked = (item: Item, marks: ReadonlyArray<Mark>, waivers: ReadonlyArray<Key>): Op => ({
	kind: "stock",
	items: [item],
	marks,
	waivers
})

const unmarked = (keys: ReadonlyArray<Key>): Op => ({ kind: "unmark", keys: Arr.map(keys, keyOf) })

/** A marked and waived item under the guard `guard` alone, then its mark deleted: that guard's law alone refuses. */
const guardedUnmark =
	(guard: "restrict" | "audit" | "weigh"): Gen<ReadonlyArray<Op>> =>
	(s) => {
		const item = s.draw(itemGen)
		return [
			stocked(item, [rightMark(item)], [keyOf(item)]),
			{ kind: guard, groups: [item.grp] },
			unmarked([item])
		]
	}

const aimedOps = aimed<ReadonlyArray<Op>, Feature>(opsGen, {
	"a delete of a mark refused": (s) => {
		const item = s.draw(itemGen)
		return [stocked(item, [rightMark(item)], []), unmarked([item])]
	},
	"a delete of a mark admitted": (s) => {
		const item = s.draw(itemGen)
		return [stocked(item, [rightMark(item)], [keyOf(item)]), unmarked([item])]
	},
	"a delete of several marks refused for some": (s) => {
		const grp = s.draw(element(groups))
		const [first, second] = s.draw(shuffled(places, { min: 2, max: 2 }))
		const waived: Item = { grp, k: defined(first, "a first place"), want: s.draw(element(levels)) }
		const bare: Item = { grp, k: defined(second, "a second place"), want: s.draw(element(levels)) }
		return [
			{
				kind: "stock",
				items: [waived, bare],
				marks: [rightMark(waived), rightMark(bare)],
				waivers: [keyOf(waived)]
			},
			unmarked(s.draw(shuffled([waived, bare], { min: 2, max: 2 })))
		]
	},
	"a delete refused by NoUnsettled alone": (s) => {
		const item = s.draw(itemGen)
		return [stocked(item, [rightMark(item)], []), unmarked([item])]
	},
	"a delete refused by NoStrictUnmarked alone": guardedUnmark("restrict"),
	"a delete refused by NoAuditedGroupUnmarked alone": guardedUnmark("audit"),
	"a delete refused by NoUnweighed alone": guardedUnmark("weigh"),
	"a delete refused under every law": (s) => {
		const item = s.draw(itemGen)
		return [
			stocked(item, [rightMark(item)], []),
			{ kind: "restrict", groups: [item.grp] },
			{ kind: "audit", groups: [item.grp] },
			{ kind: "weigh", groups: [item.grp] },
			unmarked([item])
		]
	},
	"a delete of a waiver refused": (s) => {
		const item = s.draw(itemGen)
		return [stocked(item, [], [keyOf(item)]), { kind: "unwaive", keys: [keyOf(item)] }]
	},
	"a delete of a waiver admitted": (s) => {
		const item = s.draw(itemGen)
		return [
			stocked(item, [rightMark(item)], [keyOf(item)]),
			{ kind: "unwaive", keys: [keyOf(item)] }
		]
	},
	"a mark deleted with its item": (s) => {
		const item = s.draw(itemGen)
		return [stocked(item, [rightMark(item)], []), { kind: "discard", keys: [keyOf(item)] }]
	},
	"a put of a mark refused": (s) => {
		const item = s.draw(itemGen)
		return [
			stocked(item, [rightMark(item)], []),
			{ kind: "weigh", groups: [item.grp] },
			{ kind: "remark", marks: [wrongMark(item)] }
		]
	},
	"a put of a mark admitted": (s) => {
		const item = s.draw(itemGen)
		return [
			stocked(item, [wrongMark(item)], []),
			{ kind: "remark", marks: [rightMark(item)] },
			{ kind: "weigh", groups: [item.grp] }
		]
	},
	"an update of a mark refused": (s) => {
		const item = s.draw(itemGen)
		return [
			stocked(item, [rightMark(item)], []),
			{ kind: "weigh", groups: [item.grp] },
			{ kind: "reweigh", marks: [wrongMark(item)] }
		]
	},
	"an update of a mark admitted": (s) => {
		const item = s.draw(itemGen)
		return [stocked(item, [rightMark(item)], []), { kind: "reweigh", marks: [wrongMark(item)] }]
	}
})

/** One parameter of a write function: whose it is, and its ROW-ABI composite array type. */
interface Param {
	readonly root: string
	readonly program: string
	readonly fn: string
	readonly arrayType: string
	readonly elemType: string
	readonly attributes: ReadonlyArray<string>
}

/** Every parameter of every program's write function, each function's in its positional order. */
const paramsOf = (pg: Pg.Client) =>
	Effect.map(
		query(
			pg,
			`SELECT l.root, l.program, l.fn, pg_catalog.format_type(t.oid, NULL), pg_catalog.format_type(e.oid, NULL), (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = e.typrelid AND a.attnum > 0 AND NOT a.attisdropped) FROM public.law_program AS l JOIN pg_catalog.pg_proc AS p ON p.oid = l.fn::pg_catalog.regproc, LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) JOIN pg_catalog.pg_type AS t ON t.oid = u.arg_oid JOIN pg_catalog.pg_type AS e ON e.oid = t.typelem ORDER BY l.root, l.program, u.ord`
		),
		(found) =>
			Arr.map(found, (row): Param => {
				const [root, program = "", fn = "", arrayType = "", elemType = "", attrs = ""] = Str.split(
					row,
					"|"
				)
				return { root, program, fn, arrayType, elemType, attributes: Str.split(attrs, ",") }
			})
	)

const int8 = (n: number): string => `${n}::int8`

const int4 = (n: number): string => `${n}::int4`

const keyRow = (key: Key): Readonly<Record<string, string>> => ({
	grp: int8(key.grp),
	k: int8(key.k)
})

const markRow = (mark: Mark): Readonly<Record<string, string>> => ({
	...keyRow(mark),
	weight: int4(mark.weight)
})

/** The rows `op` passes its program's parameter of `attributes`: a stock's three parameters differ by them. */
const rowsOf = (
	op: Op,
	attributes: ReadonlyArray<string>
): ReadonlyArray<Readonly<Record<string, string>>> => {
	const has = (attribute: string): boolean => Arr.some(attributes, (a) => a === attribute)
	switch (op.kind) {
		case "stock":
			return has("want")
				? Arr.map(op.items, (item) => ({ ...keyRow(item), want: int4(item.want) }))
				: has("weight")
					? Arr.map(op.marks, markRow)
					: Arr.map(op.waivers, keyRow)
		case "restrict":
		case "audit":
		case "weigh":
			return Arr.map(op.groups, (grp) => ({ grp: int8(grp) }))
		case "unmark":
		case "unwaive":
		case "discard":
			return Arr.map(op.keys, keyRow)
		case "remark":
		case "reweigh":
			return Arr.map(op.marks, markRow)
	}
}

/** The call of `op`'s write function in the installation `root`. */
const callOf = (params: ReadonlyArray<Param>, root: string, op: Op): string => {
	const mine = Arr.filter(params, (p) => p.root === root && p.program === op.kind)
	const fn = defined(Arr.head(mine).pipe(Option.getOrUndefined), `${root}'s ${op.kind}`).fn
	return `SELECT ${fn}(${Arr.join(
		Arr.map(mine, (p) => rowArraySql(p, rowsOf(op, p.attributes))),
		", "
	)})`
}

/** What a call answered: it committed, or it was refused with a SQLSTATE, a constraint and the rows it reports. */
type Verdict =
	| { readonly kind: "admitted" }
	| {
			readonly kind: "refused"
			readonly sqlstate: string
			readonly constraint: string
			readonly rows: ReadonlyArray<string>
	  }

/** `call` run as `role` in a transaction of its own, committed where it answers and rolled back where it is refused. */
const verdictOf = (pg: Pg.Client, role: string, call: string) =>
	Effect.gen(function* () {
		yield* begin(pg, role)
		const refusal = yield* Effect.promise(() =>
			pg.query(call).then(
				() => Option.none<{ sqlstate: string; constraint: string; detail: string }>(),
				(e: unknown) =>
					e instanceof Pg.DatabaseError
						? Option.some({
								sqlstate: String(e.code),
								constraint: e.constraint ?? "",
								detail: e.detail ?? ""
							})
						: Option.some({ sqlstate: "no server error", constraint: "", detail: String(e) })
			)
		)
		if (Option.isNone(refusal)) {
			yield* query(pg, "COMMIT")
			const admitted: Verdict = { kind: "admitted" }
			return admitted
		}
		yield* query(pg, "ROLLBACK")
		const { sqlstate, constraint, detail } = refusal.value
		const reported =
			sqlstate === "23514"
				? yield* Effect.promise(() =>
						pg.query({
							text: "SELECT u FROM pg_catalog.unnest($1::text[]) AS u",
							values: [detail],
							rowMode: "array"
						})
					)
				: { rows: [[detail]] }
		const refused: Verdict = {
			kind: "refused",
			sqlstate,
			constraint,
			rows: Arr.sort(
				Arr.map(reported.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(Arr.map(row, String), "|")
				),
				Order.String
			)
		}
		return refused
	})

/** What the model says a call leaving `broken` answers, given the law the installation named. */
const expectedOf = (broken: ReadonlyArray<Broken>, named: string): Verdict => {
	if (!Arr.isReadonlyArrayNonEmpty(broken)) {
		return { kind: "admitted" }
	}
	const law = defined(
		Arr.findFirst(broken, (b) => b.law === named).pipe(Option.getOrUndefined),
		`a law the write breaks (${Arr.join(
			Arr.map(broken, (b) => b.law),
			", "
		)}), not ${named}`
	)
	return { kind: "refused", sqlstate: "23514", constraint: law.law, rows: law.rows }
}

/** Each stored relation of an installation with its columns, and the model's tuples of it as `query` prints them. */
const tablesOf = (
	store: Store
): ReadonlyArray<readonly [string, string, ReadonlyArray<string>]> => [
	["Item", "grp, k, want", Arr.map(store.items, (i) => `${i.grp}|${i.k}|${i.want}`)],
	["Mark", "grp, k, weight", Arr.map(store.marks, (m) => `${m.grp}|${m.k}|${m.weight}`)],
	["Waiver", "grp, k", Arr.map(store.waivers, (w) => `${w.grp}|${w.k}`)],
	["Strict", "grp", Arr.map(store.stricts, String)],
	["Audited", "grp", Arr.map(store.auditeds, String)],
	["Weighed", "grp", Arr.map(store.weigheds, String)]
]

/**
 * A law over a derived relation answers every write as the same law written out over the stored relations does, and
 * as the model of the laws does: refused exactly when the write would leave a row of a law's body, naming a law it
 * breaks and that law's rows, and admitted otherwise, the tables left as the model's store.
 */
export const lawOverDerivedRelationRefusesAsItsWrittenBody = property.explore(aimedOps, {
	needs: { db: Database.fresh(lawsTemplate) },
	check:
		({ db }, c: Case<Feature>) =>
		(ops: ReadonlyArray<Op>) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const pg = yield* client(clone.member, clone.name)
					const params = yield* paramsOf(pg)
					const derivedRole = yield* readRole(pg, rootOf("derived"))
					const writtenRole = yield* readRole(pg, rootOf("written"))
					let store = emptyStore
					for (const [index, op] of ops.entries()) {
						for (const feature of reachedBy(store, op)) {
							c.note(feature)
						}
						const broken = brokenOf(applied(store, op))
						const derived = yield* verdictOf(pg, derivedRole, callOf(params, rootOf("derived"), op))
						const written = yield* verdictOf(pg, writtenRole, callOf(params, rootOf("written"), op))
						assert.deepEqual(
							derived,
							written,
							`call ${index} (${op.kind}): the law over the derived relation answers as its written body`
						)
						assert.deepEqual(
							derived,
							expectedOf(broken, derived.kind === "refused" ? derived.constraint : ""),
							`call ${index} (${op.kind}): the installation answers as the model of the laws`
						)
						store = after(store, op)
					}
					for (const form of forms) {
						for (const [table, columns, tuples] of tablesOf(store)) {
							assertThat(
								yield* query(pg, `SELECT ${columns} FROM "${rootOf(form)}"."${table}"`),
								multisetOf(tuples),
								`${rootOf(form)}.${table} holds the model's tuples`
							)
						}
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "the same laws with their bodies written out over the stored relations, and a model of the four laws over a store"
	},
	kept: [],
	kills: []
})
