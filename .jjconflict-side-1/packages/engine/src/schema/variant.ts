/**
 * variant(name, roster, arms, checks?): a typed sum (ir/scalar.ts VariantType), one of a closed roster's arms, each a
 * heading of typed fields. A field of it holds one value: its arm's handle and a value of each of that arm's fields;
 * the installation stores it as one column of the variant's domain over its composite (physical/ddl/variants.ts).
 *
 * Its admission (variantField) reads what a JavaScript caller passes once (core/host.ts hostRead): the name, a declared
 * name; the roster, a closed relation's (schema/relation.ts closedRosterOf); and the arms, a plain record of at least
 * one arm, each named by a live handle of the roster, so the handles its arms name are the subset of the roster the
 * variant holds, every handle or some, as closedId(roster, { only }) holds one; each arm a plain record of field
 * descriptors a builder made (scalar/registry.ts describeField), each named by a declared name other than `tag`, which
 * names the arm itself in a value, of a type an arm holds (scalar/registry.ts isArmFieldType). Everything after it, the
 * checks, the terms and the spellings over the variant, reads the arms it admitted (readArms), each arm's fields one
 * record of their descriptors, and never the caller's record again. Its Description lists the arms in the roster's
 * handle order, so two spellings of one variant are one, and its column reads each arm's fields by their own
 * descriptors' columns.
 *
 * A query's union is homogeneous, its rules sharing the query's one heading; a heterogeneous need, rows of several
 * shapes in one result, is restated as one heading holding a variant cell (a census of every consumer, 2026-11-25,
 * found none to restate).
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { orThrow } from "#compiler/core/canonical.ts"
import { type Column, heldCodeColumn, variantColumn } from "#compiler/core/decoder.ts"
import { type CompileError, malformedDescription, ruleRefused } from "#compiler/core/errors.ts"
import { hostRead } from "#compiler/core/host.ts"
import { parseDeclaredName } from "#compiler/core/identity.ts"
import { captureLoc, childLoc, SourceLoc } from "#compiler/core/loc.ts"
import { type Built, builtMark } from "#compiler/core/phantom.ts"
import { deepFreeze, isPlainRecord, isRecord } from "#compiler/core/record.ts"
import {
	decodeDesc,
	type ExprDesc,
	type FieldDesc,
	type VariantSpellingDesc
} from "#compiler/ir/desc.ts"
import { type Roster, rosterOf } from "#compiler/ir/scalar.ts"
import type { RosterParts } from "#compiler/scalar/closed-id.ts"
import {
	computeCore,
	scalarTerm,
	armFieldTerm as armField,
	variantDigest,
	variantMake,
	variantTag
} from "#compiler/scalar/compute/builders.ts"
import { heldPredicate, typedTermOf } from "#compiler/scalar/compute/term.ts"
import {
	carrierSql,
	type Described,
	defineFieldWith,
	describeField,
	type ScalarEnv,
	scalarTypeOf,
	variantTagField
} from "#compiler/scalar/registry.ts"
import { ownValue } from "#compiler/schema/protocol.ts"
import { armSource, casesTerm } from "#compiler/schema/record.ts"
import { closedRosterOf } from "#compiler/schema/relation.ts"
import { rowHelpers } from "#compiler/schema/terms.ts"
import type {
	ArmHandles,
	VariantArms,
	VariantField,
	VariantValueOf
} from "#compiler/types/fields/field.ts"
import type { VariantSpelling } from "#compiler/types/schema/function.ts"
import type { AnyRoster } from "#compiler/types/schema/relation.ts"

/**
 * One arm as its admission read it: its handle, its fields, each by name with its descriptor, one frozen record in
 * declared order, and its check (ir/desc.ts VariantArmDesc `check`), none where the variant states none for it.
 */
interface VariantArmParts {
	readonly handle: string
	readonly fields: Readonly<Record<string, Described>>
	readonly check: ExprDesc | undefined
}

/** What a variant's admission read: its name, its roster's parts and its arms in the roster's handle order. */
interface VariantParts {
	readonly name: string
	readonly roster: RosterParts
	readonly arms: ReadonlyArray<VariantArmParts>
	readonly loc: SourceLoc
}

const malformed = (loc: SourceLoc, what: string): CompileError => malformedDescription(loc, what)

/** A function the schema's author passes, a check's or a cases' handler, called with one argument as the author wrote it. */
type AuthorCallback = (argument: unknown) => unknown

/**
 * One arm's fields, read from the caller's record: each a declared name other than `tag`, its descriptor a builder's,
 * held as one frozen record in the caller's order. A declared name never starts with a digit (core/identity.ts
 * parseNameCharacters), so the record keeps that order.
 */
const readArm = (
	arm: unknown,
	loc: SourceLoc
): Result.Result<Readonly<Record<string, Described>>, CompileError> => {
	if (!isPlainRecord(arm)) {
		return Result.err(malformed(loc, "an arm: a record of its fields' descriptors"))
	}
	const fields: Array<readonly [string, Described]> = []
	for (const name of Object.keys(arm)) {
		const fieldLoc = childLoc(loc, name)
		if (name === variantTagField) {
			return Result.err(
				ruleRefused(fieldLoc, "a variant arm's field is named apart from tag, which names its arm")
			)
		}
		if (!parseDeclaredName(name).ok) {
			return Result.err(malformed(fieldLoc, "an arm's field named by a declared name"))
		}
		const described = describeField(arm[name], fieldLoc)
		if (!described.ok) {
			return described
		}
		fields.push([name, described.value] as const)
	}
	return Result.ok(Object.freeze(Object.fromEntries(fields)))
}

/**
 * The arms the caller's record states, in the roster's handle order: each named by a live handle of the roster, the
 * subset the variant holds, each read by readArm; a record of none is refused where its Description is typed, which
 * holds a variant to at least one arm (scalar/registry.ts variantAt). Its reading runs the caller's code at most once
 * (hostRead): a value whose reading throws is refused.
 */
const readArms = (
	arms: unknown,
	roster: RosterParts,
	loc: SourceLoc
): ReadonlyArray<VariantArmParts> => {
	const read = orThrow(
		hostRead(
			() => malformed(loc, "a variant's arms whose properties can be read: no refusing proxy"),
			(): Result.Result<ReadonlyArray<VariantArmParts>, CompileError> => {
				if (!isPlainRecord(arms)) {
					return Result.err(
						malformed(
							loc,
							"a variant's arms: a record of arms, each named by a handle of its roster"
						)
					)
				}
				const handles = roster.roster.handles
				const keys = Object.keys(arms)
				if (keys.some((key) => !handles.includes(key))) {
					return Result.err(
						ruleRefused(
							loc,
							"a variant holds at least one arm, each named by a handle of its roster"
						)
					)
				}
				const out: Array<VariantArmParts> = []
				for (const handle of handles.filter((h) => keys.includes(h))) {
					const fields = readArm(arms[handle], childLoc(loc, handle))
					if (!fields.ok) {
						return fields
					}
					out.push({ handle, fields: fields.value, check: undefined })
				}
				return Result.ok(out)
			}
		)
	)
	return read
}

/**
 * The environment a variant's descriptor resolves its rosters in: its tag's, which its roster's parts type, and each
 * roster an arm's field reads, a closed id's or a set's, which that field's own descriptor typed.
 */
const variantEnv = (parts: VariantParts): ScalarEnv => {
	const rosters = new Map<string, Roster>()
	for (const arm of parts.arms) {
		for (const described of Object.values(arm.fields)) {
			const roster = rosterOf(described.scalar)
			if (roster !== undefined) {
				rosters.set(roster.closed, roster)
			}
		}
	}
	return {
		kind: "builder",
		roster: (name) =>
			name === parts.roster.roster.closed ? parts.roster.env.roster(name) : rosters.get(name)
	}
}

/** The Description of a variant (ir/desc.ts FieldDesc variant): its name, its roster and its arms' fields' descriptors. */
const variantDesc = (parts: VariantParts): FieldDesc => ({
	kind: "variant",
	name: parts.name,
	roster: parts.roster.roster.closed,
	arms: parts.arms.map((arm) => ({
		handle: arm.handle,
		fields: Object.entries(arm.fields).map(([name, described]) => ({ name, desc: described.desc })),
		check: arm.check
	}))
})

/** The column of a variant: its tag's roster and each arm's fields' columns (core/decoder.ts variantColumn). */
const variantColumnOf = <A>(parts: VariantParts): Column<A> =>
	variantColumn<A>(
		parts.roster.roster.closed,
		parts.arms.map((arm) => ({
			handle: arm.handle,
			fields: Object.entries(arm.fields).map(
				([name, described]) => [name, described.column] as const
			)
		}))
	)

/**
 * `parts` with each check `checks` states (variant's fourth argument): a record of at most one predicate callback per
 * handle of an arm with a field, each given a row of that arm's fields of the variant's VALUE as terms, each carried by
 * its field's descriptor as readArms admitted it, beside the row helpers a row check compares them with
 * (schema/terms.ts rowHelpers), and recorded as the predicate it returns, a predicate over VALUE that reads that arm's
 * fields alone, which the variant's domain's CHECK holds under the arm's code (physical/ddl/variants.ts). The VALUE is
 * of the type of the variant's Description without checks, whose refusal the variant's own definition throws where no
 * check is stated (variantField). Its reading runs the caller's code at most once (core/host.ts hostRead), each callback
 * once.
 */
const armChecks = (parts: VariantParts, checks: unknown): VariantParts => {
	if (checks === undefined) {
		return parts
	}
	const scalar = orThrow(scalarTypeOf(deepFreeze(variantDesc(parts)), variantEnv(parts), parts.loc))
	const loc = childLoc(parts.loc, "checks")
	const read = orThrow(
		hostRead(
			() => malformed(loc, "a variant's checks whose properties can be read: no refusing proxy"),
			(): Result.Result<ReadonlyArray<readonly [string, AuthorCallback]>, CompileError> => {
				if (!isPlainRecord(checks)) {
					return Result.err(
						malformed(loc, "a variant's checks: a record of a predicate callback per arm")
					)
				}
				const out: Array<readonly [string, AuthorCallback]> = []
				for (const handle of Object.keys(checks)) {
					const callback = checks[handle]
					const arm = parts.arms.find((a) => a.handle === handle)
					if (
						arm === undefined ||
						Object.keys(arm.fields).length === 0 ||
						typeof callback !== "function"
					) {
						return Result.err(
							malformed(
								childLoc(loc, handle),
								"a predicate callback (arm) => predicate of an arm of the variant with a field"
							)
						)
					}
					out.push([
						handle,
						(row: unknown): unknown => Reflect.apply(callback, undefined, [row])
					] as const)
				}
				return Result.ok(out)
			}
		)
	)
	const value = scalarTerm({ kind: "value" }, scalar, {
		column: variantColumnOf(parts),
		sql: carrierSql.variant
	})
	const stated = new Map(read)
	return {
		...parts,
		arms: parts.arms.map((arm): VariantArmParts => {
			const callback = stated.get(arm.handle)
			if (callback === undefined) {
				return arm
			}
			const row: Record<string, unknown> = { ...rowHelpers }
			for (const [name, field] of Object.entries(arm.fields)) {
				row[name] = armField(value, arm.handle, name, field)
			}
			const built = callback(Object.freeze(row))
			const expr = heldPredicate(built)
			if (expr === undefined) {
				throw malformed(
					childLoc(loc, arm.handle),
					"a predicate built from the arm's fields' comparisons, or a boolean term"
				)
			}
			const owned = orThrow(decodeDesc("expr", expr))
			return { ...arm, check: owned }
		})
	}
}

/** The loc a variant's diagnostics name it by. */
const variantLoc = (name: unknown): SourceLoc =>
	SourceLoc(`variant(${typeof name === "string" ? name : "?"})`, [])

/** A cases branch's value as its handler returned it: a term, or a JavaScript value, which takes the other branch's type. */
const isTerm = (value: unknown): boolean => typedTermOf(value) !== undefined

/**
 * `cases(x, handlers)` over a variant (variantField): one term per arm, a handler for every arm, each given the arm's
 * fields of `x` as terms, each carried by its field's descriptor as readArms admitted it, its tag read by `tagColumn`,
 * the variant's: `CASE x.tag WHEN … END`, the last arm the ELSE, so the case analysis is exhaustive by construction and
 * an arm's field is read only in its own branch. A branch whose handler returns a JavaScript value takes the other
 * branches' type; some branch is a term, which the result's type and carrier are read from.
 */
const variantCases = (
	parts: VariantParts,
	tagColumn: Column<string>
): ((value: unknown, handlers: unknown) => Readonly<Record<string, unknown>>) => {
	return (value, handlers) => {
		const loc = childLoc(parts.loc, "cases")
		const read = orThrow(
			hostRead(
				() => malformed(loc, "a cases's handlers whose properties can be read: no refusing proxy"),
				(): Result.Result<
					ReadonlyArray<readonly [VariantArmParts, AuthorCallback]>,
					CompileError
				> => {
					if (!isPlainRecord(handlers)) {
						return Result.err(malformed(loc, "a handler for each arm of the variant"))
					}
					const handles = parts.arms.map((arm) => arm.handle)
					const keys = Object.keys(handlers)
					if (keys.length !== handles.length || keys.some((key) => !handles.includes(key))) {
						return Result.err(
							malformed(loc, `a handler for each arm of the variant: ${handles.join(", ")}`)
						)
					}
					const paired: Array<readonly [VariantArmParts, AuthorCallback]> = []
					for (const arm of parts.arms) {
						const handler = handlers[arm.handle]
						if (typeof handler !== "function") {
							return Result.err(
								malformed(childLoc(loc, arm.handle), "a function of the arm's fields")
							)
						}
						paired.push([
							arm,
							(fields: unknown): unknown => Reflect.apply(handler, undefined, [fields])
						] as const)
					}
					return Result.ok(paired)
				}
			)
		)
		const branches = read.map(([arm, handler]) => {
			const fields = Object.fromEntries(
				Object.entries(arm.fields).map(
					([name, field]) => [name, armField(value, arm.handle, name, field)] as const
				)
			)
			const branch = handler(Object.freeze(fields))
			return [arm.handle, branch] as const
		})
		const tag = variantTag(value, tagColumn)
		const [last, ...earlier] = branches.toReversed()
		if (last === undefined) {
			throw malformed(loc, "a variant of at least one arm")
		}
		let folded: unknown = last[1]
		for (const [handle, branch] of earlier) {
			if (isTerm(branch)) {
				folded = computeCore.cond(computeCore.eq(tag, handle), branch, folded)
			} else if (isTerm(folded)) {
				folded = computeCore.cond(computeCore.ne(tag, handle), folded, branch)
			} else {
				throw malformed(
					childLoc(loc, handle),
					"a term in some branch of a cases: two literals alone type no term; state one as Type.literal(type, value)"
				)
			}
		}
		if (!isTerm(folded) || !isRecord(folded)) {
			throw malformed(loc, "a term in some branch of a cases, which its type is read from")
		}
		return folded
	}
}

/**
 * A variant's spellings in a declared function's body (ir/desc.ts VariantSpellingDesc), each a value fn.body takes as
 * a placeholder: `code(handle)`, the code of an arm; `attribute(handle, field)`, the attribute an arm's field's value
 * is; `of(handle, fields)`, a value of an arm, `fields` exactly the arm's, each the SQL text of its value. A handle no
 * arm holds (armOf), a field the arm lacks, or a record of fields not exactly the arm's is refused at `label`'s
 * spelling, so no spelling names an attribute or a code the variant does not hold. Its reading of `fields` runs the
 * caller's code at most once (core/host.ts hostRead).
 */
const variantSpellings = (
	variant: FieldDesc,
	label: string,
	armOf: (handle: unknown, label: string) => VariantArmParts
): {
	readonly code: (handle: unknown) => VariantSpelling
	readonly attribute: (handle: unknown, field: unknown) => VariantSpelling
	readonly of: (handle: unknown, fields: unknown) => VariantSpelling
} => {
	const fieldNames = (arm: VariantArmParts): string => Object.keys(arm.fields).join(", ")
	const spelling = (desc: VariantSpellingDesc): VariantSpelling =>
		ownValue({
			kind: "spelling",
			value: { ...builtMark, kind: "spelling" },
			desc: Object.freeze(desc),
			content: undefined
		})
	return Object.freeze({
		code: (handle: unknown) =>
			spelling({ kind: "code", variant, handle: armOf(handle, `${label} code`).handle }),
		attribute: (handle: unknown, field: unknown) => {
			const arm = armOf(handle, `${label} attribute`)
			if (typeof field !== "string" || !Object.hasOwn(arm.fields, field)) {
				throw malformed(
					captureLoc(`${label} attribute`, []),
					`a field of the arm ${arm.handle}: ${fieldNames(arm)}`
				)
			}
			return spelling({ kind: "attribute", variant, handle: arm.handle, field })
		},
		of: (handle: unknown, fields: unknown) => {
			const arm = armOf(handle, `${label} of`)
			const names = Object.keys(arm.fields)
			const refused = (): CompileError =>
				malformed(
					captureLoc(`${label} of`, []),
					`the SQL text of each field of the arm ${arm.handle}, exactly: ${fieldNames(arm)}`
				)
			const read = orThrow(
				hostRead(
					refused,
					(): Result.Result<
						ReadonlyArray<{ readonly name: string; readonly sql: string }>,
						CompileError
					> => {
						if (
							!isPlainRecord(fields) ||
							Object.keys(fields).length !== names.length ||
							names.some((name) => typeof fields[name] !== "string")
						) {
							return Result.err(refused())
						}
						return Result.ok(names.map((name) => ({ name, sql: String(fields[name]) })))
					}
				)
			)
			return spelling({ kind: "of", variant, handle: arm.handle, fields: read })
		}
	})
}

/**
 * The source of the fields of one arm of a variant's value, the query builders' (query/build/call.ts armRows), which
 * the public barrel passes variantField (public/fields.ts variant): the schema loads none of the query builders.
 */
type ArmRows = (variant: FieldDesc, arm: VariantArmParts, value: unknown, label: string) => Built

/**
 * variant(name, roster, arms, checks?) as its public constructor states it (public/fields.ts variant): the descriptor
 * of the variant its admission read once, frozen (see the header), holding the name, roster and arms it was given.
 * `extra` is the arguments after `checks`, which a JavaScript caller alone writes, refused.
 *
 * Its tag is a closed id of the handles its arms name, in the roster's order, as closedId(roster, { only }) is of its
 * subset's: its column delivers those, the roster's own handles, shared, where an arm names every one, as an
 * unrestricted closed id's does (scalar/closed-id.ts closedIdField). Its members are made of its forms
 * (scalar/registry.ts defineFieldWith), so make types the value it makes by them, never by the descriptor they are
 * members of; each term over an arm, `arm`, the spellings and cases, finds the arm by its handle in one map of the
 * admitted arms, refusing a handle no arm holds, and reads its fields' descriptors as readArms admitted them.
 */
export const variantField = <
	const Name extends string,
	C extends AnyRoster,
	const Arms extends VariantArms<C>
>(
	name: Name,
	roster: C,
	arms: Arms,
	checks: unknown,
	extra: ReadonlyArray<unknown>,
	armRows: ArmRows
): VariantField<Name, C, Arms> => {
	const loc = variantLoc(name)
	if (extra.length > 0) {
		throw malformed(
			captureLoc(loc.label, []),
			"variant(name, roster, arms) or variant(name, roster, arms, checks)"
		)
	}
	const admitted = closedRosterOf(roster, loc.label)
	const parts = armChecks(
		{ name, roster: admitted, arms: readArms(arms, admitted, loc), loc },
		checks
	)
	const handles = admitted.roster.handles
	const tagColumn = heldCodeColumn<ArmHandles<C, Arms>>(
		admitted.roster.closed,
		parts.arms.length === handles.length ? handles : parts.arms.map((arm) => arm.handle)
	)
	const byHandle = new Map<unknown, VariantArmParts>(
		parts.arms.map((arm) => [arm.handle, arm] as const)
	)
	/** The arm `handle` names, which the call `label` names passes: a handle no arm holds is refused. */
	const armOf = (handle: unknown, label: string): VariantArmParts => {
		const arm = byHandle.get(handle)
		if (arm === undefined) {
			throw malformed(
				captureLoc(label, []),
				`an arm of the variant: ${parts.arms.map((a) => a.handle).join(", ")}`
			)
		}
		return arm
	}
	const cases = variantCases(parts, tagColumn)
	const column = variantColumnOf<VariantValueOf<Arms>>(parts)
	const armLabel = `variant ${name}.arm`
	return defineFieldWith(
		{},
		carrierSql.variant,
		variantDesc(parts),
		(
			forms
		): Pick<
			VariantField<Name, C, Arms>,
			| "name"
			| "roster"
			| "arms"
			| "arm"
			| "code"
			| "attribute"
			| "of"
			| "tag"
			| "digest"
			| "make"
			| "cases"
			| "column"
		> => {
			const carrier = { ...forms, column }
			const spellings = variantSpellings(forms.desc, `variant ${name}`, armOf)
			return {
				name,
				roster,
				arms,
				arm: (value, handle) =>
					armSource(armRows(forms.desc, armOf(handle, armLabel), value, armLabel)),
				code: spellings.code,
				attribute: spellings.attribute,
				of: spellings.of,
				tag: (value) => variantTag(value, tagColumn),
				digest: (value) => variantDigest(value),
				make: (handle, fields) => variantMake(carrier, handle, fields),
				cases: (value, handlers) => casesTerm(cases(value, handlers)),
				column
			}
		},
		loc,
		variantEnv(parts)
	)
}
