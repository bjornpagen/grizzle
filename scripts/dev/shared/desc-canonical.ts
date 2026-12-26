/**
 * A description fixture's one form, the check every reader of the repository's fixtures holds them to: a `.desc` file
 * is a compile input's canonical text (packages/schema/src/wire.ts decodeInput, Grizzle.Desc's decoder alike), so
 * decoded and encoded again it is the same bytes: members, sets and whitespace in their one form, the current format
 * version, no byte after the value (an editor's trailing newline is one). A fixture a test reads as a refused input
 * (refusedFixtures) must not decode.
 *
 * One check, read by scripts/dev/desc-embeds.ts and by test/unit/dev/desc-canonical.test.ts, which scripts/land-push.sh
 * runs on every landing (its unit tier), so a fixture out of its form fails the landing, not a later suite.
 */
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { regex } from "arkregex"
import { Option } from "effect"

/** A description fixture: a `.desc` file, outside a build and a dependency directory. */
export const isDescFixture = (file: string): boolean =>
	regex("\\.desc$").test(file) && !regex("(^|/)(build|node_modules)/").test(file)

/** The fixtures a test reads as refused inputs: each must not decode, for the reason its test states. */
const refusedFixtures: ReadonlyMap<string, string> = new Map([
	[
		"compiler/test/ir/stamp/checked-heads-no-clock.desc",
		"StampRun: a v5 insert-only relation that states no clock does not decode (has no member clock)"
	]
])

/** Why a description fixture's text is not as its readers take it, or none: the fixture by its path from the root. */
export const canonicalFault = (file: string, text: string): Option.Option<string> => {
	const decoded = decodeInput(text)
	const refusedFor = refusedFixtures.get(file)
	if (refusedFor !== undefined) {
		return decoded.kind === "refused"
			? Option.none()
			: Option.some(`${file} decodes, but its test reads it as refused: ${refusedFor}`)
	}
	if (decoded.kind === "refused") {
		return Option.some(
			`${file} is no compile input's canonical text: ${decoded.refusal.path}: ${decoded.refusal.message}`
		)
	}
	const written = encodeInput(decoded.input)
	return written.kind === "text" && written.text === text
		? Option.none()
		: Option.some(
				`${file} decodes but is not its own canonical text: write it as encodeInput writes it`
			)
}
