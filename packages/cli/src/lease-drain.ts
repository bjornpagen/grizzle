/**
 * Pure lease-drain planning for `grizzle migrate`: evaluates standing `binding_lease` rows against a pending folder's
 * accepted contracts and the caller's explicit drain policy (`MigrateDrain`), failing closed on any unauthorized
 * incompatible deployment so nothing is drained unless every blocked deployment is authorized.
 */

import { Array as Arr, Result, String as Str } from "effect"
import type { MigrateDrain } from "#cli/command.ts"
import { textOrder } from "#cli/installations.ts"

/** One accepted contract's login-to-member entries, each member digest in lower-case hex. */
export interface AcceptedContractMembers {
	readonly members: ReadonlyArray<Readonly<{ readonly login: string; readonly member: string }>>
}

/** One deployment's live leases planned for drain inside a retiring folder's cutover transaction. */
export interface PlannedLeaseDrain {
	readonly deployment: string
	readonly leases: number
}

/** One deployment's leases actually drained inside a committed cutover transaction during `grizzle migrate`. */
export interface MigrateDrained {
	readonly root: string
	readonly deployment: string
	readonly leases: number
}

/** Closed decision of evaluating standing binding leases against a pending folder's accepted contracts. */
export type LeaseDrainPlan =
	| {
			readonly kind: "refused"
			readonly deployments: Arr.NonEmptyReadonlyArray<string>
	  }
	| {
			readonly kind: "ok"
			readonly toDrain: ReadonlyArray<PlannedLeaseDrain>
			readonly remainingLive: ReadonlyArray<ReadonlyArray<string>>
	  }

const hexOf = (cell: string): string => (Str.startsWith("\\x")(cell) ? Str.slice(2)(cell) : cell)

/**
 * Evaluates `liveRows` (`[deployment, login, member]`) against `accepted` and `drain`:
 * - Every deployment holding at least one lease not admitted by `accepted` is blocked.
 * - Under `{ kind: "none" }`, any blocked deployment refuses (`Leased`, GZ0918).
 * - Under `{ kind: "named", deployments }`, any blocked deployment not listed in `deployments` refuses (`Leased`,
 *   GZ0918) so nothing is drained; otherwise every blocked deployment is planned in the order named.
 * - Under `{ kind: "all" }`, every blocked deployment is planned in `textOrder`, preserving leases of deployments
 *   whose bindings remain admitted by `accepted`.
 */
export const planLeaseDrain = (
	accepted: ReadonlyArray<AcceptedContractMembers>,
	liveRows: ReadonlyArray<ReadonlyArray<string>>,
	drain: MigrateDrain
): LeaseDrainPlan => {
	const admitted = (login: string, member: string): boolean =>
		Arr.some(accepted, (c) => Arr.some(c.members, (m) => m.login === login && m.member === member))
	const blocked: ReadonlyArray<string> = Arr.dedupe(
		Arr.filterMap(liveRows, ([deployment = "", login = "", member = ""]) =>
			admitted(login, hexOf(member)) ? Result.failVoid : Result.succeed(deployment)
		)
	)
	if (!Arr.isReadonlyArrayNonEmpty(blocked)) {
		return { kind: "ok", toDrain: [], remainingLive: liveRows }
	}
	if (drain.kind === "none") {
		return { kind: "refused", deployments: blocked }
	}
	if (drain.kind === "named") {
		const allowed = new Set(drain.deployments)
		const unauthorized = Arr.filter(blocked, (d) => !allowed.has(d))
		if (Arr.isReadonlyArrayNonEmpty(unauthorized)) {
			return { kind: "refused", deployments: unauthorized }
		}
	}
	const drainSet = new Set(blocked)
	const ordered =
		drain.kind === "named"
			? Arr.filter(drain.deployments, (d) => drainSet.has(d))
			: Arr.sort(blocked, textOrder)
	const toDrain = Arr.map(ordered, (deployment): PlannedLeaseDrain => ({
		deployment,
		leases: Arr.filter(liveRows, ([d = ""]) => d === deployment).length
	}))
	const remainingLive = Arr.filter(liveRows, ([d = ""]) => !drainSet.has(d))
	return { kind: "ok", toDrain, remainingLive }
}
