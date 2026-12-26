/**
 * Throwaway bare-hub door probe for `scripts/hub-door.sh`: verifies end-to-end through a
 * `pre-receive` hook that direct `git push` and `jj git push` of an ungated commit (including a
 * 1-byte fixture change or spoofed `GRIZZLE_GATE_RECEIPTS`) are refused with zero ref movement,
 * that gated commits with tree-keyed receipts are accepted and forwarded cleanly, and that
 * fast-forward, commit-message, conflict-path, `Undoes:` and narrowed `Neon-review:` invariants
 * hold independently at the hub while `wip/<name>` branches pass the hub untouched.
 *
 * Oracle: the specification, `scripts/hub-door.sh`, `scripts/land-policy.sh` and metis-box's
 * `hub-door/pre-receive` contract.
 */

import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type HubDoorScenario,
	hubDoorScenarios,
	runHubDoorScenario
} from "#test/unit/dev/hub-door.fixtures.ts"

/** Every bare-hub door scenario is admitted or refused according to the hub door contract. */
export const hubDoorEnforcesReceiptsAndLandingPolicy = property.exhaust(finite(hubDoorScenarios), {
	needs: { checkout: Checkout.dir },
	situations: [
		"direct git push of ungated fixture change refused",
		"direct jj git push of ungated commit refused",
		"spoofed GRIZZLE_GATE_RECEIPTS cannot bypass pre-receive",
		"gated commit via git push accepted and forwarded",
		"gated commit via jj git push accepted and forwarded",
		"rewind with receipt refused",
		"gated compiler/src without Neon-review refused",
		"gated multi-commit cohesive slice sharing review.md accepted",
		"gated commit with empty message refused",
		"gated commit with jjconflict path refused",
		"gated commit with dropped receipt-pinned Undoes refused",
		"ungated wip branch passes hub without touching origin"
	] satisfies ReadonlyArray<Reached<HubDoorScenario>>,
	check: (resources, c) => (scenario) =>
		Effect.flatMap(resources.checkout, (checkout) => runHubDoorScenario(checkout, scenario, c)),
	oracle: {
		kind: "specification",
		name: "scripts/hub-door.sh and scripts/land-policy.sh bare-hub pre-receive contract"
	},
	box: "every bare-hub push refusal and acceptance mode over git push and jj git push",
	kept: [],
	kills: [
		{
			file: "scripts/hub-door.sh",
			original: 'grizzle_receipt_line "$new" ||',
			replacement: "true ||",
			why: "Skipping the tree-keyed receipt check lets ungated direct pushes advance main."
		},
		{
			file: "scripts/hub-door.sh",
			original: '\t! git merge-base --is-ancestor "$old" "$new" 2> /dev/null; then',
			replacement: "\tfalse; then",
			why: "Skipping the fast-forward check lets a forced rewind with a receipt move main backward."
		},
		{
			file: "scripts/hub-door.sh",
			original: 'grizzle_check_range "hub-door" "$old" "$new" "$work" || exit 1',
			replacement: ":",
			why: "Skipping commit-range checks lets gated commits with empty messages, jjconflict paths or missing Neon-review pass the door."
		},
		{
			file: "scripts/hub-door.sh",
			original: 'grizzle_check_receipt_undoes "$old" "$new" "$GRIZZLE_RECEIPT_LINE" ||',
			replacement: "true ||",
			why: "Skipping receipt-pinned Undoes verification lets a reworded commit strip a required Undoes trailer while reusing its tree receipt."
		}
	]
})
