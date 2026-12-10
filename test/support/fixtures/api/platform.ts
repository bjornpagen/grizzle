import { ALLEN } from "#compiler/public/allen.ts"
import { type Addition, ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Num, Range, Type } from "#compiler/public/compute.ts"
import {
	accumulated,
	closedId,
	domain,
	drawn,
	type Infer,
	mintOf,
	natural,
	range as rangeOf,
	int4,
	int8,
	numeric
} from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	closed,
	contained,
	counted,
	derived,
	type Fact,
	fin,
	fold,
	key as candidateKey,
	login,
	mirrors,
	Monoid,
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
import { paged, workload } from "#compiler/public/workload.ts"
import { Id, type IdValue } from "#test/support/ids.ts"

const instantKey = Symbol("Instant")
export const Instant = domain(instantKey, "Instant", int8)
export const toInstant = mintOf(instantKey)
const microsKey = Symbol("Micros")
export const Micros = domain(microsKey, "Micros", int8, (x) => Logic.ge(x, 0n))
export const toMicros = mintOf(microsKey)
const tokensKey = Symbol("Tokens")
export const Tokens = domain(tokensKey, "Tokens", int8, (x) => Logic.ge(x, 0n))
export const toTokens = mintOf(tokensKey)
const rateKey = Symbol("Rate")
export const Rate = domain(rateKey, "Rate", int8, (x) => Logic.ge(x, 0n))
export const toRate = mintOf(rateKey)
const dayNoKey = Symbol("DayNo")
export const DayNo = domain(dayNoKey, "DayNo", int4)
const monthNoKey = Symbol("MonthNo")
export const MonthNo = domain(monthNoKey, "MonthNo", int4)
export const toMonthNo = mintOf(monthNoKey)

const TokenKind = closed.ordered("TokenKind", [
	"input",
	"output",
	"cacheRead",
	"cacheWrite",
	"batchInput",
	"batchOutput"
])
const KeyState = closed.ordered("KeyState", ["active", "revoked"])
const InvoiceState = closed.ordered("InvoiceState", ["open", "paid", "void", "disputed"])
const LineSource = closed.ordered("LineSource", ["usage", "plan"])
const RefundReason = closed.ordered("RefundReason", ["requested", "duplicate", "outage", "dispute"])

export const Org = relation("Org", { id: Id }, ["id"])
/** Reseller and consolidated billing: an organization bills through at most one parent. */
export const ParentOrg = relation("ParentOrg", { child: Id, parent: Id }, ["child"])
export const Workspace = relation("Workspace", { id: Id, org: Id }, ["id"])
export const ApiKey = relation("ApiKey", { id: Id, workspace: Id, state: closedId(KeyState) }, [
	"id"
])
export const Revocation = relation("Revocation", { key: Id, at: Instant }, ["key"])
/** The ranges a key may be used in: a range key, so one key's ranges never overlap. */
export const ApiKeyActive = relation("ApiKeyActive", { key: Id, during: rangeOf(Instant) }, [
	"key",
	"during"
])

export const Provider = relation("Provider", { id: Id }, ["id"])
export const Model = relation("Model", { id: Id }, ["id"])
export const Route = relation("Route", { model: Id, provider: Id }, ["model", "provider"])
/** What a provider charges upstream per million tokens of a model's kind, over time. */
export const ProviderPrice = relation(
	"ProviderPrice",
	{ provider: Id, model: Id, kind: closedId(TokenKind), during: rangeOf(Instant), rate: Rate },
	["provider", "model", "kind", "during"]
)

/**
 * A model's price card for one token kind over a range of time, keyed under its model's kind (the unit Rate), so a
 * rate change and every charge it prices meet at one lock; key(model, kind, during) keeps one in force at a time.
 */
export const RateCard = relation(
	"RateCard",
	{ id: Id, model: Id, kind: closedId(TokenKind), during: rangeOf(Instant) },
	["model", "kind", "id"]
)

/**
 * A card's graduated tiers over token counts, keyed under its card's model and kind: each prices the part of an event's
 * tokens it overlaps.
 */
export const RateTier = relation(
	"RateTier",
	{ model: Id, kind: closedId(TokenKind), card: Id, tier: rangeOf(Tokens), rate: Rate },
	["model", "kind", "card", "tier"]
)

/** The immutable, high-volume stream: one API request over its window. */
export const UsageEvent = relation(
	"UsageEvent",
	{ id: Id, key: Id, model: Id, provider: Id, during: rangeOf(Instant) },
	["id"]
)

/**
 * An event's tokens of one kind, what they cost, and the part prepaid credits paid for. A charge names its event's
 * model and the instant it was priced at, the start of its event's window, as the one-second range [start, start + 1)
 * an instant is everywhere on the platform, so the law pricedByCard reads which card priced it. Its debits are a
 * counted family (chargeDebits), `debits` their drawn count and `debited` the sum of their amounts.
 */
export const UsageCharge = relation(
	"UsageCharge",
	{
		event: Id,
		kind: closedId(TokenKind),
		model: Id,
		priced: rangeOf(Instant),
		tokens: Tokens,
		amount: Micros,
		credited: Micros,
		debits: drawn(natural),
		debited: accumulated(Micros, toMicros(0n), microsKey)
	},
	["event", "kind"]
)

/**
 * An event's total charge, attributed to its workspace and calendar month for caps and rollups. Its charges, one per
 * token kind, are a counted family (eventCharges), `charges` their drawn count and `charged` the sum of their amounts.
 * It sits under its event (the unit Event) with its charges, their debits and the provider's cost, every row keyed by
 * the event first, so the call that records an event's usage borrows the one event and reads its rows there.
 */
export const EventCharge = relation(
	"EventCharge",
	{
		event: Id,
		workspace: Id,
		month: MonthNo,
		amount: Micros,
		charges: drawn(natural),
		charged: accumulated(Micros, toMicros(0n), microsKey)
	},
	["event"]
)
/** What the provider charged upstream for an event. */
export const ProviderCost = relation("ProviderCost", { event: Id, amount: Micros }, ["event"])

/**
 * A prepaid grant, valid over a range. Its debits are a counted family (grantDebits), `debits` their drawn count and
 * `debited` the sum of their amounts, which grows as requests spend it: the family changes after the grant is
 * inserted, so the grant is mutable.
 */
export const CreditGrant = relation(
	"CreditGrant",
	{
		id: Id,
		org: Id,
		amount: Micros,
		valid: rangeOf(Instant),
		debits: drawn(natural),
		debited: accumulated(Micros, toMicros(0n), microsKey)
	},
	["id"]
)

/**
 * The part of one event's kind a grant paid for; its range is the event's window, which the grant must be valid over.
 * A debit is a member of two counted families, its charge's (chargeDebits) and its grant's (grantDebits): a row whose
 * group keys name both owners. It is keyed under its event (the unit Event), as its charge is, so the one call that
 * records an event's usage holds every debit of its kinds; the grant's family it joins too is held by the grant's
 * unit, which every spender of the grant borrows.
 */
export const CreditDebit = relation(
	"CreditDebit",
	{ grant: Id, event: Id, kind: closedId(TokenKind), amount: Micros, during: rangeOf(Instant) },
	["event", "kind", "grant"]
)

/**
 * A workspace's cap for a calendar month, changed in place (mutable). The month's event totals are a counted family
 * (limitCharges), `charges` their drawn count and `spent` the sum of their amounts.
 */
export const WorkspaceLimit = relation(
	"WorkspaceLimit",
	{
		workspace: Id,
		month: MonthNo,
		cap: Micros,
		charges: drawn(natural),
		spent: accumulated(Micros, toMicros(0n), microsKey)
	},
	["workspace", "month"]
)

export const Day = relation("Day", { day: DayNo, during: rangeOf(Instant), month: MonthNo }, [
	"day"
])
export const Month = relation("Month", { month: MonthNo, during: rangeOf(Instant) }, ["month"])

/**
 * An organization's invoice for a period. Its lines and its refunds are two counted families (invoiceLines,
 * invoiceRefunds), `lines` and `refunds` their drawn counts, `billed` and `refunded` the sums of their amounts. Refunds
 * come after the invoice is inserted, and a settlement changes its state in place, so the invoice is mutable.
 */
export const Invoice = relation(
	"Invoice",
	{
		id: Id,
		org: Id,
		period: rangeOf(Instant),
		amount: Micros,
		state: closedId(InvoiceState),
		lines: drawn(natural),
		billed: accumulated(Micros, toMicros(0n), microsKey),
		refunds: drawn(natural),
		refunded: accumulated(Micros, toMicros(0n), microsKey)
	},
	["id"]
)

/**
 * A line of an invoice. A plan line's allocations are a counted family (lineAllocations), `allocations` their drawn
 * count and `allocated` the sum of their amounts; a usage line has none. A month's close apportions each plan line once,
 * with the line, so the line is immutable: its allocations are fixed when it is inserted.
 */
export const InvoiceLine = relation(
	"InvoiceLine",
	{
		id: Id,
		invoice: Id,
		source: closedId(LineSource),
		amount: Micros,
		allocations: drawn(natural),
		allocated: accumulated(Micros, toMicros(0n), microsKey)
	},
	["id"]
)

/** A usage line's detail: the billed remainder of one model's token kind over the period. */
export const UsageLine = relation(
	"UsageLine",
	{ line: Id, model: Id, kind: closedId(TokenKind), tokens: Tokens },
	["line"]
)
/** A Team plan line's detail: one subscription's charge over the period. */
export const PlanLine = relation("PlanLine", { line: Id, subscription: Id }, ["line"])
export const Payment = relation("Payment", { invoice: Id, charge: Id }, ["invoice"])
export const Voiding = relation("Voiding", { invoice: Id, at: Instant }, ["invoice"])
export const Dispute = relation("Dispute", { invoice: Id, at: Instant }, ["invoice"])
export const Refund = relation(
	"Refund",
	{ id: Id, invoice: Id, amount: Micros, reason: closedId(RefundReason), at: Instant },
	["id"]
)

export const Subscription = relation("Subscription", { id: Id, org: Id }, ["id"])
/** A subscription's monthly price over time: a range key, so two segments of one subscription never overlap. */
export const Segment = relation(
	"Segment",
	{ subscription: Id, during: rangeOf(Instant), monthlyPrice: Micros },
	["subscription", "during"]
)

/** A plan line apportioned across the priced segments it bills, to the micro-dollar. */
export const Allocation = relation(
	"Allocation",
	{ line: Id, subscription: Id, during: rangeOf(Instant), amount: Micros },
	["line", "during"]
)

export const rateInForce = candidateKey(on(RateCard, "model", "kind", "during"))
export const invoicePeriods = candidateKey(on(Invoice, "org", "period"))
export const dayOfRange = candidateKey(on(Day, "during"))
export const monthOfRange = candidateKey(on(Month, "during"))
export const grantValidity = candidateKey(on(CreditGrant, "id", "valid"))

/** Usage only inside its key's active ranges: no usage before a key exists or after it is revoked. */
export const usageWhileActive = contained(
	on(UsageEvent, "key", "during"),
	on(ApiKeyActive, "key", "during")
)

/**
 * A charge only where a card of its model and kind is in force at the instant it was priced: no quote from a card that
 * was never in force there, and no card retired from under the charges it priced. The cards of one model's kind never
 * overlap (rateInForce), so the card that holds the instant is the one that priced it.
 */
export const pricedByCard = contained(
	on(UsageCharge, "model", "kind", "priced"),
	on(RateCard, "model", "kind", "during")
)

/** A debit only from a grant valid over the whole request. */
export const debitWhileValid = contained(
	on(CreditDebit, "grant", "during"),
	on(CreditGrant, "id", "valid")
)

/** A Team plan allocation only inside its subscription's priced segments. */
export const allocationCovered = contained(
	on(Allocation, "subscription", "during"),
	on(Segment, "subscription", "during")
)

/**
 * The sums the platform's laws bound, each a counted family of member rows whose group key names their owner, a sum
 * fold of the members' amounts into an accumulated field of the owner, and a row check on that field. A member is
 * counted once, by its key, so the sum is over the family's rows (rows-first.md §0).
 */

/** An event's charges, one per token kind. */
export const eventCharges = counted(on(UsageCharge, "event"), fin(EventCharge, "charges"))
/** What an event's kinds charged. */
export const eventCharged = fold(
	eventCharges,
	Monoid.sum,
	on(UsageCharge, "event", "amount"),
	on(EventCharge, "event", "charged")
)
/** An event's kinds sum to its charge exactly. */
export const chargeExact = check("ChargeExact", EventCharge, (e) => e.eq(e.charged, e.amount))

/** A kind's debits, one per grant that paid for it. */
export const chargeDebits = counted(on(CreditDebit, "event", "kind"), fin(UsageCharge, "debits"))
/** What a kind's debits paid. */
export const chargeDebited = fold(
	chargeDebits,
	Monoid.sum,
	on(CreditDebit, "event", "kind", "amount"),
	on(UsageCharge, "event", "kind", "debited")
)
/** A kind's debits sum to its credited part exactly; the rest is billed on the month's invoice. */
export const creditedExact = check("CreditedExact", UsageCharge, (c) => c.eq(c.debited, c.credited))

/** Credits pay at most a kind's charge. */
export const creditedWithinCharge = check("CreditedWithinCharge", UsageCharge, (c) =>
	c.le(c.credited, c.amount)
)

/** A grant's debits, one per event's kind it paid for. */
export const grantDebits = counted(on(CreditDebit, "grant"), fin(CreditGrant, "debits"))
/** What a grant has been debited. */
export const grantDebited = fold(
	grantDebits,
	Monoid.sum,
	on(CreditDebit, "grant", "amount"),
	on(CreditGrant, "id", "debited")
)
/**
 * A grant is debited at most its amount, however many requests spend it at once: two spenders of one grant both
 * rewrite its debited sum, so the second borrows the grant's unit after the first has released it and judges the
 * sum the first left.
 */
export const grantWithinAmount = check("GrantWithinAmount", CreditGrant, (g) =>
	g.le(g.debited, g.amount)
)

/** A workspace month's event totals. */
export const limitCharges = counted(
	on(EventCharge, "workspace", "month"),
	fin(WorkspaceLimit, "charges")
)
/** What a workspace spent in a month. */
export const limitSpent = fold(
	limitCharges,
	Monoid.sum,
	on(EventCharge, "workspace", "month", "amount"),
	on(WorkspaceLimit, "workspace", "month", "spent")
)
/** A workspace spends at most its monthly cap. */
export const spendWithinCap = check("SpendWithinCap", WorkspaceLimit, (l) => l.le(l.spent, l.cap))

/** An invoice's lines. */
export const invoiceLines = counted(on(InvoiceLine, "invoice"), fin(Invoice, "lines"))
/** What an invoice's lines bill. */
export const invoiceBilled = fold(
	invoiceLines,
	Monoid.sum,
	on(InvoiceLine, "invoice", "amount"),
	on(Invoice, "id", "billed")
)
/** An invoice's lines sum to its amount exactly. */
export const invoiceExact = check("InvoiceExact", Invoice, (i) => i.eq(i.billed, i.amount))

/** A plan line's allocations across the priced segments it bills; a usage line has none (allocations are plan lines'). */
export const lineAllocations = counted(on(Allocation, "line"), fin(InvoiceLine, "allocations"))
/** What a line's allocations apportion. */
export const lineAllocated = fold(
	lineAllocations,
	Monoid.sum,
	on(Allocation, "line", "amount"),
	on(InvoiceLine, "id", "allocated")
)
/** A plan line's allocations sum to its amount exactly. */
export const allocationExact = check("AllocationExact", InvoiceLine, (l) =>
	l.or([l.ne(l.source, "plan"), l.eq(l.allocated, l.amount)])
)

/** An invoice's refunds. */
export const invoiceRefunds = counted(on(Refund, "invoice"), fin(Invoice, "refunds"))
/** What an invoice has refunded. */
export const invoiceRefunded = fold(
	invoiceRefunds,
	Monoid.sum,
	on(Refund, "invoice", "amount"),
	on(Invoice, "id", "refunded")
)
/** Refunds never exceed what the invoice charged, even with concurrent refund requests. */
export const refundWithinInvoice = check("RefundWithinInvoice", Invoice, (i) =>
	i.le(i.refunded, i.amount)
)

/** Only a paid invoice is refunded. */
export const refundOnlyPaid = contained(
	on(Refund, "invoice"),
	on(
		select(Invoice, (r) => r.eq(r.state, "paid")),
		"id"
	)
)
/** The keys revoked: a revocation's key, and a key whose revocation it is. */
const revoked = on(
	select(ApiKey, (k) => k.eq(k.state, "revoked")),
	"id"
)
/** The invoices of a state: a state's detail row's invoice, and an invoice whose detail row it is. */
const invoicesIn = (state: "paid" | "void" | "disputed") =>
	on(
		select(Invoice, (i) => i.eq(i.state, state)),
		"id"
	)
/** The invoice lines of a source: a source's detail row's line, and a line whose detail row it is. */
const linesOf = (source: "usage" | "plan") =>
	on(
		select(InvoiceLine, (l) => l.eq(l.source, source)),
		"id"
	)

/**
 * Each state's detail row mirrored with its parents in that state: a detail row only of a parent in that state, and
 * every parent in that state with its detail row. A revoked key has its revocation; a paid, void or disputed invoice
 * its payment, voiding or dispute; a usage or plan line its detail.
 */
export const keyRevocation = Object.freeze({ revoked: mirrors(on(Revocation, "key"), revoked) })
export const invoiceSettlement = Object.freeze({
	paid: mirrors(on(Payment, "invoice"), invoicesIn("paid")),
	void: mirrors(on(Voiding, "invoice"), invoicesIn("void")),
	disputed: mirrors(on(Dispute, "invoice"), invoicesIn("disputed"))
})
export const lineDetail = Object.freeze({
	usage: mirrors(on(UsageLine, "line"), linesOf("usage")),
	plan: mirrors(on(PlanLine, "line"), linesOf("plan"))
})

/**
 * The platform's relations and statements under a schema name: typed by the name as a string, so the platform an
 * installation rebuilds under its own name (platformAt) has the declared platform's type.
 */
const platformOf = (name: string) =>
	schema(
		name,
		[
			TokenKind,
			KeyState,
			InvoiceState,
			LineSource,
			RefundReason,
			Org,
			ParentOrg,
			Workspace,
			ApiKey,
			Revocation,
			ApiKeyActive,
			Provider,
			Model,
			Route,
			ProviderPrice,
			RateCard,
			RateTier,
			UsageEvent,
			UsageCharge,
			EventCharge,
			ProviderCost,
			CreditGrant,
			CreditDebit,
			WorkspaceLimit,
			Day,
			Month,
			Invoice,
			InvoiceLine,
			UsageLine,
			PlanLine,
			Payment,
			Voiding,
			Dispute,
			Refund,
			Subscription,
			Segment,
			Allocation
		],
		[
			rateInForce,
			invoicePeriods,
			dayOfRange,
			monthOfRange,
			grantValidity,
			contained(on(ParentOrg, "child"), on(Org, "id")),
			contained(on(ParentOrg, "parent"), on(Org, "id")),
			contained(on(Workspace, "org"), on(Org, "id")),
			contained(on(ApiKey, "workspace"), on(Workspace, "id")),
			contained(on(ApiKeyActive, "key"), on(ApiKey, "id")),
			contained(on(Route, "model"), on(Model, "id")),
			contained(on(Route, "provider"), on(Provider, "id")),
			contained(on(ProviderPrice, "model", "provider"), on(Route, "model", "provider")),
			contained(on(RateCard, "model"), on(Model, "id")),
			contained(on(RateTier, "model", "kind", "card"), on(RateCard, "model", "kind", "id")),
			contained(on(UsageEvent, "model", "provider"), on(Route, "model", "provider")),
			usageWhileActive,
			pricedByCard,
			contained(on(UsageCharge, "event"), on(EventCharge, "event")),
			contained(on(EventCharge, "event"), on(UsageEvent, "id")),
			contained(on(EventCharge, "workspace"), on(Workspace, "id")),
			contained(on(EventCharge, "workspace", "month"), on(WorkspaceLimit, "workspace", "month")),
			contained(on(ProviderCost, "event"), on(UsageEvent, "id")),
			contained(on(CreditGrant, "org"), on(Org, "id")),
			contained(on(CreditDebit, "grant"), on(CreditGrant, "id")),
			contained(on(CreditDebit, "event", "kind"), on(UsageCharge, "event", "kind")),
			debitWhileValid,
			contained(on(WorkspaceLimit, "workspace"), on(Workspace, "id")),
			contained(on(WorkspaceLimit, "month"), on(Month, "month")),
			contained(on(Day, "month"), on(Month, "month")),
			contained(on(Invoice, "org"), on(Org, "id")),
			contained(on(InvoiceLine, "invoice"), on(Invoice, "id")),
			contained(on(UsageLine, "model"), on(Model, "id")),
			contained(on(PlanLine, "subscription"), on(Subscription, "id")),
			contained(on(Subscription, "org"), on(Org, "id")),
			contained(on(Segment, "subscription"), on(Subscription, "id")),
			contained(on(Refund, "invoice"), on(Invoice, "id")),
			contained(on(Allocation, "line", "subscription"), on(PlanLine, "line", "subscription")),
			contained(
				on(Allocation, "line"),
				on(
					select(InvoiceLine, (r) => r.eq(r.source, "plan")),
					"id"
				)
			),
			allocationCovered,
			eventCharges,
			eventCharged,
			chargeExact,
			chargeDebits,
			chargeDebited,
			creditedExact,
			creditedWithinCharge,
			grantDebits,
			grantDebited,
			grantWithinAmount,
			limitCharges,
			limitSpent,
			spendWithinCap,
			invoiceLines,
			invoiceBilled,
			invoiceExact,
			lineAllocations,
			lineAllocated,
			allocationExact,
			invoiceRefunds,
			invoiceRefunded,
			refundWithinInvoice,
			refundOnlyPaid,
			keyRevocation.revoked,
			invoiceSettlement.paid,
			invoiceSettlement.void,
			invoiceSettlement.disputed,
			lineDetail.usage,
			lineDetail.plan,
			unit("Workspace", { workspace: Id }),
			unit("Entity", { id: Id }),
			unit("Invoice", { invoice: Id }),
			unit("Key", { key: Id }),
			unit("Rate", { model: Id, kind: closedId(TokenKind) }),
			unit("Event", { event: Id }),
			unit("Subscription", { subscription: Id }),
			mutable(WorkspaceLimit),
			mutable(CreditGrant),
			mutable(Invoice),
			mutable(Payment),
			mutable(ApiKey),
			mutable(ApiKeyActive),
			mutable(RateCard),
			mutable(RateTier),
			mutable(Segment)
		]
	)

/**
 * The usage-billing platform of an LLM API company, in public-API form: organizations with reseller trees, workspaces
 * and API keys whose usage must lie inside the key's active ranges, a model catalog served by providers on routes, rate
 * cards over time with graduated token tiers, the immutable usage stream priced per token kind, prepaid credit grants
 * debited by earliest expiry, monthly spend caps, monthly invoices with usage and Team plan lines, payments, refunds,
 * disputes and voids, and a daily spend rollup as a derived relation.
 *
 * Units. An instant is epoch seconds; money is micro-dollars (`Micros`); a rate is micro-dollars per million tokens. A
 * usage event happens over its request window, a half-open range, and is priced at the window's start. The charge of an
 * event and token kind is graduated: each tier of the rate card in force at the start, a half-open range of token
 * counts, prices the part of [0, tokens) it overlaps, and each piece rounds half up to the micro-dollar.
 *
 * Open relations, each mutable in the unit its key leads with: a credit grant, a spend cap and an invoice changed in
 * place, a payment that gives way to a dispute or a void, a revoked key and its active ranges cut, a rate card and its
 * tiers replaced, and a subscription's priced segments replaced. Every other relation is closed, its facts inserted,
 * never changed or deleted.
 *
 * The laws, each stated where it is declared: range keys (a model's rates per kind, a card's tiers, a key's active
 * ranges, an organization's invoice periods, a subscription's priced segments never overlap); range coverage (a usage
 * window inside its key's active ranges, a usage charge priced by a card of its model and kind in force when it was
 * priced, a credit debit inside its grant's validity, a Team plan allocation inside its subscription's priced
 * segments); counted families with a sum fold and a row check on its end, for the exact sums (an event's kinds sum to
 * its charge, a kind's debits to its credited part, an invoice's lines to its amount, a plan line's allocations to its
 * amount) and the upper bounds (a grant's debits, a workspace's monthly spend, an invoice's refunds); a row check (a
 * kind's credited part within its charge); and each state's detail row mirrored with its parents in that state (a
 * revoked key has its revocation; a paid, void or disputed invoice its payment, voiding or dispute; a usage or plan
 * line its detail). A debit is a member of two families, its charge's and its grant's, and an event's total of two, its
 * month's as a member and its kinds' as their owner.
 *
 * grizzle draws every count and accumulates every sum from the rows a write states, so a write states rows alone and
 * no sum: a refusal of a bound is PostgreSQL's, a 23514 on the owner's check naming its law, or a 23503 on a family's
 * owner axis naming the family and the containments that ride it. A family that changes after its owner is inserted
 * needs its owner mutable: a workspace's monthly caps (a cap also changes in place), a grant's debits, and an invoice's
 * refunds (a settlement also changes its state in place).
 *
 * A fact states what the application computed from what it references, and the laws check it against what it
 * references: an event's total names its workspace and calendar month, a debit its event's window, a charge its event's
 * model and the instant it was priced at.
 *
 * A write that depends on what the database holds says so with query members, which read the state the ChangeSet starts
 * from in its own transaction: an invoice is paid only while it is open, disputed only while it is paid, voided only
 * while it is open, and a key revoked only while it is active; otherwise every member is empty and the outcome is
 * no-change. The other writes carry facts the application computed: a usage event's charges and debits from a quote and
 * the organization's balances, a month's invoice from its usage and plan prorations, and the ranges a rate change or a
 * plan change splits. The laws hold either way, whatever the application computed.
 */
export const Platform = platformOf("Platform")

/** The daily spend rollup: a workspace's charges per calendar day, the day the request started in. */
export const dailySpendDefinition = query(Platform).rule((r) => {
	const { event, workspace, amount } = v(EventCharge, "eventCharge")
	const { during } = v(UsageEvent, "usageEvent")
	const { day, during: range } = v(Day, "day")
	return r
		.match(EventCharge, { event, workspace, amount })
		.match(UsageEvent, { id: event, during })
		.match(Day, { day, during: range })
		.where(r.pointIn(Range.lower(during, Instant), range))
		.find({ workspace, day, amount: r.sum(amount) })
})
const DailySpend = derived("DailySpend", dailySpendDefinition)

/**
 * The declared name of Billing over a platform declared as `root`: the allocation and its depth
 * (test/support/compile.ts levelNameAt), a string as every root's is, so a program over one is a program over the other.
 */
const billingOf = (root: string): string => `${root}_1`

export const Billing = schema.extend([Platform], billingOf("Platform"), [DailySpend], [])

/**
 * The platform and its Billing extension rebuilt under another name, as a test installs them, Billing under the
 * allocation's name for it (test/support/compile.ts levelNameAt), with Billing's world: a full role writing every
 * stored relation, in its login, whose workload is the billing role's served programs
 * (billingPrograms).
 */
export const platformAt = (name: string) => {
	const base = platformOf(name)
	const extended = schema.extend([base], billingOf(name), [DailySpend], [])
	const billing = role(extended, "billing", wholeEntriesOf(extended), {
		writes: wholeWritesOf(extended),
		contexts: [],
		scope: {}
	})
	return {
		Platform: base,
		Billing: extended,
		billing,
		server: login(extended, "server", [billing], { workload: [workload(billing, billingPrograms)] })
	}
}

/**
 * The workload: reads
 * ----------------------------------------------------------------------------------------------------
 *
 * An instant a read is asked about ("now") is a one-second range parameter [t, t + 1): a range containing it, in any of
 * the four ways a range holds a point's second (contains, startedBy, finishedBy, equals), holds t. A window is a range
 * parameter; a range lies inside it in one of the four ways a range lies inside another.
 */
export const holdsPoint = ALLEN.contains | ALLEN.startedBy | ALLEN.finishedBy | ALLEN.equals
export const insideOf = ALLEN.during | ALLEN.starts | ALLEN.finishes | ALLEN.equals

/**
 * The pieces of an event's charge: for each kind, each tier of the card in force at the window's start that its
 * tokens reach, the tokens it prices and their cost, rounded half up to the micro-dollar.
 */
export const eventCost = query(Platform).rule((r) => {
	const { model, during } = v(UsageEvent, "usageEvent")
	const { kind, tokens } = v(UsageCharge, "usageCharge")
	const { id: card, during: inForce } = v(RateCard, "rateCard")
	const { tier, rate } = v(RateTier, "rateTier")
	const priced = Num.sub(
		Logic.least(Type.base(Range.upper(tier, Tokens)), Type.base(tokens)),
		Type.base(Range.lower(tier, Tokens))
	)
	return r
		.match(UsageEvent, { id: r.param("event", Id), model, during })
		.match(UsageCharge, { event: r.param("event", Id), kind, tokens })
		.match(RateCard, { id: card, model, kind, during: inForce })
		.match(RateTier, { model, kind, card, tier, rate })
		.where(
			r.pointIn(Range.lower(during, Instant), inForce),
			r.lt(Range.lower(tier, Tokens), tokens)
		)
		.find({
			kind,
			tier,
			tokens: priced,
			amount: Num.div(Num.add(Num.mul(priced, Type.base(rate)), 500_000n), 1_000_000n)
		})
})

/** A price quote: what the given tokens per kind of a model cost at an instant, per kind. */
export const quote = query(Platform).rule((r) => {
	const usage = r.relation("usage", {
		kind: UsageCharge.fields.kind,
		tokens: UsageCharge.fields.tokens
	})
	const { kind, tokens } = v(usage, "usage")
	const { id: card, during } = v(RateCard, "rateCard")
	const { tier, rate } = v(RateTier, "rateTier")
	const priced = Num.sub(
		Logic.least(Type.base(Range.upper(tier, Tokens)), Type.base(tokens)),
		Type.base(Range.lower(tier, Tokens))
	)
	return r
		.match(usage, { kind, tokens })
		.match(RateCard, { id: card, model: r.param("model", Id), kind, during })
		.match(RateTier, { model: r.param("model", Id), kind, card, tier, rate })
		.where(
			r.allen(during, holdsPoint, r.param("now", RateCard.fields.during)),
			r.lt(Range.lower(tier, Tokens), tokens)
		)
		.find({
			kind,
			tokens,
			amount: r.sum(Num.div(Num.add(Num.mul(priced, Type.base(rate)), 500_000n), 1_000_000n))
		})
})

/** A model's cards in force at an instant, with their tiers. */
export const ratesAt = query(Platform)
	.rule((r) => {
		const { id, kind, during } = v(RateCard, "rateCard")
		return r
			.match(RateCard, { id, model: r.param("model", Id), kind, during })
			.where(r.allen(during, holdsPoint, r.param("now", RateCard.fields.during)))
			.find({ id, model: r.param("model", Id), kind, during })
	})
	.attach(
		"tiers",
		(c) =>
			query(Platform).rule((r) => {
				const { tier, rate } = v(RateTier, "rateTier")
				return r
					.match(RateTier, { model: c.model, kind: c.kind, card: c.id, tier, rate })
					.find({ tier, rate })
			}),
		"array"
	)

/** A model's rate history for one kind: each pair of consecutive cards, the first meeting the second. */
export const rateHistory = query(Platform).rule((r) => {
	const { id: before, during: was } = v(RateCard, "before")
	const { id: after, during: is } = v(RateCard, "after")
	return r
		.match(RateCard, {
			id: before,
			model: r.param("model", Id),
			kind: r.param("kind", RateCard.fields.kind),
			during: was
		})
		.match(RateCard, {
			id: after,
			model: r.param("model", Id),
			kind: r.param("kind", RateCard.fields.kind),
			during: is
		})
		.where(r.allen(was, ALLEN.meets, is))
		.find({ before, after, at: Range.upper(was, Instant) })
})

/**
 * The usage events of a workspace's month whose rate changed after the month began: a card of the event's model and
 * kind starting inside the month, after its first second.
 */
export const repricedInMonth = query(Platform).rule((r) => {
	const { event } = v(EventCharge, "eventCharge")
	const { model, during } = v(UsageEvent, "usageEvent")
	const { kind } = v(UsageCharge, "usageCharge")
	const { during: month } = v(Month, "month")
	const { during: card } = v(RateCard, "rateCard")
	return r
		.match(EventCharge, {
			event,
			workspace: r.param("workspace", Id),
			month: r.param("month", MonthNo)
		})
		.match(Month, { month: r.param("month", MonthNo), during: month })
		.match(UsageEvent, { id: event, model, during })
		.match(UsageCharge, { event, kind })
		.match(RateCard, { model, kind, during: card })
		.where(
			r.pointIn(Range.lower(card, Instant), month),
			r.gt(Range.lower(card, Instant), Range.lower(month, Instant))
		)
		.find({ event, kind })
})

/** A workspace's spend per day over a window: each event's charge on the calendar day its request started. */
export const spendByDay = query(Platform).rule((r) => {
	const { event, amount } = v(EventCharge, "eventCharge")
	const { during } = v(UsageEvent, "usageEvent")
	const { day, during: range } = v(Day, "day")
	return r
		.match(EventCharge, { event, workspace: r.param("workspace", Id), amount })
		.match(UsageEvent, { id: event, during })
		.match(Day, { day, during: range })
		.where(
			r.pointIn(Range.lower(during, Instant), range),
			r.allen(range, insideOf, r.param("window", Day.fields.during))
		)
		.find({ day, spend: r.sum(amount) })
})

/** A workspace's spend per month. */
export const spendByMonth = query(Platform).rule((r) => {
	const { event, month, amount } = v(EventCharge, "eventCharge")
	return r
		.match(EventCharge, { event, workspace: r.param("workspace", Id), month, amount })
		.find({ month, spend: r.sum(amount) })
})

/** One workspace's month: its events and spend. */
export const workspaceMonth = query(Platform).rule((r) => {
	const { event, amount } = v(EventCharge, "eventCharge")
	return r
		.match(EventCharge, {
			event,
			workspace: r.param("workspace", Id),
			month: r.param("month", MonthNo),
			amount
		})
		.find({ events: r.count(), spend: r.sum(amount) })
})

/** Each workspace's spend per month: the stage nearCap compares with the cap. */
const monthSpend = query(Platform).rule((r) => {
	const { event, workspace, month, amount } = v(EventCharge, "eventCharge")
	return r
		.match(EventCharge, { event, workspace, month, amount })
		.find({ workspace, month, spend: r.sum(amount) })
})

/** An organization's workspaces at 90% or more of their cap in a month. */
export const nearCap = query(Platform).rule((r) => {
	const { id: workspace } = v(Workspace, "workspace")
	const { spend } = v(monthSpend, "monthSpend")
	const { cap } = v(WorkspaceLimit, "workspaceLimit")
	return r
		.match(Workspace, { id: workspace, org: r.param("org", Id) })
		.match(monthSpend, { workspace, month: r.param("month", MonthNo), spend })
		.match(WorkspaceLimit, { workspace, month: r.param("month", MonthNo), cap })
		.where(r.ge(Num.mul(spend, 10n), Num.mul(Type.cast(Type.base(cap), numeric), 9n)))
		.find({ workspace, spend, cap })
})

/** A workspace's top models by spend in a month. */
export const topModels = query(Platform)
	.rule((r) => {
		const { event, amount } = v(EventCharge, "eventCharge")
		const { model } = v(UsageEvent, "usageEvent")
		return r
			.match(EventCharge, {
				event,
				workspace: r.param("workspace", Id),
				month: r.param("month", MonthNo),
				amount
			})
			.match(UsageEvent, { id: event, model })
			.find({ model, spend: r.sum(amount) })
	})
	.orderBy(["spend", "desc"], ["model", "asc"])
	.take("k")

/** An organization's top providers by spend in a month. */
export const topProviders = query(Platform)
	.rule((r) => {
		const { id: workspace } = v(Workspace, "workspace")
		const { event, amount } = v(EventCharge, "eventCharge")
		const { provider } = v(UsageEvent, "usageEvent")
		return r
			.match(Workspace, { id: workspace, org: r.param("org", Id) })
			.match(EventCharge, { event, workspace, month: r.param("month", MonthNo), amount })
			.match(UsageEvent, { id: event, provider })
			.find({ provider, spend: r.sum(amount) })
	})
	.orderBy(["spend", "desc"], ["provider", "asc"])
	.take("k")

/** An organization's margin per provider in a month: what was billed against what the providers charged. */
export const marginByProvider = query(Platform).rule((r) => {
	const { id: workspace } = v(Workspace, "workspace")
	const { event, amount } = v(EventCharge, "eventCharge")
	const { provider } = v(UsageEvent, "usageEvent")
	const { amount: cost } = v(ProviderCost, "providerCost")
	return r
		.match(Workspace, { id: workspace, org: r.param("org", Id) })
		.match(EventCharge, { event, workspace, month: r.param("month", MonthNo), amount })
		.match(UsageEvent, { id: event, provider })
		.match(ProviderCost, { event, amount: cost })
		.find({ provider, billed: r.sum(amount), cost: r.sum(cost) })
})

/** Every organization below a reseller, the reseller included. */
const Descendants = query(Platform).recursive("Descendants", {
	row: { org: Id },
	base: [
		(r) => {
			const { id } = v(Org, "org")
			return r
				.match(Org, { id })
				.where(r.eq(id, r.param("root", Id)))
				.find({ org: id })
		}
	],
	rec: [
		(r, self) => {
			const { org } = v(self, "self")
			const { child } = v(ParentOrg, "parentOrg")
			return r.match(self, { org }).match(ParentOrg, { child, parent: org }).find({ org: child })
		}
	]
})

/** A reseller's consolidated spend in a month, per organization of its tree. */
export const consolidatedSpend = query(Platform).rule((r) => {
	const tree = Descendants.bind({ root: r.param("root", Id) })
	const { org } = v(tree, "tree")
	const { id: workspace } = v(Workspace, "workspace")
	const { event, amount } = v(EventCharge, "eventCharge")
	return r
		.match(tree, { org })
		.match(Workspace, { id: workspace, org })
		.match(EventCharge, { event, workspace, month: r.param("month", MonthNo), amount })
		.find({ org, spend: r.sum(amount) })
})

/** An organization's grants valid at an instant, each with what it has been debited. */
export const balanceAt = query(Platform)
	.rule((r) => {
		const { id, amount, valid } = v(CreditGrant, "creditGrant")
		return r
			.match(CreditGrant, { id, org: r.param("org", Id), amount, valid })
			.where(r.allen(valid, holdsPoint, r.param("now", CreditGrant.fields.valid)))
			.find({ id, amount, valid })
	})
	.attach(
		"debited",
		(g) =>
			query(Platform).rule((r) => {
				const { event, kind, amount } = v(CreditDebit, "creditDebit")
				return r
					.match(CreditDebit, { grant: g.id, event, kind, amount })
					.find({ total: r.sum(amount) })
			}),
		"array"
	)

/** An organization's grants expiring within a window. */
export const expiringGrants = query(Platform).rule((r) => {
	const { id, amount, valid } = v(CreditGrant, "creditGrant")
	return r
		.match(CreditGrant, { id, org: r.param("org", Id), amount, valid })
		.where(r.pointIn(Range.upper(valid, Instant), r.param("window", CreditGrant.fields.valid)))
		.find({ id, amount, valid })
})

/** A grant's burn-down: what it paid for per calendar day. */
export const burnDown = query(Platform).rule((r) => {
	const { event, kind, amount, during } = v(CreditDebit, "creditDebit")
	const { day, during: range } = v(Day, "day")
	return r
		.match(CreditDebit, { grant: r.param("grant", Id), event, kind, amount, during })
		.match(Day, { day, during: range })
		.where(r.pointIn(Range.lower(during, Instant), range))
		.find({ day, debited: r.sum(amount) })
})

/** A key's card: its workspace and state, its active ranges, and its revocation when it is revoked. */
export const keyCard = query(Platform)
	.rule((r) => {
		const { id, workspace, state } = v(ApiKey, "apiKey")
		return r
			.match(ApiKey, { id, workspace, state })
			.where(r.eq(id, r.param("key", Id)))
			.find({ id, workspace, state })
	})
	.attach(
		"active",
		(k) =>
			query(Platform).rule((r) => {
				const { during } = v(ApiKeyActive, "apiKeyActive")
				return r.match(ApiKeyActive, { key: k.id, during }).find({ during })
			}),
		"array"
	)
	.attach(
		"revocation",
		(k) =>
			query(Platform).rule((r) => {
				const { at } = v(Revocation, "revocation")
				return r.match(Revocation, { key: k.id, at }).find({ at })
			}),
		"array"
	)

/** A key's usage log, newest request first: what the console pages through. */
export const usageLog = query(Platform)
	.rule((r) => {
		const { id, model, provider, during } = v(UsageEvent, "usageEvent")
		return r
			.match(UsageEvent, { id, key: r.param("key", Id), model, provider, during })
			.find({ id, model, provider, during, start: Range.lower(during, Instant) })
	})
	.orderBy(["start", "desc"], ["id", "asc"])

/** A workspace's active keys with no request overlapping a window. */
const keysUsedIn = query(Platform).rule((r) => {
	const { key, during } = v(UsageEvent, "usageEvent")
	return r
		.match(UsageEvent, { key, during })
		.where(r.allen(during, ALLEN.intersects, r.param("window", UsageEvent.fields.during)))
		.find({ key })
})

export const idleKeys = query(Platform).rule((r) => {
	const { id } = v(ApiKey, "apiKey")
	return r
		.match(ApiKey, { id, workspace: r.param("workspace", Id), state: "active" })
		.where(
			r.not(keysUsedIn.bind({ window: r.param("window", UsageEvent.fields.during) }), { key: id })
		)
		.find({ key: id })
})

/** The daily rollup of a workspace over a window, each day with the live sum it must equal. */
export const rollupVersusLive = query(Billing)
	.rule((r) => {
		const { workspace, day, amount } = v(DailySpend, "dailySpend")
		const { during } = v(Day, "day")
		return r
			.match(DailySpend, { workspace, day, amount })
			.match(Day, { day, during })
			.where(
				r.eq(workspace, r.param("workspace", Id)),
				r.allen(during, insideOf, r.param("window", Day.fields.during))
			)
			.find({ workspace, day, rolled: amount })
	})
	.attach(
		"live",
		(d) =>
			query(Platform).rule((r) => {
				const { event, amount } = v(EventCharge, "eventCharge")
				const { during } = v(UsageEvent, "usageEvent")
				const { during: range } = v(Day, "day")
				return r
					.match(EventCharge, { event, workspace: d.workspace, amount })
					.match(UsageEvent, { id: event, during })
					.match(Day, { day: d.day, during: range })
					.where(r.pointIn(Range.lower(during, Instant), range))
					.find({ total: r.sum(amount) })
			}),
		"array"
	)

/** An organization's invoices, newest period first: what the billing page pages through. */
export const invoices = query(Platform)
	.rule((r) => {
		const { id, period, amount, state } = v(Invoice, "invoice")
		return r
			.match(Invoice, { id, org: r.param("org", Id), period, amount, state })
			.find({ id, period, amount, state, start: Range.lower(period, Instant) })
	})
	.orderBy(["start", "desc"], ["id", "asc"])

/** The invoice whose period holds an instant. */
export const invoiceAt = query(Platform).rule((r) => {
	const { id, period, amount, state } = v(Invoice, "invoice")
	return r
		.match(Invoice, { id, org: r.param("org", Id), period, amount, state })
		.where(r.allen(period, holdsPoint, r.param("now", Invoice.fields.period)))
		.find({ id, period, amount, state })
})

/** An organization's open invoices whose period ended by a cutoff. */
export const overdueInvoices = query(Platform).rule((r) => {
	const { id, period, amount } = v(Invoice, "invoice")
	return r
		.match(Invoice, { id, org: r.param("org", Id), period, amount, state: "open" })
		.where(r.le(Range.upper(period, Instant), r.param("cutoff", Instant)))
		.find({ id, period, amount })
})

/** An invoice with its lines, each line's detail by its source, its refunds, and its settlement by its state. */
export const invoicePreview = query(Platform)
	.rule((r) => {
		const { id, org, period, amount, state } = v(Invoice, "invoice")
		return r
			.match(Invoice, { id, org, period, amount, state })
			.where(r.eq(id, r.param("invoice", Id)))
			.find({ id, org, period, amount, state })
	})
	.attach(
		"lines",
		(i) =>
			query(Platform)
				.rule((r) => {
					const { id, source, amount } = v(InvoiceLine, "invoiceLine")
					return r
						.match(InvoiceLine, { id, invoice: i.id, source, amount })
						.find({ id, source, amount })
				})
				.attach(
					"usage",
					(l) =>
						query(Platform).rule((r) => {
							const { model, kind, tokens } = v(UsageLine, "usageLine")
							return r
								.match(UsageLine, { line: l.id, model, kind, tokens })
								.find({ model, kind, tokens })
						}),
					"array"
				)
				.attach(
					"plan",
					(l) =>
						query(Platform).rule((r) => {
							const { subscription } = v(PlanLine, "planLine")
							return r.match(PlanLine, { line: l.id, subscription }).find({ subscription })
						}),
					"array"
				),
		"array"
	)
	.attach(
		"refunds",
		(i) =>
			query(Platform).rule((r) => {
				const { id, amount, reason, at } = v(Refund, "refund")
				return r
					.match(Refund, { id, invoice: i.id, amount, reason, at })
					.find({ id, amount, reason, at })
			}),
		"array"
	)
	.attach(
		"payment",
		(i) =>
			query(Platform).rule((r) => {
				const { charge } = v(Payment, "payment")
				return r.match(Payment, { invoice: i.id, charge }).find({ charge })
			}),
		"array"
	)
	.attach(
		"dispute",
		(i) =>
			query(Platform).rule((r) => {
				const { at } = v(Dispute, "dispute")
				return r.match(Dispute, { invoice: i.id, at }).find({ at })
			}),
		"array"
	)

/**
 * What is left to refund on each paid invoice of an organization: charged, and refunded so far. The refund's id is
 * bound, so two refunds of one amount are two contributions: a set of (amount) alone would fold them into one.
 */
export const refundable = query(Platform)
	.rule((r) => {
		const { id, amount } = v(Invoice, "invoice")
		const { id: refund, amount: refunded } = v(Refund, "refund")
		return r
			.match(Invoice, { id, org: r.param("org", Id), amount, state: "paid" })
			.match(Refund, { id: refund, invoice: id, amount: refunded })
			.find({ invoice: id, amount, refunded: r.sum(refunded) })
	})
	.rule((r) => {
		const { id, amount } = v(Invoice, "invoice")
		return r
			.match(Invoice, { id, org: r.param("org", Id), amount, state: "paid" })
			.where(r.not(Refund, { invoice: id }))
			.find({ invoice: id, amount, refunded: Type.literal(numeric(1, 0), 0n) })
	})

/** An organization's refunds in a window, per reason. */
export const refundsByReason = query(Platform).rule((r) => {
	const { id, invoice, amount, reason, at } = v(Refund, "refund")
	return r
		.match(Invoice, { id: invoice, org: r.param("org", Id) })
		.match(Refund, { id, invoice, amount, reason, at })
		.where(r.pointIn(at, r.param("window", Invoice.fields.period)))
		.find({ reason, refunds: r.count(), refunded: r.sum(amount) })
})

/** The organizations refunded most. */
export const mostRefunded = query(Platform)
	.rule((r) => {
		const { id, invoice, amount } = v(Refund, "refund")
		const { org } = v(Invoice, "invoice")
		return r
			.match(Refund, { id, invoice, amount })
			.match(Invoice, { id: invoice, org })
			.find({ org, refunded: r.sum(amount) })
	})
	.orderBy(["refunded", "desc"], ["org", "asc"])
	.take("k")

/** A subscription's priced segments in force at an instant. */
export const segmentsAt = query(Platform).rule((r) => {
	const { during, monthlyPrice } = v(Segment, "segment")
	return r
		.match(Segment, { subscription: r.param("subscription", Id), during, monthlyPrice })
		.where(r.allen(during, holdsPoint, r.param("now", Segment.fields.during)))
		.find({ during, monthlyPrice })
})

/**
 * The segments an invoice's period touches for one of its organization's subscriptions, with the overlap's length and
 * the prorated charge: price times overlap over the period's length, rounded to the micro-dollar.
 */
export const prorationFor = query(Platform).rule((r) => {
	const { org, period } = v(Invoice, "invoice")
	const { id: subscription } = v(Subscription, "subscription")
	const { during, monthlyPrice } = v(Segment, "segment")
	const overlap = Num.sub(
		Logic.least(Type.base(Range.upper(during, Instant)), Type.base(Range.upper(period, Instant))),
		Logic.greatest(Type.base(Range.lower(during, Instant)), Type.base(Range.lower(period, Instant)))
	)
	return r
		.match(Invoice, { id: r.param("invoice", Id), org, period })
		.match(Subscription, { id: subscription, org })
		.match(Segment, { subscription, during, monthlyPrice })
		.where(r.allen(during, ALLEN.intersects, period))
		.find({
			subscription,
			during,
			overlap,
			prorated: Num.round(
				Logic.when(
					Num.nonzero(Type.cast(Type.base(Range.width(period, Instant)), numeric)),
					(width) =>
						Num.div(
							Num.mul(Type.cast(Type.base(monthlyPrice), numeric), Type.cast(overlap, numeric)),
							width
						),
					0n
				),
				0
			)
		})
})

/** Monthly recurring revenue of an organization's subscriptions at an instant. */
export const mrrAt = query(Platform).rule((r) => {
	const { id } = v(Subscription, "subscription")
	const { during, monthlyPrice } = v(Segment, "segment")
	return r
		.match(Subscription, { id, org: r.param("org", Id) })
		.match(Segment, { subscription: id, during, monthlyPrice })
		.where(r.allen(during, holdsPoint, r.param("now", Segment.fields.during)))
		.find({ mrr: r.sum(monthlyPrice) })
})

/**
 * Revenue an organization's plan allocations recognize in a calendar month: each allocation's amount prorated by its
 * overlap with the month.
 */
export const recognizedIn = query(Platform).rule((r) => {
	const { id: subscription } = v(Subscription, "subscription")
	const { line, during, amount } = v(Allocation, "allocation")
	const { during: month } = v(Month, "month")
	const overlap = Num.sub(
		Logic.least(Type.base(Range.upper(during, Instant)), Type.base(Range.upper(month, Instant))),
		Logic.greatest(Type.base(Range.lower(during, Instant)), Type.base(Range.lower(month, Instant)))
	)
	return r
		.match(Subscription, { id: subscription, org: r.param("org", Id) })
		.match(Month, { month: r.param("month", MonthNo), during: month })
		.match(Allocation, { line, subscription, during, amount })
		.where(r.allen(during, ALLEN.intersects, month))
		.find({
			line,
			during,
			recognized: Num.round(
				Logic.when(
					Num.nonzero(Type.cast(Type.base(Range.width(during, Instant)), numeric)),
					(width) =>
						Num.div(
							Num.mul(Type.cast(Type.base(amount), numeric), Type.cast(overlap, numeric)),
							width
						),
					0n
				),
				0
			)
		})
})

/** An invoice's plan lines with their allocations. */
export const allocationBreakdown = query(Platform)
	.rule((r) => {
		const { id, amount } = v(InvoiceLine, "invoiceLine")
		const { subscription } = v(PlanLine, "planLine")
		return r
			.match(InvoiceLine, { id, invoice: r.param("invoice", Id), source: "plan", amount })
			.match(PlanLine, { line: id, subscription })
			.find({ id, subscription, amount })
	})
	.attach(
		"allocations",
		(l) =>
			query(Platform).rule((r) => {
				const { during, amount } = v(Allocation, "allocation")
				return r.match(Allocation, { line: l.id, during, amount }).find({ during, amount })
			}),
		"array"
	)

/**
 * An open invoice paid by a charge: the state change and its payment in one ChangeSet, as the paid state's mirrors hold
 * at commit.
 */
export const payInvoice = ChangeSet.empty(Platform)
	.put(
		Invoice,
		query(Platform).rule((r) => {
			const { org, period, amount } = v(Invoice, "invoice")
			return r
				.match(Invoice, {
					id: r.param("invoice", Invoice.fields.id),
					org,
					period,
					amount,
					state: "open"
				})
				.find({
					id: r.param("invoice", Invoice.fields.id),
					org,
					period,
					amount,
					state: "paid"
				})
		})
	)
	.insert(
		Payment,
		query(Platform).rule((r) =>
			r.match(Invoice, { id: r.param("invoice", Invoice.fields.id), state: "open" }).find({
				invoice: r.param("invoice", Payment.fields.invoice),
				charge: r.param("charge", Payment.fields.charge)
			})
		)
	)

/** A paid invoice disputed: its payment gives way to the dispute. */
export const disputeInvoice = ChangeSet.empty(Platform)
	.put(
		Invoice,
		query(Platform).rule((r) => {
			const { org, period, amount } = v(Invoice, "invoice")
			return r
				.match(Invoice, {
					id: r.param("invoice", Invoice.fields.id),
					org,
					period,
					amount,
					state: "paid"
				})
				.find({
					id: r.param("invoice", Invoice.fields.id),
					org,
					period,
					amount,
					state: "disputed"
				})
		})
	)
	.delete(
		Payment,
		query(Platform).rule((r) => {
			const { charge } = v(Payment, "payment")
			return r
				.match(Payment, { invoice: r.param("invoice", Payment.fields.invoice), charge })
				.match(Invoice, { id: r.param("invoice", Invoice.fields.id), state: "paid" })
				.find({ invoice: r.param("invoice", Payment.fields.invoice), charge })
		})
	)
	.insert(
		Dispute,
		query(Platform).rule((r) =>
			r.match(Invoice, { id: r.param("invoice", Invoice.fields.id), state: "paid" }).find({
				invoice: r.param("invoice", Dispute.fields.invoice),
				at: r.param("at", Dispute.fields.at)
			})
		)
	)

/** An open invoice voided. */
export const voidInvoice = ChangeSet.empty(Platform)
	.put(
		Invoice,
		query(Platform).rule((r) => {
			const { org, period, amount } = v(Invoice, "invoice")
			return r
				.match(Invoice, {
					id: r.param("invoice", Invoice.fields.id),
					org,
					period,
					amount,
					state: "open"
				})
				.find({
					id: r.param("invoice", Invoice.fields.id),
					org,
					period,
					amount,
					state: "void"
				})
		})
	)
	.insert(
		Voiding,
		query(Platform).rule((r) =>
			r.match(Invoice, { id: r.param("invoice", Invoice.fields.id), state: "open" }).find({
				invoice: r.param("invoice", Voiding.fields.invoice),
				at: r.param("at", Voiding.fields.at)
			})
		)
	)

/**
 * An active key revoked at an instant: its state and revocation by query members over the parameters `key` and `at`,
 * and its active range cut at the instant, which the application read from the key's card, the range deleted and its cut
 * inserted as each call's facts (revokeFacts). Usage after the cut is then outside every active range.
 */
const revokeKey = ChangeSet.empty(Platform)
	.put(
		ApiKey,
		query(Platform).rule((r) => {
			const { workspace } = v(ApiKey, "apiKey")
			return r
				.match(ApiKey, { id: r.param("key", ApiKey.fields.id), workspace, state: "active" })
				.find({ id: r.param("key", ApiKey.fields.id), workspace, state: "revoked" })
		})
	)
	.insert(
		Revocation,
		query(Platform).rule((r) =>
			r.match(ApiKey, { id: r.param("key", ApiKey.fields.id), state: "active" }).find({
				key: r.param("key", Revocation.fields.key),
				at: r.param("at", Revocation.fields.at)
			})
		)
	)
	.delete(ApiKeyActive, [])
	.insert(ApiKeyActive, [])

/** The facts of a key's revocation at `at`: its active range deleted, and the range's part before `at` inserted. */
export const revokeFacts = (
	key: IdValue,
	at: Infer<typeof Instant>,
	active: Range<Infer<typeof Instant>>
) => ({
	delete: { ApiKeyActive: [{ key, during: active }] },
	insert: {
		ApiKeyActive: active.start < at ? [{ key, during: { start: active.start, end: at } }] : []
	}
})

/**
 * One usage event as the application records it: the event, its charge per kind with the part credits paid, its total
 * against its workspace's month, the provider's cost, and its debits per grant and kind, in one ChangeSet. Each is the
 * row its caller writes: a charge, a total and a debit are members of counted families, inserted directly, their
 * group keys naming their owners, and grizzle draws the counts and sums.
 */
export interface UsageRecord {
	readonly event: Addition<typeof UsageEvent>
	readonly charges: ReadonlyArray<Addition<typeof UsageCharge>>
	readonly total: Addition<typeof EventCharge>
	readonly cost: Addition<typeof ProviderCost>
	readonly debits: ReadonlyArray<Addition<typeof CreditDebit>>
}

/** A usage record's insert, each call's facts one record's (usageFacts). */
const recordUsage = ChangeSet.empty(Platform)
	.insert(UsageEvent, [])
	.insert(UsageCharge, [])
	.insert(EventCharge, [])
	.insert(ProviderCost, [])
	.insert(CreditDebit, [])

/** The facts of one usage record (recordUsage): its event, charges, total, cost and debits, each inserted. */
export const usageFacts = (u: UsageRecord) => ({
	insert: {
		UsageEvent: [u.event],
		UsageCharge: u.charges,
		EventCharge: [u.total],
		ProviderCost: [u.cost],
		CreditDebit: u.debits
	}
})

/**
 * A workspace's caps for months, set or changed in place, each call's facts: an owner's put leaves its family as it
 * is.
 */
const setCap = ChangeSet.empty(Platform).put(WorkspaceLimit, [])

/** The caps setCaps puts: a workspace limit as its caller writes it. */
const capsGiven = {
	workspace: WorkspaceLimit.fields.workspace,
	month: WorkspaceLimit.fields.month,
	cap: WorkspaceLimit.fields.cap
} as const

/**
 * A workspace's caps for the months given, read from a relation parameter: each given month's cap set, or the month
 * added, and every other month left as it is. The platform removes no month's cap: WorkspaceLimit owns its month's
 * charges and is no family's member, so a delete of it removes each month whole with every row nested under it
 * (docs/schema.md "Families", a group is deleted whole, through its owner), the charges' debits among them, and a debit is a
 * member of its grant's family too, which no such delete removes. grizzle refuses that delete when the ChangeSet
 * compiles, since it would leave the grant's group partial.
 */
export const setCaps = ChangeSet.empty(Platform).put(
	WorkspaceLimit,
	query(Platform).rule((r) => {
		const { workspace, month, cap } = v(WorkspaceLimit, "workspaceLimit")
		return r
			.match(r.relation("caps", capsGiven), { workspace, month, cap })
			.find({ workspace, month, cap })
	})
)

/**
 * A rate change at an instant: the card in force is split there, its first part keeping its tiers and the new card
 * taking the new ones from the instant on.
 */
export interface RateChange {
	readonly retired: {
		readonly card: Fact<typeof RateCard>
		readonly tiers: ReadonlyArray<Fact<typeof RateTier>>
	}
	readonly cards: ReadonlyArray<Fact<typeof RateCard>>
	readonly tiers: ReadonlyArray<Fact<typeof RateTier>>
}

/** A rate change's write, each call's facts one change's (rateChangeFacts). */
const changeRate = ChangeSet.empty(Platform)
	.delete(RateTier, [])
	.delete(RateCard, [])
	.insert(RateCard, [])
	.insert(RateTier, [])

/** The facts of a rate change (changeRate): the retired card and its tiers deleted, the new cards and tiers inserted. */
export const rateChangeFacts = (c: RateChange) => ({
	delete: { RateTier: c.retired.tiers, RateCard: [c.retired.card] },
	insert: { RateCard: c.cards, RateTier: c.tiers }
})

/**
 * A month closed for an organization: its invoice, the usage lines with their details, and the Team plan lines with
 * their allocations, each the row its caller writes.
 */
export interface MonthClose {
	readonly invoice: Addition<typeof Invoice>
	readonly lines: ReadonlyArray<Addition<typeof InvoiceLine>>
	readonly usage: ReadonlyArray<Addition<typeof UsageLine>>
	readonly plans: ReadonlyArray<Addition<typeof PlanLine>>
	readonly allocations: ReadonlyArray<Addition<typeof Allocation>>
}

/** Refunds of invoices, each call's facts: members of each invoice's counted family of refunds, inserted directly. */
const refund = ChangeSet.empty(Platform).insert(Refund, [])

/** The workload the platform's migrations are generated with: every read, and the writes whose query members read. */
const platformPrograms = {
	eventCost,
	quote,
	ratesAt,
	rateHistory,
	repricedInMonth,
	spendByDay,
	spendByMonth,
	workspaceMonth,
	nearCap,
	topModels,
	topProviders,
	marginByProvider,
	consolidatedSpend,
	balanceAt,
	expiringGrants,
	burnDown,
	keyCard,
	usageLog,
	idleKeys,
	rollupVersusLive,
	invoices,
	invoiceAt,
	overdueInvoices,
	invoicePreview,
	refundable,
	refundsByReason,
	mostRefunded,
	segmentsAt,
	prorationFor,
	mrrAt,
	recognizedIn,
	allocationBreakdown,
	payInvoice,
	disputeInvoice,
	voidInvoice,
	setCaps
} as const
export const platformWorkload = workload(Billing, platformPrograms)

/**
 * The platform's writes a served workload holds: the workload's own, and those whose array members take each call's
 * facts by op and relation, a usage record (usageFacts), a rate change (rateChangeFacts), caps, refunds, a key's
 * revocation (revokeFacts), a grant put, a rate card added, a subscription's segments replaced and an invoice put.
 */
export const platformWrites = {
	payInvoice,
	disputeInvoice,
	voidInvoice,
	setCaps,
	recordUsage,
	changeRate,
	setCap,
	refund,
	revokeKey,
	putGrant: ChangeSet.empty(Platform).put(CreditGrant, []),
	addRateCard: ChangeSet.empty(Platform).insert(RateCard, []),
	resegment: ChangeSet.empty(Platform).delete(Segment, []).insert(Segment, []),
	putInvoice: ChangeSet.empty(Platform).put(Invoice, [])
} as const

/** A platform's facts inserted in one ChangeSet, each call's facts under `insert` by relation. */
const load = ChangeSet.empty(Platform)
	.insert(Month, [])
	.insert(Day, [])
	.insert(Org, [])
	.insert(ParentOrg, [])
	.insert(Workspace, [])
	.insert(WorkspaceLimit, [])
	.insert(ApiKey, [])
	.insert(Revocation, [])
	.insert(ApiKeyActive, [])
	.insert(Provider, [])
	.insert(Model, [])
	.insert(Route, [])
	.insert(ProviderPrice, [])
	.insert(RateCard, [])
	.insert(RateTier, [])
	.insert(CreditGrant, [])
	.insert(Subscription, [])
	.insert(Segment, [])
	.insert(UsageEvent, [])
	.insert(EventCharge, [])
	.insert(UsageCharge, [])
	.insert(ProviderCost, [])
	.insert(CreditDebit, [])
	.insert(Invoice, [])
	.insert(InvoiceLine, [])
	.insert(UsageLine, [])
	.insert(PlanLine, [])
	.insert(Allocation, [])
	.insert(Payment, [])
	.insert(Voiding, [])
	.insert(Dispute, [])
	.insert(Refund, [])

/**
 * The billing role's served workload (platformAt): every read, invoices paged; the load of a platform's facts; and
 * the platform's writes.
 */
const billingPrograms = {
	...platformPrograms,
	invoices: paged(invoices),
	load,
	...platformWrites
} as const

/** The billing role's served programs, by name: what a Db of the role runs as `db.workload.<name>`. */
export type BillingPrograms = typeof billingPrograms
