/**
 * An HTTP handler's `attest` is given exactly where a served role declares a context its server attests
 * (packages/grizzle/src/http/handler.ts HttpConfig, openingOf): over logins none of whose roles declares one, a config
 * that gives none builds a handler; one that gives a function is refused when the handler is built, naming
 * HttpConfig.attest and that no served role reads it, so an attest is never run for nothing; and one that gives any
 * other value is refused as no function.
 *
 * Each case: the shelving login's layer (test/support/unit/adapter/services.fixtures.ts), which connects nothing while
 * it is built, and a handler of it built with one `attest`, as a JavaScript caller may pass it (attest.dictionary.ts).
 *
 * Oracle: the served file, whose roles declare no attested context, and HttpConfig's two variants.
 */

import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Exit, Layer } from "effect"
import { DbLayer } from "#adapter/public/layer.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { httpHandler } from "#http/index.ts"
import { testSla } from "#test/support/deadline.ts"
import { shelvingServed, shelvingConfig } from "#test/support/unit/adapter/services.fixtures.ts"
import { attestGivens } from "#test/unit/http/attest.dictionary.ts"

type AttestFeature = "no attest built" | "an attest no role reads refused" | "no function refused"

/**
 * The handler's config of a given, as a JavaScript caller passes it, whose types say nothing: no attest where the given
 * is none, else its attest, a value the logins' types refuse (`never`), as the parse is handed it.
 */
const configOf = (given: (typeof attestGivens)[number]) => {
	const base = {
		logins: [shelvingServed()] as const,
		heartbeatMs: gRuntime.timerMinMs,
		sla: testSla
	}
	switch (given) {
		case "none":
			return base
		case "function":
			return Object.assign(base, { attest: trusted<never>(() => ({})) })
		case "text":
			return Object.assign(base, { attest: trusted<never>("attest") })
	}
}

/** httpHandler takes an attest exactly where a served role reads one, and refuses one no served role reads. */
export const httpHandlerTakesAnAttestExactlyWhereAServedRoleReadsOneAndRefusesOneNoServedRoleReads =
	property.exhaust(finite(word(attestGivens)), {
		needs: {},
		situations: [
			"no attest built",
			"an attest no role reads refused",
			"no function refused"
		] satisfies ReadonlyArray<Reached<AttestFeature>>,
		check: (_, c: Case<AttestFeature>) => (given) =>
			Effect.scoped(
				Effect.gen(function* () {
					const services = yield* Layer.build(DbLayer.make(shelvingConfig([])))
					const config = configOf(given)
					const built = yield* Effect.exit(
						httpHandler(config).pipe(Effect.provideContext(services))
					)
					if (given === "none") {
						assert.ok(Exit.isSuccess(built), "a config giving no attest builds a handler")
						c.note("no attest built")
						return
					}
					const error = Exit.findErrorOption(built)
					assert.ok(error._tag === "Some", "the refusal is a typed failure")
					const reason = error.value.reason
					assertVariant(reason, "_tag", "HttpSettingRefused", "a setting's refusal")
					assert.deepEqual(reason.fault.setting, ["HttpConfig", "attest"], "it names the attest")
					assert.deepEqual(
						reason.fault.rule,
						given === "function" ? { kind: "unattested" } : { kind: "function" },
						"it states why: no served role reads an attest, or the attest is no function"
					)
					c.note(given === "function" ? "an attest no role reads refused" : "no function refused")
				})
			),
		oracle: {
			kind: "specification",
			name: "the served file's roles, none declaring an attested context, and HttpConfig's two variants"
		},
		box: "the shelving login's handler built with no attest, a function, or a text",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/http/handler.ts",
				original: '\tif (names.size === 0 && read.attesting.kind === "attests") {',
				replacement: "\tif (names.size < 0) {",
				why: "An attest no served role reads is taken, and never run: the config's mistake builds a handler in silence."
			}
		]
	})
