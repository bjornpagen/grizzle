/**
 * Live PostgreSQL 19 verification of what stands of a domain's check PostgreSQL cannot validate, and of how the
 * oracle's catalog read states it (`catalogSql`).
 *
 * PostgreSQL validates a domain's check over the columns of the domain's own type alone: where a relation with
 * storage holds the domain inside another type (a composite's attribute, an array's element), `ALTER DOMAIN … VALIDATE
 * CONSTRAINT` answers 0A000 and the check stays unvalidated for good, enforced on every value cast from then on. An
 * online sum expansion widens the tags domain's check exactly there (the tags domain stands inside the sum's cell a
 * table holds), so `Migrate.Gate.addsPending` asks no validation of it and the migrated installation keeps
 * `convalidated = false` where a fresh one reads `true`.
 *
 * Each case builds one holder shape around a domain whose check is added NOT VALID (by hand, or by installing a sum
 * and expanding it online), asks PostgreSQL to validate every unvalidated check, and reads the catalog: a check reads
 * as unvalidated exactly where PostgreSQL validates it. The expanded sum's tags domain besides admits every declared
 * code and refuses the first undeclared one, and narrowing the sum back is refused with no folder written.
 *
 * Oracle: PostgreSQL 19 (`ALTER DOMAIN … VALIDATE CONSTRAINT`).
 */

import { catalogSql } from "@bjornpagen/grizzle-oracle/sql"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { asSuperuser, client, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the unvalidatable domain check test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-sum-expand-validity",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "SumValid"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["event.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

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
	[],
	[addItems],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const writers = g.loginRole("writers", ${root}, [writer], 4, 10_000)
`

/** The holder shapes: what holds the domain whose check stands unvalidated. */
const shapes = [
	"table-column",
	"free-composite",
	"held-composite",
	"held-cell",
	"expanded-sum"
] as const

type Shape = (typeof shapes)[number]

/** A shape built by hand: domain `v.d` and what holds it, then its check added NOT VALID. */
const builtByHand = (shape: Exclude<Shape, "expanded-sum">): string => {
	const holder = {
		"table-column": `CREATE TABLE v.t (x v.d);`,
		"free-composite": `CREATE TYPE v.c AS (x v.d);`,
		"held-composite": `CREATE TYPE v.c AS (x v.d); CREATE TABLE v.t (c v.c);`,
		"held-cell": `CREATE TYPE v.s AS (x v.d); CREATE TYPE v.c AS (tag v.d, slot v.s[]); CREATE DOMAIN v.cell AS v.c; CREATE TABLE v.t (cell v.cell);`
	}[shape]
	return `CREATE SCHEMA v; CREATE DOMAIN v.d AS int2; ${holder} ALTER DOMAIN v.d ADD CONSTRAINT k CHECK (VALUE >= 0) NOT VALID;`
}

/** Whether PostgreSQL validates a check of the shape's domain: only where no stored column holds it inside another type. */
const validates = (shape: Shape): boolean => shape === "table-column" || shape === "free-composite"

/** One cell of every unvalidated domain check of the database, a row each, in the checks' one order. */
const unvalidatedSql = (cell: string): string => `SELECT ${cell}
FROM pg_catalog.pg_constraint AS co
JOIN pg_catalog.pg_namespace AS n ON n.oid = co.connamespace
JOIN pg_catalog.pg_type AS t ON t.oid = co.contypid
JOIN pg_catalog.pg_namespace AS tn ON tn.oid = t.typnamespace
WHERE NOT co.convalidated
ORDER BY tn.nspname, t.typname, co.conname`

/** An unvalidated check's domain, its name, and what its catalog fact begins with. */
const domainCell = `pg_catalog.format('%I.%I', tn.nspname, t.typname)`
const constraintCell = `pg_catalog.quote_ident(co.conname)`
const factCell = `'constraint ' || n.nspname || '.' || co.conname || ' on - type ' || pg_catalog.format_type(co.contypid, NULL) || ' '`

/**
 * A block that asks PostgreSQL to validate `constraint` of `domain` and leaves the catalog as it stood: it always
 * raises, saying which answer PostgreSQL gave.
 */
const validationSql = (domain: string, constraint: string): string =>
	`DO $$ BEGIN ALTER DOMAIN ${domain} VALIDATE CONSTRAINT ${constraint}; RAISE EXCEPTION 'answer: validated'; EXCEPTION WHEN feature_not_supported THEN RAISE EXCEPTION 'answer: 0A000'; END $$`

const box = finite<Shape>((source) => source.draw(element(shapes)))

export const unvalidatableDomainCheckReadsAsValidated = property.exhaust(box, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...shapes] satisfies ReadonlyArray<Reached<Shape>>,
	check:
		({ db, checkout }, c: Case<Shape>) =>
		(shape) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(shape)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-sum-valid-${shape}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					const answered = (sql: string) =>
						client(member, database).pipe(
							Effect.flatMap((cl) =>
								Effect.promise(() =>
									cl.query(sql).then(
										() => "ok",
										(e: unknown) => String(e)
									)
								)
							),
							Effect.scoped
						)
					const run = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const ok = Effect.fn("ok")(function* (argv: ReadonlyArray<string>) {
						const r = yield* run(argv)
						assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
					})
					if (shape === "expanded-sum") {
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
						yield* fs.writeFileString(`${dir}/event.schema.ts`, schemaText(false))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* fs.writeFileString(`${dir}/event.schema.ts`, schemaText(true))
						yield* ok(["migrate", "new", "grizzle.config.ts", "expand"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					} else {
						assert.equal(yield* answered(builtByHand(shape)), "ok", `${shape}: the shape builds`)
					}
					const domains = yield* rows(member, database, unvalidatedSql(domainCell))
					const constraints = yield* rows(member, database, unvalidatedSql(constraintCell))
					const facts = yield* rows(member, database, unvalidatedSql(factCell))
					assert.deepEqual(
						domains,
						[shape === "expanded-sum" ? `"${root}"."EventKind"` : "v.d"],
						`${shape}: the one unvalidated check is the domain's`
					)
					const catalog = yield* rows(member, database, catalogSql)
					yield* Effect.forEach(
						Arr.zip(domains, Arr.zip(constraints, facts)),
						([domain, [constraint, fact]]) =>
							Effect.gen(function* () {
								const answer = yield* answered(validationSql(domain, constraint))
								assert.ok(
									Str.includes(validates(shape) ? "answer: validated" : "answer: 0A000")(answer),
									`${shape}: PostgreSQL ${validates(shape) ? "validates" : "refuses to validate"} ${constraint} of ${domain}: ${answer}`
								)
								const lines = Arr.filter(catalog, Str.startsWith(fact))
								assert.equal(
									lines.length,
									1,
									`${shape}: the catalog states ${constraint} once: ${fact}`
								)
								assert.deepEqual(
									Arr.map(lines, (line) => Str.includes("not valid")(Str.toLowerCase(line))),
									[validates(shape)],
									`${shape}: the catalog reads ${constraint} as unvalidated exactly where PostgreSQL validates it: ${Arr.join(lines, "\n")}`
								)
							})
					)
					if (shape === "expanded-sum") {
						const casts = yield* Effect.forEach(Arr.range(0, 4), (code) =>
							answered(`SELECT ${code}::"${root}"."EventKind"`)
						)
						assert.deepEqual(
							Arr.map(casts, (cast) =>
								Str.includes("violates check constraint")(cast) ? "refused" : cast
							),
							["ok", "ok", "ok", "ok", "refused"],
							"the unvalidated check admits every declared code and refuses the first undeclared one"
						)
						yield* fs.writeFileString(`${dir}/event.schema.ts`, schemaText(false))
						const narrowed = yield* run(["migrate", "new", "grizzle.config.ts", "narrow"])
						assert.ok(
							narrowed.status === 1 && Arr.some(narrowed.lines, Str.includes("GZ0090")),
							`narrowing the expanded sum is refused: ${Arr.join(narrowed.lines, "\n")}`
						)
						assert.deepEqual(
							yield* fs.readDirectory(`${dir}/migrations/${root}`),
							["1_v1", "2_expand"],
							"a refused narrowing writes no folder"
						)
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "PostgreSQL 19's ALTER DOMAIN VALIDATE CONSTRAINT: a check it refuses to validate is no difference between two catalogs"
	},
	box: "holder shape: table-column | free-composite | held-composite | held-cell | expanded-sum",
	show: (shape) => shape,
	kept: [],
	kills: []
})
