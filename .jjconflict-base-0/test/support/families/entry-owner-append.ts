import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"

/**
 * The entry-owner-append box: appends to a family whose owner a stratum inserts through a query entry. Owner(o, by)
 * owns two counted families, of Member by `o` and of Line by `o`, and Sheet owns the ordered family of Line, so a
 * Sheet's insert nests Lines appended to their Owner; Owner is immutable, its families fixed when it is inserted, or
 * mutable inside a unit (`Mutability`); the writer inserts it whole or through the query entry MyOwner, which fixes
 * `by` to the session's sub (`OwnerPath`); and the write appends Members inserted whole or Lines nested under a Sheet
 * (`Appended`), in Owner's own stratum or the next (`Placement`).
 *
 * The oracle, docs/schema.md ("A closed owner's family is fixed when the owner is inserted") and docs/access.md ("An
 * entry over a family's owner writes the owner as a write of the table does"): a case is refused exactly when an
 * immutable owner's families take appends in a stratum that inserts no such owner, whichever path inserted it. The
 * engine's compile meets it (test/unit/write/entry-owner-append.test.ts), and so do the ChangeSet types
 * (test/types/changeset/entry-owner-append.test.ts).
 */

/** Whether Owner is declared mutable inside a unit, or immutable, its families fixed when it is inserted. */
export type Mutability = "immutable" | "mutable"

/** How the writer inserts Owner: whole, or through the query entry MyOwner, which fixes `by` to the session's sub. */
export type OwnerPath = "whole" | "entry"

/** What the write appends to Owner's families: Members inserted whole, or Lines nested under an inserted Sheet. */
export type Appended = "members" | "nested lines"

/** Where the members go: the owner's own stratum, or a stratum after it (ChangeSet.sequence). */
export type Placement = "together" | "later"

export interface AppendCase {
	readonly mutability: Mutability
	readonly owner: OwnerPath
	readonly appended: Appended
	readonly placement: Placement
}

/** Every cell of the box. */
export const appendCases: Arr.NonEmptyReadonlyArray<AppendCase> = Arr.flatMap(
	["immutable", "mutable"] as const,
	(mutability) =>
		Arr.flatMap(["whole", "entry"] as const, (owner) =>
			Arr.flatMap(["members", "nested lines"] as const, (appended) =>
				Arr.map(["together", "later"] as const, (placement): AppendCase => ({
					mutability,
					owner,
					appended,
					placement
				}))
			)
		)
)

export const appendGen: Gen<AppendCase> = (source) => source.draw(element(appendCases))

/** Whether the specification refuses a case: an immutable owner's members appended where no insert of it is. */
export const appendRefused = (c: AppendCase): boolean =>
	c.mutability === "immutable" && c.placement === "later"
