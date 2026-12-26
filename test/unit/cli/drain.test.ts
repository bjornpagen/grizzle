/**
 * `grizzle drain`'s arguments and words (packages/cli/src/command.ts, errors.ts): the command takes its configuration
 * file and at least one deployment, each a non-empty argument, named once however often it is written; `grizzle --help`
 * states the command and what it cannot refuse; and the two refusals it adds (GZ0936, a name that leases nothing;
 * GZ0916, a held history lock) and GZ0918 print the lines an operator acts on.
 *
 * Oracle: the specification, command.ts's `usage` and errors.ts's JSDoc.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { parseCommand, usage } from "#cli/command.ts"
import { DrainBusy, diagnosticOf, Leased, NotLeased } from "#cli/errors.ts"

const cases = [
	"deployments named once each, in order",
	"no deployment",
	"an empty deployment",
	"no configuration",
	"the usage states the command",
	"a name that leases nothing",
	"no deployment leases",
	"a held history lock",
	"a folder refused over leases names the command"
] as const
type Case = (typeof cases)[number]

const judge = (c: Case): void => {
	switch (c) {
		case "deployments named once each, in order":
			assert.deepEqual(
				parseCommand(["drain", "grizzle.config.ts", "dpl_b", "dpl_a", "dpl_b", "--lock-wait"]),
				{
					kind: "command",
					command: {
						kind: "drain",
						config: "grizzle.config.ts",
						deployments: ["dpl_b", "dpl_a", "--lock-wait"]
					}
				},
				"every argument after the configuration is a deployment, named once"
			)
			return
		case "no deployment":
			assert.deepEqual(
				parseCommand(["drain", "grizzle.config.ts"]),
				{
					kind: "malformed",
					detail:
						"grizzle drain takes its configuration file and the deployments to drain, at least one"
				},
				"a drain names its deployments"
			)
			return
		case "an empty deployment":
			assert.deepEqual(
				parseCommand(["drain", "grizzle.config.ts", "dpl_a", ""]),
				{
					kind: "malformed",
					detail:
						"grizzle drain takes its configuration file and the deployments to drain, at least one"
				},
				"no deployment is the empty text"
			)
			return
		case "no configuration":
			assert.deepEqual(
				parseCommand(["drain"]),
				{ kind: "malformed", detail: "grizzle drain takes its configuration file" },
				"a drain names its configuration"
			)
			return
		case "the usage states the command":
			assert.ok(
				Str.includes("  grizzle drain <config> <deployment>...\n")(usage) &&
					Str.includes("GZ0918")(usage) &&
					Str.includes("naming one that still serves is not refused")(usage),
				"grizzle --help states grizzle drain, when to run it and what it cannot refuse"
			)
			return
		case "a name that leases nothing":
			assert.deepEqual(
				diagnosticOf(
					new NotLeased({ deployments: ["dpl_x", "dpl_y"], leasing: ["dpl_a", "dpl_b"] })
				),
				{
					lines: [
						"grizzle GZ0936 no installation of this database holds a lease of dpl_x, dpl_y: nothing was drained; the deployments that lease are dpl_a, dpl_b"
					],
					status: 1
				},
				"a refused drain names what leases nothing and what leases"
			)
			return
		case "no deployment leases":
			assert.deepEqual(
				diagnosticOf(new NotLeased({ deployments: ["dpl_x"], leasing: [] })),
				{
					lines: [
						"grizzle GZ0936 no installation of this database holds a lease of dpl_x: nothing was drained; no deployment leases"
					],
					status: 1
				},
				"a refused drain says when nothing leases"
			)
			return
		case "a held history lock":
			assert.deepEqual(
				diagnosticOf(new DrainBusy({ root: "Shop" })),
				{
					lines: [
						"Shop GZ0916 another session holds the migration history's lock: nothing was drained; drain again once its migration ends"
					],
					status: 1
				},
				"a drain beside a migration is refused at its installation"
			)
			return
		case "a folder refused over leases names the command":
			assert.deepEqual(
				diagnosticOf(new Leased({ at: "migrations/Shop/3_c", deployments: ["dpl_a", "dpl_b"] })),
				{
					lines: [
						"migrations/Shop/3_c GZ0918 dpl_a, dpl_b still lease bindings no contract the folder accepts holds: each drains first (grizzle drain, once the deployment is gone)"
					],
					status: 1
				},
				"GZ0918 names the command that drains"
			)
			return
	}
}

export const drainNamesItsDeploymentsAndItsRefusalsNameWhatLeases = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) => Effect.sync(() => judge(c)),
		oracle: { kind: "specification", name: "command.ts's usage and errors.ts's JSDoc" },
		box: "grizzle drain's arguments (deployments, none, empty, no configuration), its usage, and the lines of GZ0936, GZ0916 (drain) and GZ0918",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/command.ts",
				original: "\t\t\tconst deployments = Arr.dedupe(rest)",
				replacement: "\t\t\tconst deployments = rest",
				why: "A deployment written twice is drained twice: its second line reports leases the first already ended."
			}
		]
	}
)
