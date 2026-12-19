/**
 * Compiler-source provenance enforcement of `compiler/test/pack-standalone.sh`: a standalone pack
 * succeeds only when `grizzle-compile.ss` carries a valid `.stamp` matching the live compiler
 * `source_key` and `.ss` SHA-256, `--pack-repo` agrees on `source_key`, and `compiler/` is clean
 * when packing without `--allow-dirty`. Missing or stale stamps auto-rebuild in default mode and
 * refuse loudly under `--no-rebuild` / `--source-ss` or if rebuilding still yields a mismatch.
 *
 * Oracle: the specification, `compiler/test/snapshot.sh` (`engine_source_key`, `write_engine_stamp`)
 * and `compiler/test/pack-standalone.sh`.
 */

import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ProvenanceScenario,
	provenanceScenarios,
	runProvenanceScenario
} from "#test/unit/dev/pack-standalone-provenance.fixtures.ts"

/** Every provenance scenario is admitted or refused according to the pack provenance contract. */
export const packStandaloneEnforcesSourceProvenance = property.exhaust(
	finite(provenanceScenarios),
	{
		needs: { checkout: Checkout.dir },
		situations: [
			"clean matching stamp",
			"missing stamp under --no-rebuild",
			"missing stamp under --source-ss",
			"malformed stamp",
			"mutated .ss bytes",
			"mutated .idr source under --no-rebuild",
			"mutated standalone-chez.c under --no-rebuild",
			"dirty compiler tracked edit",
			"dirty compiler untracked .idr",
			"mismatched --pack-repo",
			"auto-rebuild on missing stamp",
			"auto-rebuild still mismatched"
		] satisfies ReadonlyArray<Reached<ProvenanceScenario>>,
		check: (resources, c) => (scenario) =>
			Effect.flatMap(resources.checkout, (checkout) =>
				runProvenanceScenario(checkout, scenario, c)
			),
		oracle: {
			kind: "specification",
			name: "compiler/test/snapshot.sh engine_source_key and compiler/test/pack-standalone.sh provenance contract"
		},
		box: "every provenance refusal mode, auto-rebuild path, and clean verified build of pack-standalone.sh",
		kept: [],
		kills: [
			{
				file: "compiler/test/pack-standalone.sh",
				original: '\tif [[ "$s_key" != "$expected_key" ]]; then',
				replacement: '\tif false && [[ "$s_key" != "$expected_key" ]]; then',
				why: "Skipping the source_key comparison lets a stale .ss built from older compiler sources pack silently."
			},
			{
				file: "compiler/test/pack-standalone.sh",
				original: '\tif [[ "$s_ss" != "$actual_ss" ]]; then',
				replacement: '\tif false && [[ "$s_ss" != "$actual_ss" ]]; then',
				why: "Skipping the .ss SHA-256 check lets a modified grizzle-compile.ss pass under an old stamp."
			},
			{
				file: "compiler/test/pack-standalone.sh",
				original: '\tif [[ -n "$dirty" ]]; then',
				replacement: '\tif false && [[ -n "$dirty" ]]; then',
				why: "Skipping the git cleanliness check lets uncommitted edits in compiler/ pack under HEAD."
			}
		]
	}
)
