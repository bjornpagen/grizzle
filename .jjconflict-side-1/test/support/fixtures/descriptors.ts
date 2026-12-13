/**
 * Field descriptors as a JavaScript caller builds them: the public domain and range over the admission cores
 * (scalar/domain.ts domainParts, scalar/range.ts rangeField), every argument unknown, so a test passes what the
 * public types forbid and meets the refusals the admission cores raise. Each defines its descriptor through the
 * registry (scalar/registry.ts defineField), so the schema builders admit it as a builder-made descriptor.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { type Column, hostColumn } from "#compiler/core/decoder.ts"
import { type CompileError, malformedDescription } from "#compiler/core/errors.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import { descText, type ExprDesc } from "#compiler/ir/desc.ts"
import { domainParts } from "#compiler/scalar/domain.ts"
import { fixedRangeField, rangeField } from "#compiler/scalar/range.ts"
import {
	carrierSql,
	type Descriptor,
	defineField,
	describeField
} from "#compiler/scalar/registry.ts"

interface DomainDescriptor extends Descriptor {
	readonly name: string
	/** The descriptor the caller passed, unchanged: a str.regex field keeps its pattern. */
	readonly base: object
	readonly predicate: ExprDesc | undefined
}

/**
 * A domain's descriptor from its admitted parts, with the domain's members; its column is the base's, read as the
 * host type (core/decoder.ts hostColumn). `rest` is what follows the base. describeField admitted `base`, so it is an
 * object or a function: the public `base` member is the caller's descriptor itself, and an unowned str.regex field keeps
 * its pattern.
 */
export const admitDomain = (
	name: unknown,
	base: unknown,
	rest: ReadonlyArray<unknown>
): DomainDescriptor => {
	const parts = domainParts(name, base, rest)
	if (base === null || (typeof base !== "object" && typeof base !== "function")) {
		throw malformedDescription(captureLoc(`domain ${parts.name} base`, []), "a field descriptor")
	}
	const column: Column<unknown> = hostColumn(parts.base.column)
	return defineField(
		{},
		parts.sql,
		parts.desc,
		{ name: parts.name, base, predicate: parts.predicate, column },
		parts.loc,
		parts.env
	)
}

/**
 * domain(key, name, base) or domain(key, name, base, predicate), past its key, as a JavaScript caller passes the rest
 * (admitDomain): a fixture's domain is under no key, which its descriptor never holds.
 */
export const domainDescriptor = (
	name: unknown,
	base: unknown,
	...rest: ReadonlyArray<unknown>
): DomainDescriptor => admitDomain(name, base, rest)

/** range(endpoint), as a JavaScript caller calls it, its arguments past the endpoint `rest` (scalar/range.ts rangeField). */
export const rangeDescriptor = (endpoint: unknown, ...rest: ReadonlyArray<unknown>) =>
	rangeField(endpoint, (carrier) => carrierSql[carrier], rest)

/**
 * range.fixed(endpoint, width), as a JavaScript caller calls it, its arguments past the width `rest` (scalar/range.ts
 * fixedRangeField): the descriptor holds the width it was given, as given, and its Description the normalized width.
 */
export const fixedRangeDescriptor = (
	endpoint: unknown,
	width: unknown,
	...rest: ReadonlyArray<unknown>
) => fixedRangeField(endpoint, width, (carrier) => carrierSql[carrier], rest)

/**
 * Descriptor identity is Description identity: aliases normalize at construction, so two descriptors are the same
 * declaration exactly when their FieldDescs are canonically equal.
 */
export const fieldIdentity = (value: unknown): Result.Result<string, CompileError> =>
	Result.flatMap(describeField(value, SourceLoc("field identity", [])), (d) => descText(d.desc))
