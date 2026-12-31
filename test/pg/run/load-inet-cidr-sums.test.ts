/**
 * Live PostgreSQL 19 property tests for L08 (`g.load` binary COPY codecs for `inet`/`cidr`, sum-typed lock group keys,
 * and recursive nested sum staging) over `compiler/test/lower/golden/load-codecs`:
 * - IPv4/IPv6 `inet` and `cidr` values (including host masks, `/0`, `/32`, `/128`, IPv4-embedded IPv6, and refined
 *   `CorpIp` checked with `netWithin 10.0.0.0/8`) round-trip identically through `loadEndpoints` (binary COPY) and
 *   `addEndpoints` (`g.call`), produce bit-for-bit identical `framedSha256(ip, subnet)` digests matching an independent
 *   `framed` + `sha256` + `encodeNetwork` oracle, refuse out-of-range `CorpIp` rows via `DomainRefused` in the load
 *   prepass without failing sibling documents, and refuse malformed `inet`/`cidr` or non-zero CIDR host bits with
 *   `InputRefused` before any I/O;
 * - Sum-typed lock group keys (`PolicyRuleUnit { target: RuleTarget }` with empty, refined `Slug`, IPv4/IPv6 `cidr`,
 *   and nested `InnerScope` sum arms) acquire the exact same 64-bit advisory lock ID in `pg_locks` under `loadPolicyRules`
 *   (`frameStagedSum` over staging tables) as under `addPolicyRules` (`frameSql` over composite parameters), take zero
 *   whole-relation locks, allow concurrent loads on disjoint keys without blocking, and never crash the lock statement
 *   when a sibling document carries an invalid domain inside the lock-key sum;
 * - Recursive 2-level nested sums (`GradingOutcome -> RubricRef` with checks at both levels and an `inet` leaf inside
 *   the nested arm) round-trip identically through `loadSubmissions` (`c.armIn` + `c.armField` binary COPY) and
 *   `addSubmissions`, match `g.call` `DomainRefused` witnesses including PostgreSQL's inner-before-outer domain check
 *   evaluation order, isolate refused documents in multi-document batches, and refuse tampered foreign-arm payloads in
 *   the staging table before `w__` runs.
 *
 * @unit L08 runtime binary codecs (`network.ts`, `kit.ts`) and lowered `load-codecs` artifacts against PostgreSQL 19
 * @scope one worker-scoped database clone of the test cluster reset via `rowsEmptied` (`Endpoint`, `PolicyMeta`,
 *   `PolicyRule`, `Submission`, and bookkeeping tables) between cases, connected over TLS with password authentication
 *   as `load-codecs`'s `app` login plus a superuser `admin` client for `pg_locks` inspection and staging tamper checks.
 *   Carried state between cases: dead tuples, planner statistics, pooled prepared statements, and the in-process `Known`
 *   session; no assertion reads those caches.
 */
import {
	type CopyDb,
	Deadline,
	load,
	NodeDb,
	principal,
	type QueryDb,
	read,
	write
} from "@bjornpagen/grizzle-run"
import { framed } from "@bjornpagen/grizzle-text/framing"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert, defined } from "@bjornpagen/testing/assert"
import { aimed, boolean, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	type Context,
	Duration,
	Effect,
	FileSystem,
	Layer,
	Redacted,
	String as Str
} from "effect"
import * as Pg from "pg"
import {
	addEndpoints,
	addPolicyRules,
	addSubmissions,
	app,
	deletePolicyRules,
	getEndpoints,
	getPolicyMetas,
	getPolicyRules,
	getSubmissions,
	loadEndpoints,
	loadPolicyRules,
	type loadPolicyRules$Document,
	loadSubmissions,
	type loadSubmissions$Document,
	updatePolicyRules
} from "#lower-golden/load-codecs/load_codecs.schema.g.ts"
import { copyInOf } from "#run/layers.ts"
import { encodeNetwork, parseCidr, parseInet } from "#run/network.ts"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: installing `load-codecs`'s DDL once per cluster.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the load-codecs golden
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const ddlFile = new URL(
	"../../../compiler/test/lower/golden/load-codecs/load_codecs.ddl.sql",
	import.meta.url
).pathname

/** Installs `load-codecs`'s DDL, guarding each cluster-global role with `duplicate_object`. */
const installSql = (ddl: string): string => {
	const roles = Arr.join(
		Arr.map(Str.split(ddl, "\n"), (line) =>
			Str.startsWith("CREATE ROLE ")(line)
				? `DO $$ BEGIN ${line} EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
				: line
		),
		"\n"
	)
	const contract = `decode('${app.contractId}', 'hex')`
	return `${roles}
INSERT INTO "__grizzle__LoadCodecs".installation VALUES (true, 'Off', ROW('ready', '{}', '{}')::"__grizzle__LoadCodecs".installation_lifecycle, 2);
INSERT INTO "__grizzle__LoadCodecs".contract VALUES (${contract});
INSERT INTO "__grizzle__LoadCodecs".accepted_contract VALUES (${contract});
INSERT INTO "__grizzle__LoadCodecs".contract_member VALUES (${contract}, '${app.name}', ${contract});
INSERT INTO "__grizzle__LoadCodecs".cache_probe VALUES (true, 0);
ALTER ROLE "${app.name}" PASSWORD 'loadcodecs';
`
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "load-inet-cidr-sums-explore",
	content: "compiler/test/lower/golden/load-codecs/load_codecs.ddl.sql installed",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const ddl = yield* Effect.orDie(fs.readFileString(ddlFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(installSql(ddl))),
				() => Effect.promise(() => client.end())
			)
		})
})

interface LoadCodecsSession {
	readonly admin: Pg.Client
	readonly services: Context.Context<QueryDb<typeof app.name> | CopyDb<typeof app.name>>
}

const resetSql = Arr.join(
	rowsEmptied([
		'"LoadCodecs"."Endpoint"',
		'"LoadCodecs"."PolicyMeta"',
		'"LoadCodecs"."PolicyRule"',
		'"LoadCodecs"."Submission"',
		'"__grizzle__LoadCodecs".plan_verdict',
		'"__grizzle__LoadCodecs".binding_lease'
	]),
	";\n"
)

const sessionKey = `test/pg/run/load-inet-cidr-sums.test.ts#session ${installed.key}`

/** One worker-scoped clone, superuser connection, and TLS + password `NodeDb.layer` reset via `rowsEmptied`. */
const workerSession: DatabaseNeed<LoadCodecsSession> = {
	key: sessionKey,
	template: installed,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const opened = yield* installed.open
			const clone = yield* opened.clone
			const admin = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () => {
						const client = new Pg.Client({
							host: clone.member.socket,
							port: clone.member.port,
							user: bootstrapSuperuser(),
							database: clone.name
						})
						return client.connect().then(() => client)
					},
					catch: (cause) =>
						NeedFailed.make({ need: sessionKey, message: `admin connect failed: ${String(cause)}` })
				}),
				(client) => Effect.ignore(Effect.promise(() => client.end()))
			)
			const services = yield* Layer.build(
				NodeDb.layer({
					login: app,
					reach: reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
					credential: {
						tag: "Password",
						secret: () => Effect.succeed(Redacted.make("loadcodecs"))
					},
					host: { tag: "LongLived" },
					deploymentId: "d_load_codecs"
				})
			)
			const reset = Effect.tryPromise({
				try: () => admin.query(resetSql),
				catch: (cause) =>
					NeedFailed.make({ need: sessionKey, message: `reset failed: ${String(cause)}` })
			}).pipe(
				Effect.onError(() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))),
				Effect.asVoid
			)
			return { session: { admin, services }, reset }
		}),
		({ session, reset }) => Effect.as(reset, session)
	)
}

/**
 * Per-call deadline for live PG queries and loads in this test file.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit seconds
 * @scope one `read`, `write`, or `load` call in `load-inet-cidr-sums.test.ts`
 * @guards a wedged query or unintended lock contention fails fast instead of hanging the worker
 */
const callDeadlineSeconds = 15

const within = Deadline.within(Duration.seconds(callDeadlineSeconds))
const who = principal(app.roles.worker, {})

/** Formats a `Uint8Array` digest as lowercase hex. */
const hexOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex")

/** Independent SHA-256 oracle for `framedSha256(ip, subnet)` using `encodeNetwork`, `framed`, and `sha256`. */
const framedNetDigestOracle = (ip: string, subnet: string): string => {
	const parsedIp = parseInet(ip)
	const parsedSubnet = parseCidr(subnet)
	assert.equal(parsedIp.tag, "Read", `oracle expected valid inet: ${ip}`)
	assert.equal(parsedSubnet.tag, "Read", `oracle expected valid cidr: ${subnet}`)
	if (parsedIp.tag !== "Read" || parsedSubnet.tag !== "Read") {
		throw new Error("unreachable")
	}
	const ipBytes = encodeNetwork(parsedIp.value)
	const subnetBytes = encodeNetwork(parsedSubnet.value)
	return hexOf(sha256(framed([ipBytes, subnetBytes])))
}

/** Queries the sorted 64-bit advisory lock IDs held by the current backend inside an active transaction. */
const advisoryLocksOf = (client: Pg.Client): Effect.Effect<ReadonlyArray<string>> =>
	Effect.map(
		Effect.promise(() =>
			client.query<{ readonly lock_id: string }>(
				"SELECT ((classid::bigint << 32) | objid::bigint)::text AS lock_id FROM pg_catalog.pg_locks WHERE pid = pg_catalog.pg_backend_pid() AND locktype = 'advisory' ORDER BY ((classid::bigint << 32) | objid::bigint)"
			)
		),
		(res) => Arr.map(res.rows, (r) => r.lock_id)
	)

/** Opens a READ COMMITTED transaction as `r__LoadCodecs__worker` with empty claims on `client`. */
const beginWorkerTx = (client: Pg.Client): Effect.Effect<void> =>
	Effect.gen(function* () {
		yield* Effect.promise(() => client.query("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED"))
		yield* Effect.promise(() => client.query('SET LOCAL ROLE "r__LoadCodecs__worker"'))
		yield* Effect.promise(() => client.query("SELECT set_config('grizzle_r.claims', '{}', true)"))
	})

type RuleTarget = loadPolicyRules$Document["rules"][number]["target"]
type GradingOutcome = loadSubmissions$Document["submissions"][number]["outcome"]
type RubricRef = Extract<GradingOutcome, { readonly tag: "graded" }>["rubric"]

const slugPool = ["alpha", "beta-1", "org_42", "us-east", "z9"] as const

const ipv4InetPool = [
	"0.0.0.0/0",
	"10.0.0.1",
	"10.255.0.7/16",
	"192.0.2.5/24",
	"192.0.2.1/32",
	"255.255.255.255"
] as const

const ipv6InetPool = [
	"::",
	"::/0",
	"::1",
	"::1/128",
	"2001:db8::1/64",
	"fe80::abcd:1/120",
	"::ffff:192.0.2.128/96",
	"ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff"
] as const

const ipv4CidrPool = [
	"0.0.0.0/0",
	"10.0.0.0/8",
	"172.16.0.0/12",
	"192.168.1.0/24",
	"198.51.100.42/32",
	"10.20.30.0/24"
] as const

const ipv6CidrPool = [
	"::/0",
	"2001:db8::/32",
	"fe80::/64",
	"::ffff:192.0.2.0/120",
	"::1/128",
	"2001:db8:abcd::/48"
] as const

const validCorpIpPool = ["10.0.0.1", "10.1.2.3/32", "10.20.30.40/24", "10.255.255.254/8"] as const

const invalidCorpIpPool = [
	"192.168.1.1",
	"172.16.0.1/24",
	"11.0.0.1",
	"0.0.0.0/0",
	"::1",
	"2001:db8::1/64"
] as const

const malformedInetPool = [
	"",
	"not-an-ip",
	"256.0.0.1",
	"10.0.0.1/33",
	"10.0.0.1/-1",
	"10.0.0.1/ 24",
	"2001:db8::1/129",
	"2001:db8::1%eth0",
	"10.0.0.1\u0000"
] as const

const nonZeroHostCidrPool = [
	"10.0.0.1/24",
	"192.168.1.128/24",
	"192.168.1.1/16",
	"0.0.0.1/0",
	"2001:db8::1/64",
	"::1/127",
	"fe80::1/10"
] as const

interface EndpointRow {
	readonly id: string
	readonly ip: string
	readonly subnet: string
	readonly corpIp: string
}

interface EndpointCase {
	readonly rows: ReadonlyArray<EndpointRow>
	readonly badCorpIp: string
	readonly badInet: string
	readonly badCidrHostBits: string
	readonly altIpForConflict: string
}

type EndpointSituation =
	| "IPv4 inet and cidr binary COPY matches g.call and SHA-256 oracle"
	| "IPv6 inet and cidr binary COPY matches g.call and SHA-256 oracle"
	| "CorpIp domain prepass refuses out-of-range inet without failing siblings"
	| "malformed inet and non-zero-host cidr refused with InputRefused"

const endpointCaseOf =
	(ipGen: Gen<string>, subnetGen: Gen<string>): Gen<EndpointCase> =>
	(source) => {
		const count = source.draw(int(2, 4))
		const rows: Array<EndpointRow> = []
		for (let i = 0; i < count; i += 1) {
			rows.push({
				id: `ep-${String(i)}`,
				ip: source.draw(ipGen),
				subnet: source.draw(subnetGen),
				corpIp: source.draw(element(validCorpIpPool))
			})
		}
		const firstIp = defined(rows[0], "first endpoint").ip
		const altIpForConflict = firstIp === "10.9.9.9" ? "2001:db8::9" : "10.9.9.9"
		return {
			rows,
			badCorpIp: source.draw(element(invalidCorpIpPool)),
			badInet: source.draw(element(malformedInetPool)),
			badCidrHostBits: source.draw(element(nonZeroHostCidrPool)),
			altIpForConflict
		}
	}

const anyInetGen: Gen<string> = (source) =>
	source.draw(boolean) ? source.draw(element(ipv4InetPool)) : source.draw(element(ipv6InetPool))

const anyCidrGen: Gen<string> = (source) =>
	source.draw(boolean) ? source.draw(element(ipv4CidrPool)) : source.draw(element(ipv6CidrPool))

const endpointSpace = aimed<EndpointCase, EndpointSituation>(
	endpointCaseOf(anyInetGen, anyCidrGen),
	{
		"IPv4 inet and cidr binary COPY matches g.call and SHA-256 oracle": endpointCaseOf(
			element(ipv4InetPool),
			element(ipv4CidrPool)
		),
		"IPv6 inet and cidr binary COPY matches g.call and SHA-256 oracle": endpointCaseOf(
			element(ipv6InetPool),
			element(ipv6CidrPool)
		),
		"CorpIp domain prepass refuses out-of-range inet without failing siblings": endpointCaseOf(
			anyInetGen,
			anyCidrGen
		),
		"malformed inet and non-zero-host cidr refused with InputRefused": endpointCaseOf(
			anyInetGen,
			anyCidrGen
		)
	}
)

/** Binary COPY for `inet`/`cidr` matches `g.call`, computes identical `framedSha256`, and enforces domain + boundary checks. */
export const inetAndCidrBinaryCopyMatchesCallAndEnforcesBoundaries = property.explore(
	endpointSpace,
	{
		needs: { session: workerSession },
		check:
			({ session }, c: Case<EndpointSituation>) =>
			(sample: EndpointCase) =>
				Effect.gen(function* () {
					const { admin, services } = yield* session
					const scenario = Effect.gen(function* () {
						const docs = Arr.map(sample.rows, (r) => ({ endpoints: [r] }))
						const loaded = yield* load(loadEndpoints, {}, docs, who).pipe(within)
						assert.equal(loaded.documents.length, docs.length, "loadEndpoints document count")
						for (const doc of loaded.documents) {
							assert.equal(doc.tag, "Applied", "valid endpoint document applied")
						}
						const afterLoad = yield* read(getEndpoints, {}, who).pipe(within)
						assert.equal(afterLoad.length, sample.rows.length, "loaded endpoint count")

						for (const row of afterLoad) {
							assert.equal(
								hexOf(row.netDigest),
								framedNetDigestOracle(row.ip, row.subnet),
								`netDigest matches independent SHA-256 oracle for ${row.id}`
							)
						}

						const replayOk = yield* load(loadEndpoints, {}, [defined(docs[0], "doc 0")], who).pipe(
							within
						)
						assert.equal(
							defined(replayOk.documents[0], "replay ok").tag,
							"Applied",
							"identical endpoint replay applied"
						)

						const firstRow = defined(sample.rows[0], "first row")
						const replayConflict = yield* load(
							loadEndpoints,
							{},
							[{ endpoints: [{ ...firstRow, ip: sample.altIpForConflict }] }],
							who
						).pipe(within)
						const conflictDoc = defined(replayConflict.documents[0], "conflict doc")
						assert.equal(conflictDoc.tag, "Refused", "conflicting endpoint ip refused")
						if (conflictDoc.tag === "Refused") {
							assert.equal(conflictDoc.refusal._tag, "Refused", "endpoint key conflict is Refused")
						}

						yield* Effect.promise(() => admin.query(resetSql))

						yield* write(addEndpoints, { endpoints: sample.rows }, who).pipe(within)
						const afterCall = yield* read(getEndpoints, {}, who).pipe(within)
						assert.deepEqual(
							Arr.map(afterLoad, (r) => ({
								id: r.id,
								ip: r.ip,
								subnet: r.subnet,
								corpIp: r.corpIp,
								netDigest: hexOf(r.netDigest)
							})),
							Arr.map(afterCall, (r) => ({
								id: r.id,
								ip: r.ip,
								subnet: r.subnet,
								corpIp: r.corpIp,
								netDigest: hexOf(r.netDigest)
							})),
							"loadEndpoints binary COPY produces identical stored values and netDigest to addEndpoints g.call"
						)

						yield* Effect.promise(() => admin.query(resetSql))

						const badCorpRow: EndpointRow = {
							id: "bad-corp",
							ip: firstRow.ip,
							subnet: firstRow.subnet,
							corpIp: sample.badCorpIp
						}
						const secondRow = defined(sample.rows[1], "second row")
						const mixed = yield* load(
							loadEndpoints,
							{},
							[{ endpoints: [firstRow] }, { endpoints: [badCorpRow] }, { endpoints: [secondRow] }],
							who
						).pipe(within)
						assert.equal(defined(mixed.documents[0], "mixed 0").tag, "Applied", "doc 0 applied")
						const mixed1 = defined(mixed.documents[1], "mixed 1")
						assert.equal(mixed1.tag, "Refused", "out-of-range CorpIp refused in prepass")
						if (mixed1.tag === "Refused") {
							assert.equal(mixed1.refusal._tag, "DomainRefused", "CorpIp refusal is DomainRefused")
							if (mixed1.refusal._tag === "DomainRefused") {
								assert.equal(mixed1.refusal.schema, "LoadCodecs", "CorpIp schema")
								assert.equal(mixed1.refusal.domain, "CorpIp", "CorpIp domain")
							}
						}
						assert.equal(defined(mixed.documents[2], "mixed 2").tag, "Applied", "doc 2 applied")

						const callBadCorp = yield* Effect.flip(
							write(addEndpoints, { endpoints: [badCorpRow] }, who).pipe(within)
						)
						assert.equal(
							callBadCorp._tag,
							"DomainRefused",
							"g.call also refuses out-of-range CorpIp"
						)
						if (callBadCorp._tag === "DomainRefused") {
							assert.equal(callBadCorp.domain, "CorpIp", "g.call CorpIp domain matches prepass")
						}
						c.note("CorpIp domain prepass refuses out-of-range inet without failing siblings")

						const badInetLoad = yield* Effect.flip(
							load(
								loadEndpoints,
								{},
								[{ endpoints: [{ ...firstRow, id: "bad-inet", ip: sample.badInet }] }],
								who
							).pipe(within)
						)
						assert.equal(badInetLoad._tag, "InputRefused", "malformed inet refused in load")

						const badInetCall = yield* Effect.flip(
							write(
								addEndpoints,
								{ endpoints: [{ ...firstRow, id: "bad-inet", ip: sample.badInet }] },
								who
							).pipe(within)
						)
						assert.equal(badInetCall._tag, "InputRefused", "malformed inet refused in call")

						const badCidrLoad = yield* Effect.flip(
							load(
								loadEndpoints,
								{},
								[{ endpoints: [{ ...firstRow, id: "bad-cidr", subnet: sample.badCidrHostBits }] }],
								who
							).pipe(within)
						)
						assert.equal(
							badCidrLoad._tag,
							"InputRefused",
							"non-zero host bits cidr refused in load"
						)

						const badCidrCall = yield* Effect.flip(
							write(
								addEndpoints,
								{ endpoints: [{ ...firstRow, id: "bad-cidr", subnet: sample.badCidrHostBits }] },
								who
							).pipe(within)
						)
						assert.equal(
							badCidrCall._tag,
							"InputRefused",
							"non-zero host bits cidr refused in call"
						)
						c.note("malformed inet and non-zero-host cidr refused with InputRefused")

						if (
							Arr.some(sample.rows, (r) => !Str.includes(":")(r.ip) && !Str.includes(":")(r.subnet))
						) {
							c.note("IPv4 inet and cidr binary COPY matches g.call and SHA-256 oracle")
						}
						if (
							Arr.some(sample.rows, (r) => Str.includes(":")(r.ip) && Str.includes(":")(r.subnet))
						) {
							c.note("IPv6 inet and cidr binary COPY matches g.call and SHA-256 oracle")
						}
					})
					yield* Effect.provide(scenario, services)
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 g.call addEndpoints parity and independent framed+sha256 network digest oracle"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/network.ts",
				original:
					"export const parseCidr = (text: string): NetworkRead => parseNetwork(text, true)",
				replacement:
					"export const parseCidr = (text: string): NetworkRead => parseNetwork(text, false)",
				why: "Parsing cidr as inet disables non-zero host bit rejection and sets is_cidr = 0."
			},
			{
				file: "packages/run/src/network.ts",
				original: "out[2] = value.isCidr ? 1 : 0",
				replacement: "out[2] = 0",
				why: "Zeroing the PG network_recv is_cidr byte breaks binary COPY framing for cidr columns."
			}
		]
	}
)

interface LockKeyCase {
	readonly primary: RuleTarget
	readonly disjoint: RuleTarget
	readonly invalidLockKeyTarget: RuleTarget
	readonly priority: number
	readonly updatedPriority: number
}

type LockKeySituation =
	| "global empty-arm sum lock key"
	| "org refined-Slug sum lock key"
	| "net cidr sum lock key"
	| "nested sum lock key (InnerScope all and region)"
	| "invalid domain inside lock-key sum isolated in batch"

const ruleTargetOfArm =
	(arm: "global" | "org" | "net" | "nestedAll" | "nestedRegion"): Gen<RuleTarget> =>
	(source) => {
		switch (arm) {
			case "global":
				return { tag: "global" }
			case "org":
				return { tag: "org", orgId: source.draw(element(slugPool)) }
			case "net":
				return { tag: "net", cidr: source.draw(anyCidrGen) }
			case "nestedAll":
				return { tag: "nested", orgId: source.draw(element(slugPool)), scope: { tag: "all" } }
			case "nestedRegion":
				return {
					tag: "nested",
					orgId: source.draw(element(slugPool)),
					scope: { tag: "region", code: source.draw(element(slugPool)) }
				}
		}
	}

const anyRuleTargetGen: Gen<RuleTarget> = (source) => {
	const arm = source.draw(element(["global", "org", "net", "nestedAll", "nestedRegion"] as const))
	return source.draw(ruleTargetOfArm(arm))
}

const lockKeyCaseOf =
	(primaryGen: Gen<RuleTarget>, invalidNested: boolean): Gen<LockKeyCase> =>
	(source) => {
		const primary = source.draw(primaryGen)
		const disjoint: RuleTarget =
			primary.tag === "global" ? { tag: "org", orgId: "other-org" } : { tag: "global" }
		const invalidLockKeyTarget: RuleTarget = invalidNested
			? { tag: "nested", orgId: "valid-org", scope: { tag: "region", code: "BAD REGION!" } }
			: { tag: "org", orgId: "INVALID SLUG!" }
		const priority = source.draw(int(1, 50))
		return {
			primary,
			disjoint,
			invalidLockKeyTarget,
			priority,
			updatedPriority: priority + 10
		}
	}

const lockKeySpace = aimed<LockKeyCase, LockKeySituation>(lockKeyCaseOf(anyRuleTargetGen, false), {
	"global empty-arm sum lock key": lockKeyCaseOf(ruleTargetOfArm("global"), false),
	"org refined-Slug sum lock key": lockKeyCaseOf(ruleTargetOfArm("org"), false),
	"net cidr sum lock key": lockKeyCaseOf(ruleTargetOfArm("net"), false),
	"nested sum lock key (InnerScope all and region)": lockKeyCaseOf(
		(source) =>
			source.draw(boolean)
				? source.draw(ruleTargetOfArm("nestedAll"))
				: source.draw(ruleTargetOfArm("nestedRegion")),
		true
	),
	"invalid domain inside lock-key sum isolated in batch": lockKeyCaseOf(anyRuleTargetGen, true)
})

/** Captures the exact advisory lock IDs taken by `addPolicyRules` (`g.call`) for `target` inside a rolled-back transaction. */
const callAdvisoryLocksForTarget = (
	admin: Pg.Client,
	target: RuleTarget
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.gen(function* () {
		const call = addPolicyRules.calls.worker
		const encoded = call.encode({
			metas: [{ target, note: "lock-probe" }],
			rules: [{ target, priority: 1 }]
		})
		assert.equal(encoded.tag, "Encoded", "addPolicyRules lock probe encoded")
		if (encoded.tag !== "Encoded") {
			throw new Error("unreachable")
		}
		return yield* Effect.acquireUseRelease(
			beginWorkerTx(admin),
			() =>
				Effect.gen(function* () {
					yield* Effect.promise(() => admin.query(call.statement.text, [...encoded.value]))
					return yield* advisoryLocksOf(admin)
				}),
			() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))
		)
	})

/** Captures the exact advisory lock IDs taken by `loadPolicyRules` (`g.load`) for `target` inside a rolled-back transaction. */
const loadAdvisoryLocksForTarget = (
	admin: Pg.Client,
	target: RuleTarget
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.gen(function* () {
		const docs: ReadonlyArray<loadPolicyRules$Document> = [
			{
				metas: [{ target, note: "lock-probe" }],
				rules: [{ target, priority: 1 }]
			}
		]
		const streams = Arr.map(loadPolicyRules.stagingTables, (st) => {
			const enc = st.encode(docs)
			assert.equal(enc.tag, "Encoded", "loadPolicyRules stage encoded")
			if (enc.tag !== "Encoded") {
				throw new Error("unreachable")
			}
			return { copy: st.copy, chunks: enc.value }
		})
		const applyCall = loadPolicyRules.calls.worker
		return yield* Effect.acquireUseRelease(
			beginWorkerTx(admin),
			() =>
				Effect.gen(function* () {
					for (const stream of streams) {
						yield* Effect.orDie(copyInOf(admin)(stream.copy, stream.chunks))
					}
					yield* Effect.promise(() => admin.query(applyCall.statement.text))
					return yield* advisoryLocksOf(admin)
				}),
			() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))
		)
	})

/** Sum-typed lock group keys in `g.load` acquire bit-for-bit identical keyed advisory locks to `g.call` and survive invalid batch rows. */
export const sumTypedLockGroupKeysHashIdenticallyAndIsolateInvalidBatchDocs = property.explore(
	lockKeySpace,
	{
		needs: { session: workerSession },
		check:
			({ session }, c: Case<LockKeySituation>) =>
			(sample: LockKeyCase) =>
				Effect.gen(function* () {
					const { admin, services } = yield* session
					const callLocks = yield* callAdvisoryLocksForTarget(admin, sample.primary)
					const loadLocks = yield* loadAdvisoryLocksForTarget(admin, sample.primary)
					assert.equal(
						callLocks.length,
						1,
						`expected exactly 1 keyed PolicyRuleUnit lock from g.call, got ${JSON.stringify(callLocks)}`
					)
					assert.deepEqual(
						loadLocks,
						callLocks,
						"loadPolicyRules (frameStagedSum) acquires the exact same 64-bit advisory lock ID as addPolicyRules (frameSql)"
					)

					const disjointCallLocks = yield* callAdvisoryLocksForTarget(admin, sample.disjoint)
					assert.equal(disjointCallLocks.length, 1, "disjoint target also takes 1 keyed lock")
					const primaryLockId = defined(callLocks[0], "primary lock id")
					const disjointLockId = defined(disjointCallLocks[0], "disjoint lock id")
					assert.notEqual(
						primaryLockId,
						disjointLockId,
						"distinct RuleTarget keys hash to distinct advisory lock IDs"
					)

					const scenario = Effect.gen(function* () {
						yield* Effect.acquireUseRelease(
							Effect.gen(function* () {
								yield* Effect.promise(() => admin.query("BEGIN"))
								yield* Effect.promise(() =>
									admin.query("SELECT pg_catalog.pg_advisory_xact_lock($1::bigint)", [
										primaryLockId
									])
								)
							}),
							() =>
								Effect.gen(function* () {
									const concurrent = yield* load(
										loadPolicyRules,
										{},
										[
											{
												metas: [{ target: sample.disjoint, note: "disjoint-ok" }],
												rules: [{ target: sample.disjoint, priority: sample.priority }]
											}
										],
										who
									).pipe(within)
									assert.equal(
										defined(concurrent.documents[0], "disjoint doc").tag,
										"Applied",
										"loadPolicyRules on disjoint RuleTarget key commits without blocking on held primary key lock"
									)
								}),
							() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))
						)

						const callBadKeyErr = yield* Effect.flip(
							write(
								addPolicyRules,
								{
									metas: [{ target: sample.invalidLockKeyTarget, note: "bad-key" }],
									rules: [{ target: sample.invalidLockKeyTarget, priority: 2 }]
								},
								who
							).pipe(within)
						)
						assert.equal(
							callBadKeyErr._tag,
							"DomainRefused",
							"g.call refuses invalid domain inside lock-key sum with DomainRefused"
						)

						const mixedBatch = yield* load(
							loadPolicyRules,
							{},
							[
								{
									metas: [{ target: sample.primary, note: "valid-primary" }],
									rules: [{ target: sample.primary, priority: sample.priority }]
								},
								{
									metas: [{ target: sample.invalidLockKeyTarget, note: "bad-key" }],
									rules: [{ target: sample.invalidLockKeyTarget, priority: 2 }]
								},
								{
									metas: [{ target: { tag: "org", orgId: "unmatched-meta" }, note: "orphan" }],
									rules: []
								}
							],
							who
						).pipe(within)

						assert.equal(
							defined(mixedBatch.documents[0], "valid primary doc").tag,
							"Applied",
							"valid primary RuleTarget doc applied despite invalid sibling lock key"
						)
						const badDoc = defined(mixedBatch.documents[1], "invalid lock key doc")
						assert.equal(
							badDoc.tag,
							"Refused",
							"invalid domain inside lock-key sum refused in prepass"
						)
						if (
							badDoc.tag === "Refused" &&
							badDoc.refusal._tag === "DomainRefused" &&
							callBadKeyErr._tag === "DomainRefused"
						) {
							assert.equal(
								badDoc.refusal.domain,
								callBadKeyErr.domain,
								"invalid lock-key sum prepass reports exact same DomainRefused domain as g.call"
							)
							const wantDomain =
								sample.invalidLockKeyTarget.tag === "nested" ? "InnerScope" : "RuleTarget"
							assert.equal(
								badDoc.refusal.domain,
								wantDomain,
								"invalid lock-key sum names owning sum domain"
							)
						} else {
							assert.ok(false, "expected DomainRefused on invalid lock-key sum doc")
						}
						const orphanDoc = defined(mixedBatch.documents[2], "orphan meta doc")
						assert.equal(orphanDoc.tag, "Refused", "unmatched PolicyMeta refused by metaHasRule")
						if (orphanDoc.tag === "Refused") {
							assert.equal(orphanDoc.refusal._tag, "Refused", "metaHasRule refusal is Refused")
						}
						c.note("invalid domain inside lock-key sum isolated in batch")

						yield* write(
							updatePolicyRules,
							{ rules: [{ target: sample.primary, priority: sample.updatedPriority }] },
							who
						).pipe(within)

						const rules = yield* read(getPolicyRules, {}, who).pipe(within)
						const metas = yield* read(getPolicyMetas, {}, who).pipe(within)
						assert.equal(rules.length, 2, "two committed policy rules")
						assert.equal(metas.length, 2, "two committed policy metas")

						yield* write(
							deletePolicyRules,
							{ targets: [{ target: sample.primary }, { target: sample.disjoint }] },
							who
						).pipe(within)
						const afterDelete = yield* read(getPolicyRules, {}, who).pipe(within)
						assert.equal(afterDelete.length, 0, "deletePolicyRules removes sum-keyed rows cleanly")

						switch (sample.primary.tag) {
							case "global":
								c.note("global empty-arm sum lock key")
								break
							case "org":
								c.note("org refined-Slug sum lock key")
								break
							case "net":
								c.note("net cidr sum lock key")
								break
							case "nested":
								c.note("nested sum lock key (InnerScope all and region)")
								break
						}
					})
					yield* Effect.provide(scenario, services)
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 pg_locks advisory lock ID equality between g.load (frameStagedSum) and g.call (frameSql)"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original:
					"armField: (value, tag, oid, element) =>\n\t\t\twire.writeArray(inArm(value, tag) ? [element(value, c)] : [], oid),",
				replacement: "armField: (_value, _tag, oid, _element) =>\n\t\t\twire.writeArray([], oid),",
				why: "Always writing empty arrays in armField drops lock-key arm fields during binary COPY."
			}
		]
	}
)

interface NestedSumCase {
	readonly outcomes: ReadonlyArray<{ readonly id: string; readonly outcome: GradingOutcome }>
	readonly checkTamper: boolean
}

type NestedSumSituation =
	| "pending outer empty arm"
	| "graded with unassigned, standard, and custom+inet nested RubricRef"
	| "exempt with nested RubricRef"
	| "inner-before-outer DomainRefused order matches g.call"
	| "staged foreign-arm tamper refused by prepass"

const rubricRefOf =
	(arm: "unassigned" | "standard" | "custom"): Gen<RubricRef> =>
	(source) => {
		switch (arm) {
			case "unassigned":
				return { tag: "unassigned" }
			case "standard":
				return { tag: "standard", rubricId: source.draw(element(slugPool)) }
			case "custom":
				return {
					tag: "custom",
					rubricId: source.draw(element(slugPool)),
					origin: source.draw(anyInetGen),
					maxScore: source.draw(int(1, 100))
				}
		}
	}

const anyRubricRefGen: Gen<RubricRef> = (source) => {
	const arm = source.draw(element(["unassigned", "standard", "custom"] as const))
	return source.draw(rubricRefOf(arm))
}

const someTamper = weighted<boolean>([
	[1, () => true],
	[4, () => false]
])

const nestedSumCaseOf =
	(includeAllArms: boolean, checkTamperGen: Gen<boolean>): Gen<NestedSumCase> =>
	(source) => {
		const checkTamper = source.draw(checkTamperGen)
		if (includeAllArms) {
			return {
				outcomes: [
					{ id: "sub-0", outcome: { tag: "pending" } },
					{
						id: "sub-1",
						outcome: {
							tag: "graded",
							score: source.draw(int(0, 100)),
							rubric: { tag: "unassigned" }
						}
					},
					{
						id: "sub-2",
						outcome: {
							tag: "graded",
							score: source.draw(int(0, 100)),
							rubric: source.draw(rubricRefOf("standard"))
						}
					},
					{
						id: "sub-3",
						outcome: {
							tag: "graded",
							score: source.draw(int(0, 100)),
							rubric: source.draw(rubricRefOf("custom"))
						}
					},
					{
						id: "sub-4",
						outcome: {
							tag: "exempt",
							reason: "medical",
							fallback: source.draw(rubricRefOf("custom"))
						}
					},
					{
						id: "sub-5",
						outcome: {
							tag: "exempt",
							reason: "waived",
							fallback: source.draw(rubricRefOf("standard"))
						}
					},
					{
						id: "sub-6",
						outcome: {
							tag: "exempt",
							reason: "none",
							fallback: { tag: "unassigned" }
						}
					}
				],
				checkTamper
			}
		}
		const count = source.draw(int(2, 5))
		const outcomes: Array<{ readonly id: string; readonly outcome: GradingOutcome }> = []
		for (let i = 0; i < count; i += 1) {
			const arm = source.draw(element(["pending", "graded", "exempt"] as const))
			const outcome: GradingOutcome =
				arm === "pending"
					? { tag: "pending" }
					: arm === "graded"
						? {
								tag: "graded",
								score: source.draw(int(0, 100)),
								rubric: source.draw(anyRubricRefGen)
							}
						: { tag: "exempt", reason: `note-${String(i)}`, fallback: source.draw(anyRubricRefGen) }
			outcomes.push({ id: `sub-${String(i)}`, outcome })
		}
		return { outcomes, checkTamper }
	}

const nestedSumSpace = aimed<NestedSumCase, NestedSumSituation>(
	nestedSumCaseOf(false, someTamper),
	{
		"pending outer empty arm": nestedSumCaseOf(true, () => false),
		"graded with unassigned, standard, and custom+inet nested RubricRef": nestedSumCaseOf(
			true,
			() => false
		),
		"exempt with nested RubricRef": nestedSumCaseOf(true, () => false),
		"inner-before-outer DomainRefused order matches g.call": nestedSumCaseOf(false, () => false),
		"staged foreign-arm tamper refused by prepass": nestedSumCaseOf(false, () => true)
	}
)

/** Extracts the staging table identifier from `COPY <tableName> (...) FROM STDIN (FORMAT binary)`. */
const stageTableNameOf = (copySql: string): string => {
	const withoutPrefix = Str.replace("COPY ", "")(copySql)
	const spaceAt = Str.indexOf(" ")(withoutPrefix)
	return spaceAt._tag === "Some" ? Str.slice(0, spaceAt.value)(withoutPrefix) : withoutPrefix
}

/** Recursive 2-level nested sums stage, prepass (inner before outer), and round-trip identically to `g.call`. */
export const nestedSumsStagePrepassAndRoundTripIdenticallyToCall = property.explore(
	nestedSumSpace,
	{
		needs: { session: workerSession },
		check:
			({ session }, c: Case<NestedSumSituation>) =>
			(sample: NestedSumCase) =>
				Effect.gen(function* () {
					const { admin, services } = yield* session
					const scenario = Effect.gen(function* () {
						const docs = Arr.map(sample.outcomes, (s) => ({ submissions: [s] }))
						const loaded = yield* load(loadSubmissions, {}, docs, who).pipe(within)
						for (const doc of loaded.documents) {
							assert.equal(doc.tag, "Applied", "valid nested sum submission applied")
						}
						const afterLoad = yield* read(getSubmissions, {}, who).pipe(within)
						assert.equal(afterLoad.length, sample.outcomes.length, "loaded submission count")

						yield* Effect.promise(() => admin.query(resetSql))

						yield* write(addSubmissions, { submissions: sample.outcomes }, who).pipe(within)
						const afterCall = yield* read(getSubmissions, {}, who).pipe(within)
						assert.deepEqual(
							afterLoad,
							afterCall,
							"loadSubmissions nested sum binary COPY matches addSubmissions g.call exactly"
						)

						yield* Effect.promise(() => admin.query(resetSql))

						const bothInvalid: { readonly id: string; readonly outcome: GradingOutcome } = {
							id: "both-bad",
							outcome: {
								tag: "graded",
								score: -5,
								rubric: { tag: "custom", rubricId: "ok-1", origin: "10.0.0.1", maxScore: 0 }
							}
						}
						const innerSlugBad: { readonly id: string; readonly outcome: GradingOutcome } = {
							id: "inner-slug-bad",
							outcome: {
								tag: "exempt",
								reason: "bad-rubric",
								fallback: { tag: "standard", rubricId: "INVALID!" }
							}
						}
						const outerOnlyBad: { readonly id: string; readonly outcome: GradingOutcome } = {
							id: "outer-bad",
							outcome: {
								tag: "graded",
								score: -1,
								rubric: { tag: "standard", rubricId: "ok-2" }
							}
						}
						const goodRow = defined(sample.outcomes[0], "good submission")

						const callBothErr = yield* Effect.flip(
							write(addSubmissions, { submissions: [bothInvalid] }, who).pipe(within)
						)
						assert.equal(
							callBothErr._tag,
							"DomainRefused",
							"g.call refuses both-invalid nested sum"
						)

						const mixed = yield* load(
							loadSubmissions,
							{},
							[
								{ submissions: [goodRow] },
								{ submissions: [bothInvalid] },
								{ submissions: [innerSlugBad] },
								{ submissions: [outerOnlyBad] }
							],
							who
						).pipe(within)

						assert.equal(defined(mixed.documents[0], "doc 0").tag, "Applied", "good doc applied")

						const docBoth = defined(mixed.documents[1], "doc both-bad")
						assert.equal(docBoth.tag, "Refused", "both-bad doc refused")
						if (
							docBoth.tag === "Refused" &&
							docBoth.refusal._tag === "DomainRefused" &&
							callBothErr._tag === "DomainRefused"
						) {
							assert.equal(
								docBoth.refusal.domain,
								callBothErr.domain,
								"inner-before-outer prepass reports exact same DomainRefused domain as g.call (RubricRef before GradingOutcome)"
							)
							assert.equal(docBoth.refusal.domain, "RubricRef", "inner RubricRef check fires first")
						} else {
							assert.ok(false, "expected DomainRefused on both-bad doc")
						}

						const docInnerSlug = defined(mixed.documents[2], "doc inner-slug-bad")
						assert.equal(docInnerSlug.tag, "Refused", "inner Slug violation refused")
						if (docInnerSlug.tag === "Refused" && docInnerSlug.refusal._tag === "DomainRefused") {
							assert.equal(
								docInnerSlug.refusal.domain,
								"RubricRef",
								"inner Slug violation inside nested RubricRef names RubricRef domain"
							)
						} else {
							assert.ok(false, "expected DomainRefused(RubricRef) on inner-slug-bad doc")
						}

						const docOuter = defined(mixed.documents[3], "doc outer-bad")
						assert.equal(docOuter.tag, "Refused", "outer GradingOutcome check violation refused")
						if (docOuter.tag === "Refused" && docOuter.refusal._tag === "DomainRefused") {
							assert.equal(
								docOuter.refusal.domain,
								"GradingOutcome",
								"outer GradingOutcome domain named"
							)
						} else {
							assert.ok(false, "expected DomainRefused(GradingOutcome) on outer-bad doc")
						}
						c.note("inner-before-outer DomainRefused order matches g.call")

						if (sample.checkTamper) {
							const stageTable = stageTableNameOf(loadSubmissions.stagingTables[0].copy)
							const applySql = loadSubmissions.calls.worker.statement.text
							const tamperedRows = yield* Effect.acquireUseRelease(
								beginWorkerTx(admin),
								() =>
									Effect.gen(function* () {
										yield* Effect.promise(() =>
											admin.query(
												`INSERT INTO ${stageTable} (__o, __document, __settled, "id", c__0, c__1, c__2, c__3, c__4, c__5, c__6, c__7, c__8, c__9, c__10, c__11, c__12) VALUES (0, 0, false, 'tampered', 2, ARRAY[0]::int2[], '{}'::int4[], '{}'::inet[], '{}'::text[], '{}'::text[], '{}'::text[], '{}'::int2[], '{}'::int4[], '{}'::inet[], '{}'::text[], '{}'::text[], '{}'::int4[])`
											)
										)
										const res = yield* Effect.promise(() =>
											admin.query<{
												readonly l__80: number
												readonly l__82: string
												readonly l__95: string
											}>(applySql)
										)
										return res.rows
									}),
								() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))
							)
							assert.equal(tamperedRows.length, 1, "tampered foreign-arm row refused in prepass")
							const firstRefused = defined(tamperedRows[0], "tampered refusal row")
							assert.equal(firstRefused.l__82, "23514", "tampered foreign-arm row reports 23514")
							assert.equal(
								firstRefused.l__95,
								"GradingOutcome",
								"tampered foreign-arm row names outer GradingOutcome domain"
							)
							c.note("staged foreign-arm tamper refused by prepass")
						}

						if (Arr.some(sample.outcomes, (s) => s.outcome.tag === "pending")) {
							c.note("pending outer empty arm")
						}
						if (
							Arr.some(
								sample.outcomes,
								(s) => s.outcome.tag === "graded" && s.outcome.rubric.tag === "custom"
							)
						) {
							c.note("graded with unassigned, standard, and custom+inet nested RubricRef")
						}
						if (Arr.some(sample.outcomes, (s) => s.outcome.tag === "exempt")) {
							c.note("exempt with nested RubricRef")
						}
					})
					yield* Effect.provide(scenario, services)
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 g.call addSubmissions parity for 2-level nested sums and DomainRefused order"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original:
					"armIn: (value, tag, oid, next) =>\n\t\t\tinArm(value, tag) ? next(value, c) : wire.writeArray([], oid)",
				replacement: "armIn: (_value, _tag, oid, _next) => wire.writeArray([], oid)",
				why: "Always writing empty arrays in armIn drops all nested sum leaf fields during binary COPY."
			}
		]
	}
)
