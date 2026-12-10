import { ModuleClosure, type NeedFailed } from "@bjornpagen/testing/property"
import { type DatabaseTemplate, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, String as Str } from "effect"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { pin } from "#pg/pin.ts"
import { templateNeedBudget } from "#test/support/budgets.ts"
import { configureDatabase, devSession, testDatabaseSettings } from "#test/support/pg.ts"
import { plannerIn, plannerMade } from "#test/support/planner.ts"
import { memberBudget, sqlNeedFailed } from "#test/support/runner.ts"

/**
 * The database every grizzle case starts from: grizzle_template as pg.config.ts states it (public empty, the
 * vector extension in vector_ext, plpgsql), with the test database settings (pg.ts testDatabaseSettings) as its
 * database defaults, which the toolchain replays on every clone (a clone copies no pg_db_role_setting row). Its content
 * is what makes it: the PostgreSQL release the pin builds, by its tarball's SHA-256, pgvector's version and the
 * settings; its build sets them from the owner's own database, so no session is left in it. It states no privilege of
 * PUBLIC's or the owner's: their grants stood only so a clone held across cases, its roles' grants released, read back
 * as its template under the toolchain's fingerprint (Substrate.seat, Substrate.installing), and no case holds a clone
 * across cases any more but in its own rolled-back transaction. It holds the plan laws' planner (planner.ts plannerIn),
 * its making part of its content, so every template built over it and every case's clone of one plans through it.
 */
export const baseTemplate: DatabaseTemplate = Template.database({
	declaredIn: import.meta,
	name: "grizzle base",
	content: {
		postgres: { version: pin.PG_PIN_VERSION, tarball: pin.PG_PIN_SHA256 },
		vector: pin.PGVECTOR_PIN_VERSION,
		settings: Arr.map(testDatabaseSettings, ([name, value]) => [name, value]),
		planner: plannerMade
	},
	from: Template.cluster,
	budget: templateNeedBudget,
	build: (target) =>
		Effect.scoped(
			Effect.gen(function* () {
				const cluster = yield* memberBudget(target.member)
				yield* Effect.mapError(
					plannerIn(cluster, target.name),
					sqlNeedFailed("grizzle base template", "the planner in its database")
				)
				const failed = sqlNeedFailed("grizzle base template", `the settings of ${target.name}`)
				const admin = yield* Effect.mapError(devSession(cluster, "grizzle base template"), failed)
				yield* Effect.mapError(configureDatabase(admin, target.name), failed)
			})
		)
})

/**
 * An origin's part of a template's identity (identityText): the cluster's base, a fresh database's locale, as the
 * toolchain's originKey writes it (`fresh <locale>`), or the identity of the template it is built from.
 */
const originText = (
	origin: DatabaseTemplate["from"]
): Effect.Effect<string, NeedFailed, ModuleClosure> => {
	switch (origin.kind) {
		case "cluster":
			return Effect.succeed("cluster")
		case "fresh":
			return Effect.succeed(`fresh ${origin.locale}`)
		case "database-template":
			return identityText(origin)
	}
}

/**
 * What a template's identity holds, as the toolchain's (resources/template.ts identify) holds it: its name, its
 * content's canonical text, its declaring module's import-closure hash and its origin's (originText), each part its
 * length and itself, so two identities share a text only when they share every part.
 */
const identityText = (
	template: DatabaseTemplate
): Effect.Effect<string, NeedFailed, ModuleClosure> =>
	Effect.gen(function* () {
		const closures = yield* ModuleClosure
		const closure = yield* closures.hashOf(template.declaredIn)
		const origin = yield* originText(template.from)
		return Arr.join(
			Arr.map(
				[template.name, template.content, closure, origin],
				(part) => `${part.length}:${part}`
			),
			""
		)
	})

/**
 * A template's digest as its allocations carry it (names.ts templateSchemaName): the first 52 bits of the SHA-256 of
 * its identity (identityText), in decimal, zero-padded to 16 digits. Two templates share it exactly when they share an
 * identity, and so a database on the cluster, but by a collision of 52 bits; each worker computes it, and the build.
 */
export const templateDigest = (
	template: DatabaseTemplate
): Effect.Effect<string, NeedFailed, ModuleClosure> =>
	Effect.map(identityText(template), (text) =>
		Str.padStart(16, "0")(String(BigInt(`0x${Str.slice(0, 13)(sha256Hex(wellFormed(text)))}`)))
	)
