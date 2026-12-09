import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { CompileError } from "#compiler/core/errors.ts"
import type { ArrayMember } from "#compiler/runtime/write/members.ts"
import type { UncoveredRead } from "#compiler/served/forms.ts"

/**
 * Why a served file holds no ChangeSet: a member no served call can supply (write/program/served-members.ts
 * servedMembers): a value ChangeSet.bind closed with no canonical text, whose
 * private name follows the order the ChangeSet was built in, not its declaration; or two array members of one op and
 * one relation, in two strata, whose facts one call keys alike.
 */
export type UnservedReason =
	| { readonly kind: "opaqueBinding"; readonly name: string }
	| {
			readonly kind: "repeated"
			readonly op: ArrayMember["op"]
			readonly relation: string
			readonly slots: readonly [string, string]
	  }

/** A ChangeSet no served file holds, with every reason it holds none (`UnservedReason`). */
export interface UnservedMember {
	readonly _tag: "UnservedMember"
	readonly reasons: NonEmptyReadonlyArray<UnservedReason>
}

/**
 * A program of a role that no served file can hold, program `program` of role `role` (each by its name in the login),
 * and why: a ChangeSet no call can serve (UnservedMember), a watched read whose footprint the snapshot's live source
 * does not decode (UncoveredRead), or the compiler's refusal of its projection, a read through an index the snapshot
 * does not hold (UninstalledIndex) or a shape no wire spells. Every refusal of one program's projection is one of these,
 * placed at its program; a refusal of the login's own is no program's.
 */
export interface RefusedProgram {
	readonly _tag: "RefusedProgram"
	readonly role: string
	readonly program: string
	readonly error: UnservedMember | UncoveredRead | CompileError
}

/** The refusal of program `program` of role `role` for `error` (RefusedProgram). */
export const refusedProgram =
	(role: string, program: string) =>
	(error: RefusedProgram["error"]): RefusedProgram => ({
		_tag: "RefusedProgram",
		role,
		program,
		error
	})
