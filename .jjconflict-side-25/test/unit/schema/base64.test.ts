/**
 * `g.base64` matches exactly RFC 4648's canonical padded base64 (sections 4 and 3.5, the standard alphabet): whole
 * quanta of four characters, the last of two or three characters and `=` padding, the empty text among them, and a
 * final character whose unused bits are zero, so no two texts decode to one byte string.
 *
 * Oracle: the specification, RFC 4648 section 4, each case its encoding by Node's Buffer or a text it never writes.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Effect } from "effect"

const cases = [
	{ text: "", base64: true },
	{ text: Buffer.from("A").toString("base64"), base64: true },
	{ text: Buffer.from("AB").toString("base64"), base64: true },
	{ text: Buffer.from("ABC").toString("base64"), base64: true },
	{ text: Buffer.from([0xfb, 0xff]).toString("base64"), base64: true },
	{ text: "QQ=", base64: false },
	{ text: "QQ===", base64: false },
	{ text: "Q===", base64: false },
	{ text: "QUJD QUJD", base64: false },
	{ text: "QUJ", base64: false },
	{ text: Buffer.from([0xfb, 0xff]).toString("base64url"), base64: false },
	{ text: "QR==", base64: false },
	{ text: "QUJ=", base64: false },
	{ text: "QQ==", base64: true },
	{ text: "QUI=", base64: true }
] as const
type Case = (typeof cases)[number]

export const base64MatchesPaddedBase64 = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const re = regex.as(g.base64.pattern.source, "u")
				assert.equal(re.test(c.text), c.base64, `"${c.text}" is base64: ${c.base64}`)
			}),
		oracle: { kind: "specification", name: "RFC 4648 section 4" },
		box: "the empty text, each padding, the standard alphabet's last two, texts no encoder writes, and a final character of unused bits set (two texts of one byte string)",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original:
					'"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$"',
				replacement: '"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$"',
				why: "QR== and QQ== decode to one byte, so a key over the text holds that byte twice."
			}
		]
	}
)
