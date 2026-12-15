<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Deadline, QueryDb, principal, read, write } from "@bjornpagen/grizzle-run"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	Deadline,
	json,
	QueryDb,
	principal,
	probeCache,
	read,
	readAtSnapshot,
	write
} from "@bjornpagen/grizzle-run"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type {
	Encoded,
	Login,
	Read,
	Role,
	Statement,
	ViolatingRows,
	Write,
	WriteError
} from "@bjornpagen/grizzle-run"
/**
 * What protocol.test.ts reads: a hand-written login and programs in the generated module's form (docs/generated-module.md
 * "Program data"), a fake pg connection whose every reply a drawing scripts, the drawings, and the model of
 * the outcome the contract's "Errors" table states for each.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { constant, element, type Gen, weighted } from "@bjornpagen/testing/gen"
=======
import { element, type Gen } from "@bjornpagen/testing/gen"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { element, type Gen } from "@bjornpagen/testing/gen"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { element, type Gen } from "@bjornpagen/testing/gen"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { element, type Gen } from "@bjornpagen/testing/gen"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	Array as Arr,
	Cause,
	Clock,
	Duration,
	Effect,
	Exit,
	Fiber,
	Option,
	String as Str
} from "effect"
import { TestClock } from "effect/testing"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { type Answer, StatementFailed } from "#run/pg.ts"
=======
import { type Answer, type BackendKey, failureOf, StatementFailed } from "#run/pg.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { type Answer, type BackendKey, failureOf, StatementFailed } from "#run/pg.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { type Answer, type BackendKey, failureOf, StatementFailed } from "#run/pg.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { type Answer, type BackendKey, failureOf, StatementFailed } from "#run/pg.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type { Lease, Session } from "#run/session.ts"

const statement = (name: string, text: string, advice: string): Statement => ({
	name,
	text,
	advice,
	params: ["text"],
	columns: [{ name: "v", type: "text" }]
})

const encodedOf = <A>(value: A): Encoded<A> => ({ tag: "Encoded", value })

/** The fixture's role: claims `{ sub }`, run as `r_author`. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const author: Role<"author", { readonly sub: string }> = {
=======
const author: Role<"web", "author", { readonly sub: string }> = {
	login: "web",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	name: "author",
	dbRole: "r_author",
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const author: Role<"web", "author", { readonly sub: string }> = {
	login: "web",
	name: "author",
	dbRole: "r_author",
	admission: { tag: "AllOpen", open: [] },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	claims: () => encodedOf({ sub: "user_1" }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

/** The fixture's login, every statement named as the compiler names them. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const login: Login<"web", { readonly author: typeof author }> = {
	name: "web",
	bindingFormatVersion: 1,
	fingerprint: "f_1",
	contractId: "c_1",
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const login: Login<"web", { readonly author: typeof author }> = {
	name: "web",
	bindingFormatVersion: 1,
	fingerprint: "f_1",
	contractId: "c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	connections: 2,
	loadConnections: 1,
	slaMillis: 20,
	fence: {
		sqlstate: "GZ001",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		constraint: "grizzle_fence",
		diagnose: statement("s_diagnose", "SELECT diagnose($1)", "")
	},
	domains: [{ constraint: "ItemId_check", domain: "ItemId" }],
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		constraint: "grizzle__fence",
		diagnose: statement("s_diagnose", "SELECT diagnose($1)", "")
	},
	domains: [{ schema: "qti", domain: "ItemId", constraint: "ItemId_check" }],
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	prologue: statement("s_prologue", "SELECT prologue($1, $2, $3, $4, $5)", ""),
	cacheProbe: {
		read: statement("s_probe_read", "SELECT n FROM probe", ""),
		bump: statement("s_probe_bump", "SELECT bump()", "")
	},
	handshake: statement("s_handshake", "SELECT handshake()", ""),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	lease: {
		statement: statement("s_lease", "SELECT lease_binding($1, $2)", ""),
		ttlMillis: 3_600_000
	},
=======
	lease: statement("s_lease", "SELECT lease_binding($1, $2)", ""),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	lease: statement("s_lease", "SELECT lease_binding($1, $2)", ""),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	lease: statement("s_lease", "SELECT lease_binding($1, $2)", ""),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	lease: statement("s_lease", "SELECT lease_binding($1, $2)", ""),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	verifier: {
		lockKey: "42",
		record: statement("s_record", "SELECT record_plan_verdict($1, $2, $3, $4)", ""),
		cases: []
	},
	roles: { author }
}

/** A read of one text column, many rows, advised. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const titles: Read<{ readonly standard: string }, ReadonlyArray<string>, "author"> = {
	tag: "Read",
	name: "titles",
	roles: ["author"],
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const titles: Read<{ readonly standard: string }, ReadonlyArray<string>, "web", "author"> = {
	tag: "Read",
	name: "titles",
	logins: ["web"],
	roles: ["author"],
	patterns: [{ constraint: "pattern standard", path: ["standard"] }],
	gate: { tag: "Ungated" },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	prepared: {
		statement: statement(
			"s_titles",
			'SELECT title FROM items WHERE standard = $1::"qti"."StandardId"',
			"INDEX_SCAN(i items_standard)"
		),
		encode: (i) => encodedOf([i.standard])
	},
	cardinality: "Many",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	decode: (rows) => Arr.map(rows, (cells) => cells[0] ?? "")
}

/** A write whose function can be refused for `Alignment.key` (a Detail violating) or `Alignment.item` (a Read violating). */
const align: Write<
	{ readonly item: string },
	string,
	"Alignment.key" | "Alignment.item",
	"author"
> = {
	tag: "Write",
	name: "align",
	roles: ["author"],
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	children: [],
	decode: (level) => Arr.map(level.rows, (cells) => cells[0] ?? "")
}

/** Each refusal's violating key: the item it names, typed by its constraint's key column. */
type AlignKeys = {
	readonly "Alignment.key": { readonly item: string }
	readonly "Alignment.item": { readonly item: string }
}

const itemJson = (key: { readonly item: string }) => json.object([["item", json.of.text(key.item)]])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** A write whose function can be refused for `Alignment.key` (a Detail violating) or `Alignment.item` (a Read violating). */
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A write whose function can be refused for `Alignment.key` (a Detail violating) or `Alignment.item` (a Read violating),
 * and whose one expected conflict, a unique violation of `alignment_turn`, answers `busy`.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const align: Write<{ readonly item: string }, string, AlignKeys, "web", "author"> = {
	tag: "Write",
	name: "align",
	logins: ["web"],
	roles: ["author"],
	patterns: [{ constraint: "pattern item", path: ["item"] }],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	calls: {
		author: {
			statement: statement("s_align", "SELECT * FROM w_align($1)", ""),
			encode: (i) => encodedOf([i.item])
		}
	},
	outcome: (rows) => rows[0]?.[0] ?? "",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	footprint: { fixed: 4, perRow: [] },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	expected: [{ constraint: "alignment_turn", answer: "busy" }],
	footprint: { fixed: 4, perRow: [] },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	expected: [{ constraint: "alignment_turn", answer: "busy" }],
	footprint: { fixed: 4, perRow: [] },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	expected: [{ constraint: "alignment_turn", answer: "busy" }],
	footprint: { fixed: 4, perRow: [] },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	refusals: [
		{
			sqlstate: "23505",
			constraint: "alignment_pkey",
			id: "Alignment.key",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			violating: { tag: "Detail", decode: (detail) => [detail] }
=======
			violating: { tag: "Detail", decode: (detail) => [{ item: detail }] },
			keyJson: itemJson
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			violating: { tag: "Detail", decode: (detail) => [{ item: detail }] },
			keyJson: itemJson
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			violating: { tag: "Detail", decode: (detail) => [{ item: detail }] },
			keyJson: itemJson
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			violating: { tag: "Detail", decode: (detail) => [{ item: detail }] },
			keyJson: itemJson
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		},
		{
			sqlstate: "23503",
			constraint: "alignment_item_fkey",
			id: "Alignment.item",
			violating: {
				tag: "Read",
				prepared: {
					statement: statement("s_violating", "SELECT item FROM alignment WHERE item = $1", ""),
					encode: (i) => encodedOf([i.item])
				},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				decode: (cells) => cells[0] ?? ""
			}
=======
				decode: (cells) => ({ item: cells[0] ?? "" })
			},
			keyJson: itemJson
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				decode: (cells) => ({ item: cells[0] ?? "" })
			},
			keyJson: itemJson
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				decode: (cells) => ({ item: cells[0] ?? "" })
			},
			keyJson: itemJson
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				decode: (cells) => ({ item: cells[0] ?? "" })
			},
			keyJson: itemJson
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	]
}

/** How the fake server answers one message. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
type Reply =
=======
export type Reply =
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export type Reply =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export type Reply =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export type Reply =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| {
			readonly tag: "Ok"
			readonly command: string
			readonly rows: ReadonlyArray<ReadonlyArray<string>>
	  }
	| {
			readonly tag: "Server"
			readonly code: string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
			readonly schema: string
			readonly dataType: string
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			readonly schema: string
			readonly dataType: string
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			readonly schema: string
			readonly dataType: string
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			readonly schema: string
			readonly dataType: string
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly constraint: string
			readonly detail: string
			readonly fatal: boolean
	  }
	| { readonly tag: "Lost" }
	| { readonly tag: "Silent" }

/** One message the runtime sent: its statement's name (`""` for an unnamed one) or its utility text. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
type Sent = { readonly name: string; readonly text: string }

const text = (s: string): string => s

/** The handshake's row: modes Off and Off, PostgreSQL 19, generic plans, JIT off, GEQO at 12, collapse limits 8. */
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export type Sent = { readonly name: string; readonly text: string }

const text = (s: string): string => s

/**
 * The handshake's row: modes Off and Off, PostgreSQL 19, generic plans, JIT off, GEQO at 12, collapse limits 8, and a
 * transaction's share of the lock table, 64 entries.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const handshakeRow: ReadonlyArray<string> = [
	"Off",
	"Off",
	"190000",
	"force_generic_plan",
	"f",
	"t",
	"12",
	"8",
	"8",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	""
]

/** The default reply: each statement's ordinary answer. */
const ordinary = (sent: Sent): Reply => {
	switch (sent.name) {
		case "s_handshake":
			return { tag: "Ok", command: "SELECT", rows: [handshakeRow] }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"",
	"64"
]

/** The default reply: each statement's ordinary answer. */
export const ordinary = (sent: Sent): Reply => {
	switch (sent.name) {
		case "s_handshake":
			return { tag: "Ok", command: "SELECT", rows: [handshakeRow] }
		case "s_lease":
			return { tag: "Ok", command: "SELECT", rows: [[text("t")]] }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "s_titles":
			return { tag: "Ok", command: "SELECT", rows: [[text("a")], [text("b")]] }
		case "s_align":
			return { tag: "Ok", command: "SELECT", rows: [[text("aligned")]] }
		case "s_diagnose":
			return { tag: "Ok", command: "SELECT", rows: [[text("Migrated")]] }
		case "s_violating":
			return { tag: "Ok", command: "SELECT", rows: [] }
		case "":
			return {
				tag: "Ok",
				command:
					sent.text === "COMMIT"
						? "COMMIT"
						: Str.startsWith("BEGIN")(sent.text)
							? "BEGIN"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							: "SELECT",
=======
							: Str.startsWith("LOCK TABLE")(sent.text)
								? "LOCK"
								: "SELECT",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							: Str.startsWith("LOCK TABLE")(sent.text)
								? "LOCK"
								: "SELECT",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							: Str.startsWith("LOCK TABLE")(sent.text)
								? "LOCK"
								: "SELECT",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							: Str.startsWith("LOCK TABLE")(sent.text)
								? "LOCK"
								: "SELECT",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				rows: []
			}
		default:
			return { tag: "Ok", command: "SELECT", rows: [[text("")]] }
	}
}

const promised = (reply: Reply): Promise<Answer> => {
	switch (reply.tag) {
		case "Ok":
			return Promise.resolve({ command: reply.command, rows: reply.rows })
		case "Server":
			return Promise.reject(
				new StatementFailed({
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					failure: {
						tag: "Server",
						code: reply.code,
						constraint: reply.constraint,
						detail: reply.detail,
						message: reply.code,
						fatal: reply.fatal
					}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					failure: failureOf(
						Object.assign(new Error(reply.code), {
							code: reply.code,
							schema: reply.schema,
							dataType: reply.dataType,
							constraint: reply.constraint,
							detail: reply.detail,
							severity: reply.fatal ? "FATAL" : "ERROR"
						})
					)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				})
			)
		case "Lost":
			return Promise.reject(
				new StatementFailed({ failure: { tag: "Lost", message: "connection lost" } })
			)
		case "Silent":
			return Effect.runPromise(Effect.never)
	}
}

/**
 * What a scripted run recorded: every message sent, each silent reply handed out, each release, each cancellation,
 * each background task.
 */
interface Trace {
	readonly sent: Array<Sent>
	readonly silences: Array<Sent>
	readonly releases: Array<"clean" | "destroy">
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly cancels: Array<number>
=======
	readonly cancels: Array<BackendKey>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	readonly cancels: Array<BackendKey>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly cancels: Array<BackendKey>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly cancels: Array<BackendKey>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly background: Array<string>
}

/** A Session over a fake transport whose server answers by `script`. */
const scripted = (script: (sent: Sent) => Reply, record: Trace): Session => {
	const answer = (sent: Sent): Promise<Answer> => {
		record.sent.push(sent)
		const reply = script(sent)
		if (reply.tag === "Silent") {
			record.silences.push(sent)
		}
		return promised(reply)
	}
	const lease: Lease = {
		connection: {
			statement: (name, t) => answer({ name, text: t }),
			utility: (t) => answer({ name: "", text: t }),
			copyIn: () => Effect.void,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			backend: 7
=======
			key: { pid: 7, secret: 11 }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			key: { pid: 7, secret: 11 }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			key: { pid: 7, secret: 11 }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			key: { pid: 7, secret: 11 }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		},
		release: (how) => Effect.sync(() => record.releases.push(how))
	}
	return {
		login,
		transport: {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			mode: { tag: "Direct", cancel: (backend) => Effect.sync(() => record.cancels.push(backend)) },
=======
			mode: { tag: "Direct", cancel: (key) => Effect.sync(() => record.cancels.push(key)) },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			mode: { tag: "Direct", cancel: (key) => Effect.sync(() => record.cancels.push(key)) },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			mode: { tag: "Direct", cancel: (key) => Effect.sync(() => record.cancels.push(key)) },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			mode: { tag: "Direct", cancel: (key) => Effect.sync(() => record.cancels.push(key)) },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			acquire: Effect.succeed(lease),
			background: () => Effect.sync(() => record.background.push("task")),
			deploymentId: "d_1"
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		state: { facts: { tag: "Unknown" }, leaseRenewedAt: Number.MAX_SAFE_INTEGER }
=======
		state: { facts: { tag: "Unknown" } }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		state: { facts: { tag: "Unknown" } }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		state: { facts: { tag: "Unknown" } }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		state: { facts: { tag: "Unknown" } }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
}

/** The call a case makes. */
type Call = "read" | "write"

/** The outcome a scenario must end in: a value, or an error's tag and the one field that tells it apart. */
type Outcome =
	| { readonly tag: "Value"; readonly value: unknown }
	| { readonly tag: "Error"; readonly error: string; readonly detail: string }

/**
 * Runs `call` under a fresh record against `script`, with a deadline of `deadlineMillis`, on a test clock: time stands
 * still until a silent reply is handed out, so no case's outcome depends on how fast its worker ran, and then moves on
 * past the deadline and the grace after it until the call ends.
 */
export const runScripted = (
	call: Call,
	script: (sent: Sent) => Reply,
	deadlineMillis: number
): Effect.Effect<{ readonly outcome: Outcome; readonly record: Trace }> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const session = scripted(script, record)
		const who = principal(author, { sub: "user_1" })
		const effect: Effect.Effect<
			unknown,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			WriteError<"Alignment.key" | "Alignment.item">,
			QueryDb | Deadline
=======
			WriteError<AlignKeys>,
			QueryDb<"web"> | Deadline
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			WriteError<AlignKeys>,
			QueryDb<"web"> | Deadline
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			WriteError<AlignKeys>,
			QueryDb<"web"> | Deadline
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			WriteError<AlignKeys>,
			QueryDb<"web"> | Deadline
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		> = call === "read"
			? read(titles, { standard: "S.1" }, who)
			: write(align, { item: "i_1" }, who)
		const fiber = yield* effect.pipe(
			Deadline.within(Duration.millis(deadlineMillis)),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			Effect.provideService(QueryDb, session),
=======
			Effect.provideService(QueryDb.of("web"), session),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			Effect.provideService(QueryDb.of("web"), session),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			Effect.provideService(QueryDb.of("web"), session),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			Effect.provideService(QueryDb.of("web"), session),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			Effect.forkChild
		)
		while (fiber.pollUnsafe() === undefined) {
			yield* record.silences.length > 0
				? TestClock.adjust(Duration.millis(deadlineMillis))
				: Effect.yieldNow
		}
		const exit = yield* Fiber.await(fiber)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const outcome: Outcome = Exit.match(exit, {
			onSuccess: (value): Outcome => ({ tag: "Value", value }),
			onFailure: (cause): Outcome =>
				cause.pipe(
					Cause.findErrorOption,
					Option.match({
						onNone: (): Outcome => ({ tag: "Error", error: "Defect", detail: String(cause) }),
						onSome: (error): Outcome => ({
							tag: "Error",
							error: error._tag,
							detail: detailOf(error)
						})
					})
				)
		})
		return { outcome, record }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

const violatingText = (violating: ViolatingRows): string =>
	violating.tag === "Confirmed" ? `Confirmed ${Arr.join(violating.keys, ",")}` : "ConcurrentChange"

const detailOf = (error: WriteError<"Alignment.key" | "Alignment.item">): string => {
	switch (error._tag) {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const outcome = outcomeOfExit(exit)
		return { outcome, record }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** The leader's and the follower's ends, and whether the follower ended while the leader still waited. */
interface SharedRun {
	readonly leader: Outcome
	readonly follower: Outcome
	readonly followerFirst: boolean
	readonly followerSent: number
}

/** A call's outcome, as the runs read it. */
const outcomeOfExit = (exit: Exit.Exit<unknown, WriteError<AlignKeys>>): Outcome =>
	Exit.match(exit, {
		onSuccess: (value): Outcome => ({ tag: "Value", value }),
		onFailure: (cause): Outcome =>
			cause.pipe(
				Cause.findErrorOption,
				Option.match({
					onNone: (): Outcome => ({ tag: "Error", error: "Defect", detail: String(cause) }),
					onSome: (error): Outcome => ({
						tag: "Error",
						error: error._tag,
						detail: detailOf(error)
					})
				})
			)
	})

/**
 * Two reads on one cold session whose handshake the server never answers: the leader, of `leaderMillis`, sends the
 * handshake; the follower, of `followerMillis` (shorter), joins it while it is pending. The test clock moves to the
 * follower's deadline, then on until the leader ends.
 */
export const runShared = (leaderMillis: number, followerMillis: number): Effect.Effect<SharedRun> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const session = scripted(
			(sent) => (sent.name === "s_handshake" ? { tag: "Silent" } : ordinary(sent)),
			record
		)
		const who = principal(author, { sub: "user_1" })
		const call = (millis: number) =>
			read(titles, { standard: "S.1" }, who).pipe(
				Deadline.within(Duration.millis(millis)),
				Effect.provideService(QueryDb.of("web"), session),
				Effect.exit,
				Effect.forkChild
			)
		const leader = yield* call(leaderMillis)
		while (record.silences.length === 0) {
			yield* Effect.yieldNow
		}
		const sentBefore = record.sent.length
		const follower = yield* call(followerMillis)
		yield* TestClock.adjust(Duration.millis(followerMillis))
		while (follower.pollUnsafe() === undefined && leader.pollUnsafe() === undefined) {
			yield* TestClock.adjust(Duration.millis(1))
		}
		const followerFirst = follower.pollUnsafe() !== undefined && leader.pollUnsafe() === undefined
		const followerSent = record.sent.length - sentBefore
		while (leader.pollUnsafe() === undefined || follower.pollUnsafe() === undefined) {
			yield* TestClock.adjust(Duration.millis(leaderMillis))
		}
		const leaderExit = yield* Fiber.join(leader)
		const followerExit = yield* Fiber.join(follower)
		return {
			leader: outcomeOfExit(leaderExit),
			follower: outcomeOfExit(followerExit),
			followerFirst,
			followerSent
		}
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** A read at its snapshot's run: its outcome, the snapshot it answered, and every message it sent. */
interface SnapshotRun {
	readonly outcome: Outcome
	readonly snapshot: string
	readonly sent: ReadonlyArray<Sent>
}

/** The snapshot text the scripted server answers `pg_current_snapshot()` with. */
export const scriptedSnapshot = "1000:1004:1001,1003"

/**
 * Runs `titles` at its snapshot on a warm session against the ordinary server, which answers the snapshot's read with
 * `scriptedSnapshot`.
 */
export const runSnapshotRead: Effect.Effect<SnapshotRun> = Effect.gen(function* () {
	const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
	const session = scripted(
		(sent) =>
			sent.name === "" && Str.startsWith("SELECT pg_catalog.pg_current_snapshot()")(sent.text)
				? { tag: "Ok", command: "SELECT", rows: [[scriptedSnapshot]] }
				: ordinary(sent),
		record
	)
	const who = principal(author, { sub: "user_1" })
	const exit = yield* readAtSnapshot(titles, { standard: "S.1" }, who).pipe(
		Deadline.within(Duration.millis(deadlineMillis)),
		Effect.provideService(QueryDb.of("web"), session),
		Effect.exit
	)
	return {
		outcome: outcomeOfExit(exit.pipe(Exit.map((r) => r.out))),
		snapshot: Exit.match(exit, { onSuccess: (r) => r.snapshot, onFailure: () => "" }),
		sent: record.sent
	}
}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

const violatingText = (violating: ViolatingRows<{ readonly item: string }>): string =>
	violating.tag === "Confirmed"
		? `Confirmed ${Arr.join(
				Arr.map(violating.rows, (row) => row.key.item),
				","
			)}`
		: "ConcurrentChange"

const detailOf = (error: WriteError<AlignKeys>): string => {
	switch (error._tag) {
		case "NotPermitted":
			return error._tag
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "Stale":
			return error.reason
		case "Unavailable":
			return error.phase
		case "CommitUnknown":
			return error.phase
		case "DomainRefused":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			return error.domain
=======
			return `${error.schema}.${error.domain}`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			return `${error.schema}.${error.domain}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			return `${error.schema}.${error.domain}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			return `${error.schema}.${error.domain}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "Refused":
			return `${error.constraint} ${violatingText(error.violating)}`
		case "InputRefused":
			return Arr.join(error.fault.path, ".")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "OverShare":
			return `${error.taking} of ${error.share}`
		case "EngineFault":
			return error.sqlstate
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
}

/** A reply the generator draws for one message of the call's pipeline: its ordinary answer, or a failure. */
type Drawn = { readonly tag: "Ordinary" } | Reply

const failing: ReadonlyArray<Drawn> & Readonly<{ 0: Drawn }> = [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	{ tag: "Server", code: "23505", constraint: "alignment_pkey", detail: "i_1", fatal: false },
	{ tag: "Server", code: "23503", constraint: "alignment_item_fkey", detail: "", fatal: false },
	{ tag: "Server", code: "23514", constraint: "ItemId_check", detail: "", fatal: false },
	{ tag: "Server", code: "23514", constraint: "some_table_check", detail: "", fatal: false },
	{ tag: "Server", code: "GZ001", constraint: "grizzle_fence", detail: "", fatal: false },
	{ tag: "Server", code: "42883", constraint: "", detail: "", fatal: false },
	{ tag: "Server", code: "57014", constraint: "", detail: "", fatal: false },
	{ tag: "Server", code: "25P04", constraint: "", detail: "", fatal: true },
	{ tag: "Server", code: "57P01", constraint: "", detail: "", fatal: true },
	{ tag: "Server", code: "42501", constraint: "", detail: "", fatal: false },
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	{
		tag: "Server",
		code: "23505",
		schema: "qti",
		dataType: "",
		constraint: "alignment_pkey",
		detail: "i_1",
		fatal: false
	},
	{
		tag: "Server",
		code: "23503",
		schema: "qti",
		dataType: "",
		constraint: "alignment_item_fkey",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "qti",
		dataType: "ItemId",
		constraint: "ItemId_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "qti",
		dataType: "",
		constraint: "ItemId_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "web",
		dataType: "ItemId",
		constraint: "ItemId_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "qti",
		dataType: "",
		constraint: "some_table_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "GZ001",
		schema: "",
		dataType: "",
		constraint: "grizzle__fence",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "42883",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "57014",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "25P04",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "57P01",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "42501",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "57P05",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "25P03",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "53200",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "XX000",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "08P01",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "23514",
		schema: "",
		dataType: "",
		constraint: "pattern item",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "2201B",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	{ tag: "Lost" },
	{ tag: "Silent" }
]

/** One drawn case: the call and the reply to each of its four messages (BEGIN, the prologue, the statement, COMMIT). */
interface Drawing {
	readonly call: Call
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly replies: readonly [Drawn, Drawn, Drawn, Drawn]
}

const drawnGen: Gen<Drawn> = weighted([
	[3, constant<Drawn>({ tag: "Ordinary" })],
	[1, element(failing)]
])

/** The call and its replies, mostly ordinary. */
export const drawingGen: Gen<Drawing> = (source) => ({
	call: source.draw(element(["read", "write"] as const)),
	replies: [
		source.draw(drawnGen),
		source.draw(drawnGen),
		source.draw(drawnGen),
		source.draw(drawnGen)
	]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly replies: Replies
}

type Replies = readonly [Drawn, Drawn, Drawn, Drawn]

const ordinaryReply: Drawn = { tag: "Ordinary" }

/** The replies with `at`'s replaced by `failure`. */
const failingAt = (at: 0 | 1 | 2 | 3, failure: Drawn): Replies => [
	at === 0 ? failure : ordinaryReply,
	at === 1 ? failure : ordinaryReply,
	at === 2 ? failure : ordinaryReply,
	at === 3 ? failure : ordinaryReply
]

/**
 * Every pipeline's replies the contract tells apart: all ordinary, or one failure at one of its four messages (the
 * first failure decides the outcome, so the replies after it are ordinary).
 */
const replyings: ReadonlyArray<Replies> & Readonly<{ 0: Replies }> = [
	[ordinaryReply, ordinaryReply, ordinaryReply, ordinaryReply],
	...Arr.flatMap([0, 1, 2, 3] as const, (at) => Arr.map(failing, (f) => failingAt(at, f)))
]

/** The call and its replies: every call with every pipeline's replies. */
export const drawingGen: Gen<Drawing> = (source) => ({
	call: source.draw(element(["read", "write"] as const)),
	replies: source.draw(element(replyings))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/** The position of a message in the call's pipeline, or -1 for a message outside it (handshake, diagnosis, violating). */
const positionOf = (sent: Sent): number =>
	sent.name === ""
		? Str.startsWith("BEGIN")(sent.text)
			? 0
			: sent.text === "COMMIT"
				? 3
				: -1
		: sent.name === "s_prologue"
			? 1
			: sent.name === "s_titles" || sent.name === "s_align"
				? 2
				: -1

/**
 * The server a drawing scripts: the call's own pipeline (the first four pipeline messages) answers as drawn; every
 * other message (the handshake, a diagnosis, a violating's transaction) answers ordinarily.
 */
export const scriptOf = (drawing: Drawing): ((sent: Sent) => Reply) => {
	const seen = { count: 0 }
	return (sent) => {
		const position = positionOf(sent)
		if (position < 0 || seen.count >= drawing.replies.length) {
			return ordinary(sent)
		}
		seen.count += 1
		const drawn = drawing.replies[position] ?? { tag: "Ordinary" }
		return drawn.tag === "Ordinary" ? ordinary(sent) : drawn
	}
}

/** The call's deadline: short, so a silent server's case ends quickly. */
export const deadlineMillis = 200

const driftCodes: ReadonlySet<string> = new Set(["42883"])

/**
 * The model: what docs/generated-module.md "Errors" says a drawing ends in, read off the drawing alone, a second
 * statement of the classification beside run.ts's. Silence anywhere is the deadline's; else the first failure in
 * pipeline order decides.
 */
export const modelOf = (
	drawing: Drawing
): { readonly outcome: Outcome; readonly cancels: boolean } => {
	const write = drawing.call === "write"
	const replies: ReadonlyArray<Drawn> = drawing.replies
	if (Arr.some(replies, (r) => r.tag === "Silent")) {
		return {
			outcome: write
				? { tag: "Error", error: "CommitUnknown", detail: "deadline" }
				: { tag: "Error", error: "Unavailable", detail: "deadline" },
			cancels: true
		}
	}
	const at = Arr.findFirstIndex(replies, (r) => r.tag === "Server" || r.tag === "Lost")
	const failure = Arr.findFirst(replies, (r) => r.tag === "Server" || r.tag === "Lost")
	const commitUnknown: Outcome = { tag: "Error", error: "CommitUnknown", detail: "connection" }
	const outcome = Option.match(failure, {
		onNone: (): Outcome => ({ tag: "Value", value: write ? "aligned" : ["a", "b"] }),
		onSome: (f): Outcome => {
			if (f.tag !== "Server") {
				return write ? commitUnknown : { tag: "Error", error: "Unavailable", detail: "connection" }
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			if (write && f.fatal && Option.exists(at, (i) => i === 3)) {
				return commitUnknown
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if (f.fatal) {
				return write && Option.exists(at, (i) => i === 3)
					? commitUnknown
					: { tag: "Error", error: "Unavailable", detail: "connection" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
			if (write && f.code === "23505" && f.constraint === "alignment_pkey") {
				return { tag: "Error", error: "Refused", detail: "Alignment.key Confirmed i_1" }
			}
			if (write && f.code === "23503" && f.constraint === "alignment_item_fkey") {
				return { tag: "Error", error: "Refused", detail: "Alignment.item ConcurrentChange" }
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			if (f.code === "23514" && f.constraint === "ItemId_check") {
				return { tag: "Error", error: "DomainRefused", detail: "ItemId" }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if (
				(f.code === "23514" && f.constraint === (write ? "pattern item" : "pattern standard")) ||
				f.code === "2201B"
			) {
				return { tag: "Error", error: "InputRefused", detail: write ? "item" : "standard" }
			}
			if (
				f.code === "23514" &&
				f.schema === "qti" &&
				f.dataType === "ItemId" &&
				f.constraint === "ItemId_check"
			) {
				return { tag: "Error", error: "DomainRefused", detail: "qti.ItemId" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
			if (f.code === "GZ001" || driftCodes.has(f.code) || Str.startsWith("23")(f.code)) {
				return { tag: "Error", error: "Stale", detail: "Migrated" }
			}
			return f.code === "57014" || f.code === "25P04"
				? { tag: "Error", error: "Unavailable", detail: "deadline" }
				: { tag: "Error", error: "Unavailable", detail: "server" }
		}
	})
	return { outcome, cancels: false }
}

/** A drawing's situation: the outcome it reaches. */
export type Situation =
	| "a value"
	| "a refusal confirmed"
	| "a refusal after a concurrent change"
	| "a domain refusal"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	| "a pattern refused"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	| "a pattern refused"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	| "a pattern refused"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	| "a pattern refused"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| "a stale binding"
	| "unavailable past the deadline"
	| "unavailable, the connection lost"
	| "unavailable, the server refused"
	| "commit unknown, the connection lost"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	| "commit unknown, the server ended at COMMIT"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	| "commit unknown, the server ended at COMMIT"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	| "commit unknown, the server ended at COMMIT"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	| "commit unknown, the server ended at COMMIT"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| "commit unknown past the deadline"

/** Every situation, for the property's required list. */
export const situations: ReadonlyArray<Situation> & Readonly<{ 0: Situation }> = [
	"a value",
	"a refusal confirmed",
	"a refusal after a concurrent change",
	"a domain refusal",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	"a pattern refused",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	"a pattern refused",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"a pattern refused",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"a pattern refused",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"a stale binding",
	"unavailable past the deadline",
	"unavailable, the connection lost",
	"unavailable, the server refused",
	"commit unknown, the connection lost",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	"commit unknown past the deadline"
]

/** The situation an outcome is. */
export const situationOf = (outcome: Outcome): Situation => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"commit unknown, the server ended at COMMIT",
	"commit unknown past the deadline"
]

/** Whether a drawing's pipeline answered ordinarily until the server ended its session at COMMIT. */
const endedAtCommit = (drawing: Drawing): boolean => {
	const [begin, prologue, statement, commit] = drawing.replies
	return (
		begin.tag === "Ordinary" &&
		prologue.tag === "Ordinary" &&
		statement.tag === "Ordinary" &&
		commit.tag === "Server" &&
		commit.fatal
	)
}

/** The situation a drawing's outcome is. */
export const situationOf = (outcome: Outcome, drawing: Drawing): Situation => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (outcome.tag === "Value") {
		return "a value"
	}
	switch (outcome.error) {
		case "Refused":
			return Str.endsWith("ConcurrentChange")(outcome.detail)
				? "a refusal after a concurrent change"
				: "a refusal confirmed"
		case "DomainRefused":
			return "a domain refusal"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		case "InputRefused":
			return "a pattern refused"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		case "InputRefused":
			return "a pattern refused"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		case "InputRefused":
			return "a pattern refused"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		case "InputRefused":
			return "a pattern refused"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "Stale":
			return "a stale binding"
		case "CommitUnknown":
			return outcome.detail === "deadline"
				? "commit unknown past the deadline"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				: "commit unknown, the connection lost"
=======
				: endedAtCommit(drawing)
					? "commit unknown, the server ended at COMMIT"
					: "commit unknown, the connection lost"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				: endedAtCommit(drawing)
					? "commit unknown, the server ended at COMMIT"
					: "commit unknown, the connection lost"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				: endedAtCommit(drawing)
					? "commit unknown, the server ended at COMMIT"
					: "commit unknown, the connection lost"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				: endedAtCommit(drawing)
					? "commit unknown, the server ended at COMMIT"
					: "commit unknown, the connection lost"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		default:
			return outcome.detail === "deadline"
				? "unavailable past the deadline"
				: outcome.detail === "connection"
					? "unavailable, the connection lost"
					: "unavailable, the server refused"
	}
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** What the cache probe's two reads answer: two counts, one count twice, or a read of no row. */
export type ProbeReads = "a bumped count" | "one count twice" | "no row"

const probeRows: Readonly<
	Record<
		ProbeReads,
		readonly [ReadonlyArray<ReadonlyArray<string>>, ReadonlyArray<ReadonlyArray<string>>]
	>
> = {
	"a bumped count": [[["1"]], [["2"]]],
	"one count twice": [[["1"]], [["1"]]],
	"no row": [[], []]
}

/**
 * The cache probe over a server whose two reads answer `reads`: passed, refused Unavailable `cache` (the binding caches
 * reads), or a defect (a read of no row is the server's broken contract, never a probe passed).
 */
export const runProbe = (reads: ProbeReads): Effect.Effect<"passed" | "cache" | "defect"> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const [first, second] = probeRows[reads]
		let readsSeen = 0
		const session = scripted((sent) => {
			if (sent.name !== "s_probe_read") {
				return ordinary(sent)
			}
			readsSeen += 1
			return { tag: "Ok", command: "SELECT", rows: readsSeen === 1 ? first : second }
		}, record)
		const exit = yield* Effect.exit(
			probeCache("web").pipe(
				Deadline.within(Duration.millis(deadlineMillis)),
				Effect.provideService(QueryDb.of("web"), session)
			)
		)
		return Exit.match(exit, {
			onSuccess: () => "passed" as const,
			onFailure: (cause) =>
				cause.pipe(
					Cause.findErrorOption,
					Option.match({
						onNone: () => "defect" as const,
						onSome: (error) => (error.phase === "cache" ? ("cache" as const) : ("defect" as const))
					})
				)
		})
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
