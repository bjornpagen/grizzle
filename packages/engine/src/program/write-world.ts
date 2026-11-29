import { updatesOf } from "#compiler/core/privilege.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { privilegesOf, roleGrants } from "#compiler/physical/ddl/roles.ts"
import type { ArtifactsWorld } from "#compiler/program/schema.ts"
import type { WriteWorld } from "#compiler/write/entry/precheck.ts"

/** What a write compiled over artifacts of `world` writes as (write/entry/precheck.ts WriteWorld): reality, or the role,
 * with its names, its grants (physical/ddl/roles.ts roleGrants), the columns they let it update (updatesOf) and the
 * table privileges they hold (privilegesOf), and its world views (physical/access/world-views.ts roleWorldViews). */
export const writeWorldOf = (world: ArtifactsWorld, laws: LawModel): WriteWorld => {
	if (world.kind !== "role") {
		return { kind: "reality" }
	}
	const grants = roleGrants(laws, world.checked.world)
	return {
		kind: "role",
		names: world.names,
		grants,
		updates: updatesOf(grants),
		privileges: privilegesOf(grants),
		views: world.views.map((v) => v.binding)
	}
}
