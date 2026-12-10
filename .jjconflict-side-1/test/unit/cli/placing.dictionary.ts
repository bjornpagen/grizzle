import { dictionary } from "@bjornpagen/testing/dictionary"

/** Where a commit fails: snapshot.json's rename after manifest.json's, or a folder's after an earlier placed file. */
export type Place = "snapshot after its manifest" | "folder after a placed file"

/** Every place a commit fails at (placing.test.ts). */
export const places = dictionary<Place>([
	"snapshot after its manifest",
	"folder after a placed file"
])
