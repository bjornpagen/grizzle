import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { closedId, natural, int4, int8, numeric } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	check,
	closed,
	contained,
	context,
	derived,
	login,
	mirrors,
	mutable,
	on,
	relation,
	role,
	schema,
	select,
	unit,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { Id } from "#test/support/ids.ts"

const customerName = str.regex("^[a-z]{1,40}$")

/**
 * The programs the shop's login owns in its workload: both, ordersOf alone once customersByName is removed, or none.
 */
export type ShopWorkload = "full" | "withoutByName" | "none"

const Order = relation("Order", { id: Id, customer: Id, cents: int8 }, ["id"])

/**
 * The shop schema under `name` at version 1, Customer(id, name), its login owning the workload `programs` names. Each
 * call builds a schema of its own: a schema and its login are read from one call.
 */
export const shopV1 = (name: string, programs: ShopWorkload) => {
	const Customer = relation("Customer", { id: Id, name: customerName }, ["id"])
	const s = schema(name, [Customer, Order], [contained(on(Order, "customer"), on(Customer, "id"))])
	const reader = role(s, "reader", wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
	const writer = role(s, "writer", wholeEntriesOf(s), {
		writes: wholeWritesOf(s),
		contexts: [],
		scope: {}
	})
	/** A customer by name: an equality lookup on a bounded text field, which drafts `customer__ix__name`. */
	const customersByName = query(s).rule((r) => {
		const c = v(Customer, "customer")
		return r
			.match(Customer, { id: c.id, name: c.name })
			.where(Logic.eq(c.name, param("name", Customer.fields.name)))
			.find({ id: c.id, name: c.name })
	})
	/** A customer's orders: served by the foreign key's reverse index, which law maintenance already requests. */
	const ordersOf = query(s).rule((r) => {
		const o = v(Order, "order")
		return r
			.match(Order, { id: o.id, customer: o.customer, cents: o.cents })
			.where(Logic.eq(o.customer, param("customer", Id)))
			.find({ id: o.id, cents: o.cents })
	})
	const owned =
		programs === "full"
			? [workload(s, { customersByName, ordersOf })]
			: programs === "withoutByName"
				? [workload(s, { ordersOf })]
				: []
	return {
		schema: s,
		reader,
		writer,
		server: login(s, "server", [reader, writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(s, { customer: Customer }),
				workload(writer, { addCustomer: ChangeSet.empty(writer).insert(Customer, []) }),
				...owned
			]
		}),
		Customer,
		Order,
		customersByName,
		ordersOf
	}
}

/**
 * The shop schema under `name` at version 2, Customer(id, name, tier), its login owning the workload `programs` names.
 * Each call builds a schema of its own: a schema and its login are read from one call.
 */
export const shopV2 = (name: string, programs: ShopWorkload) => {
	const Customer = relation("Customer", { id: Id, name: customerName, tier: int4 }, ["id"])
	const s = schema(name, [Customer, Order], [contained(on(Order, "customer"), on(Customer, "id"))])
	const reader = role(s, "reader", wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
	const writer = role(s, "writer", wholeEntriesOf(s), {
		writes: wholeWritesOf(s),
		contexts: [],
		scope: {}
	})
	const customersByName = query(s).rule((r) => {
		const c = v(Customer, "customer")
		return r
			.match(Customer, { id: c.id, name: c.name })
			.where(Logic.eq(c.name, param("name", Customer.fields.name)))
			.find({ id: c.id, name: c.name })
	})
	const ordersOf = query(s).rule((r) => {
		const o = v(Order, "order")
		return r
			.match(Order, { id: o.id, customer: o.customer, cents: o.cents })
			.where(Logic.eq(o.customer, param("customer", Id)))
			.find({ id: o.id, cents: o.cents })
	})
	const owned =
		programs === "full"
			? [workload(s, { customersByName, ordersOf })]
			: programs === "withoutByName"
				? [workload(s, { ordersOf })]
				: []
	return {
		schema: s,
		reader,
		writer,
		server: login(s, "server", [reader, writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(s, { customer: Customer }),
				workload(writer, { addCustomer: ChangeSet.empty(writer).insert(Customer, []) }),
				...owned
			]
		}),
		Customer,
		Order,
		customersByName,
		ordersOf
	}
}

/**
 * The schemas the CLI tests migrate, built by the typed public builders under a name the test
 * chooses: logins and roles are cluster-wide, so every test installs its schema under a unique name. A test's
 * grizzle.config.ts imports `shop` and calls it with that name and the workload its login owns, and the test calls
 * `shopV1` or `shopV2` with the same arguments for an equal schema value and its worlds, whose login's layer is given
 * the committed snapshot. The same arguments build equal values, so the configuration's schema and logins and the
 * test's agree. Every schema's worlds are full roles in the login `server`, which owns the workload: `reader`,
 * which writes nothing, and `writer`, which writes every stored relation, so a program over the schema runs on either.
 *
 * A small shop. Customer has a bounded name, so an equality lookup on it is a representable
 * access path; Order references Customer. Version 2 adds Customer.tier, a field that needs a reviewer's value for the
 * existing rows. The full workload looks customers up by name, which drafts `customer__ix__name`; its
 * ordersOf program is a lookup the foreign key's own index already serves.
 *
 * Besides the programs its configuration names, every fixture's login serves the round trip the CLI suites make through
 * the served file `grizzle generate` writes: `customer`, a customer by its id, on every role, and `addCustomer`, the
 * writer's insert of the customers each call supplies. A key on the primary key and an insert draft no index, so they
 * change no folder a configuration drafts.
 *
 * And a ledger (`ledger`), whose generate output needs what a plain shop's does not. Payment's plan selects one of two
 * arm relations, each mirrored with the payments of its plan, whose forward and reverse containments are native foreign
 * keys, the reverse deferred on the cycle with a generated law column per armed handle (fin.md §7); a derived relation
 * CustomerSpend sums each customer's payments; and the workload reads CustomerSpend by a range on its payment count,
 * which reads Payment by customer through its definition, beside a lookup of customers by name.
 */
type ShopV1 = ReturnType<typeof shopV1>
type ShopV2 = ReturnType<typeof shopV2>

/** The shop under `name` at `version`, its login owning `programs`, as a grizzle.config.ts names it. */
export const shop = (name: string, version: 1 | 2, programs: ShopWorkload): ShopV1 | ShopV2 =>
	version === 1 ? shopV1(name, programs) : shopV2(name, programs)

/**
 * The ledger schema and its derived extension under `name`, its login owning its workload. Each call builds a schema of
 * its own: a schema and its login are read from one call.
 */
export const ledger = (name: string) => {
	const Plan = closed.ordered("Plan", ["Card", "Invoice"])
	const Customer = relation("Customer", { id: Id, name: customerName }, ["id"])
	const Payment = relation("Payment", { id: Id, customer: Id, plan: closedId(Plan), cents: int8 }, [
		"id"
	])
	const CardPayment = relation("CardPayment", { payment: Id, last4: str.regex("^[0-9]{4}$") }, [
		"payment"
	])
	const InvoicePayment = relation("InvoicePayment", { payment: Id, days: int4 }, ["payment"])
	const base = schema(
		name,
		[Plan, Customer, Payment, CardPayment, InvoicePayment],
		[
			contained(on(Payment, "customer"), on(Customer, "id")),
			mirrors(
				on(CardPayment, "payment"),
				on(
					select(Payment, (p) => Logic.eq(p.plan, "Card")),
					"id"
				)
			),
			mirrors(
				on(InvoicePayment, "payment"),
				on(
					select(Payment, (p) => Logic.eq(p.plan, "Invoice")),
					"id"
				)
			)
		]
	)
	/** Each customer's payment count and total, keyed by customer. */
	const spend = query(base).rule((r) => {
		const { id, customer, cents } = v(Payment, "payment")
		return r
			.match(Payment, { id, customer, cents })
			.find({ customer, payments: r.count(), cents: r.sum(cents) })
	})
	const CustomerSpend = derived("CustomerSpend", spend)
	const s = schema.extend([base], `${name}_1`, [CustomerSpend], [])
	const reader = role(s, "reader", wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
	const writer = role(s, "writer", wholeEntriesOf(s), {
		writes: wholeWritesOf(s),
		contexts: [],
		scope: {}
	})
	const customersByName = query(s).rule((r) => {
		const c = v(Customer, "customer")
		return r
			.match(Customer, { id: c.id, name: c.name })
			.where(Logic.eq(c.name, param("name", Customer.fields.name)))
			.find({ id: c.id, name: c.name })
	})
	/** The customers with at least `least` payments: a range on the derived relation's payment count. */
	const frequentSpenders = query(s).rule((r) => {
		const { customer, payments, cents } = v(CustomerSpend, "customerSpend")
		return r
			.match(CustomerSpend, { customer, payments, cents })
			.where(Logic.ge(payments, param("least", natural)))
			.find({ customer, cents })
	})
	return {
		schema: s,
		reader,
		writer,
		server: login(s, "server", [reader, writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(s, { customer: Customer }),
				workload(writer, { addCustomer: ChangeSet.empty(writer).insert(Customer, []) }),
				workload(s, { customersByName, frequentSpenders })
			]
		}),
		Customer,
		Payment,
		CardPayment,
		CustomerSpend,
		customersByName,
		frequentSpenders
	}
}

/** A session's subject, as a document's owner and a note's author name it. */
const subject = str.regex("^u_[a-z]{1,8}$")

/**
 * The worlds schema under `name`, for the drift suite: documents and the notes on them, each note keyed under its
 * document, both in the unit Document of the document, and the session's subject;
 * `editor` reads Doc and inserts into Mine, the notes of the documents the session's subject owns, under row security
 * through a filter that reads Doc beside Note, named under insert since Note is closed; `viewer` reads Doc; `keeper`
 * holds Doc whole and writes it, open and mutable inside the unit Document, so the containment of each Note's document
 * is judged inside the unit the put borrows, and the login serves it `keep`, a put of
 * Doc from a query over the relation parameter `docs`, read back by its added facts, whose flight creates a carrier:
 * the put's displacing deletion and its insert both read the query's rows; all three in the login `desk`. Each call
 * builds a schema of its own.
 */
export const worlds = (name: string) => {
	const Doc = relation("Doc", { doc: Id, owner: subject, words: int4 }, ["doc"])
	const Note = relation("Note", { doc: Id, id: Id, author: subject }, ["doc", "id"])
	const Session = context.claims("Session", { sub: subject })
	const base = schema(
		name,
		[Doc, Note],
		[
			mutable(Doc),
			contained(on(Note, "doc"), on(Doc, "doc")),
			unit("Document", { doc: Id }, "keyed")
		]
	)
	const mine = query(base).rule((r) => {
		const { id, doc, author } = v(Note, "note")
		const { owner } = v(Doc, "doc")
		return r
			.match(Note, { id, doc, author })
			.match(Doc, { doc, owner })
			.match(Session, { sub: owner })
			.find({ id, doc, author })
	})
	const editor = role(
		base,
		"editor",
		{ Doc, Mine: mine },
		{ writes: { Mine: "insert" }, contexts: [Session], scope: {} }
	)
	const viewer = role(base, "viewer", { Doc }, { writes: {}, contexts: [], scope: {} })
	const keeper = role(
		base,
		"keeper",
		{ Doc },
		{ writes: { Doc: "write" }, contexts: [], scope: {} }
	)
	const keep = ChangeSet.empty(keeper)
		.put(
			Doc,
			query(keeper).rule((r) => {
				const rows = r.relation("docs", {
					doc: Doc.fields.doc,
					owner: Doc.fields.owner,
					words: Doc.fields.words
				})
				const { doc, owner, words } = v(Doc, "doc")
				return r.match(rows, { doc, owner, words }).find({ doc, owner, words })
			})
		)
		.read("kept", (d) =>
			query(keeper).rule((r) => {
				const { doc, owner, words } = v(Doc, "added")
				return r.match(d.added(Doc), { doc, owner, words }).find({ doc, owner, words })
			})
		)
	/** The SLA the login `desk` declares, which the drift test plants its changes of the login's transaction_timeout by. */
	const deskSla = { millis: 600_000 }
	return {
		schema: base,
		editor,
		viewer,
		keeper,
		deskSla,
		desk: login(base, "desk", [editor, viewer, keeper], {
			connections: 1000,
			sla: deskSla,
			workload: [workload(keeper, { keep })]
		})
	}
}

/**
 * The crossing property's schema (test/pg/migrate/crossing.test.ts) under `name`, as this grizzle states it: a closed
 * roster, the closed relation Heft over it, Item keyed by a text and mutable in its unit with the CHECK Heavy reading
 * Heft, a stored derived relation of it with a check over rounding and
 * truncation, a served query whose filters draft expression indexes over them and whose head takes a remainder, and a
 * served read by its id of Steep, the items no lighter than their step, stored since its condition makes it no copy of
 * Item, so the login holds privileges on its table;
 * `followedUp`, the same with Note added, the follow-up schema change. crossing.fixtures.ts cutoverText states the
 * same schema as grizzle 95f9bdfb spells it.
 */
export const crossing = (name: string, stage: "repinned" | "followed up") => {
	const ItemId = str.regex("^it_[a-z0-9]{1,32}$")
	const Kind = closed.unordered("Kind", ["choice", "text"])
	const Item = relation(
		"Item",
		{ id: ItemId, kind: closedId(Kind), weight: numeric, step: numeric },
		["id"]
	)
	const Heft = closed.relation(
		"Heft",
		{ kind: closedId(Kind), w: int4 },
		["kind"],
		[
			{ kind: "choice", w: 1 },
			{ kind: "text", w: 2 }
		]
	)
	const Note = relation("Note", { item: ItemId, text: str.regex("^[a-z]{1,16}$") }, ["item"])
	const base = schema(
		name,
		stage === "followed up" ? [Kind, Heft, Item, Note] : [Kind, Heft, Item],
		[
			unit("Item", { id: ItemId }, "keyed"),
			mutable(Item),
			check("Heavy", Item, (r) => Logic.ge(Heft.at("w", r.kind), 1))
		]
	)
	const weights = query(base).rule((r) => {
		const { id, weight, step } = v(Item, "item")
		return r.match(Item, { id, weight, step }).find({ id, weight, step })
	})
	const Weights = derived("Weights", weights)
	const Steep = derived(
		"Steep",
		query(base).rule((r) => {
			const { id, weight, step } = v(Item, "item")
			return r.match(Item, { id, weight, step }).where(Logic.ge(weight, step)).find({ id, weight })
		})
	)
	const s = schema.extend(
		[base],
		`${name}_1`,
		[Weights, Steep],
		[check("Bounded", Weights, (w) => Logic.ge(Num.round(w.weight, 0), Num.trunc(w.step, 0)))]
	)
	const reader = role(s, "reader", wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
	const writer = role(s, "writer", wholeEntriesOf(s), {
		writes: wholeWritesOf(s),
		contexts: [],
		scope: {}
	})
	const scaled = query(s).rule((r) => {
		const { id, weight, step } = v(Item, "item")
		return r
			.match(Item, { id, weight, step })
			.where(
				Logic.eq(Num.round(weight, 0), param("rounded", numeric)),
				Logic.eq(Num.trunc(step, 0), param("cut", numeric))
			)
			.find({ id, bucket: Logic.when(Num.nonzero(step), (k) => Num.mod(weight, k), weight) })
	})
	const weighed = query(s).rule((r) => {
		const { weight } = v(Steep, "steep")
		return r.match(Steep, { id: param("id", ItemId), weight }).find({ weight })
	})
	return {
		schema: s,
		server: login(s, "server", [reader, writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(s, { item: Item, scaled, weighed })]
		})
	}
}

/**
 * The replayed re-check property's schema (test/pg/migrate/crossing-sessions.test.ts) under `name`, as this grizzle
 * states it: Parent, keyed by its family g and p, in the unit of g, and Child, keyed by c in the unit of c, of a parent,
 * every relation closed, Child(g, p) ⊆ Parent(g, p); and Childless, each parent no child is of, read across the two units
 * under a negation, whose rule, no parent childless, the rule judge probes with no row a write removes of Child, so only
 * a data step's re-check refuses a step that deletes a parent's last child. crossing-sessions.fixtures.ts
 * recheckCutoverText states the same schema as grizzle 95f9bdfb spells it.
 */
export const recheckFamily = (name: string) => {
	const Parent = relation("Parent", { g: int4, p: int4 }, ["g", "p"])
	const Child = relation("Child", { c: int4, g: int4, p: int4 }, ["c"])
	const base = schema(
		name,
		[Parent, Child],
		[
			contained(on(Child, "g", "p"), on(Parent, "g", "p")),
			unit("Family", { g: int4 }, "keyed"),
			unit("Kin", { c: int4 }, "keyed")
		]
	)
	const Childless = derived(
		"Childless",
		query(base).rule((r) => {
			const { g, p } = v(Parent, "parent")
			return r.match(Parent, { g, p }).where(r.not(Child, { g, p })).find({ g, p })
		})
	)
	const s = schema.extend(
		[base],
		`${name}_1`,
		[Childless],
		[check("Childless_none", Childless, (d) => Logic.lt(d.p, 0))]
	)
	const reader = role(s, "reader", wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
	return {
		schema: s,
		server: login(s, "server", [reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(s, { parent: Parent })]
		})
	}
}
