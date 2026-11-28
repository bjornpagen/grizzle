import { updatesOf } from "#compiler/core/privilege.ts"
import type { ClockBinding, ClockSource } from "#compiler/ir/clock.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { servedCatalog } from "#compiler/physical/access/catalog.ts"
import { privilegesOf, roleGrants } from "#compiler/physical/ddl/roles.ts"
import type { ParamSource } from "#compiler/physical/install/plan.ts"
import type { ArtifactsWorld, SchemaArtifacts } from "#compiler/program/schema.ts"
import type { WriteWorld } from "#compiler/write/entry/precheck.ts"
import type { EntryClaims } from "#compiler/write/frontend/entry.ts"
import type { PrepareWriteOptions } from "#compiler/write/program/compile.ts"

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

/**
 * What a write compiled over `artifacts` is prepared under (write/program/compile.ts PrepareWriteOptions), for the
 * contexts `claims` holds a fact of, its clocked parameters `clock` counting from `source`: the one builder of them, the
 * workload planner's (program/workload/change.ts) and every test's alike, so no write compiles against a catalog the
 * planner would not derive. Its catalog is the installation's as `artifacts` serve it (physical/access/catalog.ts
 * servedCatalog): its law model under its installed names, beside the world views of the role it writes as.
 */
export const writeOptionsOf = <S extends ParamSource>(
	artifacts: SchemaArtifacts<S>,
	claims: EntryClaims,
	clock: ClockBinding,
	source: ClockSource
): PrepareWriteOptions => {
	const world = artifacts.world
	return {
		names: artifacts.names,
		reads: artifacts.reads,
		claims,
		world: writeWorldOf(world, artifacts.laws),
		laws: artifacts.laws,
		derived: artifacts.derived,
		clock,
		source,
		catalog: servedCatalog(
			artifacts.laws,
			artifacts.names,
			world.kind === "role" ? world.views.map((v) => v.binding) : []
		)
	}
}
