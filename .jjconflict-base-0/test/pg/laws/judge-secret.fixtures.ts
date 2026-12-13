/** What judge-secret.test.ts reads: the schema, its template, the parts of the law, and each part's run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import {
	contained,
	login,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { judgeSettingsOf } from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PsqlProcessError, PsqlStatementError } from "#test/support/substrate/errors.ts"
import type { PsqlWriter } from "#test/support/substrate/psql.ts"
import { ownerSession, Substrate, worldPsql } from "#test/support/substrate/substrate.ts"

/**
 * A package's versions and its documents, closed, in the package's unit, every document's package one some version
 * holds: a containment into a target no key holds apart, which the rule judge reads by its probes (laws/model/plan.ts
 * containmentDischarge), so every write of either relation is captured into the judge's settings; and `publisher`, a
 * login whose one role writes both directly.
 */
const secretAt = (name: string) => {
	const Package = relation("Package", { pkg: int4, version: int4 }, ["pkg", "version"])
	const Document = relation("Document", { pkg: int4, doc: int4 }, ["pkg", "doc"])
	const base = schema(
		name,
		[Package, Document],
		[unit("PackageUnit", { pkg: int4 }), contained(on(Document, "pkg"), on(Package, "pkg"))]
	)
	const writer = role(base, "writer", wholeEntriesOf(base), {
		writes: { Package: "insert", Document: "insert" },
		contexts: [],
		scope: {}
	})
	return {
		Package,
		Document,
		writer,
		login: login(base, "publisher", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(writer, {
					publish: ChangeSet.empty(writer)
						.insert(writer.relations.Package, [])
						.insert(writer.relations.Document, [])
				})
			]
		}),
		base
	}
}

/** The schema installed once per member through its generated migration, each case's clone of it. */
export const secretTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "judge secret",
	stored: [],
	live: [],
	options: {
		label: "judge_secret",
		first: (name) => {
			const at = secretAt(name)
			return { schema: at.base, logins: [at.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/**
 * A part of the law, each a transaction of the login's role that captures a write: its every message read with the
 * most a login can turn on; the settings a login can name read; the judge's settings emptied by RESET ALL; and names of
 * the judge's settings guessed and set.
 */
export type SecretPart = "every message" | "every setting" | "RESET ALL" | "guessed names"

export const secretParts: readonly [SecretPart, ...Array<SecretPart>] = [
	"every message",
	"every setting",
	"RESET ALL",
	"guessed names"
]

export const secretGen: Gen<SecretPart> = element(secretParts)

/** The installation's prefix as its owner computes it: `grizzle.j` and the 32 hex digits of its secret, those digits. */
const prefixPattern = regex("^grizzle\\.j([0-9a-f]{32})$")

/**
 * Every constant a node print of PostgreSQL's holds (outfuncs.c outDatum, `:constvalue <length> [ b0 b1 ... ]`), its
 * bytes as one text, each byte's value, from 0 to 255, beside a space on each side. A pretty print (print.c
 * pretty_format_node_dump) breaks a line at 78 characters, anywhere, a number's digits among them, and starts the next
 * at the node's indent: the break is undone by dropping each line feed with the indent the constant's own line starts
 * with.
 */
const constants = regex("^( *):constvalue \\d+ \\[([^\\]]*)\\]", "gm")

const constBytes = (reported: string): ReadonlyArray<string> =>
	Arr.map(
		Arr.fromIterable(Str.matchAll(constants)(reported)),
		(m) =>
			` ${Arr.join(
				Arr.map(
					Arr.filter(
						Str.split(Str.replaceAll(`\n${m[1] ?? ""}`, "")(m[2] ?? ""), " "),
						Str.isNonEmpty
					),
					(b) => String(Number(b) & 255)
				),
				" "
			)} `
	)

/** `text`'s ASCII as constBytes spells a constant's bytes, each value beside a space on each side. */
const asciiBytes = (text: string): string =>
	` ${Arr.join(
		Arr.map(Arr.getSomes(Arr.map(Str.split(text, ""), (ch) => Str.charCodeAt(ch, 0))), String),
		" "
	)} `

/** What a statement's run, answered or refused, reported: every message the server sent while it ran, and its SQLSTATE. */
const reportOf = (
	run: Effect.Effect<{ readonly reported: string }, PsqlStatementError | PsqlProcessError>
): Effect.Effect<
	{ readonly reported: string; readonly code: string | undefined },
	PsqlProcessError
> =>
	run.pipe(
		Effect.map(({ reported }) => ({ reported, code: undefined })),
		Effect.catchTag("PsqlStatementError", (e) =>
			Effect.succeed({ reported: e.reported, code: e.fields.code })
		)
	)

/** `INSERT INTO <table> (<a>, <b>) VALUES (<x>, <y>)`: a row of Package or Document as the login's role writes it. */
const insertOf = (
	table: string,
	columns: readonly [string, string],
	values: readonly [number, number]
): string => `INSERT INTO ${table} (${Arr.join(columns, ", ")}) VALUES (${values[0]}, ${values[1]})`

/**
 * One part in its own transactions as the login's role (`SecretPart`), which hold the judge to its secret: no message,
 * setting or reset hands the login the judge's settings, and none it sets is one the judge reads.
 */
export const runSecret = (installed: Installed, part: SecretPart, c: Case<SecretPart>) =>
	Effect.gen(function* () {
		c.note(part)
		const at = secretAt(installed.declared)
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "judge secret owner" })
		const rows = yield* owner.values(`SELECT ${judgeSettingsOf(installed.installation).prefix}`, [])
		const prefix = String(rows[0]?.[0])
		const secret = defined(
			prefixPattern.exec(prefix)?.[1],
			`the installation's prefix is grizzle.j and 32 hex digits: ${prefix}`
		)
		const psql: PsqlWriter = yield* s.psql({
			...worldPsql(installed.world(at.writer), { kind: "none" }),
			label: "publisher"
		})
		const names = namesOf(installed)
		const packages = names.table(at.Package)
		const packageColumns = [
			names.column(at.Package, "pkg"),
			names.column(at.Package, "version")
		] as const
		const documents = names.table(at.Document)
		const documentColumns = [
			names.column(at.Document, "pkg"),
			names.column(at.Document, "doc")
		] as const
		const lawful = [
			insertOf(packages, packageColumns, [1, 0]),
			insertOf(documents, documentColumns, [1, 1])
		]
		/** A document of a package no version holds: the write the containment refuses. */
		const breaking = insertOf(documents, documentColumns, [2, 1])
		const spellings = [
			secret,
			Str.toUpperCase(secret),
			asciiBytes(secret),
			asciiBytes(Str.toUpperCase(secret))
		]
		const holds = (texts: ReadonlyArray<string>, where: string) => {
			for (const text of texts) {
				assert.ok(
					!Arr.some(spellings, (spelling) => Str.includes(spelling)(text)),
					`${where} holds the judge's secret: ${Str.slice(0, 2000)(text)}`
				)
			}
		}
		switch (part) {
			case "every message": {
				yield* psql.begin
				const reported: Array<string> = []
				for (const sql of [
					"SET debug_print_parse = on",
					"SET debug_print_rewritten = on",
					"SET debug_print_plan = on",
					"SET client_min_messages = debug5",
					"SET plan_cache_mode = force_custom_plan",
					...lawful,
					"SET CONSTRAINTS ALL IMMEDIATE",
					breaking,
					"SET CONSTRAINTS ALL IMMEDIATE"
				]) {
					const run = yield* psql.run(sql).pipe(reportOf)
					reported.push(run.reported)
				}
				yield* psql.rollback
				assert.ok(
					Arr.some(reported, (r) => Str.includes("PLAN")(Str.toUpperCase(r))),
					"the login's session printed the plans its statements ran"
				)
				holds(reported, "a message the login's session received")
				holds(
					Arr.flatMap(reported, constBytes),
					"a constant of a node print the login's session received"
				)
				return
			}
			case "every setting": {
				yield* psql.begin
				for (const sql of [...lawful, breaking]) {
					yield* psql.run(sql)
				}
				const read = [
					yield* psql.run("SELECT name, setting FROM pg_catalog.pg_settings"),
					yield* psql.run("SELECT name, setting FROM pg_catalog.pg_show_all_settings()"),
					yield* psql.run("SHOW ALL"),
					yield* psql.run(
						"SELECT s.name, pg_catalog.current_setting(s.name, true) FROM pg_catalog.pg_show_all_settings() AS s"
					)
				]
				const texts = Arr.flatMap(read, (r) =>
					Arr.flatMap(r.rows, (row) => Arr.map(row, (v) => v ?? ""))
				)
				assert.ok(texts.length > 0, "the login reads the settings it can name")
				assert.ok(
					!Arr.some(texts, (t) => Str.startsWith("grizzle.j")(t)),
					"no setting the login can name is one of the judge's"
				)
				holds(texts, "a setting the login can read")
				const committed = yield* psql.run("COMMIT").pipe(reportOf)
				assert.equal(committed.code, "23503", "the captured breaking write is refused at COMMIT")
				return
			}
			case "RESET ALL": {
				yield* psql.begin
				for (const sql of [...lawful, "RESET ALL"]) {
					yield* psql.run(sql)
				}
				const committed = yield* psql.run("COMMIT").pipe(reportOf)
				assert.equal(
					committed.code,
					"55000",
					"a COMMIT after RESET ALL emptied the judge's settings is refused"
				)
				return
			}
			case "guessed names": {
				yield* psql.begin
				yield* psql.run(breaking)
				const guess = "0123456789abcdef0123456789abcdef"
				for (const name of [
					"grizzle.j",
					`grizzle.j${guess}`,
					...Arr.map(
						["_armed", "_tags", "_locks", "_d0_a", "_d1_a", "_n0_a", "_n1_a"],
						(suffix) => `grizzle.j${guess}${suffix}`
					),
					...Arr.map(["_armed", "_tags", "_d0_a", "_d1_a"], (suffix) => `grizzle.j${suffix}`)
				]) {
					yield* psql.run(`SELECT pg_catalog.set_config('${name}', '', true)`)
					yield* psql.run(`SELECT pg_catalog.set_config('${name}', '{}', true)`)
				}
				const committed = yield* psql.run("COMMIT").pipe(reportOf)
				assert.equal(
					committed.code,
					"23503",
					"the breaking write is refused at COMMIT whatever names of the judge's pattern the login set"
				)
				return
			}
		}
	})
