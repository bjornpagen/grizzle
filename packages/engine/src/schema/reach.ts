import type { StoredFor } from "#compiler/core/causes.ts"
import type { StoredOrigin } from "#compiler/core/identity.ts"
import type { DagDigest } from "#compiler/ir/dag.ts"
import {
	boundRowsLoc,
	boundRowsQuery,
	type MemberDesc,
	type ProgramDesc,
	type QueryDesc,
	unclocked
} from "#compiler/ir/desc.ts"
import type { Owned, OwnedRole, OwnedWrite } from "#compiler/schema/own.ts"
import { closedReadsOf, queryUses } from "#compiler/schema/walk.ts"

/** The relation a role's write writes: its relation, or its query entry's target. */
export const writtenBy = (write: OwnedWrite): string => {
	switch (write.kind) {
		case "whole":
			return write.relation.name
		case "rows":
			return write.writable.target
	}
}

/** Each ordinary relation of `owned` with the ordinary relations a write of it writes: its families' members and
 * owners. */
const coupled = (owned: Owned): ReadonlyMap<string, ReadonlyArray<string>> => {
	const ordinary = (name: string): boolean => owned.relations[name]?.kind === "relation"
	const out = new Map<string, Array<string>>()
	for (const { statement: s } of owned.statements) {
		if (
			(s.kind === "family" || s.kind === "tree") &&
			ordinary(s.member.relation) &&
			ordinary(s.slots.owner)
		) {
			out.getOrInsertComputed(s.member.relation, () => []).push(s.slots.owner)
			out.getOrInsertComputed(s.slots.owner, () => []).push(s.member.relation)
		}
	}
	return out
}

/**
 * The relations a write of the ordinary relations `written` changes: they, closed under what a write of one writes of
 * another (`coupled`), a family member's count, ends and accumulators on its owner and an owner's copies its members'
 * owner axis carries, which the statement that changes the owner writes (write/family/copies.ts), however long the chain.
 * No foreign key writes a row, so no write changes any other relation: what a footprint names of its writes, and what a login's compiled writes can raise a law of.
 */
export const writesOf = (base: Owned, written: Iterable<string>): ReadonlySet<string> => {
	const writes = coupled(base)
	const out = new Set(written)
	for (const relation of out) {
		for (const other of writes.get(relation) ?? []) {
			out.add(other)
		}
	}
	return out
}

/** A program of a footprint, by its Description, with the role it is compiled for. */
export interface RoleProgram {
	readonly role: OwnedRole
	readonly program: ProgramDesc
}

/** The relations of the base a name a role's program reads stands for: a whole entry's relation, a query entry's
 * reads, or the base's own relation of a program over the base. */
const entryReads = (base: Owned, role: OwnedRole, name: string): ReadonlyArray<string> => {
	const entry = role.relations[name]
	if (entry === undefined) {
		return base.relations[name] === undefined ? [] : [name]
	}
	return entry.kind === "whole" ? [entry.relation.name] : entry.reads
}

/** A part of a program a footprint names: a member it writes, or a query it reads. */
type ProgramPart =
	| { readonly kind: "member"; readonly member: MemberDesc }
	| { readonly kind: "query"; readonly query: QueryDesc }

/**
 * The parts of a program, in its order: a read's query; a ChangeSet's members, each followed by its query where it
 * writes one's rows, then its read-backs' queries and its bound rows', each bound relation parameter's rows read as the
 * query that delivers them (ir/desc.ts boundRowsQuery).
 */
const programParts = (described: ProgramDesc): ReadonlyArray<ProgramPart> => {
	const program = unclocked(described)
	switch (program.kind) {
		case "query":
		case "answered":
			return [{ kind: "query", query: program.query }]
		case "changeSet":
			return [
				...program.changeSet.strata
					.flatMap((s) => s.members)
					.flatMap((member): ReadonlyArray<ProgramPart> => [
						{ kind: "member", member },
						...(member.member.kind === "query"
							? [{ kind: "query" as const, query: member.member.query }]
							: [])
					]),
				...program.changeSet.reads.map((r): ProgramPart => ({ kind: "query", query: r.query })),
				...Object.entries(program.changeSet.boundRows).map(([bound, { rows }]): ProgramPart => ({
					kind: "query",
					query: boundRowsQuery(bound, rows, boundRowsLoc(bound))
				}))
			]
	}
}

/** The queries a program reads (programParts). */
const programQueries = (program: ProgramDesc): ReadonlyArray<QueryDesc> =>
	programParts(program).flatMap((p) => (p.kind === "query" ? [p.query] : []))

/**
 * Whether a name a role's program reads is the base's own relation as the base names it: a relation of the base the role
 * holds no entry for, or the relation a whole entry of the same name stands for. A query over such names alone is a
 * query of the base's, which the base's checked schema reads as the program does.
 */
const baseSpelled = (role: OwnedRole, name: string): boolean => {
	const entry = role.relations[name]
	return entry === undefined
		? role.base.relations[name] !== undefined
		: entry.kind === "whole" && entry.relation.name === name
}

/**
 * The closed imports of `programs`, which the checked schema of an installation that serves them admits as canonical
 * relations beside its definitions' (analysis/schema.ts checkedReality `served`), so a statement of those programs reads
 * the table of each one stored in its place, and a program's read computes no closed derivation its installation could
 * hold: each query one of them imports under an empty bind map, at any depth of its queries (programQueries, and
 * schema/walk.ts queryUses closedImports), that reads only the base's own relations as the base names them
 * (`baseSpelled`), each Description object once, in the programs' order, every import before the imports that read it. An import over a query entry of
 * its role reads the rows the role's claims select, no relation of the schema's.
 */
export const servedImportsOf = (programs: ReadonlyArray<RoleProgram>): ReadonlySet<QueryDesc> => {
	const out = new Set<QueryDesc>()
	for (const { role, program } of programs) {
		for (const query of programQueries(program)) {
			for (const imported of queryUses(query).closedImports) {
				if (!out.has(imported) && closedReadsOf(imported).every((r) => baseSpelled(role, r))) {
					out.add(imported)
				}
			}
		}
	}
	return out
}

/**
 * The footprint of a set of programs over a base, the relations they name: each relation their ChangeSets' members
 * write, each by its role's write list, closed under family coupling (writesOf); and each relation they read, write or
 * apply, through their queries, members, read-backs and bound rows (programParts), each query's delta sources'
 * relations among them, as the base relations a role's entries stand for, a query entry a member writes through
 * standing for its reads too, closed under what a derived one's definition reads. A name is what the programs name and no more: the relations a compile over
 * them needs besides, the reads of the laws over a name and the rosters and closed relations its fields and laws apply,
 * are the law model's to compile without naming them.
 */
export const footprintOf = (
	base: Owned,
	programs: ReadonlyArray<RoleProgram>
): ReadonlySet<string> => {
	const written = new Set<string>()
	const named = new Set<string>()
	const name = (role: OwnedRole, relation: string): void => {
		for (const r of entryReads(base, role, relation)) {
			named.add(r)
		}
	}
	for (const { role, program } of programs) {
		for (const part of programParts(program)) {
			switch (part.kind) {
				case "member": {
					const write = role.writes.get(part.member.relation)
					if (write !== undefined) {
						written.add(writtenBy(write))
						for (const r of write.kind === "whole" ? [] : write.entry.reads) {
							named.add(r)
						}
					}
					name(role, part.member.relation)
					break
				}
				case "query": {
					const uses = queryUses(part.query)
					for (const r of [...uses.relations, ...uses.deltas]) {
						name(role, r)
					}
					break
				}
			}
		}
	}
	for (const relation of writesOf(base, written)) {
		named.add(relation)
	}
	return definitionsClosed(base, named)
}

/** The relations `names` name, closed under what a derived one's definition reads, however deep. */
const definitionsClosed = (base: Owned, names: Iterable<string>): ReadonlySet<string> => {
	const out = new Set(names)
	for (const relation of out) {
		const owned = base.relations[relation]
		for (const read of owned?.kind === "derived" ? owned.reads : []) {
			out.add(read)
		}
	}
	return out
}

/**
 * What the programs an installation serves read (analysis/derived/storage.ts: a derived relation is stored only where
 * one of them reaches it), each arm with what it holds:
 * - `programs`, read off the programs themselves (servedReachOf): `derived`, every derived relation their reads reach,
 *   through every derived definition they name at any depth, and `imports`, their closed imports (servedImportsOf), each
 *   a canonical relation the installation admits; an installation that serves no program reaches none of either
 *   (noServedReach);
 * - `recorded`, as the installation's snapshot records them (deploy/snapshot/types.ts CompileFacts `storedForms`):
 *   `stored`, the canonical form of every derived relation and closed import the installation stores, with why
 *   (core/causes.ts StoredFor), decided when
 *   generate compiled every login together, which a compile of one login reads so it holds each relation as the
 *   installation does, whatever its own workload reaches; and `imports`, that login's own closed imports.
 * A law, an upkeep and a write's own target read no relation for this: a law over a derived relation is judged on its
 * definition at the keys a write touched, which no table spares.
 */
export type ServedReach =
	| {
			readonly kind: "programs"
			readonly derived: ReadonlySet<string>
			readonly imports: ReadonlySet<QueryDesc>
	  }
	| {
			readonly kind: "recorded"
			readonly stored: ReadonlyMap<DagDigest, StoredTable>
			readonly imports: ReadonlySet<QueryDesc>
	  }

/**
 * A canonical form the installation stores, as the compile that stored it decided it (analysis/schema.ts CheckedSchema
 * `storedForms`): why (core/causes.ts StoredFor), the origin its table is named after (core/identity.ts StoredOrigin),
 * selected where every level is admitted, and the identifier its table is installed under. A compile of one login over
 * a lower base, where a declaration above names no form, reads both here, so its statements name the table install
 * created, never one a smaller base would select.
 */
export interface StoredTable {
	readonly reason: StoredFor
	readonly origin: StoredOrigin
	readonly table: string
}

/** The reach of an installation that serves no program: every derived relation of it live. */
export const noServedReach: Extract<ServedReach, { readonly kind: "programs" }> = Object.freeze({
	kind: "programs",
	derived: new Set<string>(),
	imports: new Set<QueryDesc>()
})

/** The reach of served programs (ServedReach `programs`), what servedReachOf reads off them. */
export type ProgramsReach = Extract<ServedReach, { readonly kind: "programs" }>

/**
 * What `programs` reach (ServedReach `programs`) over `base`, the installation's whole schema, every level's relations
 * named as they are in it: each relation a served statement reads as a table or a view, through its role
 * (`readThrough`), from every query of a program (programParts), a read-back's, a query member's and a bound
 * parameter's rows' among them, and each relation a query entry a member writes through reads to select its rows;
 * closed under what a derived definition reads, however deep (`definitionsClosed`), whose table's upkeep reads them, the
 * derived ones kept. A member's own target is written, never read, and laws are no program's.
 */
export const servedReachOf = (base: Owned, programs: ReadonlyArray<RoleProgram>): ProgramsReach => {
	const read = new Set<string>()
	for (const { role, program } of programs) {
		const through = readThrough(base, role, read)
		for (const part of programParts(program)) {
			switch (part.kind) {
				case "member": {
					const write = role.writes.get(part.member.relation)
					for (const r of write?.kind === "rows" ? write.entry.reads : []) {
						read.add(r)
					}
					break
				}
				case "query": {
					const uses = queryUses(part.query)
					for (const r of [...uses.relations, ...uses.deltas]) {
						through(r)
					}
					break
				}
			}
		}
	}
	return {
		kind: "programs",
		derived: new Set(
			[...definitionsClosed(base, read)].filter((r) => base.relations[r]?.kind === "derived")
		),
		imports: servedImportsOf(programs)
	}
}

/**
 * Adds to `read` each relation of `base` a statement on `role` naming `name` reads as a table or a view: an entry's
 * relation, or the relations a query entry's view reads; a derived relation the role reads whole (OwnedRole
 * `wholeDerived`), whose table serves it; and, for any other derived relation, which the role reads through its
 * definition over the role's own entries, each relation that definition names, read so in turn.
 */
const readThrough = (base: Owned, role: OwnedRole, read: Set<string>): ((name: string) => void) => {
	const seen = new Set<string>()
	const through = (name: string): void => {
		if (seen.has(name)) {
			return
		}
		seen.add(name)
		const entry = role.relations[name]
		if (entry !== undefined) {
			for (const r of entry.kind === "whole" ? [entry.relation.name] : entry.reads) {
				read.add(r)
			}
			return
		}
		const relation = base.relations[name]
		if (relation?.kind !== "derived") {
			return
		}
		if (role.wholeDerived.includes(name)) {
			read.add(name)
			return
		}
		relation.reads.forEach(through)
	}
	return through
}
