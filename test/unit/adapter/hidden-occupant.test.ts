/**
 * A 42501 a write's statement raises is a hidden occupant's refusal, the key's law the precheck of its stratum refuses,
 * only where the ruling places it and its diagnosis confirms it (adapter/outcomes hiddenOccupantAt,
 * hiddenOccupantRefusal): raised by a write or single statement inserting through ON CONFLICT at its key DO SELECT
 * (InsertResult `variant` protocol or pureSet, write/insert/protocol.ts), whose flight sent a query entry's precheck of
 * its stratum ahead of it, the relations those inserts write the ones whose key a hidden fact may hold; and confirmed
 * only by the diagnosis flight's refusal at a precheck of that stratum by the primary-key law of one of those relations,
 * every law it names. Every other 42501, every other SQLSTATE and every other diagnosis stays the classifier's, a
 * privilege refusal an ExecutionFailure: a refusal mapped where no hidden fact can stand would type a privilege
 * failure as a law's refusal. The schedule (test/schedules/worlds/hidden-key.test.ts) states the other side, that the
 * 42501 a direct writer's fact raises is the key's law's refusal (lane RED-C).
 *
 * Oracle: the ruling, stated over the sketch: which steps insert through DO SELECT, which precheck runs ahead, and
 * which law the diagnosis names where.
 *
 * Budget: 2000 independent cases and 0 steered, a new property with no suite before it; its draws lean to a hidden
 * occupant's at each dimension, so a confirmed case and each reason for none are each reached many times.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type Classified,
	hiddenOccupantAt,
	hiddenOccupantRefusal
} from "#adapter/outcomes/index.ts"
import {
	allFeatures,
	beforeOf,
	classifiedOf,
	diagnosisOriginOf,
	type Feature,
	type LawSketch,
	sketchedLaws,
	originOf,
	type PartSketch,
	type RelationAt,
	relations,
	reportOf,
	type Sketch,
	sketchGen,
	stratumOf
} from "#test/unit/adapter/hidden-occupant.fixtures.ts"

/** Whether a part inserts through ON CONFLICT at its key DO SELECT: an insert of the protocol or the pureSet variant. */
const arbitrated = (p: PartSketch): boolean => p.kind === "protocol" || p.kind === "pureSet"

/**
 * The relations whose key a hidden fact may hold where the sketch's statement was refused: those its arbitrated
 * inserts write, for a write statement its one part's, for a single statement every part's; none for any other step.
 */
const arbitratedRelations = (s: Sketch): ReadonlyArray<RelationAt> => {
	switch (s.origin) {
		case "a write statement":
			return arbitrated(s.parts[0]) ? [s.parts[0].relation] : []
		case "a single statement":
			return Arr.dedupe(Arr.map(Arr.filter(s.parts, arbitrated), (p) => p.relation))
		case "a family write":
		case "an entry's precheck":
		case "a member's carrier fill":
		case "a borrow":
		case "a read-back step":
		case "a read-back past the statements":
		case "the COMMIT":
			return []
	}
}

/** Why a sketch's report is no hidden occupant's, each reason it has; none where it may be one. */
const notHidden = (s: Sketch): ReadonlyArray<Feature> => [
	...(s.state === "42501" ? [] : ["not hidden: another SQLSTATE" as const]),
	...(s.origin === "a write statement" || s.origin === "a single statement"
		? Arr.isReadonlyArrayEmpty(arbitratedRelations(s))
			? ["not hidden: no insert arbitrated by DO SELECT" as const]
			: []
		: ["not hidden: raised by no write or single statement" as const]),
	...(Arr.some(s.before, (b) => b.kind === "an entry's precheck" && b.stratum === s.stratum)
		? []
		: ["not hidden: no precheck of its stratum ahead" as const])
]

/** Why a sketch's diagnosis confirms no hidden occupant of `among`, each reason it has; none where it confirms one. */
const unconfirmed = (s: Sketch, among: ReadonlyArray<RelationAt>): ReadonlyArray<Feature> => {
	const d = s.diagnosis
	const laws: ReadonlyArray<LawSketch> = sketchedLaws(d)
	return [
		...(d.kind === "outside" || d.kind === "failed" || d.kind === "defect"
			? ["unconfirmed: no rejection" as const]
			: []),
		...(d.kind === "above, own none" || d.kind === "above, own every"
			? ["unconfirmed: a level above's rejection" as const]
			: []),
		...(d.origin === "an entry's precheck" ? [] : ["unconfirmed: raised by no precheck" as const]),
		...(d.origin === "an entry's precheck" && d.stratum !== s.stratum
			? ["unconfirmed: another stratum's precheck" as const]
			: []),
		...(Arr.some(laws, (l) => l.kind === "check") ? ["unconfirmed: a check law" as const] : []),
		...(Arr.some(laws, (l) => l.kind === "primaryKey" && !Arr.contains(among, l.relation))
			? ["unconfirmed: another relation's primary key" as const]
			: [])
	]
}

/** A 42501 a write's statement raises is a hidden occupant's refusal only where its statement inserts through DO
 * SELECT behind its stratum's precheck and its diagnosis is that precheck's refusal by such a relation's key. */
export const aPrivilegeRefusalIsAHiddenOccupantsKeyRefusalOnlyWhereItsArbiterMetAKeyItsPrecheckRefusesAgain =
	property.explore(sketchGen, {
		needs: {},
		situations: allFeatures satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (s) =>
			Effect.sync(() => {
				const among = arbitratedRelations(s)
				const why = notHidden(s)
				const hidden = hiddenOccupantAt(reportOf(s.state), originOf(s), beforeOf(s))
				if (Arr.isReadonlyArrayNonEmpty(why)) {
					for (const reason of why) {
						c.note(reason)
					}
					assert.equal(hidden, undefined, `no hidden occupant: ${Arr.join(why, "; ")}`)
				} else {
					assert.ok(
						hidden !== undefined,
						"a 42501 of an arbitrated insert behind its stratum's precheck"
					)
					assert.equal(hidden.stratum, stratumOf(s.stratum), "the hidden occupant's stratum")
					assertThat(
						hidden.relations,
						setOf(Arr.map(among, (at) => relations[at])),
						"the relations its arbitrated inserts write"
					)
				}
				const [first, ...rest] = among
				if (first === undefined) {
					return
				}
				const classified = classifiedOf(s.diagnosis)
				const refusal = hiddenOccupantRefusal(
					{
						stratum: stratumOf(s.stratum),
						relations: [relations[first], ...Arr.map(rest, (at) => relations[at])]
					},
					classified,
					diagnosisOriginOf(s.diagnosis)
				)
				const unconfirmedBy = unconfirmed(s, among)
				if (Arr.isReadonlyArrayNonEmpty(unconfirmedBy)) {
					for (const reason of unconfirmedBy) {
						c.note(reason)
					}
					if (hidden !== undefined) {
						c.note("hidden: its diagnosis no confirmation")
					}
					assert.equal(refusal, undefined, `no confirmation: ${Arr.join(unconfirmedBy, "; ")}`)
				} else {
					if (hidden !== undefined) {
						c.note("confirmed: the key's law of an arbitrated relation at its stratum's precheck")
					}
					assert.equal<Classified | undefined>(
						refusal,
						classified,
						"the precheck's refusal by the key's law is the write's"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the ruling: a 42501 of a write or single statement's DO SELECT insert behind its stratum's precheck, confirmed by that precheck's refusal of those relations' primary keys alone"
		},
		budget: { floor: 2000, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original:
					'\tif (failure.sqlstate !== sqlstates.insufficientPrivilege || origin.kind !== "statement") {\n',
				replacement: '\tif (origin.kind !== "statement") {\n',
				why: "Every SQLSTATE a write's DO SELECT insert raises behind its stratum's precheck is read as a hidden occupant's, a unique or check violation and a deadlock among them, whose diagnosis may then type a transient failure as the key's refusal."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\tif (step.kind !== "write" && step.kind !== "single") {\n',
				replacement:
					'\tif (step.kind !== "write" && step.kind !== "single" && step.kind !== "familyWrite") {\n',
				why: "A family write's 42501 is read as a hidden occupant's, though no family statement inserts through ON CONFLICT DO SELECT, so no hidden fact meets its arbiter: a privilege refusal there is typed as the key's."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original:
					'\t\t\tr.kind === "insert" && (r.variant === "protocol" || r.variant === "pureSet")\n',
				replacement: '\t\t\tr.kind === "insert"\n',
				why: "An insert into a range key or a family's members, which no ON CONFLICT DO SELECT arbitrates, is read as one whose arbiter may meet a hidden fact: its 42501, a privilege refusal, is diagnosed as the key's."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\tArr.some(before, (s) => s.kind === "check" && s.stratum === stratum)\n',
				replacement: '\t\tArr.some(before, (s) => s.kind === "check")\n',
				why: "A precheck of another stratum is read as the one ahead of the insert: an insert no precheck of its stratum guards, whose 42501 no borrowed key explains, is diagnosed as a hidden occupant's."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\tclassified.refused.kind === "above" ||\n',
				replacement:
					'\t\t(classified.refused.kind === "above" && classified.refused.own !== "every") ||\n',
				why: "A diagnosis a level above refuses is read by its own laws: a rejection of the primary key a level above shares with the write's own confirms a hidden occupant the precheck never refused."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\torigin.step.kind !== "check" ||\n',
				replacement: "",
				why: "A diagnosis refused by a write statement of the stratum, not its precheck, confirms a hidden occupant: the write's own refusal of the key, a conflict it meets with its own fact, is typed as the precheck's."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: "\t\torigin.step.stratum !== hidden.stratum\n",
				replacement: "\t\tfalse\n",
				why: "A precheck of another stratum confirms a hidden occupant: a refusal of a key the write proposes in another stratum is typed as the one the 42501's insert met."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\treturn law.kind === "primaryKey" && Arr.contains(relations, law.relation)\n',
				replacement: '\t\treturn law.kind === "primaryKey"\n',
				why: "The primary key of a relation no arbitrated insert writes confirms a hidden occupant: a precheck's refusal of another relation's key is typed as the key the 42501's arbiter met."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: '\t\treturn law.kind === "primaryKey" && Arr.contains(relations, law.relation)\n',
				replacement:
					'\t\treturn (law.kind === "primaryKey" || law.kind === "check") && Arr.contains(relations, law.relation)\n',
				why: "A precheck's refusal of a check law confirms a hidden occupant: a fact refused for its values, not its key, is typed as the key's refusal the 42501's arbiter met."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: "\t\t? classified\n",
				replacement: "\t\t? undefined\n",
				why: "No diagnosis confirms a hidden occupant: the precheck's refusal of the key the arbiter met leaves the write's 42501 an ExecutionFailure, where serially the key's law refuses it."
			}
		]
	})
