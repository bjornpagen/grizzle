/**
 * Canonical schema description encoding and boundary validation for `g.erasableLink` and `g.eraseGuard`:
 *
 * - Every generated combination of single- or multi-column erasable lock groups, base link relations, and base or
 *   derived guard relations (optionally narrowed via `g.select`) lowers through `descOf` to canonical wire text
 *   matching `desc.ts`'s `erasableLink` and `eraseGuard` shapes and round-trips byte-for-byte through `decodeInput`
 *   and `encodeInput`.
 * - Naming a field belonging to another relation or repeating a column in `g.erasableLink` is refused at the TS
 *   boundary with `GZ0103` / `GZ0104`.
 *
 * Oracle: the specification, `desc.ts` `ConstraintRule` arms `erasableLink` and `eraseGuard`, and `wire.ts` round-trip.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const guardKinds = ["baseAll", "baseSelected", "derived"] as const
type GuardKind = (typeof guardKinds)[number]

const disclosures = ["hidden", "disclosed"] as const
type DisclosureKind = (typeof disclosures)[number]

interface WireCase {
	readonly compoundKey: boolean
	readonly guardKind: GuardKind
	readonly disclosure: DisclosureKind
	readonly renamedLinkColumn: boolean
	readonly suffix: number
}

const wireCases = finite<WireCase>((source) => ({
	compoundKey: source.draw(boolean),
	guardKind: source.draw(element(guardKinds)),
	disclosure: source.draw(element(disclosures)),
	renamedLinkColumn: source.draw(boolean),
	suffix: source.draw(int(1, 2))
}))

const describeApp = (App: unknown): D.CompileInput => {
	const described = descOf(
		repoRoot,
		Arr.map(Rec.toEntries({ App }), ([name, value]) => ({
			module: "erasable-bridge-guard.schema.ts",
			export: name,
			value
		}))
	)
	assert.ok(
		described.kind === "described",
		described.kind === "refused"
			? `unexpected refusal: ${Arr.join(
					Arr.map(described.refusals, (r) => `${r.code} ${r.message}`),
					"; "
				)}`
			: "described"
	)
	return Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
}

const buildCompound = (c: WireCase): D.CompileInput => {
	const TenantId = g.refinement("TenantId", g.str.bytes(32))
	const StudentId = g.refinement("StudentId", g.str.bytes(64))
	const ClerkId = g.refinement("ClerkId", g.str.bytes(64))
	const StudentUnit = g.lockGroup(
		"StudentUnit",
		{ tenantId: TenantId, studentId: StudentId },
		g.anyFirstInsert,
		g.keyed,
		g.erasable("StudentId", "ferpaEraser")
	)
	const ClerkIdentity = g.lockGroup(
		"ClerkIdentity",
		{ clerkId: ClerkId },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)
	const Student = g.mutable(
		StudentUnit,
		"Student",
		{ tenantId: TenantId, studentId: StudentId, name: g.str.bytes(64) },
		(s) => [s.tenantId, s.studentId]
	)
	const ClerkAccount = g.mutable(
		ClerkIdentity,
		"ClerkAccount",
		{ clerkId: ClerkId, tenantId: TenantId, personId: StudentId },
		(a) => [a.clerkId]
	)
	const link = g.erasableLink(`clerkLink${c.suffix}`, StudentUnit, ClerkAccount, (a) => [
		a.tenantId,
		a.personId
	])
	const Hold = g.mutable(
		StudentUnit,
		"Hold",
		{ tenantId: TenantId, studentId: StudentId, holdId: g.str.bytes(32), active: g.bool },
		(h) => [h.tenantId, h.studentId, h.holdId]
	)
	const ActiveHold = g.derivedRelation("ActiveHold", (r) => {
		const { h } = r.vars({ h: Hold })
		return r
			.atom(Hold, {
				tenantId: h.tenantId,
				studentId: h.studentId,
				holdId: h.holdId,
				active: g.bool.of(true)
			})
			.project({ tenantId: h.tenantId, studentId: h.studentId, holdId: h.holdId })
	})
	const disc = c.disclosure === "hidden" ? g.hidden : g.disclosed
	const guard =
		c.guardKind === "baseAll"
			? g.eraseGuard(
					`holdGuard${c.suffix}`,
					disc,
					StudentUnit,
					g.on(Hold, (h) => [h.tenantId, h.studentId])
				)
			: c.guardKind === "baseSelected"
				? g.eraseGuard(
						`holdGuard${c.suffix}`,
						disc,
						StudentUnit,
						g.on(
							g.select(Hold, (h) => g.eq(h.active, g.bool.of(true))),
							(h) => [h.tenantId, h.studentId]
						)
					)
				: g.eraseGuard(
						`holdGuard${c.suffix}`,
						disc,
						StudentUnit,
						g.on(ActiveHold, (h) => [h.tenantId, h.studentId])
					)
	const App = g.schema(
		"App",
		[Student, ClerkAccount, Hold, ActiveHold],
		[StudentUnit, ClerkIdentity, link, guard]
	)
	return describeApp(App)
}

const buildSingle = (c: WireCase): D.CompileInput => {
	const StudentId = g.refinement("StudentId", g.str.bytes(64))
	const ClerkId = g.refinement("ClerkId", g.str.bytes(64))
	const StudentUnit = g.lockGroup(
		"StudentUnit",
		{ studentId: StudentId },
		g.anyFirstInsert,
		g.keyed,
		g.erasable("StudentId", "ferpaEraser")
	)
	const ClerkIdentity = g.lockGroup(
		"ClerkIdentity",
		{ clerkId: ClerkId },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)
	const Student = g.mutable(
		StudentUnit,
		"Student",
		{ studentId: StudentId, name: g.str.bytes(64) },
		(s) => [s.studentId]
	)
	const Hold = g.mutable(
		StudentUnit,
		"Hold",
		{ studentId: StudentId, holdId: g.str.bytes(32), active: g.bool },
		(h) => [h.studentId, h.holdId]
	)
	const ActiveHold = g.derivedRelation("ActiveHold", (r) => {
		const { h } = r.vars({ h: Hold })
		return r
			.atom(Hold, { studentId: h.studentId, holdId: h.holdId, active: g.bool.of(true) })
			.project({ studentId: h.studentId, holdId: h.holdId })
	})
	const disc = c.disclosure === "hidden" ? g.hidden : g.disclosed
	const guard =
		c.guardKind === "baseAll"
			? g.eraseGuard(
					`holdGuard${c.suffix}`,
					disc,
					StudentUnit,
					g.on(Hold, (h) => [h.studentId])
				)
			: c.guardKind === "baseSelected"
				? g.eraseGuard(
						`holdGuard${c.suffix}`,
						disc,
						StudentUnit,
						g.on(
							g.select(Hold, (h) => g.eq(h.active, g.bool.of(true))),
							(h) => [h.studentId]
						)
					)
				: g.eraseGuard(
						`holdGuard${c.suffix}`,
						disc,
						StudentUnit,
						g.on(ActiveHold, (h) => [h.studentId])
					)
	if (c.renamedLinkColumn) {
		const ClerkAccount = g.mutable(
			ClerkIdentity,
			"ClerkAccount",
			{ clerkId: ClerkId, personId: StudentId },
			(a) => [a.clerkId]
		)
		const link = g.erasableLink(`clerkLink${c.suffix}`, StudentUnit, ClerkAccount, (a) => [
			a.personId
		])
		const App = g.schema(
			"App",
			[Student, ClerkAccount, Hold, ActiveHold],
			[StudentUnit, ClerkIdentity, link, guard]
		)
		return describeApp(App)
	}
	const ClerkAccount = g.mutable(
		ClerkIdentity,
		"ClerkAccount",
		{ clerkId: ClerkId, studentId: StudentId },
		(a) => [a.clerkId]
	)
	const link = g.erasableLink(`clerkLink${c.suffix}`, StudentUnit, ClerkAccount, (a) => [
		a.studentId
	])
	const App = g.schema(
		"App",
		[Student, ClerkAccount, Hold, ActiveHold],
		[StudentUnit, ClerkIdentity, link, guard]
	)
	return describeApp(App)
}

const buildAndDescribe = (c: WireCase): D.CompileInput =>
	c.compoundKey ? buildCompound(c) : buildSingle(c)

export const erasableLinkAndGuardRoundTripThroughWire = property.exhaust(wireCases, {
	box: "compoundKey x guardKind x disclosure x renamedLinkColumn x suffix",
	needs: {},
	situations: [],
	check: () => (c) =>
		Effect.sync(() => {
			const input = buildAndDescribe(c)
			const encoded = encodeInput(input)
			assert.equal(encoded.kind, "text", "compile input encodes to canonical wire text")
			if (encoded.kind !== "text") {
				return
			}
			const decoded = decodeInput(encoded.text)
			assert.equal(decoded.kind, "decoded", "encoded compile input decodes back cleanly")
			if (decoded.kind !== "decoded") {
				return
			}
			const reencoded = encodeInput(decoded.input)
			assert.equal(reencoded.kind, "text", "re-encoded compile input succeeds")
			if (reencoded.kind !== "text") {
				return
			}
			assert.equal(reencoded.text, encoded.text, "canonical wire text is byte-for-byte stable")
			const constraints = Arr.flatMap(decoded.input.description.schemas, (s) => s.constraints)
			const linkConstraint = Arr.findFirst(constraints, (k) => k.name === `clerkLink${c.suffix}`)
			const guardConstraint = Arr.findFirst(constraints, (k) => k.name === `holdGuard${c.suffix}`)
			assert.ok(Option.isSome(linkConstraint), "erasableLink constraint present")
			assert.ok(Option.isSome(guardConstraint), "eraseGuard constraint present")
			if (Option.isSome(linkConstraint)) {
				const rule = linkConstraint.value.rule
				assert.equal(rule.kind, "erasableLink")
				if (rule.kind === "erasableLink") {
					assert.equal(rule.lockGroup, "StudentUnit")
					assert.equal(rule.relation, "ClerkAccount")
					assert.deepEqual(
						rule.columns,
						c.compoundKey
							? ["tenantId", "personId"]
							: c.renamedLinkColumn
								? ["personId"]
								: ["studentId"]
					)
				}
			}
			if (Option.isSome(guardConstraint)) {
				assert.equal(guardConstraint.value.disclosure, c.disclosure)
				const rule = guardConstraint.value.rule
				assert.equal(rule.kind, "eraseGuard")
				if (rule.kind === "eraseGuard") {
					assert.equal(rule.lockGroup, "StudentUnit")
					assert.equal(rule.blocker.relation, c.guardKind === "derived" ? "ActiveHold" : "Hold")
					assert.equal(rule.blocker.where.length, c.guardKind === "baseSelected" ? 1 : 0)
				}
			}
		}),
	oracle: {
		kind: "specification",
		name: "desc.ts ConstraintRule erasableLink and eraseGuard wire round-trip"
	},
	kept: [],
	kills: [
		{
			file: "packages/schema/src/schema.ts",
			original: 'kind: "erasableLink",',
			replacement: 'kind: "firstWriterWinsKey",',
			why: "Lowering erasableLink with the wrong kind tag breaks the wire shape and rule check."
		}
	]
})

const invalidLinkModes = ["duplicateColumn", "foreignField"] as const
type InvalidLinkMode = (typeof invalidLinkModes)[number]

export const invalidErasableLinkRefusedAtSchemaBoundary = property.exhaust(
	finite((source) => source.draw(element(invalidLinkModes))),
	{
		box: "invalid erasableLink boundary shapes",
		needs: {},
		situations: [],
		check: () => (mode: InvalidLinkMode) =>
			Effect.sync(() => {
				const StudentId = g.refinement("StudentId", g.str.bytes(64))
				const ClerkId = g.refinement("ClerkId", g.str.bytes(64))
				const StudentUnit = g.lockGroup(
					"StudentUnit",
					{ studentId: StudentId },
					g.anyFirstInsert,
					g.keyed,
					g.erasable("StudentId", "ferpaEraser")
				)
				const ClerkIdentity = g.lockGroup(
					"ClerkIdentity",
					{ clerkId: ClerkId },
					g.anyFirstInsert,
					g.keyed,
					g.kept
				)
				const Student = g.mutable(
					StudentUnit,
					"Student",
					{ studentId: StudentId, name: g.str.bytes(64) },
					(s) => [s.studentId]
				)
				const ClerkAccount = g.mutable(
					ClerkIdentity,
					"ClerkAccount",
					{ clerkId: ClerkId, studentId: StudentId },
					(a) => [a.clerkId]
				)
				const badLink =
					mode === "duplicateColumn"
						? g.erasableLink("badLink", StudentUnit, ClerkAccount, (a) => [
								a.studentId,
								a.studentId
							])
						: g.erasableLink("badLink", StudentUnit, ClerkAccount, () => [Student.row.studentId])
				const App = g.schema("App", [Student, ClerkAccount], [StudentUnit, ClerkIdentity, badLink])
				const described = descOf(repoRoot, [
					{ module: "bad-link.schema.ts", export: "App", value: App }
				])
				assert.equal(described.kind, "refused")
				if (described.kind === "refused") {
					const want = mode === "duplicateColumn" ? "GZ0104" : "GZ0103"
					assert.ok(
						Arr.some(described.refusals, (r) => r.code === want),
						`expected ${want} refusal for ${mode}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "attributesNamed refuses duplicate (GZ0104) and foreign-relation (GZ0103) fields on g.erasableLink"
		},
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "...named.refusals,",
				replacement: "",
				why: "Dropping attributesNamed refusals lets duplicate or foreign-relation fields slip through."
			}
		]
	}
)
