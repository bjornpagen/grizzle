/**
 * A stored table's refill (Refill, `refillOf`): the one MERGE that makes a stored table its definition's rows, each
 * refill of a data step's re-check (physical/ddl/recheck.ts).
 */
import { defined, defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { lastNumbered } from "#compiler/physical/ddl/rules.ts"
import type { CreateStoredTable, Merge, MergeWhen, StoredColumnKey } from "#compiler/sql/ast.ts"
import { and, cast, col, derived, eq, imageDiffers } from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { namedQuery } from "#compiler/sql/naming.ts"

/**
 * A stored table's refill (DataStepRecheck `refills`): its MERGE from its definition (`refillOf`), the manifest object
 * of its table (`object`, its identity's text), and the stored columns of the holders its definition reads (`reads`),
 * which a draft's own steps re-check it by (deploy/diff/diff.ts recheck).
 */
export interface Refill {
	readonly statement: Merge
	readonly object: string
	readonly reads: ReadonlySet<StoredColumnKey>
}

/**
 * The MERGE that makes the stored table `create` makes its definition's rows (DataStepRecheck `refills`), keyed by
 * `key`, its primary key's columns:
 *
 *   MERGE INTO <S> AS r<n+2> USING (<its definition>) AS r<n+1> (c1, …) ON <the key's columns equal>
 *     WHEN NOT MATCHED THEN INSERT (<columns>) VALUES (…)
 *     WHEN NOT MATCHED BY SOURCE THEN DELETE
 *     WHEN MATCHED AND record_image_ne(ROW(<S's other columns>), ROW(<the definition's>)) THEN UPDATE SET …
 *
 * The comparison past the key is the binary one, `*<>`'s, which the immutability guard decides a change by: a row is
 * written exactly where its stored bytes differ. A table its key ranges whole has no clause of MATCHED. Each of the
 * definition's columns is read as its stored column's declared type (sql/ast.ts StoredTableColumn), a cast PostgreSQL makes
 * nothing of where the definition's output is of that type already, so the two rows compare as one type and the row a
 * MATCHED or NOT MATCHED writes is the column's, a domain's CHECK among it.
 */
export const refillOf = (create: CreateStoredTable, key: ReadonlyArray<string>): Merge => {
	/** The generated name the definition's derived table gives the column `column` of S's, c<i+1> at its place i. */
	const columns = mapNonEmpty(create.columns, (c) => c.name)
	const generated = (column: string): string => `c${columns.indexOf(column) + 1}`
	const definition = namedQuery(create.query, columns.map(generated))
	const source = `r${lastNumbered(definition) + 1}`
	const target = `r${lastNumbered(definition) + 2}`
	const typeOf = new Map(create.columns.map((c) => [c.name, c.type] as const))
	const from = (column: string) =>
		cast(col(source, generated(column)), defined(typeOf.get(column), "a stored column's type"))
	const keyed = columns.filter((c) => key.includes(c))
	const rest = columns.filter((c) => !key.includes(c))
	if (!isNonEmpty(keyed)) {
		defect(`the key of the stored table ${create.name.name} among its columns`)
	}
	return {
		kind: "merge",
		with: { kind: "none" },
		table: create.name,
		alias: target,
		using: derived(definition, source, false),
		on: and(mapNonEmpty(keyed, (c) => eq(col(target, c), from(c)))),
		whens: [
			{
				match: "NOT MATCHED",
				condition: [],
				action: {
					kind: "insert",
					row: mapNonEmpty(columns, (c) => ({ column: c, value: from(c) }))
				}
			},
			{ match: "NOT MATCHED BY SOURCE", condition: [], action: { kind: "delete" } },
			...(isNonEmpty(rest)
				? [
						{
							match: "MATCHED",
							condition: [
								imageDiffers(mapNonEmpty(rest, (c) => [col(target, c), from(c)] as const))
							],
							action: {
								kind: "update",
								set: assignments(
									ungenerated,
									target,
									mapNonEmpty(rest, (c) => ({ column: c, value: from(c) }))
								)
							}
						} satisfies MergeWhen
					]
				: [])
		],
		returning: [],
		region: { kind: "rows", of: `the stored rows of ${create.name.name} it re-derives` }
	}
}
