/**
 * On PostgreSQL 19: a migrations directory whose files are laid out in parts (deploy/render/parts.ts) migrates, through
 * the command line, exactly as the same directory laid out whole (design section 9).
 *
 * generate writes manifest.json and each file of a migration folder whole within generatedFileMaxBytes (50 MiB) and as
 * its parts past it, and every reader joins the parts before it reads the text. A case draws a bound, from a code point's
 * longest UTF-8 (4 bytes) to a few files' sizes, and lays out the shop's directory under it as generate does
 * (laidOut), a copy of it laid out whole beside it, each installed into a database of its own under a role prefix of its
 * own: version 1 generated, laid out, checked and migrated, two customers written; then version 2, generated over the
 * parted directory, its added field's placeholder reviewed, laid out again, checked and migrated, drift passing. Its
 * oracles:
 *
 * - every entry of a laid-out file in the parted directory is within the bound;
 * - generate drafts version 2 over the parted directory's manifest and folders, and `grizzle check` passes over them;
 * - the parted installation's ledger (its folders, its files' digests and its head, but their instants) and its
 *   customers are exactly the whole one's, each customer carried with the reviewed tier;
 * - migrate again over the parts applies nothing, and uninstall drops each installation.
 *
 * Oracle: the same directory laid out whole, installed beside it, and the reviewed value.
 *
 * Features: a SQL file, manifest.json and meta.json in parts, and a file whole beside one in parts.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { partsCase, type PartsFeature, partsSpace } from "#test/pg/cli/file-parts.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A migrations directory laid out in parts under any bound migrates exactly as the same directory laid out whole, its ledger, its rows and a migrate again alike. */
export const aMigrationsDirectoryLaidOutInPartsUnderAnyBoundMigratesExactlyAsTheSameDirectoryLaidOutWhole =
	property.exhaust(partsSpace, {
		box: "four bounds, from a code point's longest UTF-8 to past every file but the manifest",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a SQL file in parts",
			"manifest.json in parts",
			"meta.json in parts",
			"a file whole beside one in parts"
		] satisfies ReadonlyArray<Reached<PartsFeature>>,
		check:
			({ substrate }, c: Case<PartsFeature>) =>
			(value) =>
				Effect.provideServiceEffect(
					partsCase(value, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "second-implementation",
			name: "the same directory laid out whole, installed beside it, and the reviewed value"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/boundary/laid-out.ts",
				original: "\t\treturn joinedParts(parts)",
				replacement: "\t\treturn joinedParts(parts.slice(0, 1))",
				why: "A file laid out in parts is read as its first part alone: generate over the parted directory reads a cut manifest, and migrate a cut statement, so the parted installation is refused or differs from the whole one."
			}
		]
	})
