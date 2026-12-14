import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import { canonicalEquals, canonicalTextOf } from "#compiler/core/canonical.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { cellsOfLiteral, payloadsOfLiteral } from "#compiler/ir/cells.ts"
import type { InstallationManifest, PhysicalKind, PhysicalObject } from "#compiler/ir/products.ts"
import { commentsFrom, displaysOf } from "#compiler/physical/install/comments.ts"
import { namedEdges } from "#compiler/physical/obligations/graph.ts"
import type {
	Comment,
	ConstantLanguage,
	CreateConstant,
	CreateDeclaredFunction,
	PackConstant,
	PlBlock,
	PlConstant,
	ManifestStatement,
	PlFunction,
	CreateStoredTable,
	ObjectName,
	Select,
	StoredTableShape,
	StubConstant
} from "#compiler/sql/ast.ts"
import { declaredBody, stubBody } from "#compiler/sql/ast.ts"
import { types } from "#compiler/sql/build.ts"
import { blockNames, exprNames, type FunctionReach, reachOf } from "#compiler/sql/named-objects.ts"
import {
	constantSource,
	functionSource,
	printStatement,
	typeOnSearchPath
} from "#compiler/sql/print.ts"
import { type AstHooks, Transform } from "#compiler/sql/transform.ts"

/**
 * The SHA-256 of a PL/pgSQL function's source as PostgreSQL stores it, its pg_proc.prosrc (sql/print.ts
 * functionSource), in 64 lowercase hex digits: `encode(sha256(convert_to(prosrc, 'UTF8')), 'hex')` of the function
 * installed from the statement it digests, which the drift check holds every installed body to.
 */
export type SourceDigest = string & { readonly [sourceDigestBrand]: true }
declare const sourceDigestBrand: unique symbol

const sourceDigest = nominal<string, SourceDigest>()

/** The digest of the source a PL/pgSQL function installs as: of the body its CREATE FUNCTION writes (functionSource). */
const sourceDigestOf = (fn: PlFunction): SourceDigest =>
	sourceDigest(sha256Hex(wellFormed(functionSource(fn))))

/** A function's CREATE FUNCTION without its body, one variant per form of what it returns. */
type HeaderOf<F> = F extends unknown ? Omit<F, "body"> : never

/** A PL/pgSQL function's header: its CREATE FUNCTION but its body, which its record holds by its source's digest. */
export type FunctionHeader = HeaderOf<PlFunction>

/**
 * A PL/pgSQL function as a committed snapshot records it: its header, the digest of the source its body installs as
 * (SourceDigest), and what its body reaches as it runs (FunctionReach). Its whole text is in the committed migration
 * file that installed it, and no reader of the snapshot needs it again: a draft compares a body by its digest and drops
 * the function by its header, the drift check replays the header with a stub body and holds the installed source to the
 * digest, and the next migration's lock demand counts what a statement that runs it before the migration replaces it
 * locks of its reach (deploy/locks/demand.ts migrationCatalog).
 */
export interface RecordedFunction {
	readonly kind: "recordedFunction"
	readonly header: FunctionHeader
	readonly source: SourceDigest
	readonly reach: FunctionReach
}

/** A declared function's header: its CREATE OR REPLACE FUNCTION but its body, which its record holds by its digest. */
export type DeclaredHeader = Omit<CreateDeclaredFunction, "body">

/** A declared function's header: its CREATE OR REPLACE FUNCTION but its body. */
export const declaredHeader = (fn: CreateDeclaredFunction): DeclaredHeader => ({
	kind: fn.kind,
	name: fn.name,
	params: fn.params,
	returns: fn.returns,
	language: fn.language,
	volatility: fn.volatility,
	nullInput: fn.nullInput,
	namedAlone: fn.namedAlone,
	advice: fn.advice
})

/**
 * A declared function as a committed snapshot records it: its header, and the digest of its body, the application's
 * text, which PostgreSQL stores whole as its source (sql/ast.ts DeclaredBody), so a draft replaces a function whose
 * body's digest changed and the drift check holds the installed source to it, as a PL/pgSQL function's.
 */
export interface RecordedDeclaredFunction {
	readonly kind: "recordedDeclaredFunction"
	readonly header: DeclaredHeader
	readonly source: SourceDigest
}

/**
 * A PL/pgSQL constant's header: the function its content names, its parameters and its result type, which the drift
 * check replays as the constant's stub (sql/ast.ts StubConstant). Its name is its content's digest (core/identity.ts).
 */
export type ConstantHeader = Omit<StubConstant, "kind">

/** A constant's body language, name, parameters and result type, whatever the language: what a draft reads of it,
 * which drops it by them. */
export interface ConstantSignature extends Omit<ConstantHeader, "language"> {
	readonly language: ConstantLanguage
}

/**
 * A PL/pgSQL constant as a committed snapshot records it: its header, the digest of the source its body installs as
 * (sql/print.ts constantSource), which the drift check holds the installed source to, and what its body reaches as it
 * runs (FunctionReach). Its body is in the committed migration file that created it, and grizzle never replaces a
 * constant in place.
 */
export interface RecordedConstant {
	readonly kind: "recordedConstant"
	readonly header: ConstantHeader
	readonly source: SourceDigest
	readonly reach: FunctionReach
}

/**
 * A stored table as a snapshot of a format before stored columns were typed holds it, stepped across by a crossing
 * (core/crossing.ts storedByColumns): its name and its definition, an earlier format's CREATE TABLE AS's, whose columns
 * PostgreSQL typed from it. Only a crossing writes it, and only generate's draft reads it, which drops it and creates it
 * again of its typed columns, refilling it (deploy/diff/diff.ts viewDropsOf), reading what its definition names
 * (installedReads, lock demand); generate commits the compile's record, so the drift check never meets one.
 */
export interface CrossedStoredTable {
	readonly kind: "crossedStoredTable"
	readonly name: ObjectName
	readonly query: Select
}

/**
 * A literal pack as a committed snapshot records it: its statement but the elements its literal spells (sql/ast.ts
 * PackConstant `elements`), which the compile's readers of its own packs read and no reader of a record does; the drift
 * check replays it from its literal, reading the elements back from it (replayedStatement).
 */
export interface RecordedPack extends Omit<PackConstant, "kind" | "elements"> {
	readonly kind: "recordedPack"
}

/**
 * A constant as a snapshot of a format before constants' bodies were recorded holds it, stepped across by a crossing
 * (core/crossing.ts constantsByBody): its signature and what its body reaches as it runs, all that record states of it.
 * Only a crossing writes it, and only `grizzle generate` reads it, drafting from the crossed record, where a constant of
 * it is held to its target's signature, its name digesting its content (deploy/diff/diff.ts constantObject); generate
 * then commits the compile's record, which holds every constant's body, so the drift check never meets one.
 */
export interface CrossedConstant {
	readonly kind: "crossedConstant"
	readonly header: ConstantSignature
	readonly reach: FunctionReach
}

/**
 * An installed statement as a committed snapshot records it, by the form PostgreSQL stores its function's body in: a
 * statement whose function's body PostgreSQL stores as text (pg_proc.prosrc), a PL/pgSQL function's (RecordedFunction),
 * a declared function's (RecordedDeclaredFunction) and a PL/pgSQL constant's (RecordedConstant), by its header and its
 * source's digest, which the drift check holds every installed source to; every other statement whole, an SQL
 * constant's among them, whose body PostgreSQL parses (pg_proc.prosqlbody) and the drift check replays and compares
 * whole; a literal pack by its literal (RecordedPack); and a stored table by its typed columns (sql/ast.ts
 * StoredTableShape), all PostgreSQL holds of a table, its definition the committed migration's and its meaning the
 * theory's. A crossed record holds a crossed constant and a crossed stored table besides (CrossedConstant,
 * CrossedStoredTable).
 */
export type RecordedStatement =
	| WholeStatement
	| RecordedFunction
	| RecordedDeclaredFunction
	| RecordedConstant
	| RecordedPack
	| StoredTableShape
	| CrossedStoredTable
	| CrossedConstant

/**
 * A statement only a crossed record holds (CrossedStoredTable, CrossedConstant): a crossing writes it, and the record
 * generate commits after it holds none. Every crossing that writes one (core/crossing.ts constantsByBody,
 * storedByColumns) precedes the one that moved the record's edges to `unnamed` (afterAsUnnamed), so a crossed record
 * states every edge of every object, into a crossed statement's object and out of it alike (RecordedObject `unnamed`):
 * nothing of a crossed record is drawn from a crossed statement (drawnStatements).
 */
type CrossedStatement = CrossedStoredTable | CrossedConstant

/** The kinds of CrossedStatement, each a key: a member CrossedStatement gains is a key this must state, or it does not
 * compile, so isCrossed tests every kind the type names. */
const crossedKinds = {
	crossedStoredTable: true,
	crossedConstant: true
} as const satisfies Readonly<Record<CrossedStatement["kind"], true>>

/** Whether a recorded statement is one only a crossed record holds (CrossedStatement), by its kind (crossedKinds). */
const isCrossed = (s: RecordedStatement): s is CrossedStatement =>
	Object.hasOwn(crossedKinds, s.kind)

/** A statement a replay makes again (replayedStatement): every recorded statement but a crossed one (CrossedStatement). */
type ReplayableStatement = Exclude<RecordedStatement, CrossedStatement>

/** A statement a committed snapshot records whole: every installed statement but one whose function's body PostgreSQL
 * stores as text, a PL/pgSQL function, a declared function and a PL/pgSQL constant. */
export type WholeStatement = Exclude<
	ManifestStatement,
	PlFunction | CreateDeclaredFunction | PlConstant | PackConstant | CreateStoredTable
>

/**
 * A recorded statement as the drift check replays it (replayedStatement): a whole statement as it is, a function by its
 * header with a stub body, and a PL/pgSQL constant as its stub.
 */
export type ReplayedStatement =
	| WholeStatement
	| PlFunction
	| CreateDeclaredFunction
	| StubConstant
	| PackConstant
	| StoredTableShape

/**
 * An installed object as a committed snapshot records it: its kind, its identity, its statements recorded
 * (RecordedStatement), and what it is created after that its recorded statements do not name (`unnamed`), each
 * object's identity once, in code point order: each the `from` of an edge of the compile's manifest whose `to` it is
 * that namedEdges over the record's replayed statements does not draw (recordedManifest), an edge an addition states
 * (physical/obligations/graph.ts ObligationGraph `add`) or one a body the record holds by its digest names. Every
 * other edge is drawn from the statements where it is read (createdAfter), so the record states each edge once. A
 * record crossed from a format before it holds every edge there, named ones among them, which the union reads alike.
 */
export interface RecordedObject {
	readonly kind: PhysicalKind
	readonly ident: string
	readonly ddl: ReadonlyArray<RecordedStatement>
	readonly unnamed: ReadonlyArray<string>
}

/**
 * An installation's manifest as a committed snapshot records it: each object by its kind, its identity, its recorded
 * statements and what it is created after, in install order, the logins' defaults and the PUBLIC revokes whole, and of
 * its COMMENTs only what its statements do not state (`displays`): each hashed identifier a COMMENT names, in code point
 * order, with the display the COMMENT holds (physical/install/comments.ts displaysOf), whose targets the objects'
 * statements create (recordedComments). What the compile's manifest holds besides (each object's reasons, its state and
 * its phase) only the compile reads.
 */
export interface RecordedManifest {
	readonly objects: ReadonlyArray<RecordedObject>
	readonly roleDefaults: InstallationManifest<ManifestStatement>["roleDefaults"]
	readonly publicRevokes: ReadonlyArray<ManifestStatement>
	readonly displays: Readonly<Record<string, string>>
}

/** Whether CREATE OR REPLACE FUNCTION can make the function of header `was` the function of header `now`: one name, its
 * parameters by name and type, and one result; the rest of a header (volatility, security, settings, advice) it
 * replaces with the body. Where not, the function is dropped and created (42P13 otherwise: a parameter's name, or the
 * result, cannot change in place). */
export const replacesInPlace = (
	was: Pick<FunctionHeader, "name" | "params" | "returns">,
	now: Pick<FunctionHeader, "name" | "params" | "returns">
): boolean =>
	canonicalTextOf({ name: was.name, params: was.params, returns: was.returns }) ===
	canonicalTextOf({ name: now.name, params: now.params, returns: now.returns })

/** A PL/pgSQL function's header, by the form of what it returns. */
export const functionHeader = (fn: PlFunction): FunctionHeader => {
	const { kind, language, name, volatility, parallel, security, advice, runsUnder } = fn
	if (fn.returns === "trigger") {
		return {
			kind,
			language,
			name,
			volatility,
			parallel,
			security,
			advice,
			runsUnder,
			returns: fn.returns,
			params: fn.params
		}
	}
	if (typeof fn.returns !== "string") {
		return {
			kind,
			language,
			name,
			volatility,
			parallel,
			security,
			advice,
			runsUnder,
			returns: fn.returns,
			params: fn.params
		}
	}
	if (fn.returns === "boolean") {
		return {
			kind,
			language,
			name,
			volatility,
			parallel,
			security,
			advice,
			runsUnder,
			returns: fn.returns,
			params: fn.params
		}
	}
	return {
		kind,
		language,
		name,
		volatility,
		parallel,
		security,
		advice,
		runsUnder,
		returns: fn.returns,
		params: fn.params
	}
}

/** A header's function with `body`. */
const withBody = (h: FunctionHeader, body: PlBlock): PlFunction => {
	if (h.returns === "trigger") {
		return { ...h, returns: h.returns, params: h.params, body }
	}
	if (typeof h.returns !== "string") {
		return { ...h, returns: h.returns, params: h.params, body }
	}
	if (h.returns === "boolean") {
		return { ...h, returns: h.returns, params: h.params, body }
	}
	return { ...h, returns: h.returns, params: h.params, body }
}

/** A constant's signature (ConstantSignature), a literal pack's its function's, an SQL one of no parameter returning
 * its codes. */
export const constantSignature = (
	c: CreateConstant | PackConstant | RecordedPack | ConstantHeader
): ConstantSignature =>
	"kind" in c && (c.kind === "packConstant" || c.kind === "recordedPack")
		? { language: "sql", name: c.function, params: [], returns: types.codes }
		: { language: c.language, name: c.name, params: c.params, returns: c.returns }

/** An installed statement as its snapshot records it (RecordedStatement): a function whose body PostgreSQL stores as
 * text by its header and its source's digest; every other statement whole. */
const recordedStatement = (s: ManifestStatement): RecordedStatement => {
	if (s.kind === "createStoredTable") {
		return { kind: "storedTableShape", name: s.name, columns: s.columns }
	}
	if (s.kind === "packConstant") {
		const { kind: _kind, elements: _elements, ...pack } = s
		return { kind: "recordedPack", ...pack }
	}
	if (s.kind === "createConstant" && s.language === "plpgsql") {
		return {
			kind: "recordedConstant",
			header: { language: s.language, name: s.name, params: s.params, returns: s.returns },
			source: sourceDigest(sha256Hex(wellFormed(constantSource(s)))),
			reach: reachOf(exprNames([s.body]))
		}
	}
	if (s.kind === "createDeclaredFunction") {
		return {
			kind: "recordedDeclaredFunction",
			header: declaredHeader(s),
			source: sourceDigest(sha256Hex(wellFormed(s.body)))
		}
	}
	if (s.kind !== "createFunction" || s.language === "sql") {
		return s
	}
	return {
		kind: "recordedFunction",
		header: functionHeader(s),
		source: sourceDigestOf(s),
		reach: reachOf(blockNames(s.body))
	}
}

/** The statements of `ddl` a record holds whole (WholeStatement), each function's body's digest record left out. */
export const wholeStatements = (
	ddl: ReadonlyArray<RecordedStatement>
): ReadonlyArray<WholeStatement> =>
	ddl.flatMap((s): ReadonlyArray<WholeStatement> =>
		s.kind === "recordedFunction" ||
		s.kind === "recordedDeclaredFunction" ||
		s.kind === "recordedConstant" ||
		s.kind === "recordedPack" ||
		s.kind === "storedTableShape" ||
		s.kind === "crossedStoredTable" ||
		s.kind === "crossedConstant"
			? []
			: [s]
	)

/** Each compiled object's statements recorded, made once: a PL/pgSQL function's digests its whole source, which a
 * draft compares many times over. */
const records = new WeakMap<PhysicalObject<ManifestStatement>, ReadonlyArray<RecordedStatement>>()

/** An installed object's statements as its snapshot records them (recordedStatement), each object's once. */
export const recordedDdl = (
	o: PhysicalObject<ManifestStatement>
): ReadonlyArray<RecordedStatement> => {
	const known = records.get(o)
	if (known !== undefined) {
		return known
	}
	const ddl = o.ddl.map(recordedStatement)
	records.set(o, ddl)
	return ddl
}

/**
 * Whether an object's record, a committed snapshot's, is the record of the compiled object `now`: its statements are
 * what `now`'s record holds, a function's header and its source's digest, every other statement whole. It is how a
 * draft asks whether an installed object changed.
 */
export const sameRecord = (
	was: Pick<RecordedObject, "ddl">,
	now: PhysicalObject<ManifestStatement>
): boolean => canonicalEquals(was.ddl, recordedDdl(now))

/**
 * What PostgreSQL holds of a recorded statement: a statement recorded whole as it prints, so the proof a select core
 * carries in place of a DISTINCT (sql/ast.ts RowsProof), which prints nothing, is no part of it; a function and a
 * constant by their records, a function's source by its digest.
 */
const heldOf = (s: RecordedStatement): RecordedStatement | string =>
	s.kind === "recordedFunction" ||
	s.kind === "recordedDeclaredFunction" ||
	s.kind === "recordedConstant" ||
	s.kind === "recordedPack" ||
	s.kind === "crossedStoredTable" ||
	s.kind === "crossedConstant"
		? s
		: printStatement(s)

/**
 * Whether an object's record holds what PostgreSQL holds of the compiled object `now`, statement by statement
 * (heldOf): the same record, or one whose statements print alike, a select core's proof aside. A role's world object
 * whose compile proves its rows unique by a key it gained, and so states its proof where it stated none, prints the
 * same statement and is the same object.
 */
export const samePrinted = (
	was: Pick<RecordedObject, "ddl">,
	now: PhysicalObject<ManifestStatement>
): boolean => {
	const after = recordedDdl(now)
	return (
		canonicalEquals(was.ddl, after) ||
		(was.ddl.length === after.length &&
			was.ddl.every((s, i) => {
				const t = after[i]
				return t !== undefined && canonicalEquals(heldOf(s), heldOf(t))
			}))
	)
}

/**
 * What each recorded object's replayed statements name among the record's objects (physical/obligations/graph.ts
 * namedEdges), by the object's identity: the edges the record draws and never states, each drawn from the object's
 * replayable statements (drawnStatements).
 */
const namedAfter = (
	objects: ReadonlyArray<Pick<RecordedObject, "ident" | "ddl">>
): ReadonlyMap<string, ReadonlySet<string>> => {
	const replayed = objects.map((o) => ({ ident: o.ident, ddl: drawnStatements(o.ddl) }))
	const out = new Map(objects.map((o) => [o.ident, new Set<string>()] as const))
	for (const e of namedEdges(replayed, replayed)) {
		defined(out.get(e.to), "a named edge's dependent among the record's objects").add(e.from)
	}
	return out
}

/** An installation's manifest as its snapshot records it: each object's edges the record's statements name left out. */
export const recordedManifest = (m: InstallationManifest<ManifestStatement>): RecordedManifest => {
	const objects = m.objects.map((o) => ({ kind: o.kind, ident: o.ident, ddl: recordedDdl(o) }))
	const named = namedAfter(objects)
	const unnamed = new Map(objects.map((o) => [o.ident, new Array<string>()] as const))
	for (const e of m.edges) {
		if (!defined(named.get(e.to), "an edge's dependent among its manifest's objects").has(e.from)) {
			defined(unnamed.get(e.to), "an edge's dependent among its manifest's objects").push(e.from)
		}
	}
	return {
		objects: objects.map((o): RecordedObject => ({
			...o,
			unnamed: defined(unnamed.get(o.ident), "an object's dependencies").toSorted(compareStrings)
		})),
		roleDefaults: m.roleDefaults,
		publicRevokes: m.publicRevokes,
		displays: Object.fromEntries(
			[...displaysOf(m.comments)].toSorted(([a], [b]) => compareStrings(a, b))
		)
	}
}

/**
 * The installed COMMENTs a record states (RecordedManifest `displays`), as the compile made
 * them (physical/install/comments.ts commentsOf): the comment of every object its replayed statements create under an identifier it holds a display
 * of, in install order, each object once, read off its replayable statements (drawnStatements). A crossed statement
 * comments nothing here: generate's migration from a crossed record drops each crossed stored table and creates it again,
 * commenting it where it creates it, and writes a kept crossed constant's comment as one the record does not hold
 * (deploy/diff/diff.ts Differ comments).
 */
export const recordedComments = (
	m: Pick<RecordedManifest, "objects" | "displays">
): ReadonlyArray<Comment> =>
	commentsFrom(
		m.objects.flatMap((o) => drawnStatements(o.ddl)),
		new Map(Object.entries(m.displays))
	)

/**
 * What each recorded object is created after, by its identity, each in code point order: what the record states of it
 * (RecordedObject `unnamed`) and every object its replayed statements name (namedAfter), the compile's edges into it.
 * Every reader of a record's dependencies reads them here, once per record.
 */
export const createdAfter = (
	m: Pick<RecordedManifest, "objects">
): ReadonlyMap<string, ReadonlyArray<string>> => {
	const named = namedAfter(m.objects)
	return new Map(
		m.objects.map((o) => {
			const drawn = defined(named.get(o.ident), "an object's named dependencies")
			return [o.ident, [...new Set([...o.unnamed, ...drawn])].toSorted(compareStrings)] as const
		})
	)
}

/**
 * A recorded manifest's dependencies as edges, each object's in install order, each the `from` of what the object is
 * created after (`after`, createdAfter) with the object as its `to`.
 */
export const recordedEdges = (
	m: Pick<RecordedManifest, "objects">,
	after: ReadonlyMap<string, ReadonlyArray<string>>
): ReadonlyArray<{ readonly from: string; readonly to: string }> =>
	m.objects.flatMap((o) =>
		defined(after.get(o.ident), "an object's dependencies").map((from) => ({ from, to: o.ident }))
	)

/**
 * What an object's record states it is created after read under a renaming of identities (`ident`), each renamed,
 * again in code point order (RecordedObject `unnamed`): the renaming rewrites its statements by the same map, so what
 * they name is renamed alike.
 */
export const renamedUnnamed = (
	o: RecordedObject,
	ident: (ident: string) => string
): ReadonlyArray<string> => o.unnamed.map(ident).toSorted(compareStrings)

/**
 * The stub body a recorded declared function is replayed with, by its language: PL/pgSQL's one RAISE, as a PL/pgSQL
 * function's stub; and for SQL, one SELECT of NULL as its result's type, which PostgreSQL validates against the result
 * as it creates the function, a set of a row type's values included, whose one column is the row, its type named as a
 * body names one (typeOnSearchPath), since PostgreSQL validates the body under the function's own settings (pg_proc.c
 * ProcedureCreate). Neither runs, and the check describes the function by its header and holds its installed source to
 * the record's digest.
 */
const declaredStub = (h: DeclaredHeader): CreateDeclaredFunction["body"] => {
	switch (h.language) {
		case "plpgsql":
			return declaredBody(
				"BEGIN RAISE EXCEPTION 'the drift check''s stub of a recorded body, which never runs'; END"
			)
		case "sql":
			return declaredBody(
				`SELECT NULL::${typeOnSearchPath("setOf" in h.returns ? h.returns.setOf : h.returns)}`
			)
	}
}

/**
 * A recorded statement as the drift check replays it: a PL/pgSQL function with its header and the stub body, which
 * never runs, since every function grizzle writes in PL/pgSQL is VOLATILE or STABLE, which PostgreSQL never folds, and
 * a declared function's call stands in no CHECK, generation, key or domain (schema/terms.ts rowRead,
 * scalar/compute/lower.ts), where PostgreSQL would plan it as it creates the object; a constant as its stub, returning
 * NULL of its type, which every check the replay can evaluate admits (sql/ast.ts StubConstant); every other statement
 * whole.
 */
const replayable = (s: ReplayableStatement): ReplayedStatement => {
	if (s.kind === "recordedFunction") {
		return withBody(s.header, stubBody)
	}
	if (s.kind === "recordedConstant") {
		return { kind: "stubConstant", ...s.header }
	}
	if (s.kind === "recordedDeclaredFunction") {
		return { ...s.header, body: declaredStub(s.header) }
	}
	if (s.kind === "recordedPack") {
		const { kind: _kind, ...pack } = s
		const elements =
			pack.layout.kind === "cells"
				? cellsOfLiteral(pack.text, pack.layout.cells)
				: payloadsOfLiteral(pack.text, pack.layout.points)
		return elements.ok
			? { kind: "packConstant", ...pack, elements: elements.value }
			: defect(
					"a recorded pack's literal spells its layout: the compile wrote it so, under the record's seal"
				)
	}
	return s
}

/**
 * A recorded statement of a committed snapshot of this grizzle's format as the drift check replays it (replayable). Such
 * a record holds no crossed statement (CrossedStatement): generate commits the compile's record, and every other command
 * opens a snapshot of this format alone (snapshot/read.ts openSnapshot).
 */
export const replayedStatement = (s: RecordedStatement): ReplayedStatement =>
	isCrossed(s)
		? defect(
				"a committed snapshot of this grizzle's format holds no crossed statement: generate commits the compile's record, every stored column typed and every body in it"
			)
		: replayable(s)

/**
 * An object's recorded statements as a replay makes them (replayable), in order, each crossed statement none: what a
 * record draws, its edges (namedAfter) and its comments (recordedComments), read off a crossed record as off any, a
 * crossed record stating every edge (CrossedStatement).
 */
const drawnStatements = (ddl: ReadonlyArray<RecordedStatement>): ReadonlyArray<ReplayedStatement> =>
	ddl.flatMap((s) => (isCrossed(s) ? [] : [replayable(s)]))

/** A header with its names and types rebuilt by `t`, as a CREATE FUNCTION's are. */
const transformedHeader = (h: FunctionHeader, t: Transform): FunctionHeader => {
	const name = t.name(h.name, "function")
	if (h.returns === "trigger") {
		return { ...h, name }
	}
	const params = h.params.map((p) => t.functionParam(p))
	if (typeof h.returns !== "string") {
		return {
			...h,
			name,
			params,
			returns:
				"table" in h.returns
					? { table: mapNonEmpty(h.returns.table, (c) => t.functionParam(c)) }
					: { ...h.returns, setOf: t.type(h.returns.setOf) }
		}
	}
	if (h.returns === "boolean") {
		return { ...h, name, params, returns: h.returns }
	}
	return { ...h, name, params, returns: h.returns }
}

/**
 * Recorded statements rebuilt by `hooks` (sql/transform.ts): a header's names and types as a CREATE FUNCTION's, a source's
 * digest and a body's reach kept, since PostgreSQL carries no rename into a function's source text; every other
 * statement as the transform rebuilds it.
 */
export const transformRecorded = (
	list: ReadonlyArray<RecordedStatement>,
	hooks: AstHooks
): ReadonlyArray<RecordedStatement> => {
	const t = new Transform(hooks)
	return list.map((s): RecordedStatement => {
		if (s.kind === "recordedFunction") {
			return { ...s, header: transformedHeader(s.header, t) }
		}
		if (s.kind === "recordedDeclaredFunction") {
			const h = s.header
			return {
				...s,
				header: {
					...h,
					name: t.name(h.name, "function"),
					params: h.params.map((p) => t.functionParam(p)),
					returns: t.declaredReturns(h.returns),
					namedAlone: h.namedAlone.map((type) => t.type(type))
				}
			}
		}
		if (s.kind === "recordedPack") {
			return { ...s, function: t.name(s.function, "function") }
		}
		if (s.kind === "storedTableShape") {
			return {
				...s,
				name: t.name(s.name, "relation"),
				columns: mapNonEmpty(s.columns, (c) => t.storedColumn(c))
			}
		}
		if (s.kind === "crossedStoredTable") {
			return { ...s, name: t.name(s.name, "relation"), query: t.setQuery(s.query) }
		}
		if (s.kind === "crossedConstant") {
			const { language, name, params, returns } = s.header
			return {
				kind: s.kind,
				header: {
					language,
					name: t.name(name, "function"),
					params: params.map((p) => t.functionParam(p)),
					returns: t.type(returns)
				},
				reach: s.reach
			}
		}
		if (s.kind === "recordedConstant") {
			const { language, name, params, returns } = s.header
			return {
				kind: s.kind,
				header: {
					language,
					name: t.name(name, "function"),
					params: params.map((p) => t.functionParam(p)),
					returns: t.type(returns)
				},
				source: s.source,
				reach: s.reach
			}
		}
		return recordedStatement(t.statement(s))
	})
}
