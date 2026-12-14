/**
 * A served login's decoder type (test/types/api/decoder.ts): over a box of logins, one for each kind of member the
 * decision of a login's live reads reads, ServedLogin<typeof L, "transaction">["decoder"] is exactly the arm L's real served file
 * holds, NoDecoder for a login that serves no live read and DecoderLogin for one that does, which roleNameOf takes with
 * no narrowing, DbLayer.make of L requires a live source (LiveOf) exactly where it does, a login of answered reads and
 * writes none, and AnyLogin's decoder is every arm. Each login is a cell of the box, and so is AnyLogin; a batch's cells are one
 * program, checked disarmed. Oracle: the decoder of each login's served file, compiled as generate compiles it and read
 * off the served value.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { decoderBox } from "#test/types/api/decoder.dictionary.ts"
import { decoderProgram } from "#test/types/api/decoder.ts"

/**
 * A served login's decoder is exactly the arm its login's served file holds, NoDecoder or DecoderLogin, which
 * roleNameOf takes with no narrowing, and every arm for AnyLogin.
 */
export const decoder = boxAgreement(finite(word(decoderBox)), {
	box: "a login for each kind of member a login's live reads decide by (none, a ChangeSet alone, two workloads of ChangeSets, a clocked read alone, an answered query, paged query or key beside a ChangeSet, a query, a paged query, a key, a ChangeSet beside a query, an answered query beside a live one), and AnyLogin",
	situations: [],
	notes: () => [],
	program: decoderProgram,
	oracle: {
		kind: "second-implementation",
		name: "the decoder each login's served file names, compiled as generate compiles it"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/types/layer.ts",
			original: "\treadonly none: NoDecoder\n",
			replacement: "\treadonly none: ServedDecoder\n",
			why: "A served login that serves no read has its decoder typed as the union (adapter/types/layer.ts DecoderByReads none: ServedDecoder), not NoDecoder, as its file holds; the program fails at each such login's cell."
		}
	]
})
