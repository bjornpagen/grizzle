/**
 * One generation of an installation's flights (design A1): every served write of every login, each one PL/pgSQL
 * function that runs its statements as the installation's writer (write/program/flight-function.ts), installed together
 * in a schema of their own, `gf_<G>`, by `grizzle migrate` and dropped only by `grizzle retire`.
 *
 * A generation is a pure function of what it installs. Its id G is the first 128 bits of the SHA-256 of the
 * installation's schema, the snapshot it runs against, every flight (its function's name, its input's attributes, what
 * it returns, its body, its advice and the role that calls it) and the flight ABI's version: so a change of any of them
 * is another generation, in another schema, and a build that calls a generation no installation
 * holds fails at once, 3F000 or 42883, before anything runs. Nothing of a generation is ever replaced in place: an
 * installation holds every generation a running build may call, and a retire drops the ones none does. The writer's
 * grants are no part of G: they are a function of the flights and of the installation the snapshot fixes (physical/ddl
 * writer.ts writerGrants), so every compile that names a generation of the same flights over the same snapshot names one
 * G, the plan's (which folds the grants over the installation's statements) and a compile from the snapshot alone (which
 * holds none, and installs nothing) alike.
 *
 * Its names, each minted once here at the naming door and written verbatim wherever a caller reads them:
 * - its schema `gf_<G>`;
 * - each flight `f_<slug>_<32 hex>`, the hex the SHA-256 of the flight's login, role, program and variant, the slug the
 *   lowercase role and program, each character outside [a-z0-9_] an underscore, cut to flightSlugBytes;
 * - each input type `i_<32 hex>`, the hex the SHA-256 of its attributes' names and types in order, one type of each tuple of types,
 *   whichever flights take it; a flight of no input takes no argument and names no type.
 *
 * Its install (`statements`), one transaction of migrate's: CREATE SCHEMA gf_<G>; each input type, PUBLIC's privileges
 * on it revoked, and USAGE on it to the writer and to every role whose flight takes it; the writer's grants the
 * generation needs (WriterGrant), each once, in their keys' order, each a GRANT PostgreSQL takes again at no cost where
 * an active generation granted it already; USAGE and CREATE on the schema to the writer and USAGE to every calling
 * role; then, acting as the writer (SET LOCAL ROLE), each flight's CREATE FUNCTION, its REVOKE ALL FROM PUBLIC and its
 * GRANT EXECUTE to its role; then RESET ROLE and CREATE revoked from the writer. The writer creates the functions and
 * grants on them because only an owner grants on a function, and the migration identity holds the writer WITH INHERIT
 * FALSE: it holds none of the writer's privileges but where a statement sets the role.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import type { RoutineAdvice } from "#compiler/core/advice.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { type CompileError, malformedArtifact, resourceBound } from "#compiler/core/errors.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { tableMaxColumns } from "#compiler/core/page.ts"
import { sha256ChunksHex, sha256Hex } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { decodeFormatted } from "#compiler/ir/format-codec.ts"
import type { WriterGrant } from "#compiler/physical/ddl/writer.ts"
import type {
	GenerationStatement,
	FunctionName,
	Grant,
	ObjectName,
	Privilege,
	Revoke
} from "#compiler/sql/ast.ts"
import { namedType, objectName } from "#compiler/sql/build.ts"
import { generationStatementsText } from "#compiler/sql/print.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import type { FlightBody } from "#compiler/write/program/flight-function.ts"

/**
 * The version of what a flight function's signature, body and call mean together, which a generation's id digests: a
 * change of how a flight is called or answers is another version, and every generation another one.
 *
 * @formatConstant the flight ABI's version
 */
const flightAbi = 1

/**
 * The bytes a flight's slug holds at most, so its name, `f_<slug>_<32 hex>`, is at most 62 bytes, within PostgreSQL's
 * 63-byte identifiers, and no name PostgreSQL derives from it is ever cut.
 *
 * @limitKind derived
 * @owner grizzle
 * @unit bytes
 * @scope a flight function's name
 * @derivation 63 (NAMEDATALEN - 1) - 2 ("f_") - 1 ("_") - 32 (hex) - 1, so its array name stays whole
 */
const flightSlugBytes = 27

/** The hex characters of a flight's digest and a generation's id: 128 bits of SHA-256. */
const flightHexChars = 32

/** The name of a flight function's one argument, the composite of its inputs (write/program/flight-function.ts). */
const flightParam = "__in"

/** A fill context a variant's path decides, and whether its Db holds a fact of it (served/variants.ts HeldContext). */
export interface FlightContext {
	readonly context: string
	readonly holding: boolean
}

/** Which flight a function runs: its login, its role, its program and the variant of its ChangeSet, by the contexts its
 * path decides. */
export interface FlightKey {
	readonly login: string
	readonly role: string
	readonly program: string
	readonly variant: ReadonlyArray<FlightContext>
}

/** A flight a generation installs: which it is, the theory role that calls it, its body and the advice it runs under. */
export interface FlightSource {
	readonly key: FlightKey
	readonly grantee: string
	readonly body: FlightBody
	readonly advice: RoutineAdvice
}

/**
 * What a generation is made of: the installation's PostgreSQL schema and the snapshot fingerprint it runs against, the
 * schemas its functions' search_path holds between pg_catalog and pg_temp (the installation's), its writer, every flight
 * and the writer's grants.
 */
export interface GenerationInput {
	readonly schema: string
	readonly fingerprint: string
	readonly schemas: NonEmptyReadonlyArray<string>
	readonly writer: string
	readonly flights: ReadonlyArray<FlightSource>
	readonly grants: ReadonlyArray<WriterGrant>
}

/** A flight's input as its generation names it: none, or the composite type of its attributes. */
export type GenerationInputType =
	| { readonly kind: "none" }
	| { readonly kind: "composite"; readonly type: string }

/** A flight of a generation as a caller names it: its function, its input type, whether it returns rows, and its body's
 * digest, which the drift check holds pg_proc's to. */
export interface GenerationFlight {
	readonly key: FlightKey
	readonly fn: string
	readonly input: GenerationInputType
	readonly output: "void" | "rows"
	/** The SHA-256 of its body's text, as PostgreSQL holds it in pg_proc.prosrc, as hex. */
	readonly body: string
}

/**
 * One generation (see the header): its id, its schema, its writer, each flight as a caller names it, the writer's grants
 * and its install's statements.
 */
export interface FlightGeneration {
	readonly generation: string
	readonly schema: string
	readonly writer: string
	readonly flights: ReadonlyArray<GenerationFlight>
	readonly grants: ReadonlyArray<WriterGrant>
	readonly statements: ReadonlyArray<GenerationStatement>
}

/** The first 128 bits of the SHA-256 of `parts`, each JSON-spelled, in order, as hex. */
const hexOf = (parts: unknown): string =>
	sha256Hex(wellFormed(JSON.stringify(parts))).slice(0, flightHexChars)

/** A flight's slug (see the header): its role and program, lowercase, each other character an underscore, cut. */
const slugOf = (key: FlightKey): string =>
	Array.from(`${key.role}_${key.program}`.toLowerCase(), (ch) =>
		(ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_" ? ch : "_"
	)
		.join("")
		.slice(0, flightSlugBytes)

/** A flight function's name (see the header). */
const flightName = (key: FlightKey): string =>
	identifierOf(
		identity.flight(
			slugOf(key),
			hexOf([key.login, key.role, key.program, key.variant.map((c) => [c.context, c.holding])])
		)
	)

/**
 * The installation's fence of its flights in its schema `schema`: its active generations' table (deploy/ledger
 * ledger.ts generationsTable), which every flight locks ACCESS SHARE, NOWAIT, first, and a migrate that installs a
 * generation or a retire ACCESS EXCLUSIVE.
 */
export const bracketName = (schema: string): ObjectName =>
	objectName(schema, identifierOf(identity.generations()))

/** The writer of the installation whose root level's schema is `root` (identity.writer), as its role is named. */
export const writerRole = (root: Identifier<"schema">): string =>
	identifierOf(identity.writer(root))

/**
 * The grants the writer holds whatever generations are active: USAGE on the installation's root schema, which its role's
 * object grants (physical/ddl/writer.ts addWriter), and SELECT on the fence there, which its privileges' object grants
 * (deploy/ledger/ledger.ts fencePrivilegesObject), every flight locking it first. No retire revokes them
 * (the shell's adapter/migrate/flights.ts retireGenerations), though a generation's grants list one too.
 */
export const writerStanding = (root: Identifier<"schema">): ReadonlyArray<WriterGrant> => [
	{ kind: "schema", schema: root },
	{ kind: "table", privilege: "SELECT", table: bracketName(root) }
]

/** The schema of the generation `generation` (see the header). */
export const generationSchema = (generation: string): string =>
	identifierOf(identity.flightSchema(generation))

/** A flight's input type's attributes, its body's inputs in order. */
const attributesOf = (
	body: FlightBody
): ReadonlyArray<{ readonly attribute: string; readonly type: string }> =>
	body.inputs.map((i) => ({ attribute: i.attribute, type: i.type }))

/** The name of the input type of `attributes`' types (see the header). */
const inputName = (
	attributes: ReadonlyArray<{ readonly attribute: string; readonly type: string }>
): string => identifierOf(identity.flightInput(hexOf(attributes.map((a) => [a.attribute, a.type]))))

/** A writer's grant as a GRANT names it to the writer `writer`. */
const grantOf = (grant: WriterGrant, writer: string): Grant => {
	const to: NonEmptyReadonlyArray<{ readonly kind: "role"; readonly name: string }> = [
		{ kind: "role", name: writer }
	]
	switch (grant.kind) {
		case "schema":
			return {
				kind: "grant",
				privileges: ["USAGE"],
				on: { kind: "SCHEMA", names: [grant.schema] },
				to
			}
		case "table":
			return {
				kind: "grant",
				privileges: [grant.privilege],
				on: { kind: "TABLE", names: [grant.table] },
				to
			}
		case "function":
			return {
				kind: "grant",
				privileges: ["EXECUTE"],
				on: { kind: "FUNCTION", names: [grant.fn] },
				to
			}
	}
}

/** A writer's grant revoked from the writer `writer`: the retire of a generation that alone held it. */
export const revokeOf = (grant: WriterGrant, writer: string): Revoke => {
	const granted = grantOf(grant, writer)
	return { kind: "revoke", privileges: granted.privileges, on: granted.on, from: granted.to }
}

/** Each of `grants` as the GRANT that gives it to `writer`: what migrate runs for a generation it installs. */
const grantsOf = (grants: ReadonlyArray<WriterGrant>, writer: string): ReadonlyArray<Grant> =>
	grants.map((g) => grantOf(g, writer))

/** A writer's grant's one key, by which two generations' grants are one: its kind, its privilege and its object. */
export const writerGrantKey = (grant: WriterGrant): string => canonicalTextOf(grant)

/**
 * The writer's grants as writer-grants.sql holds them, each its GRANT to `writer`, in the order given: what a reviewer
 * reads beside the flights that need them.
 */
export const writerGrantsText = (grants: ReadonlyArray<WriterGrant>, writer: string): TextChunks =>
	generationStatementsText(grantsOf(grants, writer))

/** A role's grant of `privileges` on `on`. */
const granted = (
	privileges: NonEmptyReadonlyArray<Privilege>,
	on: Grant["on"],
	roles: NonEmptyReadonlyArray<string>
): Grant => ({
	kind: "grant",
	privileges,
	on,
	to: mapNonEmpty(roles, (name) => ({ kind: "role", name }))
})

/** `roles`, each once, in code point order. */
const distinctRoles = (roles: ReadonlyArray<string>): ReadonlyArray<string> =>
	[...new Set(roles)].toSorted(compareStrings)

/**
 * The generation of `input` (see the header), or ResourceBound where a flight's input has more attributes than a
 * composite type holds (tableMaxColumns).
 */
export const flightGeneration = (
	input: GenerationInput
): Result.Result<FlightGeneration, CompileError> => {
	const grants = [...new Map(input.grants.map((g) => [writerGrantKey(g), g] as const))]
		.toSorted(([x], [y]) => compareStrings(x, y))
		.map(([, g]) => g)
	const placed = input.flights
		.map((source) => {
			const attributes = attributesOf(source.body)
			return {
				source,
				fn: flightName(source.key),
				attributes,
				input: isNonEmpty(attributes)
					? ({ kind: "composite", type: inputName(attributes), attributes } as const)
					: ({ kind: "none" } as const),
				output: source.body.returning.length === 0 ? ("void" as const) : ("rows" as const)
			}
		})
		.toSorted((x, y) => compareStrings(x.fn, y.fn))
	for (const [i, p] of placed.entries()) {
		if (placed[i + 1]?.fn === p.fn) {
			defect(`two flights of one generation are named ${p.fn}`)
		}
		if (p.attributes.length > tableMaxColumns) {
			return Result.err(
				resourceBound(
					SourceLoc("flight", [p.source.key.login, p.source.key.role, p.source.key.program]),
					{
						kind: "tableColumns",
						table: p.fn,
						limit: tableMaxColumns,
						needed: p.attributes.length
					}
				)
			)
		}
	}
	const generation = hexOf({
		abi: flightAbi,
		schema: input.schema,
		fingerprint: input.fingerprint,
		path: input.schemas,
		writer: input.writer,
		flights: placed.map((p) => ({
			fn: p.fn,
			input: p.attributes.map((a) => a.type),
			output: p.output,
			body: p.source.body.text,
			advice: p.source.advice,
			grantee: p.source.grantee
		}))
	})
	const schema = generationSchema(generation)
	const types = new Map<
		string,
		{
			readonly attributes: NonEmptyReadonlyArray<{
				readonly attribute: string
				readonly type: string
			}>
			readonly roles: Array<string>
		}
	>()
	for (const p of placed) {
		const taken = p.input
		if (taken.kind === "composite") {
			types
				.getOrInsertComputed(taken.type, () => ({ attributes: taken.attributes, roles: [] }))
				.roles.push(p.source.grantee)
		}
	}
	const typeName = (name: string): ObjectName => objectName(schema, name)
	const callers = distinctRoles(placed.map((p) => p.source.grantee))
	const writer = input.writer
	const statements: Array<GenerationStatement> = [{ kind: "createSchema", name: schema }]
	for (const [name, t] of [...types].toSorted(([x], [y]) => compareStrings(x, y))) {
		statements.push(
			{ kind: "createFlightInput", name: typeName(name), attributes: t.attributes },
			{
				kind: "revoke",
				privileges: ["ALL"],
				on: { kind: "TYPE", names: [typeName(name)] },
				from: [{ kind: "PUBLIC" }]
			},
			granted(["USAGE"], { kind: "TYPE", names: [typeName(name)] }, [
				writer,
				...distinctRoles(t.roles)
			])
		)
	}
	for (const grant of grantsOf(grants, writer)) {
		statements.push(grant)
	}
	statements.push(granted(["USAGE", "CREATE"], { kind: "SCHEMA", names: [schema] }, [writer]))
	if (isNonEmpty(callers)) {
		statements.push(granted(["USAGE"], { kind: "SCHEMA", names: [schema] }, callers))
	}
	statements.push({ kind: "flightRole", role: { kind: "set", role: writer } })
	for (const p of placed) {
		const name: FunctionName = {
			schema,
			name: p.fn,
			args:
				p.input.kind === "composite" ? [namedType(installedTypes(schema), p.input.type, [])] : []
		}
		statements.push(
			{
				kind: "createFlight",
				name: objectName(schema, p.fn),
				input:
					p.input.kind === "composite"
						? { kind: "composite", param: flightParam, type: typeName(p.input.type) }
						: { kind: "none" },
				returns: p.output,
				searchPath: ["pg_catalog", ...input.schemas, "pg_temp"],
				advice: p.source.advice,
				body: p.source.body.text
			},
			{
				kind: "revoke",
				privileges: ["ALL"],
				on: { kind: "FUNCTION", names: [name] },
				from: [{ kind: "PUBLIC" }]
			},
			granted(["EXECUTE"], { kind: "FUNCTION", names: [name] }, [p.source.grantee])
		)
	}
	statements.push(
		{ kind: "flightRole", role: { kind: "reset" } },
		{
			kind: "revoke",
			privileges: ["CREATE"],
			on: { kind: "SCHEMA", names: [schema] },
			from: [{ kind: "role", name: writer }]
		}
	)
	return Result.ok({
		generation,
		schema,
		writer,
		flights: placed.map((p): GenerationFlight => ({
			key: p.source.key,
			fn: p.fn,
			input:
				p.input.kind === "composite" ? { kind: "composite", type: p.input.type } : { kind: "none" },
			output: p.output,
			body: sha256Hex(wellFormed(p.source.body.text))
		})),
		grants,
		statements
	})
}

/** A generation's install as flights.sql holds it: every statement as migrate runs it, its functions' bodies whole. */
export const flightsText = (generation: FlightGeneration): TextChunks =>
	generationStatementsText(generation.statements)

/** The flight of `generation` that runs `key`, a defect where it installs none: every served write is one of its flights. */
export const generationFlightOf = (
	generation: FlightGeneration,
	key: FlightKey
): GenerationFlight => {
	const fn = flightName(key)
	return (
		generation.flights.find((f) => f.fn === fn) ??
		defect(`generation ${generation.generation} installs the flight ${fn} of a served write`)
	)
}

/** A table of the snapshot a generation was made for, and the digest of its definition there (tableDigests). */
export interface GenerationTable {
	readonly table: ObjectName
	readonly digest: string
}

/**
 * flights/manifest.json (see the header), what `grizzle check` holds a schema's flights to and `grizzle migrate` installs
 * them by: its format (core/format.ts formatOf `flights`); the generation's id and schema; the fingerprint of the
 * snapshot it runs against; the writer, by its role's name; the SHA-256 of flights.sql, the install migrate runs; each
 * function it installs, by its name and its body's digest, which the drift check holds the catalog to; the writer's
 * grants, which migrate grants and records; every table of its snapshot by its definition's digest (`tables`), which
 * tells what a later migration changes; and each table its flights read or write (`touches`), which a migration may not
 * change while the generation is active and older than the newest.
 */
export interface FlightsManifest {
	readonly format: string
	readonly generation: string
	readonly schema: string
	readonly fingerprint: string
	readonly writer: string
	readonly flights: string
	readonly functions: ReadonlyArray<{ readonly fn: string; readonly body: string }>
	readonly grants: ReadonlyArray<WriterGrant>
	readonly tables: ReadonlyArray<GenerationTable>
	readonly touches: ReadonlyArray<ObjectName>
}

/** An object of a snapshot's manifest as a table's digest reads it: its identity and its statements. */
export interface DigestedObject {
	readonly ident: string
	readonly ddl: ReadonlyArray<unknown>
}

/** The kinds of manifest identity a table's definition is made of: the table's own, and its columns' and constraints'. */
const definitionKinds = ["table", "column", "constraint"] as const

/** The table an identity of `definitionKinds` belongs to, none for any other identity. */
const tableOf = (ident: string): ObjectName | undefined => {
	for (const kind of definitionKinds) {
		const lead = `${kind}:`
		if (ident.startsWith(lead)) {
			const [schema, table] = ident.slice(lead.length).split(".")
			return schema === undefined || table === undefined ? undefined : objectName(schema, table)
		}
	}
	return undefined
}

/** A table's one key, by which two lists of tables are matched: its schema and its name (canonicalTextOf). */
export const tableKey = (table: ObjectName): string => canonicalTextOf([table.schema, table.name])

/** Tables in code point order of their schema, then their name. */
const byTable = (x: ObjectName, y: ObjectName): number =>
	compareStrings(x.schema, y.schema) || compareStrings(x.name, y.name)

/**
 * Every table of `objects`, a snapshot manifest's, by the digest of its definition (GenerationTable), in one pass: the
 * SHA-256 of the statements of the table's object and of each of its columns' and constraints', in the manifest's order,
 * so a migration that adds, drops, retypes or renames a column, or changes a constraint of the table, changes it, and
 * one that only indexes it does not. Each identity is `<kind>:<schema>.<table>[.<name>]`, and no installed identifier
 * holds a dot.
 */
export const tableDigests = (
	objects: ReadonlyArray<DigestedObject>
): ReadonlyArray<GenerationTable> => {
	const parts = new Map<
		string,
		{
			readonly table: ObjectName
			readonly held: Array<readonly [string, ReadonlyArray<unknown>]>
			own: boolean
		}
	>()
	for (const o of objects) {
		const table = tableOf(o.ident)
		if (table === undefined) {
			continue
		}
		const part = parts.getOrInsertComputed(tableKey(table), () => ({
			table,
			held: [],
			own: false
		}))
		part.held.push([o.ident, o.ddl])
		part.own ||= o.ident.startsWith("table:")
	}
	return [...parts.values()]
		.filter((p) => p.own)
		.toSorted((x, y) => byTable(x.table, y.table))
		.map((p) => ({ table: p.table, digest: sha256Hex(canonicalTextOf(p.held)) }))
}

/** Each table `grants` reads or writes, once, in code point order of its schema and name. */
const touchedTables = (grants: ReadonlyArray<WriterGrant>): ReadonlyArray<ObjectName> => {
	const tables = new Map<string, ObjectName>()
	for (const g of grants) {
		if (g.kind === "table") {
			tables.set(tableKey(g.table), g.table)
		}
	}
	return [...tables.values()].toSorted(byTable)
}

/**
 * The manifest of `generation`, its install's text `flights` (flightsText), over the snapshot `fingerprint` whose
 * manifest holds `objects` (tableDigests).
 */
export const flightsManifest = (
	generation: FlightGeneration,
	fingerprint: string,
	flights: TextChunks,
	objects: ReadonlyArray<DigestedObject>
): FlightsManifest => ({
	format: formatOf.flights,
	generation: generation.generation,
	schema: generation.schema,
	fingerprint,
	writer: generation.writer,
	flights: sha256ChunksHex(flights),
	functions: generation.flights.map((f) => ({ fn: f.fn, body: f.body })),
	grants: generation.grants,
	tables: tableDigests(objects),
	touches: touchedTables(generation.grants)
})

/**
 * flights/manifest.json's text read (FlightsManifest): refused where it records another format than this grizzle's, by
 * its envelope (core/formatted.ts formattedValue), before any member of it is read. grizzle wrote it, and its digest of
 * flights.sql and its snapshot are held to theirs where it is read (the shell's adapter/migrate/input.ts flightsOf).
 */
export const decodeFlightsManifest = (
	text: TextChunks
): Result.Result<FlightsManifest, CompileError> =>
	Result.map(decodeFormatted("flights", text), (value) => trusted<FlightsManifest>(value))

/**
 * The manifest an active generation's row records (decodeFlightsManifest), held to the row's id: a row whose manifest
 * names another generation is refused as the ledger's, never read as the generation it names.
 */
export const activeManifest = (
	text: TextChunks,
	generation: string
): Result.Result<FlightsManifest, CompileError> =>
	Result.flatMap(decodeFlightsManifest(text), (manifest) =>
		manifest.generation === generation
			? Result.ok(manifest)
			: Result.err(
					malformedArtifact(
						"ledger",
						[identifierOf(identity.generations()), generation],
						`an active generation whose manifest names it: it names ${manifest.generation}`
					)
				)
	)
