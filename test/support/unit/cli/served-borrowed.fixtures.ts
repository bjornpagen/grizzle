/** What the properties of served-borrowed.test.ts read: its spaces, models and helpers. */

import { element, type Gen, subarray } from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter } from "effect"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema, wholeWritesOf } from "#compiler/public/schema.ts"
import {
	Budget,
	Node,
	Order,
	Pool,
	Tag,
	Task,
	Ticket,
	Work
} from "#test/support/agreement/changeset-schema.ts"
import { repoRoot } from "#test/support/files.ts"
import { Id } from "#test/support/ids.ts"

/**
 * Two closed relations outside every unit, keyed by a code no unit's fields name: an insert of one reads nothing
 * another call can change but the other, so it borrows none where no write inserts the other.
 */
const Ban = relation("Ban", { code: Id }, ["code"])
const Bar = relation("Bar", { code: Id }, ["code"])
const Loose = schema.extend([Work], "Loose", [Ban, Bar], [])

/** The bans no bar shares a code with. */
const Unbarred = derived(
	"Unbarred",
	query(Loose).rule((r) => {
		const { code } = v(Ban, "ban")
		return r.match(Ban, { code }).where(r.not(Bar, { code })).find({ code })
	})
)

/**
 * The box: Work, and above it Ban and Bar under the law that no ban shares its code with a bar. A write of one beside a
 * write of the other at the same code, each committing unseen by the other, breaks it, and no unit holds either at a
 * code, so a member inserting one where some write inserts the other is refused by the borrow rules (BorrowRefused, a
 * `law` fault), as no borrow can hold the other's row.
 */
export const Box = schema.extend(
	[Loose],
	"Barred",
	[Unbarred],
	[contained(on(Ban, "code"), on(Unbarred, "code"))]
)

type Mode = "insert" | "write"

/**
 * A relation of the box a writer may insert, with every relation its insert writes, which the writer's list must hold: a
 * family owner's members with it.
 */
interface Written {
	readonly name: string
	readonly relation:
		| typeof Tag
		| typeof Ticket
		| typeof Budget
		| typeof Task
		| typeof Order
		| typeof Pool
		| typeof Node
		| typeof Ban
		| typeof Bar
	readonly writes: Arr.NonEmptyReadonlyArray<string>
}

const written: Arr.NonEmptyReadonlyArray<Written> = [
	{ name: "Tag", relation: Tag, writes: ["Tag"] },
	{ name: "Ticket", relation: Ticket, writes: ["Ticket"] },
	{ name: "Budget", relation: Budget, writes: ["Budget"] },
	{ name: "Task", relation: Task, writes: ["Task"] },
	{ name: "Order", relation: Order, writes: ["Order", "Line"] },
	{ name: "Pool", relation: Pool, writes: ["Pool", "Item"] },
	{ name: "Node", relation: Node, writes: ["Node"] },
	{ name: "Ban", relation: Ban, writes: ["Ban"] },
	{ name: "Bar", relation: Bar, writes: ["Bar"] }
]

/** A direct writer: none, or a role with no change member that inserts, or writes, `writes`. */
type Direct =
	| { readonly kind: "none" }
	| { readonly kind: Mode; readonly writes: Arr.NonEmptyReadonlyArray<Written> }

interface Case {
	readonly mode: Mode
	readonly writes: Arr.NonEmptyReadonlyArray<Written>
	readonly inserts: Arr.NonEmptyReadonlyArray<Written>
	readonly direct: Direct
}

/** A nonempty subset of `values`: one drawn, and any others beside it, in the order `values` holds them. */
const nonEmptySubset =
	<A>(values: Arr.NonEmptyReadonlyArray<A>): Gen<Arr.NonEmptyReadonlyArray<A>> =>
	(source) => {
		const first = source.draw(element(values))
		const rest = source.draw(subarray(values))
		return [first, ...Arr.filter(rest, (v) => v !== first)]
	}

export const caseGen: Gen<Case> = (source) => {
	const mode = source.draw(element<Mode>(["insert", "write"]))
	const writes = source.draw(nonEmptySubset(written))
	const inserts = source.draw(nonEmptySubset(writes))
	const direct = source.draw(element<Direct["kind"]>(["none", "insert", "write"]))
	return {
		mode,
		writes,
		inserts,
		direct:
			direct === "none"
				? { kind: "none" }
				: { kind: direct, writes: source.draw(nonEmptySubset(written)) }
	}
}

/**
 * Whether the borrow rules refuse the case's draft: the writer inserts Ban or Bar while a write inserts the other, a member
 * of the writer's or the direct writer, so the law's witness of the two at one code is a row no borrow holds.
 */
export const barred = (c: Case): boolean => {
	const inserted = new Set(Arr.map(c.inserts, (w) => w.name))
	const written = new Set([
		...inserted,
		...(c.direct.kind === "none" ? [] : Arr.map(c.direct.writes, (w) => w.name))
	])
	return (inserted.has("Ban") && written.has("Bar")) || (inserted.has("Bar") && written.has("Ban"))
}

export type Feature =
	| "an insert role"
	| "a write role"
	| "a served write that borrows a lock"
	| "a served write that borrows none"
	| "a member refused by the borrow rules"
	| "a direct writer of a relation the writer writes"
	| "a borrowing write served from the snapshot alone"

export const file = `${repoRoot}app/grizzle.config.ts`

/** How a case prints: each relation by its name. */
export const showCase = (c: Case): string => {
	const list = (ws: ReadonlyArray<Written>) =>
		`[${Arr.join(
			Arr.map(ws, (w) => Formatter.format(w.name)),
			", "
		)}]`
	const direct =
		c.direct.kind === "none"
			? `{ kind: "none" }`
			: `{ kind: ${Formatter.format(c.direct.kind)}, writes: ${list(c.direct.writes)} }`
	return `{ mode: ${Formatter.format(c.mode)}, writes: ${list(c.writes)}, inserts: ${list(c.inserts)}, direct: ${direct} }`
}

/**
 * A role's lists over what `written` writes, as `mode` states them: every name under the insert list, or, writing, each
 * of the box's open relations under the write list and each closed one under the insert list, which no write list names.
 */
export const listsOf = (
	mode: Mode,
	written: ReadonlyArray<Written>
): { readonly insert: ReadonlyArray<string>; readonly write: ReadonlyArray<string> } => {
	const names = Arr.flatMap(written, (w) => w.writes)
	const open = wholeWritesOf(Box).write
	return mode === "insert"
		? { insert: names, write: [] }
		: {
				insert: Arr.filter(names, (n) => !Arr.some(open, (o) => o === n)),
				write: Arr.filter(names, (n) => Arr.some(open, (o) => o === n))
			}
}
