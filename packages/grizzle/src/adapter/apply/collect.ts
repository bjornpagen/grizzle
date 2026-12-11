import { Array as Arr, Effect } from "effect"
import type { CompiledChange } from "#adapter/apply/compile.ts"
import type { HostCall } from "#adapter/apply/run.ts"
import type { CallInputRefused } from "#adapter/errors/failures.ts"
import { readCallParams } from "#adapter/reader/params.ts"
import {
	type ChangeSetInput,
	type GroupData,
	type MemberFacts,
	memberSlots
} from "#compiler/plan/change.ts"

/**
 * Each member slot the compiled ChangeSet reads with the ChangeSet value's input for it, in slot order. The program was
 * compiled from the value's own Description, so the value holds an input for every slot; the engine's normalization
 * reads each slot's facts through its own one site of that fact (write/normalize), so a slot is paired here only with
 * the input the value holds.
 */
const slotInputs = (
	groups: ReadonlyArray<GroupData>,
	inputs: ReadonlyMap<string, ChangeSetInput>
): ReadonlyArray<readonly [string, ChangeSetInput]> =>
	Arr.flatMap(memberSlots(groups), (member) => {
		const input = inputs.get(member)
		return input === undefined ? [] : [[member, input] as const]
	})

/** The facts of every member slot the compiled ChangeSet reads, from the ChangeSet value's inputs: each array member's
 * facts, by its slot. The program was compiled from the value's own Description, so the value holds an input for every
 * slot. */
export const collectInputs = (
	groups: ReadonlyArray<GroupData>,
	inputs: ReadonlyMap<string, ChangeSetInput>
): MemberFacts => new Map<string, Iterable<unknown>>(slotInputs(groups, inputs))

/**
 * The call of a ChangeSet value compiled in process as the program `program` (run.ts HostCall): the caller's parameters,
 * read by the names a call states (reader/params.ts readCallParams), the value's bound values, and its members' facts
 * (`collectInputs`).
 */
export const changeCall = (
	program: string,
	compiled: CompiledChange,
	params: unknown
): Effect.Effect<HostCall, CallInputRefused> =>
	readCallParams(program, compiled.program.params, compiled.change.values, params).pipe(
		Effect.fromResult,
		Effect.map((read): HostCall => ({
			params: read,
			bound: compiled.change.values,
			members: collectInputs(compiled.program.binding.groups, compiled.change.inputs)
		}))
	)
