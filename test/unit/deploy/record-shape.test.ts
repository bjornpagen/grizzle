/**
 * The shape each file grizzle reads back is stated by (core/format-version.ts recordShapes) is the shape of the type
 * this grizzle writes it from: a committed snapshot's two files as they lie (deploy/snapshot/types.ts SnapshotLayout),
 * each file's members, its record's and the derived runtime facts snapshot.json records beside it, a meta.json's meta
 * (deploy/render/folder.ts MigrationMeta), and a served file (served/forms.ts ServedFile), each
 * resolved by the TypeScript compiler's checker and minimized (test/support/record-shape.ts recordShapesOf). So a change
 * of what a file holds fails this test until the constant states the new shape in the same change, and every file of
 * the old shape is refused by its format.
 *
 * Oracle: second implementation, the TypeScript checker's resolution of each file's type over the engine's project.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { recordShapes } from "#compiler/core/format-version.ts"
import { type FormattedFile, formattedFiles } from "#compiler/core/format.ts"
import { engineShapes } from "#test/support/record-shape.ts"

/** The shape each file's format states is the shape of the type this grizzle writes it from. */
export const theShapeEachFilesFormatStatesIsTheShapeOfTheTypeThisGrizzleWritesItFrom =
	property.exhaust(
		finite((source): FormattedFile => source.draw(element(formattedFiles))),
		{
			needs: { shapes: engineShapes },
			situations: formattedFiles satisfies ReadonlyArray<Reached<FormattedFile>>,
			check:
				({ shapes }, c: Case<FormattedFile>) =>
				(file) =>
					Effect.map(shapes, (read) => {
						c.note(file)
						assert.equal(
							read[file],
							recordShapes[file],
							`core/format-version.ts recordShapes.${file} is the digest of the ${file} file's type as this grizzle declares it: a change of what the file holds states its new shape there`
						)
					}),
			oracle: {
				kind: "second-implementation",
				name: "the TypeScript checker's resolution of each file's type over the engine's project (test/support/record-shape.ts)"
			},
			box: "what a committed snapshot's files hold, a meta.json's meta and a served file, over the engine's project as it stands",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/format-version.ts",
					original: '\tsnapshot: "',
					replacement: '\tsnapshot: "0',
					why: "A record's shape changed without the constant stating it: the shape the format states is not the one the checker resolves. The kill states another shape, since the mutation runner rewrites a module as it loads and the checker reads the record's types from disk, where a mutated type never reaches it. It prefixes the stated digest rather than quoting it, so it stands at the constant whatever shape the constant states, which every change of the record moves."
				},
				{
					file: "test/support/record-shape.ts",
					original: 'name: "SnapshotLayout"',
					replacement: 'name: "DeploySnapshot"',
					why: "A snapshot's shape rooted at its record alone (DeploySnapshot), as it was at 07be658d: the record reaches none of the derived runtime facts snapshot.json records beside it (SnapshotDerived), so a member added under them, or one whose type changed there, changed no digest and no format, and a served compile read a snapshot.json written before the change as holding it (the shell's adapter/served/compile.ts reads `derived.borrows`). Rooted at what the files hold (SnapshotFile), every member under the derived facts is part of the shape, and a field added to SnapshotDerived moves the digest (at b38b7bee, from f94e07bd to 958cbb37 for an added string); the record's root resolves to another digest than the one the constant states."
				},
				{
					file: "test/support/record-shape.ts",
					original: 'name: "SnapshotLayout"',
					replacement: 'name: "SnapshotFile"',
					why: "A snapshot's shape rooted at the value its files are written from (SnapshotFile), as it was before neon-r2 bnd-artifacts#2: the value reaches the record and the facts beside it but not their layout, so a member renamed in a file (snapshot.json's `rosters`), moved from one file to the other, or an object's `after` changed, moved no digest and no format, and a file written before it met a reader's member checks instead of its format's refusal; the value's root resolves to another digest than the one the constant states."
				}
			]
		}
	)
