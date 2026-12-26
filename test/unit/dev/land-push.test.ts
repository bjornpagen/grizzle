/**
 * Landing-policy and receipt enforcement of `scripts/land-push.sh` and `scripts/land-policy.sh`:
 * test/fixture/golden-only commits under `compiler/test/` need no Neon call, commits touching
 * `packages/<pkg>/src/`, `compiler/src/` or `compiler/grizzle.ipkg` require valid `Neon-review:`
 * trailers (with multiple commits of one cohesive slice sharing one answered `review.md`), conflict
 * side paths and bogus `Undoes:` trailers are refused before any receipt is written, and a passing
 * landing emits a tree-keyed receipt and pushes to `hub` alone when the hub is a door (or `hub`
 * then `origin` before the door is enabled).
 *
 * Oracle: the specification, CONTRIBUTING "How changes land", `scripts/land-push.sh` and
 * `scripts/land-policy.sh`.
 */

import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type LandPushScenario,
	landPushScenarios,
	runLandPushScenario
} from "#test/unit/dev/land-push.fixtures.ts"

/** Every landing scenario is admitted or refused according to the landing policy and door contract. */
export const landPushEnforcesNarrowedNeonPolicyAndReceipts = property.exhaust(
	finite(landPushScenarios),
	{
		needs: { checkout: Checkout.dir },
		situations: [
			"compiler/test-only passes without Neon-review",
			"compiler/src refuses without Neon-review",
			"compiler/grizzle.ipkg refuses without Neon-review",
			"packages/src refuses without Neon-review",
			"multi-commit cohesive slice shares one review.md",
			"multi-commit slice refuses unreviewed commit",
			"unanswered review.md refuses",
			"mirror hub writes receipt and pushes hub then origin",
			"door hub writes receipt and pushes hub only",
			"door hub self-bootstraps from hub",
			"jjconflict path refuses before receipt",
			"invalid Undoes trailer refuses before receipt"
		] satisfies ReadonlyArray<Reached<LandPushScenario>>,
		check: (resources, c) => (scenario) =>
			Effect.flatMap(resources.checkout, (checkout) => runLandPushScenario(checkout, scenario, c)),
		oracle: {
			kind: "specification",
			name: "scripts/land-push.sh and scripts/land-policy.sh narrowed Neon trigger, shared cohesive-slice review, receipt emission and door-hub routing"
		},
		box: "every narrowed Neon trigger path, shared cohesive-slice review, conflict/Undoes refusal, receipt emission and mirror vs door hub push mode",
		kept: [],
		kills: [
			{
				file: "scripts/land-policy.sh",
				original:
					"\t_touched=$(printf '%s\\n' \"$_changed\" | grep -c -E '^(packages/[^/]+/src/|compiler/src/|compiler/grizzle\\.ipkg$)' || true)",
				replacement:
					"\t_touched=$(printf '%s\\n' \"$_changed\" | grep -c -E '^(packages/[^/]+/src/|compiler/)' || true)",
				why: "Widening the Neon trigger back to all of compiler/ breaks compiler/test/-only commits that carry no Neon-review trailer."
			},
			{
				file: "scripts/land-policy.sh",
				original:
					"\t_touched=$(printf '%s\\n' \"$_changed\" | grep -c -E '^(packages/[^/]+/src/|compiler/src/|compiler/grizzle\\.ipkg$)' || true)",
				replacement:
					"\t_touched=$(printf '%s\\n' \"$_changed\" | grep -c -E '^(packages/[^/]+/src/|compiler/src/)' || true)",
				why: "Dropping compiler/grizzle.ipkg from the Neon trigger lets manifest changes land without a Neon-review trailer."
			},
			{
				file: "scripts/land-policy.sh",
				original: '\t\t\tif ! grizzle_neon_reviewed "$_c" "$_r"; then',
				replacement: "\t\t\tif false; then",
				why: "Skipping Neon review verification lets unanswered or missing review.md trailers pass."
			},
			{
				file: "scripts/land-push.sh",
				original: '\tgrizzle_write_receipt "$sha" "$undoesCsv"',
				replacement: "\t:",
				why: "Omitting receipt emission after checks pass causes the hub door to refuse valid land-push landings."
			},
			{
				file: "scripts/land-push.sh",
				original: "if hubIsDoor; then\n\tremotes=(hub)\nelse",
				replacement: "if false; then\n\tremotes=(hub)\nelse",
				why: "Ignoring hubIsDoor makes land-push attempt to push origin directly even when origin's pushurl is no-push."
			},
			{
				file: "scripts/land-push.sh",
				original: "\tif hubIsDoor; then\n\t\tselfRemote=hub\n\telse",
				replacement: "\tif false; then\n\t\tselfRemote=hub\n\telse",
				why: "Bootstrapping from origin instead of hub on a door-enabled hub fetches from origin when lanes talk to hub alone."
			}
		]
	}
)
