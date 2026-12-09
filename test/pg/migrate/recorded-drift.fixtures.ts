/** What the properties of recorded-drift.test.ts read: their space, their schema and the planted changes. */

import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import type { DefinedBy, DriftMismatch } from "#adapter/admission/drift.ts"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { filed } from "#compiler/deploy/render/filed.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import { installed, type ManifestObject } from "#compiler/deploy/snapshot/objects.ts"
import type { PhysicalKind } from "#compiler/ir/products.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	closed,
	contained,
	derived,
	login,
	on,
	relation,
	role,
	schema,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { ObjectName, PlFunction } from "#compiler/sql/ast.ts"
import { printObjectName, printStatement } from "#compiler/sql/print.ts"
import { Id } from "#test/support/ids.ts"
import type { MigratedVersion } from "#test/support/installed.ts"
import { planStatements } from "#test/support/migrate/review.ts"

/**
 * What a case plants after the installation's migration, as its owner: nothing; a PL/pgSQL function of one kind created
 * again with another source under its own header; the roster's names constant renamed, so the snapshot's is missing and
 * the database holds one it does not name; a constant the snapshot does not name created; or the names constant's
 * header changed, the constant made STABLE.
 */
export const plants = [
	"nothing planted",
	"a source edited",
	"a constant renamed",
	"a stray constant",
	"a constant's header"
] as const
type Plant = (typeof plants)[number]

/** The PL/pgSQL functions a source edit picks among, by their manifest kind: each kind the schema installs. */
export const editedKinds = [
	"ruleJudge",
	"lawFunction",
	"refusalFunction",
	"borrowFunction",
	"snapshotGuard",
	"sessionFunction",
	"immutableGuard"
] as const
type EditedKind = (typeof editedKinds)[number]

/**
 * The history a source is edited after: the first version alone, or the first and then the second, whose rule reads
 * another literal, so its migration defines again each function the rule's text reaches and leaves every other as the
 * first folder defined it.
 */
export const histories = ["one folder", "two folders"] as const
type History = (typeof histories)[number]

/**
 * The kinds of function the second version's migration defines again, one the first migration created and the second
 * creates under the same name: the recheck of its law, which the rule's literal reaches, a law function (the judges the
 * literal reaches are named by their content, so the second folder creates them anew). Every kind holds a function the
 * second folder leaves as the first defined it. redefinedKindsOf reads them off the drafted plans.
 */
export const redefinedKinds = ["lawFunction"] as const satisfies ReadonlyArray<EditedKind>

/**
 * Which function of its kind an edit after two folders takes: one the second folder defines again, of a kind that
 * holds one (redefinedKinds), or one it leaves as the first defined it, of any kind.
 */
type Standing =
	| { readonly standing: "defined again"; readonly kind: (typeof redefinedKinds)[number] }
	| { readonly standing: "left"; readonly kind: EditedKind }

/**
 * An edited source: the kind of function edited after the first version alone, or the function's kind and standing
 * after two folders.
 */
type EditedCase =
	| { readonly history: "one folder"; readonly kind: EditedKind }
	| ({ readonly history: "two folders" } & Standing)

/** A case: its plant, and for an edited source, which function is edited and the history it is edited after. */
type DriftCase =
	| { readonly plant: Exclude<Plant, "a source edited"> }
	| ({ readonly plant: "a source edited" } & EditedCase)

export type RecordedFeature =
	| Plant
	| `a source edited: ${EditedKind}`
	| `a source edited after ${History}`
	| "a source defined again by the second folder"
	| "a source the second folder leaves as the first defined it"
	| "a source holding a control character"
	| "a constant missing"
	| "a constant unexpected"
	| "a constant differs"

/**
 * Every case: each plant once, an edited source once for each kind of function after the first version alone, and
 * after two folders once for each kind's function the second folder leaves and each redefined kind's it defines again.
 */
export const caseSpace = finite((source): DriftCase => {
	const plant = source.draw(element(plants))
	if (plant !== "a source edited") {
		return { plant }
	}
	const history = source.draw(element(histories))
	if (history === "one folder") {
		return { plant, history, kind: source.draw(element(editedKinds)) }
	}
	return source.draw(element(["defined again", "left"] as const)) === "defined again"
		? { plant, history, standing: "defined again", kind: source.draw(element(redefinedKinds)) }
		: { plant, history, standing: "left", kind: source.draw(element(editedKinds)) }
})

/** A note text that may hold a tab, which a rule over a query compares with a literal holding one. */
const noteText = str.regex("^[a-z\\t]{0,8}$", "u")

/** The note the rule of each version reads: the first's, then the second's. */
const tabbedNotes = ["a\tb", "a\tc"] as const

/**
 * The schema of a case under `name`, its version `version` (0 or 1): Fact(id, k, kind, note), its kind a roster's
 * closed id, T(k), and Tabbed, the k of each fact whose note is the version's tabbed note (`a<TAB>b`, then `a<TAB>c`),
 * contained in T: a rule over a query, whose rule judge and captures are PL/pgSQL functions whose source holds the tab,
 * and the roster's names constant. One login `desk` writes and reads every relation.
 */
const versionAt = (version: 0 | 1) => (name: string) => {
	const Kind = closed.ordered("Kind", ["plain", "tabbed"])
	const Fact = relation("Fact", { id: Id, k: int4, kind: closedId(Kind), note: noteText }, ["id"])
	const T = relation("T", { k: int4 }, ["k"])
	const Base = schema(name, [Kind, Fact, T], [])
	const Tabbed = derived(
		"Tabbed",
		query(Base).rule((r) => {
			const { k, note } = v(Fact, "fact")
			return r.match(Fact, { k, note }).where(Logic.eq(note, tabbedNotes[version])).find({ k })
		})
	)
	const s = schema.extend([Base], `${name}_1`, [Tabbed], [contained(on(Tabbed, "k"), on(T, "k"))])
	const writer = role(s, "writer", wholeEntriesOf(s), {
		writes: wholeWritesOf(s),
		contexts: [],
		scope: {}
	})
	return {
		schema: s,
		logins: [
			login(s, "desk", [writer], { connections: 1000, sla: { millis: 600_000 }, workload: [] })
		]
	}
}

/** The first version of a case's schema. */
export const versionOf = versionAt(0)

/** The versions each history migrates after the first. */
export const laterOf: Readonly<
	Record<History, ReadonlyArray<(name: string) => ReturnType<typeof versionOf>>>
> = {
	"one folder": [],
	"two folders": [versionAt(1)]
}

/** The installation's objects of `kind`, its compile's, every statement whole. */
const objectsOf = (installation: Installation, kind: PhysicalKind): ReadonlyArray<ManifestObject> =>
	Arr.filter(installation.manifest.objects, (o) => o.kind === kind)

/** The CREATE FUNCTION of a PL/pgSQL object, as its compile installs it. */
const plFunctionOf = (o: ManifestObject): PlFunction => {
	const [create] = o.ddl
	assert.ok(
		create?.kind === "createFunction" && create.language === "plpgsql",
		`the PL/pgSQL function of ${o.ident}`
	)
	return create
}

/** The first object of `kind`, which the case's schema installs. */
const firstOf = (installation: Installation, kind: PhysicalKind): ManifestObject =>
	defined(objectsOf(installation, kind)[0], `an object of kind ${kind}`)

/** The roster's names constant, the first constant the installation creates. */
export const namesConstant = (installation: Installation): ObjectName => {
	const v = installed(firstOf(installation, "constant"))
	assert.ok(v.kind === "constant", "the roster's names constant")
	return v.create.name
}

/** A function by its name with no argument, as ALTER FUNCTION and DROP FUNCTION name it. */
const noArgs = (fn: ObjectName): string => `${printObjectName(fn)}()`

/**
 * The function a case edits, with the statements that plant it and the source it ends at: its definition as PostgreSQL
 * deparses it, created again with a comment line added to its source after its BEGIN, which leaves its header as it was.
 */
interface Edit {
	readonly function: ObjectName
	readonly create: PlFunction
}

/** Whether `version` creates a function of `fn`'s schema and name: one that changes nothing creates none. */
const creates = (version: MigratedVersion, fn: PlFunction): boolean =>
	version.change !== "none" &&
	Arr.some(
		planStatements(version.plan),
		(s) =>
			s.kind === "createFunction" &&
			s.name.schema === fn.name.schema &&
			s.name.name === fn.name.name
	)

/** The PL/pgSQL functions of `kind` `installation` installs, in its manifest's order. */
const plFunctionsOf = (installation: Installation, kind: PhysicalKind): ReadonlyArray<PlFunction> =>
	Arr.flatMap(objectsOf(installation, kind), (o) =>
		Arr.filter(
			o.ddl,
			(d): d is PlFunction => d.kind === "createFunction" && d.language === "plpgsql"
		)
	)

/**
 * How two migrations (`migrations`, as drafted) leave `fn`: defined again, created by the first and created again under
 * its name by the second; left, created by the first alone; or new, created by the second alone.
 */
const standingOf = (
	migrations: ReadonlyArray<MigratedVersion>,
	fn: PlFunction
): "defined again" | "left" | "new" => {
	const first = creates(defined(migrations[0], "the first migration's plan"), fn)
	const second = creates(defined(migrations[1], "the second migration's plan"), fn)
	return first ? (second ? "defined again" : "left") : "new"
}

/** The kinds of PL/pgSQL function `installation` installs, each once, of which two migrations define one again. */
export const redefinedKindsOf = (
	installation: Installation,
	migrations: ReadonlyArray<MigratedVersion>
): ReadonlyArray<EditedKind> =>
	Arr.filter(editedKinds, (kind) =>
		Arr.some(
			plFunctionsOf(installation, kind),
			(fn) => standingOf(migrations, fn) === "defined again"
		)
	)

/**
 * The PL/pgSQL function an edited case edits, of its kind in `installation`: after the first version alone, the first
 * of its kind; after two folders, the first of its kind the two migrations' plans (`migrations`, as drafted) leave as
 * the case's standing names, created by the first and again by the second, or by the first alone.
 */
export const editOf = (
	installation: Installation,
	migrations: ReadonlyArray<MigratedVersion>,
	edited: EditedCase
): Edit => {
	if (edited.history === "one folder") {
		const create = plFunctionOf(firstOf(installation, edited.kind))
		return { function: create.name, create }
	}
	const create = defined(
		Arr.findFirst(
			plFunctionsOf(installation, edited.kind),
			(fn) => standingOf(migrations, fn) === edited.standing
		).pipe(Option.getOrUndefined),
		`a ${edited.kind} function the second folder ${edited.standing === "defined again" ? "defines again" : "leaves as the first defined it"}`
	)
	return { function: create.name, create }
}

/** The SQL that renames a constant, plants one, or changes one's header. */
export const constantPlants = {
	renamed: (fn: ObjectName) =>
		`ALTER FUNCTION ${noArgs(fn)} RENAME TO ${quoteIdent(`${fn.name}_moved`)}`,
	stray: (schemaName: string) =>
		`CREATE FUNCTION ${quoteIdent(schemaName)}."__stray_constant"() RETURNS integer[] LANGUAGE sql IMMUTABLE PARALLEL SAFE RETURN '{}'::integer[]`,
	header: (fn: ObjectName) => `ALTER FUNCTION ${noArgs(fn)} STABLE`
} as const

/**
 * The committed statement that defines `create`, apart from the drift check's reading of the folders: the folder of the
 * last migration whose plan creates the function (planStatements, the plan as drafted, never a folder's text), and in
 * it the one statement, as `grizzle check` splits its files, whose text holds the function's CREATE as the draft files
 * it, its number counted from 1 in its file.
 */
export const definingStatement = (
	migrations: ReadonlyArray<MigratedVersion>,
	create: PlFunction
): DefinedBy => {
	/** The migrations that change the schema, each its plan beside its folder: one of no change has neither. */
	const changed = Arr.flatMap(migrations, (m) => (m.change === "none" ? [] : [m]))
	const last = Arr.findLastIndex(changed, (m) => creates(m, create))
	if (Option.isNone(last)) {
		return { kind: "none" }
	}
	const { folder } = defined(changed[last.value], `the changed migration ${last.value + 1}`)
	const text = filed(printStatement(create))
	const defining = Arr.flatMap(folder.files, (file) =>
		Arr.flatMap(splitStatements(new ChunkView(file.text)), (s, n): ReadonlyArray<DefinedBy> =>
			Str.includes(text)(s)
				? [{ kind: "statement", folder: folder.name, file: file.name, statement: n + 1 }]
				: []
		)
	)
	assert.equal(
		defining.length,
		1,
		`${folder.name} files the CREATE its plan holds of ${printObjectName(create.name)} once`
	)
	return defined(defining[0], "the defining statement")
}

/** The mismatches a refused reapply names: its Drifted's; any other refusal fails the case. */
export const driftedOf = (failure: MigrateError): ReadonlyArray<DriftMismatch> => {
	const reason = failure.reason
	assert.ok(reason._tag === "Drifted", `the reapply refuses at the stage drift: ${failure.message}`)
	return reason.mismatches
}

/** The manifest identity of the object a mismatch's described fact is about; none for any other mismatch. */
export const describedObject = (m: DriftMismatch): Option.Option<string> => {
	switch (m.kind) {
		case "missing":
		case "unexpected":
			return m.fact.kind === "object" ? Option.some(m.fact.object) : Option.none()
		case "differs":
			return m.subject.kind === "object" ? Option.some(m.subject.object) : Option.none()
		case "source":
			return Option.none()
	}
}

/** Whether a mismatch of `kind` is about the object of manifest identity `object` (describedObject). */
export const names = (
	mismatches: ReadonlyArray<DriftMismatch>,
	kind: DriftMismatch["kind"],
	object: string
): boolean =>
	Arr.some(
		mismatches,
		(m) => m.kind === kind && Option.exists(describedObject(m), (o) => o === object)
	)

/** The installed source digests PostgreSQL computes of every PL/pgSQL function of `schemaName`, by function name. */
export const installedSourcesQuery =
	"SELECT p.proname::text, encode(sha256(convert_to(p.prosrc, 'UTF8')), 'hex') FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace JOIN pg_catalog.pg_language AS l ON l.oid = p.prolang WHERE n.nspname = $1::text AND l.lanname = 'plpgsql' ORDER BY 1"

/** The manifest kinds of every PL/pgSQL function `installation` installs, each once: what editedKinds must name. */
export const plpgsqlKindsOf = (installation: Installation): ReadonlyArray<PhysicalKind> =>
	Arr.dedupe(
		Arr.flatMap(installation.manifest.objects, (o) =>
			Arr.some(o.ddl, (s) => s.kind === "createFunction" && s.language === "plpgsql")
				? [o.kind]
				: []
		)
	)

/** Whether `installation` installs a PL/pgSQL function whose source holds a tab. */
export const holdsControlCharacter = (installation: Installation): boolean =>
	Arr.some(installation.manifest.objects, (o) =>
		Arr.some(
			o.ddl,
			(s) =>
				s.kind === "createFunction" &&
				s.language === "plpgsql" &&
				Str.includes("\t")(printStatement(s))
		)
	)
