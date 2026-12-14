/**
 * `g.base64` matches exactly RFC 4648's padded base64 (section 4, the standard alphabet): whole quanta of four
 * characters, the last of two or three characters and `=` padding, the empty text among them.
 *
 * Oracle: the specification, RFC 4648 section 4, each case its encoding by Node's Buffer or a text it never writes.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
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
	{ text: Buffer.from([0xfb, 0xff]).toString("base64url"), base64: false }
] as const
type Case = (typeof cases)[number]

export const base64MatchesPaddedBase64 = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const re = new RegExp(g.base64.pattern.source, "u")
				assert.equal(re.test(c.text), c.base64, `"${c.text}" is base64: ${c.base64}`)
			}),
		oracle: { kind: "specification", name: "RFC 4648 section 4" },
		box: "the empty text, each padding, the standard alphabet's last two, and texts no encoder writes",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original: '(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$")',
				replacement: '(?:[A-Za-z0-9+/]{1,3}=*)?$")',
				why: "A quantum of one character, or padding of any length, is no text an encoder writes."
			}
		]
	}
)
