import { defined } from "@bjornpagen/testing/assert"
import { array, element, weighted } from "@bjornpagen/testing/gen"
import type { Source } from "@bjornpagen/testing/source"
import { Array as Arr } from "effect"
import { ExecutionFailure } from "#adapter/errors/execution.ts"
import type { Classified, FailureOrigin } from "#adapter/outcomes/index.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { EntryName, StoredRelationName } from "#compiler/core/ids.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { always } from "#compiler/ir/needs.ts"
import { actionsAt, type StratumAt, strataAt } from "#compiler/ir/stratum.ts"
import { derivedLaw } from "#compiler/runtime/law-entry.ts"
import type { WriteStep } from "#compiler/runtime/write/steps.ts"
import type { OwnLaw, RefusedLaw } from "#compiler/types/changeset/changeset.ts"
import type { InsertResult, InsertVariant } from "#compiler/write/insert/statement.ts"
import { nothingReported, serverError } from "#test/support/server-error.ts"
import { unitCarrierName } from "#test/support/sql.ts"

/** The relations a sketch's statements write, by their place: a key's law names one of them. */
export const relations = [
	StoredRelationName("Doc"),
	StoredRelationName("Note"),
	StoredRelationName("Org")
] as const

/** A relation by its place among `relations`. */
export type RelationAt = 0 | 1 | 2

/** The two strata a sketch's steps run in: the stratum of the statement that raised the report, and another. */
const [ownStratum, otherStratum] = Arr.map(
	strataAt(["its stratum", "another stratum"]),
	([at]) => at
)

/** The position of the one action each write of a sketch realizes in its stratum. */
const ownAction = defined(actionsAt(["its action"])[0], "the position of its action")[0]

/** Which of the two strata a step runs in. */
export type StratumSketch = "its stratum" | "another stratum"

/** The position of a sketch's stratum. */
export const stratumOf = (s: StratumSketch): StratumAt =>
	defined(s === "its stratum" ? ownStratum : otherStratum, `the position of ${s}`)

/** The SQLSTATE a write's statement reported: 42501, or another a write's statement may raise. */
export type StateSketch = "42501" | "23505" | "23514" | "40P01"

/** The step the statement that reported the failure ran, or the read-back or COMMIT past them. */
export type OriginKind =
	| "a write statement"
	| "a single statement"
	| "a family write"
	| "an entry's precheck"
	| "a member's carrier fill"
	| "a borrow"
	| "a read-back step"
	| "a read-back past the statements"
	| "the COMMIT"

/** What a part of the statement writes: an insert of an InsertResult variant (write/insert/statement.ts
 * InsertVariant), protocol and pureSet the ones that insert through ON CONFLICT DO SELECT, or a deletion. */
export type PartKind = InsertVariant | "a deletion"

/** One write of the statement: the relation it writes and what it writes there. */
export interface PartSketch {
	readonly relation: RelationAt
	readonly kind: PartKind
}

/** A step sent ahead of the statement in its flight. */
export interface BeforeSketch {
	readonly kind: "an entry's precheck" | "a write statement" | "a borrow"
	readonly stratum: StratumSketch
}

/** What the diagnosis flight's refusal is classified as (outcomes Classified): a rejection of each BrokenLaws kind,
 * one of a level above, outside-world, a failure or a defect. */
export type DiagnosisKind =
	| "every"
	| "first"
	| "some"
	| "above, own none"
	| "above, own every"
	| "outside"
	| "failed"
	| "defect"

/** A law a rejection names: a relation's primary key or one of its checks. */
export interface LawSketch {
	readonly kind: "primaryKey" | "check"
	readonly relation: RelationAt
}

/** The statement of the diagnosis flight that was refused, or its COMMIT or a read-back past its statements. */
export type DiagnosisOrigin =
	| "an entry's precheck"
	| "a write statement"
	| "a read-back"
	| "the COMMIT"

/** A diagnosis flight's refusal: what it is classified as, the laws a rejection names, and where it was raised. */
export interface DiagnosisSketch {
	readonly kind: DiagnosisKind
	readonly laws: readonly [LawSketch, LawSketch, ...Array<LawSketch>]
	readonly origin: DiagnosisOrigin
	readonly stratum: StratumSketch
}

/** A write's statement refused with a server report, the steps ahead of it, and what its diagnosis was refused with. */
export interface Sketch {
	readonly state: StateSketch
	readonly origin: OriginKind
	readonly stratum: StratumSketch
	readonly parts: readonly [PartSketch, ...Array<PartSketch>]
	readonly before: ReadonlyArray<BeforeSketch>
	readonly diagnosis: DiagnosisSketch
}

const relationGen = element<RelationAt>([0, 1, 2])

const partGen = (source: Source): PartSketch => ({
	relation: source.draw(relationGen),
	kind: source.draw(
		weighted<PartKind>([
			[3, element<PartKind>(["protocol", "pureSet"])],
			[2, element<PartKind>(["rangeKey", "family", "a deletion"])]
		])
	)
})

const lawGen = (source: Source): LawSketch => ({
	kind: source.draw(
		weighted<LawSketch["kind"]>([
			[3, element<LawSketch["kind"]>(["primaryKey"])],
			[1, element<LawSketch["kind"]>(["check"])]
		])
	),
	relation: source.draw(relationGen)
})

/** A sketch whose every dimension leans to a hidden occupant's, so that each case confirmed and each refused for one
 * reason or several are drawn. */
export const sketchGen = (source: Source): Sketch => ({
	state: source.draw(
		weighted<StateSketch>([
			[3, element<StateSketch>(["42501"])],
			[1, element<StateSketch>(["23505", "23514", "40P01"])]
		])
	),
	origin: source.draw(
		weighted<OriginKind>([
			[4, element<OriginKind>(["a write statement", "a single statement"])],
			[
				2,
				element<OriginKind>([
					"a family write",
					"an entry's precheck",
					"a member's carrier fill",
					"a borrow",
					"a read-back step",
					"a read-back past the statements",
					"the COMMIT"
				])
			]
		])
	),
	stratum: source.draw(element<StratumSketch>(["its stratum", "another stratum"])),
	parts: [source.draw(partGen), ...source.draw(array(partGen, { min: 0, max: 2 }))],
	before: source.draw(
		array(
			(s: Source): BeforeSketch => ({
				kind: s.draw(
					weighted<BeforeSketch["kind"]>([
						[2, element<BeforeSketch["kind"]>(["an entry's precheck"])],
						[1, element<BeforeSketch["kind"]>(["a write statement", "a borrow"])]
					])
				),
				stratum: s.draw(
					weighted<StratumSketch>([
						[3, element<StratumSketch>(["its stratum"])],
						[1, element<StratumSketch>(["another stratum"])]
					])
				)
			}),
			{ min: 0, max: 3 }
		)
	),
	diagnosis: {
		kind: source.draw(
			weighted<DiagnosisKind>([
				[4, element<DiagnosisKind>(["every", "first", "some"])],
				[
					2,
					element<DiagnosisKind>([
						"above, own none",
						"above, own every",
						"outside",
						"failed",
						"defect"
					])
				]
			])
		),
		laws: [
			source.draw(lawGen),
			source.draw(lawGen),
			...source.draw(array(lawGen, { min: 0, max: 1 }))
		],
		origin: source.draw(
			weighted<DiagnosisOrigin>([
				[3, element<DiagnosisOrigin>(["an entry's precheck"])],
				[1, element<DiagnosisOrigin>(["a write statement", "a read-back", "the COMMIT"])]
			])
		),
		stratum: source.draw(
			weighted<StratumSketch>([
				[3, element<StratumSketch>(["its stratum"])],
				[1, element<StratumSketch>(["another stratum"])]
			])
		)
	}
})

const stateOf: Readonly<Record<StateSketch, string>> = {
	"42501": sqlstates.insufficientPrivilege,
	"23505": sqlstates.uniqueViolation,
	"23514": sqlstates.checkViolation,
	"40P01": sqlstates.deadlockDetected
}

/** The server's report of a sketch's SQLSTATE, naming no object, as a 42501 of row security names none. */
export const reportOf = (state: StateSketch) =>
	serverError({ sqlstate: stateOf[state], ...nothingReported })

const relationAt = (at: RelationAt) => relations[at]

const insertOf = (relation: RelationAt, variant: InsertVariant): InsertResult => ({
	kind: "insert",
	relation: relationAt(relation),
	variant,
	of: "insert",
	proposes: "every",
	columns: [],
	fields: [],
	key: [],
	unseen: []
})

const resultOf = (part: PartSketch) =>
	part.kind === "a deletion"
		? {
				kind: "delete" as const,
				relation: relationAt(part.relation),
				mode: "exact" as const,
				columns: [],
				fields: [],
				key: []
			}
		: insertOf(part.relation, part.kind)

/** The action a part writes, at no stratum of its own. */
const actionOf = (part: PartSketch) => ({
	action: ownAction,
	relation: relationAt(part.relation),
	result: resultOf(part),
	needs: always
})

const writeOf = (
	part: PartSketch,
	stratum: StratumSketch
): Extract<WriteStep, { readonly kind: "write" }> => ({
	kind: "write",
	stratum: stratumOf(stratum),
	...actionOf(part)
})

const precheckOf = (stratum: StratumSketch): Extract<WriteStep, { readonly kind: "check" }> => ({
	kind: "check",
	stratum: stratumOf(stratum),
	entry: EntryName("Entry"),
	needs: always
})

const statementAt = (index: number, step: WriteStep): FailureOrigin => ({
	kind: "statement",
	index,
	step,
	chunk: 0
})

/** Where a sketch's report was raised, its index past the steps sent ahead of it. */
export const originOf = (s: Sketch): FailureOrigin => {
	const index = s.before.length
	const first = s.parts[0]
	switch (s.origin) {
		case "a write statement":
			return statementAt(index, writeOf(first, s.stratum))
		case "a single statement":
			return statementAt(index, {
				kind: "single",
				stratum: stratumOf(s.stratum),
				parts: Arr.map(s.parts, (p) => ({ ...actionOf(p), width: 1 }))
			})
		case "a family write":
			return statementAt(index, {
				kind: "familyWrite",
				stratum: stratumOf(s.stratum),
				statement: "additions",
				parts: Arr.map(s.parts, (p) => ({
					relation: relationAt(p.relation),
					result: resultOf(p),
					rows: "facts" as const,
					width: 1
				}))
			})
		case "an entry's precheck":
			return statementAt(index, precheckOf(s.stratum))
		case "a member's carrier fill":
			return statementAt(index, {
				kind: "carrier",
				carriers: [unitCarrierName(1)],
				scope: {
					kind: "member",
					stratum: stratumOf(s.stratum),
					relations: [relationAt(first.relation)]
				}
			})
		case "a borrow":
			return statementAt(index, { kind: "borrow", statement: "borrow" })
		case "a read-back step":
			return statementAt(index, { kind: "readBack", name: "read" })
		case "a read-back past the statements":
			return { kind: "readBack", index: index + 1 }
		case "the COMMIT":
			return { kind: "commit" }
	}
}

/** The steps a sketch's flight sent ahead of the statement that raised its report. */
export const beforeOf = (s: Sketch): ReadonlyArray<WriteStep> =>
	Arr.map(s.before, (b): WriteStep => {
		switch (b.kind) {
			case "an entry's precheck":
				return precheckOf(b.stratum)
			case "a write statement":
				return writeOf({ relation: 0, kind: "a deletion" }, b.stratum)
			case "a borrow":
				return { kind: "borrow", statement: "borrow" }
		}
	})

const ownLawOf = (law: LawSketch): OwnLaw =>
	law.kind === "primaryKey"
		? derivedLaw({ kind: "primaryKey", relation: relationAt(law.relation), fields: ["id"] })
		: derivedLaw({ kind: "check", relation: relationAt(law.relation), name: "positive" })

const lawId = (law: LawSketch) =>
	identifierOf(
		identity.law({
			parts: [law.kind, relationAt(law.relation)],
			stem: [relationAt(law.relation)],
			display: `the ${law.kind} law of ${relationAt(law.relation)}`
		})
	)

const refusedOf = (law: LawSketch): RefusedLaw => ({
	law: ownLawOf(law),
	id: lawId(law),
	by: { kind: "statement" }
})

/** What a sketch's diagnosis flight's refusal is classified as. */
export const classifiedOf = (d: DiagnosisSketch): Classified => {
	const [first, second, ...rest] = d.laws
	const witness = { kind: "unreported" } as const
	switch (d.kind) {
		case "every":
		case "first":
			return { kind: "rejected", refused: { kind: d.kind, laws: [refusedOf(first)] }, witness }
		case "some":
			return {
				kind: "rejected",
				refused: {
					kind: "some",
					laws: [refusedOf(first), refusedOf(second), ...Arr.map(rest, refusedOf)]
				},
				witness
			}
		case "above, own none":
		case "above, own every": {
			const above = {
				law: { kind: "above" as const, level: "base", law: ownLawOf(first) },
				id: lawId(first),
				by: { kind: "statement" as const }
			}
			return d.kind === "above, own none"
				? { kind: "rejected", refused: { kind: "above", own: "none", above: [above] }, witness }
				: {
						kind: "rejected",
						refused: {
							kind: "above",
							own: "every",
							above: [above],
							laws: [refusedOf(second)]
						},
						witness
					}
		}
		case "outside":
			return { kind: "outside", relation: relationAt(first.relation) }
		case "failed":
			return {
				kind: "failed",
				error: new ExecutionFailure({ reason: reportOf("42501") })
			}
		case "defect":
			return { kind: "defect", what: "a diagnosis the classifier cannot read" }
	}
}

/** Where a sketch's diagnosis flight's refusal was raised. */
export const diagnosisOriginOf = (d: DiagnosisSketch): FailureOrigin => {
	switch (d.origin) {
		case "an entry's precheck":
			return statementAt(0, precheckOf(d.stratum))
		case "a write statement":
			return statementAt(1, writeOf({ relation: 0, kind: "protocol" }, d.stratum))
		case "a read-back":
			return { kind: "readBack", index: 2 }
		case "the COMMIT":
			return { kind: "commit" }
	}
}

/** The laws a diagnosis's refusal names, by its kind: the first alone, the first two and more, none for any other. */
export const namedLaws = (d: DiagnosisSketch): ReadonlyArray<LawSketch> => {
	switch (d.kind) {
		case "every":
		case "first":
			return [d.laws[0]]
		case "some":
			return d.laws
		case "above, own none":
		case "above, own every":
		case "outside":
		case "failed":
		case "defect":
			return []
	}
}

export type Feature =
	| "confirmed: the key's law of an arbitrated relation at its stratum's precheck"
	| "hidden: its diagnosis no confirmation"
	| "not hidden: another SQLSTATE"
	| "not hidden: raised by no write or single statement"
	| "not hidden: no insert arbitrated by DO SELECT"
	| "not hidden: no precheck of its stratum ahead"
	| "unconfirmed: no rejection"
	| "unconfirmed: a level above's rejection"
	| "unconfirmed: raised by no precheck"
	| "unconfirmed: another stratum's precheck"
	| "unconfirmed: a check law"
	| "unconfirmed: another relation's primary key"

export const allFeatures: Arr.NonEmptyReadonlyArray<Feature> = [
	"confirmed: the key's law of an arbitrated relation at its stratum's precheck",
	"hidden: its diagnosis no confirmation",
	"not hidden: another SQLSTATE",
	"not hidden: raised by no write or single statement",
	"not hidden: no insert arbitrated by DO SELECT",
	"not hidden: no precheck of its stratum ahead",
	"unconfirmed: no rejection",
	"unconfirmed: a level above's rejection",
	"unconfirmed: raised by no precheck",
	"unconfirmed: another stratum's precheck",
	"unconfirmed: a check law",
	"unconfirmed: another relation's primary key"
]
