/**
 * The names plan (names/index.ts) over normalized APIs drawn from the names that collide, fold alike or take a name the
 * generated modules hold: operation ids and routes, tags with parent chains, path, query and header parameters,
 * JSON, multipart and binary bodies over component schemas, and author configs that rename, skip or name an operation
 * that is not there, strict or not. Every plan keeps design 4.4's laws: each operation is one command, or refused at
 * operation scope, or skipped with a notice; command names and identifiers are unique in their module and none is a
 * reserved word, a name its module holds (the package imports, runtime namespaces and `cli/root.ts` bindings) or another
 * command's family member; an identifier is suffixed only when its fold is taken and then OPR-06/renamed is reported, a
 * group namespace likewise with TAG-02/renamed; segments are safe and none is root, servers or security; a command's
 * flags, their negations and its positionals are unique and none reserved; every domain name a body reads is exported
 * by domain/schemas.ts and the api and cli modules emit whatever the domain names are, a schema named `Root` or a child
 * group's cli alias among them; and an override matching nothing is reported, a refusal under --strict.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	brokenLawsOf,
	type Feature,
	featuresOf,
	planOf,
	planSpace
} from "#test/names/plan.fixtures.ts"

/**
 * A drawn API's plan keeps every law. Its budget replaces 49 example cases (plan 45, reserved 4): 49 independent cases,
 * and up to 34 steered while one of its 17 situations is unreached, each reached by its own aimed arm.
 */
export const namePlan = property.explore(planSpace, {
	needs: {},
	situations: [
		"a command collision refused",
		"a group collision refused",
		"a segment collision refused",
		"an empty name refused",
		"a reserved segment refused",
		"a flag collision refused",
		"an identifier suffixed",
		"a namespace suffixed",
		"a root binding avoided",
		"a parent chain nested",
		"a renamed command",
		"a skipped operation",
		"an unmatched override",
		"a multipart body's schema import",
		"a body schema named as a module's binding",
		"a parent's namespace suffixed",
		"a positional and a boolean flag"
	],
	check: (_, k: Case<Feature>) => (c) =>
		Effect.gen(function* () {
			const planned = yield* planOf(c)
			k.noteAll(featuresOf(planned.plan))
			assert.deepEqual(brokenLawsOf(c, planned), [])
		}),
	oracle: {
		kind: "universal",
		name: "design 4.4's laws: accounting, uniqueness, held names, suffixes only when taken and noticed, exported imports"
	},
	kept: [
		{
			token: ReplayToken(
				"packages/cli-generator/test/names/plan.test.ts#namePlan:-:1.0.0.0.0.1.2.0.1.0.0.1.1.0.0.0"
			),
			reason:
				"a group's command whose identifier folds to `group`, the command its module exports: it is suffixed, as the group module holds the name, where the laws held the name for no module and called the suffix one for nothing (found by the push gate's rotating stream at TEST_SEED=3990536058)",
			since: "2026-11-19"
		},
		{
			token: ReplayToken(
				"packages/cli-generator/test/names/plan.test.ts#namePlan:-:2.0.0.0.0.1.0.0.1.b.0.0.0.0.0.1.0.1.1.0.1.0.0.1.1.2.0.0"
			),
			reason:
				"a command tagged `imports`, a child of `users`, before a `users` command whose JSON body is the schema `Users`: the users namespace was suffixed past that domain name, and its TAG-02/renamed notice was reported at the first use of the group's chain, the imports command's tag, under no command of the group (main d3a46e84, R2-CG-NORM's census)",
			since: "2026-12-09"
		}
	],
	budget: { floor: 13, steered: 34 },
	kills: [
		{
			file: "packages/cli-generator/src/names/plan.ts",
			original: "\tnames.events,\n",
			replacement: "",
			why: "A command claims no `<cmd>Events`, so a command named `<cmd>-events` beside a streaming `<cmd>` keeps that identifier and its api module declares it twice; the property fails (neon-r2 cg-emit#6, case F)."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original: "\t\t\tfirst.set(own.value, candidate)",
			replacement: "{}",
			why: "A group's first use is the first operation of its chain, so a parent's renamed namespace is noticed at its child's command and tag, under none of its own commands; the property fails on a parent's namespace suffixed (neon-r2 R2-CG-NORM's census red)."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original: "new Set([...fixedNamespaces, ...groupModuleNames, namespace, ...foreign]),",
			replacement: "new Set([...fixedNamespaces, namespace, ...foreign]),",
			why: "A group's command keeps the identifier `group`, which its module exports as its group command, so the module declares it twice; the property fails."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original: "Option.getOrElse(claim(base.name), () =>",
			replacement: "Option.getOrElse(Option.none<Claim>(), () =>",
			why: "A command identifier is suffixed even when its fold and every name it declares are free, so it is renamed for nothing; the property fails (CATCH's evidence, mutant 557cb2426e)."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original: "planned.set(node, namespace)",
			replacement: "{}",
			why: "No group gets its planned namespace, so planning any tagged operation fails; the property fails (CATCH's evidence, mutant e6388e44a5)."
		},
		{
			file: "packages/cli-generator/src/names/plan.ts",
			original: 'const boolean = input._tag === "Boolean"',
			replacement: "const boolean = false",
			why: "A style-serialized boolean parameter is planned as a value flag, so its negation is never planned or reserved; the property fails."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original: "byName.getOrInsertComputed(entry.container, () => new Map<string, Named[]>())",
			replacement: "new Map<string, Named[]>()",
			why: "Commands are tallied by name into a container that was never made, so planning any operation fails; the property fails (CATCH's evidence, mutant eee6e19c02)."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original: "\t\tnames.getOrInsertComputed(entry.name, () => []).push(entry)",
			replacement: "\t\tnames.get(entry.name)?.push(entry)",
			why: "A name's list of commands is never started, so two commands of one group that fold to one name are never told apart and no OPR-06 command collision is refused; the property fails."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original:
				'\tif (first !== undefined) {\n\t\tcollector.folded(first.operation, "TAG-02", "Tag", first.tagPointer, node.notes)',
			replacement:
				'\tif (first === undefined) {\n\t\tcollector.folded(first.operation, "TAG-02", "Tag", first.tagPointer, node.notes)',
			why: "A group's TAG-02 notices are reported only when it has no first operation, so a renamed namespace goes unnoticed; the property fails (CATCH's evidence, mutant 72955079dd)."
		}
	]
})
