import { canonicalEquals } from "#compiler/core/canonical.ts"
import type { ClockBinding, ClockSource } from "#compiler/ir/clock.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { type CheckedRead, ownCheck, type PriorCheck } from "#compiler/program/compile.ts"
import type { WriteFrontend } from "#compiler/write/frontend/compile.ts"

/**
 * What a write front end is a function of beside its ChangeSet and its claims (write/frontend/compile.ts
 * FrontendOptions), as a workload's plan and a login's served compile each name it: the law model of the artifacts it
 * is compiled over, a basis's (physical/install/plan.ts PlanBasis `model`), which every artifacts of one basis hold and
 * fix the checked schema, the derived analysis and the codes of, and which artifacts of another basis never hold; the
 * login and the role whose ChangeSet it is, by their owned names, which fix the role's checked world over that basis;
 * the program, by its name in the login's workloads, which fixes the ChangeSet; the clock binding it serves; and where
 * its readings of the clock count from. The front end reads no installed name (no `world` among its options), so two
 * artifacts of one basis that name the installation apart, a plan's over unserved parameter types and a served
 * compile's over planned ones, compile one front end of one key.
 */
export interface FrontendKey {
	readonly laws: LawModel
	readonly login: string
	readonly role: string
	readonly program: string
	readonly clock: ClockBinding
	readonly source: ClockSource
}

/**
 * What a read's check is a function of beside its query (program/compile.ts CheckedRead), as a workload's plan and a
 * login's served compile each name it: the law model of the artifacts it is checked over, which fixes the base the
 * role's reader reads (FrontendKey `laws`); the login and the role whose reader checks it, by their owned names; the
 * program, by its name in the login's workloads, which fixes the query; the clock binding it is checked under; and how
 * it is read. The served compile holds the check to the checked schema it compiles over before it lowers it, so a key
 * names no more than where a check is taken.
 */
export interface CheckKey {
	readonly laws: LawModel
	readonly login: string
	readonly role: string
	readonly program: string
	readonly clock: ClockBinding
	readonly read: CheckedRead["read"]
}

/**
 * The front ends a workload's plan compiled of its ChangeSets over the roles their workloads run on
 * (program/workload/compile.ts planWorkload), each under the claims of every context (write/frontend/entry.ts
 * EntryClaims `every`), by its key (FrontendKey): what a login's served compile reads for the variant of each such
 * ChangeSet in which every fill context holds a fact (change.ts preparedVariants), whose front end is that one, where it
 * compiled the ChangeSet a second time; and the check the plan made of each read program on the role whose reader its
 * served compile compiles it on (program/workload/compile.ts plannedRead), by its key (CheckKey), which that compile
 * lowers where it would check the query a second time. Owned by the generate that plans and serves, and dropped with it.
 */
export class PlannedFrontends {
	readonly #planned: Map<string, PlannedFrontend>
	readonly #checks: Map<string, PlannedCheck>

	/** Each of `planned`'s front ends, compiled under every context's claims, as the front end of its key; each of
	 * `checks`' checks as the check of its key. */
	constructor(planned: ReadonlyArray<PlannedFrontend>, checks: ReadonlyArray<PlannedCheck>) {
		this.#planned = new Map(planned.map((p) => [placeOf(p.key), p] as const))
		this.#checks = new Map(checks.map((c) => [placeOf(c.key), c] as const))
	}

	/**
	 * The front end of `key` under every context's claims, taken: the plan's, where it planned the program of that login
	 * and role over the same law model with the same clock binding and source; none otherwise, so a moved clock or a
	 * program its plan read over a level compiles its own. A login over a level below the configured schema's is planned
	 * over its level's law model, the one its served compile reads (cli/generate.ts plannedLogins), so its front ends are
	 * taken as a login's over the configured level are. Whatever it held at the key's place
	 * is gone once taken, so the served compile that takes it holds the one reference to it, and the front end dies with
	 * the compiles that read it, a role's ChangeSet compiled at READ COMMITTED under its borrows (program/workload/change.ts
	 * ChangeEntry), where every front end the plan compiled lived through the whole served round (metis's full
	 * installation: 213 of them, 1,198 MB as its changes began).
	 */
	take(key: FrontendKey): WriteFrontend | undefined {
		const place = placeOf(key)
		const planned = this.#planned.get(place)
		this.#planned.delete(place)
		return planned !== undefined &&
			planned.key.laws === key.laws &&
			planned.key.source.kind === key.source.kind &&
			canonicalEquals(planned.key.clock, key.clock)
			? planned.frontend
			: undefined
	}

	/**
	 * The check of `key`, taken: the plan's, where it checked the program of that login on that role's reader over the
	 * same law model, read alike under the same clock binding; none otherwise (`own`). Whatever it held at the key's place is
	 * gone once taken, as a front end is (take), so the check dies with the compile that lowers it, and a role whose
	 * reader compiled the query already drops it unread.
	 */
	takeCheck(key: CheckKey): PriorCheck {
		const place = placeOf(key)
		const planned = this.#checks.get(place)
		this.#checks.delete(place)
		return planned !== undefined &&
			planned.key.laws === key.laws &&
			planned.key.read === key.read &&
			canonicalEquals(planned.key.clock, key.clock)
			? { kind: "planned", checked: planned.checked }
			: ownCheck
	}
}

/** A front end a plan compiled under every context's claims, with its key. */
export interface PlannedFrontend {
	readonly key: FrontendKey
	readonly frontend: WriteFrontend
}

/** A read's check a plan made on the reader of the role its key names, with its key. */
export interface PlannedCheck {
	readonly key: CheckKey
	readonly checked: CheckedRead
}

/** Where a key's front end or check is recorded: its login, role and program, each a declared name, which holds no NUL. */
const placeOf = (key: FrontendKey | CheckKey): string =>
	`${key.login}\u0000${key.role}\u0000${key.program}`

/** No front end or check planned: the served compile of a login whose workloads no plan compiled beside it. */
export const noPlannedFrontends: PlannedFrontends = new PlannedFrontends([], [])
