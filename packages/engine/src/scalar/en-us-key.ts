import { enUsKeyMaxBytes } from "@bjornpagen/grizzle-text/collation/en-us"
import { convertColumn } from "#compiler/core/decoder.ts"
import { malformedBy } from "#compiler/core/errors.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import { unboundedBytes, withinOctets } from "#compiler/ir/scalar.ts"
import { bareEnv, carrierSql, defineField } from "#compiler/scalar/registry.ts"
import type { EnUsAl2Key } from "#compiler/scalar/values/en-us-key.ts"

/**
 * enUsAl2Key: a text's sort key under Aurora's en_US.UTF-8 (ir/scalar.ts EnUsKeyType), its host value an EnUsAl2Key
 * (scalar/values/en-us-key.ts), stored as bytea, of any length. It is what Text.enUsAl2Key yields over a text of no byte
 * bound, so a generated field of it holds the key of any text, which no key or index entry holds; enUsAl2KeyOf bounds
 * one. A read delivers its bytes' wire text, the one text bytes travel in, which its column converts into a fresh key.
 */
export const enUsKeyDescriptor = defineField(
	{},
	carrierSql.enUsAl2Key,
	{ kind: "enUsAl2Key", bytes: unboundedBytes },
	{ column: convertColumn<EnUsAl2Key>({ carrier: "enUsAl2Key" }) },
	SourceLoc("enUsAl2Key", []),
	bareEnv
)

/**
 * enUsAl2KeyOf(textBytes): the sort key of a text of at most `textBytes` UTF-8 bytes, a bytea of at most the bytes such
 * a key holds (@bjornpagen/grizzle-text/collation/en-us enUsKeyMaxBytes): what Text.enUsAl2Key yields over a text whose
 * type bounds its bytes so, `generated(enUsAl2KeyOf(168), Text.enUsAl2Key(row.owner))` for an owner of str.bytes(168),
 * whose every entry a key or an index holds within its bound (docs/limits.md "Keys and indexes").
 */
export const enUsKeyOfDescriptor = (textBytes: number, ...extra: readonly []) => {
	if (extra.length > 0 || !Number.isSafeInteger(textBytes) || textBytes < 0) {
		throw malformedBy(captureLoc("enUsAl2KeyOf", []), {
			kind: "declaration",
			fault: { kind: "sortKeyTextBytes" }
		})
	}
	return defineField(
		{},
		carrierSql.enUsAl2Key,
		{ kind: "enUsAl2Key", bytes: withinOctets(enUsKeyMaxBytes(textBytes)) },
		{ column: convertColumn<EnUsAl2Key>({ carrier: "enUsAl2Key" }) },
		SourceLoc("enUsAl2KeyOf", [textBytes]),
		bareEnv
	)
}
