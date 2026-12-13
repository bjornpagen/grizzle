/**
 * The installation's count-holding function (write/borrow/counts.ts), installed where its installation holds its
 * loaders' counts (countsUnder `held`, no plan advice): after every stored relation's table, whose emptiness its body
 * reads, and created again whenever they change.
 */
import { identity } from "#compiler/core/identity.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { enforcement } from "#compiler/physical/obligations/graph.ts"
import { countsFunctionDdl, countsUnder } from "#compiler/write/borrow/counts.ts"

/** Adds the count-holding function where `b`'s installation holds counts, created after every stored table. */
export const addCounts = (b: InstallBuilder): void => {
	switch (countsUnder[b.settings.planAdvice]) {
		case "advised":
			return
		case "held": {
			const tables = b.storedTables()
			b.name(identity.borrowCounts())
			b.add(
				{
					kind: "borrowFunction",
					ident: b.qualified("function", identity.borrowCounts()),
					ddl: countsFunctionDdl(
						b.schema,
						tables.map(([relation]) => b.names.relation(relation))
					),
					reasons: [enforcement(`the count holds of schema ${b.owned.name}`)],
					phase: "structure"
				},
				[b.schemaNode, ...tables.map(([, node]) => node)]
			)
		}
	}
}
