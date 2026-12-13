/**
 * The load-session types (test/types/api/load-session.ts): the installation owner's LoadSession is opaque and apply
 * takes no statement, so the owner's session runs grizzle's compiled statements alone; a cell typechecks exactly where
 * the guarantee admits it. Each statement is a cell of the box; a batch's cells are one program, checked disarmed.
 * Oracle: the guarantee, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { loadSessionBox } from "#test/types/api/load-session.dictionary.ts"
import { loadSessionProgram } from "#test/types/api/load-session.ts"

/** Admits an apply of a load file's documents under typed claims, and refuses every way to hand the owner's session a statement. */
export const aLoadSessionSendsNoStatementOfItsCaller = boxAgreement(finite(word(loadSessionBox)), {
	box: "an apply of a load file's documents; the handle's session and a send through it; a statement in place of the load file, of the documents, and beside them",
	situations: [],
	notes: () => [],
	program: loadSessionProgram,
	oracle: {
		kind: "specification",
		name: "a LoadSession holds no session, wire or method, and apply takes no statement's text"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/load/run.ts",
			original: 'export type LoadSession = Brand.Branded<object, "LoadSession">',
			replacement: 'export type LoadSession = Brand.Branded<{ readonly session: Session }, "LoadSession">',
			why: "A LoadSession that holds its wire session hands the owner's connection to its caller: the read of the handle's session typechecks and its directive is unused."
		}
	]
})
