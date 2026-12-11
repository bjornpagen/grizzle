/**
 * A read of a sealed unit's rows takes no borrow at a key the row a lookup of the call's borrow statement finds proves
 * founded (analysis/isolation/borrows.ts take, foundedAt): a row a declared containment carries into a relation of the
 * unit there, read at the call's first snapshot, before any of its writes, so another
 * call's, committed. The founding committed every row of the unit there before that row, at once, and none changes
 * after, so every snapshot of the call holds them all, in any mode. metis's student writes (beacon, save, showItem, answer,
 * submit) read qti-pie's Package content (TestPart, PriorPart, TestMember) at the package of the sitting's TestSession,
 * which "Delivered shape" contains in DeliveredTest, under the sealed Package, and each borrowed Package shared there:
 * one advisory key for every student of a test, which never takes PostgreSQL's fast path, so every writer of a test
 * queued on one lock-manager partition.
 *
 * The box: Session(child, stage, package, path) under Learner, keyed (child, stage); Delivered(package, path) and
 * Part(package, path, part) under Package. The member reads Session at :child and :stage, then Part, positively or
 * negated, at path = the session's path and package = the session's package (`session`), the package of the Delivered
 * row it finds at the session's package and path (`delivered`), :package (`param`), or the session's package where an
 * earlier statement inserted the session (`own`), or the package both the session and a Bookmark(child, stage, package)
 * it finds hold, the Bookmark contained only in its session, so the key site may key Part by a row that proves no
 * founding while the session's does (`joined`, metis's unbookmark). Axes: Package sealed or not; Delivered and Part
 * founded by a served member or by direct SQL; Session's containment in Delivered (none, at package and path, or
 * crossed: package into Delivered's path); whether a role updates Part; the key's source; and the read's mode:
 * 2 x 2 x 3 x 2 x 5 x 2 = 240.
 *
 * Oracle: the specification restated as a model (`foundedModel`): the call borrows no Package exactly where Package is
 * sealed, founded by served members, Part insert-only, the session's containment carries package into Delivered's
 * package, and the key comes from the session, the Delivered row it finds, or a session an earlier statement inserted,
 * whose key the borrow statement looks up in the committed session the insert meets (borrows.ts foundedAt);
 * everywhere else it borrows Package shared at the key, as it did before: a read at a key the call's parameters bind
 * proves no founding, which may yet commit while the call runs.
 */

import { type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadFact,
	RelationFacts,
	StatementFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, WrittenBy } from "#compiler/core/certificate.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { storedClass } from "#test/support/stored-class.ts"

interface Case {
	readonly sealed: boolean
	readonly founder: "served" | "direct"
	readonly containment: "none" | "Delivered" | "crossed"
	readonly updated: boolean
	readonly source: "session" | "delivered" | "param" | "own" | "joined"
	readonly mode: "positive" | "negated"
}

type Feature =
	| "sealed"
	| "unsealed"
	| `founded ${Case["founder"]}`
	| `contained ${Case["containment"]}`
	| "Part updated"
	| `key from ${Case["source"]}`
	| `read ${Case["mode"]}`
	| "no Package borrow"
	| "Package borrowed"

const caseGen: Gen<Case> = (s) => ({
	sealed: s.draw(boolean),
	founder: s.draw(element(["served", "direct"] as const)),
	containment: s.draw(element(["none", "Delivered", "crossed"] as const)),
	updated: s.draw(boolean),
	source: s.draw(element(["session", "delivered", "param", "own", "joined"] as const)),
	mode: s.draw(element(["positive", "negated"] as const))
})

const relationFacts = (
	keys: NonEmptyReadonlyArray<ReadonlyArray<string>>,
	containments: RelationFacts["containments"]
): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	containments,
	upkept: []
})

/** Session's containment in Delivered, at its package and path, or crossed: its package paired with Delivered's path. */
const containmentOf = (c: Case): RelationFacts["containments"] => {
	switch (c.containment) {
		case "none":
			return []
		case "Delivered":
			return [
				{
					from: "Session",
					to: "Delivered",
					pairs: [
						{ from: statedFieldName("package"), to: statedFieldName("package") },
						{ from: statedFieldName("path"), to: statedFieldName("path") }
					]
				}
			]
		case "crossed":
			return [
				{
					from: "Session",
					to: "Delivered",
					pairs: [
						{ from: statedFieldName("package"), to: statedFieldName("path") },
						{ from: statedFieldName("path"), to: statedFieldName("package") }
					]
				}
			]
	}
}

const INSERTS: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT"])

const served: WrittenBy = {
	kind: "served",
	inserts: true,
	updates: false,
	deletes: [],
	grouped: []
}

const packageField = [{ key: "package", field: "package" }] as const

const installationOf = (c: Case) => {
	const content: WrittenBy =
		c.founder === "direct" ? { kind: "direct", roles: ["publisher"] } : served
	return borrowInstallation(
		new Map([
			["Session", relationFacts([["child", "stage"]], containmentOf(c))],
			[
				"Bookmark",
				relationFacts(
					[["child", "stage"]],
					[
						{
							from: "Bookmark",
							to: "Session",
							pairs: [
								{ from: statedFieldName("child"), to: statedFieldName("child") },
								{ from: statedFieldName("stage"), to: statedFieldName("stage") }
							]
						}
					]
				)
			],
			["Delivered", relationFacts([["package", "path"]], [])],
			["Part", relationFacts([["package", "path", "part"]], [])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Session", INSERTS],
				["Bookmark", INSERTS],
				["Delivered", INSERTS],
				["Part", c.updated ? new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE"]) : INSERTS]
			])
		],
		new Map([
			["Session", { unit: "Learner", fields: [{ key: "child", field: "child" }] as const }],
			["Bookmark", { unit: "Learner", fields: [{ key: "child", field: "child" }] as const }],
			["Delivered", { unit: "Package", fields: packageField }],
			["Part", { unit: "Package", fields: packageField }]
		]),
		new Map(),
		new Set(c.sealed ? ["Package"] : []),
		new Set(),
		new Map<string, WrittenBy>([
			["Session", served],
			["Bookmark", served],
			["Delivered", content],
			["Part", content]
		]),
		new Map()
	)
}

const param = (field: string): FieldBinding => ({ field, by: { kind: "param", name: field } })

/** A field bound to the field `column` of the row the statement's read `read` finds. */
const stored = (field: string, read: number, column: string): FieldBinding => ({
	field,
	by: { kind: "stored", at: { uses: [], read, field: column } }
})

const readOf = (
	relation: string,
	mode: ReadFact["mode"],
	bound: NonEmptyReadonlyArray<FieldBinding>
): ReadFact => ({
	relation,
	mode,
	base: mode === "arbiter" ? mode : mode === "negated" ? "negated" : "positive",
	probes: [],
	columns: [],
	bound
})

const statementOf = (
	writes: StatementFacts["writes"],
	reads: StatementFacts["reads"],
	stashes: boolean
): StatementFacts => ({
	writes,
	reads,
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes,
	fills: []
})

/** The statement inserting the call's session, arbitrated at its key. */
const sessionStatement = statementOf(
	[
		{
			relation: "Session",
			op: "insert",
			keyedBy: "arbiter",
			sets: [],
			certain: true,
			joined: []
		}
	],
	[readOf("Session", "arbiter", [param("child"), param("stage")])],
	false
)

/** The reading statement: the session at :child and :stage (read 0), the Delivered row at its package and path where
 * the key comes from it (read 1), and Part at the session's path and the package the case's source gives. */
const readingStatement = (c: Case): StatementFacts => {
	const session = readOf("Session", "positive", [param("child"), param("stage")])
	const delivered = readOf("Delivered", "positive", [
		stored("package", 0, "package"),
		stored("path", 0, "path")
	])
	const bookmark = readOf("Bookmark", "positive", [param("child"), param("stage")])
	const pkg: FieldBinding =
		c.source === "param"
			? param("package")
			: c.source === "delivered"
				? stored("package", 1, "package")
				: c.source === "joined"
					? {
							field: "package",
							by: storedClass([
								{ uses: [], read: 1, field: "package" },
								{ uses: [], read: 0, field: "package" }
							])
						}
					: stored("package", 0, "package")
	const part = readOf("Part", c.mode, [pkg, stored("path", 0, "path")])
	return statementOf(
		[],
		c.source === "delivered"
			? [session, delivered, part]
			: c.source === "joined"
				? [session, bookmark, part]
				: [session, part],
		true
	)
}

const memberOf = (c: Case): MemberFacts => ({
	name: "beacon",
	statements: Arr.prependAll(
		Arr.of(readingStatement(c)),
		c.source === "own" ? [sessionStatement] : []
	)
})

/** Whether the model proves every read of Package founded, so the call borrows no Package. */
const foundedModel = (c: Case): boolean =>
	c.sealed &&
	c.founder === "served" &&
	!c.updated &&
	c.containment === "Delivered" &&
	c.source !== "param"

const packageBorrows = (c: Case): ReadonlyArray<Borrow> =>
	Arr.filter(
		memberBorrows(memberOf(c), installationOf(c)).borrows,
		(b) => b.lock.kind === "unit" && b.lock.unit === "Package"
	)

/** A read of a sealed unit at a key a committed row proves founded takes no borrow, and only there. */
export const aReadOfASealedUnitAtAKeyACommittedRowProvesFoundedTakesNoBorrow = property.exhaust(
	finite(caseGen),
	{
		box: "metis's beacon over qti-pie's Package: Session(child, stage, package, path) under Learner, contained in Delivered(package, path) or crossed or not; Delivered and Part(package, path, part) under Package, sealed or not, founded served or by direct SQL, Part updated or not; Part read positively or negated at the session's path and the package of the session, of the Delivered row it finds, :package, or of a session an earlier statement inserted",
		needs: {},
		situations: [
			"sealed",
			"unsealed",
			"founded served",
			"founded direct",
			"contained none",
			"contained Delivered",
			"contained crossed",
			"Part updated",
			"key from session",
			"key from delivered",
			"key from param",
			"key from own",
			"key from joined",
			"read positive",
			"read negated",
			"no Package borrow",
			"Package borrowed"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.sealed ? "sealed" : "unsealed")
				k.note(`founded ${c.founder}`)
				k.note(`contained ${c.containment}`)
				if (c.updated) {
					k.note("Part updated")
				}
				k.note(`key from ${c.source}`)
				k.note(`read ${c.mode}`)
				const founded = foundedModel(c)
				k.note(founded ? "no Package borrow" : "Package borrowed")
				assert.deepEqual(
					Arr.map(packageBorrows(c), (b) => b.mode),
					founded ? [] : ["shared"],
					`${Formatter.format(c)}: the call's borrows of Package`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated as a model (foundedModel): no Package borrow exactly where Package is sealed, founded served, Part insert-only, the session contained in Delivered at package, and the key from the session, the Delivered row it finds or the session an earlier statement inserted; else Package borrowed shared"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tconst founded = foundedKey(at, read.relation, row.read.relation, carried)\n",
				replacement: "\t\tconst founded = undefined\n",
				why: "No read sealed by a founding a row of its binding proves: the joined read, its site keyed by the Bookmark that proves nothing, borrows Package though the session the same binding names proves it founded."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t).filter((one) => mode === "exclusive" || !foundedAt(at, lock, one))\n',
				replacement: "\t\t).filter(() => true)\n",
				why: "No borrow dropped at a founding, as before: every student write of a test borrows Package shared at its package, and every founded case here borrows it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t!at.sealed.has(lock.unit) ||\n",
				replacement: "",
				why: "An unsealed unit read as founded whole: another call may insert a row of Package at the package while the call reads it, and the unsealed cases take no borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tat.foundedDirectly.has(lock.unit) ||\n",
				replacement: "",
				why: "A unit founded by direct SQL read as founded once: no borrow serializes its foundings, so a second may add rows at the package, and the direct cases take no borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t([relation, place]) => place.unit === lock.unit && at.changed.has(relation)\n",
				replacement: "\t\t\t() => false\n",
				why: "A unit a role updates read as fixed at its founding: Part's rows at the package may change while the call reads them, and the updated cases take no borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tfields.every((f, i) => columns.get(f.key) === site.columns[i])\n",
				replacement: "\t\t\tfields.every(() => true)\n",
				why: "A key read as founded whatever column of the row the site keys it by: the crossed containment carries the session's path into Delivered's package, not its package, and the crossed cases take no borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\t\t\tconst from = c.pairs.find((p) => p.to === f.field)?.from\n",
				replacement: "\t\t\t\t\t\t\tconst from = c.pairs[0]?.from\n",
				why: "A containment read as carrying the unit's key from its first pair: the crossed containment carries the session's package into Delivered's path, and the crossed cases take no borrow."
			}
		]
	}
)
