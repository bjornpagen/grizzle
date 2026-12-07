import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { CheckedEntry, CheckedSchema, ClaimsMembership } from "#compiler/analysis/schema.ts"
import { unwrap } from "#compiler/core/canonical.ts"
import type { EntryName, LawId } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { RoleGrants } from "#compiler/core/privilege.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import type { EvidenceCatalog } from "#compiler/ir/evidence.ts"
import { fieldReads, type ScalarExpr } from "#compiler/ir/expr.ts"
import { fieldNames, generationOf, type LawField, type RelationInfo } from "#compiler/ir/law.ts"
import { always } from "#compiler/ir/needs.ts"
import { witnessFields } from "#compiler/laws/model/uniques.ts"
import type { Cte, EmittedSql, Expr, FunctionName, Select } from "#compiler/sql/ast.ts"
import type { WorldBinding } from "#compiler/sql/bind.ts"
import {
	and,
	cast,
	col,
	cteRef,
	lit,
	not,
	notExists,
	provedSelect,
	qualifiedCall,
	simpleSelect,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { internal } from "#compiler/sql/naming.ts"
import { carrierStash, stashesOf, type WriteCarrier } from "#compiler/write/carriers/carriers.ts"
import { fieldColumns } from "#compiler/write/defined.ts"
import { renderFilter } from "#compiler/write/entry/render.ts"
import type { WrittenRelation } from "#compiler/write/frontend/compile.ts"
import { inputNeeds, readInputFields, type WriteInput } from "#compiler/write/insert/input.ts"
import {
	buildStatement,
	type CarrierResult,
	type EntryCheckResult,
	ownBuild,
	requestedValue,
	type WriteContext,
	type WriteStatement,
	writeValue,
	type StatementWriting
} from "#compiler/write/insert/statement.ts"
import { type OutsideProbe, probeParams } from "#compiler/write/insert/unique.ts"
import {
	outsideDetail,
	type RefusalArm,
	refusalCall,
	refusalGuard,
	refusalRank
} from "#compiler/write/refusal.ts"

/** The role's names a check reads (`WorldNames`, which the program layer passes as data): the filter
 * function of each writable entry, by the entry's name and its arguments' types; and each probe of an entry
 * (insert/unique.ts OutsideProbe), by the entry's name, the probe, whose identity names it (insert/unique.ts
 * probeIdentity), and the types of its parameters (insert/unique.ts probeParams), true where a fact of the target
 * outside the entry conflicts with them at the probe's object. */
export interface CheckNames {
	readonly filterFunction: (entry: string, args: ReadonlyArray<TypeRef>) => FunctionName
	readonly probe: (entry: string, probe: OutsideProbe, args: ReadonlyArray<TypeRef>) => FunctionName
}

/** What a write compiles as: reality, whose writes check nothing, or a role, whose names name the filter functions its
 * query entries' checks call, whose grants the columns it may update (physical/ddl/roles.ts roleUpdates), which an
 * UPDATE's anchor is among (laws/model/generation.ts Updater), and which every UPDATE and DELETE its program runs is
 * held to, column by column (write/program/insert-only.ts). */
export type WriteWorld =
	| { readonly kind: "reality" }
	| {
			readonly kind: "role"
			readonly names: CheckNames
			/** Its grants on each relation's table (core/privilege.ts RoleGrants), every statement it is served bound
			 * under them (sql/emit.ts Emitting `served`). */
			readonly grants: RoleGrants
			readonly updates: (relation: string, column: string) => boolean
			/** Its world views as the binding reads them (sql/bind.ts WorldBinding), which its statements' reads of them
			 * are bound by. */
			readonly views: ReadonlyArray<WorldBinding>
	  }

/** What a check reads of a requested fact for one probe, and what it refuses: the fields the probe's arguments are,
 * each once, in its argument order, and its function at their types; the law a fact outside the entry conflicting
 * there breaks; and the fields the refusal's witness names, the object's compared fields and its range. */
interface ProbeCall {
	readonly args: ReadonlyArray<LawField>
	readonly fn: (argTypes: ReadonlyArray<TypeRef>) => FunctionName
	readonly law: LawId
	readonly witness: ReadonlyArray<LawField>
}

const probeCall = (world: CheckNames, entry: string, probe: OutsideProbe): ProbeCall => ({
	args: probeParams(probe),
	fn: (argTypes) => world.probe(entry, probe, argTypes),
	law: probe.object.law,
	witness: witnessFields(probe.object)
})

/** The fields of `relation` a generation expression reads, in declared field order. */
const generatedFrom = (relation: RelationInfo, expr: ScalarExpr): ReadonlyArray<LawField> => {
	const reads = new Set(fieldReads([expr]))
	return relation.fields.filter((f) => reads.has(f.name))
}

/** What a check refuses: an addition's facts outside the entry's membership, or conflicting at a unique object with a
 * fact outside the entry; a write's facts outside the units the role's claims bind, whole or through a query entry, by
 * the relation's claims membership (`claimed`, analysis/schema.ts CheckedSchema claimsMembership); or any fact of an
 * addition the Db's claims leave outside the world. */
export type EntryCheck =
	| {
			readonly kind: "membership"
			readonly entry: CheckedEntry
			readonly relation: WrittenRelation
			/** The unique objects of the relation the check probes: every probe the role installs (insert/unique.ts
			 * RelationUniques.probes), at every declared key and every object no declared key subsumes. */
			readonly probes: ReadonlyArray<OutsideProbe>
			/** The base the entry's filter reads, checked, with the catalog its membership is lowered against, and the
			 * role's names, whose filter function the check calls when the filter reads another relation, and whose key
			 * and unique probes it calls. */
			readonly base: CheckedSchema
			readonly catalog: EvidenceCatalog
			readonly world: CheckNames
	  }
	| {
			readonly kind: "claimed"
			readonly membership: ClaimsMembership
			/** The name its outsideWorld refusal names: the query entry the role writes the relation through, or the
			 * relation's own (write/frontend/compile.ts ClaimsCheck). */
			readonly entry: EntryName
			readonly relation: WrittenRelation
			/** The base the membership's owner reads, checked, with the catalog it is lowered against. */
			readonly base: CheckedSchema
			readonly catalog: EvidenceCatalog
	  }
	| { readonly kind: "outside"; readonly entry: EntryName }

const entryOf = (check: EntryCheck): EntryName => {
	switch (check.kind) {
		case "outside":
		case "claimed":
			return check.entry
		case "membership":
			return check.entry.entry
	}
}

/** A condition of a check's membership (membershipOf): true exactly where the row whose fields `holds` is given meets
 * it, reading the row's `fields`, each once; none where it reads none of them, as a filter of the row's context alone
 * reads none: such a condition is one value at every row of an input, so every row of the input meets it wherever one
 * does (buildEntryAdmission). */
interface Condition {
	readonly fields: ReadonlyArray<LawField>
	readonly holds: (value: (field: LawField) => Expr) => Expr
}

/** The conditions a check's membership is the conjunction of, a row inside the check exactly where it meets each (see
 * `buildEntryCheck`): a claims membership's filter inline, over the relations the role reads (its lowering's names),
 * the owner's among them, which the role holds whole (schema/own.ts ownRole), over the fields its claims filter reads
 * (analysis/schema.ts ClaimsMembership `fields`); an entry's filter, the row policy's own predicate, or the role's filter
 * function where the filter reads another relation, over the fields it reads; none for an entry whose filter is none,
 * every row of its relation inside it (schema/entry.ts EntryFilter). */
const membershipOf = (w: WriteContext, check: ActionEntryCheck): ReadonlyArray<Condition> => {
	switch (check.kind) {
		case "claimed": {
			const { membership } = check
			return [
				{
					fields: membership.fields,
					holds: (value) =>
						unwrap(
							renderFilter(
								membership.filter,
								membership.fields,
								`claims ${membership.target.name}`,
								{
									schema: check.base,
									names: w.cx.options.names,
									catalog: check.catalog,
									row: value,
									composing: w.cx.supply
								}
							)
						)
				}
			]
		}
		case "membership": {
			const { entry } = check
			const filter = entry.filter
			switch (filter.kind) {
				case "none":
					return []
				case "query": {
					const { fields } = filter
					const fn = check.world.filterFunction(
						entry.entry,
						fields.map((f) => w.cx.baseTypeRef(f.type))
					)
					return [
						{
							fields,
							holds: filter.readsOther
								? (value) =>
										qualifiedCall(
											{ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "STABLE" },
											fields.map((f) => cast(value(f), w.cx.baseTypeRef(f.type)))
										)
								: (value) =>
										unwrap(
											renderFilter(filter.query, fields, `write ${entry.entry}`, {
												schema: check.base,
												names: w.names,
												catalog: check.catalog,
												row: value,
												composing: w.cx.supply
											})
										)
						}
					]
				}
			}
		}
	}
}

/** How a statement reads each field of an input (insert/input.ts readInputFields). */
type InputRead = ReturnType<typeof readInputFields>["read"]

/** The value at a field of the row `read` reads, at its base type, as a check judges it: one the row states as it reads,
 * and a generated one at its generation expression over the fields it is generated from, each cast into its domain as
 * the write writes it (insert/statement.ts requestedValue), the value PostgreSQL stores. */
const checkedValue =
	(w: StatementWriting<EmittedSql>, relation: WrittenRelation, read: InputRead) =>
	(f: LawField): Expr => {
		const written = (g: LawField): Expr => {
			const r = read(g.name)
			return writeValue(w, r.value, r.type, g.type)
		}
		const generation = generationOf(f)
		return cast(
			generation !== undefined
				? requestedValue(w, relation, generatedFrom(relation, generation), written)(f)
				: read(f.name).value,
			w.cx.baseTypeRef(f.type)
		)
	}

/** The check of `input`, an addition's facts (see `buildEntryCheck`).
 *
 * A query entry's checks of the facts its additions write, each raised inside one statement of the write's flight.
 *
 * A write into a role's query entry is DML on its target T under row security, whose policy holds exactly the entry's
 * rows. grizzle's own path never trips that policy, nor meets a fact the role cannot see:
 * before an addition writes, one statement reads the facts it is about to write, its fill's rows,
 * and judges each twice:
 *
 * - its membership in the entry: the policy's own predicate (render.ts `renderMembership`), or, when that reads another
 *   relation, the role's filter function over the row's filter fields, which runs as the owner, since the role reads
 *   no base relation but T; nothing for an entry whose filter is none, every row of T inside it;
 * - for every unique object of T the row's statement meets (insert/unique.ts RelationUniques.probes), whether a fact
 *   of T outside the entry conflicts with the row there: for each key, the primary key and each candidate key, whether such a fact holds the
 *   row's key, through the role's key probe of that key; for each object no key subsumes, such as a key over a
 *   selected side, whether such a fact occupies it at the row's values, through the role's unique probe of
 *   it. Each probe runs as the owner and answers that alone. A generated field an object reads is the
 *   field's generation expression over the row's fields, cast into their domains as the addition writes them, the
 *   value PostgreSQL stores; a row whose fields its domains refuse is refused there, on their law, before its
 *   membership is judged, which the README leaves unpromised for a row both outside the entry and breaking a rule.
 *
 * The verdicts are refusal arms over the rows, raised through the refusal function: a fact outside
 * the entry first, as the entry's `outside-world` refusal, which names the entry and carries no value; then a conflict
 * with a fact outside, on that object's law, the row's submitted values at the object's compared fields and range as its
 * DETAIL, the least first, in T's terms, which the adapter names in the entry's. The probe answers no more than the
 * collision itself reveals, and the witness carries only the role's own submitted values.
 *
 *   WITH "rv"(...) AS MATERIALIZED (SELECT <the values of the fields its keys and membership read>,
 *                                          <probe>(<values>) AS "held", ...
 *                                   FROM <the addition's input>),
 *        "rw"(...) AS (SELECT 6, '42Z01', '<entry>', 'o["<entry>"]' FROM "rv" WHERE NOT <membership over "rv">
 *                      UNION ALL SELECT 7, '23000', '<object's law>', <key DETAIL> FROM "rv" WHERE "held" ...
 *                      ORDER BY 1, 4 LIMIT 1)
 *   SELECT 'true' FROM "rv" WHERE NOT EXISTS (SELECT 1 FROM "rw" WHERE "s"."__refuse"(...)) LIMIT 1
 *
 * Each condition of the membership (`membershipOf`) is an outside arm's condition, never a value of the verdicts: a read
 * under a value reaches its statement either way (program/isolation/extract.ts), while under the arm's NOT and the
 * guard's NOT EXISTS each read the membership finds reaches it positive, as the writes that run where the check refuses
 * nothing read it, which the borrow rules judge (analysis/isolation/borrows.ts lastDecision). A membership of no
 * condition has no outside arm: its check refuses only at its probes.
 *
 * The check runs right before the addition's statement or, in a stratum that admits, right before its admission, which
 * is hoisted to an earlier addition's turn only where no other statement of the stratum changes a relation the check
 * reads (schedule/plan.ts sequentialSteps); the front end refuses a filter that reads another relation its stratum
 * writes. So the membership it judges is the one its statement meets; a hidden fact is never written through the
 * entry, so neither is a probe's answer. A row the statement then inserts meets no fact outside the entry
 * in the transaction's snapshot at any unique object: a unique violation the server still raises there is a fact a
 * concurrent transaction committed, an unseen occupant the call run again reads (insert/unique.ts buildProbe), and a
 * 42501 is no outcome of the write but its failure, but for one: a fact another transaction committed at a key the
 * addition proposes after the check's snapshot, which the arbiter's DO SELECT reaches and row security refuses the
 * role. The adapter sends the write again in a transaction that ends in ROLLBACK, where this check reads the fact and
 * refuses the key's law, the refusal the two writes run one after the other give (packages/grizzle/src/adapter/outcomes
 * hiddenOccupantAt). So the statement each probe stands before decides its answer again by its arbitration, and the
 * borrow rules read the probe as that arbitration (program/isolation/extract.ts CallReads `nothing`).
 *
 * An addition into an entry whose fixed fields read a context the Db holds no fact of has every fact outside the world
 * (frontend OutsideWrite): its check refuses any row of its source, with no membership to evaluate, at the start of its
 * stratum. */
export const buildEntryCheck = (
	w: StatementWriting<EmittedSql>,
	input: WriteInput,
	check: EntryCheck
): WriteStatement<EntryCheckResult> => {
	const entry = entryOf(check)
	const at = `precheck ${entry}`
	const needs = inputNeeds(input)
	if (check.kind === "outside") {
		return buildStatement(w, ownBuild, (supply) => {
			const { from } = readInputFields(w, input, at)
			const refuse = refusalCall(
				w.names.schema,
				sqlstates.grizzleOutsideWorld,
				entry,
				outsideDetail(entry)
			)
			const output = supply.column({ kind: "internal", purpose: "outside-world refusal" })
			return {
				ast: {
					...provedSelect(
						"oneRow",
						[targetAs(cast(refuse, types.text), output)],
						[from],
						undefined
					),
					limit: lit.int(1, types.integer)
				},
				role: "probe",
				result: { kind: "entryCheck", entry },
				needs
			}
		})
	}
	const { relation } = check
	const calls =
		check.kind === "membership"
			? check.probes.map((probe) => probeCall(check.world, check.entry.entry, probe))
			: []
	const conditions = membershipOf(w, check)
	/** The fields a refusal's witness names and the membership's conditions read, each a column of the verdicts. */
	const fields = [
		...new Set([...calls.flatMap((c) => c.witness), ...conditions.flatMap((c) => c.fields)])
	]
	return buildStatement(w, ownBuild, (supply) => {
		const { from, read } = readInputFields(w, input, at)
		const baseType = (f: LawField): TypeRef => w.cx.baseTypeRef(f.type)
		const typed = checkedValue(w, relation, read)
		const rv = supply.relation(internal("verdicts"))
		const columns = fieldColumns(fields, (f) => supply.column(internal(`field ${f.name}`)))
		const held = calls.map((call) => ({
			call,
			column: supply.column(internal(`held ${fieldNames(call.args).join(", ")}`))
		}))
		const verdicts: Cte = {
			name: rv,
			materialized: "MATERIALIZED",
			query: simpleSelect(
				[
					...fields.map((f) => targetAs(typed(f), columns.of(f))),
					...held.map(({ call, column }) => {
						const fn = call.fn(call.args.map(baseType))
						return targetAs(
							qualifiedCall(
								{ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "STABLE" },
								call.args.map(typed)
							),
							column
						)
					})
				],
				[from],
				undefined
			)
		}
		const arms = [
			...conditions.map((c): RefusalArm => ({
				rank: refusalRank.outside,
				when: not(c.holds((f) => col(rv, columns.of(f)))),
				refusal: { kind: "outside", entry }
			})),
			...held.map(({ call, column }): RefusalArm => ({
				rank: refusalRank.heldOutside,
				when: col(rv, column),
				refusal: {
					kind: "law",
					law: call.law,
					relation: relation.name,
					key: call.witness.map((f) => ({
						field: f.name,
						expr: col(rv, columns.of(f)),
						type: f.type
					}))
				}
			}))
		]
		const guarded = refusalGuard({
			supply,
			schema: w.names.schema,
			verdicts: rv,
			arms: isNonEmpty(arms)
				? arms
				: defect(
						`a precheck of ${entry} that refuses nothing: a claims check refuses outside its filter, and a membership check probes its primary key`
					)
		})
		const output = supply.column(internal("checked"))
		return {
			ast: {
				...provedSelect(
					"oneRow",
					[targetAs(lit.text("true", types.text), output)],
					[cteRef(rv)],
					guarded.guard()
				),
				limit: lit.int(1, types.integer),
				with: { ctes: [verdicts, guarded.cte], recursive: false }
			},
			role: "probe",
			result: { kind: "entryCheck", entry },
			needs
		}
	})
}

/** A check of an action's facts, as a put's admission judges them: every entry check but an outside one, which refuses
 * its every fact. */
export type ActionEntryCheck = Exclude<EntryCheck, { readonly kind: "outside" }>

/** An action a stratum's admission admits (write/schedule/plan.ts PlanStep `admit`): the relation it writes, its input,
 * its checks, none for a write held to nothing, and the carrier its admitted facts fill, which each of its writes reads
 * in its input's place. */
export interface AdmittedFacts {
	readonly relation: WrittenRelation
	readonly input: WriteInput
	readonly checks: ReadonlyArray<ActionEntryCheck>
	readonly carrier: WriteCarrier
}

/**
 * An admission of a stratum where a put writes in several statements (write/schedule/plan.ts PlanStep `admit`), after
 * the prechecks of every action it admits (`buildEntryCheck`), and before every write of them: of each action of
 * `admitted`, the facts its input holds inside every check of its own, filled into its carrier where every admitted
 * action's facts are inside every check of that action, its own among them, which each write of the action reads in its
 * input's place.
 *
 *   SELECT pg_catalog.set_config('grizzle.__carrier_<k>_c1', COALESCE(pg_catalog.array_agg("r1"."c1"::...), ...)::text,
 *            true), ...
 *   FROM (SELECT <each fact's fields as the input states them> FROM <the action's input>
 *         WHERE <membership> AND ...
 *           AND NOT EXISTS (SELECT 1 FROM <an action's input> WHERE NOT (<membership> AND ...)) AND ...) AS "r1"(...)
 *
 * one action's fill alone, or each action's crossed (carriers.ts stashesOf). Each check's membership is its precheck's
 * (`membershipOf`), over the same values, and stands in the fill's WHERE, so the fill is joined with every row it reads
 * to judge one, the entry's filter's and the claims owner's alike (analysis/isolation/facts.ts Joined). Beside them, for
 * each admitted action with a check, the universal over its input, `NOT EXISTS (SELECT FROM <input> y WHERE NOT
 * member(y))`: its read of each membership is under two negations, so positive and joined with the fill
 * (program/isolation/extract.ts joinedOf), and where it finds a fact of that input outside, the universal is false and
 * the fill makes nothing. So every carrier the admission fills is joined with every membership it reads, its own and
 * every other action's, and every write after it reads its facts through one of them, as the gate asks of a write
 * after a statement that first reads a fact (analysis/isolation/borrows.ts gateFaults): an action of no check of its
 * own, or whose single write was prechecked alone, written after a put's admission read a fact, is admitted with it
 * rather than read from a carrier filled before any fact was read (`early`). An action whose checks have no condition
 * (`membershipOf`), every check of it an entry whose filter is none, has no universal; and the universal over an
 * action's own input in its own fill is left out where no condition of its own reads a field of the row: such a
 * condition is one value at every row, so where the fill's WHERE holds of one row it holds of every row, and the
 * universal holds. A stratum of one admitted action of such checks fills exactly what it filled before; one of a
 * membership of the row gains its own universal.
 *
 * It refuses nothing, and drops no fact: the prechecks refused every fact outside a check, and a fact they found inside
 * the fill finds inside again, which the borrow rules prove of every flight generate accepts, this builder assuming
 * nothing; so every universal holds. The fill and each precheck stand before the put's writes and decide whether they
 * run and over what, so each read they make is judged as a write's is (analysis/isolation/borrows.ts lastDecision), and
 * the flight's borrows lead every statement that reads a stored row, its prechecks among them (write/program/compile.ts
 * borrowsLead). So a read of a unit's rows is held at a key the call borrowed before its first precheck, or sealed, or
 * refused (core/certificate.ts BorrowFault `key`); and outside every unit no role updates or deletes a row
 * (schema/own.ts refuses `mutable` there), so a read is served only of an immutable fact, a whole key's row, which a
 * committed row keeps (borrows.ts immutableFact), or under its relation's rows lock, borrowed before its first precheck
 * at the group it reads, which every insert of the relation there borrows exclusively (borrows.ts groupPlaces), an
 * absence or a count among them; any other read of rows a role inserts is refused (`absence`). put-admission.test.ts
 * states it over a flag of a unit read at none of its keys: a put's precheck, the first statement to read it, is
 * refused `key`, a single write's alike, and an admission after it too, and its kills of `lastDecision` and of the
 * `key` fault survive nowhere; and over the visit's absence and its count at its whole key, each held under the visit's
 * rows lock. Each fact is filled as the input holds it, the carrier of the input's every column, its family part among
 * them (insert/input.ts heldColumns), so each write after it reads the very values it would read of the input and casts
 * them where it would.
 *
 * Each carrier is filled in every call, since every write of its action reads it: a slot of no fact fills it empty.
 */
export const buildEntryAdmission = (
	w: StatementWriting<EmittedSql>,
	admitted: NonEmptyReadonlyArray<AdmittedFacts>
): WriteStatement<CarrierResult> => {
	for (const a of admitted) {
		if (a.checks.some((c) => c.relation !== a.relation)) {
			defect(`an admission of ${a.relation.name} whose checks check another write`)
		}
	}
	/** What an input read of `a` is labelled: the entry its first check names, else its relation. */
	const labelOf = (a: AdmittedFacts): string => {
		const [first] = a.checks
		return first === undefined ? a.relation.name : entryOf(first)
	}
	return buildStatement(w, ownBuild, (supply) => {
		const origin = internal("admission fill")
		/** Whether no fact of the input of `a` fails one of `conditions`, the conditions of its checks. */
		const universal = (a: AdmittedFacts, conditions: NonEmptyReadonlyArray<Condition>): Expr => {
			const { from, read } = readInputFields(w, a.input, `admission of every ${labelOf(a)}`)
			const typed = checkedValue(w, a.relation, read)
			return notExists(
				simpleSelect(
					[target(lit.int(1, types.integer))],
					[from],
					not(and(mapNonEmpty(conditions, (c) => c.holds(typed))))
				)
			)
		}
		const stash = (a: AdmittedFacts): Select => {
			const { from, read } = readInputFields(w, a.input, `admission ${labelOf(a)}`)
			const targets = a.carrier.heading.map((c) => target(read(c.name).value))
			const typed = checkedValue(w, a.relation, read)
			const own = a.checks.flatMap((check) => membershipOf(w, check).map((c) => c.holds(typed)))
			const universals = admitted.flatMap((b) => {
				const conditions = b.checks.flatMap((check) => membershipOf(w, check))
				return !isNonEmpty(conditions) ||
					(b === a && conditions.every((c) => !isNonEmpty(c.fields)))
					? []
					: [universal(b, conditions)]
			})
			const where = [...own, ...universals]
			return carrierStash(
				a.carrier,
				simpleSelect(targets, [from], isNonEmpty(where) ? and(where) : undefined),
				{
					alias: supply.relation(origin),
					columns: a.carrier.heading.map(() => supply.column(origin))
				}
			)
		}
		return {
			ast: stashesOf(supply, origin, admitted, stash),
			role: "carrier",
			result: { kind: "carrier", carriers: mapNonEmpty(admitted, (a) => a.carrier.name) },
			needs: always
		}
	})
}
