/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The first end-to-end refused request (test/fixtures/e2e-v1/refused.json, engine request version 1): the committed
=======
 * The first end-to-end refused request (test/fixtures/e2e-v1/refused.json, engine request version 2): the committed
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * The first end-to-end refused request (test/fixtures/e2e-v1/refused.json, engine request version 2): the committed
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * The first end-to-end refused request (test/fixtures/e2e-v1/refused.json, engine request version 2): the committed
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * The first end-to-end refused request (test/fixtures/e2e-v1/refused.json, engine request version 2): the committed
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * text, which the engine's tests read, is the request the command line writes for refused.schema.ts now.
 *
 * Oracle: the writer and the command line's request line, against the committed text.
 */

import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { committedRefusedRequestIsCurrent } from "#test/unit/cli/e2e.fixtures.ts"

/** The committed end-to-end refused request is the command line's request. */
export const theCommittedRefusedRequestIsTheCommandLinesRequest = property.exhaust(
	finite(() => "refused"),
	{
		needs: {},
		situations: [],
		check: () => () => committedRefusedRequestIsCurrent,
		oracle: { kind: "specification", name: "the command line's request for the refused fixture" },
		box: "the one fixture",
		kept: [],
		kills: []
	}
)
