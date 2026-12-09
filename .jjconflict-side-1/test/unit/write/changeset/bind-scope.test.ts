/**
 * ChangeSet.bind is one simultaneous binding: a query it binds a relation parameter to brings its parameters into the
 * ChangeSet free, whatever this bind or an earlier one closed, and reads none the same bind closes, its own name among
 * them, which is refused by name (write/changeset/value.ts bindParams), as the typed bind refuses it (BoundRows).
 *
 * The box, exhausted: base, an insert of T at the keys its relation parameter r holds, x its scalar parameter x; r bound
 * to T's keys at a scalar parameter, x or r, meeting the bindings as a free name, a name an earlier bind closed, a name
 * the same bind closes, or r itself. Property, per case: a free name stays one parameter, which one later bind closes;
 * a name an earlier bind closed is a second, free parameter of that name, which a later bind closes beside the first;
 * the same bind's name and r's own are refused, the reason the types name. Oracle: specification, the bind rule
 * stated above. Kill: the refusal of a name the same bind closes dropped, so a query that reads r binds r to rows that
 * read r and the canonical naming recurses without end.
 *
 * Features: each meeting of the box.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { ParamValue } from "#compiler/types/core/phantom.ts"
import { throwsRefused } from "#test/support/assert.ts"
import { parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { base, keysAt, meetingGen } from "#test/unit/write/changeset/bind-scope.fixtures.ts"

/** The values a ChangeSet's bindings hold. */
const valuesOf = (value: unknown): ReadonlyArray<ParamValue | undefined> =>
	Arr.map(parsedOf(value).desc.bindings, (name) => parsedOf(value).values.get(name))

/** A bound query's parameters are the ChangeSet's free ones, and a name its own bind closes is refused. */
export const aBoundQuerysParametersStayFreeAndOneItsOwnBindClosesIsRefused = property.exhaust(
	finite((source) => source.draw(meetingGen)),
	{
		needs: {},
		situations: [
			"a free name",
			"a name an earlier bind closed",
			"a name the same bind closes",
			"its own name"
		],
		check: (_, k) => (meeting) =>
			Effect.sync(() => {
				k.note(meeting)
				switch (meeting) {
					case "a free name": {
						const bound = base.bind({ r: keysAt("x") }).bind({ x: 1n })
						assert.deepEqual(valuesOf(bound), [1n], "x is one parameter of base and the query")
						return
					}
					case "a name an earlier bind closed": {
						const bound = base
							.bind({ x: 1n })
							.bind({ r: keysAt("x") })
							.bind({ x: 2n })
						assertThat(
							valuesOf(bound),
							setOf<ParamValue | undefined>([1n, 2n]),
							"the query's x is free and apart from base's bound x"
						)
						return
					}
					case "a name the same bind closes":
						assert.equal(
							throwsRefused(() => base.bind({ x: 1n, r: keysAt("x") }), "Refused").reason.refusal,
							"a bound query reads no parameter its own bind binds"
						)
						return
					case "its own name":
						assert.equal(
							throwsRefused(() => base.bind({ r: keysAt("r") }), "Refused").reason.refusal,
							"a bound query reads no parameter its own bind binds"
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "one simultaneous binding: a bound query's parameters stay free"
		},
		box: "base's relation parameter r bound to T's keys at x or r, the query's parameter a free name, a name an earlier bind closed, a name the same bind closes, or r itself",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: "\t\t\t\tif (closed.has(p)) {\n",
				replacement: "\t\t\t\tif (closed.has(p) && p !== p) {\n",
				why: "bind refuses no query reading a name the same bind closes: the same bind's x is captured by the query and r's own rows read r, so the canonical naming's keys recurse without end."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: "\t\t\t\tbrought.add(p)\n",
				replacement:
					'\t\t\t\tif (state.bound.get(p)?.kind === "rows") {\n\t\t\t\t\tbrought.add(p)\n\t\t\t\t}\n',
				why: "Only an earlier binding to rows moves out of a bound query's way, so the query's x is captured by base's x bound earlier: x is no free parameter, and the bind of it after is refused."
			}
		]
	}
)
