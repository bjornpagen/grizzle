/** What the properties of claims.test.ts read: its spaces, models and helpers. */

import { boolean, constant, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { type TypedContext, typedContext } from "#adapter/db/claims.ts"
import { checkedReality, unservedReading } from "#compiler/analysis/schema.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { parseSchemaInput } from "#compiler/program/input.ts"
import { schemaArtifacts } from "#compiler/program/schema.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { ownInput } from "#test/support/policy.ts"
import { buildInstall } from "#test/support/worlds/execute/build.ts"
import { docsBase, docsInstall } from "#test/support/worlds/model/bases/docs.ts"
import { rosterMembers } from "#test/support/worlds/model/rosters.ts"
import type { ContextSpec, FieldSpec, RoleSpec } from "#test/support/worlds/model/types.ts"

/** The member role's spec, whose contexts the model decodes through. */
export const memberSpec: RoleSpec = Option.getOrThrowWith(
	Arr.findFirst(docsInstall.roles, (r) => r.name === "member"),
	() => new Error("the documents install has no member role")
)

/**
 * Grizzle's own typed contexts for the member role, built from its public role value through the engine, as Db.open
 * builds them: no PostgreSQL, so claimsOf is driven on the host alone.
 */
/** The member role's public value, built through the engine as an application builds it. */
const memberRole = (
	await buildInstall(docsInstall, docsBase.name).pipe(Effect.orDie, Effect.runPromise)
).roles["member"]

export const memberContexts: ReadonlyArray<TypedContext> = (() => {
	const role = memberRole
	const input = parseSchemaInput(role)
	if (!input.ok || input.value.kind !== "role") {
		throw new Error("the member role did not parse as a role")
	}
	const artifacts = schemaArtifacts(input.value, {
		codes: firstCodebook(rostersOf(succeeded(ownInput(input.value), "the member role's base"))),
		planAdvice: "pinned",
		key: testKey
	})
	if (!artifacts.ok) {
		throw new Error(`the member role did not compile: ${artifacts.error.message}`)
	}
	const world = artifacts.value.world
	const contexts = world.kind === "role" ? Rec.values(world.named.owned.contexts) : []
	const checked = checkedReality(artifacts.value.owned, unservedReading)
	if (!checked.ok) {
		throw new Error(`the member role's schema did not check: ${checked.error.message}`)
	}
	return Arr.map(contexts, (context) =>
		typedContext(
			context,
			(field) => checked.value.fieldType(field, SourceLoc(`context ${context.name}`, [])),
			artifacts.value.names.codes
		)
	)
})()

/** The member role's contexts as the model declares them, by name. */
const contextsByName: ReadonlyArray<ContextSpec> = Arr.filter(docsBase.contexts, (c) =>
	Arr.some(["Session", "Tenant"], (name) => name === c.name)
)

const sessionSpec = Option.getOrThrowWith(
	Arr.findFirst(contextsByName, (c) => c.name === "Session"),
	() => new Error("no Session context")
)

const tenantSpec = Option.getOrThrowWith(
	Arr.findFirst(contextsByName, (c) => c.name === "Tenant"),
	() => new Error("no Tenant context")
)

/** Where a member is placed in an object: as its own property, on the object's prototype, or not at all. */
type Placement = "own" | "inherited" | "absent"

const placements: Arr.NonEmptyReadonlyArray<Placement> = ["own", "inherited", "absent"]

/**
 * A value for a field, or a read of it that throws: the shapes a verify's object can carry at a claim field, a throwing
 * read the one a JSON payload cannot.
 */
type ValueKind =
	| "valid"
	| "wrong-type"
	| "nul"
	| "surrogate"
	| "pattern-miss"
	| "unsafe-int"
	| "int8-string"
	| "int8-out-of-range"
	| "huge"
	| "getter"
	| "throws"

/** A text value of each kind, or none when the kind does not apply to a text field. */
const textValue = (kind: ValueKind): Option.Option<unknown> => {
	switch (kind) {
		case "valid":
			return Option.some("u_abc")
		case "wrong-type":
			return Option.some(5)
		case "nul":
			return Option.some("u_a\u0000b")
		case "surrogate":
			return Option.some(`u_${String.fromCharCode(0xd800)}`)
		case "pattern-miss":
			return Option.some("U_NOT")
		case "huge":
			return Option.some(Str.repeat(100_000)("u"))
		case "getter":
			return Option.some("u_get")
		case "unsafe-int":
		case "int8-string":
		case "int8-out-of-range":
		case "throws":
			return Option.none()
	}
}

/** A uuid value of each kind, or none when the kind does not apply to a uuid field. */
const uuidValue = (kind: ValueKind): Option.Option<unknown> => {
	switch (kind) {
		case "valid":
			return Option.some("00000000-0000-4000-8000-00000000000a")
		case "wrong-type":
			return Option.some(true)
		case "pattern-miss":
			return Option.some("not-a-uuid")
		case "getter":
			return Option.some("00000000-0000-4000-8000-00000000000b")
		case "nul":
		case "surrogate":
		case "huge":
		case "unsafe-int":
		case "int8-string":
		case "int8-out-of-range":
		case "throws":
			return Option.none()
	}
}

/** An integer value of each kind, or none when the kind does not apply to an integer, serial or domain field. */
const integerValue = (kind: ValueKind): Option.Option<unknown> => {
	switch (kind) {
		case "valid":
			return Option.some(5)
		case "wrong-type":
			return Option.some("nope")
		case "int8-string":
			return Option.some("123")
		case "unsafe-int":
			return Option.some(Number.MAX_SAFE_INTEGER + 2)
		case "int8-out-of-range":
			return Option.some("9223372036854775808")
		case "getter":
			return Option.some(7)
		case "nul":
		case "surrogate":
		case "pattern-miss":
		case "huge":
		case "throws":
			return Option.none()
	}
}

/** A value of each kind for a field of `domain`, of the docs base; none when the kind does not apply to the domain. */
const valueOf = (domain: FieldSpec["domain"], kind: ValueKind): Option.Option<unknown> => {
	switch (domain.kind) {
		case "text":
			return textValue(kind)
		case "uuid":
			return uuidValue(kind)
		case "integer":
		case "domain":
			return integerValue(kind)
		case "boolean":
			return kind === "valid"
				? Option.some(true)
				: kind === "wrong-type"
					? Option.some("x")
					: Option.none()
		case "handle":
			return kind === "valid"
				? Option.some(rosterMembers(docsBase, domain.closed)[0])
				: kind === "wrong-type"
					? Option.some(0)
					: Option.none()
		case "range":
			return Option.none()
	}
}

/**
 * How a member is read: a plain value, a stable getter that returns it, or a getter whose read throws (shapes JSON
 * cannot carry).
 */
type Read =
	| { readonly kind: "value"; readonly value: unknown }
	| { readonly kind: "getter"; readonly value: unknown }
	| { readonly kind: "throws" }

/** A member of an object: its key and how it is read. */
type Member = { readonly key: string; readonly read: Read }

/** A fresh object with no prototype, the sanctioned null-prototype literal, never the __proto__ accessor. */
const nullObject = (): Record<string, unknown> => ({ __proto__: null })

/** The descriptor of a member read as `read`. */
const descriptorOf = (read: Read): PropertyDescriptor => {
	switch (read.kind) {
		case "value":
			return { value: read.value, enumerable: true, writable: true, configurable: true }
		case "getter":
			return { get: () => read.value, enumerable: true, configurable: true }
		case "throws":
			return {
				get: () => {
					throw new Error("the claim property's read throws on purpose")
				},
				enumerable: true,
				configurable: true
			}
	}
}

/** Defines `m` on `object` as an own enumerable property, read as its Read says. */
const defineMember = (object: object, m: Member): void => {
	Object.defineProperty(object, m.key, descriptorOf(m.read))
}

/** The object with `members` as own properties and `inherited` on a null-prototype prototype, never through __proto__. */
const objectWith = (
	members: ReadonlyArray<Member>,
	inherited: ReadonlyArray<Member>
): Readonly<Record<string, unknown>> => {
	const proto = nullObject()
	for (const m of inherited) {
		defineMember(proto, m)
	}
	const object = nullObject()
	Object.setPrototypeOf(object, proto)
	for (const m of members) {
		defineMember(object, m)
	}
	return object
}

/**
 * How a context's claim object sits in the payload (meaningful only for an object claim like Tenant): its own key, one
 * whose read throws among them.
 */
type ObjectPlacement = "own" | "inherited" | "absent" | "null" | "array" | "non-object" | "throws"

const objectPlacements: Arr.NonEmptyReadonlyArray<ObjectPlacement> = [
	"own",
	"inherited",
	"absent",
	"null",
	"array",
	"non-object",
	"throws"
]

/** One context's members, placed by field, as own and inherited lists of the object that holds them. */
interface Placed {
	readonly own: ReadonlyArray<Member>
	readonly inherited: ReadonlyArray<Member>
}

/** A context's fields placed into own and inherited members, by a placement and value kind per field. */
const placeFields = (
	context: ContextSpec,
	draw: (field: FieldSpec) => {
		readonly placement: Placement
		readonly kind: ValueKind
		readonly getter: boolean
	}
): Placed => {
	const own: Array<Member> = []
	const inherited: Array<Member> = []
	for (const field of context.fields) {
		const { placement, kind, getter } = draw(field)
		if (placement === "absent") {
			continue
		}
		const read: Option.Option<Read> =
			kind === "throws"
				? Option.some({ kind: "throws" })
				: Option.map(valueOf(field.domain, kind), (value): Read =>
						getter ? { kind: "getter", value } : { kind: "value", value }
					)
		if (Option.isNone(read)) {
			continue
		}
		const member: Member = { key: field.name, read: read.value }
		if (placement === "own") {
			own.push(member)
		} else {
			inherited.push(member)
		}
	}
	return { own, inherited }
}

/** A draw of one field's placement, value kind and whether it is read through a getter. */
const fieldDraw: Gen<{
	readonly placement: Placement
	readonly kind: ValueKind
	readonly getter: boolean
}> = (source) => ({
	placement: source.draw(element(placements)),
	kind: source.draw(
		element<ValueKind>([
			"valid",
			"wrong-type",
			"nul",
			"surrogate",
			"pattern-miss",
			"unsafe-int",
			"int8-string",
			"int8-out-of-range",
			"huge",
			"getter",
			"throws"
		])
	),
	getter: source.draw(boolean)
})

/** A whole payload draw: the session fields, the tenant object's placement, and the tenant fields when it is an object. */
interface Draw {
	readonly session: ReadonlyArray<{
		readonly field: FieldSpec
		readonly placement: Placement
		readonly kind: ValueKind
		readonly getter: boolean
	}>
	readonly tenantPlacement: ObjectPlacement
	readonly tenant: ReadonlyArray<{
		readonly field: FieldSpec
		readonly placement: Placement
		readonly kind: ValueKind
		readonly getter: boolean
	}>
}

const drawFor =
	(
		fields: Arr.NonEmptyReadonlyArray<FieldSpec>
	): Gen<
		ReadonlyArray<{
			readonly field: FieldSpec
			readonly placement: Placement
			readonly kind: ValueKind
			readonly getter: boolean
		}>
	> =>
	(source) =>
		Arr.map(fields, (field) => ({ field, ...source.draw(fieldDraw) }))

export const drawGen: Gen<Draw> = (source) => ({
	session: source.draw(drawFor(sessionSpec.fields)),
	tenantPlacement: source.draw(element(objectPlacements)),
	tenant: source.draw(drawFor(tenantSpec.fields))
})

/**
 * How valid a draw is: free hostility, a clean Session with no Tenant, or both contexts clean. The clean modes make
 * the all-own, all-valid payloads (rare under independent per-field hostility) common, so the decoded verdicts are
 * reached; free hostility dominates.
 */
type Mode = "free" | "clean-session" | "clean-both"

export const modeGen: Gen<Mode> = weighted<Mode>([
	[4, constant("free")],
	[1, constant("clean-session")],
	[1, constant("clean-both")]
])

/** A field placed as its own valid property, read directly. */
const cleanField = (
	field: FieldSpec
): {
	readonly field: FieldSpec
	readonly placement: Placement
	readonly kind: ValueKind
	readonly getter: boolean
} => ({
	field,
	placement: "own",
	kind: "valid",
	getter: false
})

/** The draw a mode makes of a raw draw: the clean modes force own, valid fields and the tenant's placement. */
export const effective = (mode: Mode, raw: Draw): Draw => {
	switch (mode) {
		case "free":
			return raw
		case "clean-session":
			return {
				session: Arr.map(sessionSpec.fields, cleanField),
				tenantPlacement: "absent",
				tenant: raw.tenant
			}
		case "clean-both":
			return {
				session: Arr.map(sessionSpec.fields, cleanField),
				tenantPlacement: "own",
				tenant: Arr.map(tenantSpec.fields, cleanField)
			}
	}
}

/** The payload a draw builds: Session at the top level, Tenant under `t` as the draw places it. */
export const payloadOf = (draw: Draw): unknown => {
	const session = placeFields(sessionSpec, (field) => {
		const d = Option.getOrThrowWith(
			Arr.findFirst(draw.session, (s) => s.field.name === field.name),
			() => new Error(`no draw for ${field.name}`)
		)
		return d
	})
	const tenant = placeFields(tenantSpec, (field) => {
		const d = Option.getOrThrowWith(
			Arr.findFirst(draw.tenant, (s) => s.field.name === field.name),
			() => new Error(`no draw for ${field.name}`)
		)
		return d
	})
	const tenantObject = objectWith(tenant.own, tenant.inherited)
	const topInherited: Array<Member> = [...session.inherited]
	const topOwn: Array<Member> = [...session.own]
	switch (draw.tenantPlacement) {
		case "own":
			topOwn.push({ key: "t", read: { kind: "value", value: tenantObject } })
			break
		case "inherited":
			topInherited.push({ key: "t", read: { kind: "value", value: tenantObject } })
			break
		case "absent":
			break
		case "null":
			topOwn.push({ key: "t", read: { kind: "value", value: null } })
			break
		case "array":
			topOwn.push({ key: "t", read: { kind: "value", value: [] } })
			break
		case "non-object":
			topOwn.push({ key: "t", read: { kind: "value", value: 42 } })
			break
		case "throws":
			topOwn.push({ key: "t", read: { kind: "throws" } })
			break
	}
	return objectWith(topOwn, topInherited)
}

/** The closed feature vocabulary: the tenant object's placement, each field's placement and value kind, and the verdict. */
export type Feature =
	| `tenant:${ObjectPlacement}`
	| `field:${Placement}`
	| `value:${ValueKind}`
	| "verdict:refused"
	| "verdict:read-throws"
	| "verdict:session-only"
	| "verdict:both-contexts"

export const situations: Arr.NonEmptyReadonlyArray<Feature> = [
	...Arr.map(objectPlacements, (p): Feature => `tenant:${p}`),
	"field:own",
	"field:inherited",
	"field:absent",
	"value:valid",
	"value:wrong-type",
	"value:nul",
	"value:surrogate",
	"value:pattern-miss",
	"value:unsafe-int",
	"value:int8-string",
	"value:int8-out-of-range",
	"value:huge",
	"value:getter",
	"value:throws",
	"verdict:refused",
	"verdict:read-throws",
	"verdict:session-only",
	"verdict:both-contexts"
]
