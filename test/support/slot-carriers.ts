import { Array as Arr } from "effect"
import type { InputKey } from "#compiler/core/certificate.ts"
import type { ParamId } from "#compiler/core/ids.ts"
import type { StageFill } from "#compiler/lower/conservative/types.ts"
import type { FromSource, SqlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import type { ArtifactStatement, WriteArtifact } from "#compiler/write/program/artifact.ts"
import { carrierReads } from "#test/support/carrier-reads.ts"

/** A member slot as its stage holds it (write/program/stages.ts StagedInput): its slot, its relation and its columns. */
export type MemberFill = Extract<StageFill, { readonly kind: "member" }>

/** The member slots `statement` reads through their stages (sql/ast.ts ArraysSource `input`), by slot. */
const stagedMembers = (statement: SqlStatement): ReadonlySet<ParamId> => {
	const read = new Set<ParamId>()
	const note = (source: FromSource): FromSource => {
		if (source.kind === "arrays" && source.source.kind === "input") {
			const input: InputKey = source.source.input
			if (input.kind === "member") {
				read.add(input.slot)
			}
		}
		return source
	}
	transformStatement(statement, { ...identityHooks, fromSource: note })
	return read
}

/** Each member slot `artifact` stages, by slot: what fills its stage (write/program/stages.ts StagedInput `fills`). */
const memberFills = (artifact: WriteArtifact): ReadonlyMap<ParamId, MemberFill> =>
	new Map(
		Arr.flatMap(artifact.stages, (staged) =>
			Arr.flatMap(staged.fills, (fill) =>
				fill.kind === "member" ? [[fill.slot, fill] as const] : []
			)
		)
	)

/**
 * Each carrier of `artifact` a staged member slot fills (write/program/slot-carriers.ts), by name: the member slot its
 * fill reads through its stage, which names the slot and its relation. A carrier filled from anything else, a described
 * member, a shared sub-query, a snapshot or a delta, reads no member slot and is none of them.
 */
export const slotCarriers = (artifact: WriteArtifact): ReadonlyMap<string, MemberFill> => {
	const fills = memberFills(artifact)
	return new Map(
		Arr.flatMap(artifact.statements, (s): ReadonlyArray<readonly [string, MemberFill]> => {
			const [first] = stagedMembers(s.ast)
			const fill = first === undefined ? undefined : fills.get(first)
			return s.step.kind === "carrier" && fill !== undefined
				? Arr.map(s.step.carriers, (c) => [c, fill] as const)
				: []
		})
	)
}

/**
 * The member slots `statement` of `artifact` reads, by slot: each it reads through its stage, and each a staged carrier
 * it reads holds (`slotCarriers`), a carrier's own fill reading none through it.
 */
export const slotsRead = (
	artifact: WriteArtifact,
	statement: ArtifactStatement
): ReadonlyMap<ParamId, MemberFill> => {
	const fills = memberFills(artifact)
	const carriers = slotCarriers(artifact)
	const own = Arr.flatMap([...stagedMembers(statement.ast)], (slot) => {
		const fill = fills.get(slot)
		return fill === undefined ? [] : [fill]
	})
	const carried = Arr.flatMap([...carrierReads(statement.ast)], (name) => {
		const slot = carriers.get(name)
		return slot === undefined ? [] : [slot]
	})
	return new Map(Arr.map([...own, ...carried], (s) => [s.slot, s] as const))
}
