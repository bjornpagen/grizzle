/**
 * A place reference (ir/instant.ts PlaceReference): a field declared `place` that a containment carries into another
 * relation's own place is stamped with that place's stamp (analysis/theory/instants.ts placeReferenceOf), so a counted
 * family whose members' group holds one names its owner at the place the owner is stamped, no fact stating it, and its
 * owner's insert and its members' are one family statement (write/frontend/compile.ts strataScanned). With no PostgreSQL:
 * each case's schema and its one ChangeSet compiled as `grizzle generate` compiles a login's workload.
 *
 * The box, exhausted: Version(blueprint, version: place, by, frameworks) counting VersionFramework(blueprint, version:
 * place, framework, by), whole or through query entries fixing `by` to a literal; the member's containment
 * into Version over (blueprint, version, by), or over (version) alone, which pairs no field with the place's group; the
 * change inserting a version with its frameworks, frameworks alone, or putting a framework.
 *
 * Oracle: the specification. A containment that pairs the reference with the place but not the place's group with the
 * reference's row is refused when the schema compiles (PlaceRefused `unreached`); over a carried reference, a version
 * with its frameworks compiles, whole or through the entries; frameworks alone are refused, their stamp beside no insert
 * of Version (`placeUnstamped`); and a put of a framework, which would state its version, is refused (`written`), through
 * an entry as every family member's put is (UnsupportedOperation).
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result } from "effect"
import { drawn, int4, natural, place } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	type AnySchema,
	contained,
	counted,
	fin,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { EntryValue } from "#compiler/types/schema/world.ts"
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import type { BuiltRole } from "#test/support/worlds/execute/build.ts"
import { offlineCompile, parsedChange } from "#test/support/worlds/execute/offline.ts"

const Subject = str.regex("^u_[a-z]{1,8}$")

const Version = relation(
	"Version",
	{ blueprint: int4, version: place, by: Subject, frameworks: drawn(natural) },
	["blueprint", "version"]
)
const VersionFramework = relation(
	"VersionFramework",
	{ blueprint: int4, version: place, framework: int4, by: Subject },
	["blueprint", "version", "framework"]
)

type Carrier = "group and place" | "place alone"
type Writer = "whole" | "entries"
type Change = "a version with its frameworks" | "frameworks alone" | "a put of a framework"

interface Drawn {
	readonly carrier: Carrier
	readonly writer: Writer
	readonly change: Change
}

/** What a case's compile gives: compiled, or refused by its PlaceRefused rule's kind. */
type Verdict = { readonly kind: "compiled" } | { readonly kind: "refused"; readonly rule: string }

type Feature = `${Writer}: ${Change}: ${Verdict["kind"]}` | "unreached"

const drawnGen = finite((source): Drawn => ({
	carrier: source.draw(element(["group and place", "place alone"] as const)),
	writer: source.draw(element(["whole", "entries"] as const)),
	change: source.draw(
		element(["a version with its frameworks", "frameworks alone", "a put of a framework"] as const)
	)
}))

/** The specification's verdict of a case. */
const expected = (c: Drawn): Verdict => {
	if (c.carrier === "place alone") {
		return { kind: "refused", rule: "unreached" }
	}
	switch (c.change) {
		case "a version with its frameworks":
			return { kind: "compiled" }
		case "frameworks alone":
			return { kind: "refused", rule: "placeUnstamped" }
		case "a put of a framework":
			return {
				kind: "refused",
				rule: c.writer === "whole" ? "written" : "UnsupportedOperation"
			}
	}
}

/** The PlaceRefused rule a thrown or returned refusal names, by kind, any other refusal's tag, or the refusal itself. */
const ruleOf = (refusal: unknown): string => {
	const at = (x: unknown): unknown =>
		typeof x === "object" && x !== null && "reason" in x ? x.reason : undefined
	for (const reason of [at(refusal), at(at(refusal)), at(at(at(refusal)))]) {
		if (
			typeof reason === "object" &&
			reason !== null &&
			"_tag" in reason &&
			reason._tag === "PlaceRefused" &&
			"rule" in reason &&
			typeof reason.rule === "object" &&
			reason.rule !== null &&
			"kind" in reason.rule &&
			typeof reason.rule.kind === "string"
		) {
			return reason.rule.kind
		}
		if (
			typeof reason === "object" &&
			reason !== null &&
			"_tag" in reason &&
			typeof reason._tag === "string"
		) {
			return reason._tag
		}
	}
	return Formatter.format(refusal)
}

/** A case's schema, role and change compiled with no PostgreSQL, as db.apply compiles it (offline.ts offlineCompile). */
const verdictOf = (c: Drawn): Verdict => {
	const base: AnySchema = schema(
		"placereferences",
		[Version, VersionFramework],
		[
			unit("Blueprint", { blueprint: int4 }, "keyed"),
			mutable(Version),
			mutable(VersionFramework),
			counted(on(VersionFramework, "blueprint", "version"), fin(Version, "frameworks")),
			c.carrier === "group and place"
				? contained(
						on(VersionFramework, "blueprint", "version", "by"),
						on(Version, "blueprint", "version", "by")
					)
				: contained(on(VersionFramework, "version"), on(Version, "version"))
		]
	)
	const versions = query(base).rule((r) => {
		const { blueprint, version } = v(Version, "v")
		return r.match(Version, { blueprint, version, by: "u_ann" }).find({ blueprint, version })
	})
	const frameworks = query(base).rule((r) => {
		const { blueprint, version, framework } = v(VersionFramework, "f")
		return r
			.match(VersionFramework, { blueprint, version, framework, by: "u_ann" })
			.find({ blueprint, version, framework })
	})
	const [owner, member] =
		c.writer === "whole" ? ["Version", "VersionFramework"] : ["MyVersion", "MyVersionFramework"]
	const compiled = Result.try({
		try: () => {
			const entries: Readonly<Record<string, EntryValue>> =
				c.writer === "whole"
					? { Version, VersionFramework }
					: { MyVersion: versions, MyVersionFramework: frameworks }
			const editor: BuiltRole = role(base, "editor", entries, {
				writes: { [owner]: "insert", [member]: "write" },
				contexts: [],
				scope: {}
			})
			const mine = editor.relations
			const at = (name: string) => defined(mine[name], `the role's ${name}`)
			const empty = changeSetOver.empty(editor)
			const change =
				c.change === "a version with its frameworks"
					? empty.insert(at(owner), []).insert(at(member), [])
					: c.change === "frameworks alone"
						? empty.insert(at(member), [])
						: empty.put(at(member), [])
			return offlineCompile(editor, parsedChange(change), new Set())
		},
		catch: (e) => e
	})
	if (Result.isFailure(compiled)) {
		const thrown = compiled.failure
		const actual =
			typeof thrown === "object" && thrown !== null && "actual" in thrown ? thrown.actual : thrown
		return { kind: "refused", rule: ruleOf(actual) }
	}
	const written = compiled.success
	return written.ok ? { kind: "compiled" } : { kind: "refused", rule: ruleOf(written.error) }
}

/** A place a containment carries into another relation's place is stamped with that place's stamp, its writes held to the rules of a place. */
export const aPlaceAContainmentCarriesIntoAnotherRelationsPlaceIsStampedWithThatPlacesStampItsWritesHeldToThePlacesRules =
	property.exhaust(drawnGen, {
		needs: {},
		situations: [
			"unreached",
			"whole: a version with its frameworks: compiled",
			"entries: a version with its frameworks: compiled",
			"whole: frameworks alone: refused",
			"entries: frameworks alone: refused",
			"whole: a put of a framework: refused",
			"entries: a put of a framework: refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				const verdict = verdictOf(c)
				assert.deepEqual(verdict, expected(c), `${Formatter.format(c)}: its verdict`)
				k.note(
					c.carrier === "place alone" ? "unreached" : `${c.writer}: ${c.change}: ${verdict.kind}`
				)
			}),
		oracle: {
			kind: "specification",
			name: 'docs/reads-and-writes.md "Places": counted members reference it'
		},
		box: "Version counting VersionFramework, whole or through entries, the member's containment over (blueprint, version, by) or (version) alone, the change inserting a version with its frameworks, frameworks alone, or putting a framework",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/instants.ts",
				original: "\t\tconst [reference] = references\n\t\tif (reference !== undefined) {\n",
				replacement: "\t\tconst [reference] = references\n\t\tif (false) {\n",
				why: "A put of a framework compiles, stating a version no fact holds, where the rule refuses it as written."
			}
		]
	})
