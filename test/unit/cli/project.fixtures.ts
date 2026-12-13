/** What the properties of project.test.ts read: its spaces, models and helpers. */

import { ChunkView, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined, nonEmpty, unorderedEqual } from "@bjornpagen/testing/assert"
import {
	accepted,
	type Answer,
	type Machine,
	type Program,
	program,
	type Real,
	refused,
	type Step,
	took,
	type Verdict
} from "@bjornpagen/testing/commands"
import {
	aimed,
	array,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	weighted
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { fullSwarm } from "@bjornpagen/testing/swarm"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	type Path,
	type PlatformError,
	Record as Rec,
	String as Str,
	Struct
} from "effect"
import { readSnapshot } from "#adapter/boundary/snapshot.ts"
import { parseArgs } from "#cli/args.ts"
import { check } from "#cli/check.ts"
import type { CliError } from "#cli/errors.ts"
import type { refusalText } from "#cli/refusals.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import {
	type AbandonedSchema,
	type Declarations,
	noDeclarations
} from "#compiler/deploy/diff/plan.ts"
import { fileNameMaxBytes } from "#compiler/deploy/ledger/layout.ts"
import type { FolderOrdinal } from "#compiler/deploy/ledger/ordinal.ts"
import {
	type FolderNaming,
	metaFileName,
	type MigrationName,
	parseFolderName
} from "#compiler/deploy/render/folder.ts"
import { customMigration, generateMigration } from "#compiler/deploy/render/generate.ts"
import { findMarkers, placeholderMarker } from "#compiler/deploy/render/markers.ts"
import { writeSnapshot } from "#compiler/deploy/snapshot/build.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import {
	type PriorSnapshot,
	manifestFileName,
	snapshotFileName,
	type SnapshotFiles
} from "#compiler/deploy/snapshot/types.ts"
import { workloadExtension } from "#compiler/physical/access/extension.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { closedId, bool, int4 } from "#compiler/public/fields.ts"
import { closed, login, type Relation, role, schema } from "#compiler/public/schema.ts"
import { installationsOf, ownLogin } from "#compiler/schema/own.ts"
import { relationBuilder } from "#compiler/schema/relation.ts"
import { loginDescOf } from "#compiler/schema/world.ts"
import { placeholderToken } from "#compiler/sql/print.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { defineConfig } from "#index.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import { compileTestWorkload, testCompile, fixtureInstallation } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	fromSnapshot,
	draftCodes,
	loginFileFindings,
	migrationFolders,
	parsedMigrationName,
	parsedOrdinal
} from "#test/support/migrate/kit.ts"
import {
	cliOver,
	type CliRun,
	configName,
	offlineOwner,
	resolvedConfig
} from "#test/support/pg/cli/support.ts"
import { owning } from "#test/support/policy.ts"
import { upTo } from "#test/support/up-to.ts"
import { unrelocated } from "#compiler/deploy/diff/relocate.ts"

type FieldKind = "int4" | "bool" | "uuid" | "code"

interface FieldSpec {
	readonly id: number
	readonly name: string
	readonly kind: FieldKind
}

interface RelationSpec {
	readonly id: number
	readonly name: string
	readonly fields: ReadonlyArray<FieldSpec>
}

interface HandleSpec {
	readonly id: number
	readonly name: string
}

/** A declared schema's code: its name, its relations and its roster's handles, each with an identity edits keep. */
interface SchemaSpec {
	readonly name: string
	readonly relations: ReadonlyArray<RelationSpec>
	readonly handles: Arr.NonEmptyReadonlyArray<HandleSpec>
}

/** How a folder was named: by `--name`, or after its change. */
type FolderName =
	| { readonly kind: "given"; readonly name: MigrationName }
	| { readonly kind: "derived" }

/** A folder a schema's directory holds, as the model knows it. */
interface FolderModel {
	/** Its ordinal, its place in its schema's chain from 1. */
	readonly ordinal: number
	readonly name: FolderName
	readonly kind: "drafted" | "custom"
	/** Its unresolved placeholder lines. */
	readonly placeholders: number
	readonly loss: "none" | "undecided" | "decided"
}

/** A configured schema: its code, what its snapshot.json was generated from, its roster's codes and its folders. */
interface SchemaState {
	readonly current: SchemaSpec
	readonly committed: SchemaSpec | undefined
	/** The code each handle the snapshot records holds, a dropped handle's included, and the next code. */
	readonly codes: ReadonlyArray<readonly [handle: number, code: number]>
	readonly nextCode: number
	readonly folders: ReadonlyArray<FolderModel>
	/** Whether a file stands where its directory would, before its first folder. */
	readonly blocked: boolean
	/** Whether an editor's hidden entry stands beside its folders. */
	readonly hidden: boolean
}

/**
 * A directory of the migrations directory a schema no longer configured left, removed from the code or renamed in it:
 * its declared name, and whether it holds a snapshot.json, a schema generate drafted, whose rows a first draft beside
 * it starts under the loss of. A schema's directory stands once anything is written there: a folder, or the file made
 * where it goes.
 */
interface Leftover {
	readonly name: string
	readonly snapshot: boolean
}

interface Model {
	readonly schemas: Arr.NonEmptyReadonlyArray<SchemaState>
	/** The directories the schemas no longer configured left, which check finds until they are deleted. */
	readonly leftovers: ReadonlyArray<Leftover>
	/** The next fresh name's number. */
	readonly fresh: number
}

const freshSchema = (spec: SchemaSpec): SchemaState => ({
	current: spec,
	committed: undefined,
	codes: [],
	nextCode: 0,
	folders: [],
	blocked: false,
	hidden: false
})

const initial: Model = {
	schemas: [
		freshSchema({
			name: "Proj0",
			relations: [{ id: 1, name: "R1", fields: [] }],
			handles: [{ id: 2, name: "h2" }]
		})
	],
	leftovers: [],
	fresh: 3
}

/** The PostgreSQL schema a declared schema is installed in, through the naming door. */
const identOf = (name: string): string => identifierOf(identity.schema(parsedSchemaName(name)))

/** The directory a schema leaves once it is no longer configured: none where nothing was ever written there. */
const leftoverOf = (s: SchemaState): ReadonlyArray<Leftover> =>
	s.folders.length > 0 || s.blocked
		? [{ name: s.current.name, snapshot: s.committed !== undefined }]
		: []

/** The declared names of the schemas no longer configured whose directory holds a snapshot.json. */
const abandonedOf = (m: Model): ReadonlyArray<string> =>
	Arr.flatMap(m.leftovers, (l) => (l.snapshot ? [l.name] : []))

const sameSpec = (a: SchemaSpec, b: SchemaSpec): boolean =>
	a.name === b.name &&
	Arr.makeEquivalence(
		(x: RelationSpec, y: RelationSpec) =>
			x.id === y.id &&
			x.name === y.name &&
			Arr.makeEquivalence(
				(f: FieldSpec, g: FieldSpec) => f.id === g.id && f.name === g.name && f.kind === g.kind
			)(x.fields, y.fields)
	)(a.relations, b.relations) &&
	Arr.makeEquivalence((x: HandleSpec, y: HandleSpec) => x.id === y.id && x.name === y.name)(
		a.handles,
		b.handles
	)

/**
 * The declarations a draft from `committed` to `current` needs, in the previous snapshot's names: each relation dropped
 * or renamed, each field of a relation that stands dropped or renamed, each handle dropped.
 */
const neededOf = (s: SchemaState): ReadonlyArray<string> => {
	const committed = s.committed
	if (committed === undefined) {
		return []
	}
	const current = s.current
	return [
		...Arr.flatMap(committed.relations, (r) =>
			Option.match(
				Arr.findFirst(current.relations, (x) => x.id === r.id),
				{
					onNone: () => ["--drop", r.name],
					onSome: (now) => [
						...(now.name === r.name ? [] : ["--rename", `${r.name}=${now.name}`]),
						...Arr.flatMap(r.fields, (f) =>
							Option.match(
								Arr.findFirst(now.fields, (g) => g.id === f.id),
								{
									onNone: () => ["--drop", `${r.name}.${f.name}`],
									onSome: (g) =>
										g.name === f.name
											? []
											: ["--rename", `${r.name}.${f.name}=${now.name}.${g.name}`]
								}
							)
						)
					]
				}
			)
		),
		...Arr.flatMap(committed.handles, (h) =>
			Arr.some(current.handles, (x) => x.id === h.id) ? [] : ["--drop", `Kind#${h.name}`]
		)
	]
}

/** The code a handle holds in the snapshot, none for a handle the snapshot does not record. */
const codeOf = (s: SchemaState, handle: number): Option.Option<number> =>
	Option.map(
		Arr.findFirst(s.codes, ([h]) => h === handle),
		([, code]) => code
	)

/**
 * The codes a draft gives the current handles in declared order: each recorded handle its own, each new one the next.
 */
const draftedCodes = (s: SchemaState): ReadonlyArray<readonly [handle: number, code: number]> =>
	Arr.mapAccum(s.current.handles, s.nextCode, (next, h) =>
		Option.match(codeOf(s, h.id), {
			onNone: () => [next + 1, [h.id, next] as const],
			onSome: (code) => [next, [h.id, code] as const]
		})
	)[1]

/** Whether the roster declares a handle before one whose code is lower: its order is its codes' order. */
const reordered = (s: SchemaState): boolean => {
	const codes = Arr.map(draftedCodes(s), ([, code]) => code)
	return Arr.some(codes, (code, i) => i > 0 && code < defined(codes[i - 1], "the code before"))
}

/** The fields added to relations the committed snapshot holds: each a placeholder of two lines. */
const placeholdersOf = (s: SchemaState): number => {
	const committed = s.committed
	if (committed === undefined) {
		return 0
	}
	return Arr.reduce(s.current.relations, 0, (n, r) =>
		Option.match(
			Arr.findFirst(committed.relations, (c) => c.id === r.id),
			{
				onNone: () => n,
				onSome: (c) =>
					n + 2 * Arr.filter(r.fields, (f) => !Arr.some(c.fields, (g) => g.id === f.id)).length
			}
		)
	)
}

/** One edit of the project's code. */
type Change =
	| {
			readonly kind: "add a relation"
			readonly schema: number
			readonly fields: ReadonlyArray<FieldKind>
	  }
	| { readonly kind: "drop a relation"; readonly schema: number; readonly relation: number }
	| { readonly kind: "rename a relation"; readonly schema: number; readonly relation: number }
	| {
			readonly kind: "add a field"
			readonly schema: number
			readonly relation: number
			readonly field: FieldKind
	  }
	| {
			readonly kind: "drop a field"
			readonly schema: number
			readonly relation: number
			readonly field: number
	  }
	| {
			readonly kind: "rename a field"
			readonly schema: number
			readonly relation: number
			readonly field: number
	  }
	| { readonly kind: "append a handle"; readonly schema: number }
	| { readonly kind: "drop a handle"; readonly schema: number; readonly handle: number }
	| { readonly kind: "move a handle earlier"; readonly schema: number; readonly handle: number }
	| { readonly kind: "add a schema" }
	| { readonly kind: "remove a schema"; readonly schema: number }
	| { readonly kind: "rename a schema"; readonly schema: number }

const fieldKindGen: Gen<FieldKind> = element(["int4", "bool", "uuid", "code"])

/** An edit that applies to the schema at `i`. */
const schemaChangeGen = (m: Model, i: number): Gen<Change> => {
	const s = defined(m.schemas[i], "an edited schema").current
	const relations = s.relations.length
	const withFields = Arr.filter(
		upTo(relations, (i) => i),
		(r) => Option.exists(Arr.get(s.relations, r), (x) => x.fields.length > 0)
	)
	const fieldEdit =
		(kind: "drop a field" | "rename a field"): Gen<Change> =>
		(source) => {
			const relation = source.draw(element(nonEmpty(withFields, "a relation with fields")))
			const fields = defined(s.relations[relation], "the relation").fields.length
			return { kind, schema: i, relation, field: source.draw(int(0, fields - 1)) }
		}
	return oneOf<Change>([
		map(array(fieldKindGen, { min: 0, max: 2 }), (fields) => ({
			kind: "add a relation",
			schema: i,
			fields
		})),
		map(int(0, relations - 1), (relation) => ({ kind: "rename a relation", schema: i, relation })),
		(source) => ({
			kind: "add a field",
			schema: i,
			relation: source.draw(int(0, relations - 1)),
			field: source.draw(fieldKindGen)
		}),
		constant({ kind: "append a handle", schema: i }),
		constant({ kind: "rename a schema", schema: i }),
		...(relations > 1
			? [
					map(int(0, relations - 1), (relation): Change => ({
						kind: "drop a relation",
						schema: i,
						relation
					}))
				]
			: []),
		...(withFields.length > 0 ? [fieldEdit("drop a field"), fieldEdit("rename a field")] : []),
		...(s.handles.length > 1
			? [
					map(int(0, s.handles.length - 1), (handle): Change => ({
						kind: "drop a handle",
						schema: i,
						handle
					})),
					map(int(1, s.handles.length - 1), (handle): Change => ({
						kind: "move a handle earlier",
						schema: i,
						handle
					}))
				]
			: [])
	])
}

const changeGen =
	(m: Model): Gen<Change> =>
	(source) => {
		const count = m.schemas.length
		return source.draw(
			weighted<Change>([
				[6, (inner) => inner.draw(schemaChangeGen(m, inner.draw(int(0, count - 1))))],
				[
					2,
					count < 2
						? constant({ kind: "add a schema" })
						: map(int(0, count - 1), (schema): Change => ({ kind: "remove a schema", schema }))
				]
			])
		)
	}

/** The model's state with schema `i` replaced. */
const withSchema = (m: Model, i: number, f: (s: SchemaState) => SchemaState): Model => ({
	...m,
	schemas: Arr.map(m.schemas, (s, j) => (j === i ? f(s) : s))
})

/** The model after an edit: each new name a fresh one, a schema removed or renamed abandoning its snapshot. */
const applyChange = (m: Model, c: Change): Model => {
	const n = m.fresh
	const next = { ...m, fresh: n + 1 }
	const editRelations = (
		i: number,
		f: (relations: ReadonlyArray<RelationSpec>) => ReadonlyArray<RelationSpec>
	): Model =>
		withSchema(next, i, (s) => ({
			...s,
			current: { ...s.current, relations: f(s.current.relations) }
		}))
	const editFields = (
		i: number,
		r: number,
		f: (fields: ReadonlyArray<FieldSpec>) => ReadonlyArray<FieldSpec>
	): Model =>
		editRelations(i, (relations) =>
			Arr.map(relations, (x, j) => (j === r ? { ...x, fields: f(x.fields) } : x))
		)
	switch (c.kind) {
		case "add a relation":
			return editRelations(c.schema, (relations) => [
				...relations,
				{
					id: n,
					name: `R${n}`,
					fields: Arr.map(c.fields, (kind, k) => ({ id: n * 10 + k, name: `f${n}x${k}`, kind }))
				}
			])
		case "drop a relation":
			return editRelations(c.schema, (relations) => Arr.remove(relations, c.relation))
		case "rename a relation":
			return editRelations(c.schema, (relations) =>
				Arr.map(relations, (x, j) => (j === c.relation ? { ...x, name: `R${n}` } : x))
			)
		case "add a field":
			return editFields(c.schema, c.relation, (fields) => [
				...fields,
				{ id: n, name: `f${n}`, kind: c.field }
			])
		case "drop a field":
			return editFields(c.schema, c.relation, (fields) => Arr.remove(fields, c.field))
		case "rename a field":
			return editFields(c.schema, c.relation, (fields) =>
				Arr.map(fields, (f, j) => (j === c.field ? { ...f, name: `f${n}` } : f))
			)
		case "append a handle":
			return withSchema(next, c.schema, (s) => ({
				...s,
				current: { ...s.current, handles: Arr.append(s.current.handles, { id: n, name: `h${n}` }) }
			}))
		case "drop a handle":
			return withSchema(next, c.schema, (s) => ({
				...s,
				current: {
					...s.current,
					handles: nonEmpty(Arr.remove(s.current.handles, c.handle), "a roster keeps a handle")
				}
			}))
		case "move a handle earlier":
			return withSchema(next, c.schema, (s) => {
				const h = s.current.handles
				const moved = defined(h[c.handle], "the moved handle")
				const before = defined(h[c.handle - 1], "the handle it moves before")
				return {
					...s,
					current: {
						...s.current,
						handles: Arr.map(h, (x, j) =>
							j === c.handle - 1 ? moved : j === c.handle ? before : x
						)
					}
				}
			})
		case "add a schema":
			return {
				...next,
				schemas: Arr.append(
					m.schemas,
					freshSchema({
						name: `Proj${n}`,
						relations: [{ id: n * 10, name: `R${n}`, fields: [] }],
						handles: [{ id: n * 10 + 1, name: `h${n}` }]
					})
				)
			}
		case "remove a schema": {
			const removed = defined(m.schemas[c.schema], "the removed schema")
			return {
				...next,
				schemas: nonEmpty(Arr.remove(m.schemas, c.schema), "a configuration keeps a schema"),
				leftovers: [...m.leftovers, ...leftoverOf(removed)]
			}
		}
		case "rename a schema": {
			const renamed = defined(m.schemas[c.schema], "the renamed schema")
			return {
				...withSchema(next, c.schema, (s) => freshSchema({ ...s.current, name: `Proj${n}` })),
				leftovers: [...m.leftovers, ...leftoverOf(renamed)]
			}
		}
	}
}

/** How generate names what it writes: after its change, by `--name`, or a custom folder, always named. */
type Naming =
	| { readonly kind: "derived" }
	| { readonly kind: "named"; readonly name: MigrationName }
	| { readonly kind: "custom"; readonly name: MigrationName }

/** `--schema`: none, a configured schema by its declared name or its PostgreSQL schema, or a name of none. */
type SchemaFlag =
	| { readonly kind: "none" }
	| { readonly kind: "declared"; readonly schema: number }
	| { readonly kind: "ident"; readonly schema: number }
	| { readonly kind: "unknown" }

interface GenerateParameters {
	readonly naming: Naming
	readonly flag: SchemaFlag
	/** Whether the command line declares the renames and drops the drafts need. */
	readonly declare: boolean
}

/** What generate is refused by, by its reason's tag, an undeclared drop by the compiler's reason. */
type Refusal =
	| "SchemaChoiceRefused"
	| "TreeRefused"
	| "RosterReordered"
	| "UndeclaredDrop"
	| "CustomBeforeInstall"
	| "FolderNameTooLong"
	| "a refusal the model has no name for"

/** A name of `bytes` letters. */
const lettersName = (bytes: number): MigrationName =>
	parsedMigrationName(
		Arr.join(
			upTo(bytes, () => "a"),
			""
		)
	)

/** The longest migration name a schema's first folder holds: the file name limit once its ordinal, 1, and `_` lead it. */
const longestName = lettersName(fileNameMaxBytes - "1_".length)

/** A migration name a byte past the longest: no folder's name holds it, a schema's first's neither. */
const tooLongName = lettersName(fileNameMaxBytes - "1_".length + 1)

const nameGen: Gen<MigrationName> = weighted([
	[4, map(element(["init", "add_tier", "note-2", "v2"]), parsedMigrationName)],
	[1, constant(longestName)]
])

const generateGen =
	(m: Model): Gen<GenerateParameters> =>
	(source) => ({
		naming: source.draw(
			weighted<Naming>([
				[3, constant({ kind: "derived" })],
				[2, map(nameGen, (name) => ({ kind: "named", name }))],
				[1, map(nameGen, (name) => ({ kind: "custom", name }))]
			])
		),
		flag: source.draw(
			m.schemas.length > 1
				? weighted<SchemaFlag>([
						[2, constant({ kind: "none" })],
						[2, map(int(0, m.schemas.length - 1), (schema) => ({ kind: "declared", schema }))],
						[2, map(int(0, m.schemas.length - 1), (schema) => ({ kind: "ident", schema }))],
						[1, constant({ kind: "unknown" })]
					])
				: weighted<SchemaFlag>([
						[8, constant({ kind: "none" })],
						[1, map(int(0, 0), (schema) => ({ kind: "declared", schema }))]
					])
		),
		declare: source.draw(
			weighted([
				[4, constant(true)],
				[1, constant(false)]
			])
		)
	})

/** The schemas a generate selects, by index. */
const selectedOf = (m: Model, flag: SchemaFlag): ReadonlyArray<number> =>
	flag.kind === "declared" || flag.kind === "ident"
		? [flag.schema]
		: upTo(m.schemas.length, (i) => i)

/** The declarations a generate's command line gives: every selected schema's needed ones, when it declares any. */
const declarationsOf = (m: Model, p: GenerateParameters): ReadonlyArray<string> =>
	p.naming.kind === "custom" || !p.declare
		? []
		: Arr.flatMap(selectedOf(m, p.flag), (i) =>
				neededOf(defined(m.schemas[i], "a selected schema"))
			)

/** A schema's next folder's ordinal: one past its newest folder's, 1 for its first. */
const ordinalOf = (s: SchemaState): number =>
	Option.match(Arr.last(s.folders), {
		onNone: () => 1,
		onSome: (f) => f.ordinal + 1
	})

/** Whether a generate names a schema's next folder past one file name: a --name its ordinal leaves too little room. */
const nameTooLong = (s: SchemaState, p: GenerateParameters): boolean =>
	p.naming.kind !== "derived" && `${ordinalOf(s)}_${p.naming.name}`.length > fileNameMaxBytes

/** What generate does to one selected schema: nothing, a custom folder, or a draft. */
const generatedFor = (m: Model, s: SchemaState, p: GenerateParameters): SchemaState => {
	if (p.naming.kind === "custom") {
		return {
			...s,
			folders: [
				...s.folders,
				{
					ordinal: ordinalOf(s),
					name: { kind: "given", name: p.naming.name },
					kind: "custom",
					placeholders: 0,
					loss: "none"
				}
			]
		}
	}
	const committed = s.committed
	if (committed !== undefined && sameSpec(committed, s.current)) {
		return s
	}
	const codes = draftedCodes(s)
	return {
		...s,
		committed: s.current,
		codes: Arr.appendAll(
			s.codes,
			Arr.filter(codes, ([h]) => Option.isNone(codeOf(s, h)))
		),
		nextCode: s.nextCode + Arr.filter(codes, ([h]) => Option.isNone(codeOf(s, h))).length,
		folders: [
			...s.folders,
			{
				ordinal: ordinalOf(s),
				name:
					p.naming.kind === "named" ? { kind: "given", name: p.naming.name } : { kind: "derived" },
				kind: "drafted",
				placeholders: placeholdersOf(s),
				loss: committed === undefined && abandonedOf(m).length > 0 ? "undecided" : "none"
			}
		]
	}
}

/**
 * The model's verdict on a generate: the schema choice, then each selected schema in configured order (its directory,
 * then for a draft its roster's order and its declarations), the first refusal refusing the whole command; otherwise
 * every selected schema's draft written.
 */
const judgeGenerate = (m: Model, p: GenerateParameters): Verdict<Model, Refusal> => {
	const several = m.schemas.length > 1
	if (p.flag.kind !== "none" && (!several || p.flag.kind === "unknown")) {
		return refused("SchemaChoiceRefused")
	}
	if (
		p.flag.kind === "none" &&
		several &&
		(p.naming.kind === "custom" || declarationsOf(m, p).length > 0)
	) {
		return refused("SchemaChoiceRefused")
	}
	const selected = selectedOf(m, p.flag)
	for (const i of selected) {
		const s = defined(m.schemas[i], "a selected schema")
		if (s.blocked) {
			return refused("TreeRefused")
		}
		if (p.naming.kind === "custom" && s.committed === undefined) {
			return refused("CustomBeforeInstall")
		}
		if (p.naming.kind !== "custom") {
			if (reordered(s)) {
				return refused("RosterReordered")
			}
			if (!p.declare && neededOf(s).length > 0) {
				return refused("UndeclaredDrop")
			}
		}
		const drafts =
			p.naming.kind === "custom" || s.committed === undefined || !sameSpec(s.committed, s.current)
		if (drafts && nameTooLong(s, p)) {
			return refused("FolderNameTooLong")
		}
	}
	return accepted({
		...m,
		schemas: Arr.map(m.schemas, (s, i) => (Arr.contains(selected, i) ? generatedFor(m, s, p) : s))
	})
}

/** A finding of `grizzle check`, by its kind. */
type FindingKind = keyof typeof refusalText

/** What `grizzle check` finds for one schema, by kind, in the order it reports them. */
const findingsOf = (s: SchemaState): ReadonlyArray<FindingKind> => {
	if (s.blocked) {
		return ["strayEntry"]
	}
	const files: ReadonlyArray<FindingKind> = Arr.flatMap(s.folders, (f) => [
		...(f.placeholders > 0 ? upTo(f.placeholders, (): FindingKind => "placeholder") : []),
		...(f.loss === "undecided" ? (["unresolvedLoss"] as const) : [])
	])
	const committed = s.committed
	const draft: ReadonlyArray<FindingKind> = reordered(s)
		? ["rosterReordered"]
		: neededOf(s).length > 0
			? ["undeclaredDrop"]
			: committed === undefined
				? ["ungenerated", ...Arr.map(loginFileFindings("missing"), (f) => f.kind)]
				: !sameSpec(committed, s.current)
					? ["ungenerated", ...Arr.map(loginFileFindings("stale"), (f) => f.kind)]
					: []
	return [...files, ...draft]
}

/** Every placeholder of every folder reviewed. */
const reviewed = (m: Model): Model => ({
	...m,
	schemas: Arr.map(m.schemas, (s) => ({
		...s,
		folders: Arr.map(s.folders, (f) => ({ ...f, placeholders: 0 }))
	}))
})

/** The loss of schema `i`'s first draft written in. */
const decided = (m: Model, i: number): Model =>
	withSchema(m, i, (s) => ({
		...s,
		folders: Arr.map(s.folders, (f) => (f.loss === "undecided" ? { ...f, loss: "decided" } : f))
	}))

/** The schemas, by index, whose state `holds` says something of. */
const schemasWhere = (m: Model, holds: (s: SchemaState) => boolean): ReadonlyArray<number> =>
	Arr.filter(
		upTo(m.schemas.length, (i) => i),
		(i) => Option.exists(Arr.get(m.schemas, i), holds)
	)

const anyWhere =
	(holds: (s: SchemaState) => boolean) =>
	(m: Model): boolean =>
		schemasWhere(m, holds).length > 0

const indexOf =
	(holds: (s: SchemaState) => boolean) =>
	(m: Model): Gen<number> =>
		element(nonEmpty(schemasWhere(m, holds), "a schema the command applies to"))

const undecided = (s: SchemaState): boolean => Arr.some(s.folders, (f) => f.loss === "undecided")

const unhidden = (s: SchemaState): boolean => s.folders.length > 0 && !s.hidden

const blockable = (s: SchemaState): boolean => s.folders.length === 0 && !s.blocked

/** The parameters each command of the loop draws. */
type ProjectParameters = {
	readonly "edit the code": Change
	readonly "grizzle generate": GenerateParameters
	readonly "grizzle check": undefined
	readonly "review the placeholders": undefined
	readonly "decide the data loss": number
	readonly "leave a hidden entry": number
	readonly "make a file of a schema's directory": number
	readonly "remove that file": number
	readonly "delete a leftover directory": number
}

export const machine: Machine<Model, ProjectParameters, Refusal> = {
	initial,
	commands: {
		"edit the code": {
			weight: 4,
			applies: () => true,
			parameters: changeGen,
			judge: (m, c) => accepted(applyChange(m, c))
		},
		"grizzle generate": {
			weight: 4,
			applies: () => true,
			parameters: generateGen,
			judge: judgeGenerate
		},
		"grizzle check": {
			weight: 2,
			applies: () => true,
			parameters: () => constant(undefined),
			judge: (m) => accepted(m)
		},
		"review the placeholders": {
			weight: 2,
			applies: anyWhere((s) => Arr.some(s.folders, (f) => f.placeholders > 0)),
			parameters: () => constant(undefined),
			judge: (m) => accepted(reviewed(m))
		},
		"decide the data loss": {
			weight: 2,
			applies: anyWhere(undecided),
			parameters: indexOf(undecided),
			judge: (m, i) => accepted(decided(m, i))
		},
		"leave a hidden entry": {
			weight: 1,
			applies: anyWhere(unhidden),
			parameters: indexOf(unhidden),
			judge: (m, i) => accepted(withSchema(m, i, (s) => ({ ...s, hidden: true })))
		},
		"make a file of a schema's directory": {
			weight: 1,
			applies: anyWhere(blockable),
			parameters: indexOf(blockable),
			judge: (m, i) => accepted(withSchema(m, i, (s) => ({ ...s, blocked: true })))
		},
		"remove that file": {
			weight: 1,
			applies: anyWhere((s) => s.blocked),
			parameters: indexOf((s) => s.blocked),
			judge: (m, i) => accepted(withSchema(m, i, (s) => ({ ...s, blocked: false })))
		},
		"delete a leftover directory": {
			weight: 2,
			applies: (m) => m.leftovers.length > 0,
			parameters: (m) => int(0, m.leftovers.length - 1),
			judge: (m, i) => accepted({ ...m, leftovers: Arr.remove(m.leftovers, i) })
		}
	}
}

/** The findings the loop's model predicts, each a situation of its own. */
const checkedKinds = [
	"placeholder",
	"unresolvedLoss",
	"undeclaredDrop",
	"rosterReordered",
	"ungenerated",
	"servedMissing",
	"servedStale",
	"documentMissing",
	"documentStale",
	"strayEntry",
	"strayInstallation"
] as const satisfies ReadonlyArray<FindingKind>

/** The situations the loop must reach. */
export type ProjectFeature =
	| "a first draft"
	| "a change drafted"
	| "nothing to draft"
	| "a draft named by --name"
	| "a draft named after its change"
	| "a folder named at the file name limit"
	| "a custom folder"
	| "a folder past the tenth"
	| "two schemas drafted at once"
	| "--schema by its declared name"
	| "--schema by its PostgreSQL schema"
	| "a placeholder drafted"
	| "the placeholders reviewed"
	| "a first draft beside an abandoned schema"
	| "the loss decided"
	| "renames and drops declared"
	| "a hidden entry ignored"
	| "a leftover directory deleted"
	| `generate refused: ${Exclude<Refusal, "a refusal the model has no name for">}`
	| "check passes"
	| `check finds ${(typeof checkedKinds)[number]}`

/** The workspace one program runs in, and the case its steps note what they reach through. */
interface Workspace {
	readonly dir: string
	readonly c: Case<ProjectFeature>
}

/** The roster and relations of a schema's code, as a configuration's schema value is built from them. */
type ProjectRelation = Relation<
	string,
	Record<string, FieldBase>,
	readonly [string, ...Array<string>]
>

const rosterOf = (spec: SchemaSpec) =>
	closed.ordered(
		"Kind",
		Arr.map(spec.handles, (h) => h.name)
	)

const fieldOf = (kind: FieldKind, roster: ReturnType<typeof rosterOf>): FieldBase => {
	switch (kind) {
		case "int4":
			return int4
		case "bool":
			return bool
		case "uuid":
			return Id
		case "code":
			return closedId(roster)
	}
}

const schemaOf = (
	name: string,
	relations: Readonly<Record<string, ReturnType<typeof rosterOf> | ProjectRelation>>
) => schema(name, Rec.values(relations), [])

/** A schema's value and its login `server`, whose role `reader` reads every relation, built from its code. */
const builtOf = (spec: SchemaSpec) => {
	const Kind = rosterOf(spec)
	const relations: Record<string, ReturnType<typeof rosterOf> | ProjectRelation> = { Kind }
	for (const r of spec.relations) {
		const fields: Record<string, FieldBase> = { id: Id }
		for (const f of r.fields) {
			fields[f.name] = fieldOf(f.kind, Kind)
		}
		relations[r.name] = relationBuilder(r.name, fields, ["id"], [])
	}
	const value = schemaOf(spec.name, relations)
	return {
		schema: value,
		server: login(
			value,
			"server",
			[role(value, "reader", value.relations, { writes: {}, contexts: [], scope: {} })],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	}
}

/** The configuration of the model's schemas and their logins, as defineConfig builds it. */
const configOf = (m: Model) => {
	const built = Arr.map(m.schemas, (s) => builtOf(s.current))
	return defineConfig({
		installations: () =>
			Promise.resolve({
				schemas: [
					Arr.headNonEmpty(built).schema,
					...Arr.map(Arr.tailNonEmpty(built), (b) => b.schema)
				],
				logins: Arr.map(built, (b) => b.server)
			}),
		migrations: "migrations",
		rolePrefixBytes: 0,
		planAdvice: "pinned",
		connection: Effect.succeed(offlineOwner)
	})
}

/** The ordinal of a folder of the model's ordinal `ordinal`, as the command line writes it: the one grammar's of a
 * folder's name. */
const ordinalText = (ordinal: number): FolderOrdinal => parsedOrdinal(String(ordinal))

const directoryOf = (r: Workspace, s: SchemaState): string =>
	`${r.dir}/migrations/${identOf(s.current.name)}`

/** Every entry under the migrations directory with its text, a directory's empty: what a refusal must leave alone. */
const contents = (r: Workspace) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const root = `${r.dir}/migrations`
		if (!(yield* fs.exists(root))) {
			return []
		}
		const out: Array<readonly [string, string]> = []
		const entries = yield* fs.readDirectory(root, { recursive: true })
		for (const entry of Arr.sort(entries, Order.String)) {
			const info = yield* fs.stat(`${root}/${entry}`)
			if (info.type === "Directory") {
				out.push([entry, "/"])
				continue
			}
			const text = yield* fs.readFileString(`${root}/${entry}`)
			out.push([entry, text])
		}
		return out
	})

/** A schema's folders on disk, by name: its directory's entries but snapshot.json and hidden ones. */
const foldersOnDisk = (r: Workspace, s: SchemaState) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = directoryOf(r, s)
		if (s.blocked || !(yield* fs.exists(dir))) {
			return []
		}
		const entries = yield* fs.readDirectory(dir)
		return migrationFolders(entries)
	})

/** The texts of a schema's snapshot files, none where it holds none: generate writes snapshot.json and manifest.json
 * together. */
/** A snapshot's two files as texts a test compares, whole. */
const textsOf = (files: SnapshotFiles) => ({
	snapshot: joined(files.snapshot),
	manifest: joined(files.manifest)
})

const snapshotFilesOf = (r: Workspace, s: SchemaState) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const directory = directoryOf(r, s)
		if (s.blocked || !(yield* fs.exists(`${directory}/${snapshotFileName}`))) {
			return Option.none<SnapshotFiles>()
		}
		const snapshot = yield* fs.readFileString(`${directory}/${snapshotFileName}`)
		const manifest = yield* fs.readFileString(`${directory}/${manifestFileName}`)
		return Option.some({ snapshot: chunked(snapshot), manifest: chunked(manifest) })
	})

/** The SQL files of a folder of a schema, by name, with their texts. */
const sqlFilesOf = (folder: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs.readDirectory(folder)
		const names = Arr.sort(
			Arr.filter(entries, (n) => Str.endsWith(".sql")(n)),
			Order.String
		)
		return yield* Effect.forEach(names, (name) =>
			Effect.map(fs.readFileString(`${folder}/${name}`), (text) => ({ name, text }))
		)
	})

/** Every schema's folders on disk are the model's: as many, each named by its ordinal and its given name. */
const confirmFolders = (r: Workspace, m: Model) =>
	Effect.forEach(m.schemas, (s) =>
		Effect.map(foldersOnDisk(r, s), (names) => {
			assert.equal(
				names.length,
				s.folders.length,
				`the folders of ${s.current.name}: ${Arr.join(names, ", ")}`
			)
			for (const [name, f] of Arr.zip(names, s.folders)) {
				assert.ok(parseFolderName(name) !== undefined, `${name} is a folder's name`)
				assert.ok(
					Str.startsWith(`${ordinalText(f.ordinal)}_`)(name),
					`${name} is of the ordinal ${f.ordinal}`
				)
				if (f.name.kind === "given") {
					assert.equal(name, `${ordinalText(f.ordinal)}_${f.name.name}`)
				}
			}
		})
	)

/** The command line's arguments of a generate. */
const generateArgv = (m: Model, p: GenerateParameters): ReadonlyArray<string> => {
	const naming = (() => {
		switch (p.naming.kind) {
			case "derived":
				return []
			case "named":
				return ["--name", p.naming.name]
			case "custom":
				return ["--custom", "--name", p.naming.name]
		}
	})()
	const flag = (() => {
		const f = p.flag
		switch (f.kind) {
			case "none":
				return []
			case "declared":
				return ["--schema", defined(m.schemas[f.schema], "the chosen schema").current.name]
			case "ident":
				return ["--schema", identOf(defined(m.schemas[f.schema], "the chosen schema").current.name)]
			case "unknown":
				return ["--schema", "Nope"]
		}
	})()
	return ["generate", configName, ...naming, ...flag, ...declarationsOf(m, p)]
}

/** What the system answered a generate: it ran, or the refusal its CliError names. */
const answerOf = (ran: CliRun): Answer<Refusal> => {
	const report = ran.report
	if (report.outcome !== "refused") {
		return took
	}
	const refusal = report.refusal
	if (refusal._tag !== "CliError") {
		return refused("a refusal the model has no name for")
	}
	const reason = refusal.reason
	if (
		reason._tag === "SchemaChoiceRefused" ||
		reason._tag === "TreeRefused" ||
		reason._tag === "RosterReordered" ||
		reason._tag === "CustomBeforeInstall"
	) {
		return refused(reason._tag)
	}
	if (reason._tag !== "DraftRefused") {
		return refused("a refusal the model has no name for")
	}
	const compiled = reason.error.reason
	return refused(
		compiled._tag === "UndeclaredDrop"
			? "UndeclaredDrop"
			: compiled._tag === "ResourceBound" && compiled.bound.kind === "folderNameBytes"
				? "FolderNameTooLong"
				: "a refusal the model has no name for"
	)
}

/** The exit status an answer ends with: 0 when the command ran, 2 for a usage error, 1 for any other refusal. */
const statusOf = (answer: Answer<Refusal>): number =>
	answer.kind === "accepted" ? 0 : answer.refusal === "SchemaChoiceRefused" ? 2 : 1

/**
 * The draft the pure generator gives a schema's code from the committed snapshot read before the command: the schema
 * compiled with its login and the login's workload, under the codes drafted from the snapshot's, named and stamped as
 * the command names and stamps it.
 */
const oracleDraft = (
	spec: SchemaSpec,
	previousText: Option.Option<SnapshotFiles>,
	naming: FolderNaming,
	ordinal: FolderOrdinal,
	declared: Declarations,
	abandoned: ReadonlyArray<AbandonedSchema>
) => {
	const b = builtOf(spec)
	const previous: PriorSnapshot = Option.match(previousText, {
		onNone: () => emptySnapshot({ schemaName: spec.name, schema: identOf(spec.name) }),
		onSome: (files) => succeeded(readSnapshot(files), "the committed snapshot").snapshot
	})
	const plan = succeeded(
		compileTestWorkload(
			[{ login: b.server.name, workloads: b.server.workload }],
			b.schema,
			testCompile
		)
	)
	const owned = owning(b.schema)
	const logins = [succeeded(ownLogin(defined(loginDescOf(b.server), "a login value")))]
	const codes = succeeded(draftCodes(b.schema, fromSnapshot(previous), declared))
	const installation = succeeded(
		fixtureInstallation(
			owned,
			completeInstallOptions(
				owned,
				installationsOf(owned),
				logins,
				[workloadExtension(plan)],
				codes,
				"pinned"
			)
		)
	)
	return succeeded(
		generateMigration(
			{
				previous,
				installation,
				relocation: unrelocated,
				declared,
				naming,
				ordinal,
				abandoned: Option.isSome(previousText) ? [] : abandoned
			},
			silentPhases
		)
	)
}

/** The written folder, file by file, is the expected one: its entries, every SQL file's text and its meta.json's. */
const confirmFolder = (
	dir: string,
	expected: {
		readonly metaText: TextChunks
		readonly files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
	}
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs.readDirectory(dir)
		unorderedEqual(entries, [metaFileName, ...Arr.map(expected.files, (f) => f.name)])
		const metaText = yield* fs.readFileString(`${dir}/${metaFileName}`)
		assert.equal(metaText, joined(expected.metaText))
		for (const f of expected.files) {
			const text = yield* fs.readFileString(`${dir}/${f.name}`)
			assert.equal(text, joined(f.text), f.name)
		}
	})

const runGenerate = (
	r: Workspace,
	p: GenerateParameters,
	before: Model,
	after: Model,
	verdict: Verdict<Model, Refusal>
) =>
	Effect.gen(function* () {
		const argv = generateArgv(before, p)
		const listed = yield* contents(r)
		const previous = yield* Effect.forEach(before.schemas, (s) => snapshotFilesOf(r, s))
		const ran = yield* cliOver(r.dir, configOf(before), argv)
		const answer = answerOf(ran)
		assert.equal(ran.code, statusOf(answer), `grizzle ${Arr.join(argv, " ")}: ${ran.stderr}`)
		if (Arr.some(before.schemas, (s) => s.hidden)) {
			r.c.note("a hidden entry ignored")
		}
		if (answer.kind === "refused") {
			const left = yield* contents(r)
			assert.deepEqual(left, listed, "a refusal writes nothing")
			if (answer.refusal !== "a refusal the model has no name for") {
				r.c.note(`generate refused: ${answer.refusal}`)
			}
			return answer
		}
		if (verdict.kind === "refused") {
			return answer
		}
		yield* confirmFolders(r, after)
		const declared = succeeded(parseArgs(argv), "the command line")
		const mode =
			declared.kind === "compile" && declared.command.kind === "generate"
				? declared.command.mode
				: assert.fail("a generate command line")
		const declarations = mode.kind === "draft" ? mode.declared : noDeclarations
		if (declarations.renames.length + declarations.drops.length > 0) {
			r.c.note("renames and drops declared")
		}
		const abandoned: ReadonlyArray<AbandonedSchema> = Arr.map(
			Arr.sort(Arr.map(abandonedOf(before), identOf), Order.String),
			(ident) => ({ schema: ident, directory: `migrations/${ident}` })
		)
		const written = Arr.filter(
			upTo(after.schemas.length, (i) => i),
			(i) => {
				const was = defined(before.schemas[i], "a schema before")
				return defined(after.schemas[i], "a schema after").folders.length > was.folders.length
			}
		)
		if (written.length === 0) {
			r.c.note("nothing to draft")
		}
		if (written.length > 1) {
			r.c.note("two schemas drafted at once")
		}
		if (p.flag.kind === "declared") {
			r.c.note("--schema by its declared name")
		}
		if (p.flag.kind === "ident") {
			r.c.note("--schema by its PostgreSQL schema")
		}
		for (const [i, s] of after.schemas.entries()) {
			const was = defined(before.schemas[i], "a schema before")
			const text = yield* snapshotFilesOf(r, s)
			const previousText = defined(previous[i], "a schema's committed snapshot")
			if (!Arr.contains(written, i)) {
				assert.deepEqual(text, previousText, `${s.current.name}'s snapshot.json stands`)
				continue
			}
			const folder = Arr.lastNonEmpty(nonEmpty(s.folders, "a written folder"))
			const onDisk = yield* foldersOnDisk(r, s)
			const name = Arr.lastNonEmpty(nonEmpty(onDisk, "a folder on disk"))
			const dir = `${directoryOf(r, s)}/${name}`
			const ordinal = ordinalText(folder.ordinal)
			if (Str.length(name) === fileNameMaxBytes) {
				r.c.note("a folder named at the file name limit")
			}
			if (folder.ordinal > 10) {
				r.c.note("a folder past the tenth")
			}
			if (folder.kind === "custom") {
				r.c.note("a custom folder")
				const previousSnapshot = Option.match(previousText, {
					onNone: () => assert.fail("a custom folder is written over a committed snapshot"),
					onSome: (t) => succeeded(readSnapshot(t), "the committed snapshot").snapshot
				})
				const custom = succeeded(
					customMigration({
						snapshot: previousSnapshot,
						name:
							folder.name.kind === "given"
								? folder.name.name
								: assert.fail("a custom folder is named"),
						ordinal
					})
				)
				assert.equal(name, custom.name)
				yield* confirmFolder(dir, custom)
				assert.deepEqual(text, previousText, "a custom folder leaves snapshot.json alone")
				continue
			}
			r.c.note(was.committed === undefined ? "a first draft" : "a change drafted")
			r.c.note(
				folder.name.kind === "given" ? "a draft named by --name" : "a draft named after its change"
			)
			const draft = oracleDraft(
				was.current,
				previousText,
				folder.name.kind === "given"
					? { kind: "named", name: folder.name.name }
					: { kind: "derived" },
				ordinal,
				declarations,
				abandoned
			)
			assert.equal(name, draft.folder.name)
			yield* confirmFolder(dir, draft.folder)
			assert.deepEqual(
				Option.map(text, textsOf),
				Option.some(textsOf(succeeded(writeSnapshot(draft), "the draft's snapshot files"))),
				"the snapshot's files are the draft's"
			)
			const placeholders = Arr.flatMap(draft.folder.files, (f) =>
				Arr.filter(findMarkers(new ChunkView(f.text)), (m) => m.kind === "placeholder")
			).length
			assert.equal(
				placeholders,
				folder.placeholders,
				"a placeholder's two lines for each field added"
			)
			if (placeholders > 0) {
				r.c.note("a placeholder drafted")
			}
			const losses = Arr.flatMap(draft.folder.meta.files, (f) =>
				Arr.filter(f.steps, (step) => step.kind === "loss")
			).length
			assert.equal(
				losses,
				folder.loss === "undecided" ? 1 : 0,
				"the loss of the abandoned schemas' rows"
			)
			if (losses > 0) {
				r.c.note("a first draft beside an abandoned schema")
			}
		}
		return answer
	})

const runCheck = (r: Workspace, m: Model) =>
	Effect.gen(function* () {
		const config = configOf(m)
		const ran = yield* cliOver(r.dir, config, ["check", configName])
		const read = yield* resolvedConfig(config, `${r.dir}/${configName}`)
		const resolved = succeeded(read)
		const every = yield* check(resolved, r.dir, silentPhases)
		const checks = Arr.take(every, m.schemas.length)
		const strays = Arr.drop(every, m.schemas.length)
		const expected = Arr.map(m.schemas, findingsOf)
		const sorted = (kinds: ReadonlyArray<FindingKind>) => Arr.sort(kinds, Order.String)
		assert.deepEqual(
			Arr.map(checks, (c) => sorted(Arr.map(c.findings, (f) => f.kind))),
			Arr.map(expected, sorted),
			"each schema's findings"
		)
		unorderedEqual(
			Arr.map(strays, (c) => Arr.join([c.schema, ...Arr.map(c.findings, (f) => f.kind)], " ")),
			Arr.map(m.leftovers, (l) => `${identOf(l.name)} strayInstallation`),
			"each leftover directory found once"
		)
		const markerLines = yield* Effect.forEach(m.schemas, (s) =>
			Effect.gen(function* () {
				const lines: Array<string> = []
				for (const name of yield* foldersOnDisk(r, s)) {
					for (const f of yield* sqlFilesOf(`${directoryOf(r, s)}/${name}`)) {
						for (const marker of findMarkers(f.text)) {
							lines.push(`migrations/${identOf(s.current.name)}/${name}/${f.name}:${marker.line}`)
						}
					}
				}
				return lines
			})
		)
		assert.deepEqual(
			Arr.map(checks, (c) =>
				Arr.sort(
					Arr.flatMap(c.findings, (f) => (f.kind === "placeholder" ? [f.where] : [])),
					Order.String
				)
			),
			Arr.map(markerLines, (lines) => Arr.sort(lines, Order.String)),
			"each placeholder found at its file and line"
		)
		const found = [
			...Arr.flatten(expected),
			...Arr.map(m.leftovers, (): FindingKind => "strayInstallation")
		]
		assert.equal(ran.code, found.length > 0 ? 1 : 0, ran.stderr)
		assert.equal(ran.report.outcome, "ran")
		if (Arr.some(m.schemas, (s) => s.hidden)) {
			r.c.note("a hidden entry ignored")
		}
		if (found.length === 0) {
			r.c.note("check passes")
		}
		for (const kind of checkedKinds) {
			if (Arr.contains(found, kind)) {
				r.c.note(`check finds ${kind}`)
			}
		}
		return took
	})

/** Rewrites every SQL file of every folder of the configured schemas by `edit`. */
const rewriteFolders = (
	r: Workspace,
	m: Model,
	edit: (text: string) => string,
	only: (s: SchemaState, folder: number) => boolean
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		for (const s of m.schemas) {
			for (const [i, name] of (yield* foldersOnDisk(r, s)).entries()) {
				if (!only(s, i)) {
					continue
				}
				const dir = `${directoryOf(r, s)}/${name}`
				for (const f of yield* sqlFilesOf(dir)) {
					yield* fs.writeFileString(`${dir}/${f.name}`, edit(f.text))
				}
			}
		}
	})

/** A reviewer's value for each placeholder, and the marker lines deleted. */
const resolvePlaceholders = (text: string): string =>
	Str.replaceAll(
		placeholderToken,
		"3"
	)(
		Arr.join(
			Arr.filter(
				Str.split(text, "\n"),
				(l) => !Str.startsWith(placeholderMarker)(Str.trimStart(l))
			),
			"\n"
		)
	)

/** The loss written in: the commented CREATE SCHEMA below its marker uncommented. */
const writeLossIn = (text: string): string =>
	Arr.join(
		Arr.map(Str.split(text, "\n"), (l) =>
			Str.startsWith("-- CREATE SCHEMA ")(l) ? Str.slice("-- ".length)(l) : l
		),
		"\n"
	)

const runReview = (r: Workspace, m: Model) =>
	Effect.gen(function* () {
		r.c.note("the placeholders reviewed")
		yield* rewriteFolders(r, m, resolvePlaceholders, () => true)
		for (const s of m.schemas) {
			for (const name of yield* foldersOnDisk(r, s)) {
				for (const f of yield* sqlFilesOf(`${directoryOf(r, s)}/${name}`)) {
					assert.deepEqual(findMarkers(f.text), [], `${name}/${f.name} reviewed`)
				}
			}
		}
		return took
	})

const runDecide = (r: Workspace, m: Model, i: number) =>
	Effect.gen(function* () {
		r.c.note("the loss decided")
		const target = defined(m.schemas[i], "the schema whose loss is decided")
		yield* rewriteFolders(
			r,
			m,
			writeLossIn,
			(s, folder) =>
				s === target && Option.exists(Arr.get(s.folders, folder), (f) => f.loss === "undecided")
		)
		return took
	})

const runHidden = (r: Workspace, m: Model, i: number) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.writeFileString(`${directoryOf(r, defined(m.schemas[i], "a schema"))}/.DS_Store`, "")
		return took
	})

const runBlock = (r: Workspace, m: Model, i: number, block: boolean) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = directoryOf(r, defined(m.schemas[i], "a schema"))
		if (block) {
			yield* fs.makeDirectory(`${r.dir}/migrations`, { recursive: true })
			yield* fs.writeFileString(path, "not a directory\n")
		} else {
			yield* fs.remove(path)
		}
		return took
	})

/** The leftover directory `i` deleted, as a person deletes a schema they removed or renamed. */
const runDelete = (r: Workspace, m: Model, i: number) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const left = defined(m.leftovers[i], "a leftover directory")
		yield* fs.remove(`${r.dir}/migrations/${identOf(left.name)}`, { recursive: true })
		r.c.note("a leftover directory deleted")
		return took
	})

export const realOf = (
	r: Workspace
): Real<
	Model,
	ProjectParameters,
	Refusal,
	PlatformError.PlatformError | CliError,
	FileSystem.FileSystem | Path.Path
> => ({
	"edit the code": () => Effect.succeed(took),
	"grizzle generate": (p, before, after, verdict) => runGenerate(r, p, before, after, verdict),
	"grizzle check": (_p, before) => runCheck(r, before),
	"review the placeholders": (_p, before) => runReview(r, before),
	"decide the data loss": (i, before) => runDecide(r, before, i),
	"leave a hidden entry": (i, before) => runHidden(r, before, i),
	"make a file of a schema's directory": (i, before) => runBlock(r, before, i, true),
	"remove that file": (i, before) => runBlock(r, before, i, false),
	"delete a leftover directory": (i, before) => runDelete(r, before, i)
})

/** How many steps a program of the loop takes. */
const programSize = { min: 1, max: 12 } as const

/** A step of the loop, as a program holds it. */
type ProjectStep = Step<ProjectParameters>

/** The model's verdict on `command` run with `parameters` in `m`. */
const judgeOf = <K extends keyof ProjectParameters>(
	command: K,
	m: Model,
	parameters: ProjectParameters[K]
): Verdict<Model, Refusal> => machine.commands[command].judge(m, parameters)

/** The model after a step, as a program's run advances it: the state its verdict claims, or as it was when refused. */
const afterStep = (m: Model, step: ProjectStep): Model => {
	const verdict = judgeOf(step.command, m, step.parameters)
	return verdict.kind === "accepted" ? verdict.next : m
}

/** Every command of the loop, each at its weight. */
const everyCommand = fullSwarm(Struct.keys(machine.commands))

/**
 * A program that runs `script`, each step built in the model's state its steps before it leave, and then any program
 * of the loop from the state the script leaves, no longer in all than a program of the loop.
 */
const scripted =
	(
		script: Arr.NonEmptyReadonlyArray<(m: Model) => Gen<ProjectStep>>
	): Gen<Program<ProjectParameters>> =>
	(source) => {
		const [model, steps] = Arr.mapAccum(script, machine.initial, (m, next) => {
			const step = source.draw(next(m))
			return [afterStep(m, step), step]
		})
		const rest = source.draw(
			program(
				{ ...machine, initial: model },
				{ min: 0, max: programSize.max - script.length },
				everyCommand
			)
		)
		return [...steps, ...rest]
	}

/** A step that builds its parameters whatever the model's state. */
type Script = (m: Model) => Gen<ProjectStep>

/** A generate with the parameters `naming`, `flag` and `declare` draw. */
const generateWith =
	(naming: Gen<Naming>, flag: SchemaFlag, declare: boolean): Script =>
	() =>
		map(naming, (n): ProjectStep => ({
			command: "grizzle generate",
			parameters: { naming: n, flag, declare }
		}))

/** A draft named after its change or by --name. */
const draftNaming: Gen<Naming> = weighted<Naming>([
	[3, constant({ kind: "derived" })],
	[2, map(nameGen, (name) => ({ kind: "named", name }))]
])

/**
 * A generate that drafts every schema as it stands, named after its change or by --name, declaring what it needs where
 * `declare` holds and nothing otherwise.
 */
const generateStep = (declare: boolean): Script =>
	generateWith(draftNaming, { kind: "none" }, declare)

/** A generate declaring what it needs (generateStep). */
const draftStep = generateStep(true)

/** A generate declaring nothing, whatever its drafts need (generateStep). */
const undeclaredStep = generateStep(false)

/** A draft named by --name, of any name. */
const namedStep = generateWith(
	map(nameGen, (name) => ({ kind: "named", name })),
	{ kind: "none" },
	true
)

/** A draft named after its change. */
const derivedStep = generateWith(constant({ kind: "derived" }), { kind: "none" }, true)

/** A draft named by --name with the longest name, at the file name limit once its ordinal prefixes it. */
const longestStep = generateWith(
	constant({ kind: "named", name: longestName }),
	{ kind: "none" },
	true
)

/** A draft named by --name a byte past the longest name: no folder holds it. */
const tooLongStep = generateWith(
	constant({ kind: "named", name: tooLongName }),
	{ kind: "none" },
	true
)

/** A custom folder named `seed`, which every ordinal's room holds. */
const seedStep = generateWith(
	constant({ kind: "custom", name: parsedMigrationName("seed") }),
	{ kind: "none" },
	true
)

/** A custom folder, named by --name. */
const customStep = generateWith(
	map(nameGen, (name) => ({ kind: "custom", name })),
	{ kind: "none" },
	true
)

/** A draft of the first schema alone, chosen by `--schema` as `flag` names it. */
const chosenStep = (flag: "declared" | "ident"): Script =>
	generateWith(draftNaming, { kind: flag, schema: 0 }, true)

/** An edit of the first schema's code, built in the model's state. */
const editStep =
	(change: (m: Model) => Gen<Change>) =>
	(m: Model): Gen<ProjectStep> =>
		map(change(m), (parameters): ProjectStep => ({ command: "edit the code", parameters }))

/** A check of every schema. */
const checkStep = (): Gen<ProjectStep> =>
	constant({ command: "grizzle check", parameters: undefined })

/** A file made where the first schema's directory goes, before its first draft (blockable). */
const blockStep = (): Gen<ProjectStep> =>
	constant({ command: "make a file of a schema's directory", parameters: 0 })

/** The first schema renamed in code, which leaves its directory behind once anything is written there. */
const renameSchema = (): Gen<Change> => constant({ kind: "rename a schema", schema: 0 })

/** The first leftover directory deleted. */
const deleteStep = (): Gen<ProjectStep> =>
	constant({ command: "delete a leftover directory", parameters: 0 })

/** Every placeholder reviewed. */
const reviewStep = (): Gen<ProjectStep> =>
	constant({ command: "review the placeholders", parameters: undefined })

/** The first schema's loss decided. */
const decideStep = (): Gen<ProjectStep> =>
	constant({ command: "decide the data loss", parameters: 0 })

/** A hidden entry left beside the first schema's folders. */
const hiddenStep = (): Gen<ProjectStep> =>
	constant({ command: "leave a hidden entry", parameters: 0 })

/** A schema added to the configuration. */
const addSchema = (): Gen<Change> => constant({ kind: "add a schema" })

/** A handle appended to the first schema's roster. */
const appendHandle = (): Gen<Change> => constant({ kind: "append a handle", schema: 0 })

/** The first schema's first relation renamed, which its next draft declares or refuses as a drop (neededOf). */
const renameRelation = (): Gen<Change> =>
	constant({ kind: "rename a relation", schema: 0, relation: 0 })

/** The first schema's roster's last handle moved before the one declared before it. */
const moveLastHandle = (m: Model): Gen<Change> =>
	constant({
		kind: "move a handle earlier",
		schema: 0,
		handle: Arr.headNonEmpty(m.schemas).current.handles.length - 1
	})

/** A field of any kind added to the first schema's first relation. */
const addField = (): Gen<Change> =>
	map(fieldKindGen, (field): Change => ({ kind: "add a field", schema: 0, relation: 0, field }))

/**
 * The first schema drafted, a handle appended to its roster and moved before the one recorded first: its roster's order
 * is no longer its codes' order.
 */
const reorderedScript = [draftStep, editStep(appendHandle), editStep(moveLastHandle)] as const

/** The first schema drafted and renamed: its directory is left beside the one its new name drafts into. */
const abandonedScript = [draftStep, editStep(renameSchema), draftStep] as const

/** The first schema drafted, a field added to its relation, and drafted again: a placeholder. */
const placeholderScript = [draftStep, editStep(addField), draftStep] as const

/** The programs of the loop, every command at its weight. */
const programsGen: Gen<Program<ProjectParameters>> = program(machine, programSize, everyCommand)

/**
 * The steps that reach each situation in order, from the loop's first state, each step one the model accepts there or
 * refuses as the situation names: a program aimed at it runs them first (scripted).
 */
const scriptOf: Readonly<Record<ProjectFeature, Arr.NonEmptyReadonlyArray<Script>>> = {
	"a first draft": [draftStep],
	"a change drafted": [draftStep, editStep(appendHandle), draftStep],
	"nothing to draft": [draftStep, draftStep],
	"a draft named by --name": [namedStep],
	"a draft named after its change": [derivedStep],
	"a folder named at the file name limit": [longestStep],
	"a custom folder": [draftStep, customStep],
	"a folder past the tenth": [
		draftStep,
		seedStep,
		seedStep,
		seedStep,
		seedStep,
		seedStep,
		seedStep,
		seedStep,
		seedStep,
		seedStep,
		seedStep
	],
	"two schemas drafted at once": [editStep(addSchema), draftStep],
	"--schema by its declared name": [editStep(addSchema), chosenStep("declared")],
	"--schema by its PostgreSQL schema": [editStep(addSchema), chosenStep("ident")],
	"a placeholder drafted": placeholderScript,
	"the placeholders reviewed": [...placeholderScript, reviewStep],
	"a first draft beside an abandoned schema": abandonedScript,
	"the loss decided": [...abandonedScript, decideStep],
	"renames and drops declared": [draftStep, editStep(renameRelation), draftStep],
	"a hidden entry ignored": [draftStep, hiddenStep, checkStep],
	"a leftover directory deleted": [
		draftStep,
		editStep(renameSchema),
		draftStep,
		deleteStep,
		checkStep
	],
	"generate refused: SchemaChoiceRefused": [chosenStep("declared")],
	"generate refused: TreeRefused": [blockStep, draftStep],
	"generate refused: RosterReordered": [...reorderedScript, draftStep],
	"generate refused: UndeclaredDrop": [draftStep, editStep(renameRelation), undeclaredStep],
	"generate refused: CustomBeforeInstall": [customStep],
	"generate refused: FolderNameTooLong": [tooLongStep],
	"check passes": [draftStep, checkStep],
	"check finds placeholder": [...placeholderScript, checkStep],
	"check finds unresolvedLoss": [...abandonedScript, checkStep],
	"check finds undeclaredDrop": [draftStep, editStep(renameRelation), checkStep],
	"check finds rosterReordered": [...reorderedScript, checkStep],
	"check finds ungenerated": [checkStep],
	"check finds servedMissing": [checkStep],
	"check finds servedStale": [draftStep, editStep(appendHandle), checkStep],
	"check finds documentMissing": [checkStep],
	"check finds documentStale": [draftStep, editStep(appendHandle), checkStep],
	"check finds strayEntry": [blockStep, checkStep],
	"check finds strayInstallation": [draftStep, editStep(renameSchema), checkStep]
}

/**
 * The programs a case runs: any program of the loop, or, for a witness while a situation is pending, one that runs the
 * steps that reach it first (scriptOf), and then any program of the loop from the state they leave.
 */
export const programSpace = aimed(programsGen, {
	"a first draft": scripted(scriptOf["a first draft"]),
	"a change drafted": scripted(scriptOf["a change drafted"]),
	"nothing to draft": scripted(scriptOf["nothing to draft"]),
	"a draft named by --name": scripted(scriptOf["a draft named by --name"]),
	"a draft named after its change": scripted(scriptOf["a draft named after its change"]),
	"a folder named at the file name limit": scripted(
		scriptOf["a folder named at the file name limit"]
	),
	"a custom folder": scripted(scriptOf["a custom folder"]),
	"a folder past the tenth": scripted(scriptOf["a folder past the tenth"]),
	"two schemas drafted at once": scripted(scriptOf["two schemas drafted at once"]),
	"--schema by its declared name": scripted(scriptOf["--schema by its declared name"]),
	"--schema by its PostgreSQL schema": scripted(scriptOf["--schema by its PostgreSQL schema"]),
	"a placeholder drafted": scripted(scriptOf["a placeholder drafted"]),
	"the placeholders reviewed": scripted(scriptOf["the placeholders reviewed"]),
	"a first draft beside an abandoned schema": scripted(
		scriptOf["a first draft beside an abandoned schema"]
	),
	"the loss decided": scripted(scriptOf["the loss decided"]),
	"renames and drops declared": scripted(scriptOf["renames and drops declared"]),
	"a hidden entry ignored": scripted(scriptOf["a hidden entry ignored"]),
	"a leftover directory deleted": scripted(scriptOf["a leftover directory deleted"]),
	"generate refused: SchemaChoiceRefused": scripted(
		scriptOf["generate refused: SchemaChoiceRefused"]
	),
	"generate refused: TreeRefused": scripted(scriptOf["generate refused: TreeRefused"]),
	"generate refused: RosterReordered": scripted(scriptOf["generate refused: RosterReordered"]),
	"generate refused: UndeclaredDrop": scripted(scriptOf["generate refused: UndeclaredDrop"]),
	"generate refused: CustomBeforeInstall": scripted(
		scriptOf["generate refused: CustomBeforeInstall"]
	),
	"generate refused: FolderNameTooLong": scripted(scriptOf["generate refused: FolderNameTooLong"]),
	"check passes": scripted(scriptOf["check passes"]),
	"check finds placeholder": scripted(scriptOf["check finds placeholder"]),
	"check finds unresolvedLoss": scripted(scriptOf["check finds unresolvedLoss"]),
	"check finds undeclaredDrop": scripted(scriptOf["check finds undeclaredDrop"]),
	"check finds rosterReordered": scripted(scriptOf["check finds rosterReordered"]),
	"check finds ungenerated": scripted(scriptOf["check finds ungenerated"]),
	"check finds servedMissing": scripted(scriptOf["check finds servedMissing"]),
	"check finds servedStale": scripted(scriptOf["check finds servedStale"]),
	"check finds documentMissing": scripted(scriptOf["check finds documentMissing"]),
	"check finds documentStale": scripted(scriptOf["check finds documentStale"]),
	"check finds strayEntry": scripted(scriptOf["check finds strayEntry"]),
	"check finds strayInstallation": scripted(scriptOf["check finds strayInstallation"])
})
