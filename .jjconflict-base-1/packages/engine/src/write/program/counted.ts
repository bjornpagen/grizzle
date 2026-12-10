/**
 * The inserts a write's outcome reads only by their number (`countedFlight`), each statement's rows for such an insert
 * one row of its count, so no fact a write inserts crosses the wire, or waits in the host's answers, to be counted.
 *
 * A write's outcome counts each relation it writes (runtime/write/outcome.ts interpretRows): a relation some statement
 * of the write deletes, puts or recounts is netted, every changed fact read whole and keyed against the others, and a
 * relation every statement of which inserts is counted, each row it inserts an addition. Nothing reads the facts of a
 * counted relation's rows but their number, so its insert returns that number alone: `SELECT count(*)` over the rows
 * its outer SELECT returned before, every clause kept, its guards among them, so it refuses what it refused and inserts
 * what it inserted. A delta a read-back reads stays the INSERT's RETURNING, read inside the statement, never its rows.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import type { WriteStepResult } from "#compiler/runtime/write/steps.ts"
import type { Select, SelectBody, SetArm, Target } from "#compiler/sql/ast.ts"
import { cast, countStar, lit, target, types } from "#compiler/sql/build.ts"
import type { InsertResult } from "#compiler/write/insert/statement.ts"
import {
	type OwnPlaced,
	type PlacedStatement,
	resultHeading
} from "#compiler/write/program/artifact.ts"

/** The results of the parts a placed statement's rows are read as, in tag order: none for a read-back's or a statement
 * that writes no relation. */
const resultsOf = (p: PlacedStatement): ReadonlyArray<WriteStepResult> => {
	if (p.kind === "readBack") {
		return []
	}
	switch (p.form) {
		case "whole":
			return p.step.kind === "write" ? [p.step.result] : []
		case "parted":
		case "family":
			return p.step.parts.map((part) => part.result)
	}
}

/** The relations every statement of `flight` that writes them inserts, which the outcome counts. */
const countedRelations = (
	flight: ReadonlyArray<PlacedStatement>
): ReadonlySet<StoredRelationName> => {
	const inserted = new Map<StoredRelationName, boolean>()
	for (const result of flight.flatMap(resultsOf)) {
		inserted.set(
			result.relation,
			(inserted.get(result.relation) ?? true) && result.kind === "insert"
		)
	}
	return new Set([...inserted].flatMap(([relation, only]) => (only ? [relation] : [])))
}

/** `count(*)` as the text a row's cell is. */
const countTarget: Target = target(cast(countStar(), types.text))

/**
 * How a statement's arms carry a counted part's count: `tagged`, after the part's tag, then as many empty texts as the
 * part's facts took past it, so every arm of a statement of tagged parts keeps its width (lower/parts.ts taggedParts);
 * `alone`, the count the statement's one row, its heading's one column (artifact.ts resultHeading).
 */
type CountedShape = "tagged" | "alone"

/** The arm of a counted part, `arm`'s FROM and WHERE kept and its facts' targets the count's (`CountedShape`), one row. */
const countedArm = (arm: SetArm, shape: CountedShape): SetArm => {
	if (arm.kind !== "core" || arm.distinct !== false) {
		defect("a write part's arm, a plain core of its rows")
	}
	const targets: ReadonlyArray<Target> =
		shape === "alone"
			? [countTarget]
			: arm.targets.map((t, i) =>
					i === 0 ? t : i === 1 ? countTarget : target(lit.text("", types.text))
				)
	return { ...arm, rows: "oneRow", targets }
}

/** `body`'s arms, the part at each position of `counted` its counted arm (`countedArm`) of `shape`. */
const countedArms = (
	body: SelectBody,
	counted: ReadonlyArray<boolean>,
	shape: CountedShape
): SelectBody => {
	const at = (arm: SetArm, i: number): SetArm =>
		counted[i] === true ? countedArm(arm, shape) : arm
	if (body.kind === "core") {
		return at(body, 0)
	}
	if (body.kind !== "setOp" || body.op !== "UNION ALL" || body.rows === "oneRow") {
		defect("a statement of tagged parts, a UNION ALL of its parts' arms")
	}
	const [first, second, ...rest] = body.arms
	return { ...body, arms: [at(first, 0), at(second, 1), ...rest.map((arm, i) => at(arm, i + 2))] }
}

/** Whether `result` is an insert of a counted relation. */
const isCounted = (result: WriteStepResult, counted: ReadonlySet<StoredRelationName>): boolean =>
	result.kind === "insert" && counted.has(result.relation)

/** `result` returning its count where it is counted (`isCounted`). */
const countedResult = <R extends WriteStepResult>(
	result: R,
	counted: ReadonlySet<StoredRelationName>
): R =>
	isCounted(result, counted) ? { ...result, rows: "count" satisfies InsertResult["rows"] } : result

/** The parts of a statement of tagged parts, each counted where its relation is, and `ast`'s arms after their tag so. */
const countedParts = <P extends { readonly result: WriteStepResult }>(
	parts: NonEmptyReadonlyArray<P>,
	ast: Select,
	counted: ReadonlySet<StoredRelationName>
): { readonly parts: NonEmptyReadonlyArray<P>; readonly ast: Select } => ({
	parts: mapNonEmpty(parts, (part) => ({ ...part, result: countedResult(part.result, counted) })),
	ast: {
		...ast,
		body: countedArms(
			ast.body,
			parts.map((part) => isCounted(part.result, counted)),
			"tagged"
		)
	}
})

/** The statement `p` with each part whose relation is counted returning its count (`countedArm`). */
const countedStatement = (p: OwnPlaced, counted: ReadonlySet<StoredRelationName>): OwnPlaced => {
	switch (p.form) {
		case "whole": {
			if (p.step.kind !== "write" || !isCounted(p.step.result, counted)) {
				return p
			}
			if (p.ast.kind !== "select") {
				defect("an insert's statement, a query of its rows")
			}
			const result = countedResult(p.step.result, counted)
			return {
				...p,
				step: Object.freeze({ ...p.step, result }),
				spec: Object.freeze({ ...p.spec, heading: resultHeading(result) }),
				ast: { ...p.ast, body: countedArms(p.ast.body, [true], "alone") }
			}
		}
		case "parted": {
			const { parts, ast } = countedParts(p.step.parts, p.ast, counted)
			return { ...p, step: Object.freeze({ ...p.step, parts }), ast }
		}
		case "family": {
			const { parts, ast } = countedParts(p.step.parts, p.ast, counted)
			return { ...p, step: Object.freeze({ ...p.step, parts }), ast }
		}
	}
}

/**
 * `flight` with every insert of a counted relation, a relation every statement of the flight that writes it inserts,
 * returning its count (see the header), the pass after which the flight settles (artifact.ts settledArtifact).
 */
export const countedFlight = (
	flight: ReadonlyArray<PlacedStatement>
): ReadonlyArray<PlacedStatement> => {
	const counted = countedRelations(flight)
	return flight.map((p) => (p.kind === "readBack" ? p : countedStatement(p, counted)))
}
