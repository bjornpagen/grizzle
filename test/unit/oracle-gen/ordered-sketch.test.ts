/**
 * The public differential's ordered sketch (test/support/oracle/public/generate.ts orderedCaseSketchGen), the case a
 * suite aims at to reach a paged member or an ordered read's texts (unit/http/routes.test.ts, unit/live/routes.test.ts):
 * its contract, held directly rather than through the suites that aim at it, is that every query read it resolves to is
 * delivered in order wherever its head has a column to order by, and as a set only where it has none, by construction
 * (its swarm holds "ordered" at full weight), never by a draw.
 *
 * Oracle: the specification, the generator's own doc, read off the resolved case: a query read's delivery is ordered
 * exactly when its heading is nonempty.
 */
import { assertThat, each, oneOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { orderedCaseSketchGen, resolveCase } from "#test/support/oracle/public/generate.ts"
import type { ProgramRead } from "#test/support/oracle/public/program.ts"

export const everyReadOfAnOrderedSketchIsDeliveredInOrderWhereItsHeadHasAColumn = property.explore(
	(source) => source.draw(resolveCase(source.draw(orderedCaseSketchGen))),
	{
		needs: {},
		situations: ["a read delivered in order"],
		check: (_resources, c) => (resolved) =>
			Effect.sync(() => {
				const queries = Arr.flatMap(resolved.reads, (read: ProgramRead) =>
					read.kind === "query" ? [read.query] : []
				)
				if (Arr.some(queries, (q) => q.delivery.kind === "ordered")) {
					c.note("a read delivered in order")
				}
				assertThat(
					Arr.map(queries, (q) => ({ columns: q.heading.length > 0, delivery: q.delivery.kind })),
					each(
						oneOf([
							{ columns: true, delivery: "ordered" as const },
							{ columns: false, delivery: "set" as const }
						])
					),
					"each query read is ordered exactly where its head has a column"
				)
			}),
		oracle: {
			kind: "specification",
			name: "orderedCaseSketchGen's doc: a read whose head has columns keeps an ordered delivery, never by a draw"
		},
		budget: { floor: 50, steered: 0 },
		kept: [],
		kills: [
			{
				file: "test/support/oracle/public/generate.ts",
				original: '\t\tdecisions.draw(directedSwarm([...deliveredOn, "ordered"], deliveredOff))',
				replacement: "\t\tdecisions.draw(directedSwarm(deliveredOn, deliveredOff))",
				why: "The ordered sketch orders a read only where its swarm's drawn weight keeps it, so a read with columns is delivered as a set."
			}
		]
	}
)
