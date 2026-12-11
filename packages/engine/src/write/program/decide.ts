import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { PatternSource } from "@bjornpagen/grizzle-text/regex/parse"
import { domainLaw } from "#compiler/analysis/theory/description.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import { type ExprTable, predicateTable } from "#compiler/ir/expr.ts"
import { type Family, isSequence } from "#compiler/ir/family.ts"
import {
	type FillAt,
	type FillColumn,
	type FillOrder,
	type FillPosition,
	type FillRule,
	foldBefores,
	foldStep,
	groupWritten,
	layoutKey
} from "#compiler/ir/fill.ts"
import {
	type ColumnKey,
	columnKey,
	fieldColumnKey,
	type FamilyKey,
	familyKey,
	relationKeys,
	type RelationInfo,
	type TheoryTable
} from "#compiler/ir/law.ts"
import { type ScalarType, rangeOf } from "#compiler/ir/scalar.ts"
import { type StratumAt, strataAt } from "#compiler/ir/stratum.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { witnessFields } from "#compiler/laws/model/uniques.ts"
import { recordedLaw } from "#compiler/runtime/law-entry.ts"
import type {
	Binding,
	ComputedFields,
	CountedFamily,
	CountingStratum,
	JudgedRelation,
	ArrayMemberAt,
	NestedAt,
	OwnedColumn
} from "#compiler/runtime/write/binding.ts"
import type {
	Evaluation,
	FillColumnData,
	FillFamily,
	FillLayoutData,
	FillRelation,
	FillRuleData,
	HostFill
} from "#compiler/runtime/write/fill.ts"
import type { GroupData, InputData, SlotData } from "#compiler/runtime/write/normalize.ts"
import {
	type CheckTest,
	judgedGeneration,
	type LawCheckData,
	type WitnessAction,
	type WitnessData,
	type WitnessField,
	type WitnessTable,
	type WitnessUnique
} from "#compiler/runtime/write/witness.ts"
import { tablePatterns, typePatterns } from "#compiler/scalar/regex/patterns.ts"
import { derivedStatement } from "#compiler/schema/declared-entries.ts"
import { headingData, nestedLayoutData, nestingData } from "#compiler/write/family/nesting.ts"
import { endColumns, laidLayout, rowLayout } from "#compiler/write/family/statements.ts"
import {
	type EnumeratedInput,
	type MemberSlot,
	type SlotGroup,
	stratumLayouts,
	type WriteFrontend,
	type WrittenRelation
} from "#compiler/write/frontend/compile.ts"
import { factHeading } from "#compiler/write/insert/statement.ts"

/** Whether a stratum writes its family members' rows, by its additions and removals (write/family/additions.ts,
 * removals.ts), beside a unit delete or with none. */
const familyWrittenInFlight = (frontend: WriteFrontend, stratum: StratumAt): boolean =>
	defined(frontend.ir.strata[stratum], "a stratum").family.some(
		({ node }) => node.kind === "additions" || node.kind === "removals"
	)

/**
 * Each stratum written in the call's flight (`familyWrittenInFlight`) as its family statements count owners
 * (binding.ts CountingStratum): the columns each counted family whose members it appends draws on its owner's rows, its
 * count, its ends and each generated field over one (ir/fill.ts groupWritten), by the owner's name.
 */
const countingStrata = (frontend: WriteFrontend): ReadonlyArray<CountingStratum> =>
	strataAt(frontend.ir.strata).flatMap(([stratum]): ReadonlyArray<CountingStratum> => {
		if (!familyWrittenInFlight(frontend, stratum)) {
			return []
		}
		const scanned = frontend.counted.get(stratum) ?? new Set()
		const columns = new Map<StoredRelationName, Set<ColumnKey>>()
		for (const f of frontend.laws.families) {
			if (scanned.has(familyKey(f.id))) {
				const of = columns.getOrInsertComputed(f.owner.name, () => new Set())
				for (const key of groupWritten(frontend.laws.theory.fill, f)) {
					of.add(key)
				}
			}
		}
		return [{ stratum, columns }]
	})

/** Each column of `relation` a counted family it owns draws, its count or an end, the first family that draws it in
 * the law model's order, and its count before its ends. */
const ownedColumns = (
	fill: FillOrder,
	relation: RelationInfo,
	families: ReadonlyArray<Family>
): ReadonlyMap<ColumnKey, OwnedColumn> => {
	const owned = new Map<ColumnKey, OwnedColumn>()
	const claim = (key: ColumnKey, column: OwnedColumn): void => {
		owned.getOrInsert(key, column)
	}
	for (const family of families) {
		if (family.owner.name !== relation.name || isSequence(family)) {
			continue
		}
		const counted = countedFamily(fill, family)
		claim(fieldColumnKey(family.count), { kind: "count", family: counted })
		for (const end of endColumns(family)) {
			if (end.writing.kind === "accumulated") {
				claim(fieldColumnKey(end), {
					kind: "end",
					family: counted,
					name: end.name,
					type: end.type,
					start: end.writing.start
				})
			}
		}
	}
	return owned
}

/** Every relation whose stated rows a write judges, by name: each it writes and each its slot groups state. */
const judgedRelations = (
	frontend: WriteFrontend
): ReadonlyMap<StoredRelationName, JudgedRelation> => {
	const families = frontend.laws.families
	const judged = new Map<StoredRelationName, JudgedRelation>()
	for (const relation of [...frontend.written, ...frontend.slots.map((g) => g.relation)]) {
		if (!judged.has(relation.name)) {
			judged.set(relation.name, {
				stated: relation.fields.flatMap((f) =>
					f.writing.kind === "caller" || f.writing.kind === "keyGenerated" ? [f.name] : []
				),
				primary: mapNonEmpty(relation.primary.fields, (f) => f.name),
				layout: laidLayout(rowLayout(relation, families)),
				owned: ownedColumns(frontend.laws.theory.fill, relation, families)
			})
		}
	}
	return judged
}

/** A position as a binding holds it (ir/fill.ts FillAt), its family by its id. */
const fillAtOf = (position: FillPosition): FillAt =>
	position.kind === "top"
		? { kind: "top" }
		: { kind: position.kind, family: { id: position.family.id } }

/** A counted family as a binding holds it (binding.ts CountedFamily). */
const countedFamily = (fill: FillOrder, family: Family): CountedFamily => ({
	id: family.id,
	owner: family.owner.name,
	member: family.member.name,
	count: family.count.name,
	drawn: [...groupWritten(fill, family)],
	group: mapNonEmpty(family.group, (g) => ({
		member: { name: g.member.name, type: g.member.type },
		owner: { name: g.owner.name, type: g.owner.type }
	}))
})

/** A relation as a fill's data holds it (runtime/write/fill.ts FillRelation). */
const fillRelation = (relation: TheoryTable): FillRelation => ({
	name: relation.name,
	fields: factHeading(relation.fields),
	keys: relationKeys(relation).map((k) => mapNonEmpty(k.fields, (f) => f.name))
})

/** A family as a fill's data holds it (runtime/write/fill.ts FillFamily). */
const fillFamily = (family: Family): FillFamily => ({
	id: family.id,
	count: family.count.name,
	member: family.member.name,
	tree: family.shape.kind === "tree" && family.member.name === family.owner.name
})

/** A fill rule as data (runtime/write/fill.ts FillRuleData). */
const ruleData = (rule: FillRule): FillRuleData => {
	switch (rule.kind) {
		case "given":
		case "index":
		case "next":
		case "start":
		case "end":
			return { kind: rule.kind }
		case "owner":
		case "ownerCopy":
			return { kind: rule.kind, to: columnKey(rule.to) }
		case "self":
			return { kind: "self", to: columnKey(rule.to) }
		case "base":
			return { kind: "base", base: rule.base }
		case "count":
			return { kind: "count", family: rule.family.id }
		case "predecessor":
			return { kind: "predecessor", to: columnKey(rule.to), base: rule.base }
		case "last":
			return {
				kind: "last",
				family: rule.family.id,
				to: columnKey(rule.to),
				base: rule.base
			}
		case "after": {
			const step = foldStep(rule.fold)
			return {
				kind: "after",
				family: rule.family.id,
				fold: { monoid: rule.fold.monoid, where: rule.fold.where.map(predicateTable) },
				plane: rule.plane,
				befores: foldBefores(rule.fold).map(columnKey),
				step: step.kind === "one" ? step : { kind: "value", x: columnKey(step.x) }
			}
		}
		case "generated":
			return { kind: "generated", expr: predicateTable(rule.expr) }
	}
}

/** A fill column as data (runtime/write/fill.ts FillColumnData). */
const columnData = (c: FillColumn): FillColumnData => ({
	key: columnKey(c.column),
	name: c.name,
	type: c.type,
	rule: ruleData(c.rule),
	stage:
		c.stage.kind === "after" ? { kind: "after", family: c.stage.family.id } : { kind: c.stage.kind }
})

/** Where a write's walks start their rows: each nested write's start. */
const fillStarts = (
	frontend: WriteFrontend
): ReadonlyArray<{ readonly relation: StoredRelationName; readonly position: FillAt }> =>
	frontend.nested.map((n) => ({
		relation: n.nesting.relation.name,
		position: fillAtOf(n.nesting.start)
	}))

/**
 * The slice of the schema's fill order a write's fills meet (runtime/write/fill.ts HostFill): each layout from `starts`, then the
 * layout of every member of each family a met layout's rows own, in the order they are met.
 */
export const hostFillOf = (
	fill: FillOrder,
	starts: ReadonlyArray<{ readonly relation: StoredRelationName; readonly position: FillAt }>
): HostFill => {
	const layouts = new Map<string, FillLayoutData>()
	const relations = new Map<string, FillRelation>()
	const families = new Map<FamilyKey, FillFamily>()
	const queue = [...starts]
	for (let i = 0; i < queue.length; i += 1) {
		const { relation, position } = defined(queue[i], "a fill start the write meets")
		const key = layoutKey(relation, position)
		if (layouts.has(key)) {
			continue
		}
		const layout = defined(
			fill.layouts.get(key),
			`the layout of ${relation} at a position a write's fill meets`
		)
		layouts.set(key, {
			relation: layout.relation.name,
			columns: layout.columns.map(columnData),
			owns: layout.owns.map((f) => f.id)
		})
		relations.getOrInsertComputed(layout.relation.name, () => fillRelation(layout.relation))
		for (const f of layout.owns) {
			families.getOrInsertComputed(familyKey(f.id), () => fillFamily(f))
			queue.push({ relation: f.member.name, position: { kind: "member", family: f } })
		}
	}
	return Object.freeze({
		relations: [...relations.values()],
		families: [...families.values()],
		layouts
	})
}

/** Every expression table a fill evaluates: its generated fields' and its folds' selections'. */
const fillTables = (fill: HostFill): ReadonlyArray<ExprTable> =>
	[...fill.layouts.values()].flatMap((layout) =>
		layout.columns.flatMap((c) =>
			c.rule.kind === "generated" ? [c.rule.expr] : c.rule.kind === "after" ? c.rule.fold.where : []
		)
	)

/** The generation of each key generation a slot group's facts are filled with (write/normalize/normalize.ts
 * keyGenerations), the one list the host fills its facts' values by before it compares or sends them. */
const keyGenerationTables = (frontend: WriteFrontend): ReadonlyArray<ExprTable> =>
	frontend.slots.flatMap(({ facts }) => facts.generations.map((g) => g.generation))

/**
 * Each stratum's computed fields of each relation it inserts computing some (binding.ts ComputedFields): every field of
 * its computed record with its term lowered as the host evaluator reads it (ir/expr.ts predicateTable), and what
 * supplies its value where the host does not evaluate it: the database's clock where the term reads a parameter its
 * member binds to the clock (ir/products.ts ClockParamDecl), the statement's evaluation of the term otherwise.
 */
const computedFieldsOf = (frontend: WriteFrontend): ReadonlyArray<ComputedFields> => {
	const clocks = new Set(frontend.params.flatMap((p) => (p.kind === "clock" ? [p.id] : [])))
	return frontend.computed.map(({ stratum, relation, record }) =>
		Object.freeze({
			stratum,
			relation,
			fields: record.fields.map(({ field, expr }) => {
				const term = predicateTable(expr)
				return Object.freeze({
					name: field.name,
					type: field.type,
					term,
					source: Object.values(term.exprs).some((e) => e.kind === "param" && clocks.has(e.param))
						? ("clock" as const)
						: ("call" as const)
				})
			})
		})
	)
}

/**
 * What a write's evaluator reads (binding.ts Evaluation): the name of each closed relation one of its expressions reads,
 * its fill's, its key generations' and then its computed fields' terms, and every admitted pattern they are checked
 * against, each once.
 */
export const evaluationOf = (
	frontend: WriteFrontend,
	fill: HostFill,
	computed: ReadonlyArray<ComputedFields>
): Evaluation =>
	evaluationOver(
		frontend,
		[
			...fillTables(fill),
			...keyGenerationTables(frontend),
			...computed.flatMap((c) => c.fields.map((f) => f.term))
		],
		[]
	)

/** What an evaluator over `tables` reads: the name of each closed relation they read, in the order they first read it,
 * and every admitted pattern they and `patterns` hold, each once. */
const evaluationOver = (
	frontend: WriteFrontend,
	tables: ReadonlyArray<ExprTable>,
	patterns: ReadonlyArray<PatternSource>
): Evaluation => {
	const closed = new Set<string>()
	for (const table of tables) {
		for (const e of Object.values(table.exprs)) {
			if (e.kind === "closedAt" || e.kind === "closedRow" || e.kind === "closedHas") {
				if (!frontend.schema.closed.has(e.relation)) {
					defect(`the schema holds the closed relation ${e.relation} a fill's expression reads`)
				}
				closed.add(e.relation)
			}
		}
	}
	const distinct = new Map<string, PatternSource>()
	for (const pattern of [...tables.flatMap(tablePatterns), ...patterns]) {
		distinct.set(`${pattern.flags}\u0000${pattern.source}`, {
			source: pattern.source,
			flags: pattern.flags
		})
	}
	return Object.freeze({ closed: [...closed], patterns: [...distinct.values()] })
}

/** A member slot as a binding holds it (normalize.ts SlotData). */
const slotData = (slot: MemberSlot): SlotData => ({
	slot: slot.slot,
	heading: headingData(slot.heading)
})

/** An enumerated input as a binding holds it (normalize.ts InputData). */
const inputData = (input: EnumeratedInput): InputData => {
	switch (input.kind) {
		case "single":
			return {
				kind: "single",
				act: input.act,
				slot: slotData(input.slot),
				members: input.members,
				admitted: headingData(input.admitted),
				starts: input.starts
			}
		case "nested":
			return {
				kind: "nested",
				act: input.act,
				slot: slotData(input.slot),
				nesting: nestingData(input.nesting),
				reached: input.reached,
				members: input.members
			}
	}
}

/** A slot group as a binding holds it (normalize.ts GroupData). */
const groupData = (group: SlotGroup): GroupData => ({
	stratum: group.stratum,
	relation: group.relation.name,
	facts: group.facts,
	inputs: mapNonEmpty(group.inputs, inputData)
})

/** Each stratum's nested layouts (binding.ts NestedAt), in the order its nested writes are first met: each relation as
 * the one nesting of the stratum that fills it lays it out (frontend/compile.ts stratumLayouts). */
const nestedAts = (frontend: WriteFrontend): ReadonlyArray<NestedAt> =>
	[...new Set(frontend.nested.map((n) => n.stratum))].map((stratum) => ({
		stratum,
		layouts: new Map(
			[...stratumLayouts(frontend.nested, stratum)].map(
				([relation, at]) => [relation, nestedLayoutData(at.layout)] as const
			)
		)
	}))

/** Each array member of the ChangeSet's Description, in its strata's order (binding.ts ArrayMemberAt). */
const membersAt = (frontend: WriteFrontend): ReadonlyArray<ArrayMemberAt> =>
	frontend.desc.strata.flatMap((s, stratum) =>
		s.members.flatMap((m): ReadonlyArray<ArrayMemberAt> => {
			const source = m.member
			return source.kind === "query"
				? []
				: [{ slot: source.slot, stratum, op: m.op, relation: m.relation }]
		})
	)

/** The levels of a type, outermost first: the type, then each domain's base. */
const levels = (t: ScalarType): ReadonlyArray<ScalarType> => {
	const base = t.domain?.base
	return base === undefined ? [t] : [t, ...levels(base)]
}

/** A written relation's field as the witness reads it (witness.ts WitnessField): a generated field and a key generation
 * by their generations, which the judge computes, a key generation's value being its generation's, which its key's
 * CHECK proves, and which a stated row of the write also holds, the host having filled it (witness.ts hostField). */
export const witnessField = (f: RelationInfo["fields"][number]): WitnessField => ({
	name: f.name,
	column: f.column,
	type: f.type,
	writing: witnessWriting(f.writing)
})

const witnessWriting = (w: RelationInfo["fields"][number]["writing"]): WitnessField["writing"] => {
	switch (w.kind) {
		case "generated":
		case "keyGenerated":
			return { kind: w.kind, expr: predicateTable(w.expr) }
		case "caller":
		case "drawn":
		case "accumulated":
		case "instant":
		case "place":
			return { kind: w.kind }
	}
}

/**
 * Every CHECK of `relation`'s table that states laws (witness.ts LawCheckData): its row CHECKs and its containments into
 * closed relations, the law model's `laws`, each the native object the model names it by, and its ranges' endpoint
 * CHECKs of a domain, which state the domain's law. The one reading of a stored relation's CHECKs, a write's
 * witness's; a public row evaluation reads its row checks by their statements (program/evaluate.ts checksOver).
 */
const lawChecksOf = (
	laws: LawModel,
	relation: Pick<RelationInfo, "ident" | "name" | "fields">
): ReadonlyArray<LawCheckData> => {
	const model = laws.constraints.flatMap((c): ReadonlyArray<LawCheckData> => {
		if (c.kind !== "check" || c.owner !== relation.ident) {
			return []
		}
		const native = defined(
			laws.natives.find(
				(n) =>
					n.namespace === "constraint" && n.owner === c.owner && identifierOf(n.named) === c.name
			),
			`the native object of the constraint ${c.name}, which the law model names it by`
		)
		if (native.namespace !== "constraint") {
			defect(`the constraint ${c.name}, a constraint native of the law model`)
		}
		const object = native.object
		const test = ((): CheckTest | undefined => {
			switch (object.kind) {
				case "TableCheck":
					return { kind: "row", predicate: predicateTable(object.predicate) }
				case "ClosedCheck": {
					const pairs = [...object.keyPairs, ...object.payloadPairs]
					const fields = pairs.flatMap((pair) =>
						pair.source.kind === "field"
							? [
									{
										source: { name: pair.source.field.name, type: pair.source.field.type },
										target: { name: pair.target.name, type: pair.target.type }
									}
								]
							: []
					)
					return {
						kind: "closed",
						guard: object.guard.map((g) => predicateTable(g.predicate)),
						pairs:
							fields.length === pairs.length && isNonEmpty(fields)
								? {
										kind: "fields",
										pairs: fields,
										side: {
											key: object.side.key,
											payload: object.side.payload,
											rows: [...object.side.rows.values()]
										}
									}
								: { kind: "law" }
					}
				}
				case "PrimaryKey":
				case "Unique":
				case "WithoutOverlaps":
				case "ForeignKey":
				case "PeriodForeignKey":
					return undefined
			}
		})()
		return test === undefined ? [] : [{ name: c.name, laws: c.laws, test }]
	})
	const endpoints = relation.fields.flatMap((field): ReadonlyArray<LawCheckData> => {
		const range = rangeOf(field.type)
		if (range === undefined) {
			return []
		}
		return levels(range.range.endpoint).flatMap((level): ReadonlyArray<LawCheckData> => {
			const { domain } = level
			const law = domain === undefined ? undefined : laws.domains.get(domain.name)?.law
			return domain === undefined || law === undefined
				? []
				: [
						{
							name: identifierOf(
								identity.rangeCheck(relation.name, field.name, {
									kind: "endpoint",
									domain: domain.name
								})
							),
							laws: [
								{
									law,
									described: recordedLaw(
										domainLaw(domain.name),
										laws.owned.declared.domains.get(domain.name) ?? derivedStatement
									)
								}
							],
							test: { kind: "endpoint", field: field.name, range: range.carrier, level }
						}
					]
		})
	})
	return [...model, ...endpoints]
}

/** Every unique and exclusion object of a written relation a 23505 or 23P01 can name, each once, by its installed name:
 * its declared keys, the primary key first, and every other object (witness.ts WitnessUnique). */
const witnessUniques = (relation: WrittenRelation): ReadonlyArray<WitnessUnique> => {
	const out: Array<WitnessUnique> = []
	for (const u of [...relation.uniques.keys, ...relation.uniques.others]) {
		const fields = witnessFields(u)
		if (isNonEmpty(fields) && !out.some((o) => o.name === identifierOf(u.named))) {
			out.push({ name: identifierOf(u.named), fields: mapNonEmpty(fields, (f) => f.name) })
		}
	}
	return out
}

/** A written relation as the witness judges its rows (witness.ts WitnessTable). */
const witnessTable = (frontend: WriteFrontend, relation: WrittenRelation): WitnessTable => {
	const families = frontend.laws.families
	return {
		name: relation.name,
		ident: relation.ident,
		fields: relation.fields.map(witnessField),
		keys: relationKeys(relation).map((k) => mapNonEmpty(k.fields, (f) => f.name)),
		uniques: witnessUniques(relation),
		lawColumns: new Map(
			families.some((f) => f.member.name === relation.name)
				? rowLayout(relation, families).columns.flatMap((c) =>
						c.column.kind === "law" ? [[c.key, c.type] as const] : []
					)
				: []
		),
		checks: lawChecksOf(frontend.laws, relation)
	}
}

/** The expressions a CHECK's test evaluates: a row CHECK's predicate, a containment's guard's conjuncts; none of an
 * endpoint's, which its level's patterns judge (`checkPatterns`). */
const checkExprs = (test: CheckTest): ReadonlyArray<ExprTable> => {
	switch (test.kind) {
		case "row":
			return [test.predicate]
		case "closed":
			return test.guard
		case "endpoint":
			return []
	}
}

/** The patterns a CHECK's test checks a value against beside its expressions': an endpoint's, its level's. */
const checkPatterns = (test: CheckTest): ReadonlyArray<PatternSource> => {
	switch (test.kind) {
		case "endpoint":
			return typePatterns(test.level)
		case "row":
		case "closed":
			return []
	}
}

/** What the witness's judge evaluates over: every closed relation its expressions read, each generation it computes
 * (witness.ts judgedGeneration) and each CHECK's, and every pattern its expressions, its fields' types and its CHECKs
 * are checked against. */
const witnessEvaluation = (
	frontend: WriteFrontend,
	tables: ReadonlyArray<WitnessTable>
): Evaluation => {
	const exprs = tables.flatMap((t) => [
		...t.fields.flatMap((f) => judgedGeneration(f) ?? []),
		...t.checks.flatMap(({ test }) => checkExprs(test))
	])
	return evaluationOver(frontend, exprs, [
		...tables.flatMap((t) => t.fields.flatMap((f) => typePatterns(f.type))),
		...tables.flatMap((t) => t.checks.flatMap(({ test }) => checkPatterns(test)))
	])
}

/** What the host judges a write's refused statements by (witness.ts WitnessData). */
const witnessData = (frontend: WriteFrontend): WitnessData => {
	const tables = frontend.written.map((r) => witnessTable(frontend, r))
	return Object.freeze({
		tables,
		actions: frontend.ir.strata.map((stratum) =>
			stratum.actions.map((action): WitnessAction => ({
				relation: action.info.relation.name,
				source: action.info.stated
			}))
		),
		evaluation: witnessEvaluation(frontend, tables)
	})
}

/**
 * The binding of a compiled write (runtime/write/binding.ts Binding): every judgment binding one application takes from
 * the law model, decided once over the write's front end, and the slice of the schema's fill order and closed relations
 * its fills read.
 */
export const decideBinding = (frontend: WriteFrontend): Binding => {
	const members = membersAt(frontend)
	const fill = hostFillOf(frontend.laws.theory.fill, fillStarts(frontend))
	const computed = computedFieldsOf(frontend)
	return Object.freeze({
		members,
		groups: frontend.slots.map(groupData),
		nested: nestedAts(frontend),
		counting: countingStrata(frontend),
		judged: judgedRelations(frontend),
		computed,
		fill,
		evaluation: evaluationOf(frontend, fill, computed),
		witness: witnessData(frontend)
	})
}
