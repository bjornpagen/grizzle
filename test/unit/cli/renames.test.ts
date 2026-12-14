/**
 * The rename declaration reader (packages/grizzle/src/cli/renames.ts) against D9's grammar, stated as a checker that
 * shares no code with it but the naming door's rule of a declared name (core/identity.ts parseDeclaredName) and its
 * reading of two names as one (declaredAlike):
 *
 * - a side is NAME (a relation), NAME.NAME (a field), NAME#HANDLE (a roster's handle), @NAME (a login), %NAME (a level) or, a drop's alone, !TEXT.TEXT (a retired table, split at its first `.`, each
 *   TEXT a PostgreSQL name as a HANDLE is), where NAME
 *   is a declared name and HANDLE is text a PostgreSQL name holds: not empty, at most 63 UTF-8 bytes, with no NUL and
 *   no lone surrogate;
 * - a rename's readings are the splits of its text at one `=` into two sides of one kind; it parses exactly when it
 *   has one reading and its two sides are not one name, and then to that reading;
 * - a drop parses exactly when its text is a side;
 * - a command line's declarations parse exactly when each does, no old name is renamed or dropped twice, and no two
 *   renames share a new name, each kind kept in the order given;
 * - a handle rename is checked against the installation a draft starts from and the schema it drafts before any code
 *   is drafted under it, by the draft (deploy/diff/declared.ts handleRenames), never by the reader.
 *
 * The spaces, generated: sides of every form, their names drawn from the identifier dictionary
 * (test/support/kernel/dict.ts), admitted and refused, alias groups among them, and the empty text; their handles from
 * a few letters, the signs `=`, `#`, `@`, `%`, `!` and `.`, characters of two, three and four UTF-8 bytes, a NUL and a lone
 * surrogate, short, straddling the 63 bytes a name holds, or holding a side of their own after an `=`, so a handle
 * rename splits two ways; renames of two sides, of two sides of one form, of a side and itself, and of a handle that
 * holds a side; command lines of up to three renames and two drops over a pool of three sides of one form, so swaps,
 * chains, repeats and merges arise, alike names among them; and a handle rename of each standing against an installed
 * roster.
 *
 * Oracle: D9's grammar stated as a checker, sharing no code with the reader but the naming door's rule of a declared
 * name and its reading of two names as one.
 *
 * Features: each side's form, admitted and refused, a split two ways, a handle renamed to itself under its roster
 * spelled apart, swaps, chains, repeats and merges, and each standing of a handle rename.
 */
import { assert, deepEquals } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { parseDeclarations, parseDrop, parseRename } from "#cli/renames.ts"
import { succeeded } from "#test/support/assert.ts"
import { standings } from "#test/unit/cli/renames.dictionary.ts"
import {
	type Dropped,
	type HandleStanding,
	type Listed,
	listingFeatures,
	listingSpace,
	listRuling,
	parsedName,
	readingsOf,
	renameSpace,
	renameRuling,
	sameSide,
	sideGen,
	sideOf,
	type Spelled,
	standingDraft,
	verdictOf
} from "#test/unit/cli/renames.fixtures.ts"

/**
 * The rename declaration reader reads every rename as D9 does: one reading of two sides that are not one name, or a
 * refusal.
 *
 * Budget: its suite's count before the conversion (unit/cli/renames-spelling: 300 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const theRenameDeclarationReaderReadsEveryRenameAsD9DoesOneReadingOfTwoSidesThatAreNotOneNameOrARefusal =
	property.explore(renameSpace, {
		needs: {},
		situations: [
			"a parsed rename",
			"a parsed login rename",
			"a parsed level rename",
			"a parsed handle rename",
			"a refused rename",
			"an ambiguous rename",
			"an unchanged rename",
			"an alike rename refused",
			"an alike handle rename refused"
		] satisfies ReadonlyArray<Reached<Spelled>>,
		check:
			(_, c: Case<Spelled>) =>
			([from, to]) =>
				Effect.sync(() => {
					const text = `${from}=${to}`
					const read = parseRename(text)
					const readings = readingsOf(text)
					const ruling = renameRuling(text)
					if (readings.length > 1) {
						c.note("an ambiguous rename")
					}
					if (ruling === undefined) {
						assert.ok(Result.isFailure(read), `D9 refuses ${Formatter.format(text)}`)
						const [only] = readings
						if (readings.length === 1 && only !== undefined && sameSide(only.from, only.to)) {
							c.note("an unchanged rename")
							if (!deepEquals(only.from, only.to)) {
								c.note("an alike rename refused")
								if (only.from.kind === "handle") {
									c.note("an alike handle rename refused")
								}
							}
						}
						c.note("a refused rename")
						return
					}
					assert.deepEqual(succeeded(read), ruling, `D9 reads ${Formatter.format(text)}`)
					c.note("a parsed rename")
					if (ruling.from.kind === "login") {
						c.note("a parsed login rename")
					}
					if (ruling.from.kind === "level") {
						c.note("a parsed level rename")
					}
					if (ruling.from.kind === "handle") {
						c.note("a parsed handle rename")
					}
				}),
		oracle: { kind: "specification", name: "D9's grammar, read as every split at an =" },
		budget: { floor: 75, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/renames.ts",
				original:
					"\t\t\treturn declaredAlike(r.from.roster, r.to.roster) && r.from.handle === r.to.handle",
				replacement: "\t\t\treturn r.from.roster === r.to.roster && r.from.handle === r.to.handle",
				why: "A handle rename's two sides are one name only when their rosters are spelled alike byte for byte."
			},
			{
				file: "packages/grizzle/src/cli/renames.ts",
				original: "\tif (Str.startsWith(levelSign)(text)) {",
				replacement: "\tif (Str.startsWith(levelSign)(text) && Str.isEmpty(text)) {",
				why: "A level side is read as a relation, which no declared name spelled with % is: a level rename is refused."
			},
			{
				file: "packages/grizzle/src/cli/renames.ts",
				original:
					'\tconst [only, ...more] = splits\n\tif (more.length > 0) {\n\t\treturn refused({ kind: "ambiguous", given, readings: splits.length })',
				replacement:
					'\tconst [only, ...more] = splits\n\tif (more.length <= 0) {\n\t\treturn refused({ kind: "ambiguous", given, readings: splits.length })',
				why: "Operator mutant (comparison) at packages/grizzle/src/cli/renames.ts:225 in sidesOf: `>` becomes `<=`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * The rename declaration reader reads every drop as D9 reads a side, and a rename of one side as a refusal.
 *
 * Budget: its suite's count before the conversion (unit/cli/renames-drop: 200 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a).
 */
export const theRenameDeclarationReaderReadsEveryDropAsD9ReadsASideAndARenameOfOneSideAsARefusal =
	property.explore(sideGen, {
		needs: {},
		situations: [
			"a parsed drop",
			"a parsed login drop",
			"a parsed level drop",
			"a parsed retired drop",
			"a parsed handle drop",
			"a refused drop"
		] satisfies ReadonlyArray<Reached<Dropped>>,
		check: (_, c: Case<Dropped>) => (text) =>
			Effect.sync(() => {
				const side = sideOf(text)
				const read = parseDrop(text)
				if (side === undefined) {
					assert.ok(Result.isFailure(read), `D9 refuses ${Formatter.format(text)}`)
					c.note("a refused drop")
				} else {
					assert.deepEqual(succeeded(read), side)
					c.note("a parsed drop")
					if (side.kind === "login") {
						c.note("a parsed login drop")
					}
					if (side.kind === "level") {
						c.note("a parsed level drop")
					}
					if (side.kind === "retired") {
						c.note("a parsed retired drop")
					}
					if (side.kind === "handle") {
						c.note("a parsed handle drop")
					}
				}
				assert.equal(
					Result.isSuccess(parseRename(text)),
					renameRuling(text) !== undefined,
					"a rename of one side parses only where a handle holds its ="
				)
			}),
		oracle: { kind: "specification", name: "D9's grammar of a side" },
		budget: { floor: 75, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/renames.ts",
				original: "\tif (Str.startsWith(retiredSign)(text)) {",
				replacement: "\tif (Str.startsWith(retiredSign)(text) && Str.isEmpty(text)) {",
				why: "A retired table's drop is read as a relation's or a field's, which no declared name spelled with ! is: the drop is refused."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: '\tif (text.includes("\\u0000")) {\n\t\treturn Result.err({ kind: "nul" })\n\t}',
				replacement: "\t{}",
				why: "The handle rule admits a NUL (core/identity.ts parseHandle, which the reader reads a side's handle by), which ends a PostgreSQL name."
			}
		]
	})

/**
 * The rename declaration reader refuses a command line that renames or drops a name twice, or renames two to one.
 *
 * Budget: its suite's count before the conversion (unit/cli/renames-lists: 300 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a).
 */
export const theRenameDeclarationReaderRefusesACommandLineThatRenamesOrDropsANameTwiceOrRenamesTwoToOne =
	property.explore(listingSpace, {
		needs: {},
		situations: ["parsed", "twice", "merged", "refused", "an alike repeat"] satisfies ReadonlyArray<
			Reached<Listed>
		>,
		check: (_, c: Case<Listed>) => (listing) =>
			Effect.sync(() => {
				const ruling = listRuling(listing)
				const read = parseDeclarations(listing.renames, listing.drops, [])
				c.noteAll(listingFeatures(listing))
				if (ruling === "refused") {
					assert.ok(
						Result.isFailure(read) &&
							read.failure.fault.kind !== "twice" &&
							read.failure.fault.kind !== "merged",
						"a declaration that does not parse refuses the command line"
					)
					return
				}
				if (ruling === "parsed") {
					assert.deepEqual(succeeded(read), {
						writes: [],
						renames: Arr.map(listing.renames, (r) => succeeded(parseRename(r))),
						drops: Arr.map(listing.drops, (d) => succeeded(parseDrop(d)))
					})
					return
				}
				assert.equal(verdictOf(read), ruling)
			}),
		oracle: {
			kind: "specification",
			name: "D9: one declaration per old name and per new name, names alike being one"
		},
		budget: { floor: 75, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/renames.ts",
				original:
					'\tconst [only, ...more] = splits\n\tif (more.length > 0) {\n\t\treturn refused({ kind: "ambiguous", given, readings: splits.length })',
				replacement:
					'\tconst [only, ...more] = splits\n\tif (more.length <= 0) {\n\t\treturn refused({ kind: "ambiguous", given, readings: splits.length })',
				why: "Operator mutant (comparison) at packages/grizzle/src/cli/renames.ts:225 in sidesOf: `>` becomes `<=`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * A handle rename is checked once, against the installation a draft starts from and the schema it drafts, before any
 * code is drafted under it (deploy/diff/declared.ts handleRenames, which the CLI's codes and the draft's renames both
 * read): a handle of a roster continuing as the one its new side names takes its old code; one renamed across rosters,
 * one the previous roster does not hold, one to a handle the schema's roster does not declare and one to a roster the
 * schema lacks are each refused as the draft misdeclared, naming the old side, and no code is drafted under it.
 */
export const aHandleRenameIsCheckedAgainstThePreviousInstallationAndTheSchemaBeforeAnyCodeIsDraftedUnderIt =
	property.exhaust(finite(word(standings)), {
		box: "a handle rename of each standing against Kind [a, b] and Other [x] installed, drafted over Kind [a, c] and Other [x, y]",
		needs: {},
		situations: [],
		check: () => (standing) =>
			Effect.sync(() => {
				const drafted = standingDraft(standing)
				const expected: { readonly [S in HandleStanding]: string } = {
					continued: "drafted",
					across: "renameAcross",
					unheld: "renameUnheld",
					undeclared: "renameUndeclared",
					lacking: "renameUndeclared"
				}
				const verdict = drafted.ok
					? "drafted"
					: drafted.error.reason._tag === "Misdeclared"
						? drafted.error.reason.misdeclared.kind
						: drafted.error.reason._tag
				assert.equal(
					verdict,
					expected[standing],
					`a rename ${standing}: ${Formatter.format(drafted)}`
				)
				if (drafted.ok) {
					assert.deepEqual(
						drafted.value.rosters.get(parsedName("Kind"))?.names,
						["a", "c"],
						"the renamed handle takes its old code"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a handle rename continues a live handle of the roster its new side's continues, into a handle the schema declares"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original:
					'\t\t\tif (fate?.kind !== "continued" || fate.as !== now.closed) {\n\t\t\t\treturn refuse({ kind: "renameAcross", from, to })\n\t\t\t}\n',
				replacement: "",
				why: "A rename across rosters is drafted into the codes of the roster its new side names: the bogus rename shapes the codebook before the draft refuses it."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: '\t\t\t\treturn refuse({ kind: "renameUnheld", from, to })\n',
				replacement: "\t\t\t\treturn []\n",
				why: "A rename of a handle the previous roster does not hold is drafted as a new handle's code."
			}
		]
	})
