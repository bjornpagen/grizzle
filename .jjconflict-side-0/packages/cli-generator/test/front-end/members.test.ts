/**
 * A document of the set is read as what it declares (generate.ts frontEnd, memberOf): a fragment and an OpenAPI
 * document of a supported line resolve beside the entry, a member whose `openapi` names no supported line is refused
 * `DOC-02` at its own document, never resolved under the entry's line, and a member is validated by its own line as
 * the entry is.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { Digest } from "effect/crypto"
import {
	actualOf,
	expectedOf,
	type MemberCase,
	memberCases
} from "#test/front-end/members.fixtures.ts"
import { digestService } from "#test/support/digest.ts"

type MemberFeature = `a ${MemberCase["kind"]} member`

/** Each member case once: the front end resolves it or refuses it as its own `openapi` says. */
export const membersReadAsDeclared = property.exhaust(memberCases, {
	box: "a fragment member, a member of each supported line, of three unsupported versions, and one its line refuses",
	needs: { digest: digestService },
	situations: [
		"a fragment member",
		"a supported member",
		"a unsupported member",
		"a invalid member"
	] satisfies ReadonlyArray<MemberFeature>,
	check:
		({ digest }, c: Case<MemberFeature>) =>
		(member) =>
			Effect.gen(function* () {
				const service = yield* digest
				c.note(`a ${member.kind} member`)
				const actual = yield* Effect.provideService(actualOf(member), Digest.Digest, service)
				assert.deepEqual(actual, expectedOf(member))
			}),
	oracle: {
		kind: "specification",
		name: "design 3.3: a member is read under the line its openapi declares, or refused DOC-02 when it names none"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/generate.ts",
			original: 'Effect.catchTag("UnsupportedOpenApiVersion", versionRefusals(document))\n\t\t\t)',
			replacement:
				'Effect.catch(() => Effect.succeed<ResolveMember>({ document, kind: "fragment", value }))\n\t\t\t)',
			why: "A member whose openapi names no supported line is read as a fragment under the entry's line, as it was; the property fails."
		},
		{
			file: "packages/cli-generator/src/generate.ts",
			original: "const diagnoses = [diagnosis, ...memberDiagnoses]",
			replacement: "const diagnoses = [diagnosis]",
			why: "Members are never validated, so a member its own line refuses resolves; the property fails."
		}
	]
})
