import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Effect } from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { generationOver, type LoginFlights } from "#adapter/served/flights.ts"
import { type CliError, cliError, DraftRefused } from "#cli/errors.ts"
import type { FlightGeneration } from "#compiler/plan/change.ts"
import { defect, Engine, type SqlStatement } from "#compiler/plan/common.ts"
import {
	type FlightsManifest,
	flightsManifest,
	flightsText,
	writeJsonText,
	writerGrantsText
} from "#compiler/plan/migration.ts"
import type { DecodedSnapshot, SnapshotFile } from "#compiler/plan/serve.ts"

/**
 * A schema's flights as `grizzle generate` writes them (physical/ddl/flights.ts): its generation, the generation's
 * manifest, and the texts of its three files, `flights/manifest.json`, `flights/flights.sql`, the generation's install,
 * and `flights/writer-grants.sql`, the writer's grants a reviewer reads beside the flights that need them.
 */
export interface SchemaFlights {
	readonly generation: FlightGeneration
	readonly manifest: FlightsManifest
	readonly texts: FlightsTexts
}

/**
 * A schema's flights as generate writes them: none, for a schema of no login, which no build calls and whose directory
 * holds no flights directory; or its generation's (SchemaFlights).
 */
export type GeneratedFlights =
	| { readonly kind: "none" }
	| ({ readonly kind: "generation" } & SchemaFlights)

/** The texts of a schema's three flight files, by file. */
export interface FlightsTexts {
	readonly manifest: TextChunks
	readonly flights: TextChunks
	readonly grants: TextChunks
}

/**
 * The flights of the schema `declared` whose draft `draft` lays out the snapshot.json `snapshot` decodes, made of every
 * login's flights `logins` (adapter/served/flights.ts generationOver): its root level's schema and every level's, root
 * first, the snapshot's fingerprint, the writer's grants folded over the installation's `statements`, and each table of
 * the draft's manifest by its definition's digest (tableDigests). A compile refusal of the generation, a flight input past a composite type's
 * columns, is the draft's.
 */
export const schemaFlights = (
	declared: string,
	draft: SnapshotFile,
	snapshot: DecodedSnapshot,
	statements: ReadonlyArray<SqlStatement>,
	logins: Arr.NonEmptyReadonlyArray<LoginFlights>
): Effect.Effect<GeneratedFlights, CliError> => {
	const [root] = snapshot.levels
	if (root === undefined) {
		return defect("a drafted snapshot holds its root level")
	}
	return Effect.mapError(
		fromEngine(
			Engine.flatMap(
				generationOver(
					{
						root: root.schema,
						levels: Arr.map(snapshot.levels, (l) => l.schema),
						fingerprint: snapshot.fingerprint,
						grants: { kind: "folded", statements }
					},
					logins
				),
				(generation) => {
					const flights = flightsText(generation)
					const manifest = flightsManifest(
						generation,
						snapshot.fingerprint,
						flights,
						draft.snapshot.manifest.objects
					)
					return Engine.map(writeJsonText(manifest), (text): GeneratedFlights => ({
						kind: "generation",
						generation,
						manifest,
						texts: {
							manifest: text,
							flights,
							grants: writerGrantsText(generation.grants, generation.writer)
						}
					}))
				}
			)
		),
		(error) => cliError(new DraftRefused({ declared, step: "draft", error }))
	)
}
