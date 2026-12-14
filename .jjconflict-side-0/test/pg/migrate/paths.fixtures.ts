/** What the properties of paths.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { weighted, type Steered } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record } from "effect"
import {
	type AmbientFeature,
	ambientFeatures,
	ambientOwner,
	type AmbientSession,
	ambientSessionGen,
	grizzleFirstSession
} from "#test/support/ambient.ts"
import { installedSchemas } from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import type { ValueFacts } from "#test/support/oracle/gen/facts.ts"
import {
	aliasedKeyDrawGen,
	aliasesOntoItsTable,
	movedKeyDrawGen,
	movesAKey,
	catalogRenamedDrawGen,
	directVersion,
	holdsCatalogName,
	holdsTextRelation,
	type IntentSketch,
	type LegalIntentKind,
	legalIntents,
	legalIntentSketchGen,
	planOf,
	type RenamedDraw,
	renamedDrawGen,
	type RenamedPath,
	statedRenamedDrawGen,
	textRenamedDrawGen,
	walkDrawGen,
	lastOf,
	versionsOf,
	writesOf
} from "#test/support/pg/migrate-gen/support.ts"
import {
	apply,
	directory,
	drafted,
	noFurther,
	openMigrator,
	refusal,
	sameCatalog
} from "#test/support/pg/migrate/support.ts"
import {
	draftedWalk,
	fixturesAt,
	freshOf,
	heldAtStep,
	refusedAs,
	writeAt,
	written
} from "#test/support/pg/migrate/walk.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const featureNames = [
	"a step applied",
	"facts carried",
	"facts written between two migrations",
	"the path's renames declared",
	"every removal declared a drop",
	"a relation renamed",
	"a field renamed",
	"a field retyped",
	"a handle removed after an earlier step",
	"a migration refused for a law its carry breaks",
	"the direct migration refused for a law its carry breaks"
] as const

export type Feature =
	| (typeof featureNames)[number]
	| `the intent ${LegalIntentKind}`
	| AmbientFeature
	| "catalog-type name"
	| "a relation named text"
	| "a relation aliased onto its table"
	| "a primary key moved under its name"

/** The rename kinds a path's steps made, as features. */
const noteRenames = (c: Case<Feature>, p: RenamedPath): void => {
	for (const [i, step] of p.successors.entries()) {
		const made = new Set(step.renames)
		if (made.has("relation") || made.has("relationRetyped")) {
			c.note("a relation renamed")
		}
		if (made.has("column")) {
			c.note("a field renamed")
		}
		if (made.has("retyped") || made.has("relationRetyped")) {
			c.note("a field retyped")
		}
		if (i > 0 && made.has("removeHandle")) {
			c.note("a handle removed after an earlier step")
		}
	}
}

/** Whether any of `facts` holds a row. */
const holdsRows = (facts: ValueFacts): boolean =>
	Arr.some(Record.values(facts), (rows) => rows.length > 0)

/**
 * A path's property, its migrations started under the ambient session `ambient`.
 *
 * X: the first version installed, then each successor in turn: the facts the carry walk keeps written at the
 * installation as it stands, as an application writes between two deploys, then the step's migration, after which
 * (a) the installation holds a fresh install's catalog of the step's version and (b) its rows are the walk's, against
 * a fresh install of the version loaded with them. Y: the first version, its facts, then the last version directly,
 * (c) holding a fresh install's catalog of it, its rosters' codes the direct migration's.
 */
export const pathCase = (p: RenamedPath, ambient: AmbientSession, notes: Case<Feature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const xName = yield* substrate.schema({ create: false, label: "paths_x" })
			const yName = yield* substrate.schema({ create: false, label: "paths_y" })
			const x = parsedKey(xName)
			const y = parsedKey(yName)
			const versions = versionsOf(p)
			const direct = directVersion(p)
			const login = yield* ambientOwner(
				ambient,
				Arr.dedupe(
					Arr.appendAll(installedSchemas(planOf(p.first.version, y).installation), [
						...Arr.flatMap(versions, (v) => installedSchemas(planOf(v.version, x).installation)),
						...installedSchemas(planOf(direct, y).installation)
					])
				)
			)
			const m = yield* openMigrator(substrate, login.credentials)
			for (const feature of ambientFeatures(ambient)) {
				notes.note(feature)
			}
			if (Arr.some(versions, (v) => holdsCatalogName(v.version))) {
				notes.note("catalog-type name")
				for (const feature of ambientFeatures(ambient)) {
					notes.pair(feature, "catalog-type name")
				}
			}
			if (Arr.some(versions, (v) => holdsTextRelation(v.version))) {
				notes.note("a relation named text")
				for (const feature of ambientFeatures(ambient)) {
					notes.pair(feature, "a relation named text")
				}
			}
			if (aliasesOntoItsTable(p)) {
				notes.note("a relation aliased onto its table")
			}
			if (movesAKey(p)) {
				notes.note("a primary key moved under its name")
			}
			noteRenames(notes, p)
			notes.note(p.choose ? "the path's renames declared" : "every removal declared a drop")
			const w = yield* draftedWalk(p, x)
			if (Arr.some(w.walk.steps, (s) => holdsRows(s.expected))) {
				notes.note("facts carried")
			}
			if (Arr.some(Arr.drop(w.walk.steps, 1), (s) => holdsRows(s.written))) {
				notes.note("facts written between two migrations")
			}
			yield* apply(m, directory(w.steps, 0), noFurther)
			yield* fixturesAt(w, 0)
			for (const k of w.walk.steps.keys()) {
				yield* writeAt(w, k)
				yield* apply(m, directory(w.steps, k + 1), noFurther)
				yield* fixturesAt(w, k + 1)
				notes.note("a step applied")
				yield* heldAtStep(w, k, m)
			}
			const end = w.walk.end
			if (end.kind === "refused") {
				/** (d) the migration whose carry breaks a law over the rows the installation holds is refused, naming it. */
				const k = w.walk.steps.length
				yield* writeAt(w, k)
				const failure = yield* refusal(apply(m, directory(w.steps, k + 1), noFurther))
				yield* refusedAs({
					v: defined(p.successors[k], "the refused step's version").version,
					key: x,
					folder: defined(w.steps[k + 1], "the refused step's draft").generated.folder.name,
					laws: end.laws,
					failure,
					what: `(d) step ${k + 1}`
				})
				notes.note("a migration refused for a law its carry breaks")
			}

			/** (c) Y: the first version, then the last directly, its rosters' codes the direct migration's. */
			const dy = yield* Effect.fromResult(
				drafted([p.first, { version: direct, origins: lastOf(p).origins }], y, p.choose)
			)
			yield* apply(m, directory(dy, 0), noFurther)
			yield* fixturesAt({ ...w, key: y, schema: directory(dy, 0).snapshot.levels[0].schema }, 0)
			yield* written(y, p.first.version, defined(writesOf(w.walk)[0], "the first writes"))
			if (w.walk.direct.kind === "refused") {
				const failure = yield* refusal(apply(m, directory(dy, 1), noFurther))
				yield* refusedAs({
					v: direct,
					key: y,
					folder: defined(dy[1], "the direct migration's draft").generated.folder.name,
					laws: w.walk.direct.laws,
					failure,
					what: "(d) the first version to the last directly"
				})
				notes.note("the direct migration refused for a law its carry breaks")
				return
			}
			yield* apply(m, directory(dy, 1), noFurther)
			yield* Effect.scoped(
				Effect.gen(function* () {
					const fresh = yield* freshOf(direct, {})
					yield* sameCatalog(
						planOf(direct, y).installation,
						fresh.plan.installation,
						"(c) the first version to the last directly"
					)
				})
			)
		})
	)

/**
 * A renamed path: most often a walk of two to five migrations with writes before each (walkDrawGen); else a path of
 * three versions, the generator's (renamedDrawGen), one whose B also takes a catalog type's name, or a path the
 * generated paths found once, stated by value (statedRenamedDrawGen), the arm its kept findings are drawn by. The walk
 * is the last option, so every kept tape's choice of option reads as it was drawn.
 */
const pathDrawGen = weighted<RenamedDraw>([
	[3, renamedDrawGen],
	[2, catalogRenamedDrawGen],
	[1, statedRenamedDrawGen],
	[6, walkDrawGen]
])

/** A renamed path's case: the path as drawn, and the ambient session its migrations start under. */
interface RenamedCase {
	readonly draw: RenamedDraw
	readonly ambient: AmbientSession
}

/**
 * A renamed path's case under its steering: the path pathDrawGen draws, or, for a case whose turn aims at a relation
 * aliased onto its table, the stated path whose B does so under a data step (aliasedKeyDrawGen); at a primary key moved
 * under its name, the stated path whose B does so under a data step (movedKeyDrawGen); at a relation named text on the
 * grizzle-first path, one whose B renames a relation to it; or at a catalog-type name on the grizzle-first path, one
 * whose B takes one; and the ambient session, its path the grizzle-first one where the case aims at either pairing.
 * Each case reads its turn's aim alone (features.ts Pending aimed), so the cases of one window aim at distinct pending
 * situations, where a case that read every pending feature drew the first pending's path in every case of its window.
 * Both are the sketch, so a kept case runs them as drawn.
 */
export const renamedCaseSteered: Steered<RenamedCase, Feature>["under"] =
	(steering) => (source) => {
		const aimed = (situation: Reached<Feature>): boolean =>
			Option.exists(steering, (pending) => pending.aimed(situation))
		const text = aimed(["grizzle-first path", "a relation named text"])
		const catalog = aimed(["grizzle-first path", "catalog-type name"])
		const draw = source.draw(
			aimed("a relation aliased onto its table")
				? aliasedKeyDrawGen
				: aimed("a primary key moved under its name")
					? movedKeyDrawGen
					: text
						? textRenamedDrawGen
						: catalog
							? catalogRenamedDrawGen
							: pathDrawGen
		)
		const ambient = source.draw(ambientSessionGen)
		return {
			draw,
			ambient: text || catalog ? { ...ambient, path: grizzleFirstSession.path } : ambient
		}
	}

/**
 * The intents a case runs, under its steering: the drawn ones, or, while the steering leaves an intent pending, the
 * drawn ones with B's first intent the pending one its turn aims at, so each steered case reaches an intent no witness
 * has, none waits behind another, and the steered phase needs at most one case per intent. Any intent may be B's: only
 * C's are kept from naming a field B drops. The sketch holds the intent aimed at, so a kept case runs it.
 */
const aimedIntents: Steered<IntentSketch & { readonly kind: "legal" }, Feature>["under"] =
	(steering) => (source) => {
		const sketch = source.draw(legalIntentSketchGen)
		const pending = Option.flatMap(steering, (p) =>
			Arr.findFirst(legalIntents, (kind) => p.aimed(`the intent ${kind}`))
		)
		return Option.match(pending, {
			onNone: () => sketch,
			onSome: (kind) => ({ ...sketch, toB: [{ kind }, ...Arr.drop(sketch.toB, 1)] })
		})
	}

/** An intents case: the intents a path makes, and the ambient session its migrations start under. */
interface IntentsCase {
	readonly intents: IntentSketch & { readonly kind: "legal" }
	readonly ambient: AmbientSession
}

/**
 * An intents case under its steering: the intents aimedIntents draws, and the ambient session, both the sketch, so a
 * kept case runs them as drawn.
 */
export const intentsCaseSteered: Steered<IntentsCase, Feature>["under"] =
	(steering) => (source) => ({
		intents: source.draw(aimedIntents(steering)),
		ambient: source.draw(ambientSessionGen)
	})
