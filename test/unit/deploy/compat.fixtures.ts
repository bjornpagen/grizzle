/** What the property of compat.test.ts reads: its box of statements, each with the class the specification gives it,
 * and its folder. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import {
	type Catalogued,
	cataloguedOf,
	type FolderStep,
	folderStep,
	type StatementClass,
	type StepFile
} from "#compiler/deploy/ledger/compat.ts"

/** How a statement spells its words: keywords upper case or lower, and names quoted, unquoted, or unquoted upper case,
 * which PostgreSQL folds to the same names. */
const spellings = ["quoted", "lower", "upper"] as const
type Spelling = (typeof spellings)[number]

/** A name `n` of the schema s, spelled. */
const named = (spelling: Spelling, ...parts: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.map(parts, (p) => {
			switch (spelling) {
				case "quoted":
					return `"${p}"`
				case "lower":
					return p
				case "upper":
					return Str.toUpperCase(p)
			}
		}),
		"."
	)

/** A statement's text under a spelling, `$<name>` each schema-qualified name of s, `@<name>` each bare name. */
const spelled = (template: string, spelling: Spelling): string => {
	const chars = Array.from(spelling === "upper" ? template : Str.toLowerCase(template))
	const isNamePart = (ch: string): boolean =>
		ch === "_" || (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9")
	let out = ""
	let i = 0
	while (i < chars.length) {
		const ch = chars[i] ?? ""
		let end = i + 1
		if (ch === "$" || ch === "@") {
			while (isNamePart(chars[end] ?? "")) {
				end += 1
			}
		}
		const name = Str.toLowerCase(Arr.join(chars.slice(i + 1, end), ""))
		out += end === i + 1 ? ch : ch === "$" ? named(spelling, "s", name) : named(spelling, name)
		i = end
	}
	return out
}

/**
 * What stands before the base folder: s is the installation's internals schema, the functions s.f and s.g stand in it,
 * and on s.t the capture trigger tr over s.f and the constraint trigger ct over s.f, each as pg_get_triggerdef states
 * it, its names unquoted and unqualified where the search path finds them.
 */
const before: Catalogued = cataloguedOf({
	internals: "s",
	functions: ["f", "g"],
	triggers: [
		{
			schema: "s",
			table: "t",
			name: "tr",
			definition:
				"CREATE TRIGGER tr AFTER INSERT ON t REFERENCING NEW TABLE AS news FOR EACH STATEMENT EXECUTE FUNCTION f('s.twin')"
		},
		{
			schema: "s",
			table: "t",
			name: "ct",
			definition:
				"CREATE CONSTRAINT TRIGGER ct AFTER INSERT OR DELETE OR UPDATE OF b, a ON s.t DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION s.f()"
		}
	]
})

/** Every statement shape of the box, with the class the specification gives it under the base folder (baseFiles),
 * which creates the table s.n, the index s.n_ix on s.t and the function s.f_v2; s.t, s.t_ix, s.f and s.g stand before
 * the folder (before). A pair of statements stands together, its class the first's: a constraint trigger's repoint,
 * which is compatible only in a transactional file, and breaking at its DROP in a file of statements apart. */
const shapes = [
	["CREATE INDEX @ix ON $t (a)", { kind: "compatible", class: "index" }],
	[
		"CREATE INDEX CONCURRENTLY IF NOT EXISTS @ix ON ONLY $t USING gin (a gin_trgm_ops)",
		{ kind: "compatible", class: "index" }
	],
	["DROP INDEX CONCURRENTLY IF EXISTS $n_ix", { kind: "compatible", class: "rebuild" }],
	["COMMENT ON INDEX $n_ix IS 'an index'", { kind: "compatible", class: "comment" }],
	[
		"CREATE EXTENSION IF NOT EXISTS pg_trgm VERSION '1.6'",
		{ kind: "compatible", class: "extension" }
	],
	["CREATE EXTENSION IF NOT EXISTS pg_trgm", { kind: "breaking", class: "extension" }],
	[
		"CREATE EXTENSION pg_trgm WITH SCHEMA @x VERSION '1.6'",
		{ kind: "compatible", class: "extension" }
	],
	[
		"CREATE EXTENSION \"pg_trgm\" VERSION '1.6' SCHEMA @x",
		{ kind: "compatible", class: "extension" }
	],
	[
		"CREATE EXTENSION pg_trgm VERSION '1.6' VERSION '1.6'",
		{ kind: "breaking", class: "extension" }
	],
	[
		'CREATE EXTENSION IF NOT EXISTS "pg_trgm" SCHEMA @x VERSION "1.6"',
		{ kind: "compatible", class: "extension" }
	],
	["CREATE EXTENSION pg_trgm VERSION '1.5'", { kind: "breaking", class: "extension" }],
	["CREATE EXTENSION pg_trgm CASCADE", { kind: "breaking", class: "extension" }],
	["CREATE EXTENSION IF NOT EXISTS btree_gist", { kind: "breaking", class: "extension" }],
	["CREATE STATISTICS $st ON a, b FROM $t", { kind: "compatible", class: "statistics" }],
	["CREATE TABLE $m (id int4 REFERENCES $n (id))", { kind: "compatible", class: "create" }],
	["CREATE TYPE $ty AS ENUM ('a')", { kind: "compatible", class: "create" }],
	["CREATE TYPE $ty AS RANGE (SUBTYPE = int4)", { kind: "breaking", class: "function" }],
	["CREATE TABLE $m AS SELECT 1", { kind: "breaking", class: "other" }],
	["CREATE DOMAIN $d AS int4", { kind: "compatible", class: "create" }],
	["CREATE VIEW $v AS SELECT 1", { kind: "compatible", class: "create" }],
	["ALTER TABLE $n ADD CONSTRAINT @k PRIMARY KEY (id)", { kind: "compatible", class: "created" }],
	[
		"ALTER TABLE ONLY $n ADD CONSTRAINT @fk FOREIGN KEY (id) REFERENCES $n (id)",
		{ kind: "compatible", class: "created" }
	],
	[
		"CREATE TRIGGER @tr AFTER INSERT ON $n FOR EACH ROW EXECUTE FUNCTION $f()",
		{ kind: "compatible", class: "created" }
	],
	["GRANT SELECT ON TABLE $n TO @r", { kind: "compatible", class: "grantCreated" }],
	["GRANT SELECT ON TABLE $t TO @r", { kind: "breaking", class: "existing" }],
	["GRANT @r TO @u", { kind: "breaking", class: "existing" }],
	["REVOKE ALL ON TABLE $n FROM PUBLIC", { kind: "compatible", class: "revokeCreated" }],
	[
		"CREATE OR REPLACE FUNCTION $f() RETURNS int4 LANGUAGE sql AS 'SELECT 1'",
		{ kind: "breaking", class: "replace" }
	],
	["CREATE UNIQUE INDEX CONCURRENTLY @ix ON $t (a)", { kind: "breaking", class: "uniqueIndex" }],
	[
		"CREATE FUNCTION $g() RETURNS int4 LANGUAGE sql AS 'SELECT 1'",
		{ kind: "breaking", class: "function" }
	],
	[
		"CREATE FUNCTION $g(int4) RETURNS int4 LANGUAGE sql AS 'SELECT 1'",
		{ kind: "breaking", class: "function" }
	],
	[
		"CREATE FUNCTION $g_v2() RETURNS int4 LANGUAGE sql AS 'SELECT 1'",
		{ kind: "compatible", class: "functionCreated" }
	],
	[
		"CREATE FUNCTION @g_v2() RETURNS int4 LANGUAGE sql AS 'SELECT 1'",
		{ kind: "breaking", class: "function" }
	],
	[
		"CREATE FUNCTION @x.@g_v2() RETURNS int4 LANGUAGE sql AS 'SELECT 1'",
		{ kind: "breaking", class: "function" }
	],
	[
		"CREATE OR REPLACE TRIGGER @tr AFTER INSERT ON $t REFERENCING NEW TABLE AS @news FOR EACH STATEMENT EXECUTE FUNCTION $f_v2('s.twin')",
		{ kind: "compatible", class: "repoint" }
	],
	[
		"CREATE OR REPLACE TRIGGER @tr AFTER INSERT ON $t REFERENCING NEW TABLE AS @news FOR EACH STATEMENT EXECUTE FUNCTION $f('s.twin')",
		{ kind: "breaking", class: "replace" }
	],
	[
		"CREATE OR REPLACE TRIGGER @tr AFTER DELETE ON $t REFERENCING OLD TABLE AS @olds FOR EACH STATEMENT EXECUTE FUNCTION $f_v2('s.twin')",
		{ kind: "breaking", class: "replace" }
	],
	[
		"CREATE OR REPLACE TRIGGER @tr AFTER INSERT ON $t REFERENCING NEW TABLE AS @news FOR EACH STATEMENT EXECUTE FUNCTION $f_v2()",
		{ kind: "breaking", class: "replace" }
	],
	[
		"CREATE OR REPLACE TRIGGER @tr2 AFTER INSERT ON $t REFERENCING NEW TABLE AS @news FOR EACH STATEMENT EXECUTE FUNCTION $f_v2('s.twin')",
		{ kind: "breaking", class: "replace" }
	],
	[
		[
			"DROP TRIGGER @ct ON $t",
			"CREATE CONSTRAINT TRIGGER @ct AFTER INSERT OR UPDATE OF @a, @b OR DELETE ON $t DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION $f_v2()"
		],
		{ kind: "compatible", class: "repoint" }
	],
	[
		[
			"DROP TRIGGER @ct ON $t",
			"CREATE CONSTRAINT TRIGGER @ct AFTER INSERT OR UPDATE OF @a OR DELETE ON $t DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION $f_v2()"
		],
		{ kind: "breaking", class: "existing" }
	],
	[
		[
			"DROP TRIGGER @ct ON $t",
			"CREATE CONSTRAINT TRIGGER @ct AFTER INSERT OR UPDATE OF @a, @b OR DELETE ON $t DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION $g()"
		],
		{ kind: "breaking", class: "existing" }
	],
	["DROP TRIGGER @ct ON $t", { kind: "breaking", class: "existing" }],
	["CREATE TABLE $m (id int4 REFERENCES $t (a))", { kind: "breaking", class: "references" }],
	[
		"ALTER TABLE $n ADD CONSTRAINT @fk FOREIGN KEY (id) REFERENCES $t (a)",
		{ kind: "breaking", class: "references" }
	],
	["ALTER TABLE $t ADD COLUMN b int4", { kind: "breaking", class: "existing" }],
	["ALTER INDEX $t_ix RENAME TO @u", { kind: "breaking", class: "existing" }],
	["DROP INDEX CONCURRENTLY IF EXISTS $t_ix", { kind: "breaking", class: "existing" }],
	["DROP INDEX $n_ix", { kind: "breaking", class: "existing" }],
	["DROP TABLE $t", { kind: "breaking", class: "existing" }],
	[
		"CREATE TRIGGER @tr AFTER INSERT ON $t FOR EACH ROW EXECUTE FUNCTION $f()",
		{ kind: "breaking", class: "existing" }
	],
	["REVOKE ALL ON TABLE $t FROM PUBLIC", { kind: "breaking", class: "existing" }],
	["INSERT INTO $t VALUES (1)", { kind: "breaking", class: "data" }],
	["SELECT 1", { kind: "breaking", class: "data" }],
	[
		'SELECT "pg_catalog"."pg_advisory_xact_lock"(5448515225636816524::bigint)',
		{ kind: "compatible", class: "lock" }
	],
	[
		'SELECT "pg_catalog"."pg_advisory_xact_lock"(-42::bigint)',
		{ kind: "compatible", class: "lock" }
	],
	['SELECT "pg_catalog"."pg_advisory_lock"(42::bigint)', { kind: "breaking", class: "data" }],
	[
		'SELECT "pg_catalog"."pg_advisory_xact_lock"(42::bigint), 1',
		{ kind: "breaking", class: "data" }
	],
	["DO $$ BEGIN END $$", { kind: "breaking", class: "data" }],
	["TRUNCATE $t", { kind: "breaking", class: "data" }],
	["SET lock_timeout = 0", { kind: "breaking", class: "setting" }],
	["CREATE TABLE $p PARTITION OF $t FOR VALUES IN (1)", { kind: "breaking", class: "other" }],
	["CREATE SEQUENCE $q", { kind: "breaking", class: "other" }],
	['CREATE INDEX "unterminated ON $t (a)', { kind: "breaking", class: "unread" }]
] as const satisfies ReadonlyArray<
	readonly [string | readonly [string, string], StatementClass]
>

/** Where the case's statement stands in the base folder: first of its first file, last of it, or alone in a file of
 * its own after it. */
const places = ["first", "last", "own file", "own file apart"] as const
type Place = (typeof places)[number]

interface CompatCase {
	readonly shape: (typeof shapes)[number]
	readonly spelling: Spelling
	readonly place: Place
}

export const caseGen: Gen<CompatCase> = (s) => ({
	shape: s.draw(element(shapes)),
	spelling: s.draw(element(spellings)),
	place: s.draw(element(places))
})

export type Feature = "compatible" | "breaking" | "quoted names" | "folded names"

/** The base folder, compatible: s.f_v2 created first, in a file of its own, then s.n, then an index s.n_ix on s.t
 * built concurrently and commented. */
const baseFiles = (spelling: Spelling): readonly [StepFile, StepFile, StepFile] => [
	{
		name: "00-functions.sql",
		standing: { mode: "transaction" },
		statements: [
			spelled("CREATE FUNCTION $f_v2() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN END'", spelling)
		]
	},
	{
		name: "01-setup.sql",
		standing: { mode: "transaction" },
		statements: [spelled("CREATE TABLE $n (id int4 NOT NULL)", spelling)]
	},
	{
		name: "03-indexes.sql",
		standing: { mode: "apart" },
		statements: [
			spelled("CREATE INDEX CONCURRENTLY @n_ix ON $t (a)", "quoted"),
			spelled("COMMENT ON INDEX $n_ix IS 'an index'", "quoted")
		]
	}
]

/** The case's folder, its statement at its place, and the step the specification gives it. */
export const judge = (c: CompatCase, note: (f: Feature) => void): void => {
	const [template, specified] = c.shape
	const statements = Arr.map(typeof template === "string" ? [template] : template, (t) =>
		spelled(t, c.spelling)
	)
	const [functions, setup, indexes] = baseFiles(c.spelling)
	const files: ReadonlyArray<StepFile> = (() => {
		switch (c.place) {
			case "first":
				return [functions, { ...setup, statements: [...statements, ...setup.statements] }, indexes]
			case "last":
				return [functions, { ...setup, statements: [...setup.statements, ...statements] }, indexes]
			case "own file":
				return [
					functions,
					setup,
					indexes,
					{ name: "05-step.sql", standing: { mode: "transaction" }, statements }
				]
			case "own file apart":
				return [functions, setup, indexes, { name: "05-step.sql", standing: { mode: "apart" }, statements }]
		}
	})()
	const at: { readonly file: string; readonly statement: number } = (() => {
		switch (c.place) {
			case "first":
				return { file: "01-setup.sql", statement: 1 }
			case "last":
				return { file: "01-setup.sql", statement: setup.statements.length + 1 }
			case "own file":
			case "own file apart":
				return { file: "05-step.sql", statement: 1 }
		}
	})()
	/** A constraint trigger's repoint holds only within one transaction. */
	const expected: StatementClass =
		c.place === "own file apart" && typeof template !== "string" && specified.kind === "compatible"
			? { kind: "breaking", class: "existing" }
			: specified
	const step: FolderStep =
		expected.kind === "compatible"
			? { kind: "compatible" }
			: { kind: "breaking", ...at, class: expected.class }
	assert.deepEqual(folderStep(files, before), step, `${Arr.join(statements, "; ")} in ${c.place}`)
	note(expected.kind)
	note(c.spelling === "quoted" ? "quoted names" : "folded names")
}
