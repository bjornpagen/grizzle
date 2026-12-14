/**
 * Every function of grizzle's public surface a JavaScript caller can reach is a builder the one boundary made
 * (core/builder.ts builder), which refuses an argument list of a count its types forbid as MalformedDescription before
 * the builder reads any, or a value excused here with its reason; so no builder ignores an argument it was given, as
 * str.bytes(n, pattern) once did, building any text of at most n bytes. The box is every function the authoring entry
 * (packages/engine/src/index.ts, which @bjornpagen/grizzle re-exports whole) and the dynamic entry
 * (public/dynamic.ts) export, and each function member of an export, so a builder a barrel gains is in the box, and
 * made by the boundary or excused, the day it lands. Each builder is called with a count drawn from those its declared
 * arity refuses: one short of its required arguments, or one or two past its last parameter.
 *
 * Oracle: the builders' own promise (public/fields.ts, schema/api.ts): a malformed argument from a JavaScript caller,
 * one the types forbid, is MalformedDescription, thrown synchronously.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec } from "effect"
import { declaredBuilder } from "#compiler/core/builder.ts"
import * as Authoring from "#compiler/index.ts"
import * as Dynamic from "#compiler/public/dynamic.ts"
import { throwsRefused } from "#test/support/assert.ts"
import { argumentsOf } from "#test/support/list.ts"

/** The entries whose functions the box holds, by the name a path starts with. */
const entries: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
	g: Authoring,
	dynamic: Dynamic
}

/**
 * The exports that are no builder, each with its reason: a host value's class, whose constructor and statics make and
 * read values, never a description, an error class a caller matches on, and a reader of a value, which builds nothing
 * and is the engine's own on its hot paths, where a boundary would cost a trap per call.
 */
const excused: Readonly<Record<string, string>> = {
	Numeric: "the exact decimal host value's class",
	Money: "the money host value's class",
	Uuid: "the uuid host value's parse",
	Inet: "the inet host value's parse",
	Cidr: "the cidr host value's parse",
	Vector: "pgvector's host value's class",
	Sha256: "the digest host value's class",
	Sqlstate: "the SQLSTATE value's parse",
	CompileError: "the compiler's error class",
	EncodingFailure: "the codec's error class",
	conversionOf: "a reader of a name, building nothing: the engine's own name parser",
	nameFaultText: "a reader of a name's fault, building nothing",
	parseDeclaredName: "a reader of a name, building nothing: the engine's own name parser",
	parseInstallationKey:
		"a reader of an installation's key, building nothing: the engine's own key parser",
	installationKeyFaultText: "a reader of an installation key's fault, building nothing",
	floatBits: "a reader of a float8's bits, building nothing"
}

/**
 * A function of the box: its path, its entry's name then its own, its own path, its export's name, its value, and its
 * call with a list of arguments.
 */
interface Member {
	readonly path: string
	readonly own: string
	readonly exported: string
	readonly value: unknown
	readonly call: (args: ReadonlyArray<string>) => unknown
}

/** `f` called with `args`, as a JavaScript caller calls it. */
const called = (f: Parameters<typeof Reflect.apply>[0], args: ReadonlyArray<string>): unknown => {
	const built: unknown = Reflect.apply(f, undefined, argumentsOf(args))
	return built
}

/** Every function an entry exports, and each function member of an export, a level deep. */
const members: ReadonlyArray<Member> = Arr.flatMap(Rec.toEntries(entries), ([entry, barrel]) =>
	Arr.flatMap(Rec.toEntries(barrel), ([name, value]): ReadonlyArray<Member> => {
		const holder: object | undefined =
			typeof value === "function" || (typeof value === "object" && value !== null)
				? value
				: undefined
		const inner = Arr.flatMap(
			holder === undefined ? [] : Reflect.ownKeys(holder),
			(member): ReadonlyArray<Member> => {
				const held: unknown =
					holder !== undefined && typeof member === "string"
						? Reflect.get(holder, member)
						: undefined
				return typeof member === "string" && member !== "prototype" && typeof held === "function"
					? [
							{
								path: `${entry}.${name}.${member}`,
								own: `${name}.${member}`,
								exported: name,
								value: held,
								call: (args) => called(held, args)
							}
						]
					: []
			}
		)
		return [
			...(typeof value === "function"
				? [
						{
							path: `${entry}.${name}`,
							own: name,
							exported: name,
							value,
							call: (args: ReadonlyArray<string>) => called(value, args)
						}
					]
				: []),
			...inner
		]
	})
)

const [firstPath, ...otherPaths] = Arr.sort(
	Arr.map(members, (m) => m.path),
	Order.String
)
const paths: ReadonlyArray<string> & Readonly<{ 0: string }> = [
	defined(firstPath, "a path of the box"),
	...otherPaths
]

/** The function of the box at `path`. */
const memberAt = (path: string): Member =>
	defined(
		Option.getOrUndefined(Arr.findFirst(members, (m) => m.path === path)),
		`${path} is a function of the box`
	)

/** The argument counts the builder at `path` refuses: one short of its fewest, and one and two past its most. */
const refusedCounts = (path: string): ReadonlyArray<number> => {
	const declared = declaredBuilder(memberAt(path).value)
	if (declared === undefined) {
		return []
	}
	const [fewest, most] = declared.arity
	return [...(fewest > 0 ? [fewest - 1] : []), ...(most === undefined ? [] : [most + 1, most + 2])]
}

/** A path of the box and a count of arguments its builder refuses, none for a function excused. */
const cases = finite((source) => {
	const path = source.draw(element(paths))
	const [first, ...rest] = refusedCounts(path)
	return [path, first === undefined ? 0 : source.draw(element([first, ...rest]))] as const
})

/**
 * Every function of the public surface is a builder the boundary made under its own path, which refuses each count
 * its arity forbids, or an export excused with its reason, and none is both.
 */
export const everyFunctionOfThePublicSurfaceIsABuilderThatRefusesAnArgumentCountItsTypesForbid =
	property.exhaust(cases, {
		needs: {},
		situations: ["short of its fewest", "past its most", "excused"],
		check:
			(_, k: Case<"short of its fewest" | "past its most" | "excused">) =>
			([path, count]) =>
				Effect.sync(() => {
					const member = memberAt(path)
					const declared = declaredBuilder(member.value)
					const reason = excused[member.exported]
					assert.ok(
						(declared === undefined) !== (reason === undefined),
						`${path} is a builder the boundary made or excused, never both and never neither`
					)
					if (declared === undefined) {
						k.note("excused")
						return
					}
					assert.equal(member.own, declared.path, `${path} is made under its own path`)
					k.note(count < declared.arity[0] ? "short of its fewest" : "past its most")
					throwsRefused(
						() => member.call(Array.from({ length: count }, () => "extra")),
						"MalformedDescription",
						`${path} refuses ${count} arguments`
					)
				}),
		oracle: {
			kind: "specification",
			name: "public/fields.ts, schema/api.ts: a JavaScript caller's malformed argument, one the types forbid, is MalformedDescription"
		},
		box: "every function the authoring and dynamic entries export, their function members among them, each with every count its arity refuses",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/builder.ts",
				original: "given > (arity[1] ?? Number.POSITIVE_INFINITY)",
				replacement: "given > (arity[1] ?? Number.POSITIVE_INFINITY) + 1",
				why: "A builder admits one argument past its last parameter, ignoring it: str.bytes(4, str.regex('^a+$')) builds any text of at most 4 bytes."
			},
			{
				file: "packages/engine/src/core/builder.ts",
				original: "given < arity[0] || ",
				replacement: "",
				why: "A builder is called short of its required arguments, reading undefined for them."
			}
		]
	})
