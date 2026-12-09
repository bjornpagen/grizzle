/**
 * What a schema that lists a fragment may state over the fragment's relations (schema.ts fragmentBuilder).
 *
 * A program over a fragment reads and writes the fragment's relations alone, typed by the fragment's statements, and is
 * compiled in every schema that lists the fragment, so it must mean there what it means over the fragment. A statement
 * that decides how a relation is written changes what a write of it is: a key, which an insertion's arbiter and a put's
 * same-key checks read (write/insert/unique.ts generatedArbiter); mutable, which puts a row in place rather than
 * deleting and inserting it; race, under which an insertion meets the row at its key rather than being refused by it;
 * a unit, which every write of a relation keyed by its
 * heading borrows, and a series, whose lock every write of its relation holds; and a family, a tree or a fold, which
 * draw fields and nest members. Only the fragment states those over its relations: a schema that lists it may state one again, one text
 * being one statement, and adds over them only what refuses a write and changes none, a containment, a row check or a
 * rule over a query. Such a law may still refuse a fragment's program when a host compiles it (an unorderable stratum,
 * a read-back crossing statements), which generate reports for that host; it never changes what the program does.
 */
import { CompileError } from "#compiler/core/errors.ts"
import { leadsWithHeading, type RelationDesc, type StatementDesc } from "#compiler/ir/desc.ts"
import type { SchemaContent } from "#compiler/schema/levels.ts"
import { type CanonicalStatement, statementLabel } from "#compiler/schema/own.ts"

/**
 * The relations of `relations` whose writes a statement decides: none for a statement that only refuses. A unit
 * decides the writes of every stored relation whose primary key leads with its heading, each of which borrows it.
 */
const decidedRelations = (
	s: StatementDesc,
	relations: ReadonlyMap<string, RelationDesc>
): ReadonlyArray<string> => {
	switch (s.kind) {
		case "key":
			return [s.side.relation]
		case "mutable":
		case "race":
		case "series":
			return [s.relation]
		case "family":
		case "tree":
			return [s.member.relation, s.slots.owner]
		case "fold":
			return [s.family.owner, s.step.relation, s.end.relation]
		case "unit":
			return [...relations.values()].flatMap((r) =>
				r.kind === "relation" && leadsWithHeading(s.heading, r.primaryKey, (f) => r.fields[f]?.type)
					? [r.name]
					: []
			)
		case "check":
		case "contained":
			return []
	}
}

/** A fragment's name in diagnostics: it declares no name of its own, so it is named by its relations, in list order. */
export const fragmentName = (content: SchemaContent): string =>
	`fragment(${[...content.relations.keys()].join(", ")})`

/**
 * The first of `statements` that is none of the root level `fragment`'s own statements and decides how one of its
 * relations is written, with that relation; none where no statement does. A fragment's or a root schema's program
 * means what it means over it only in a schema where none does (levels.ts isLevelOf).
 */
export const decidingStatement = (
	fragment: SchemaContent,
	statements: Iterable<CanonicalStatement>
): { readonly statement: CanonicalStatement; readonly relation: string } | undefined => {
	for (const s of statements) {
		if (fragment.statements.has(s.text)) {
			continue
		}
		const relation = decidedRelations(s.form, fragment.relations).find((r) =>
			fragment.relations.has(r)
		)
		if (relation !== undefined) {
			return { statement: s, relation }
		}
	}
	return undefined
}

/**
 * Refuses (FragmentRefused) the first of `statements`, each statement of a schema that lists the fragment of content
 * `fragment`, its levels' and its listed fragments' alike, that is none of the fragment's own statements and decides
 * how one of the fragment's relations is written (`decidingStatement`).
 */
export const fragmentReach = (
	fragment: SchemaContent,
	statements: Iterable<CanonicalStatement>
): void => {
	const decides = decidingStatement(fragment, statements)
	if (decides !== undefined) {
		throw CompileError.make({
			_tag: "FragmentRefused",
			at: decides.statement.form.loc,
			statement: statementLabel(decides.statement.form),
			relation: decides.relation,
			fragment: fragmentName(fragment)
		})
	}
}
