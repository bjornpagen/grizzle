import { Array as Arr, Option, Order, Record as Rec, String as Str } from "effect"
import {
	heldStatement,
	rowSteps,
	viewInstances,
	type WorldLocus
} from "#test/support/worlds/model/session/compiled.ts"
import { domainLawKey, lawDomainsOf } from "#test/support/worlds/model/session/domains.ts"
import {
	loginHolding,
	loginOf,
	relationSpecOf,
	roleOf,
	isClosedRoster,
	samePlain,
	wholesStand
} from "#test/support/worlds/model/session/state.ts"

import {
	deletable,
	filterReadsStored,
	membershipOf,
	narrows,
	probedKeys,
	probeOf,
	updatableFields,
	type Written,
	writtenAt,
	writtenNamed,
	writtenOf
} from "#test/support/worlds/model/session/writes.ts"

import type {
	ActionOutcome,
	BaseSpec,
	CatalogPerturbation,
	Tampered,
	EntrySpec,
	FieldDomain,
	InstallSpec,
	RoleSpec,
	TablePrivilege,
	WorldFunction
} from "#test/support/worlds/model/types.ts"

/**
 * Whether one perturbation changes the catalog, so that `grizzle drift` finds it (docs/operations.md "Deploying"), or leaves it as
 * it was or as the specification allows. A change that confers nothing (a membership with SET FALSE that passes on no
 * privilege, a database setting of the owner's) is no drift; a change that leaves the catalog as it was (a grant
 * already held, a revoke of one never held) is no change at all. A role's extra member is tolerated only WITH INHERIT
 * FALSE, SET FALSE and no ADMIN (packages/grizzle/src/adapter/admission/roles.ts memberDifferences): the member a
 * perturbation grants inherits, its role being created INHERIT, so it acts through the role whatever its SET, and the
 * drift check refuses it. Db.open judges none of it: it contacts nothing.
 */
type PerturbationEffect = "unchanged" | "changed"

const noChange: PerturbationEffect = "unchanged"
const changed: PerturbationEffect = "changed"

/** Whether a role's entry narrows a relation, the tables whose row security the drift check requires for the role. */
const narrowsAt = (install: InstallSpec, role: RoleSpec, relation: string): boolean => {
	const w = writtenAt(install.base, role, relation)
	return w !== undefined && narrows(install.base, w)
}

/**
 * The table-level privileges a role holds on a base relation: through a whole entry SELECT and INSERT, and UPDATE and
 * DELETE when the relation is open, mutable inside its unit; through a query entry DELETE of an open relation, its
 * SELECT, INSERT and UPDATE being column grants; nothing on a relation it does not write. TRUNCATE is granted to no one,
 * and a login holds nothing on any table.
 */
const holdsTable = (
	install: InstallSpec,
	role: string,
	relation: string,
	privilege: TablePrivilege
): boolean => {
	const spec = roleOf(install, role)
	const w = spec === undefined ? undefined : writtenAt(install.base, spec, relation)
	if (w === undefined) {
		return false
	}
	switch (privilege) {
		case "SELECT":
		case "INSERT":
			return w.kind === "whole"
		case "DELETE":
			return deletable(install.base, w)
		case "UPDATE":
			return w.kind === "whole" && updatableFields(install.base, w).length > 0
		case "TRUNCATE":
			return false
	}
}

/**
 * The column grants a role holds: through a query entry SELECT and INSERT on every field of its target, and UPDATE on
 * the fields it may update in place; none through a whole entry, whose grants are the table's.
 */
const holdsColumn = (
	install: InstallSpec,
	role: string,
	relation: string,
	field: string,
	privilege: "SELECT" | "INSERT" | "UPDATE"
): boolean => {
	const spec = roleOf(install, role)
	const w = spec === undefined ? undefined : writtenAt(install.base, spec, relation)
	if (w === undefined || w.kind === "whole") {
		return false
	}
	return privilege === "UPDATE" ? updatableFields(install.base, w).includes(field) : true
}

/**
 * Whether a role already holds a column privilege, as the drift check judges a column grant: on the column itself, or
 * through its table's privilege, which confers it, since the check judges a column beside its table only where the
 * table's privilege does not hold (adapter admission/roles.ts).
 */
const holdsColumnGrant = (
	install: InstallSpec,
	role: string,
	relation: string,
	field: string,
	privilege: "SELECT" | "INSERT" | "UPDATE"
): boolean =>
	holdsColumn(install, role, relation, field, privilege) ||
	holdsTable(install, role, relation, privilege)

/** A field's base type, as a world function's parameter is typed (baseTypeRef): a domain's and a refined text's base. */
const baseTypeOf = (domain: FieldDomain): string => {
	switch (domain.kind) {
		case "uuid":
		case "text":
		case "boolean":
			return domain.kind
		case "integer":
		case "domain":
			return `int${domain.bits}`
		case "handle":
			return `enum ${domain.closed}`
		case "range":
			return `range${domain.bits}`
	}
}

/**
 * A world object: what kind it is (a query entry's view, a relation's whole view, a policy or a world function), the role
 * whose names name it (its own, or, for a whole view, the first role holding its relation whole, whose names name the one
 * whole view every holder reads), where it stands among the installation's statements, the relations its statement
 * reads, of which it waits for each, and the world objects of its installation its statement names, of which it waits
 * for each too (packages/engine/src/physical/obligations/graph.ts namedEdges): a policy the filter function its
 * predicate calls (packages/engine/src/physical/ddl/roles.ts entryMembership), and nothing else.
 */
interface WorldObject {
	readonly kind: "view" | "whole" | "policy" | "function"
	readonly role: string
	readonly locus: WorldLocus
	readonly reads: ReadonlyArray<string>
	readonly waits: ReadonlyArray<WorldObject>
}

/**
 * What a world object waits for of a relation its statement reads, so a change to it drops and creates the object
 * again (packages/engine/src/deploy/diff/diff.ts worldChangesOf): an ordinary relation's columns, its fields, each by
 * its name and the type and collation its domain gives it (diff.ts sameRead), a field of a roster's handles by the
 * roster alone (FieldDomain "handle"), whose type its members leave as it is; a roster's members, whose constant a
 * change replaces. No constraint of a table is in it, its primary key and the laws its CREATE TABLE declares inline,
 * which PostgreSQL keeps every view, function and policy over (CLOSEDID2's 5bdae3758); and no foreign key. What the
 * object's compile relies on of them is in its own statement (compiled.ts heldStatement).
 */
const readOf = (base: BaseSpec, name: string): unknown => {
	const relation = relationSpecOf(base, name)
	if (relation !== undefined) {
		return { fields: relation.fields }
	}
	return Option.getOrUndefined(Arr.findFirst(base.closed, (c) => c.name === name))?.members
}

/** The relations an entry's statements read: a whole entry's own; every relation a query entry's rules match or negate. */
const entryReads = (entry: EntrySpec): ReadonlyArray<string> =>
	entry.kind === "whole"
		? [entry.relation]
		: Arr.flatMap(entry.rules, (r) =>
				Arr.flatMap([...r.matches, ...r.negations.flat()], (o) =>
					o.source.kind === "context" ? [] : [o.source.name]
				)
			)

/** The relations a world object's statement reads: the entry's (entryReads), and its written target, by name. */
const readsOf = (
	entry: EntrySpec | undefined,
	target: ReadonlyArray<string>
): ReadonlyArray<string> =>
	Arr.sort(new Set([...(entry === undefined ? [] : entryReads(entry)), ...target]), Order.String)

/**
 * A world object as an installation installs it, which a migration creates again exactly where it changes: the
 * statement PostgreSQL holds of it (compiled.ts heldStatement), which says whatever its compile proves, what it
 * waits for of each relation it reads (readOf), by name, and each world object it waits for as the installation
 * installs it, so it is created again wherever one of them is (packages/engine/src/deploy/diff/diff.ts worldChangesOf):
 * a policy whose statement prints alike over a filter function whose body changes.
 */
const definitionOf = (install: InstallSpec, o: WorldObject): unknown => ({
	statement: heldStatement(install, o.role, o.locus),
	reads: Arr.map(o.reads, (name) => [name, readOf(install.base, name)]),
	waits: Arr.map(o.waits, (w) => definitionOf(install, w))
})

/** Whether a world object an installation and its next both hold is installed alike in each (definitionOf). */
const sameObject = (
	from: InstallSpec,
	to: InstallSpec,
	before: WorldObject,
	after: WorldObject
): boolean => samePlain(definitionOf(from, before), definitionOf(to, after))

/** Whether a role holds a query entry: the installation creates its schema exactly then, of its query entries' views. */
const holdsQuery = (install: InstallSpec, role: string): boolean =>
	Arr.some(Rec.values(roleOf(install, role)?.entries ?? {}), (e) => e.kind === "query")

/**
 * The world objects of an installation (packages/engine/src/physical/ddl/roles.ts, names.ts), each by an identity that
 * differs exactly when the object or its grant does, what it is, where it stands and what it reads (WorldObject): the
 * whole view of each relation some role holds whole (a closed roster held whole has none), once, `whole <relation>`,
 * reading the relation; and for each role, under its name: its view of each query entry, named by the entry, reading
 * what the entry reads, and each instance of that view past the first its workload reads (compiled.ts viewInstances),
 * named by the entry and its place, reading what the entry reads, a view of its own in the role's schema; its policy on
 * each table it writes that has row security (rowSecured), named by the table, reading what the entry it writes through
 * reads and the table, and waiting for that entry's filter function where it has one; its read policy on each such
 * table it holds whole and writes no every row of, named by the table, reading the table; the key probe of a written query
 * entry that narrows its target for each key of the target (writes.ts probedKeys), named by the entry and the key's
 * fields and typed by their base types; and the filter function of a written query entry whose membership reads a
 * stored relation besides its target's row, typed by the target fields the membership reads; each function reading what
 * its entry reads and its target. A migration's Structure file drops the ones it changes or removes and creates the
 * changed ones again with their grants, each where its schema or role stood before (standsWithin), and creates every
 * new world function (the others wait for their schema or role, in Publish). The installation alone decides them, and a
 * state's migrations read them again for every target on every branch and every candidate an aim reads (healedBy,
 * departedAt), so each installation's are read once (objectsRead).
 */
const worldObjects = (install: InstallSpec): ReadonlyMap<string, WorldObject> =>
	objectsRead.getOrInsertComputed(install, objectsAnew)

/**
 * A written entry's world functions (worldObjects), each with its identity: the key probe of each key it probes
 * (writes.ts probedKeys), and its filter function where it has one.
 */
interface EntryFunctions {
	readonly probes: ReadonlyArray<readonly [string, WorldObject]>
	readonly filter: readonly [string, WorldObject] | undefined
}

/** The world objects of each installation read so far (worldObjects), by the installation. */
const objectsRead = new WeakMap<InstallSpec, ReadonlyMap<string, WorldObject>>()

/** The world objects of an installation (worldObjects), read anew. */
const objectsAnew = (install: InstallSpec): ReadonlyMap<string, WorldObject> => {
	const base = install.base
	const wholes = new Map<string, WorldObject>()
	for (const r of install.roles) {
		for (const entry of Rec.values(r.entries)) {
			if (
				entry.kind === "whole" &&
				!isClosedRoster(install.base, entry.relation) &&
				!wholes.has(`whole ${entry.relation}`)
			) {
				wholes.set(`whole ${entry.relation}`, {
					kind: "whole",
					role: r.name,
					locus: { kind: "view", relation: entry.relation },
					reads: readsOf(entry, []),
					waits: []
				})
			}
		}
	}
	const roles = Arr.flatMap(
		install.roles,
		(spec): ReadonlyArray<readonly [string, WorldObject]> => {
			const role = spec.name
			const views = Arr.flatMap(
				Rec.toEntries(spec.entries),
				([name, entry]): ReadonlyArray<readonly [string, WorldObject]> =>
					entry.kind === "query"
						? [
								[
									`${role} view ${name}`,
									{
										kind: "view",
										role,
										locus: { kind: "view", relation: name },
										reads: readsOf(entry, []),
										waits: []
									}
								],
								...Arr.map(
									viewInstances(install, role, name),
									(k): readonly [string, WorldObject] => [
										`${role} view ${name} instance ${k}`,
										{
											kind: "view",
											role,
											locus: { kind: "instance", entry: name, k },
											reads: readsOf(entry, []),
											waits: []
										}
									]
								)
							]
						: []
			)
			const written = writtenOf(base, spec)
			const functions = Arr.map(written, (w): EntryFunctions => {
				const target = relationSpecOf(base, w.target)
				if (w.kind !== "query" || target === undefined) {
					return { probes: [], filter: undefined }
				}
				const typed = (fields: ReadonlyArray<string>): string =>
					Arr.join(
						Arr.map(fields, (f) => {
							const field = Option.getOrUndefined(Arr.findFirst(target.fields, (x) => x.name === f))
							return field === undefined ? "?" : baseTypeOf(field.domain)
						}),
						","
					)
				const reads = readsOf(spec.entries[w.entry], [w.target])
				const probes = Arr.map(probedKeys(base, w), (key): readonly [string, WorldObject] => [
					`${role} probe ${w.entry} ${Arr.join(key, ",")} (${typed(key)})`,
					{
						kind: "function",
						role,
						locus: { kind: "key-probe", entry: w.entry, key },
						reads,
						waits: []
					}
				])
				const membership = membershipOf(base, w.rules, target)
				return {
					probes,
					filter:
						membership !== undefined && filterReadsStored(w.rules)
							? [
									`${role} filter ${w.entry} (${typed(membership)})`,
									{
										kind: "function",
										role,
										locus: { kind: "filter", entry: w.entry },
										reads,
										waits: []
									}
								]
							: undefined
				}
			})
			const policies = Arr.flatMap(
				Arr.zip(written, functions),
				([w, { filter }]: readonly [Written, EntryFunctions]): ReadonlyArray<
					readonly [string, WorldObject]
				> =>
					rowSecured(install, w.target)
						? [
								[
									`${role} policy ${w.target}`,
									{
										kind: "policy",
										role,
										locus: { kind: "policy", target: w.target },
										reads: readsOf(spec.entries[w.entry], [w.target]),
										waits: filter === undefined ? [] : [filter[1]]
									}
								]
							]
						: []
			)
			/** Its read policy on each table it holds whole that has row security and that it writes no every row of
			 * (packages/engine/src/physical/ddl/roles.ts Reader): FOR SELECT USING (true), so it reads every row from the
			 * table as its whole view showed it. */
			const readPolicies = Arr.flatMap(
				Rec.values(spec.entries),
				(entry): ReadonlyArray<readonly [string, WorldObject]> => {
					if (entry.kind !== "whole" || !rowSecured(install, entry.relation)) {
						return []
					}
					const w = writtenAt(base, spec, entry.relation)
					return w !== undefined && !narrows(base, w)
						? []
						: [
								[
									`${role} read policy ${entry.relation}`,
									{
										kind: "policy",
										role,
										locus: { kind: "read-policy", target: entry.relation },
										reads: [entry.relation],
										waits: []
									}
								]
							]
				}
			)
			return [
				...views,
				...policies,
				...readPolicies,
				...Arr.flatMap(
					functions,
					({ probes, filter }): ReadonlyArray<readonly [string, WorldObject]> =>
						filter === undefined ? probes : [...probes, filter]
				)
			]
		}
	)
	return new Map([...wholes, ...roles])
}

/**
 * Whether a migration from `from` creates a world object anew in Structure (packages/engine/src/deploy/diff/diff.ts
 * worldWithin): a view where its schema stood before it, its role's schema for a query entry's, its level's schema of
 * whole views for a whole one; a policy where its role stood; and every world function, which names no role.
 */
const standsWithin = (from: InstallSpec, o: WorldObject): boolean => {
	switch (o.kind) {
		case "view":
			return holdsQuery(from, o.role)
		case "whole":
			return o.locus.kind === "view" && wholesStand(from)
		case "policy":
			return roleOf(from, o.role) !== undefined
		case "function":
			return true
	}
}

/**
 * Whether a folder drafted from one installation to another holds a world statement in Structure: a world object the
 * folder drops, defines anew or creates again, or one it creates anew where its schema or role stood (standsWithin).
 */
export const changesWorlds = (from: InstallSpec, to: InstallSpec): boolean => {
	const before = worldObjects(from)
	const after = worldObjects(to)
	return (
		Arr.some([...before], ([identity, o]) => {
			const now = after.get(identity)
			return now === undefined || !sameObject(from, to, o, now)
		}) || Arr.some([...after], ([identity, o]) => !before.has(identity) && standsWithin(from, o))
	)
}

/** The roles of an installation that hold a relation whole, by name, in order. */
const holdersOf = (install: InstallSpec, relation: string): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(
			Arr.filter(install.roles, (r) =>
				Arr.some(Rec.values(r.entries), (e) => e.kind === "whole" && e.relation === relation)
			),
			(r) => r.name
		),
		Order.String
	)

/**
 * Whether a migration grants or revokes a whole view it neither creates nor drops (worldObjects, `whole <relation>`):
 * one both installations hold alike, which a role holds whole in one and not in the other. The view stands, so its
 * grants are no world object's granted as Structure creates it (packages/engine/src/deploy/diff/diff.ts regrantWorld):
 * the folder drafts them in Publish.
 */
export const regrantsStandingWhole = (from: InstallSpec, to: InstallSpec): boolean => {
	const before = worldObjects(from)
	return Arr.some([...worldObjects(to)], ([identity, o]) => {
		const was = before.get(identity)
		return (
			o.kind === "whole" &&
			o.locus.kind === "view" &&
			was !== undefined &&
			sameObject(from, to, was, o) &&
			!samePlain(holdersOf(from, o.locus.relation), holdersOf(to, o.locus.relation))
		)
	})
}

/** Whether a migration drops a world object, or creates it again under a definition of its new installation. */
const rewritten = (from: InstallSpec, to: InstallSpec, identity: string): boolean => {
	const before = worldObjects(from).get(identity)
	const after = worldObjects(to).get(identity)
	return before !== undefined && (after === undefined || !sameObject(from, to, before, after))
}

/** The identity of the world object of a function a perturbation changed: a role's filter or key probe. */
const functionObject = (install: InstallSpec, fn: WorldFunction): string | undefined => {
	const base = install.base
	switch (fn.kind) {
		case "filter":
		case "key-probe": {
			const spec = roleOf(install, fn.role)
			const prefixOf = (role: RoleSpec): string | undefined => {
				switch (fn.kind) {
					case "filter":
						return `${fn.role} filter ${fn.entry} (`
					case "key-probe": {
						const key = probeOf(base, role, fn)?.key
						return key === undefined
							? undefined
							: `${fn.role} probe ${fn.entry} ${Arr.join(key, ",")} (`
					}
				}
			}
			const prefix = spec === undefined ? undefined : prefixOf(spec)
			return prefix === undefined
				? undefined
				: Option.getOrUndefined(
						Arr.findFirst([...worldObjects(install).keys()], (i) => Str.startsWith(prefix)(i))
					)
		}
	}
}

/** The identity of the world object of an installation a perturbation changed (worldObjects), if it changed one: a
 * redefined whole entry's view is its relation's whole view, which every holder reads. Read once, as the perturbation is
 * made (tamperedIn). */
const perturbedObject = (install: InstallSpec, p: CatalogPerturbation): string | undefined => {
	const base = install.base
	switch (p.kind) {
		case "policy-dropped":
		case "policy-edited": {
			const spec = roleOf(install, p.role)
			const w = spec === undefined ? undefined : writtenNamed(base, spec, p.entry)
			return w === undefined || !rowSecured(install, w.target)
				? undefined
				: `${p.role} policy ${w.target}`
		}
		case "view-redefined": {
			const entry = roleOf(install, p.role)?.entries[p.entry]
			return entry === undefined
				? undefined
				: entry.kind === "query"
					? `${p.role} view ${p.entry}`
					: `whole ${entry.relation}`
		}
		case "function-redefined":
		case "search-path-altered":
			return functionObject(install, p.fn)
		case "membership-admin":
		case "membership-inherit":
		case "membership-revoked":
		case "membership-extra":
		case "member-extra":
		case "role-attribute":
		case "role-setting":
		case "database-setting":
		case "row-security":
		case "extra-grant":
		case "grant-revoked":
		case "extra-column-grant":
		case "inherited-grant":
		case "public-grant":
		case "default-privileges":
		case "column-default":
		case "not-null-dropped":
		case "extra-index":
		case "extra-table":
		case "rewrite-rule":
		case "trigger-disabled":
			return undefined
	}
}

/** Whether two lists hold the same names, in any order. */
export const sameNames = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	a.length === b.length && Arr.every(a, (x) => b.includes(x))

/**
 * The fields of a relation a role holds a privilege on by column grants (holdsColumn), in the relation's order, which
 * one column grant of the role's on the relation's table names, stated where they are any (physical/ddl/roles.ts
 * columnsGrant). None for DELETE and TRUNCATE, which no column grant holds.
 */
const heldColumns = (
	install: InstallSpec,
	role: string,
	relation: string,
	privilege: TablePrivilege
): ReadonlyArray<string> =>
	Arr.map(
		Arr.filter(
			relationSpecOf(install.base, relation)?.fields ?? [],
			(f) =>
				(privilege === "SELECT" || privilege === "INSERT" || privilege === "UPDATE") &&
				holdsColumn(install, role, relation, f.name, privilege)
		),
		(f) => f.name
	)

/**
 * Whether a role's column grant of a privilege on a relation's table changes from one installation to another
 * (packages/engine/src/deploy/diff/diff.ts grants): a unit of its grantee, privilege and table, its columns its value
 * (sql/ast.ts GrantColumns), so one the new installation states over other fields than the previous one, or states
 * where the previous one does not, or the other way round.
 */
const columnGrantChanged = (
	from: InstallSpec,
	to: InstallSpec,
	role: string,
	relation: string,
	privilege: TablePrivilege
): boolean =>
	!sameNames(
		heldColumns(from, role, relation, privilege),
		heldColumns(to, role, relation, privilege)
	)

/**
 * Whether a migration runs a REVOKE of a privilege on a relation's table from a role (diff.ts grants): where the
 * previous installation holds the table's privilege and the new one does not, or where a column grant of it the
 * previous installation states changes (columnGrantChanged), which the table's revoke of its privilege revokes.
 * PostgreSQL's REVOKE on a table revokes the privilege on each of its columns as well, so the revoke takes every grant
 * of the privilege the role holds on the table, by hand or not, and the migration grants again only what the new
 * installation holds. A table the migration drops beside a role it keeps it revokes nothing on, its DROP taking its
 * grants (handGrantTaken); from a role it drops it revokes before the role's DROP, which comes before every table's
 * (publish.removed).
 */
const tableRevoked = (
	from: InstallSpec,
	to: InstallSpec,
	role: string,
	relation: string,
	privilege: TablePrivilege
): boolean =>
	(holdsTable(from, role, relation, privilege) && !holdsTable(to, role, relation, privilege)) ||
	(heldColumns(from, role, relation, privilege).length > 0 &&
		columnGrantChanged(from, to, role, relation, privilege))

/**
 * Whether a migration takes a grant made by hand from a role: the table's REVOKE of its privilege (tableRevoked), which
 * takes a table grant and a column grant alike, or the table dropped, which takes its privileges with it. A privilege
 * whose grants both installations state alike is neither revoked nor granted, so a grant made by hand beside it
 * outlives the migration.
 */
const handGrantTaken = (
	from: InstallSpec,
	to: InstallSpec,
	p: Extract<CatalogPerturbation, { readonly kind: "extra-grant" | "extra-column-grant" }>
): boolean =>
	tableRevoked(from, to, p.role, p.relation, p.privilege) ||
	relationSpecOf(to.base, p.relation) === undefined

/**
 * Whether a migration grants back every grant of a privilege a REVOKE made by hand took that the new installation
 * holds (diff.ts grants): the table's privilege where the previous installation did not hold it or the table's REVOKE
 * of it ran (tableRevoked), and the column grant where it changed (columnGrantChanged). A grant both installations
 * state alike is not granted again, so the revoke's taking of it outlives the migration.
 */
const handRevokeGrantedBack = (
	from: InstallSpec,
	to: InstallSpec,
	p: Extract<CatalogPerturbation, { readonly kind: "grant-revoked" }>
): boolean =>
	(!holdsTable(to, p.role, p.relation, p.privilege) ||
		!holdsTable(from, p.role, p.relation, p.privilege) ||
		tableRevoked(from, to, p.role, p.relation, p.privilege)) &&
	(heldColumns(to, p.role, p.relation, p.privilege).length === 0 ||
		columnGrantChanged(from, to, p.role, p.relation, p.privilege))

/**
 * Whether a REVOKE of a privilege on a relation's table takes a grant from a role: a table grant of it, or a column
 * grant of it on a field of the relation (heldColumns), since PostgreSQL's REVOKE on a table revokes the privilege on
 * each of its columns as well. A tamper's revoke of one privilege takes exactly these.
 */
const revokedWith = (
	install: InstallSpec,
	role: string,
	relation: string,
	privilege: TablePrivilege
): boolean =>
	holdsTable(install, role, relation, privilege) ||
	heldColumns(install, role, relation, privilege).length > 0

/**
 * What an installation revokes from PUBLIC (packages/engine/src/physical/ddl/roles.ts publicRevokes), as far as it
 * varies, each object by its kind and name: its schemas of views (the base's of whole views, where it stands, and one
 * per role holding a query entry), tables and views, enums and domains.
 */
const publicRevoked = (install: InstallSpec): ReadonlyArray<string> => {
	const base = install.base
	return Arr.sort(
		[
			...(wholesStand(install) ? ["schema of whole views"] : []),
			...Arr.flatMap(install.roles, (r) =>
				holdsQuery(install, r.name) ? [`schema ${r.name}`] : []
			),
			...Arr.flatMap([...worldObjects(install)], ([identity, o]) =>
				o.kind === "view" || o.kind === "whole" ? [`view ${identity}`] : []
			),
			...Arr.map(base.relations, (r) => `table ${r.name}`),
			...Arr.map(base.closed, (c) => `closed ${c.name}`),
			...Arr.map(lawDomainsOf(base), (d) => `domain ${domainLawKey(d)}`)
		],
		Order.String
	)
}

/**
 * Whether a migration revokes from PUBLIC in Publish: on an object of the new installation whose revoke the previous
 * installation never ran (deploy/diff/diff.ts, the PUBLIC revokes no previous revoke took), a new role's schema, a new
 * view or table, roster or domain; an object the previous installation revoked on, kept or created again under its
 * name, it revokes on no more.
 */
export const revokesAnew = (from: InstallSpec, to: InstallSpec): boolean => {
	const before = new Set(publicRevoked(from))
	return Arr.some(publicRevoked(to), (o) => !before.has(o))
}

/**
 * Whether some role of an installation narrows a relation: its table has row security enabled, and a policy for each
 * role that writes it, TRUE for one whose entry holds every row. A table no entry narrows has neither.
 */
export const rowSecured = (install: InstallSpec, relation: string): boolean =>
	Arr.some(install.roles, (r) => narrowsAt(install, r, relation))

/**
 * Whether PostgreSQL shows a role the values of a key over a relation's fields in a constraint's DETAIL
 * (ri_ReportViolation, BuildIndexValueDescription): never where row security is on, whatever the role's policy, and
 * otherwise where the role holds SELECT on the table or on every field of the key.
 */
export const keyShown = (
	install: InstallSpec,
	role: string,
	relation: string,
	fields: ReadonlyArray<string>
): boolean =>
	!rowSecured(install, relation) &&
	(holdsTable(install, role, relation, "SELECT") ||
		Arr.every(fields, (field) => holdsColumn(install, role, relation, field, "SELECT")))

/**
 * Whether a migration drops the PostgreSQL role of a role or login `name`: one the old installation holds and the new
 * one does not (deploy/diff/diff.ts dropRole). PostgreSQL's DROP ROLE removes every membership the role is on either
 * side of and every setting of it (pg_auth_members, pg_db_role_setting), and a role made again starts with grizzle's
 * attributes, so nothing a perturbation did to the role outlives the drop.
 */
const droppedRole = (from: InstallSpec, to: InstallSpec, name: string): boolean => {
	const stands = (install: InstallSpec): boolean =>
		roleOf(install, name) !== undefined || loginOf(install, name) !== undefined
	return stands(from) && !stands(to)
}

/**
 * The move a migration from one installation to another makes of a role's membership: the login it leaves and the
 * login it joins, each none where the role does not stand there. Grizzle grants each role to the one login that holds
 * it, by one membership object per role (physical/ddl/roles.ts), so a folder whose role moves to another login revokes
 * it from the old login, options and all, and grants it to the new one, and a folder whose role is new grants it to its
 * login (deploy/diff/diff.ts visit). None where the role keeps its login.
 */
const membershipMove = (
	from: InstallSpec,
	to: InstallSpec,
	role: string
): { readonly left: string | undefined; readonly joined: string | undefined } | undefined => {
	const holder = (install: InstallSpec): string | undefined =>
		roleOf(install, role) === undefined ? undefined : loginHolding(install, role)?.name
	const left = holder(from)
	const joined = holder(to)
	return left === joined ? undefined : { left, joined }
}

/**
 * Whether a migration from one installation to another rewrites what a perturbation changed, so the catalog holds the
 * new schema there again (packages/engine/src/deploy/diff/diff.ts): its folder drops a role's world object the
 * perturbation changed, or creates it again under a new definition (a view, a filter function or key probe, an edited
 * policy), never one the perturbation removed, a dropped policy, whose DROP stops the run (departedAt); enables row
 * security on a table the new installation is the first to narrow, or disables it on a table the old installation
 * narrowed and the new one does not, so the table's row security is the new installation's again where FORCE was not
 * set by hand (rowSecurityHealed: ENABLE and DISABLE leave FORCE as it was); revokes a privilege on a table a grant
 * made by hand stands beside, a table grant or a column grant alike, or drops its table (handGrantTaken), or grants
 * anew every grant a revoke made by hand took that the new installation holds (handRevokeGrantedBack), one privilege
 * of one table at a time (deploy/diff/diff.ts grants); moves a role off the login whose membership a perturbation
 * changed, which revokes it there, options and all, or onto the login a revoke by hand took it from, which grants it
 * there again (membershipMove); or drops the role or login whose membership,
 * member, attribute or setting a perturbation changed, which takes it along, so an installation that creates it again
 * finds it as grizzle creates it (droppedRole). Every other perturbation outlives the migration, a PUBLIC grant on a
 * stored relation's table among them, since a migration revokes from PUBLIC only on what no previous revoke took
 * (revokesAnew), so the drift check that ends the run refuses it: grizzle creates a role's attributes and a login's
 * settings once and stores a default only when its value changes, grants a membership only with its role or its move,
 * never touches a membership or member of the executor's roles, and drops its own objects only.
 */
export const healedBy = (from: InstallSpec, to: InstallSpec, t: Tampered): boolean => {
	const p = t.perturbation
	switch (p.kind) {
		case "row-security":
			return rowSecurityHealed(from, to, p)
		case "extra-grant":
		case "extra-column-grant":
			return handGrantTaken(from, to, p)
		case "grant-revoked":
			return handRevokeGrantedBack(from, to, p)
		case "membership-admin":
		case "membership-inherit":
			return (
				droppedRole(from, to, p.role) ||
				droppedRole(from, to, p.login) ||
				membershipMove(from, to, p.role)?.left === p.login
			)
		case "membership-revoked":
			return (
				droppedRole(from, to, p.role) ||
				droppedRole(from, to, p.login) ||
				membershipMove(from, to, p.role)?.joined === p.login
			)
		case "membership-extra":
			return droppedRole(from, to, p.login)
		case "member-extra":
		case "role-attribute":
		case "inherited-grant":
			return droppedRole(from, to, p.role)
		case "role-setting":
			return droppedRole(from, to, p.who.kind === "login" ? p.who.login : p.who.role)
		case "public-grant":
			return false
		case "policy-dropped":
			return false
		case "database-setting":
		case "policy-edited":
		case "view-redefined":
		case "function-redefined":
		case "search-path-altered":
		case "default-privileges":
		case "column-default":
		case "not-null-dropped":
		case "extra-index":
		case "extra-table":
		case "rewrite-rule":
		case "trigger-disabled":
			return t.object !== undefined && rewritten(from, to, t.object)
	}
}

/**
 * Whether a perturbation of `from` leaves a login the migration to `to` signs in that the migration identity may not
 * alter: one made a superuser by hand, a login of both installations, which migrate's survey refuses at stage
 * `credentials` before anything runs (adapter/migrate/sign-in.ts unalterableRead), as PostgreSQL lets only a superuser
 * alter a role that holds SUPERUSER.
 */
export const unalterableLogin = (
	from: InstallSpec,
	to: InstallSpec,
	p: CatalogPerturbation
): boolean =>
	p.kind === "role-attribute" &&
	p.attribute === "SUPERUSER" &&
	isLogin(from, p.role) &&
	isLogin(to, p.role)

/** A perturbation made in `install`, standing with the world object it changed there (Tampered). */
export const tamperedIn = (install: InstallSpec, perturbation: CatalogPerturbation): Tampered => ({
	perturbation,
	object: perturbedObject(install, perturbation)
})

/**
 * A file of a folder a statement over a departed catalog stops in: Structure or Publish (departedAt), or the file at its
 * place `at` among the folder's files, from 0 (forcedRead).
 */
export type DepartedFile = "structure" | "publish" | { readonly at: number }

/** Where a folder's statement over a departed catalog stops its run (departedAt), and what the run reports there. */
interface Departure {
	readonly file: DepartedFile
	readonly reported: ActionOutcome
}

/** A stop that adapter/migrate/errors.ts StatementFailed reports as the installation having drifted. */
const drifted = (file: DepartedFile): Departure => ({
	file,
	reported: { kind: "migration-drifted" }
})

/**
 * Whether a folder grants, revokes or drops the role or login `name`: a role it drops, or whose membership in a login
 * it grants or revokes (deploy/diff/diff.ts, a membership added, changed or gone, a dropped login's among them), or a
 * login it drops.
 */
const roleStatementOver = (from: InstallSpec, to: InstallSpec, name: string): boolean => {
	if (roleOf(from, name) === undefined) {
		return loginOf(from, name) !== undefined && loginOf(to, name) === undefined
	}
	const holders = (install: InstallSpec) =>
		Arr.map(
			Arr.filter(install.logins, (l) => l.roles.includes(name)),
			(l) => l.name
		)
	return roleOf(to, name) === undefined || !sameNames(holders(from), holders(to))
}

/**
 * The stop of a migration from one installation to another at a statement over what a perturbation removed or made,
 * which PostgreSQL refuses, so the run stops there, its file rolled back: Structure, where its folder drops a world
 * object a dropped policy was or creates it again under a new definition, each by its DROP (42704, the object gone),
 * reported drifted (adapter/migrate/errors.ts StatementFailed); Publish, where it drops a role a privilege was granted
 * to by hand that no REVOKE of the role's grants of the privilege on the table takes (tableRevoked), by its DROP ROLE
 * (2BP01, the privilege depending on the role), reported drifted; and Publish, where it grants, revokes or drops a role
 * or login given SUPERUSER by hand (roleStatementOver), refused 42501, since PostgreSQL lets only a superuser grant,
 * revoke, alter or drop a role that holds SUPERUSER and the migrator is none. None for every other perturbation, which
 * leaves what a folder names in place or changes what no statement of a folder refuses: a membership goes with its
 * role. A table's row security forced by hand stops the folder where it reads the table (forcedRead), which reads every
 * change to the table's row security in turn.
 */
export const departedAt = (
	from: InstallSpec,
	to: InstallSpec,
	t: Tampered
): Departure | undefined => {
	const p = t.perturbation
	switch (p.kind) {
		case "policy-dropped":
			return t.object !== undefined && rewritten(from, to, t.object)
				? drifted("structure")
				: undefined
		case "extra-grant":
		case "extra-column-grant":
			return roleOf(from, p.role) !== undefined &&
				roleOf(to, p.role) === undefined &&
				!tableRevoked(from, to, p.role, p.relation, p.privilege)
				? drifted("publish")
				: undefined
		case "role-attribute":
			return p.attribute === "SUPERUSER" && roleStatementOver(from, to, p.role)
				? { file: "publish", reported: { kind: "refused", sqlstate: "42501" } }
				: undefined
		case "row-security":
		case "grant-revoked":
		case "membership-admin":
		case "membership-inherit":
		case "public-grant":
		case "membership-revoked":
		case "membership-extra":
		case "member-extra":
		case "role-setting":
		case "database-setting":
		case "inherited-grant":
		case "policy-edited":
		case "view-redefined":
		case "function-redefined":
		case "search-path-altered":
		case "default-privileges":
		case "column-default":
		case "not-null-dropped":
		case "extra-index":
		case "extra-table":
		case "rewrite-rule":
		case "trigger-disabled":
			return undefined
	}
}

/**
 * The stop of a migration from one installation to another at the first statement of its folder that reads a table
 * whose row security is on and was forced by hand (`FORCE ROW LEVEL SECURITY`), refused 42501, a query or an SQL
 * function's body, which PostgreSQL rewrites as it creates the function (compiled.ts rowSteps): the migration identity
 * owns every table, and a forced table's policies apply to its owner too, so under row security off, which every
 * owner's session starts under (physical/ddl/startup.ts rowSecurityOff), PostgreSQL refuses a query they would narrow
 * ("query would be affected by row-level security policy for table") where it would read only the rows they leave it.
 * A table's row security is the old installation's (on exactly where a role's entry narrows it, never forced) under
 * each hand change in turn, ENABLE and DISABLE turning it on and off and FORCE forcing it, then under each ENABLE or
 * DISABLE of the folder before the statement, each leaving FORCE as it was (compiled.ts rowSteps); FORCE on a table
 * whose row security is off changes nothing. None where no statement of the folder reads such a table, nothing forced.
 */
export const forcedRead = (
	from: InstallSpec,
	to: InstallSpec,
	tampered: ReadonlyArray<Tampered>
): Departure | undefined => {
	const perturbations = Arr.map(tampered, (t) => t.perturbation)
	const forced = new Set(
		Arr.flatMap(perturbations, (p) =>
			p.kind === "row-security" && p.state === "forced" ? [p.relation] : []
		)
	)
	if (forced.size === 0) {
		return undefined
	}
	const secured = new Map<string, boolean>()
	for (const p of perturbations) {
		if (p.kind === "row-security" && p.state !== "forced") {
			secured.set(p.relation, p.state === "enabled")
		}
	}
	const securedNow = (relation: string): boolean =>
		secured.get(relation) ?? rowSecured(from, relation)
	for (const [at, steps] of rowSteps(from, to).entries()) {
		for (const step of steps) {
			switch (step.kind) {
				case "row-security":
					secured.set(step.relation, step.enabled)
					break
				case "reads":
					if (forced.has(step.relation) && securedNow(step.relation)) {
						return { file: { at }, reported: { kind: "refused", sqlstate: "42501" } }
					}
					break
			}
		}
	}
	return undefined
}

/** Whether a name is an installed login's. */
const isLogin = (install: InstallSpec, name: string): boolean =>
	loginOf(install, name) !== undefined

/** A login's or a role's setting changed: the drift check compares the login's defaults and the role's none. */
const settingEffect = (
	install: InstallSpec,
	p: Extract<CatalogPerturbation, { readonly kind: "role-setting" }>
): PerturbationEffect => {
	switch (p.who.kind) {
		case "login": {
			const who = p.who.login
			return isLogin(install, who) ? changed : noChange
		}
		case "role": {
			const who = p.who.role
			return roleOf(install, who) === undefined || p.change === "default-reset" ? noChange : changed
		}
	}
}

/**
 * Whether a migration from `from` to `to` leaves a table's row security as `to` states it after a hand change `p`: the
 * table's flags as the change left them, relrowsecurity set by ENABLE and cleared by DISABLE, relforcerowsecurity set by
 * FORCE, over the old installation's (enabled exactly where a role's entry narrows it, never forced); then the
 * migration's ENABLE where the new installation is the first to narrow it, or DISABLE where the old one narrowed it and
 * the new one does not, each leaving FORCE as it was (physical/ddl/roles.ts addRowSecurity, deploy/diff/departed.ts);
 * the drift check then finds it as the new installation states it exactly when it is enabled where `to` narrows it and
 * never forced.
 */
const rowSecurityHealed = (
	from: InstallSpec,
	to: InstallSpec,
	p: Extract<CatalogPerturbation, { readonly kind: "row-security" }>
): boolean => {
	const before = rowSecured(from, p.relation)
	const after = rowSecured(to, p.relation)
	const changedBy = p.state === "enabled" ? true : p.state === "disabled" ? false : before
	const enabled = before === after ? changedBy : after
	return p.state !== "forced" && enabled === after
}

/** A table's row security changed: the drift check requires it enabled, not forced, where a role's entry narrows it. */
const rowSecurityEffect = (
	install: InstallSpec,
	p: Extract<CatalogPerturbation, { readonly kind: "row-security" }>
): PerturbationEffect => {
	const secured = rowSecured(install, p.relation)
	switch (p.state) {
		case "enabled":
			return secured ? noChange : changed
		case "disabled":
			return secured ? changed : noChange
		case "forced":
			return changed
	}
}

const effectOf = (install: InstallSpec, p: CatalogPerturbation): PerturbationEffect => {
	switch (p.kind) {
		case "membership-admin":
		case "membership-inherit":
			return isLogin(install, p.login) && roleOf(install, p.role) !== undefined ? changed : noChange
		case "membership-revoked":
			return loginOf(install, p.login)?.roles.includes(p.role) === true ? changed : noChange
		case "membership-extra":
			if (!isLogin(install, p.login)) {
				return noChange
			}
			return p.set || (p.inherit && p.holds === "a-privilege") ? changed : noChange
		case "member-extra":
			return roleOf(install, p.role) === undefined ? noChange : changed
		case "role-attribute":
			if (isLogin(install, p.role)) {
				return p.attribute === "LOGIN" ? noChange : changed
			}
			if (roleOf(install, p.role) === undefined || p.attribute === "INHERIT") {
				return noChange
			}
			return changed
		case "role-setting":
			return settingEffect(install, p)
		case "database-setting":
			return noChange
		case "row-security":
			return rowSecurityEffect(install, p)
		case "extra-grant":
			if (isLogin(install, p.role)) {
				return changed
			}
			if (
				roleOf(install, p.role) === undefined ||
				holdsTable(install, p.role, p.relation, p.privilege)
			) {
				return noChange
			}
			return changed
		case "grant-revoked":
			return revokedWith(install, p.role, p.relation, p.privilege) ? changed : noChange
		case "extra-column-grant":
			if (isLogin(install, p.role)) {
				return changed
			}
			if (
				roleOf(install, p.role) === undefined ||
				holdsColumnGrant(install, p.role, p.relation, p.field, p.privilege)
			) {
				return noChange
			}
			return changed
		case "inherited-grant":
			return isLogin(install, p.role) || roleOf(install, p.role) !== undefined ? changed : noChange
		case "public-grant":
			return changed
		case "policy-dropped": {
			const spec = roleOf(install, p.role)
			const w = spec === undefined ? undefined : writtenNamed(install.base, spec, p.entry)
			return w !== undefined && rowSecured(install, w.target) ? changed : noChange
		}
		case "policy-edited":
		case "view-redefined":
		case "function-redefined":
		case "search-path-altered":
		case "default-privileges":
		case "column-default":
		case "not-null-dropped":
		case "extra-index":
		case "extra-table":
		case "rewrite-rule":
		case "trigger-disabled":
			return changed
	}
}

/** A perturbation's label: its kind and the world object it changed, as the drift observation lists it. */
const labelOf = (p: CatalogPerturbation): string => {
	switch (p.kind) {
		case "membership-admin":
		case "membership-inherit":
		case "membership-revoked":
			return `${p.kind} ${p.login} ${p.role}`
		case "membership-extra":
			return `${p.kind} ${p.login}`
		case "member-extra":
		case "role-attribute":
			return `${p.kind} ${p.role}`
		case "role-setting":
			return `${p.kind} ${p.who.kind === "login" ? p.who.login : p.who.role}`
		case "database-setting":
			return `${p.kind} ${p.change}`
		case "row-security":
		case "public-grant":
		case "rewrite-rule":
			return `${p.kind} ${p.relation}`
		case "extra-grant":
		case "grant-revoked":
		case "inherited-grant":
			return `${p.kind} ${p.role} ${p.relation} ${p.privilege}`
		case "extra-column-grant":
			return `${p.kind} ${p.role} ${p.relation} ${p.field} ${p.privilege}`
		case "policy-dropped":
		case "policy-edited":
		case "view-redefined":
			return `${p.kind} ${p.role} ${p.entry}`
		case "function-redefined":
		case "search-path-altered":
			return `${p.kind} ${p.fn.kind}`
		case "default-privileges":
			return `${p.kind} ${p.privilege}`
		case "column-default":
		case "not-null-dropped":
		case "extra-index":
			return `${p.kind} ${p.relation} ${p.field}`
		case "extra-table":
			return p.kind
		case "trigger-disabled":
			return `${p.kind} ${p.trigger.relation}`
	}
}

/** The world objects `grizzle drift` finds changed: one label per perturbation that changed the catalog. */
export const driftOf = (
	install: InstallSpec,
	tampered: ReadonlyArray<Tampered>
): ReadonlyArray<string> =>
	Arr.flatMap(tampered, ({ perturbation }) =>
		effectOf(install, perturbation) === "changed" ? [labelOf(perturbation)] : []
	)
