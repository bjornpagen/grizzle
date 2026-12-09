import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { readJson, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { collectedEquals } from "#compiler/core/canonical.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { ServedFile, ServedRoleForm } from "#compiler/served/forms.ts"
import { servedFile } from "#compiler/served/json.ts"

/**
 * Where a committed served file first parts from the one the compile writes, in the file's order: its text is no JSON
 * record (`unread`); one of its members besides its roles (`member`), such as its fingerprint; a role of the compile,
 * whose own fields differ or which the committed file lacks (`role`); a role past the compile's (`extraRole`); a
 * program of a role, which differs or which the committed file lacks (`program`); a program past the role's
 * (`extraProgram`); or nowhere, the two reading alike in another layout (`layout`). A role or program is compared as a
 * layer reads it (served/json.ts servedFile), every type it names its own value, so a changed type parts the files at
 * the first program that names it.
 */
export type ServedParting =
	| { readonly kind: "unread" }
	| { readonly kind: "member"; readonly member: string }
	| { readonly kind: "role"; readonly role: string }
	| { readonly kind: "extraRole" }
	| { readonly kind: "program"; readonly role: string; readonly program: string }
	| { readonly kind: "extraProgram"; readonly role: string }
	| { readonly kind: "layout" }

/** Where a committed served file parts from the compile's, in words. */
export const servedPartingText = (part: ServedParting): string => {
	switch (part.kind) {
		case "unread":
			return "which does not read as a served file"
		case "member":
			return `first at its ${part.member}`
		case "role":
			return `first at role ${part.role}`
		case "extraRole":
			return "first at a role the compile does not hold"
		case "program":
			return `first at program ${part.program} of role ${part.role}`
		case "extraProgram":
			return `first at a program of role ${part.role} the compile does not hold`
		case "layout":
			return "in its layout alone"
	}
}

/** The member of a served file that holds its roles, which are compared role by role (roleParted). */
const rolesMember = "roles"

/**
 * A served file's text, held as its chunks, read as JSON (grizzle-text readJson) through the one reader of its JSON
 * form (served/json.ts servedFile), every value JSON cannot hold rebuilt and its frame checked; undefined for text that
 * is no JSON, or that the reader refuses. The committed text is anyone's to have edited: the reader refuses whatever
 * its frame does not hold, and every form it reads past the frame is the file's own.
 */
const revived = (text: TextChunks): ServedFile | undefined => {
	const json = readJson(text)
	if (!json.ok) {
		return undefined
	}
	const file = servedFile(json.value)
	return file.ok ? file.value : undefined
}

/**
 * The first place where the compile's list of named records, `ours`, and the committed file's, `theirs`, part, by
 * position: a record of ours that `parted` finds parted from the committed one at its position, or which the committed
 * list lacks (`missing`); else a record past ours that the committed list holds (`extra`); none where they read alike.
 */
const firstParted = <A extends { readonly name: string }>(
	ours: ReadonlyArray<A>,
	theirs: ReadonlyArray<A>,
	parted: (ours: A, theirs: A) => ServedParting | undefined,
	missing: (named: A) => ServedParting,
	extra: ServedParting
): ServedParting | undefined => {
	for (const [i, item] of ours.entries()) {
		const committed = theirs[i]
		const found = committed === undefined ? missing(item) : parted(item, committed)
		if (found !== undefined) {
			return found
		}
	}
	return theirs.length > ours.length ? extra : undefined
}

/** Where a committed role first parts from the compile's: its own fields, then its programs, in its order. */
const roleParted = (ours: ServedRoleForm, theirs: ServedRoleForm): ServedParting | undefined => {
	const { members: ourMembers, ...own } = ours
	const { members: theirMembers, ...their } = theirs
	return collectedEquals(own, their)
		? firstParted(
				ourMembers,
				theirMembers,
				(program, theirProgram) =>
					collectedEquals(program, theirProgram)
						? undefined
						: { kind: "program", role: ours.name, program: program.name },
				(program) => ({ kind: "program", role: ours.name, program: program.name }),
				{ kind: "extraProgram", role: ours.name }
			)
		: { kind: "role", role: ours.name }
}

/**
 * Where the committed served file's text `committed` first parts from `ours`, the text the compile writes, which it is
 * not (ServedParting). Both are read as a layer reads them (served/json.ts servedFile) and compared as the values read,
 * so a changed type parts the files at the first program that names it and nothing of the files' JSON form is read
 * here; the committed text is anyone's to have edited, and one no served file's reader reads is `unread`.
 */
export const servedDifference = (ours: TextChunks, committed: TextChunks): ServedParting => {
	const theirs = revived(committed)
	if (theirs === undefined) {
		return { kind: "unread" }
	}
	const own = revived(ours)
	if (own === undefined) {
		defect("the compile's own served file reads back")
	}
	const ownRecord: Readonly<Record<string, unknown>> = own
	const theirRecord: Readonly<Record<string, unknown>> = theirs
	const keys = [...new Set([...Object.keys(ownRecord), ...Object.keys(theirRecord)])].toSorted(
		compareStrings
	)
	for (const key of keys) {
		const found =
			key === rolesMember
				? firstParted(
						own.roles,
						theirs.roles,
						roleParted,
						(named) => ({ kind: "role", role: named.name }),
						{ kind: "extraRole" }
					)
				: collectedEquals(ownRecord[key], theirRecord[key])
					? undefined
					: ({ kind: "member", member: key } satisfies ServedParting)
		if (found !== undefined) {
			return found
		}
	}
	return { kind: "layout" }
}
