/**
 * Effective servers and the bound origin set (design 6.4, 9 I3), as effectiveServers and boundOrigins give them: the
 * operation level wins over the path item, which wins over the root; an absent or empty root is the single server `/`,
 * and an empty override is refused; a value that is no list of Server Objects, an illegal template and an undeclared
 * variable are refused, each at operation scope naming the operation, so normalize omits the operation whose level
 * they refuse and no operation is assembled with no server. A server is accepted only when the author config lists it, by URL or, on 3.2, by name, and an
 * accepted server must pass the baked-default rules (https, or http with allowInsecure; no userinfo, query or
 * fragment; a relative server only through retrievalUri; a scheme or authority variable only with an enum; a path
 * variable value staying on the server's origin), the first refusing assignment of its variables naming the code, at
 * the config entry that accepts it and never echoing the secret it carries. An accepted server expands to every origin
 * its enums give; the bound set adds the author's acceptedOrigins under the same rules, sorted and without repeats.
 *
 * Oracle: design 6.4's server levels and baked-default rules, applied to the drawn templates as they are written.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	echoesNoSecret,
	expectedOf,
	type ServersFeature,
	serversFeatures,
	serversSpace
} from "#test/normalize/servers.fixtures.ts"

/**
 * An operation's servers and the run's bound origins are what design 6.4 states. Its budget replaces the thirty-six
 * example cases of the suite it converts, twice over.
 */
export const serversRules = property.explore(serversSpace, {
	needs: {},
	situations: [
		"operation omitted by its refused level",
		"operation level wins",
		"path item level wins",
		"root level",
		"implicit server",
		"empty override",
		"servers not a list",
		"server not an object",
		"invalid template",
		"undeclared variable",
		"accepted by URL",
		"accepted by name",
		"name ignored before 3.2",
		"server not accepted",
		"insecure scheme refused",
		"insecure scheme allowed",
		"unsupported scheme",
		"userinfo refused",
		"query or fragment refused",
		"relative needs retrievalUri",
		"relative through retrievalUri",
		"unsupported relative form",
		"variable needs an enum",
		"enumerated host expanded",
		"two variables expanded",
		"path variable value refused",
		"value leaves the authority",
		"accepted origin refused",
		"accepted origins bound"
	] satisfies ReadonlyArray<Reached<ServersFeature>>,
	check: (_, c: Case<ServersFeature>) => (sketch) =>
		Effect.gen(function* () {
			const expected = expectedOf(sketch)
			c.noteAll(serversFeatures(sketch, expected))
			const actual = yield* actualOf(sketch)
			assert.deepEqual<typeof expected>(actual, expected)
			assert.ok(echoesNoSecret(actual), "no diagnostic echoes a secret")
		}),
	oracle: {
		kind: "specification",
		name: "design 6.4's server levels and baked-default rules, applied to the drawn templates"
	},
	kept: [
		{
			token: ReplayToken(
				"packages/cli-generator/test/normalize/servers.test.ts#serversRules:1fffffff.0:0.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"a 3.1 root whose servers is no list (SRV-01, operation scope): its one operation was assembled with no server, so its command called the root's servers silently, where the refusal omits it (operations.ts assembleOne read no servers outcome; neon-r2 cg-normalize#3)",
			since: "2026-12-09"
		}
	],
	budget: { floor: 18, steered: 512 },
	kills: [
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original:
				'\t\tServersOutcome.$is("Refused")(servers) ||\n\t\tArr.some(responses.diagnostics, (diagnostic) => diagnostic.scope._tag === "operation")\n\t) {\n\t\treturn { diagnostics: withoutAuthorChoiceNotices(diagnostics), kind: "omitted" }\n\t}\n\n\tconst operationId = Option.filter(\n\t\tOption.fromUndefinedOr(stringMember(raw.node, "operationId")),\n\t\tisNonEmptyText\n\t)\n\tconst operation: Operation = {\n\t\tbody: body.kind === "sent" ? body.body : noBody,\n\t\tdeprecated: raw.fields.deprecated,\n\t\tdocs: raw.fields.docs,\n\t\tkey: { method: raw.method, path: raw.path },\n\t\tname: Option.match(operationId, {\n\t\t\tonNone: (): OperationName => ({ _tag: "Route" }),\n\t\t\tonSome: (id): OperationName => ({ _tag: "OperationId", operationId: id })\n\t\t}),\n\t\tnaming: naming.kind === "named" ? naming.value : unnamed,\n\t\torigin: { document: resolution.document, pointer: raw.site },\n\t\tparameters: parameters.parameters,\n\t\tresponses: responses.responses,\n\t\trows: rowsOf(shared, raw, merged, body, policy.policy.declared),\n\t\tsecurity: policy.policy,\n\t\tservers: servers.servers,',
			replacement:
				'\t\tArr.some(responses.diagnostics, (diagnostic) => diagnostic.scope._tag === "operation")\n\t) {\n\t\treturn { diagnostics: withoutAuthorChoiceNotices(diagnostics), kind: "omitted" }\n\t}\n\n\tconst operationId = Option.filter(\n\t\tOption.fromUndefinedOr(stringMember(raw.node, "operationId")),\n\t\tisNonEmptyText\n\t)\n\tconst operation: Operation = {\n\t\tbody: body.kind === "sent" ? body.body : noBody,\n\t\tdeprecated: raw.fields.deprecated,\n\t\tdocs: raw.fields.docs,\n\t\tkey: { method: raw.method, path: raw.path },\n\t\tname: Option.match(operationId, {\n\t\t\tonNone: (): OperationName => ({ _tag: "Route" }),\n\t\t\tonSome: (id): OperationName => ({ _tag: "OperationId", operationId: id })\n\t\t}),\n\t\tnaming: naming.kind === "named" ? naming.value : unnamed,\n\t\torigin: { document: resolution.document, pointer: raw.site },\n\t\tparameters: parameters.parameters,\n\t\tresponses: responses.responses,\n\t\trows: rowsOf(shared, raw, merged, body, policy.policy.declared),\n\t\tsecurity: policy.policy,\n\t\tservers: ServersOutcome.$is("Usable")(servers) ? servers.servers : [],',
			why: "A refused servers level no longer omits its operation, which is assembled with no servers; the property fails on its kept case."
		},
		{
			file: "packages/cli-generator/src/normalize/servers.ts",
			original: "\tif (Arr.some(variableNames(url), (name) => !Record.has(variables, name))) {",
			replacement: "\tif (Arr.some(variableNames(url), (name) => Record.has(variables, name))) {",
			why: "A server whose variables are all declared is refused as using an undeclared one, and one using an undeclared variable is built; the property fails (CATCH's evidence, mutant 2270f82c90)."
		},
		{
			file: "packages/cli-generator/src/normalize/servers.ts",
			original: "!Arr.isReadonlyArrayNonEmpty(value)",
			replacement: "Arr.isReadonlyArrayNonEmpty(value)",
			why: "An empty servers list is read as a list of servers and a non-empty one as empty, so the implicit `/` and SRV-16 land on the wrong levels; the property fails (CATCH's evidence, mutant 601946ab55)."
		},
		{
			file: "packages/cli-generator/src/normalize/servers.ts",
			original: "\tif (Arr.some(names, (name) => !hasEnum(variables, name))) {",
			replacement: "\tif (Arr.every(names, (name) => !hasEnum(variables, name))) {",
			why: "An origin span needs an enum only when none of its variables has one, so a span with one enumerated and one free variable is accepted; the property fails (CATCH's evidence, mutant 70b30ee556)."
		},
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: 'itemMember(raw.item.item, "servers"),',
			replacement: "Option.none(),",
			why: "The path item's servers are never chosen, so an operation under a path item with servers falls to the root's; the property fails (CATCH's evidence, mutant 8b746147d6)."
		},
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: 'level: "pathItem",',
			replacement: 'level: "root",',
			why: "A path item's servers are built at the root level, so they lose SRV-15 and an empty path item list reads as the implicit `/` where it is refused as SRV-16; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/servers.ts",
			original: '["acceptedOrigins", String(index)]',
			replacement: '["acceptedOrigins"]',
			why: "A refused acceptedOrigins entry is reported at the list, not at its own index; the property fails (CATCH's evidence, mutant eb8c9b6cf2)."
		},
		{
			file: "packages/cli-generator/src/normalize/servers.ts",
			original: "Option.isNone(declared)\n\t\t? Option.some({})",
			replacement: "Option.isNone(declared)\n\t\t? Option.none()",
			why: "A Server Object with no `variables` member is read as no Server Object, so a server declaring no variable is refused as SRV-01 instead of built; the property fails."
		}
	]
})
