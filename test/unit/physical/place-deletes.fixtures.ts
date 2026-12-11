/**
 * What place-deletes.test.ts reads: its box of served deletes of a place's groups, an owner's units with their family's
 * rows, a plain relation's rows, or both in one call, and every write's target in the statements each case's served
 * file sends, with the advice its transaction is planned under (sql/advice.ts).
 */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { type HeadTable, headTables } from "#compiler/physical/ddl/stamps.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural, place } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import {
	fin,
	key,
	login,
	mutable,
	on,
	ordered,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { variantChanges } from "#compiler/served/variants.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation, compiledServed } from "#test/support/compiled-served.ts"
import { statementTexts } from "#test/support/served-reach.ts"

/** What a case's ChangeSet clears: Session's units, its place ordering a child's sessions by stage and Session owning
 * the ordered family Mark, deleted with their marks; Note's rows, a plain relation of a place; or both, in one call. */
export type Cleared = "Session" | "Note" | "both"

/** The box: each clearing. */
const clearings: ReadonlyArray<Cleared> = ["Session", "Note", "both"]

export const clearedGen: Gen<Cleared> = (s) =>
	s.draw(element(nonEmpty(clearings, "the box holds a clearing")))

/** A child's sessions of an item, each at its place `n` within the child's item, ordered by stage, owning its marks. */
const Session = relation(
	"Session",
	{ child: int4, item: int4, n: place.by("stage"), stage: int4, marks: drawn(natural) },
	["child", "item", "n"]
)

/** A session's marks, its ordered family, each carrying its session's (child, item, n). */
const Mark = relation(
	"Mark",
	{ child: int4, item: int4, n: natural, at: drawn(natural), v: int4 },
	["child", "item", "n", "at"]
)

/** A child's note of an item at its place `n` within the child's item: a place's relation that owns no family. */
const Note = relation("Note", { child: int4, item: int4, n: place, w: int4 }, [
	"child",
	"item",
	"n"
])

/**
 * `cleared`'s login: Session with its marks and Note, mutable inside Item, the unit of a child's item, and the role
 * `clearer`, which writes each, serving one ChangeSet, `clear`, the delete of the groups of what `cleared` clears at a
 * child's item, each of its fields a parameter.
 */
const loginOf = (cleared: Cleared) => {
	const base = schema(
		"place_deletes",
		[Session, Mark, Note],
		[
			key(on(Session, "child", "item", "stage")),
			ordered(on(Mark, "child", "item", "n", "at"), fin(Session, "marks")),
			unit("Item", { child: int4, item: int4 }, "keyed"),
			mutable(Session),
			mutable(Mark),
			mutable(Note)
		]
	)
	const clearer = role(
		base,
		"clearer",
		{ Session, Mark, Note },
		{ writes: { Session: "write", Mark: "write", Note: "write" }, contexts: [], scope: {} }
	)
	const at = { child: param("child", int4), item: param("item", int4) }
	const empty = ChangeSet.empty(base)
	const clear =
		cleared === "Session"
			? empty.deleteWhere({ Session: at })
			: cleared === "Note"
				? empty.deleteWhere({ Note: at })
				: empty.deleteWhere({ Session: at, Note: at })
	return login(base, "server", [clearer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(clearer, { clear })]
	})
}

/** A table by its schema and name, as a statement's text spells it. */
interface Table {
	readonly schema: string
	readonly name: string
}

/** A head's table an installation creates, and its primary key as an advice names it (`<schema>.<name>`). */
interface HeadOf {
	readonly table: Table
	readonly key: string
}

/** A write's target in a statement's text: its table and its alias. */
interface WriteTarget {
	readonly table: Table
	readonly alias: string
}

/** What a case's served file sends: its installation's heads, each write's target its statements name, and its advice. */
interface Sent {
	readonly heads: ReadonlyArray<HeadOf>
	readonly targets: ReadonlyArray<WriteTarget>
	readonly advice: string
}

/** Whether two tables are one. */
export const sameTable = (a: Table, b: Table): boolean => a.schema === b.schema && a.name === b.name

/** Every head's table `statements` create, each one of `heads` (physical/ddl/stamps.ts headTables), with its primary
 * key as an advice names it. */
const headsIn = (
	statements: ReadonlyArray<SqlStatement>,
	heads: ReadonlyArray<HeadTable>
): ReadonlyArray<HeadOf> =>
	Arr.flatMap(statements, (s) =>
		s.kind === "createTable" && Arr.some(heads, (h) => sameTable(h.table, s.table))
			? [
					{
						table: { schema: s.table.schema, name: s.table.name },
						key: `${s.table.schema}.${s.primaryKey.name}`
					}
				]
			: []
	)

/** A write's target as a statement's text names it: `DELETE FROM` or `UPDATE`, its quoted table and its alias. */
const targetText = regex('(?:DELETE FROM|UPDATE) "([^"]+)"\\."([^"]+)" AS "([^"]+)"', "g")

/** Every write's target `text` names. */
const targetsIn = (text: string): ReadonlyArray<WriteTarget> =>
	Arr.map(Arr.fromIterable(Str.matchAll(targetText)(text)), (match) => ({
		table: {
			schema: defined(match[1], "a target's schema"),
			name: defined(match[2], "a target's table")
		},
		alias: defined(match[3], "a target's alias")
	}))

/** What `cleared`'s served file sends (Sent): its installation's heads, and its one ChangeSet's every variant's
 * statements' targets and advice. */
export const sentOf = (cleared: Cleared): Sent => {
	const app = loginOf(cleared)
	const built = defined(builtLogin(app), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const { installation } = Effect.runSync(
		compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
	)
	const changes = Arr.flatMap(compiledServed(app).file.roles, (r) =>
		Arr.flatMap(r.members, (m) => (m.kind === "change" ? variantChanges(m.variants) : []))
	)
	return {
		heads: headsIn(
			installation.statements,
			headTables(installation.laws.theory.instants, installation.names)
		),
		targets: Arr.flatMap(changes, (change) =>
			Arr.flatMap(change.program.statements, (statement) =>
				Arr.flatMap(statementTexts(statement), targetsIn)
			)
		),
		advice: Arr.join(
			Arr.map(changes, (change) => change.program.advice),
			" "
		)
	}
}

/** An item of advice text over no parenthesized group, `<TAG>(<targets>)`, a scan's among them, as sql/advice.ts
 * prints one; a join order's or a join method's item nesting a group matches as none. */
const adviceItem = regex("[A-Z_]+\\([^()]*\\)", "g")

/** A scan's item of advice text, as sql/advice.ts prints one: its tag, its target's alias, the level after its `@`
 * aside, and the index it names, none for a read whole or a tuple id's. */
const scanItem = regex(
	"^(SEQ_SCAN|INDEX_SCAN|INDEX_ONLY_SCAN|BITMAP_HEAP_SCAN|TID_SCAN)\\(([^@ ]+)(?:@[^ ]+)?(?: ([^ ]+))?\\)$"
)

/** The scan `advice` advises for the alias `alias`, at any level: its tag and the index it names (`scanItem`); none
 * where it advises no scan of it. */
export const scanOf = (
	advice: string,
	alias: string
): Option.Option<{ readonly tag: string; readonly index: string | undefined }> =>
	Str.match(adviceItem)(advice).pipe(
		Option.getOrElse((): ReadonlyArray<string> => []),
		Arr.findFirst((item) =>
			Option.flatMap(Str.match(scanItem)(item), (match) =>
				match[2] === alias
					? Option.some({ tag: defined(match[1], "a scan's tag"), index: match[3] })
					: Option.none()
			)
		)
	)

/** The tag of the scan `advice` advises through the index `index`, at any level, whatever the alias it scans
 * (`scanItem`); none where no scan names it. */
export const scanThrough = (advice: string, index: string): Option.Option<string> =>
	Str.match(adviceItem)(advice).pipe(
		Option.getOrElse((): ReadonlyArray<string> => []),
		Arr.findFirst((item) =>
			Option.flatMap(Str.match(scanItem)(item), (match) =>
				match[3] === index ? Option.some(defined(match[1], "a scan's tag")) : Option.none()
			)
		)
	)
