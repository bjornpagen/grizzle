import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
/**
 * The executor's boundary (test/types/executor/boundary.ts): over every source a harness has handed baseArtifacts by
 * every door a compiled program passes on its way to a run (a role's, a login's and a bench gate's compiled
 * query's artifacts, and runWrite over runtimeEntry), a probe compiles exactly when an installation stands behind its
 * source, ParamSource `planned` or `recorded`, and is refused for `unserved` written out, the `unserved` constant and a
 * source of any kind; and runWrite takes an entry exactly when a door minted it. Each probe and each entry is a cell of
 * the box; a batch's cells are one program, checked disarmed. Oracle: the box's own source kind, and whether a door
 * minted the entry. A door that holds a role's artifacts (a role's, a login's) is handed the role's, reality's read
 * through its views, and is refused reality's.
 */
import { ReplayToken } from "@bjornpagen/testing/property"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { boundaryBox } from "#test/types/executor/boundary.dictionary.ts"
import { boundaryProgram } from "#test/types/executor/boundary.ts"

/**
 * Over every source by every door to a run, a compiled program reaches the executor exactly when an installation stands
 * behind its source, and runWrite takes exactly a minted entry.
 */
export const boundary = boxAgreement(finite(word(boundaryBox)), {
	box: "every source a harness hands baseArtifacts (planned, recorded, unserved written out, the unserved constant, a source of any kind) by every door to a run, read through the role's views where the door holds a role's; reality's artifacts at each door that holds a role's; and an entry's parts minted and unminted",
	situations: [],
	notes: () => [],
	program: boundaryProgram,
	oracle: {
		kind: "specification",
		name: "the box's own source kind, whether a role's door is handed a role's artifacts, and whether a door minted the entry"
	},
	kept: [
		{
			token: ReplayToken("test/types/executor/boundary.test.ts#boundary:-:2"),
			reason:
				"a planned source through a login's artifacts: since b06f7c55 (neon-r2, SchemaArtifacts typed by its world) a login's ServableRole holds RoleArtifacts, a role's read through its views, where the probe handed it reality's (baseArtifacts), so the planned probe was refused, RealityArtifactsWorld lacking named, checked, names and views (red at main 805f774c, BUILDER-RETURN-ANY); the role's doors now hand a role's artifacts over the source (roleArtifacts) and are refused reality's",
			since: "2026-12-10"
		}
	],
	kills: [
		{
			file: "packages/engine/src/program/schema.ts",
			original: 'export type InstalledSource = Exclude<ParamSource, { readonly kind: "unserved" }>',
			replacement: "export type InstalledSource = ParamSource",
			why: "An unserved source stands behind an installation's artifacts (program/schema.ts InstalledSource), so a role's, a login's and a bench gate's artifacts take a plan no installation installs; each refused probe compiles and the program fails."
		},
		{
			file: "packages/grizzle/src/adapter/served/role.ts",
			original:
				"\treadonly artifacts: RoleArtifacts<InstalledSource>\n\t/**\n\t * How a query is compiled",
			replacement:
				'\treadonly artifacts: import("#compiler/plan/common.ts").InstalledArtifacts\n\t/**\n\t * How a query is compiled',
			why: "A RoleContext holds artifacts of any world (served/role.ts RoleContext `artifacts`), so reality's stand in for a role's and its programs compile against the base's tables, past the role's views; the reality probe through a role's artifacts compiles and the program fails."
		},
		{
			file: "packages/engine/src/program/workload/change.ts",
			original:
				"\t/** Its base's artifacts over every relation, read through its views, as its login's (ChangeLogin `artifacts`). */\n\treadonly artifacts: RoleArtifacts<S>",
			replacement:
				"\t/** Its base's artifacts over every relation, read through its views, as its login's (ChangeLogin `artifacts`). */\n\treadonly artifacts: SchemaArtifacts<S>",
			why: "A login's role holds artifacts of any world (workload/change.ts RoleMembers `artifacts`), so reality's stand in for a role's; the reality probe through a login's artifacts compiles and the program fails."
		}
	]
})
