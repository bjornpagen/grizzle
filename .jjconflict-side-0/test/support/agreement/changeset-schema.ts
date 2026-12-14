import { Logic, Num, Type } from "#compiler/public/compute.ts"
import {
	accumulated,
	bit,
	closedId,
	domain,
	drawn,
	generated,
	mintOf,
	natural,
	int4,
	int8,
	money
} from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	closed,
	counted,
	derived,
	fin,
	fold,
	Monoid,
	mutable,
	on,
	ordered,
	relation,
	role,
	schema,
	tree,
	unit,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { Id } from "#test/support/ids.ts"

const centsKey = Symbol("Cents")
/**
 * The schemas the ChangeSet type/engine agreement draws its cases over (test/support/agreement/changesets.ts): Work,
 * whose relations a ChangeSet writes (a closed roster's id, a set, texts of two patterns, a domain, plain bigint and money
 * for exact arithmetic, and families: ordered families whose members sum into their owners, counted families whose counts fold
 * into their owners and whose members have a generated field, each over an immutable and a mutable owner, a counted
 * member that owns an ordered family, and a tree),
 * every relation a ChangeSet puts or deletes open, mutable inside the unit its key leads with (the plain relations, the
 * mutable owners and their members, the tree), and the immutable families closed, inserted with their owners alone,
 * an extension of it, a level above it, and two schemas of which neither is a level of Work, one of its name; and
 * Work's worlds.
 */
export const Cents = domain(centsKey, "Cents", int8, (x) => Logic.ge(x, 0n))
export const toCents = mintOf(centsKey)
export const Kind = closed.ordered("Kind", ["Automatic", "Manual"])
export const Task = relation("Task", { id: Id, account: Id, kind: closedId(Kind) }, ["id"])
export const Budget = relation("Budget", { task: Id, cents: Cents }, ["task"])
export const Ticket = relation("Ticket", { id: int8, account: Id, amount: Cents }, ["id"])
export const Pair = relation("Pair", { a: int8, b: int4, note: Id }, ["a"])
export const Ledger = relation("Ledger", { id: int8, balance: int8, fee: money }, ["id"])
/** A relation every field of which its caller writes, a closed id, a set and two texts of different patterns among them. */
export const Flag = closed.ordered("Flag", ["on", "off"])
export const Tag = relation(
	"Tag",
	{
		id: Id,
		kind: closedId(Kind),
		flags: bit(Flag),
		answer: str.regex("^(yes|no)$"),
		grade: str.regex("^(pass|fail)$")
	},
	["id"]
)

/** An ordered family's owner: its drawn count, and the total its members' quantities sum into. */
const ownerFields = { id: Id, n: drawn(natural), total: accumulated(int8, 0n) } as const
/** An ordered family's member, keyed by its owner and its drawn index, with its sum's accumulator pair. */
const sequenceFields = {
	owner: Id,
	at: drawn(natural),
	qty: int8,
	before: accumulated(int8, 0n),
	after: accumulated(int8, 0n)
} as const
/** A counted family's owner: its drawn count, and the size its count folds into. */
const poolFields = { id: Id, k: drawn(natural), size: accumulated(natural, 0n) } as const

/** Ordered families over an immutable owner, Order, and a mutable one, Cart. */
export const Order = relation("Order", ownerFields, ["id"])
export const Line = relation("Line", sequenceFields, ["owner", "at"])
export const Cart = relation("Cart", ownerFields, ["id"])
export const Entry = relation("Entry", sequenceFields, ["owner", "at"])
const lines = ordered(on(Line, "owner", "at"), fin(Order, "n"))
const entries = ordered(on(Entry, "owner", "at"), fin(Cart, "n"))

/**
 * Counted families over an immutable owner, Pool, and a mutable one, Bin, each member with a field PostgreSQL
 * generates from its value.
 */
export const Pool = relation("Pool", poolFields, ["id"])
export const Bin = relation("Bin", poolFields, ["id"])
export const Item = relation.generated("Item", { owner: Id, v: int8 }, ["owner", "v"], (r) => ({
	next: generated(
		int8,
		Logic.when(
			Num.within(Num.add(r.v, 1n), -9223372036854775808n, 9223372036854775807n),
			(g) => Type.cast(g, int8),
			r.v
		)
	)
}))
export const Chip = relation.generated("Chip", { owner: Id, v: int8 }, ["owner", "v"], (r) => ({
	next: generated(
		int8,
		Logic.when(
			Num.within(Num.add(r.v, 1n), -9223372036854775808n, 9223372036854775807n),
			(g) => Type.cast(g, int8),
			r.v
		)
	)
}))
const items = counted(on(Item, "owner"), fin(Pool, "k"))
const chips = counted(on(Chip, "owner"), fin(Bin, "k"))

/**
 * A counted family's member that owns an ordered family: Book, counted under the mutable Shelf and mutable itself, its
 * pages in order. A put or a delete of a Book is refused by the types and the engine alike: its pages are nested under
 * its rows, which a member's edit does not reach.
 */
const Shelf = relation("Shelf", { id: Id, books: drawn(natural) }, ["id"])
export const Book = relation("Book", { id: Id, shelf: Id, pages: drawn(natural) }, ["id"])
const Page = relation("Page", { id: Id, book: Id, at: drawn(natural), words: int8 }, ["id"])
const books = counted(on(Book, "shelf"), fin(Shelf, "books"))
const pages = ordered(on(Page, "book", "at"), fin(Book, "pages"))

/**
 * A document's nodes, a tree keyed by its root field doc and its start: each row's drawn parent, index, children, start
 * and end, its root field doc its tree's.
 */
export const Node = relation(
	"Node",
	{
		doc: Id,
		parent: drawn(natural),
		at: drawn(natural),
		children: drawn(natural),
		start: drawn(natural),
		end: drawn(natural),
		label: int4
	},
	["doc", "start"]
)

export const Work = schema(
	"Work",
	[
		Kind,
		Flag,
		Task,
		Budget,
		Ticket,
		Pair,
		Ledger,
		Tag,
		Order,
		Line,
		Cart,
		Entry,
		Pool,
		Item,
		Bin,
		Chip,
		Shelf,
		Book,
		Page,
		Node
	],
	[
		lines,
		fold(lines, Monoid.sum, on(Line, "owner", "qty", "before", "after"), on(Order, "id", "total")),
		entries,
		fold(
			entries,
			Monoid.sum,
			on(Entry, "owner", "qty", "before", "after"),
			on(Cart, "id", "total")
		),
		items,
		fold(items, Monoid.count, on(Item, "owner"), on(Pool, "id", "size")),
		chips,
		fold(chips, Monoid.count, on(Chip, "owner"), on(Bin, "id", "size")),
		books,
		pages,
		tree(Node, "parent", "at", "children"),
		unit("Entity", { id: Id }, "keyed"),
		unit("Task", { task: Id }, "keyed"),
		unit("Numbered", { id: int8 }, "keyed"),
		unit("Pair", { a: int8 }, "keyed"),
		unit("Owner", { owner: Id }, "keyed"),
		unit("Document", { doc: Id }, "keyed"),
		mutable(Task),
		mutable(Budget),
		mutable(Ticket),
		mutable(Pair),
		mutable(Ledger),
		mutable(Tag),
		mutable(Cart),
		mutable(Entry),
		mutable(Bin),
		mutable(Chip),
		mutable(Shelf),
		mutable(Book),
		mutable(Page),
		mutable(Node)
	]
)

/** An extension of Work, a level above it, and two schemas of which neither is a level of Work, one of its name. */
export const TaskCount = derived(
	"TaskCount",
	query(Work).rule((r) => {
		const { id, account } = v(Task, "task")
		return r.match(Task, { id, account }).find({ account, tasks: r.count() })
	})
)
export const Reports = schema.extend([Work], "Reports", [TaskCount], [])
const Note = relation("Note", { id: Id }, ["id"])
export const Other = schema("Other", [Note], [])
export const Twin = schema("Work", [Kind, Task], [])

/**
 * Work's worlds: a writer of every ordinary relation; a clerk of Task, Budget and the families' owners, whose write list
 * leaves out every member relation an owner's insert nests or edits; and a reader that writes none.
 */
export const Writer = role(Work, "writer", wholeEntriesOf(Work), {
	writes: wholeWritesOf(Work),
	contexts: [],
	scope: {}
})
export const Clerk = role(Work, "clerk", wholeEntriesOf(Work), {
	writes: {
		Order: "insert",
		Pool: "insert",
		Task: "write",
		Budget: "write",
		Cart: "write",
		Bin: "write"
	},
	contexts: [],
	scope: {}
})
export const Reader = role(Work, "reader", wholeEntriesOf(Work), {
	writes: {},
	contexts: [],
	scope: {}
})
