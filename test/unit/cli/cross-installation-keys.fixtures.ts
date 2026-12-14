/**
 * What the property of cross-installation-keys.test.ts reads: two installations keyed `home` and `away` whose roots are
 * both named Home, and the logins each module lists.
 *
 * Home's root declares Item; Away's, of the same name, declares Item and Note, so the two share a root's name and
 * differ in content; Mirror is a third value of Home's name and Home's content exactly, which only the value that built
 * it tells from Home. Each case configures `home` over Home and `away` over Away (or Mirror), and lists one login in
 * `home`'s module: its own, Away's, Mirror's, or its own with a workload over Mirror; or configures one module under
 * both keys.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Effect, Exit } from "effect"
import { resolveConfig } from "#cli/config.ts"
import { loadedConfig } from "#cli/installations.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { defineConfig } from "#index.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"

const Item = relation("Item", { id: int4 }, ["id"])
const Note = relation("Note", { id: int4 }, ["id"])

const Home = schema("Home", [Item], [])
/** Another root of Home's name and other content. */
const Away = schema("Home", [Item, Note], [])
/** Another value of Home's name and Home's content: one schema built twice, two roots only by the value. */
const Mirror = schema("Home", [Item], [])

/** A login over `base`, holding one role that reads every relation of it whole, its workloads `workloads`. */
const loginOver = (base: AnySchema, workloads: ReadonlyArray<unknown>) =>
	login(
		base,
		"desk",
		[role(base, "reader", wholeEntriesOf(base), { writes: {}, contexts: [], scope: {} })],
		{ connections: 1, sla: { millis: 1000 }, workload: trusted<never>(workloads) }
	)

/** A workload over `level` reading Item's ids. */
const idsOver = (level: AnySchema) =>
	workload(
		level,
		trusted<never>({
			ids: queryOver(level).rule((r: RuleValue) => {
				const { id } = varsOver(Item, "item")
				return r.match(Item, { id }).find({ id })
			})
		})
	)

export const keyCases = [
	"each installation's own login",
	"a login over another installation's root of its name",
	"a login over another installation's root of its name and content",
	"a workload over another installation's root of its name and content",
	"one module under two keys"
] as const
export type KeyCase = (typeof keyCases)[number]

export const keyCaseGen: Gen<KeyCase> = element(keyCases)

/** The installations a case configures, each module's schema and logins. */
const installationsOf = (c: KeyCase): Readonly<Record<string, () => Promise<unknown>>> => {
	const module = (schemaValue: AnySchema, logins: ReadonlyArray<unknown>) => () =>
		Promise.resolve({ schema: schemaValue, logins })
	switch (c) {
		case "each installation's own login":
			return {
				home: module(Home, [loginOver(Home, [])]),
				away: module(Away, [loginOver(Away, [])])
			}
		case "a login over another installation's root of its name":
			return { home: module(Home, [loginOver(Away, [])]), away: module(Away, []) }
		case "a login over another installation's root of its name and content":
			return { home: module(Home, [loginOver(Mirror, [])]), away: module(Mirror, []) }
		case "a workload over another installation's root of its name and content":
			return {
				home: module(Home, [loginOver(Home, [idsOver(Mirror)])]),
				away: module(Mirror, [])
			}
		case "one module under two keys": {
			const shared = module(Home, [loginOver(Home, [])])
			return { home: shared, away: shared }
		}
	}
}

/** What the specification says of a case: admitted, or refused as CrossInstallation by `home` of `away` by `by`. */
const expected = (
	c: KeyCase
):
	| { readonly kind: "admitted" }
	| { readonly kind: "crossed"; readonly by: "login" | "workload" } => {
	switch (c) {
		case "each installation's own login":
		case "one module under two keys":
			return { kind: "admitted" }
		case "a login over another installation's root of its name":
		case "a login over another installation's root of its name and content":
			return { kind: "crossed", by: "login" }
		case "a workload over another installation's root of its name and content":
			return { kind: "crossed", by: "workload" }
	}
}

/**
 * A configuration whose installation `home` lists a login, a role or a workload over a level of installation `away`'s
 * root value is refused as CrossInstallation naming both keys, whatever the two roots' names and content; one over its
 * own root's value, or one module's under two keys, is admitted.
 */
export const keyCase = (c: KeyCase, k: Case<KeyCase>) =>
	Effect.gen(function* () {
		k.note(c)
		const config = defineConfig({
			installations: trusted<never>(installationsOf(c)),
			migrations: "migrations",
			rolePrefixBytes: 0,
			planAdvice: "pinned",
			connection: Effect.succeed(offlineOwner)
		})
		const read = yield* resolveConfig(config, "/config/grizzle.config.ts").pipe(
			Effect.flatMap(loadedConfig),
			Effect.exit
		)
		const want = expected(c)
		if (want.kind === "admitted") {
			assert.ok(Exit.isSuccess(read), `${c}: admitted`)
			return
		}
		assert.ok(Exit.isFailure(read), `${c}: refused`)
		const failure = Exit.findErrorOption(read)
		assert.ok(failure._tag === "Some", `${c}: fails with a CliError`)
		const reason = failure.value.reason
		assert.ok(
			reason._tag === "SchemaEntryRefused" && reason.fault.kind === "uncompiled",
			`${c}: refused as home's schema entry, not ${reason._tag}`
		)
		const compile = reason.fault.error.reason
		/** The refusal's keys and construct as texts, or its tag where it is no CrossInstallation. */
		const named: ReadonlyArray<string> | string =
			compile._tag === "CrossInstallation"
				? [
						reason.key,
						compile.installation,
						compile.read.kind,
						compile.read.installation,
						compile.read.by
					]
				: compile._tag
		assert.deepEqual(
			named,
			["home", "home", "installation", "away", want.by],
			`${c}: CrossInstallation naming both keys: ${reason.fault.error.message}`
		)
	})
