/** What plan-advice.test.ts reads: its space, a family schema's installation under each PlanAdvice, and the judge. */

import { assert } from "@bjornpagen/testing/assert"
import { aimed, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec, String as Str } from "effect"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { noDeclarations } from "#compiler/deploy/diff/plan.ts"
import { enterStatement } from "#compiler/deploy/ledger/ledger.ts"
import { draftMigration, type MigrationDraft } from "#compiler/deploy/render/generate.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import type { PriorSnapshot } from "#compiler/deploy/snapshot/types.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { schema } from "#compiler/public/schema.ts"
import { installationsOf, rostersOf } from "#compiler/schema/own.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { admittedFillSpecGen, buildFill, type FillSpec } from "#test/support/families/fill.ts"
import { owning } from "#test/support/policy.ts"

/** The library's name, as no statement of an installation whose advice is `absent` may spell it. */
const library = "pg_plan_advice"

/** The most relations a drawn schema holds. */
const relationsAtMost = 3

export type AdviceFeature = "the switch turned on" | "the switch turned off"

/** A drawn family schema, and the PlanAdvice its first draft is under, its second the other. */
interface AdviceCase {
	readonly spec: FillSpec
	readonly first: PlanAdvice
}

/** A family schema the fill reference admits (test/support/families/fill.ts), whose installation holds its routines. */
const specGen: Gen<FillSpec> = (source) =>
	source.draw(admittedFillSpecGen({ relations: relationsAtMost, families: 3, copies: 2 }))

const adviceCases: Gen<AdviceCase> = (source) => ({
	spec: source.draw(specGen),
	first: source.draw(element(["absent", "pinned"] as const))
})

/** A drawn schema whose first draft is under `first`. */
const caseFrom =
	(first: PlanAdvice): Gen<AdviceCase> =>
	(source) => ({ spec: source.draw(specGen), first })

/** adviceCases aimed at each situation: the switch turned on from `absent`, and off from `pinned`. */
export const adviceSpace = aimed(adviceCases, {
	"the switch turned on": caseFrom("absent"),
	"the switch turned off": caseFrom("pinned")
})

/** The other PlanAdvice. */
const flipped: { readonly [M in PlanAdvice]: PlanAdvice } = { pinned: "absent", absent: "pinned" }

/** The installation of a drawn schema under `planAdvice`, with no login. */
const installationOf = (spec: FillSpec, planAdvice: PlanAdvice): Installation => {
	const built = buildFill(spec)
	const owned = owning(schema("Advice", Rec.values(built.relations), built.statements))
	return succeeded(
		fixtureInstallation(
			owned,
			completeInstallOptions(
				owned,
				installationsOf(owned),
				[],
				[],
				firstCodebook(rostersOf(owned)),
				planAdvice
			)
		)
	)
}

/** The draft of `installation` from `previous`. */
const draftOf = (installation: Installation, previous: PriorSnapshot): MigrationDraft =>
	succeeded(
		draftMigration(
			{ previous, installation, declared: noDeclarations, abandoned: [] },
			silentPhases
		)
	)

/** Every SQL file of a draft's folder, whole, by its name: none for a draft that changes nothing, which has no folder. */
const filesOf = (draft: MigrationDraft): ReadonlyArray<readonly [string, string]> =>
	Arr.map(
		draft.change === "none" ? [] : draft.folder.files,
		(f) => [f.name, Arr.join(f.text, "")] as const
	)

/** The CREATE FUNCTION of every routine an installation installs, as its printer prints it. */
const routinesOf = (installation: Installation): ReadonlyArray<string> =>
	Arr.flatMap(installation.manifest.objects, (o) =>
		Arr.flatMap(o.ddl, (s) =>
			s.kind === "createFunction" || s.kind === "createDeclaredFunction" ? [printStatement(s)] : []
		)
	)

/** What a draft under `planAdvice` spells of the library: nothing under `absent`; under `pinned`, every routine's advice. */
const holdsTheLibrary = (
	planAdvice: PlanAdvice,
	draft: MigrationDraft,
	installation: Installation,
	what: string
): void => {
	const files = filesOf(draft)
	switch (planAdvice) {
		case "absent":
			for (const [name, text] of files) {
				assert.ok(!Str.includes(library)(text), `${what}: ${name} names ${library}`)
			}
			return
		case "pinned":
			for (const routine of routinesOf(installation)) {
				assert.ok(
					Str.includes(`SET ${library}.advice = `)(routine),
					`${what}: a routine states its advice under pinned: ${routine}`
				)
			}
			return
	}
}

/**
 * A family schema's installation drafted under `first`, then under the other: the first migration spells pg_plan_advice
 * nowhere under `absent`, and states every routine's advice under `pinned`; the Db prologue's entry under `absent` sets
 * none; and the second draft, the switch turned, creates every routine again exactly as an installation under its
 * PlanAdvice installs it, its advice restored or gone.
 */
export const judgedAdvice = (c: AdviceCase, note: (feature: AdviceFeature) => void): void => {
	const second = flipped[c.first]
	note(second === "pinned" ? "the switch turned on" : "the switch turned off")
	const before = installationOf(c.spec, c.first)
	const after = installationOf(c.spec, second)
	const first = draftOf(
		before,
		emptySnapshot({ schemaName: before.owned.name, schema: before.names.schema })
	)
	holdsTheLibrary(c.first, first, before, `the first migration under ${c.first}`)
	const turned = draftOf(after, first.snapshot)
	holdsTheLibrary(second, turned, after, `the migration that turns the switch to ${second}`)
	const turnedText = Arr.join(
		Arr.map(filesOf(turned), ([, text]) => text),
		"\n"
	)
	for (const routine of routinesOf(after)) {
		assert.ok(
			Str.includes(routine)(turnedText),
			`the migration that turns the switch to ${second} creates the routine again as an installation under ${second} does: ${routine}`
		)
	}
	assert.notEqual(
		first.snapshot.fingerprint,
		turned.snapshot.fingerprint,
		"the switch turned is another snapshot"
	)
	const entry = succeeded(enterStatement(before.names.schema, "absent"))
	assert.ok(
		!Str.includes(library)(entry.text),
		`the Db prologue's entry under absent: ${entry.text}`
	)
}
