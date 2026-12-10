/**
 * The seals and the placement of a change member's reads (ReadSeal, readsUnder): what each read is, whether another
 * call's write can change what it reads, and each mode it takes where a site of its statement reaches it, which the
 * borrow rules prove a member's flight by (analysis/isolation/borrows.ts memberBorrows).
 */
import { sameMembers, sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleSet } from "@bjornpagen/grizzle-text/base/tuple-map"
import {
	type BodyFacts,
	type BodyPlace,
	type CorePlace,
	type CteUse,
	bindingRows,
	type FieldBinding,
	type Joined,
	groupFields,
	type MemberFacts,
	proposesItsKey,
	type ReadAt,
	type ReadFact,
	type RelationFacts,
	type CoreSource,
	type SiteCore,
	sameBinding,
	type StatementFacts,
	type WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { Witness } from "#compiler/analysis/theory/query.ts"
import type { FieldContainment } from "#compiler/analysis/theory/unit.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { arbitrating } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

/**
 * What a read of a change member is, as the borrow rules read it (analysis/isolation/borrows.ts memberBorrows):
 *
 * - `arbiter`: grizzle's own key arbitration of a relation the statement writes, or its probe at the rows the statement
 *   proposes (facts.ts ReadFact `mode` `arbiter` or `probe`, core/certificate.ts arbitrating), binding every field of a declared key,
 *   by whatever binds it, a stored row's field another read finds among them, which PostgreSQL's unique check decides
 *   whatever the call read: the index checks a proposed row against every committed and in-progress row at its key,
 *   waiting for an in-progress writer and raising 23505 once that writer commits the key (PostgreSQL 19 nbtinsert.c
 *   _bt_check_unique), a refusal on the key's law; an occupant a probe saw refuses the whole call, which commits
 *   nothing, so a writer that replaces that occupant afterwards follows it in a serial order; and a met row the
 *   arbitration reads back stands at the primary key, which leads with its unit's heading where the relation sits in a
 *   unit, so the call's exclusive borrow holds it. An arbitration that binds no
 *   whole declared key is unsealed, since no unique check decides it, and so is one of a relation a role updates or
 *   deletes outside every unit, where the occupant it met may be replaced;
 * - `held`: it reads rows of a unit at a key the call borrows, where no seal below that holds whatever lock the call
 *   holds (`unwritten`, `arbiter`, `arbitrated`, `contained`, a read that takes no borrow) seals it, or of a series the
 *   call holds (analysis/isolation/borrows.ts placementSeal): no other call writes them while the call holds the lock,
 *   but they may have been committed before the call, so they tell nothing of what an earlier statement of the call
 *   read;
 * - `unwritten`: no role writes the relation. The owner writes such a relation by its migrations only, and a migration
 *   takes the ledger's ACCESS EXCLUSIVE lock before any statement (deploy/ledger/ledger.ts ledgerStatements'
 *   `exclusive` and `fence`, grizzle adapter/migrate/apply.ts fenceOf), where every Db call holds it in ACCESS SHARE,
 *   so every call's snapshot sees one migration state of it. An owner's psql session writing it outside a migration
 *   holds no such lock and falls outside this proof, under the documented direct-SQL doctrine;
 * - `counted`: an outside read of one group of an insert-only relation that is a family's members under an immutable
 *   owner holding their count, a set the count law fixes, all of it or none;
 * - `point`: an outside read binding every field of a declared key of an insert-only relation, so one row at most,
 *   which no later call changes;
 * - `arbitrated`: a point read of an insert-only relation that binds each field of a key the call's own earlier
 *   statement arbitrated in it, by an insert that proposes the key for certain (facts.ts proposesItsKey), to what that
 *   arbitration bound it to, by its parameters, whatever else it binds: once that statement inserted the row or met it,
 *   DO SELECT waiting for its writer's commit, the row at the key is the call's own or committed and never changes, so
 *   the read sees exactly it, filtered by its other bindings, and misses no write. A raced relation's arbitration fixes
 *   only the row at its race key, the one it met there whatever it holds at its other keys;
 * - `contained`: a read of an insert-only relation that binds each field of a declared key (`key`) to the field of the
 *   row another read of its statement finds (facts.ts ReadBinding `stored`) that a declared containment of that read's
 *   relation carries into that very column (RelationFacts `containments`), whatever else it binds, where that read is
 *   no arbitration and no earlier statement of the member writes its relation: every committed row's contained fields
 *   are one of the target's rows', and the target's row committed before it, as the law's check read it, so wherever
 *   the other read finds a row, its snapshot holds the one row at the key it carries, which never changes, and the read
 *   finds exactly it, filtered by its other bindings, whatever another call writes. A row the call's own earlier
 *   statement wrote may carry a key its deferred check has yet to find, and an arbitration's row may be an in-progress
 *   one, so neither is such a read's. So too a read of an insert-only relation of a sealed unit binding the unit's key
 *   (`key`, the relation's fields holding it) to the fields of such a row that prove the unit founded there, a row of
 *   the unit or one a containment carries into it: the founding committed every row of the unit there before that row,
 *   at once, and none changes after (analysis/isolation/borrows.ts foundedKey);
 * - `factless`: a read of a relation the installation states no fact of, which nothing here can judge: no relation of
 *   it, or a name grizzle left unresolved;
 * - `unsealed`: any other outside read, with why; a read of one group per own row of the call among them, which
 *   another call's rows may split, some seen and some missed. An arbitration is no such read: the unique check decides
 *   each row it proposes on its own.
 */
export type ReadSeal =
	| { readonly kind: "arbiter"; readonly key: ReadonlyArray<string> }
	| { readonly kind: "held" }
	| { readonly kind: "unwritten" }
	| { readonly kind: "counted"; readonly key: ReadonlyArray<string> }
	| { readonly kind: "point"; readonly key: ReadonlyArray<string> }
	| { readonly kind: "arbitrated"; readonly key: ReadonlyArray<string> }
	| { readonly kind: "contained"; readonly key: ReadonlyArray<string> }
	| { readonly kind: "factless" }
	| { readonly kind: "unsealed"; readonly detail: string }

/**
 * What a write can make of a row of the relation it writes, as a rule over a query reads it: `present`, a row there
 * that was not, and `absent`, a row gone that was there.
 */
export type Made = "present" | "absent"

/** What a write makes: an insert a row present, a delete one absent, and an update both. */
export const madeBy = (op: WriteFact["op"]): ReadonlyArray<Made> => {
	switch (op) {
		case "insert":
			return ["present"]
		case "delete":
			return ["absent"]
		case "update":
			return ["present", "absent"]
	}
}

/** The write a privilege permits, none for SELECT. */
export const permitted = (p: TablePrivilege): WriteFact["op"] | undefined => {
	switch (p) {
		case "SELECT":
			return undefined
		case "INSERT":
			return "insert"
		case "UPDATE":
			return "update"
		case "DELETE":
			return "delete"
	}
}

/** What a read's seal reads of an installation: each relation's facts, and whether a role writes it, and whether any
 * updates or deletes it. */
export interface SealView {
	readonly relations: ReadonlyMap<string, RelationFacts>
	readonly writers: {
		readonly unwritten: (relation: string) => boolean
		readonly insertOnly: (relation: string) => boolean
		/** Whether the relation sits in a unit, whose every update and delete holds the unit at the row's key. */
		readonly inUnit: (relation: string) => boolean
	}
}

/**
 * The group a read binds by values the call holds or its own rows carry: its bindings but each that takes no value of
 * the call (facts.ts bindingRows `stored`: a field of the row another read finds, `stored` or `placed`, or a union or a
 * computed value over one), which no rule here reads, and how many groups that is, `one` where every binding takes one
 * value for the call, a constant's among them, else `many`, one per own row; none where it binds no such field.
 */
export interface CallGroup {
	readonly bound: NonEmptyReadonlyArray<FieldBinding>
	readonly rows: "one" | "many"
}

/** A read's CallGroup. */
export const callGroup = (read: ReadFact): CallGroup | undefined => {
	const bound = read.bound.filter((b) => bindingRows(b.by) !== "stored")
	return isNonEmpty(bound)
		? { bound, rows: bound.every((b) => bindingRows(b.by) === "one") ? "one" : "many" }
		: undefined
}

/** A read's seal among `at`'s writers (ReadSeal), by its CallGroup. */
export const sealOf = (at: SealView, read: ReadFact): ReadSeal => {
	const facts = at.relations.get(read.relation)
	if (facts === undefined) {
		return { kind: "factless" }
	}
	if (at.writers.unwritten(read.relation)) {
		return { kind: "unwritten" }
	}
	if (arbitrating(read.mode)) {
		return at.writers.insertOnly(read.relation) || at.writers.inUnit(read.relation)
			? arbiterSeal(
					facts,
					read.bound.map((b) => b.field)
				)
			: {
					kind: "unsealed",
					detail:
						"a role updates or deletes the relation outside every unit, so an occupant its arbitration met may be replaced"
				}
	}
	const group = callGroup(read)
	if (group === undefined) {
		return { kind: "unsealed", detail: "it reads rows of no one group" }
	}
	if (group.rows === "many") {
		return {
			kind: "unsealed",
			detail:
				"it reads one group per row of the call's own, which another call's rows may split, some seen and some missed"
		}
	}
	if (!at.writers.insertOnly(read.relation)) {
		return { kind: "unsealed", detail: "a role updates or deletes the relation" }
	}
	const fields = groupFields(group.bound)
	if (facts.countedGroups.some((k) => sameMembers(k, fields))) {
		return { kind: "counted", key: fields }
	}
	return keyedSeal("point", facts, fields)
}

/** A read by `columns` of an insert-only relation, a point: where they hold a whole declared key, else unsealed. */
const keyedSeal = (
	kind: "point",
	facts: RelationFacts,
	columns: ReadonlyArray<string>
): ReadSeal => {
	const key = keyIn(facts, columns)
	return key === undefined ? unkeyed(columns) : { kind, key }
}

/** A declared key of the relation whose every column `columns` holds, none where no key is. */
export const keyIn = (
	facts: RelationFacts,
	columns: ReadonlyArray<string>
): ReadonlyArray<string> | undefined => facts.keys.find((k) => k.every((c) => columns.includes(c)))

/**
 * A declared key of `relation` whose every column `columns` holds (keyIn), where the relation is insert-only: a read
 * binding it reads one row at most, which no call changes once committed. None where the relation states no fact, a
 * role updates or deletes it, or `columns` hold no whole key.
 */
export const fixedKey = (
	view: SealView,
	relation: string,
	columns: ReadonlyArray<string>
): ReadonlyArray<string> | undefined => {
	const facts = view.relations.get(relation)
	return facts === undefined || !view.writers.insertOnly(relation)
		? undefined
		: keyIn(facts, columns)
}

/**
 * What a containment carries of `carried`, each field by the column of the contained relation that holds it: each
 * field whose column the containment pairs (FieldContainment `pairs`, a pair's `from`), at the target's column it pairs it
 * with (the pair's `to`).
 */
export const containedColumns = (
	containment: Pick<FieldContainment, "pairs">,
	carried: ReadonlyMap<string, string>
): ReadonlyMap<string, string> =>
	new Map(
		[...carried].flatMap(([field, column]) => {
			const target = containment.pairs.find((p) => p.from === column)?.to
			return target === undefined ? [] : [[field, target] as const]
		})
	)

/** The seal of a read by `columns` that hold no whole declared key, nor a family's counted members. */
const unkeyed = (columns: ReadonlyArray<string>): ReadSeal => ({
	kind: "unsealed",
	detail: `its group by ${columns.join(", ")} is neither a family's counted members nor a whole declared key`
})

/**
 * An arbitration's seal: the declared key its group binds whole, which the unique check decides, or a range key whose
 * scalar columns it binds whole, a range key of none where it binds no field, which the exclusion constraint decides at
 * the range's overlap (PostgreSQL 19 execIndexing.c check_exclusion_or_unique_constraint, waiting for an in-progress
 * conflicting writer and raising 23P01 once it commits); else unsealed.
 */
const arbiterSeal = (facts: RelationFacts, group: ReadonlyArray<string>): ReadSeal => {
	const key =
		group.length === 0
			? facts.exclusions.find((k) => k.length === 0)
			: (keyIn(facts, group) ??
				facts.exclusions.find((k) => k.length > 0 && k.every((c) => group.includes(c))))
	return key === undefined
		? {
				kind: "unsealed",
				detail: "it arbitrates no whole declared key, which no unique check decides"
			}
		: { kind: "arbiter", key }
}

/** Whether a read's seal makes it an outside read: of rows another call can write. */
const outside = (seal: ReadSeal): boolean =>
	seal.kind !== "arbiter" &&
	seal.kind !== "held" &&
	seal.kind !== "unwritten" &&
	seal.kind !== "arbitrated" &&
	seal.kind !== "contained"

/**
 * One read of a member as the conditions read it: its statement's place in the member's flight, its body and its place
 * there (ReadAt), its seal, and one
 * mode it takes where a site reaches it (readsOf): a read takes one PlacedRead per mode it takes. The reads of the
 * instances of one query at one place are one read of the statement.
 */
export interface PlacedRead {
	readonly statement: number
	readonly at: ReadAt
	readonly read: ReadFact
	readonly seal: ReadSeal
	readonly mode: ReadFact["mode"]
}

/** One body of a statement, its own or a query CTE instance's, as the borrow rules read both. */
type Body = BodyFacts<SiteCore>

/** The body of `s` at `cte`: its own, or its instance `cte`; none where it holds no such instance. */
export const bodyAt = (s: StatementFacts, cte: BodyPlace): Body | undefined =>
	cte === "statement" ? s : s.ctes[cte]

/** One read of a statement by its body and place, with its fact and its body's reads. */
interface StatedRead {
	readonly at: ReadAt
	readonly read: ReadFact
	readonly body: ReadonlyArray<ReadFact>
}

/**
 * A read's seal under some rules (ReadSeal), given the reads of the body it stands in (`body`), which a read bound to a
 * row another of them finds reads (facts.ts Binding `stored`).
 */
export type SealOfRead = (read: ReadFact, body: ReadonlyArray<ReadFact>) => ReadSeal

/**
 * The text that names the group a read reads under some rules, given the reads of the body it stands in (`body`): two
 * reads of one group, in one body or two of one statement, by one text.
 */
export type GroupOfRead = (read: ReadFact, body: ReadonlyArray<ReadFact>) => string

/** What a rule set places a member's reads by: each read's seal and its group's text. */
export interface ReadRules {
	readonly seal: SealOfRead
	readonly group: GroupOfRead
}

/**
 * Every read of a statement some site reaches, each once, in the order a walk that read each query CTE again at each of
 * its sites would first find it: its own body's reads, and each instance's at its first use, between the reads of the
 * using body before it and after it. An instance no use reaches reads nothing.
 */
const statementReads = (s: StatementFacts): ReadonlyArray<StatedRead> => {
	const out: Array<StatedRead> = []
	const reached = new Set<number>()
	const visit = (cte: BodyPlace, body: Body): void => {
		let next = 0
		const upTo = (end: number): void => {
			for (; next < end; next++) {
				const read = body.reads[next]
				if (read !== undefined) {
					out.push({ at: { cte, read: next }, read, body: body.reads })
				}
			}
		}
		for (const use of body.uses) {
			upTo(use.at)
			const instance = s.ctes[use.cte]
			if (instance !== undefined && !reached.has(use.cte)) {
				reached.add(use.cte)
				visit(use.cte, instance)
			}
		}
		upTo(body.reads.length)
	}
	visit("statement", s)
	return out
}

/**
 * The proof every row of a probe's core comes through a positive read of a group beneath the probes the probe chains,
 * along the core's row sources (BodyFacts.cores): the read itself, by its place in its body's reads; a derived table's
 * core, by its number, with its own proof; a UNION's, one proof per arm in arm order, each row of it one arm's; or a
 * query CTE's, by the place of its use, with the proof along its instance's rows.
 */
type RowPath =
	| { readonly kind: "read"; readonly read: number }
	| { readonly kind: "core"; readonly core: number; readonly path: RowPath }
	| { readonly kind: "union"; readonly arms: NonEmptyReadonlyArray<RowPath> }
	| { readonly kind: "use"; readonly use: number; readonly path: RowPath }

/**
 * The probes a read must stand beneath, below one body, to lie on a probe's row path: `local`, the body's; and `via`,
 * where the chain goes on (ChainVia). A read of an instance stands, at a use of it, beneath the use's probes and then
 * its own.
 */
interface Chain {
	readonly local: ReadonlyArray<number>
	readonly via: ChainVia
}

/**
 * Where a chain goes on below its body: nowhere, its reads the body's own (`body`); or, for a probe of an instance the
 * body reads, judged in the core of one of its sites (SiteCore `site`), into that instance (`site`), by the place of the
 * use of that site in the body and the instance's probes the probe chains.
 */
type ChainVia =
	| { readonly kind: "body" }
	| { readonly kind: "site"; readonly use: number; readonly chain: ReadonlyArray<number> }

/** A chain that goes on into no instance (ChainVia `body`). */
const inBody: ChainVia = Object.freeze({ kind: "body" })

/**
 * The chain below the instance a body's use reaches, at `place` among the body's uses, where `chain` is the chain below
 * the body: the instance's own probes the probe chains, for the use it is judged at, else none; nothing where the use
 * stands beneath other probes than the chain names, so no read beneath it stands on it.
 */
const below = (chain: Chain, place: number, use: CteUse): Chain | undefined => {
	if (!sameOrder(use.probes, chain.local)) {
		return undefined
	}
	switch (chain.via.kind) {
		case "body":
			return { local: [], via: inBody }
		case "site":
			return chain.via.use === place ? { local: chain.via.chain, via: inBody } : undefined
	}
}

/**
 * The proof of the first of `sources`, row sources of `body`, whose every row comes through reads standing on `chain`
 * that `fits` admits; none where no source has one.
 */
const pathOf = (
	s: StatementFacts,
	body: Body,
	sources: ReadonlyArray<CoreSource>,
	chain: Chain,
	fits: (r: ReadFact, body: Body) => boolean
): RowPath | undefined => {
	for (const source of sources) {
		const path = sourcePath(s, body, source, chain, fits)
		if (path !== undefined) {
			return path
		}
	}
	return undefined
}

/**
 * One row source's proof: its read where it stands on `chain` and `fits` admits it, its core's proof, one proof for each
 * of its arms, or the proof along the rows of the instance its use reads.
 */
const sourcePath = (
	s: StatementFacts,
	body: Body,
	source: CoreSource,
	chain: Chain,
	fits: (r: ReadFact, body: Body) => boolean
): RowPath | undefined => {
	switch (source.kind) {
		case "read": {
			const r = body.reads[source.read]
			return r !== undefined &&
				chain.via.kind === "body" &&
				sameOrder(r.probes, chain.local) &&
				fits(r, body)
				? source
				: undefined
		}
		case "core": {
			const sources = body.cores[source.core]
			const path = sources === undefined ? undefined : pathOf(s, body, sources, chain, fits)
			return path === undefined ? undefined : { kind: "core", core: source.core, path }
		}
		case "union": {
			const arms = source.arms.flatMap((arm) => {
				const path = pathOf(s, body, arm, chain, fits)
				return path === undefined ? [] : [path]
			})
			return arms.length === source.arms.length && isNonEmpty(arms)
				? { kind: "union", arms }
				: undefined
		}
		case "use": {
			const use = body.uses[source.use]
			const instance = use === undefined ? undefined : s.ctes[use.cte]
			const next = use === undefined ? undefined : below(chain, source.use, use)
			const path =
				instance === undefined || next === undefined
					? undefined
					: pathOf(s, instance, instance.rows, next, fits)
			return path === undefined ? undefined : { kind: "use", use: source.use, path }
		}
	}
}

/**
 * Where a probe is judged: the body whose core the probe's rows are, that core, `top` where it stands in no core
 * (CorePlace), and the chain below that body the reads on its row path stand beneath (Chain).
 */
interface Judged {
	readonly body: Body
	readonly core: CorePlace
	readonly chain: Chain
}

/** The row path from a judged probe's core to positive reads of group `g` on its chain, none where it stands in no core
 * or no such path is. */
const rowPathOf = (
	s: StatementFacts,
	judged: Judged,
	g: string,
	group: GroupOfRead
): RowPath | undefined => {
	const sources = judged.core === "top" ? undefined : judged.body.cores[judged.core]
	return sources === undefined
		? undefined
		: pathOf(
				s,
				judged.body,
				sources,
				judged.chain,
				(r, body) => r.base === "positive" && group(r, body.reads) === g
			)
}

/**
 * Why one outside read beneath a probe leaves the probe a function of positive reads: the statement's positive read of
 * its sealed group beneath no probe at all (`positive`), for each write the probe gates a clause of what its rows are
 * joined with that reads that group alone, by its first read (`joins`, Joined), and the row path from the probe's core
 * to positive reads of it beneath the probe's own probes alone (`path`).
 */
interface Neutral {
	readonly positive: ReadAt
	readonly joins: ReadonlyArray<ReadAt>
	readonly path: RowPath
}

/**
 * What a statement's probes are judged against, read once: the first read of each group it reads positively beneath no
 * probe, at a site no probe stands above either (`positive`), and for each of its writes, by place, each group a clause
 * of what its rows are joined with reads alone, every read of it one some site reaches (joinedGroups, `joined`).
 */
interface Grounds {
	readonly positive: ReadonlyMap<string, ReadAt>
	readonly joined: ReadonlyArray<ReadonlyMap<string, ReadAt>>
	/** The text a read's group is named by (GroupOfRead), its rule set's. */
	readonly group: GroupOfRead
}

/**
 * The groups the clauses of what a write's or a fill's rows are joined with (Joined) join, each by its clause's first
 * read: a clause every alternative of which is a read `groupAt` names one group of, none where it names none.
 */
const joinedGroups = (
	w: Joined,
	groupAt: (at: ReadAt) => string | undefined
): ReadonlyMap<string, ReadAt> => {
	const first = new Map<string, ReadAt>()
	for (const clause of w.joined) {
		const [one] = clause
		const groups = clause.map((a) => (a.kind === "read" ? groupAt(a.at) : undefined))
		const [g] = groups
		if (one.kind === "read" && g !== undefined && groups.every((other) => other === g)) {
			first.getOrInsert(g, one.at)
		}
	}
	return first
}

/** The carriers the clauses of what a write's or a fill's rows are joined with (Joined) come through: a clause every
 * alternative of which is one carrier's rows. */
const joinedCarriers = (w: Joined): ReadonlySet<string> =>
	new Set(
		w.joined.flatMap((clause) => {
			const [one] = clause
			return one.kind === "carrier" &&
				clause.every((a) => a.kind === "carrier" && a.carrier === one.carrier)
				? [one.carrier]
				: []
		})
	)

/** The first of `reads` of each group, by place, each group named by `group`. */
const firstOfEach = (
	reads: ReadonlyArray<StatedRead>,
	group: GroupOfRead
): ReadonlyMap<string, ReadAt> => {
	const first = new Map<string, ReadAt>()
	for (const { at, read, body } of reads) {
		first.getOrInsert(group(read, body), at)
	}
	return first
}

/**
 * A statement's grounds (Grounds), over `reads`, its reads some site reaches (statementReads): the bodies a site
 * beneath no probe reaches are its own and each instance a use beneath no probe of such a body reads.
 */
const groundsOf = (
	s: StatementFacts,
	reads: ReadonlyArray<StatedRead>,
	group: GroupOfRead
): Grounds => {
	const bare = new Set<number>()
	const reach = (body: Body): void => {
		for (const use of body.uses) {
			const instance = s.ctes[use.cte]
			if (use.probes.length === 0 && instance !== undefined && !bare.has(use.cte)) {
				bare.add(use.cte)
				reach(instance)
			}
		}
	}
	reach(s)
	const reached = new TupleSet<readonly [BodyPlace, number]>()
	for (const { at } of reads) {
		reached.add([at.cte, at.read])
	}
	return {
		positive: firstOfEach(
			reads.filter(
				({ at, read }) =>
					(at.cte === "statement" || bare.has(at.cte)) &&
					read.probes.length === 0 &&
					read.mode === "positive"
			),
			group
		),
		joined: s.writes.map((w) =>
			joinedGroups(w, (at) => {
				const body = bodyAt(s, at.cte)
				const read = body?.reads[at.read]
				return body !== undefined && read !== undefined && reached.has([at.cte, at.read])
					? group(read, body.reads)
					: undefined
			})
		),
		group
	}
}

/** The proof an outside read of sealed group `g` beneath a probe gating `gates`, judged at `judged`, leaves it neutral,
 * none where a part of it is missing. */
const neutralBy = (
	s: StatementFacts,
	grounds: Grounds,
	gates: ReadonlyArray<number>,
	judged: Judged,
	g: string
): Neutral | undefined => {
	const positive = grounds.positive.get(g)
	const joins = gates.flatMap((k) => {
		const at = grounds.joined[k]?.get(g)
		return at === undefined ? [] : [at]
	})
	const path = rowPathOf(s, judged, g, grounds.group)
	return positive === undefined || joins.length < gates.length || path === undefined
		? undefined
		: { positive, joins, path }
}

/** The outside reads beneath a probe as its judgement reads them: whether one is unsealed, and the groups of the others. */
interface Beneath {
	readonly unsealed: boolean
	readonly groups: ReadonlySet<string>
}

/** A Beneath being gathered. */
interface Gathering {
	unsealed: boolean
	readonly groups: Set<string>
}

const gathering = (): Gathering => ({ unsealed: false, groups: new Set() })

/** `into` with every outside read `from` holds. */
const gather = (into: Gathering, from: Beneath): void => {
	into.unsealed ||= from.unsealed
	for (const g of from.groups) {
		into.groups.add(g)
	}
}

/** `into` with an outside read, sealed by `seal`, of the group named `group`. */
const gatherRead = (into: Gathering, group: string, seal: ReadSeal): void => {
	if (seal.kind === "unsealed" || seal.kind === "factless") {
		into.unsealed = true
	} else {
		into.groups.add(group)
	}
}

/**
 * A statement's reads as its probes' judgements read them, by body: the seal of every read of every body
 * (`seals`, its own body's first, then each instance's), and, for each body, the outside reads beneath each of its
 * probes, each read once under every probe it stands beneath, and every read of each instance a use beneath it reads.
 */
interface Sealed {
	readonly seals: (at: ReadAt) => ReadSeal | undefined
	readonly beneath: (cte: BodyPlace, probe: number) => Beneath
}

/** The outside reads beneath a probe that stands above none (Beneath). */
const noneBeneath: Beneath = Object.freeze({ unsealed: false, groups: new Set<string>() })

const sealedOf = (s: StatementFacts, sealOfRead: SealOfRead, group: GroupOfRead): Sealed => {
	const own = s.reads.map((read) => sealOfRead(read, s.reads))
	const ctes = s.ctes.map((instance) =>
		instance.reads.map((read) => sealOfRead(read, instance.reads))
	)
	const sealsOf = (cte: BodyPlace): ReadonlyArray<ReadSeal> | undefined =>
		cte === "statement" ? own : ctes[cte]
	const whole: Array<Beneath | undefined> = []
	const wholeOf = (cte: number): Beneath => {
		const known = whole[cte]
		if (known !== undefined) {
			return known
		}
		const into = gathering()
		const instance = s.ctes[cte]
		const seals = ctes[cte]
		if (instance !== undefined && seals !== undefined) {
			for (const [i, read] of instance.reads.entries()) {
				const seal = seals[i]
				if (seal !== undefined && outside(seal)) {
					gatherRead(into, group(read, instance.reads), seal)
				}
			}
			for (const use of instance.uses) {
				gather(into, wholeOf(use.cte))
			}
		}
		whole[cte] = into
		return into
	}
	const probed = new Map<BodyPlace, ReadonlyMap<number, Beneath>>()
	const probedOf = (cte: BodyPlace): ReadonlyMap<number, Beneath> => {
		const known = probed.get(cte)
		if (known !== undefined) {
			return known
		}
		const by = new Map<number, Gathering>()
		const at = (id: number): Gathering => {
			const held = by.get(id)
			if (held !== undefined) {
				return held
			}
			const made = gathering()
			by.set(id, made)
			return made
		}
		const body = bodyAt(s, cte)
		const seals = sealsOf(cte)
		if (body !== undefined && seals !== undefined) {
			for (const [i, read] of body.reads.entries()) {
				const seal = seals[i]
				if (seal !== undefined && outside(seal)) {
					for (const id of new Set(read.probes)) {
						gatherRead(at(id), group(read, body.reads), seal)
					}
				}
			}
			for (const use of body.uses) {
				for (const id of new Set(use.probes)) {
					gather(at(id), wholeOf(use.cte))
				}
			}
		}
		probed.set(cte, by)
		return by
	}
	return {
		seals: (place) => sealsOf(place.cte)?.[place.read],
		beneath: (cte, probe) => probedOf(cte).get(probe) ?? noneBeneath
	}
}

/**
 * A probe's judgement: `neutral`, a function of positive reads, with one proof per group of the outside reads beneath
 * it, where none of them is unsealed and each group has its proof (neutralBy); else `composes`, its reads keeping the
 * mode they compose.
 */
type Judgement =
	| { readonly kind: "neutral"; readonly proofs: ReadonlyArray<Neutral> }
	| { readonly kind: "composes" }

/** A probe that is no function of positive reads (Judgement `composes`). */
const composes: Judgement = Object.freeze({ kind: "composes" })

/** A probe's Judgement, gating `gates`, judged at `judged`, the outside reads beneath it `beneath`. */
const probeJudgement = (
	s: StatementFacts,
	grounds: Grounds,
	gates: ReadonlyArray<number>,
	judged: Judged,
	beneath: Beneath
): Judgement => {
	if (beneath.unsealed) {
		return composes
	}
	const proofs: Array<Neutral> = []
	for (const g of beneath.groups) {
		const proof = neutralBy(s, grounds, gates, judged, g)
		if (proof === undefined) {
			return composes
		}
		proofs.push(proof)
	}
	return { kind: "neutral", proofs }
}

/**
 * How a site reaches a body: whether every probe above the body on the way there is neutral (`neutral`); and the
 * judgement of each of the body's own probes there (`probes`, probeJudgement), its `site` probes judged in the core of
 * the use it reaches the body through.
 */
interface Reach {
	readonly neutral: boolean
	readonly probes: ReadonlyArray<Judgement>
}

/**
 * Every way some site reaches each body of a statement (Reach), by the body's instance, none for its own: its own body
 * once, beneath no probe, then each instance from each reach of each body that uses it, in an order that reaches every
 * body using an instance before the instance. A probe is a function of positive reads (neutral) where each outside read
 * beneath it is of a sealed group the statement also reads positively beneath no probe, every write it gates is joined
 * with that group, and every row of the core whose rows it filters or counts comes through a positive read of it
 * beneath no further probe (rowPathOf), a UNION's through one in each arm, so every row the probe touches passes through
 * the group. NEGATION's fallback: a rule's NOT EXISTS in another arm of the same write's UNION, or beside a UNION one of
 * whose arms, a recursive CTE's base or its recursion's own rows among them, never reads the group, gates rows the group
 * never reaches; and an ungrouped count, which yields a row over no input, is judged by the core its value lands in. A
 * sealed group is read whole or not at all at the statement's one snapshot, and a miss empties every write the probe
 * gates, so the probe's result reaches no write the positive read does not; a refusal it raises needs the group present.
 * Any other probe keeps the mode it composes, so a negation of a sealed point no positive read gates is still an absence
 * read. A probe of an instance is judged as each site's walk would find it: in its own core, alike at every site, or in
 * the core of the site that reads it (SiteCore `site`), once for each use.
 */
const reachesOf = (
	s: StatementFacts,
	grounds: Grounds,
	sealed: Sealed
): ReadonlyMap<BodyPlace, ReadonlyArray<Reach>> => {
	/** The judgement of each of `body`'s own probes, alike at every site; a `site` probe's is its use's, judged there
	 * (`enter`), and never read from here. */
	const own = (cte: BodyPlace, body: Body): ReadonlyArray<Judgement> =>
		body.probes.map((probe, id) =>
			probe.core === "site"
				? composes
				: probeJudgement(
						s,
						grounds,
						probe.gates,
						{ body, core: probe.core, chain: { local: probe.chain, via: inBody } },
						sealed.beneath(cte, id)
					)
		)
	const order: Array<number> = []
	const visited = new Set<number>()
	const visit = (body: Body): void => {
		for (const use of body.uses) {
			const instance = s.ctes[use.cte]
			if (instance === undefined || visited.has(use.cte)) {
				continue
			}
			visited.add(use.cte)
			visit(instance)
			order.push(use.cte)
		}
	}
	visit(s)
	const reaches = new Map<BodyPlace, Array<Reach>>([
		["statement", [{ neutral: true, probes: own("statement", s) }]]
	])
	const seen = new TupleSet<readonly [number, Body, number, boolean]>()
	const owned = new Map<number, ReadonlyArray<Judgement>>()
	const enter = (from: Body, fromReaches: ReadonlyArray<Reach>): void => {
		for (const [place, use] of from.uses.entries()) {
			const instance = s.ctes[use.cte]
			if (instance === undefined) {
				continue
			}
			for (const r of fromReaches) {
				const throughNeutral =
					r.neutral && use.probes.every((id) => r.probes[id]?.kind === "neutral")
				if (seen.has([use.cte, from, place, throughNeutral])) {
					continue
				}
				seen.add([use.cte, from, place, throughNeutral])
				const ownProbes = owned.getOrInsertComputed(use.cte, () => own(use.cte, instance))
				const probes = instance.probes.map((probe, id) =>
					probe.core === "site"
						? probeJudgement(
								s,
								grounds,
								probe.gates,
								{
									body: from,
									core: use.core,
									chain: {
										local: use.probes,
										via:
											probe.chain.length === 0
												? inBody
												: { kind: "site", use: place, chain: probe.chain }
									}
								},
								sealed.beneath(use.cte, id)
							)
						: (ownProbes[id] ?? composes)
				)
				const held = reaches.getOrInsertComputed(use.cte, () => [])
				held.push({ neutral: throughNeutral, probes })
			}
		}
	}
	enter(s, reaches.get("statement") ?? [])
	for (const cte of order.toReversed()) {
		const instance = s.ctes[cte]
		if (instance !== undefined) {
			enter(instance, reaches.get(cte) ?? [])
		}
	}
	return reaches
}

/**
 * A row a statement of a member fixed by its arbitration: the relation, the declared key it arbitrated (`key`), what
 * each of that key's fields is bound to (`bound`), and the statement.
 */
interface Fixed {
	readonly relation: string
	readonly key: ReadonlyArray<string>
	readonly bound: ReadonlyArray<FieldBinding>
	readonly statement: number
}

/**
 * Whether a committed arbitration at `key` of a relation whose facts are `facts` fixes the row there: every one of a
 * repeatable relation, whose insertion at a stored row is an exact repeat at every field it states or
 * refused, so each key it states holds the row it proposed; and a raced relation's at its race key alone, where the row it met may hold
 * other values at its other keys than the ones it proposed.
 */
const fixesAt = (facts: RelationFacts, key: ReadonlyArray<string>): boolean => {
	switch (facts.inserts.kind) {
		case "repeatable":
			return true
		case "race":
			return sameMembers(facts.inserts.key, key)
	}
}

/** The row of `fixed` a read reads: one fixed earlier in its member, of its relation, whose key fields it binds each to
 * what the arbitration bound it to, whatever else it binds; none where no such row is. */
const fixedFor = (
	fixed: ReadonlyArray<Fixed>,
	read: ReadFact,
	statement: number
): Fixed | undefined => {
	const group = callGroup(read)
	return group === undefined
		? undefined
		: fixed.find(
				(f) =>
					f.relation === read.relation &&
					f.statement < statement &&
					f.bound.every((b) =>
						group.bound.some((r) => r.field === b.field && sameBinding(r.by, b.by))
					)
			)
}

/**
 * Every read of a member some site reaches, each placed, sealed, and with each mode it takes: at each way a site
 * reaches it (reachesOf), its base mode where every probe above it there is neutral, else the mode it composes. A point
 * read of a row an earlier statement of the member fixed by the arbitration of its insert of the relation, each field
 * of the arbitrated key bound to what the arbitration bound it to, is arbitrated, whatever its mode and whatever else
 * it binds, since the row there is fixed and its other bindings only filter that row, where that insert proposes its
 * key for certain (facts.ts proposesItsKey), the call's values alone, and that statement and every one before it read
 * no outside read (outside): only the rows the call holds (ReadSeal `held`), arbitrations, and rows no call changes
 * under it (`unwritten`, `contained`), so the row at the key is the one its arbitration inserted or met whatever the
 * installation holds. An insert of the rows a read finds, held ones among them, or one a
 * probe gates may propose nothing, and the later read then meets another call's row (NEGATION's
 * claimStart, the publication case; an insert joined with a held row its unit holds none of). A raced relation's
 * arbitration fixes only the row at its race key (fixesAt). Reads come in the order statementReads finds them, each
 * read's modes in the order its reaches take them.
 */
const placementsOf = (
	rules: ReadRules,
	relations: ReadonlyMap<string, RelationFacts>,
	member: MemberFacts,
	visit: (statement: number, s: StatementFacts, placed: StatementPlacement) => void
): void => {
	const stated = member.statements.map((s) => ({ s, reads: statementReads(s) }))
	const fixed: Array<Fixed> = []
	for (const [statement, { s, reads }] of stated.entries()) {
		const seals = reads.map(({ read, body }) => ({ read, seal: rules.seal(read, body) }))
		if (seals.some(({ seal }) => outside(seal))) {
			break
		}
		for (const { read, seal } of seals) {
			const group = callGroup(read)
			const facts = relations.get(read.relation)
			if (
				arbitrating(read.mode) &&
				seal.kind === "arbiter" &&
				s.writes.some((w, place) => w.relation === read.relation && proposesItsKey(s, place)) &&
				group?.rows === "one" &&
				facts !== undefined &&
				fixesAt(facts, seal.key)
			) {
				fixed.push({
					relation: read.relation,
					key: seal.key,
					bound: group.bound.filter((b) => seal.key.includes(b.field)),
					statement
				})
			}
		}
	}
	for (const [statement, { s, reads }] of stated.entries()) {
		const sealed = sealedOf(
			s,
			(read, body): ReadSeal => {
				const seal = rules.seal(read, body)
				const by = seal.kind === "point" ? fixedFor(fixed, read, statement) : undefined
				return by === undefined ? seal : { kind: "arbitrated", key: by.key }
			},
			rules.group
		)
		const reaches = reachesOf(s, groundsOf(s, reads, rules.group), sealed)
		visit(statement, s, {
			reads,
			seal: (at) => sealed.seals(at),
			modes: (at, read) =>
				new Set(
					(reaches.get(at.cte) ?? []).map((r) =>
						r.neutral && read.probes.every((id) => r.probes[id]?.kind === "neutral")
							? read.base
							: read.mode
					)
				),
			query: (cte) => s.ctes[cte]?.query
		})
	}
}

/**
 * One statement as readsOf places it: every read some site reaches, in statementReads' order, each read's seal at its
 * place, each mode it takes at the instance that reads it (reachesOf), and the query CTE an instance walks.
 */
interface StatementPlacement {
	readonly reads: ReadonlyArray<StatedRead>
	readonly seal: (at: ReadAt) => ReadSeal | undefined
	readonly modes: (at: ReadAt, read: ReadFact) => ReadonlySet<ReadFact["mode"]>
	readonly query: (cte: number) => number | undefined
}

/**
 * A member's reads as the conditions read them (MemberView): each read placed once for every mode it takes, the instances
 * of one query at one place reading one read, one read fact alike (its canonical text), one read of the statement
 * (PlacedRead), its seal its read's at its statement (sealOf, fixedFor), in the order statementReads finds them; and, for each write of each statement, what condition 5b reads of
 * the reads that feed it (Fed), taken at the instances its rows come through.
 */
export interface MemberReads {
	readonly placed: ReadonlyArray<PlacedRead>
	readonly fed: ReadonlyArray<ReadonlyArray<Fed>>
	/** For each fill of each statement (StatementFacts `fills`), its carrier and what its rows are joined with (Fed). */
	readonly filled: ReadonlyArray<ReadonlyArray<{ readonly carrier: string; readonly fed: Fed }>>
}

/**
 * What condition 5b reads of what one write's or one fill's rows are positively joined with (Joined), each read at the
 * instance it is read at: the groups a clause of it reads alone (groupOf, joinedGroups), and the carriers a clause of
 * it comes through alone (joinedCarriers). A row the call holds (ReadSeal `held`), a unit's at a key it borrows or a
 * series' it holds, may have been committed before the call, so a row joined with it tells nothing of what the call's
 * earlier statements found.
 */
export interface Fed {
	readonly joined: ReadonlySet<string>
	readonly carriers: ReadonlySet<string>
}

/** A read placed (PlacedRead): one for each read of a statement, mode and seal the conditions read (readsOf). */
const placedRead = (
	statement: number,
	at: ReadAt,
	read: ReadFact,
	seal: ReadSeal,
	mode: ReadFact["mode"]
): PlacedRead => ({ statement, at, read, seal, mode })

/**
 * A member's reads placed and moded under `rules`, each read's seal and group among some installation's roles (readsOf's
 * under certification's, analysis/isolation/borrows.ts's under the borrow rules), the relations' facts `relations`
 * deciding which arbitrations fix their rows (fixesAt): every read some site reaches, each mode it takes, and what
 * each write's rows are joined with (MemberReads).
 */
export const readsUnder = (
	rules: ReadRules,
	relations: ReadonlyMap<string, RelationFacts>,
	member: MemberFacts
): MemberReads => {
	const placed: Array<PlacedRead> = []
	const fed: Array<ReadonlyArray<Fed>> = []
	const filled: Array<ReadonlyArray<{ readonly carrier: string; readonly fed: Fed }>> = []
	/** Each read fact's canonical text, written once for every instance that holds it (readKey). */
	const texts = new Map<ReadFact, string>()
	const readKey = (read: ReadFact): string =>
		texts.getOrInsertComputed(read, () => canonicalTextOf(read))
	placementsOf(rules, relations, member, (statement, s, at) => {
		const seen = new TupleSet<readonly [number | undefined, number, string, ReadFact["mode"]]>()
		for (const { at: place, read } of at.reads) {
			const seal = at.seal(place)
			if (seal === undefined) {
				continue
			}
			for (const mode of at.modes(place, read)) {
				if (place.cte !== "statement") {
					const key = [at.query(place.cte), place.read, readKey(read), mode] as const
					if (seen.has(key)) {
						continue
					}
					seen.add(key)
				}
				placed.push(placedRead(statement, place, read, seal, mode))
			}
		}
		const fedOf = (w: Joined): Fed => ({
			joined: new Set(
				joinedGroups(w, (place) => {
					const body = bodyAt(s, place.cte)
					const read = body?.reads[place.read]
					return body !== undefined &&
						read !== undefined &&
						at.seal(place) !== undefined &&
						at.modes(place, read).size > 0
						? rules.group(read, body.reads)
						: undefined
				}).keys()
			),
			carriers: joinedCarriers(w)
		})
		fed.push(s.writes.map(fedOf))
		filled.push(s.fills.map((f) => ({ carrier: f.carrier, fed: fedOf(f) })))
	})
	return { placed, fed, filled }
}

/**
 * Whether a write of `relation` that makes `made` of its rows breaks witness `w`, firing the probe that reads it: it
 * makes a row present where the relation stands among the witness's `rows` or `present`, or absent where it stands
 * among its `absent`.
 */
export const breaksAt = (made: ReadonlySet<Made>, w: Witness, relation: string): boolean =>
	(made.has("present") &&
		(w.rows.some((o) => o.relation === relation) ||
			w.present.some((o) => o.relation === relation))) ||
	(made.has("absent") && w.absent.some((o) => o.relation === relation))
