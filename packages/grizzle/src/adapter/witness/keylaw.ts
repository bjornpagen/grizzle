import * as Arr from "effect/Array"
import type { ReportedName } from "#adapter/errors/failures.ts"
import type { AboveLaw, RecordedLaw, RefusedLaw } from "#compiler/plan/change.ts"
import type {
	Codebook,
	ConstraintLaws,
	ConstraintName,
	ConstraintOwner,
	DomainName,
	DomainUse,
	LawId,
	RelationIdent,
	RosterCodec,
	StoredRelationName,
	TableConstraintKind
} from "#compiler/plan/common.ts"
import type { NfcCheck } from "#compiler/plan/common.ts"
import { defect, lawsOfConstraint, namedLaw, tableConstraintOf } from "#compiler/plan/runtime.ts"
import type { DescribedLaw, ServedKeyLaws, ServedSnapshot } from "#compiler/plan/serve.ts"

/** The names a violation reports, as the wire admitted them (wire/failure.ts serverFailure). */
interface ReportedNames {
	readonly schema: ReportedName<string>
	readonly table: ReportedName<RelationIdent>
	readonly dataType: ReportedName<DomainName>
}

/**
 * The owner a violation reports in one of the installation's level schemas `schemas`, as the constraint table keys it:
 * the table of a table constraint or a unique index, or the data type of a domain constraint, its domain. None when the
 * violation reports another schema, or neither a table nor a data type. Every relation and domain of an installation is
 * named apart across its levels (schema/own.ts), so an owner's name is one object of the installation.
 */
export const reportedOwner = (
	failure: ReportedNames,
	schemas: ReadonlySet<string>
): ConstraintOwner | undefined => {
	if (failure.schema._tag === "Unnamed" || !schemas.has(failure.schema.name)) {
		return undefined
	}
	if (failure.table._tag === "Named") {
		return { kind: "table", name: failure.table.name }
	}
	return failure.dataType._tag === "Named"
		? { kind: "domain", name: failure.dataType.name }
		: undefined
}

/**
 * The laws of one installation, keyed by what PostgreSQL reports, each carrying its description as an outcome names it
 * (types/changeset Law), so a violation reads its law and the law's description in one step.
 *
 * Every table constraint, unique index and domain constraint maps, under the table or domain that owns it, to every
 * law its violation can report (TableLaws, DomainLaws): one native object can discharge several, as a family's axis foreign key
 * does every containment merged into it, and a domain states every law its refusal can name beside each stored column
 * it types with that column's law (DomainLaws): a text domain each field's pattern law, a declared domain the law of
 * every declared domain of its definition, each column the law of the domain its chain names it by. A native
 * violation names its constraint beside the table or data type it is on, so a name is read only under that owner:
 * two tables may each hold a row check of one name. A violation is read only when the owner it reports lies in the
 * installation's schema. The installation lists those constraints, each with its laws described where it is built
 * (physical/install Installation.constraintLaws), and the snapshot records their laws (Snapshot.constraintToLaw).
 *
 * A served file's tables hold what its role's writes can raise (program/schema.ts raisableOf), each domain with its
 * uses on the tables those writes write, or whole where a value they cast meets it; the compile's hold every installed
 * constraint but a roster domain's and a text domain's no stored field types. A constraint the table does not name
 * under its owner reports no law. A constraint name is never parsed, and never read without its owner.
 *
 * A write statement's refusal (write/refusal.ts) raises with the law identity itself as the constraint name and reports
 * no owner: `raised` holds every law of the theory under its identity, the Db's own, since no statement it sends states a
 * law of a level above.
 *
 * A roster's domains are no law's. Its code domain is the range proof of its codes, admitting a live handle's code
 * alone, and its bits domain, which a roster that types a set installs, admits a set of live handles' bits alone; and
 * grizzle's codec writes only live handles, so neither refuses a value grizzle writes. `rosterDomainOf` reads which
 * roster's domain PostgreSQL reports as a violation's data type, so the classifier tells that violation, a defect,
 * from every law's.
 */
export interface KeyLaws {
	/** The PostgreSQL schemas the installation's levels live in: a native violation's reported schema must be one. */
	readonly schemas: ReadonlySet<string>
	/** The laws a reported table constraint's violation can report, under the table it reports. */
	readonly tableLaws: (constraint: ConstraintName, table: RelationIdent) => TableLaws | undefined
	/** The laws a reported domain constraint's violation can report, under the domain it reports. */
	readonly domainLaws: (constraint: ConstraintName, domain: DomainName) => DomainLaws | undefined
	/** The table a stored relation of the installation is, by its declared name: what a write statement writes. */
	readonly tableOf: (relation: StoredRelationName) => RelationIdent
	/** Every law of the Db's own theory by the constraint name a write statement's refusal raises it under (SQLSTATE
	 * 23000), the law's identity itself. */
	readonly raised: ReadonlyMap<ConstraintName, DescribedLaw>
	/** The roster domain `domain` is, the installation's; undefined for any other domain. */
	readonly rosterDomainOf: (domain: DomainName) => RosterDomain | undefined
	/** A refusal the host decides, named as PostgreSQL's refusal of the same write would name it (HostRefusal). */
	readonly hostRefused: (refusal: HostRefusal) => RefusedLaw
	/** The stored text column a reported table constraint is the NFC CHECK of, under the table it reports; undefined for
	 * any other constraint. */
	readonly nfcCheck: (constraint: ConstraintName, table: RelationIdent) => NfcCheck | undefined
}

/**
 * A refusal the host decides before any write statement, as PostgreSQL would refuse the same write: a same-key conflict
 * among the facts a ChangeSet adds to a stored relation, by the relation's declared name and the key's law, which the
 * key's object on the relation's table refuses, its primary key, UNIQUE or WITHOUT OVERLAPS, described as the table's
 * constraint map describes it.
 */
export interface HostRefusal {
	readonly relation: StoredRelationName
	readonly law: LawId
}

/**
 * Every law one native constraint on a table can report: of the Db's own levels, a table constraint's or a trigger's,
 * by its kind (TableConstraintKind), each law described, in the order the installation lists them; or the laws of the
 * levels above its object serves, as those levels name them: a CHECK's, installed on `table`, whose refusal the host
 * judges against its own CHECKs there (runtime/write/witness.ts aboveJudgement), or any other object's, a foreign key's,
 * a key's index under every law it serves or a rule over a query's trigger, each once, in code point order of their
 * identities.
 */
export type TableLaws =
	| {
			readonly kind: TableConstraintKind
			readonly laws: Arr.NonEmptyReadonlyArray<DescribedLaw>
	  }
	| {
			readonly kind: "aboveCheck"
			readonly laws: Arr.NonEmptyReadonlyArray<DescribedLaw<LawId, AboveLaw<RecordedLaw>>>
			readonly table: RelationIdent
	  }
	| AboveLaws

/**
 * Every law one domain constraint can report: of the Db's own levels, the domain's (DomainConstraintLaw), every law
 * its refusal can name and the stored columns it types, each with its law, possibly none, which decide among them by
 * the table the violating statement wrote and, on the host, by the column of the stated row that breaks it; or the
 * laws of the levels above it serves, as those levels name them.
 */
export type DomainLaws =
	| {
			readonly kind: "domain"
			readonly laws: Arr.NonEmptyReadonlyArray<DescribedLaw>
			readonly uses: ReadonlyArray<DomainUse>
	  }
	| AboveLaws

/** The laws of the levels above an object serves, each once, in code point order of their identities. */
interface AboveLaws {
	readonly kind: "above"
	readonly laws: Arr.NonEmptyReadonlyArray<DescribedLaw<LawId, AboveLaw<RecordedLaw>>>
}

/**
 * A domain the installation types a roster's values by: its code domain, a closed id's, or its bits domain, a set's,
 * with the codes the installation holds for the roster.
 */
export interface RosterDomain {
	readonly carrier: "code" | "bits"
	readonly codec: RosterCodec
}

/**
 * What a Db over one level of an installation knows of the levels above its own, from the installation's snapshot,
 * which records each level (deploy/snapshot/types.ts SnapshotLevel): every level's PostgreSQL schema; every constraint of
 * the installation under its owner, with the law it reports (Snapshot.constraintToLaw); and each law a level above its
 * own states, by its identity, as `above` names it (types/changeset Law). A Db over a lower level holds none of the code
 * above it, so a refusal by one of those laws, a foreign key into its relations or a rule over a query reading them, is
 * read here and named by the level that states it.
 */
export interface LawsAbove {
	readonly schemas: ReadonlyArray<string>
	readonly constraints: ConstraintLaws
	readonly laws: ReadonlyMap<LawId, AboveLaw<RecordedLaw>>
}

/**
 * No level above: the laws above a Db over the top level of its installation, whose own artifacts hold every law and
 * level schema of the installation, and above a role `grizzle generate` and `grizzle check` compile only to admit its
 * programs, which never classify a violation.
 */
export const noLevelAbove: LawsAbove = {
	schemas: [],
	constraints: { tables: {}, domains: {} },
	laws: new Map()
}

/** The laws above the level a layer serves, as the snapshot it serves records them (`LawsAbove`). */
export const lawsAbove = (
	snapshot: Pick<ServedSnapshot, "base" | "above" | "constraintToLaw">
): LawsAbove => ({
	schemas: [...snapshot.base, ...Arr.map(snapshot.above, (level) => level.schema)],
	constraints: snapshot.constraintToLaw,
	laws: new Map(
		Arr.flatMap(snapshot.above, (level) =>
			Arr.map(level.laws, ({ law, described }): readonly [LawId, AboveLaw<RecordedLaw>] => [
				law,
				{ kind: "above", level: level.name, law: described }
			])
		)
	)
})

/** The entries under `owner` of an index by owner, created empty on its first entry. */
const ownedBy = <O, K, V>(byOwner: Map<O, Map<K, V>>, owner: O): Map<K, V> => {
	const found = byOwner.get(owner)
	if (found !== undefined) {
		return found
	}
	const named = new Map<K, V>()
	byOwner.set(owner, named)
	return named
}

/**
 * The key laws of an installation (KeyLaws) from its tables `data`, the laws of the levels above `above`, and the codes
 * the installation holds `codes`, each roster's carried by the domains the tables name for it, a roster they name none
 * of read by no violation: the one constructor of KeyLaws, which a layer runs over a served file's tables and the
 * compile over the tables it draws from a role's artifacts.
 */
export const keyLawsOf = (data: ServedKeyLaws, above: LawsAbove, codes: Codebook): KeyLaws => {
	const tables = new Map<RelationIdent, Map<ConstraintName, TableLaws>>()
	const domains = new Map<DomainName, Map<ConstraintName, DomainLaws>>()
	/** Each key's object by its table and each law it discharges, its name and that law's description: what a
	 * same-key conflict the host decides is refused by. A key law several key objects discharge (a family member's key
	 * beside its counted or ordered axis) is refused by the first the installation lists, the first index PostgreSQL
	 * checks, as it creates them in that order. */
	const keyObjects = new Map<RelationIdent, Map<LawId, RefusedLaw>>()
	for (const c of data.constraintLaws) {
		switch (c.kind) {
			case "unique": {
				const byLaw = ownedBy(keyObjects, c.owner)
				for (const { law, described } of c.laws) {
					byLaw.getOrInsert(law, {
						law: namedLaw(described),
						id: law,
						by: { kind: "constraint", table: c.owner, name: c.name }
					})
				}
				ownedBy(tables, c.owner).set(c.name, { kind: c.kind, laws: c.laws })
				break
			}
			case "check":
			case "foreignKey":
			case "seal":
			case "trigger":
				ownedBy(tables, c.owner).set(c.name, { kind: c.kind, laws: c.laws })
				break
			case "domainConstraint":
				ownedBy(domains, c.owner).set(c.name, { kind: "domain", laws: c.laws, uses: c.uses })
				break
		}
	}
	const domainsOf = new Map(Arr.map(data.rosterDomains, (d) => [d.roster, d] as const))
	const rosters = new Map<DomainName, RosterDomain>()
	for (const codec of codes.rosters.values()) {
		const named = domainsOf.get(codec.roster)
		if (named === undefined) {
			continue
		}
		rosters.set(named.code, { carrier: "code", codec })
		rosters.set(named.bits, { carrier: "bits", codec })
	}
	/**
	 * The laws of the levels above the Db's own an object's violation names under `owner`, the laws it serves; none
	 * where it serves no law of theirs.
	 */
	const aboveLaws = (owner: ConstraintOwner, constraint: ConstraintName): AboveLaws | undefined => {
		const ids = lawsOfConstraint(above.constraints, owner, constraint)
		const laws = Arr.flatMap(
			ids ?? [],
			(id): ReadonlyArray<DescribedLaw<LawId, AboveLaw<RecordedLaw>>> => {
				const described = above.laws.get(id)
				return described === undefined ? [] : [{ law: id, described }]
			}
		)
		return Arr.isReadonlyArrayNonEmpty(laws) ? { kind: "above", laws } : undefined
	}
	/**
	 * The laws above the Db's level a table object's violation names on `table`: a CHECK's, by the installed
	 * constraint's kind, judged against the table's own CHECKs, or every law of the levels above any other object
	 * serves.
	 */
	const aboveTableLaws = (
		table: RelationIdent,
		constraint: ConstraintName
	): TableLaws | undefined => {
		const found = aboveLaws({ kind: "table", name: table }, constraint)
		if (found === undefined) {
			return undefined
		}
		return tableConstraintOf(above.constraints, table, constraint)?.kind === "check"
			? { kind: "aboveCheck", laws: found.laws, table }
			: found
	}
	const tableOf = (relation: StoredRelationName): RelationIdent => {
		const table = data.tables.get(relation)
		if (table === undefined) {
			defect(`the installation stores relation ${relation}, which a write statement wrote`)
		}
		return table
	}
	const hostRefused = (refusal: HostRefusal): RefusedLaw => {
		const table = tableOf(refusal.relation)
		const refused = keyObjects.get(table)?.get(refusal.law)
		if (refused === undefined) {
			defect(`the installation installs a key object of ${table} for its key law ${refusal.law}`)
		}
		return refused
	}
	const nfcChecks = new Map<RelationIdent, Map<ConstraintName, NfcCheck>>()
	for (const c of data.nfcChecks) {
		ownedBy(nfcChecks, c.owner).set(c.name, c)
	}
	return {
		nfcCheck: (constraint, table) => nfcChecks.get(table)?.get(constraint),
		schemas: new Set([...data.schemas, ...above.schemas]),
		tableLaws: (constraint, table) =>
			tables.get(table)?.get(constraint) ?? aboveTableLaws(table, constraint),
		domainLaws: (constraint, domain) =>
			domains.get(domain)?.get(constraint) ??
			aboveLaws({ kind: "domain", name: domain }, constraint),
		tableOf,
		raised: new Map(
			Arr.map(data.theoryLaws, (l): readonly [ConstraintName, DescribedLaw] => [l.law, l])
		),
		rosterDomainOf: (domain) => rosters.get(domain),
		hostRefused
	}
}
