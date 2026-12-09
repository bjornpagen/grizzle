/**
 * The public differential's prose sketch (test/support/oracle/public/generate.ts proseSketchGen), the case the public
 * suite aims at to reach a page seek and an equality lookup grizzle refuses (test/pg/oracle/public/suite.ts aims): its
 * promise, held directly rather than through the suite that aims at it, is that every case it resolves to holds a field
 * of unbounded prose in its first relation, a text of no byte bound, by construction, whatever the case's gates draw
 * and whichever population it draws, never by a draw.
 *
 * Oracle: the specification, the generator's own doc, read off the resolved case: its first relation holds a prose
 * field whose type proves no byte bound (schema/representability.ts datumBound, as seek.ts reads it).
 */
import { assertThat, containsElement } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { datumBound } from "#compiler/schema/representability.ts"
import { fieldDescOf } from "#test/support/oracle/gen/domain.ts"
import { proseSketchGen, resolveCase } from "#test/support/oracle/public/generate.ts"

export const everyCaseOfAProseSketchHoldsUnboundedProseInItsFirstRelation = property.explore(
	(source) => source.draw(resolveCase(source.draw(proseSketchGen))),
	{
		needs: {},
		situations: ["prose beside a double precision second", "prose beside a handle"],
		check: (_resources, c) => (resolved) =>
			Effect.sync(() => {
				const [first] = resolved.schema.relations
				if (first.fields[1]?.kind === "float8") {
					c.note("prose beside a double precision second")
				}
				if (Arr.some(first.fields, (f) => f.kind === "handle")) {
					c.note("prose beside a handle")
				}
				assertThat(
					Arr.map(first.fields, (f) => ({
						kind: f.kind,
						bound: datumBound(fieldDescOf(f.type)) === undefined ? "none" : "some"
					})),
					containsElement({ kind: "prose", bound: "none" }),
					"the first relation holds a prose field of no byte bound"
				)
			}),
		oracle: {
			kind: "specification",
			name: "proseSketchGen's doc: its first relation holds unbounded prose, whatever its gates and population draw"
		},
		budget: { floor: 50, steered: 0 },
		kept: [],
		kills: [
			{
				file: "test/support/oracle/public/generate.ts",
				original: "\t\treturn i === ungatedAt ? { ...field, kind: prosePick } : field\n",
				replacement: "\t\treturn field\n",
				why: "The prose sketch's first relation keeps the kinds its sketch drew, so its case holds unbounded prose only as its draws fall."
			},
			{
				file: "test/support/oracle/public/generate.ts",
				original: '\t\tdrawn.population === "planted"\n',
				replacement: '\t\tdrawn.population === "acceptance mean"\n',
				why: "A planted sketch stays planted, and its hand-built case reads no relation sketch, its fields an integer, a numeric, a double precision and a handle."
			},
			{
				file: "test/support/oracle/public/generate.ts",
				original: "const ungatedAt = 2\n",
				replacement: "const ungatedAt = 1\n",
				why: "The prose field at the second, which a spelled relation's double precision takes."
			}
		]
	}
)
