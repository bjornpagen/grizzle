import * as g from "@bjornpagen/grizzle/schema"

const Accounts = g.lockGroup("Accounts", { account: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Account = g.mutable(
	Accounts,
	"Account",
	{
		account: g.int8,
		limit: g.int8,
		lines: g.accumulated(g.natural, g.Monoid.count),
		total: g.accumulated(g.int8, g.Monoid.sum)
	},
	(r) => [r.account]
)
const Line = g.relation("Line", { id: g.int8, account: g.int8, amount: g.int8 }, (l) => [l.id])
const postings = g.counted(
	"postings",
	g.hidden,
	g.on(Line, (l) => [l.account]),
	g.slots(Account, (a) => a.lines)
)
const total = g.fold(
	"total",
	g.hidden,
	postings,
	g.Monoid.sum,
	(l) => g.valueStep(l.amount, g.notRunning),
	(a) => a.total
)
export const Balances = g.schema("Balances", [Account, Line], [Accounts, postings, total])

export const setLimits = g.updateProgram(
	"setLimits",
	Balances,
	g.call,
	g
		.transition(Balances)
		.params({ accounts: g.tuplesOf(Account) })
		.changes((u, p) => [u.put(Account, p.accounts)]),
	[],
	[],
	() => []
)
export const post = g.updateProgram(
	"post",
	Balances,
	g.call,
	g
		.transition(Balances)
		.params({ lines: g.tuplesOf(Line) })
		.changes((u, p) => [u.insert(Line, p.lines)]),
	[],
	[],
	() => []
)
export const writer = g.principal(
	"writer",
	Balances,
	[],
	[],
	[setLimits, post],
	[],
	[],
	[g.policy(Account, g.allTuples), g.policy(Line, g.allTuples)],
	[],
	[]
)
export const accountsuser = g.loginRole("accountsuser", Balances, [writer], 4, 10000)
