/**
 * Security schemes and requirements, as normalize models them (design 6.5): every scheme kind a line admits is
 * modelled (an apiKey by its location and name, http basic and bearer, mutualTLS from 3.1, OAuth 2 and OpenID
 * Connect with their flows, scopes and discovery URLs recorded for help only, sanitized, and the 3.2
 * `oauth2MetadataUrl` on 3.2 alone), and a scheme it cannot send is refused at element scope; each OAuth flow's and
 * OpenID Connect's token acquisition is refused at element scope while the scheme stays usable. An operation's list
 * replaces the root's; an alternative naming an undeclared or unusable scheme, or two schemes that each set the
 * Authorization header, is removed with element-scope refusals, and an operation with no alternative left is refused
 * at operation scope. Each related site names its own document: an unusable scheme where it is declared or added, and
 * a list where it stands, the author config's requirement in the config document. The author config's `security.add` adds schemes after the declared ones, refuses a name the spec
 * declares at document scope, applies its requirement only where the spec declares no security, and reaches nothing
 * from a spec requirement (AS-1). Findings come in document order.
 *
 * Oracle: design 6.5's model of schemes and alternatives, applied to the drawn document and author config.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type SecurityFeature,
	securityFeatures,
	securitySpace
} from "#test/normalize/security.fixtures.ts"

/**
 * A document's schemes and its operation's alternatives normalize as design 6.5 states. Its budget replaces the
 * twenty-two example cases of the four suites it converts (author-supplied, security-metadata-url, security-mtls and
 * security-token), twice over.
 */
export const securityRules = property.explore(securitySpace, {
	needs: {},
	situations: [
		"apiKey scheme",
		"http basic scheme",
		"http bearer scheme",
		"unsupported http scheme",
		"mutualTLS scheme",
		"oauth2 scheme",
		"openIdConnect scheme",
		"invalid apiKey name",
		"deprecated scheme",
		"metadata URL recorded",
		"metadata URL left out",
		"unsafe characters stripped",
		"operation list over the root",
		"root list inherited",
		"no security declared",
		"conflicting Authorization",
		"undeclared scheme named",
		"unusable scheme named",
		"unusable added scheme named",
		"operation refused with no alternative left",
		"author requirement left no alternative",
		"anonymous alternative",
		"added scheme applied",
		"added scheme collides",
		"spec requirement names an added scheme",
		"scheme environment name"
	] satisfies ReadonlyArray<Reached<SecurityFeature>>,
	check: (_, c: Case<SecurityFeature>) => (sketch) =>
		Effect.gen(function* () {
			const expected = expectedOf(sketch)
			c.noteAll(securityFeatures(sketch, expected))
			const actual = yield* actualOf(sketch)
			assert.deepEqual<typeof expected>(actual, expected)
		}),
	oracle: {
		kind: "specification",
		name: "design 6.5's schemes and alternatives, applied to the drawn document and author config"
	},
	kept: [
		{
			token: ReplayToken(
				"packages/cli-generator/test/normalize/security.test.ts#securityRules:40000.12:0.0.1.1.4.0.1.1.0.0.0.0"
			),
			reason:
				"the author config adds an http digest scheme and its requirement names it: SEC-02 related the spec's /components/securitySchemes/added, a site the spec does not hold, where the scheme stands at /security/add/schemes/added in the config (security.ts nameRefusal pointed every unusable name into the spec; neon-r2 cg-normalize#9)",
			since: "2026-12-09"
		},
		{
			token: ReplayToken(
				"packages/cli-generator/test/normalize/security.test.ts#securityRules:544200.16:0.1.0.0.0.0.1.1.0.0.1.0.0.1.0.0.0.0"
			),
			reason:
				"the spec declares no security and the author config's requirement names only an undeclared scheme: SEC-06 related /security/add/requirement in the spec, where that list stands in the config (operations.ts diagnose placed every related pointer in the entry document; neon-r2 cg-normalize#9)",
			since: "2026-12-09"
		}
	],
	budget: { floor: 11, steered: 256 },
	kills: [
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "\t\t\trelated: [unusable.origin]",
			replacement:
				'\t\t\trelated: [{ document: resolution.document, pointer: formatPointer(["components", "securitySchemes", resolved]) }]',
			why: "An unusable scheme the author config adds is related at the spec's components, where it does not stand; the property fails on its kept case."
		},
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: '"SEC-06/no-satisfiable-alternative", site, [policy.policy.origin]',
			replacement:
				'"SEC-06/no-satisfiable-alternative", site, [{ document: resolution.document, pointer: policy.policy.origin.pointer }]',
			why: "SEC-06 relates the author config's requirement in the spec document; the property fails on its kept case."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "Option.getOrElse(node.deprecated, () => false)",
			replacement: "Option.getOrUndefined(node.deprecated)",
			why: "A scheme that writes no `deprecated` is decoded with the mark absent, so it is refused as malformed and every alternative naming it is removed; the property fails (CATCH's evidence, mutant 887e3a2408)."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "\t\t\tif (known !== undefined && known !== member) {",
			replacement: "\t\t\tif (known !== undefined && known === member) {",
			why: "Resolution takes a member it already holds for a new one, so the document set is refused; the property fails (CATCH's evidence, mutant 503dbfe0f1)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'keyWhere(Str.isNonEmpty, "unknown-key"),\n\t\t\t\t\tcredentialVariable',
			replacement:
				'keyWhere((name) => name === "add", "unknown-key"),\n\t\t\t\t\tcredentialVariable',
			why: "The author config's `security` refuses every scheme's environment name and admits only `add`, so a config naming a scheme's variable is refused; the property fails (CATCH's evidence, mutant 7195dc3ec1)."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "Str.isEmpty(name)",
			replacement: "Str.isNonEmpty(name)",
			why: "Every scheme normalize can model is refused as malformed, and only one with an empty name is kept; the property fails (CATCH's evidence, mutant a20dfcc157)."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original:
				'[\n\t\t...operation.pipe(\n\t\t\tOption.map((tokens): Source => ({\n\t\t\t\tpointer: formatPointer([...tokens, "security"]),\n\t\t\t\trows: ["SEC-01", "SEC-04"]\n\t\t\t})),\n\t\t\tOption.toArray\n\t\t),\n\t\t{ pointer: formatPointer(["security"]), rows: ["SEC-01", "SEC-03"] }\n\t]',
			replacement: '[{ pointer: formatPointer(["security"]), rows: ["SEC-01", "SEC-03"] }]',
			why: "An operation's own `security` is never read, so the root's list (or none) applies where the operation overrides it; the property fails (CATCH's evidence, mutant 0d376bbffa)."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original:
				"nodeOption(resolution, schemes).pipe(\n\t\tOption.filter(isObject),\n\t\tOption.match({ onNone: (): string[] => [], onSome: (map) => Record.keys(map) })\n\t)",
			replacement: "nodeOption(resolution, schemes).pipe(Option.filter(isObject))",
			why: "The declared schemes' names are never listed, so no scheme is modelled and every requirement names an undeclared one; the property fails (CATCH's evidence, mutant dadf3d56a5)."
		}
	]
})
