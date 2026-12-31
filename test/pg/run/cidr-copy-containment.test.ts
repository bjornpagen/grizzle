/**
 * Live PostgreSQL 19 end-to-end verification of `g.cidr` binary COPY (`g.load` / `CopyDb`), `g.cidr` inside 1-level
 * and 2-level `g.sum` arms, refined `g.cidr` domains, `OrgAllowedCidr` primary-keyed by `(orgSourcedId, cidrBlock)`,
 * D6's `IpRestrictionRequiresEnabledCidr` denial constraint, exact `cidr` equality (`g.eq`), and IP-in-CIDR containment
 * (`g.netWithin` `<<=`, `g.netContains` `>>=`, `g.netStrictlyWithin` `<<`, `g.netStrictlyContains` `>>`,
 * `g.netOverlaps` `&&`, plus `IpRuleScope.cases` and `IpRuleScope.arm`).
 *
 * @unit `g.cidr` compiler lowering (`Lower.LoadStage`, `Emit.Codecs`, `Scalar.Sql`), `packages/run/src/network.ts`,
 *   and compiled `OrgAllowedCidr` + `OrgNetworkRule` programs against stock PostgreSQL 19
 * @scope one worker-scoped database clone of a compiled `OrgCidrPolicy` template database, reset via `rowsEmptied`
 *   between cases, exercised through one long-lived Node driver holding a `NodeDb.layer` (`QueryDb` + `CopyDb`).
 */

import { type Json, isArray, isObject, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	type PgMember,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	type Cause,
	Console,
	Deferred,
	Duration,
	Effect,
	FileSystem,
	Number as Num,
	Option,
	Queue,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { builtEngineSource } from "#cli/engine.ts"
import { runCli } from "#cli/main.ts"
import { type AdminConnection, AdminConnectionConfig } from "#run/layers.ts"
import { encodeNetwork, type NetworkAddress, parseCidr, parseInet } from "#run/network.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU a worker may spend building the `OrgCidrPolicy` template database and running `grizzle generate` + `migrate`.
 *
 * @limitKind provisional
 * @owner the CIDR binary COPY and containment test (test/pg/run/cidr-copy-containment.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of `OrgCidrPolicy` on one cluster member
 * @guards a stalled compile or migration holds a test worker without bound
 */
const templateBudgetMillis = 60_000

/**
 * Maximum seconds one driver round-trip over stdin/stdout may take per generated case.
 *
 * @limitKind provisional
 * @owner the CIDR binary COPY and containment test (test/pg/run/cidr-copy-containment.test.ts)
 * @unit seconds
 * @scope one generated case's `ask` exchange with the worker-scoped driver child
 * @guards a wedged query or binary COPY stream fails fast instead of hanging the worker
 */
const driverAskTimeoutSeconds = 20

const rootName = "OrgCidrPolicy"

const configText = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`	modules: ["org-cidr.schema.ts"],`,
		`	planAdvice: "on",`,
		`	installer: "bootstrapSuperuser",`,
		`	retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const schemaText = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`const OrgSourcedId = g.refinement("OrgSourcedId", g.str.bytes(64))`,
		`const ShortText = g.refinement("ShortText", g.str.bytes(128))`,
		`const AllowedRangeCidr = g.checkedRefinement("AllowedRangeCidr", g.cidr, (v) =>`,
		`	g.or(`,
		`		g.netWithin(v, g.typed(g.cidr, "10.0.0.0/8")),`,
		`		g.netWithin(v, g.typed(g.cidr, "192.168.0.0/16")),`,
		`		g.netWithin(v, g.typed(g.cidr, "2001:db8::/32"))`,
		`	)`,
		`)`,
		`const OrgPolicyLockGroup = g.lockGroup(`,
		`	"OrgPolicyLockGroup",`,
		`	{ orgSourcedId: OrgSourcedId },`,
		`	g.anyFirstInsert,`,
		`	g.keyed,`,
		`	g.kept`,
		`)`,
		`export const OrgPolicy = g.mutable(`,
		`	OrgPolicyLockGroup,`,
		`	"OrgPolicy",`,
		`	{`,
		`		orgSourcedId: OrgSourcedId,`,
		`		name: ShortText,`,
		`		ipRestrictionEnabled: g.bool,`,
		`		active: g.bool`,
		`	},`,
		`	(p) => [p.orgSourcedId]`,
		`)`,
		`export const OrgAllowedCidr = g.mutable(`,
		`	OrgPolicyLockGroup,`,
		`	"OrgAllowedCidr",`,
		`	{`,
		`		orgSourcedId: OrgSourcedId,`,
		`		cidrBlock: g.cidr,`,
		`		label: ShortText,`,
		`		enabled: g.bool,`,
		`		addedAt: g.timestamp`,
		`	},`,
		`	(c) => [c.orgSourcedId, c.cidrBlock]`,
		`)`,
		`const IpRuleScopeKind = g.enumeration("IpRuleScopeKind", ["unrestricted", "subnet", "host"])`,
		`export const IpRuleScope = g.sum(`,
		`	"IpRuleScope",`,
		`	IpRuleScopeKind,`,
		`	{`,
		`		unrestricted: {},`,
		`		subnet: { block: g.cidr, note: ShortText },`,
		`		host: { addr: g.inet }`,
		`	},`,
		`	{ unrestricted: g.noCheck, subnet: g.noCheck, host: g.noCheck }`,
		`)`,
		`const NestedCidrKind = g.enumeration("NestedCidrKind", ["none", "prefix"])`,
		`export const NestedCidr = g.sum(`,
		`	"NestedCidr",`,
		`	NestedCidrKind,`,
		`	{`,
		`		none: {},`,
		`		prefix: { block: g.cidr, label: ShortText }`,
		`	},`,
		`	{ none: g.noCheck, prefix: g.noCheck }`,
		`)`,
		`const NestedCidrScopeKind = g.enumeration("NestedCidrScopeKind", ["open", "scoped"])`,
		`export const NestedCidrScope = g.sum(`,
		`	"NestedCidrScope",`,
		`	NestedCidrScopeKind,`,
		`	{`,
		`		open: {},`,
		`		scoped: { inner: NestedCidr }`,
		`	},`,
		`	{ open: g.noCheck, scoped: g.noCheck }`,
		`)`,
		`export const OrgNetworkRule = g.mutable(`,
		`	OrgPolicyLockGroup,`,
		`	"OrgNetworkRule",`,
		`	g.withComputed(`,
		`		{`,
		`			orgSourcedId: OrgSourcedId,`,
		`			ruleId: ShortText,`,
		`			scope: IpRuleScope,`,
		`			nestedScope: NestedCidrScope,`,
		`			refinedBlock: AllowedRangeCidr`,
		`		},`,
		`		(r) => ({`,
		`			scopeDigest: g.computed(g.sha256, g.sumDigest(r.scope)),`,
		`			ruleDigest: g.computed(g.sha256, g.framedSha256(r.orgSourcedId, r.scope, r.refinedBlock))`,
		`		})`,
		`	),`,
		`	(r) => [r.orgSourcedId, r.ruleId]`,
		`)`,
		`export const ${rootName} = g.schema(`,
		`	"${rootName}",`,
		`	[OrgPolicy, OrgAllowedCidr, OrgNetworkRule],`,
		`	[`,
		`		OrgPolicyLockGroup,`,
		`		g.inclusion(`,
		`			"OrgAllowedCidrHasPolicy",`,
		`			g.hidden,`,
		`			g.on(OrgAllowedCidr, (c) => [c.orgSourcedId]),`,
		`			g.on(OrgPolicy, (p) => [p.orgSourcedId])`,
		`		),`,
		`		g.inclusion(`,
		`			"OrgNetworkRuleHasPolicy",`,
		`			g.hidden,`,
		`			g.on(OrgNetworkRule, (n) => [n.orgSourcedId]),`,
		`			g.on(OrgPolicy, (p) => [p.orgSourcedId])`,
		`		),`,
		`		g.denialConstraint("IpRestrictionRequiresEnabledCidr", g.hidden, (r) => {`,
		`			const { o } = r.vars({ o: OrgPolicy })`,
		`			return r`,
		`				.atom(OrgPolicy, { orgSourcedId: o.orgSourcedId, ipRestrictionEnabled: true })`,
		`				.select(r.antijoin(OrgAllowedCidr, { orgSourcedId: o.orgSourcedId, enabled: true }))`,
		`				.project({ orgSourcedId: o.orgSourcedId })`,
		`		})`,
		`	]`,
		`)`,
		`export const listOrgAllowedCidrs = g`,
		`	.query("listOrgAllowedCidrs", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId })`,
		`	.rule((r, p) => {`,
		`		const { c } = r.vars({ c: OrgAllowedCidr })`,
		`		return r`,
		`			.atom(OrgAllowedCidr, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock,`,
		`				label: c.label,`,
		`				enabled: c.enabled,`,
		`				addedAt: c.addedAt`,
		`			})`,
		`			.project({`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock,`,
		`				label: c.label,`,
		`				enabled: c.enabled,`,
		`				addedAt: c.addedAt`,
		`			})`,
		`	})`,
		`	.orderBy((h) => [g.asc(h.cidrBlock)])`,
		`export const getOrgAllowedCidrExact = g`,
		`	.query("getOrgAllowedCidrExact", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId, cidrBlock: g.cidr })`,
		`	.rule((r, p) => {`,
		`		const { c } = r.vars({ c: OrgAllowedCidr })`,
		`		return r`,
		`			.atom(OrgAllowedCidr, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock,`,
		`				label: c.label,`,
		`				enabled: c.enabled,`,
		`				addedAt: c.addedAt`,
		`			})`,
		`			.select(g.eq(c.cidrBlock, p.cidrBlock))`,
		`			.project({`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock,`,
		`				label: c.label,`,
		`				enabled: c.enabled,`,
		`				addedAt: c.addedAt`,
		`			})`,
		`	})`,
		`export const findMatchingCidrsWithin = g`,
		`	.query("findMatchingCidrsWithin", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId, clientIp: g.inet })`,
		`	.rule((r, p) => {`,
		`		const { c } = r.vars({ c: OrgAllowedCidr })`,
		`		return r`,
		`			.atom(OrgAllowedCidr, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock,`,
		`				label: c.label,`,
		`				enabled: true`,
		`			})`,
		`			.select(g.netWithin(p.clientIp, c.cidrBlock))`,
		`			.project({ cidrBlock: c.cidrBlock, label: c.label })`,
		`	})`,
		`	.orderBy((h) => [g.asc(h.cidrBlock)])`,
		`export const findMatchingCidrsContains = g`,
		`	.query("findMatchingCidrsContains", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId, clientIp: g.inet })`,
		`	.rule((r, p) => {`,
		`		const { c } = r.vars({ c: OrgAllowedCidr })`,
		`		return r`,
		`			.atom(OrgAllowedCidr, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock,`,
		`				label: c.label,`,
		`				enabled: true`,
		`			})`,
		`			.select(g.netContains(c.cidrBlock, p.clientIp))`,
		`			.project({ cidrBlock: c.cidrBlock, label: c.label })`,
		`	})`,
		`	.orderBy((h) => [g.asc(h.cidrBlock)])`,
		`export const matchingOrgForIp = g`,
		`	.query("matchingOrgForIp", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId, clientIp: g.inet })`,
		`	.rule((r, p) => {`,
		`		const { c } = r.vars({ c: OrgAllowedCidr })`,
		`		return r`,
		`			.atom(OrgAllowedCidr, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock,`,
		`				enabled: true`,
		`			})`,
		`			.select(g.netWithin(p.clientIp, c.cidrBlock))`,
		`			.project({ orgSourcedId: p.orgSourcedId })`,
		`	})`,
		`export const checkOrgAllowsIp = g`,
		`	.query("checkOrgAllowsIp", ${rootName})`,
		`	.over([matchingOrgForIp], {})`,
		`	.rule((r, p, [matchedOrg]) => {`,
		`		const { o } = r.vars({ o: OrgPolicy })`,
		`		const matched = r.semijoin(matchedOrg, { orgSourcedId: p.orgSourcedId })`,
		`		return r`,
		`			.atom(OrgPolicy, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				ipRestrictionEnabled: o.ipRestrictionEnabled`,
		`			})`,
		`			.project({`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				ipRestrictionEnabled: o.ipRestrictionEnabled,`,
		`				hasMatchingCidr: matched,`,
		`				allowed: g.cond(g.or(g.not(o.ipRestrictionEnabled), matched), g.bool.of(true), g.bool.of(false))`,
		`			})`,
		`	})`,
		`export const compareOrgCidrsAgainstProbe = g`,
		`	.query("compareOrgCidrsAgainstProbe", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId, probeCidr: g.cidr })`,
		`	.rule((r, p) => {`,
		`		const { c } = r.vars({ c: OrgAllowedCidr })`,
		`		return r`,
		`			.atom(OrgAllowedCidr, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				cidrBlock: c.cidrBlock`,
		`			})`,
		`			.project({`,
		`				cidrBlock: c.cidrBlock,`,
		`				isEq: g.cond(g.eq(c.cidrBlock, p.probeCidr), g.bool.of(true), g.bool.of(false)),`,
		`				isWithin: g.netWithin(c.cidrBlock, p.probeCidr),`,
		`				isStrictlyWithin: g.netStrictlyWithin(c.cidrBlock, p.probeCidr),`,
		`				isContains: g.netContains(c.cidrBlock, p.probeCidr),`,
		`				isStrictlyContains: g.netStrictlyContains(c.cidrBlock, p.probeCidr),`,
		`				isOverlaps: g.netOverlaps(c.cidrBlock, p.probeCidr)`,
		`			})`,
		`	})`,
		`	.orderBy((h) => [g.asc(h.cidrBlock)])`,
		`export const listOrgNetworkRules = g`,
		`	.query("listOrgNetworkRules", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId })`,
		`	.rule((r, p) => {`,
		`		const { n } = r.vars({ n: OrgNetworkRule })`,
		`		return r`,
		`			.atom(OrgNetworkRule, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				ruleId: n.ruleId,`,
		`				scope: n.scope,`,
		`				nestedScope: n.nestedScope,`,
		`				refinedBlock: n.refinedBlock,`,
		`				scopeDigest: n.scopeDigest,`,
		`				ruleDigest: n.ruleDigest`,
		`			})`,
		`			.project({`,
		`				ruleId: n.ruleId,`,
		`				scope: n.scope,`,
		`				nestedScope: n.nestedScope,`,
		`				refinedBlock: n.refinedBlock,`,
		`				scopeDigest: n.scopeDigest,`,
		`				ruleDigest: n.ruleDigest`,
		`			})`,
		`	})`,
		`	.orderBy((h) => [g.asc(h.ruleId)])`,
		`export const findMatchingOrgNetworkRules = g`,
		`	.query("findMatchingOrgNetworkRules", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId, clientIp: g.inet })`,
		`	.rule((r, p) => {`,
		`		const { n } = r.vars({ n: OrgNetworkRule })`,
		`		return r`,
		`			.atom(OrgNetworkRule, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				ruleId: n.ruleId,`,
		`				scope: n.scope`,
		`			})`,
		`			.select(`,
		`				IpRuleScope.cases(n.scope, {`,
		`					unrestricted: () => g.bool.of(true),`,
		`					subnet: (s) => g.netWithin(p.clientIp, s.block),`,
		`					host: (h) => g.netWithin(p.clientIp, h.addr)`,
		`				})`,
		`			)`,
		`			.project({ ruleId: n.ruleId, scope: n.scope })`,
		`	})`,
		`	.orderBy((h) => [g.asc(h.ruleId)])`,
		`export const listSubnetScopeMatches = g`,
		`	.query("listSubnetScopeMatches", ${rootName})`,
		`	.params({ orgSourcedId: OrgSourcedId, clientIp: g.inet })`,
		`	.rule((r, p) => {`,
		`		const { n } = r.vars({ n: OrgNetworkRule })`,
		`		const { sub } = r.vars({ sub: IpRuleScope.arm(n.scope, "subnet") })`,
		`		return r`,
		`			.atom(OrgNetworkRule, {`,
		`				orgSourcedId: p.orgSourcedId,`,
		`				ruleId: n.ruleId,`,
		`				scope: n.scope`,
		`			})`,
		`			.atom(IpRuleScope.arm(n.scope, "subnet"), { block: sub.block, note: sub.note })`,
		`			.select(g.netContains(sub.block, p.clientIp))`,
		`			.project({ ruleId: n.ruleId, block: sub.block, note: sub.note })`,
		`	})`,
		`	.orderBy((h) => [g.asc(h.ruleId)])`,
		`export const writeOrgCidrBundle = g.updateProgram(`,
		`	"writeOrgCidrBundle",`,
		`	${rootName},`,
		`	g.call,`,
		`	g`,
		`		.transition(${rootName})`,
		`		.params({`,
		`			policies: g.tuplesOf(OrgPolicy),`,
		`			cidrs: g.tuplesOf(OrgAllowedCidr),`,
		`			rules: g.tuplesOf(OrgNetworkRule)`,
		`		})`,
		`		.changes((u, p) => [`,
		`			u.insert(OrgPolicy, p.policies),`,
		`			u.insert(OrgAllowedCidr, p.cidrs),`,
		`			u.insert(OrgNetworkRule, p.rules)`,
		`		]),`,
		`	[],`,
		`	[],`,
		`	() => []`,
		`)`,
		`export const loadOrgCidrBundle = g.updateProgram(`,
		`	"loadOrgCidrBundle",`,
		`	${rootName},`,
		`	g.load,`,
		`	g`,
		`		.transition(${rootName})`,
		`		.params({`,
		`			policies: g.tuplesOf(OrgPolicy),`,
		`			cidrs: g.tuplesOf(OrgAllowedCidr),`,
		`			rules: g.tuplesOf(OrgNetworkRule)`,
		`		})`,
		`		.changes((u, p) => [`,
		`			u.insert(OrgPolicy, p.policies),`,
		`			u.insert(OrgAllowedCidr, p.cidrs),`,
		`			u.insert(OrgNetworkRule, p.rules)`,
		`		]),`,
		`	[],`,
		`	[],`,
		`	() => []`,
		`)`,
		`export const updateOrgAllowedCidr = g.updateProgram(`,
		`	"updateOrgAllowedCidr",`,
		`	${rootName},`,
		`	g.call,`,
		`	g`,
		`		.transition(${rootName})`,
		`		.params({ orgSourcedId: OrgSourcedId, cidrBlock: g.cidr, label: ShortText, enabled: g.bool })`,
		`		.changes((u, p) => [`,
		`			u.update(OrgAllowedCidr, (r) =>`,
		`				r.project({`,
		`					orgSourcedId: p.orgSourcedId,`,
		`					cidrBlock: p.cidrBlock,`,
		`					label: p.label,`,
		`					enabled: p.enabled`,
		`				})`,
		`			)`,
		`		]),`,
		`	[],`,
		`	[],`,
		`	() => []`,
		`)`,
		`export const deleteOrgAllowedCidr = g.updateProgram(`,
		`	"deleteOrgAllowedCidr",`,
		`	${rootName},`,
		`	g.call,`,
		`	g`,
		`		.transition(${rootName})`,
		`		.params({ orgSourcedId: OrgSourcedId, cidrBlock: g.cidr })`,
		`		.changes((u, p) => [`,
		`			u.delete(OrgAllowedCidr, (r) =>`,
		`				r.project({ orgSourcedId: p.orgSourcedId, cidrBlock: p.cidrBlock })`,
		`			)`,
		`		]),`,
		`	[],`,
		`	[],`,
		`	() => []`,
		`)`,
		`export const staff = g.principal(`,
		`	"staff",`,
		`	${rootName},`,
		`	[],`,
		`	[`,
		`		listOrgAllowedCidrs,`,
		`		getOrgAllowedCidrExact,`,
		`		findMatchingCidrsWithin,`,
		`		findMatchingCidrsContains,`,
		`		matchingOrgForIp,`,
		`		checkOrgAllowsIp,`,
		`		compareOrgCidrsAgainstProbe,`,
		`		listOrgNetworkRules,`,
		`		findMatchingOrgNetworkRules,`,
		`		listSubnetScopeMatches`,
		`	],`,
		`	[writeOrgCidrBundle, loadOrgCidrBundle, updateOrgAllowedCidr, deleteOrgAllowedCidr],`,
		`	[],`,
		`	[],`,
		`	[`,
		`		g.policy(OrgPolicy, g.allTuples),`,
		`		g.policy(OrgAllowedCidr, g.allTuples),`,
		`		g.policy(OrgNetworkRule, g.allTuples)`,
		`	],`,
		`	[],`,
		`	[]`,
		`)`,
		`export const app = g.loginRole("app", ${rootName}, [staff], 8, 15_000)`
	],
	"\n"
)

const driverScript = Arr.join(
	[
		`import { createInterface } from "node:readline"`,
		`import { Effect, Exit, Layer, Scope } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./org-cidr.schema.g.js"`,
		`const dbLayer = Layer.mergeAll(G.NodeDb.layer({`,
		`	login: T.app,`,
		`	deploymentId: "cidr-copy-containment-e2e",`,
		`	reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE },`,
		`	credential: { tag: "Peer" },`,
		`	host: { tag: "LongLived" }`,
		`}), G.noSqlTools)`,
		`const who = G.principal(T.app.roles.staff, {})`,
		`const toCidrRow = (r) => ({`,
		`	orgSourcedId: r.orgSourcedId,`,
		`	cidrBlock: r.cidrBlock,`,
		`	label: r.label,`,
		`	enabled: r.enabled,`,
		`	addedAt: BigInt(r.addedAt)`,
		`})`,
		`const ser = (v) => JSON.stringify(v, (_, x) => typeof x === "bigint" ? x.toString() : x instanceof Uint8Array ? x.toHex() : x)`,
		`const tagOf = (res) => res._tag === "Success" ? { tag: "ok", value: res.success } : { tag: "err", errTag: res.failure._tag, message: res.failure.message ?? "", constraint: res.failure.constraint ?? "", schema: res.failure.schema ?? "", domain: res.failure.domain ?? "", fault: res.failure.fault ?? null, violating: res.failure.violating ?? null }`,
		`const step = (op) => Effect.result(op).pipe(G.Deadline.within("15 seconds"), Effect.map(tagOf))`,
		`const scope = Effect.runSync(Scope.make())`,
		`const services = await Effect.runPromise(Layer.buildWithScope(dbLayer, scope))`,
		`const rl = createInterface({ input: process.stdin })`,
		`try {`,
		`	for await (const line of rl) {`,
		`		if (line.trim() === "") continue`,
		`		const req = JSON.parse(line)`,
		`		if (req.op === "meta") {`,
		`			console.log("@@JSON@@" + ser({`,
		`				exact: T.getOrgAllowedCidrExact.prepared.statement,`,
		`				within: T.findMatchingCidrsWithin.prepared.statement,`,
		`				contains: T.findMatchingCidrsContains.prepared.statement,`,
		`				allows: T.checkOrgAllowsIp.prepared.statement,`,
		`				compare: T.compareOrgCidrsAgainstProbe.prepared.statement,`,
		`				casesRules: T.findMatchingOrgNetworkRules.prepared.statement,`,
		`				armRules: T.listSubnetScopeMatches.prepared.statement,`,
		`				staging: T.loadOrgCidrBundle.stagingTables.map((s) => ({ copy: s.copy, columns: s.columns }))`,
		`			}))`,
		`			continue`,
		`		}`,
		`		const out = await Effect.runPromise(Effect.gen(function* () {`,
		`			const cidrs = req.cidrs.map(toCidrRow)`,
		`			const loadMain = yield* step(G.load(T.loadOrgCidrBundle, {}, [{ policies: [req.policy], cidrs, rules: req.rules }], who))`,
		`			const afterLoadCidrs = yield* step(G.read(T.listOrgAllowedCidrs, { orgSourcedId: req.policy.orgSourcedId }, who))`,
		`			const afterLoadRules = yield* step(G.read(T.listOrgNetworkRules, { orgSourcedId: req.policy.orgSourcedId }, who))`,
		`			const canonEnabledCidr = afterLoadCidrs.tag === "ok" ? (afterLoadCidrs.value.find((r) => r.enabled)?.cidrBlock ?? cidrs[0].cidrBlock) : cidrs[0].cidrBlock`,
		`			const replaySame = yield* step(G.load(T.loadOrgCidrBundle, {}, [{ policies: [req.policy], cidrs: [{ ...cidrs[0], cidrBlock: canonEnabledCidr }], rules: [] }], who))`,
		`			const replayConflict = yield* step(G.load(T.loadOrgCidrBundle, {}, [{ policies: [], cidrs: [{ ...cidrs[0], label: "conflicting-label" }], rules: [] }], who))`,
		`			const mixedLoad = yield* step(G.load(T.loadOrgCidrBundle, {}, [`,
		`				{ policies: [req.badDomainPolicy], cidrs: [], rules: [req.badDomainRule] },`,
		`				{ policies: [req.noCidrRestrictedPolicy], cidrs: [], rules: [] },`,
		`				{ policies: [req.unrestrictedPolicy], cidrs: [], rules: [] }`,
		`			], who))`,
		`			const exactHit = yield* step(G.read(T.getOrgAllowedCidrExact, { orgSourcedId: req.policy.orgSourcedId, cidrBlock: req.exactHitCidr }, who))`,
		`			const exactMiss = yield* step(G.read(T.getOrgAllowedCidrExact, { orgSourcedId: req.policy.orgSourcedId, cidrBlock: req.exactMissCidr }, who))`,
		`			const withinHits = yield* step(G.read(T.findMatchingCidrsWithin, { orgSourcedId: req.policy.orgSourcedId, clientIp: req.clientIp }, who))`,
		`			const containsHits = yield* step(G.read(T.findMatchingCidrsContains, { orgSourcedId: req.policy.orgSourcedId, clientIp: req.clientIp }, who))`,
		`			const allowsRestricted = yield* step(G.read(T.checkOrgAllowsIp, { orgSourcedId: req.policy.orgSourcedId, clientIp: req.clientIp }, who))`,
		`			const allowsUnrestricted = yield* step(G.read(T.checkOrgAllowsIp, { orgSourcedId: req.unrestrictedPolicy.orgSourcedId, clientIp: req.clientIp }, who))`,
		`			const netCompare = yield* step(G.read(T.compareOrgCidrsAgainstProbe, { orgSourcedId: req.policy.orgSourcedId, probeCidr: req.probeCidr }, who))`,
		`			const matchedRulesCases = yield* step(G.read(T.findMatchingOrgNetworkRules, { orgSourcedId: req.policy.orgSourcedId, clientIp: req.clientIp }, who))`,
		`			const matchedSubnetsArm = yield* step(G.read(T.listSubnetScopeMatches, { orgSourcedId: req.policy.orgSourcedId, clientIp: req.clientIp }, who))`,
		`			const updated = yield* step(G.write(T.updateOrgAllowedCidr, { orgSourcedId: req.policy.orgSourcedId, cidrBlock: req.updateTargetCidr, label: "updated-label", enabled: true }, who))`,
		`			const afterUpdateExact = yield* step(G.read(T.getOrgAllowedCidrExact, { orgSourcedId: req.policy.orgSourcedId, cidrBlock: req.updateTargetCidr }, who))`,
		`			const deleteLastRefused = yield* step(G.write(T.deleteOrgAllowedCidr, { orgSourcedId: req.policy.orgSourcedId, cidrBlock: req.singleEnabledCidr }, who))`,
		`			const deleteDisabledOk = yield* step(G.write(T.deleteOrgAllowedCidr, { orgSourcedId: req.policy.orgSourcedId, cidrBlock: req.disabledCidr }, who))`,
		`			const badHostLoadRoot = yield* step(G.load(T.loadOrgCidrBundle, {}, [{ policies: [], cidrs: [{ ...cidrs[0], cidrBlock: req.badHostCidr }], rules: [] }], who))`,
		`			const badHostCallRoot = yield* step(G.write(T.writeOrgCidrBundle, { policies: [], cidrs: [{ ...cidrs[0], cidrBlock: req.badHostCidr }], rules: [] }, who))`,
		`			const badHostLoadSum = yield* step(G.load(T.loadOrgCidrBundle, {}, [{ policies: [], cidrs: [], rules: [{ ...req.rules[0], ruleId: "bad-sum", scope: { tag: "subnet", block: req.badHostCidr, note: "bad" } }] }], who))`,
		`			const badHostLoadNested = yield* step(G.load(T.loadOrgCidrBundle, {}, [{ policies: [], cidrs: [], rules: [{ ...req.rules[0], ruleId: "bad-nested", nestedScope: { tag: "scoped", inner: { tag: "prefix", block: req.badHostCidr, label: "bad" } } }] }], who))`,
		`			const badHostQuery = yield* step(G.read(T.getOrgAllowedCidrExact, { orgSourcedId: req.policy.orgSourcedId, cidrBlock: req.badHostCidr }, who))`,
		`			const parityCall = yield* step(G.write(T.writeOrgCidrBundle, { policies: [req.parityPolicy], cidrs: req.parityCidrs.map(toCidrRow), rules: req.parityRules }, who))`,
		`			const afterCallCidrs = yield* step(G.read(T.listOrgAllowedCidrs, { orgSourcedId: req.parityPolicy.orgSourcedId }, who))`,
		`			const afterCallRules = yield* step(G.read(T.listOrgNetworkRules, { orgSourcedId: req.parityPolicy.orgSourcedId }, who))`,
		`			return { loadMain, afterLoadCidrs, afterLoadRules, replaySame, replayConflict, mixedLoad, exactHit, exactMiss, withinHits, containsHits, allowsRestricted, allowsUnrestricted, netCompare, matchedRulesCases, matchedSubnetsArm, updated, afterUpdateExact, deleteLastRefused, deleteDisabledOk, badHostLoadRoot, badHostCallRoot, badHostLoadSum, badHostLoadNested, badHostQuery, parityCall, afterCallCidrs, afterCallRules }`,
		`		}).pipe(Effect.provide(services)))`,
		`		console.log("@@JSON@@" + ser(out))`,
		`	}`,
		`} finally {`,
		`	await Effect.runPromise(Scope.close(scope, Exit.void))`,
		`}`
	],
	"\n"
)

interface CidrSession {
	readonly admin: Pg.Client
	readonly ask: (payload: string) => Effect.Effect<Json>
}

const adminConnectionFor = (member: PgMember, database: string): AdminConnection => ({
	tag: "Explicit",
	reach: { tag: "Socket", directory: member.socket, port: member.port, database },
	role: bootstrapSuperuser(),
	credential: { tag: "Peer" }
})

const writeProjectFiles = (dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* Effect.orDie(fs.writeFileString(`${dir}/grizzle.config.ts`, configText))
		yield* Effect.orDie(fs.writeFileString(`${dir}/org-cidr.schema.ts`, schemaText))
		yield* Effect.orDie(fs.symlink(`${repoRoot}/node_modules`, `${dir}/node_modules`))
	})

const captureConsole = () => {
	const lines: Array<string> = []
	const record = (...args: ReadonlyArray<unknown>): void => {
		lines.push(Arr.join(Arr.map(args, String), " "))
	}
	const noop = (): void => undefined
	const service: Console.Console = {
		assert: noop,
		clear: noop,
		count: noop,
		countReset: noop,
		debug: noop,
		dir: noop,
		dirxml: noop,
		error: record,
		group: noop,
		groupCollapsed: noop,
		groupEnd: noop,
		info: noop,
		log: record,
		table: noop,
		time: noop,
		timeEnd: noop,
		timeLog: noop,
		trace: noop,
		warn: record
	}
	return { service, lines: (): string => Arr.join(lines, "\n") }
}

const superuserConnect = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database,
		types: { getTypeParser: () => (text: string) => text }
	})
	return client.connect().then(() => client)
}

const explainAdviceOnPg19 = (
	client: Pg.Client,
	stmtName: string,
	advice: string,
	sql: string,
	executeSql: string,
	expectedSubstring: string
): Effect.Effect<void> =>
	Effect.gen(function* () {
		yield* Effect.promise(() => client.query("LOAD 'pg_plan_advice'"))
		yield* Effect.promise(() => client.query("SET search_path = pg_catalog, pg_temp"))
		yield* Effect.promise(() => client.query("SET plan_cache_mode = force_generic_plan"))
		yield* Effect.promise(() => client.query("SET pg_plan_advice.always_store_advice_details = on"))
		yield* Effect.promise(() =>
			client.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)", [advice])
		)
		yield* Effect.promise(() => client.query(`PREPARE ${stmtName} AS ${sql}`))
		const res = yield* Effect.promise(() =>
			client.query<{ readonly "QUERY PLAN": string }>(
				`EXPLAIN (PLAN_ADVICE, FORMAT JSON) ${executeSql}`
			)
		)
		yield* Effect.promise(() => client.query(`DEALLOCATE ${stmtName}`))
		const planText = Arr.join(
			Arr.map(res.rows, (r) => r["QUERY PLAN"]),
			"\n"
		)
		assert.ok(
			Str.includes(expectedSubstring)(planText),
			`expected "${expectedSubstring}" in plan for ${stmtName}, got:\n${planText}`
		)
		assert.ok(
			!Str.includes("/* not matched */")(planText) &&
				!Str.includes("/* matched, failed */")(planText) &&
				!Str.includes("/* inapplicable */")(planText),
			`expected zero failed/unmatched plan advice items for ${stmtName}, got:\n${planText}`
		)
	})

const cidrTemplate = Template.database({
	declaredIn: import.meta,
	name: "cidr-copy-containment-installed",
	content: "OrgCidrPolicy compiled and migrated via grizzle-compile on PostgreSQL 19",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const dir = yield* Effect.orDie(fs.makeTempDirectoryScoped({ prefix: "grizzle-cidr-tpl-" }))
				yield* writeProjectFiles(dir)
				const engineSource = builtEngineSource(`${repoRoot}/compiler/build/exec/grizzle-compile`)
				const admin = adminConnectionFor(target.member, target.name)
				const run = (argv: ReadonlyArray<string>) => {
					const cap = captureConsole()
					return runCli(argv, dir, engineSource).pipe(
						Effect.provideService(Console.Console, cap.service),
						Effect.provideService(AdminConnectionConfig, admin),
						Effect.map((status) => ({ status, out: cap.lines() }))
					)
				}
				const gen = yield* run(["generate", "grizzle.config.ts"])
				assert.equal(gen.status, 0, `grizzle generate: ${gen.out}`)
				const draft = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
				assert.equal(draft.status, 0, `grizzle migrate new: ${draft.out}`)
				const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
				assert.equal(applied.status, 0, `grizzle migrate: ${applied.out}`)
			})
		)
})

const resetSql = Arr.join(
	rowsEmptied([
		`"${rootName}"."OrgNetworkRule"`,
		`"${rootName}"."OrgAllowedCidr"`,
		`"${rootName}"."OrgPolicy"`,
		`"__grizzle__${rootName}".plan_verdict`,
		`"__grizzle__${rootName}".binding_lease`
	]),
	";\n"
)

const sessionKey = `test/pg/run/cidr-copy-containment.test.ts#session ${cidrTemplate.key}`

const memberObj = (j: Json, key: string): Json => {
	assert.ok(isObject(j), `expected JSON object for ${key}`)
	const found = isObject(j) ? j.members.get(key) : undefined
	return defined(found, `missing JSON member ${key}`)
}

const memberStr = (j: Json, key: string): string => {
	const v = memberObj(j, key)
	assert.ok(typeof v === "string", `expected string at ${key}`)
	return typeof v === "string" ? v : ""
}

const memberBool = (j: Json, key: string): boolean => {
	const v = memberObj(j, key)
	assert.ok(typeof v === "boolean", `expected boolean at ${key}`)
	return typeof v === "boolean" ? v : false
}

const memberArr = (j: Json, key: string): ReadonlyArray<Json> => {
	const v = memberObj(j, key)
	assert.ok(isArray(v), `expected array at ${key}`)
	return isArray(v) ? v.items : []
}

const cidrSessionNeed: DatabaseNeed<CidrSession> = {
	key: sessionKey,
	template: cidrTemplate,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const opened = yield* cidrTemplate.open
			const clone = yield* opened.clone
			const dir = yield* Effect.orDie(fs.makeTempDirectoryScoped({ prefix: "grizzle-cidr-run-" }))
			yield* writeProjectFiles(dir)
			const engineSource = builtEngineSource(`${repoRoot}/compiler/build/exec/grizzle-compile`)
			const genCap = captureConsole()
			const genStatus = yield* runCli(["generate", "grizzle.config.ts"], dir, engineSource).pipe(
				Effect.provideService(Console.Console, genCap.service),
				Effect.provideService(AdminConnectionConfig, adminConnectionFor(clone.member, clone.name))
			)
			assert.equal(genStatus, 0, `grizzle generate for worker failed: ${genCap.lines()}`)
			yield* Effect.orDie(fs.writeFileString(`${dir}/driver.mjs`, driverScript))

			const admin = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () => superuserConnect(clone.member, clone.name),
					catch: (cause) =>
						NeedFailed.make({ need: sessionKey, message: `admin connect: ${String(cause)}` })
				}),
				(c) => Effect.ignore(Effect.promise(() => c.end()))
			)

			const stdinQueue = yield* Queue.unbounded<Uint8Array, Cause.Done>()
			const pending: Array<Deferred.Deferred<string>> = []
			const stdoutLines: Array<string> = []
			const stderrChunks: Array<string> = []
			const childHandle = yield* Effect.orDie(
				spawner.spawn(
					ChildProcess.make(process.execPath, [`${dir}/driver.mjs`], {
						cwd: dir,
						env: {
							PGHOST: clone.member.socket,
							PGPORT: String(clone.member.port),
							PGDATABASE: clone.name
						},
						stdin: { stream: Stream.fromQueue(stdinQueue) }
					})
				)
			)
			let buf = ""
			yield* Effect.forkScoped(
				childHandle.stdout.pipe(
					Stream.decodeText,
					Stream.runForEach((chunk) =>
						Effect.gen(function* () {
							buf += chunk
							let found = Str.indexOf("\n")(buf)
							while (Option.isSome(found)) {
								const idx = found.value
								const line = Str.slice(0, idx)(buf)
								buf = Str.slice(idx + 1)(buf)
								if (Str.startsWith("@@JSON@@")(line)) {
									const waiter = pending.shift()
									if (waiter !== undefined) {
										yield* Deferred.succeed(waiter, Str.slice(8)(line))
									}
								} else if (line !== "") {
									stdoutLines.push(line)
								}
								found = Str.indexOf("\n")(buf)
							}
						})
					)
				)
			)
			yield* Effect.forkScoped(
				childHandle.stderr.pipe(
					Stream.decodeText,
					Stream.runForEach((chunk) =>
						Effect.sync(() => {
							stderrChunks.push(chunk)
						})
					)
				)
			)
			yield* Effect.forkScoped(
				childHandle.exitCode.pipe(
					Effect.flatMap((code) =>
						Effect.gen(function* () {
							while (pending.length > 0) {
								const waiter = pending.shift()
								if (waiter !== undefined) {
									yield* Deferred.succeed(
										waiter,
										`__EXIT__:${String(code)}:${Arr.join(stderrChunks, "")}`
									)
								}
							}
						})
					),
					Effect.ignore
				)
			)
			yield* Effect.addFinalizer(() => Queue.end(stdinQueue).pipe(Effect.ignore))

			const encoder = new TextEncoder()
			const ask = (payload: string): Effect.Effect<Json> =>
				Effect.gen(function* () {
					const waiter = yield* Deferred.make<string>()
					pending.push(waiter)
					yield* Queue.offer(stdinQueue, encoder.encode(`${payload}\n`))
					const maybeLine = yield* Deferred.await(waiter).pipe(
						Effect.timeoutOption(Duration.seconds(driverAskTimeoutSeconds))
					)
					assert.ok(
						maybeLine._tag === "Some",
						`driver timed out; stdout=${Arr.join(stdoutLines, " | ")} stderr=${Arr.join(stderrChunks, "")}`
					)
					const line = maybeLine.value
					const parsed = readJson(Str.trim(line))
					assert.equal(
						parsed.tag,
						"Read",
						`driver JSON parse failed: ${line} (stdout=${Arr.join(stdoutLines, " | ")} stderr=${Arr.join(stderrChunks, "")})`
					)
					return parsed.tag === "Read" ? parsed.value : ""
				})

			const meta = yield* ask(JSON.stringify({ op: "meta" }))
			const exactStmt = memberObj(meta, "exact")
			const withinStmt = memberObj(meta, "within")
			const containsStmt = memberObj(meta, "contains")
			const allowsStmt = memberObj(meta, "allows")
			const compareStmt = memberObj(meta, "compare")
			const casesStmt = memberObj(meta, "casesRules")
			const armStmt = memberObj(meta, "armRules")

			assert.ok(
				Str.includes("<<=")(memberStr(withinStmt, "text")),
				`expected <<= in findMatchingCidrsWithin SQL: ${memberStr(withinStmt, "text")}`
			)
			assert.ok(
				Str.includes(">>=")(memberStr(containsStmt, "text")),
				`expected >>= in findMatchingCidrsContains SQL: ${memberStr(containsStmt, "text")}`
			)
			assert.ok(
				Str.includes("<<")(memberStr(compareStmt, "text")) &&
					Str.includes(">>")(memberStr(compareStmt, "text")) &&
					Str.includes("&&")(memberStr(compareStmt, "text")),
				`expected <<, >>, && in compareOrgCidrsAgainstProbe SQL: ${memberStr(compareStmt, "text")}`
			)
			assert.ok(
				Str.includes("<<=")(memberStr(casesStmt, "text")),
				`expected <<= in findMatchingOrgNetworkRules SQL: ${memberStr(casesStmt, "text")}`
			)
			assert.ok(
				Str.includes(">>=")(memberStr(armStmt, "text")),
				`expected >>= in listSubnetScopeMatches SQL: ${memberStr(armStmt, "text")}`
			)

			yield* explainAdviceOnPg19(
				admin,
				"cidr_exact_probe",
				memberStr(exactStmt, "advice"),
				memberStr(exactStmt, "text"),
				"EXECUTE cidr_exact_probe('10.0.0.0/8'::cidr, 'org-probe')",
				'"Node Type": "Index Scan"'
			)
			yield* explainAdviceOnPg19(
				admin,
				"cidr_within_probe",
				memberStr(withinStmt, "advice"),
				memberStr(withinStmt, "text"),
				"EXECUTE cidr_within_probe('10.1.2.3'::inet, 'org-probe')",
				'"Node Type": "Index Scan"'
			)
			yield* explainAdviceOnPg19(
				admin,
				"cidr_contains_probe",
				memberStr(containsStmt, "advice"),
				memberStr(containsStmt, "text"),
				"EXECUTE cidr_contains_probe('10.1.2.3'::inet, 'org-probe')",
				'"Node Type": "Index Scan"'
			)
			yield* explainAdviceOnPg19(
				admin,
				"cidr_allows_probe",
				memberStr(allowsStmt, "advice"),
				memberStr(allowsStmt, "text"),
				"EXECUTE cidr_allows_probe('10.1.2.3'::inet, 'org-probe')",
				'"Node Type": "Index Scan"'
			)

			const reset = Effect.tryPromise({
				try: () => admin.query(resetSql),
				catch: (cause) => NeedFailed.make({ need: sessionKey, message: `reset: ${String(cause)}` })
			}).pipe(Effect.asVoid)

			return { session: { admin, ask }, reset }
		}),
		({ session, reset }) => Effect.as(reset, session)
	)
}

/** Whether the first `bitCount` MSB-first bits of `a` and `b` are equal (PostgreSQL `network.c` `bitncmp`). */
const prefixBitsEqual = (a: Uint8Array, b: Uint8Array, bitCount: number): boolean => {
	const fullBytes = Math.floor(bitCount / 8)
	for (let i = 0; i < fullBytes; i += 1) {
		if ((a[i] ?? 0) !== (b[i] ?? 0)) {
			return false
		}
	}
	const rem = bitCount % 8
	if (rem === 0) {
		return true
	}
	const mask = (0xff << (8 - rem)) & 0xff
	return ((a[fullBytes] ?? 0) & mask) === ((b[fullBytes] ?? 0) & mask)
}

/** Independent oracle for PostgreSQL 19 `inet`/`cidr` binary operators (`=`, `<<=`, `<<`, `>>=`, `>>`, `&&`). */
const netOracle = (
	aText: string,
	aIsCidr: boolean,
	bText: string,
	bIsCidr: boolean
): {
	readonly isEq: boolean
	readonly isWithin: boolean
	readonly isStrictlyWithin: boolean
	readonly isContains: boolean
	readonly isStrictlyContains: boolean
	readonly isOverlaps: boolean
} => {
	const aRead = aIsCidr ? parseCidr(aText) : parseInet(aText)
	const bRead = bIsCidr ? parseCidr(bText) : parseInet(bText)
	assert.equal(aRead.tag, "Read", `oracle valid left net: ${aText}`)
	assert.equal(bRead.tag, "Read", `oracle valid right net: ${bText}`)
	if (aRead.tag !== "Read" || bRead.tag !== "Read") {
		throw new Error("unreachable")
	}
	const a: NetworkAddress = aRead.value
	const b: NetworkAddress = bRead.value
	if (a.family !== b.family) {
		return {
			isEq: false,
			isWithin: false,
			isStrictlyWithin: false,
			isContains: false,
			isStrictlyContains: false,
			isOverlaps: false
		}
	}
	const maxBits = a.addr.byteLength * 8
	return {
		isEq: a.bits === b.bits && prefixBitsEqual(a.addr, b.addr, maxBits),
		isWithin: a.bits >= b.bits && prefixBitsEqual(a.addr, b.addr, b.bits),
		isStrictlyWithin: a.bits > b.bits && prefixBitsEqual(a.addr, b.addr, b.bits),
		isContains: a.bits <= b.bits && prefixBitsEqual(a.addr, b.addr, a.bits),
		isStrictlyContains: a.bits < b.bits && prefixBitsEqual(a.addr, b.addr, a.bits),
		isOverlaps: prefixBitsEqual(a.addr, b.addr, Math.min(a.bits, b.bits))
	}
}

/** Canonical binary key for a `cidr` (`network_recv` bytes as hex: family, bits, is_cidr, length, addr). */
const cidrBinaryKey = (text: string): string => {
	const read = parseCidr(text)
	assert.equal(read.tag, "Read", `expected valid cidr: ${text}`)
	if (read.tag !== "Read") {
		throw new Error("unreachable")
	}
	return Buffer.from(encodeNetwork(read.value)).toString("hex")
}

const ipv4BoundaryCidrs = [
	"0.0.0.0/0",
	"10.0.0.0/8",
	"192.168.1.0/24",
	"172.16.0.0/12",
	"10.20.30.128/25",
	"198.51.100.42/32",
	"10.0.0.1"
] as const

const ipv6BoundaryCidrs = [
	"::/0",
	"2001:db8::/32",
	"2001:DB8:abcd::/48",
	"fe80::/64",
	"::1/128",
	"::ffff:192.0.2.0/120"
] as const

const validRefinedCidrs = [
	"10.0.0.0/8",
	"10.42.0.0/16",
	"192.168.1.0/24",
	"2001:db8::/32",
	"2001:db8:1234::/48"
] as const

const invalidRefinedCidrs = ["172.16.0.0/12", "0.0.0.0/0", "fe80::/64", "::/0"] as const

const invalidHostBitsCidrs = [
	"10.0.0.1/8",
	"192.168.1.1/24",
	"0.0.0.1/0",
	"10.0.0.129/25",
	"2001:db8::1/32",
	"::1/0",
	"fe80::1/64",
	"::1/127"
] as const

/** Generates a random valid IPv4 CIDR across prefix lengths `0..32` with zero host bits. */
const genRandomIpv4Cidr: Gen<string> = (source) => {
	const bits = source.draw(int(0, 32))
	const raw = [
		source.draw(int(0, 255)),
		source.draw(int(0, 255)),
		source.draw(int(0, 255)),
		source.draw(int(0, 255))
	]
	const masked = Arr.map(raw, (o, i) => {
		const kept = Num.clamp(bits - i * 8, { minimum: 0, maximum: 8 })
		return kept === 0 ? 0 : o & ((0xff << (8 - kept)) & 0xff)
	})
	return `${Arr.join(Arr.map(masked, String), ".")}/${String(bits)}`
}

/** Generates a random valid IPv6 CIDR across prefix lengths `0..128` with zero host bits. */
const genRandomIpv6Cidr: Gen<string> = (source) => {
	const bits = source.draw(int(0, 128))
	const rawBytes = Array.from({ length: 16 }, () => source.draw(int(0, 255)))
	const masked = Arr.map(rawBytes, (b, i) => {
		const kept = Num.clamp(bits - i * 8, { minimum: 0, maximum: 8 })
		return kept === 0 ? 0 : b & ((0xff << (8 - kept)) & 0xff)
	})
	const groups = Array.from({ length: 8 }, (_, i) =>
		(((masked[i * 2] ?? 0) << 8) | (masked[i * 2 + 1] ?? 0)).toString(16)
	)
	return `${Arr.join(groups, ":")}/${String(bits)}`
}

const ipv4CidrGen: Gen<string> = weighted([
	[3, element(ipv4BoundaryCidrs)],
	[2, genRandomIpv4Cidr]
])

const ipv6CidrGen: Gen<string> = weighted([
	[3, element(ipv6BoundaryCidrs)],
	[2, genRandomIpv6Cidr]
])

const clientIpPool = [
	"10.1.2.3",
	"10.0.0.1/32",
	"10.0.0.1/8",
	"192.168.1.55",
	"192.168.2.55",
	"172.16.4.9",
	"198.51.100.42",
	"2001:db8::42",
	"2001:db8:abcd::9",
	"fe80::1234",
	"::1",
	"::ffff:192.0.2.77"
] as const

type IpRuleScopeValue =
	| { readonly tag: "unrestricted" }
	| { readonly tag: "subnet"; readonly block: string; readonly note: string }
	| { readonly tag: "host"; readonly addr: string }

type NestedCidrScopeValue =
	| { readonly tag: "open" }
	| {
			readonly tag: "scoped"
			readonly inner:
				| { readonly tag: "none" }
				| { readonly tag: "prefix"; readonly block: string; readonly label: string }
	  }

interface CidrRowInput {
	readonly orgSourcedId: string
	readonly cidrBlock: string
	readonly label: string
	readonly enabled: boolean
	readonly addedAt: string
}

interface NetworkRuleInput {
	readonly orgSourcedId: string
	readonly ruleId: string
	readonly scope: IpRuleScopeValue
	readonly nestedScope: NestedCidrScopeValue
	readonly refinedBlock: string
}

interface CidrE2eCase {
	readonly policy: {
		readonly orgSourcedId: string
		readonly name: string
		readonly ipRestrictionEnabled: boolean
		readonly active: boolean
	}
	readonly cidrs: ReadonlyArray<CidrRowInput>
	readonly rules: ReadonlyArray<NetworkRuleInput>
	readonly exactHitCidr: string
	readonly exactMissCidr: string
	readonly clientIp: string
	readonly probeCidr: string
	readonly updateTargetCidr: string
	readonly singleEnabledCidr: string
	readonly disabledCidr: string
	readonly badHostCidr: string
	readonly badDomainPolicy: {
		readonly orgSourcedId: string
		readonly name: string
		readonly ipRestrictionEnabled: boolean
		readonly active: boolean
	}
	readonly badDomainRule: NetworkRuleInput
	readonly noCidrRestrictedPolicy: {
		readonly orgSourcedId: string
		readonly name: string
		readonly ipRestrictionEnabled: boolean
		readonly active: boolean
	}
	readonly unrestrictedPolicy: {
		readonly orgSourcedId: string
		readonly name: string
		readonly ipRestrictionEnabled: boolean
		readonly active: boolean
	}
	readonly parityPolicy: {
		readonly orgSourcedId: string
		readonly name: string
		readonly ipRestrictionEnabled: boolean
		readonly active: boolean
	}
	readonly parityCidrs: ReadonlyArray<CidrRowInput>
	readonly parityRules: ReadonlyArray<NetworkRuleInput>
}

type CidrSituation =
	| "IPv4 client contained in enabled OrgAllowedCidr"
	| "IPv6 client contained in enabled OrgAllowedCidr"
	| "client IP refused by restricted org when no enabled CIDR matches"
	| "catch-all CIDR (0.0.0.0/0 or ::/0) matches same family only"
	| "g.sum subnet arm with CIDR matched via cases and arm"

const cidrE2eCaseGen: Gen<CidrE2eCase> = (source) => {
	const orgId = `org-${String(source.draw(int(1, 999)))}`
	const parityOrgId = `${orgId}-call`
	const baseTs = 1_735_600_000_000_000n + BigInt(source.draw(int(0, 50_000)))

	const enabledCidr = source.draw(boolean) ? source.draw(ipv4CidrGen) : source.draw(ipv6CidrGen)
	const enabledKey = cidrBinaryKey(enabledCidr)

	const secondPool = Arr.filter(
		[...ipv4BoundaryCidrs, ...ipv6BoundaryCidrs],
		(c) => cidrBinaryKey(c) !== enabledKey
	)
	const disabledCidr = Arr.isReadonlyArrayNonEmpty(secondPool)
		? source.draw(element(secondPool))
		: "192.168.1.0/24"
	const disabledKey = cidrBinaryKey(disabledCidr)

	const missPool = Arr.filter(
		["10.0.0.0/16", "192.168.99.0/24", "2001:db8:9999::/48", "fc00::/7"] as const,
		(c) => {
			const k = cidrBinaryKey(c)
			return k !== enabledKey && k !== disabledKey
		}
	)
	const exactMissCidr = Arr.isReadonlyArrayNonEmpty(missPool)
		? source.draw(element(missPool))
		: "fc00::/7"

	const cidrs: ReadonlyArray<CidrRowInput> = [
		{
			orgSourcedId: orgId,
			cidrBlock: enabledCidr,
			label: "primary-enabled",
			enabled: true,
			addedAt: baseTs.toString()
		},
		{
			orgSourcedId: orgId,
			cidrBlock: disabledCidr,
			label: "secondary-disabled",
			enabled: false,
			addedAt: (baseTs + 1_000n).toString()
		}
	]

	const sumCidr = source.draw(boolean) ? source.draw(ipv4CidrGen) : source.draw(ipv6CidrGen)
	const nestedCidr = source.draw(boolean) ? source.draw(ipv4CidrGen) : source.draw(ipv6CidrGen)
	const hostIp = source.draw(element(clientIpPool))
	const refinedA = source.draw(element(validRefinedCidrs))
	const refinedB = source.draw(element(validRefinedCidrs))
	const refinedC = source.draw(element(validRefinedCidrs))

	const rules: ReadonlyArray<NetworkRuleInput> = [
		{
			orgSourcedId: orgId,
			ruleId: "rule-0-unrestricted",
			scope: { tag: "unrestricted" },
			nestedScope: { tag: "open" },
			refinedBlock: refinedA
		},
		{
			orgSourcedId: orgId,
			ruleId: "rule-1-subnet",
			scope: { tag: "subnet", block: sumCidr, note: "campus-subnet" },
			nestedScope: { tag: "scoped", inner: { tag: "prefix", block: nestedCidr, label: "edge" } },
			refinedBlock: refinedB
		},
		{
			orgSourcedId: orgId,
			ruleId: "rule-2-host",
			scope: { tag: "host", addr: hostIp },
			nestedScope: { tag: "scoped", inner: { tag: "none" } },
			refinedBlock: refinedC
		}
	]

	const clientIp = source.draw(element(clientIpPool))
	const probeCidr = source.draw(boolean) ? source.draw(ipv4CidrGen) : source.draw(ipv6CidrGen)
	const badHostCidr = source.draw(element(invalidHostBitsCidrs))
	const badRefined = source.draw(element(invalidRefinedCidrs))

	return {
		policy: {
			orgSourcedId: orgId,
			name: "Campus Alpha",
			ipRestrictionEnabled: true,
			active: true
		},
		cidrs,
		rules,
		exactHitCidr: enabledCidr,
		exactMissCidr,
		clientIp,
		probeCidr,
		updateTargetCidr: enabledCidr,
		singleEnabledCidr: enabledCidr,
		disabledCidr,
		badHostCidr,
		badDomainPolicy: {
			orgSourcedId: `${orgId}-baddom`,
			name: "Bad Domain Org",
			ipRestrictionEnabled: false,
			active: true
		},
		badDomainRule: {
			orgSourcedId: `${orgId}-baddom`,
			ruleId: "bad-refined",
			scope: { tag: "unrestricted" },
			nestedScope: { tag: "open" },
			refinedBlock: badRefined
		},
		noCidrRestrictedPolicy: {
			orgSourcedId: `${orgId}-nocidr`,
			name: "Restricted Without Cidr",
			ipRestrictionEnabled: true,
			active: true
		},
		unrestrictedPolicy: {
			orgSourcedId: `${orgId}-open`,
			name: "Open Org",
			ipRestrictionEnabled: false,
			active: true
		},
		parityPolicy: {
			orgSourcedId: parityOrgId,
			name: "Campus Alpha",
			ipRestrictionEnabled: true,
			active: true
		},
		parityCidrs: Arr.map(cidrs, (r) => ({ ...r, orgSourcedId: parityOrgId })),
		parityRules: Arr.map(rules, (r) => ({ ...r, orgSourcedId: parityOrgId }))
	}
}

/**
 * Compiles `OrgCidrPolicy` with `grizzle-compile`, installs on PostgreSQL 19, and verifies `g.load` binary COPY for
 * `OrgAllowedCidr` (`PK (orgSourcedId, cidrBlock: g.cidr)`), 1-level & 2-level `g.sum` arms holding `g.cidr`, refined
 * `g.cidr` domains, D6's `IpRestrictionRequiresEnabledCidr` law, invalid host-bits rejection, exact `cidr` equality,
 * IP-in-CIDR containment (`g.netWithin`, `g.netContains`, `g.netStrictlyWithin`, `g.netStrictlyContains`,
 * `g.netOverlaps`, `IpRuleScope.cases`, `IpRuleScope.arm`), and `EXPLAIN (PLAN_ADVICE, FORMAT JSON)` against an
 * independent bit-level JS oracle.
 */
export const orgAllowedCidrBinaryCopyAndContainmentMatchOracleOnPg19 = property.explore(
	cidrE2eCaseGen,
	{
		needs: { session: cidrSessionNeed },
		situations: [
			"IPv4 client contained in enabled OrgAllowedCidr",
			"IPv6 client contained in enabled OrgAllowedCidr",
			"client IP refused by restricted org when no enabled CIDR matches",
			"catch-all CIDR (0.0.0.0/0 or ::/0) matches same family only",
			"g.sum subnet arm with CIDR matched via cases and arm"
		] satisfies ReadonlyArray<Reached<CidrSituation>>,
		check:
			({ session }, c: Case<CidrSituation>) =>
			(drawn: CidrE2eCase) =>
				Effect.gen(function* () {
					const s = yield* session
					const ans = yield* s.ask(JSON.stringify(drawn))

					const loadMain = memberObj(ans, "loadMain")
					assert.equal(memberStr(loadMain, "tag"), "ok", `loadMain failed: ${writeJson(loadMain)}`)
					const loadDocs = memberArr(memberObj(loadMain, "value"), "documents")
					assert.equal(loadDocs.length, 1, "1 document in main load")
					assert.equal(
						memberStr(defined(loadDocs[0], "main doc"), "tag"),
						"Applied",
						`main load applied: ${writeJson(loadMain)}`
					)

					const replaySame = memberObj(ans, "replaySame")
					assert.equal(memberStr(replaySame, "tag"), "ok", "identical replay commits")
					assert.equal(
						memberStr(
							defined(memberArr(memberObj(replaySame, "value"), "documents")[0], "replay doc"),
							"tag"
						),
						"Applied",
						"identical CIDR PK replay is idempotent"
					)

					const replayConflict = memberObj(ans, "replayConflict")
					assert.equal(memberStr(replayConflict, "tag"), "ok", "conflict load settles")
					const conflictDoc = defined(
						memberArr(memberObj(replayConflict, "value"), "documents")[0],
						"conflict doc"
					)
					assert.equal(memberStr(conflictDoc, "tag"), "Refused", "conflicting CIDR PK refused")
					assert.equal(
						memberStr(memberObj(conflictDoc, "refusal"), "_tag"),
						"Refused",
						"CIDR PK conflict refusal tag"
					)

					const mixedLoad = memberObj(ans, "mixedLoad")
					assert.equal(memberStr(mixedLoad, "tag"), "ok", "mixed batch settles")
					const mixedDocs = memberArr(memberObj(mixedLoad, "value"), "documents")
					assert.equal(mixedDocs.length, 3, "three docs settled in mixed batch")
					const badDomDoc = defined(mixedDocs[0], "bad domain doc")
					assert.equal(
						memberStr(badDomDoc, "tag"),
						"Refused",
						"out-of-range AllowedRangeCidr refused"
					)
					assert.equal(
						memberStr(memberObj(badDomDoc, "refusal"), "domain"),
						"AllowedRangeCidr",
						"AllowedRangeCidr domain named"
					)
					const noCidrDoc = defined(mixedDocs[1], "no cidr doc")
					assert.equal(
						memberStr(noCidrDoc, "tag"),
						"Refused",
						"IpRestrictionRequiresEnabledCidr refuses restricted org without enabled CIDR"
					)
					assert.equal(
						memberStr(memberObj(noCidrDoc, "refusal"), "constraint"),
						"constraint OrgCidrPolicy.IpRestrictionRequiresEnabledCidr",
						"IpRestrictionRequiresEnabledCidr constraint named"
					)
					const openDoc = defined(mixedDocs[2], "open doc")
					assert.equal(
						memberStr(openDoc, "tag"),
						"Applied",
						"valid sibling unrestricted org applied"
					)

					const exactHitRows = memberArr(memberObj(ans, "exactHit"), "value")
					assert.equal(exactHitRows.length, 1, "exact CIDR equality hits stored PK")
					const exactHitGot = memberStr(defined(exactHitRows[0], "exact hit"), "cidrBlock")
					assert.equal(
						cidrBinaryKey(exactHitGot),
						cidrBinaryKey(drawn.exactHitCidr),
						"exact hit returns identical CIDR network bytes"
					)
					const exactMissRows = memberArr(memberObj(ans, "exactMiss"), "value")
					assert.equal(exactMissRows.length, 0, "exact CIDR equality misses different CIDR/prefix")

					const enabledCidrs = Arr.filter(drawn.cidrs, (r) => r.enabled)
					const wantContained = Arr.map(
						Arr.filter(
							enabledCidrs,
							(r) => netOracle(drawn.clientIp, false, r.cidrBlock, true).isWithin
						),
						(r) => cidrBinaryKey(r.cidrBlock)
					)
					const withinRows = memberArr(memberObj(ans, "withinHits"), "value")
					const containsRows = memberArr(memberObj(ans, "containsHits"), "value")
					const gotWithin = Arr.map(withinRows, (r) => cidrBinaryKey(memberStr(r, "cidrBlock")))
					const gotContains = Arr.map(containsRows, (r) => cidrBinaryKey(memberStr(r, "cidrBlock")))
					assertThat(
						gotWithin,
						setOf(wantContained),
						"g.netWithin (inet <<= cidr) matches independent bit-level oracle"
					)
					assertThat(
						gotContains,
						setOf(wantContained),
						"g.netContains (cidr >>= inet) matches independent bit-level oracle and g.netWithin"
					)

					const allowsRestrictedRows = memberArr(memberObj(ans, "allowsRestricted"), "value")
					assert.equal(allowsRestrictedRows.length, 1, "one restricted policy row")
					const allowsRow = defined(allowsRestrictedRows[0], "restricted allow row")
					assert.equal(
						memberBool(allowsRow, "hasMatchingCidr"),
						wantContained.length > 0,
						"checkOrgAllowsIp.hasMatchingCidr agrees with oracle"
					)
					assert.equal(
						memberBool(allowsRow, "allowed"),
						wantContained.length > 0,
						"restricted org allows IP iff an enabled CIDR contains it"
					)

					const allowsOpenRows = memberArr(memberObj(ans, "allowsUnrestricted"), "value")
					assert.equal(allowsOpenRows.length, 1, "one unrestricted policy row")
					assert.equal(
						memberBool(defined(allowsOpenRows[0], "open allow row"), "allowed"),
						true,
						"unrestricted org allows any client IP"
					)

					const netCompareRows = memberArr(memberObj(ans, "netCompare"), "value")
					assert.equal(netCompareRows.length, drawn.cidrs.length, "compare returns all org CIDRs")
					for (const row of netCompareRows) {
						const blk = memberStr(row, "cidrBlock")
						const want = netOracle(blk, true, drawn.probeCidr, true)
						assert.equal(memberBool(row, "isEq"), want.isEq, `g.eq(${blk}, ${drawn.probeCidr})`)
						assert.equal(
							memberBool(row, "isWithin"),
							want.isWithin,
							`g.netWithin(${blk}, ${drawn.probeCidr})`
						)
						assert.equal(
							memberBool(row, "isStrictlyWithin"),
							want.isStrictlyWithin,
							`g.netStrictlyWithin(${blk}, ${drawn.probeCidr})`
						)
						assert.equal(
							memberBool(row, "isContains"),
							want.isContains,
							`g.netContains(${blk}, ${drawn.probeCidr})`
						)
						assert.equal(
							memberBool(row, "isStrictlyContains"),
							want.isStrictlyContains,
							`g.netStrictlyContains(${blk}, ${drawn.probeCidr})`
						)
						assert.equal(
							memberBool(row, "isOverlaps"),
							want.isOverlaps,
							`g.netOverlaps(${blk}, ${drawn.probeCidr})`
						)
					}

					const wantRuleIds = Arr.map(
						Arr.filter(drawn.rules, (r) => {
							switch (r.scope.tag) {
								case "unrestricted":
									return true
								case "subnet":
									return netOracle(drawn.clientIp, false, r.scope.block, true).isWithin
								case "host":
									return netOracle(drawn.clientIp, false, r.scope.addr, false).isWithin
							}
						}),
						(r) => r.ruleId
					)
					const gotRuleIds = Arr.map(memberArr(memberObj(ans, "matchedRulesCases"), "value"), (r) =>
						memberStr(r, "ruleId")
					)
					assertThat(
						gotRuleIds,
						setOf(wantRuleIds),
						"IpRuleScope.cases with g.netWithin matches independent oracle"
					)

					const wantSubnetIds = Arr.map(
						Arr.filter(
							drawn.rules,
							(r) =>
								r.scope.tag === "subnet" &&
								netOracle(r.scope.block, true, drawn.clientIp, false).isContains
						),
						(r) => r.ruleId
					)
					const gotSubnetIds = Arr.map(
						memberArr(memberObj(ans, "matchedSubnetsArm"), "value"),
						(r) => memberStr(r, "ruleId")
					)
					assertThat(
						gotSubnetIds,
						setOf(wantSubnetIds),
						"IpRuleScope.arm('subnet') with g.netContains matches independent oracle"
					)

					assert.equal(
						memberStr(memberObj(ans, "updated"), "tag"),
						"ok",
						"mutable UPDATE by PK (orgSourcedId, cidrBlock) succeeds"
					)
					const afterUpd = memberArr(memberObj(ans, "afterUpdateExact"), "value")
					assert.equal(
						memberStr(defined(afterUpd[0], "updated row"), "label"),
						"updated-label",
						"updated label persisted"
					)

					const delLast = memberObj(ans, "deleteLastRefused")
					assert.equal(
						memberStr(delLast, "tag"),
						"err",
						"deleting last enabled CIDR on restricted org refused"
					)
					assert.equal(
						memberStr(delLast, "constraint"),
						"constraint OrgCidrPolicy.IpRestrictionRequiresEnabledCidr",
						"deleting last enabled CIDR triggers IpRestrictionRequiresEnabledCidr"
					)
					assert.equal(
						memberStr(memberObj(ans, "deleteDisabledOk"), "tag"),
						"ok",
						"deleting disabled CIDR succeeds while enabled CIDR remains"
					)

					for (const badKey of [
						"badHostLoadRoot",
						"badHostCallRoot",
						"badHostLoadSum",
						"badHostLoadNested",
						"badHostQuery"
					] as const) {
						const bad = memberObj(ans, badKey)
						assert.equal(memberStr(bad, "tag"), "err", `${badKey} refused`)
						assert.equal(
							memberStr(bad, "errTag"),
							"InputRefused",
							`${badKey} fails closed with InputRefused before I/O`
						)
					}

					assert.equal(
						memberStr(memberObj(ans, "parityCall"), "tag"),
						"ok",
						"g.call parity bundle commits"
					)
					const stripOrgCidr = (rows: ReadonlyArray<Json>) =>
						Arr.map(rows, (r) => ({
							cidrBlock: memberStr(r, "cidrBlock"),
							label: memberStr(r, "label"),
							enabled: memberBool(r, "enabled"),
							addedAt: memberStr(r, "addedAt")
						}))
					assert.deepEqual(
						stripOrgCidr(memberArr(memberObj(ans, "afterLoadCidrs"), "value")),
						stripOrgCidr(memberArr(memberObj(ans, "afterCallCidrs"), "value")),
						"g.load binary COPY OrgAllowedCidr rows match g.call identically"
					)
					assert.deepEqual(
						Arr.map(memberArr(memberObj(ans, "afterLoadRules"), "value"), (r) => ({
							ruleId: memberStr(r, "ruleId"),
							scope: writeJson(memberObj(r, "scope")),
							nestedScope: writeJson(memberObj(r, "nestedScope")),
							refinedBlock: memberStr(r, "refinedBlock"),
							scopeDigest: memberStr(r, "scopeDigest")
						})),
						Arr.map(memberArr(memberObj(ans, "afterCallRules"), "value"), (r) => ({
							ruleId: memberStr(r, "ruleId"),
							scope: writeJson(memberObj(r, "scope")),
							nestedScope: writeJson(memberObj(r, "nestedScope")),
							refinedBlock: memberStr(r, "refinedBlock"),
							scopeDigest: memberStr(r, "scopeDigest")
						})),
						"g.load binary COPY OrgNetworkRule (1-level + 2-level cidr sums + sumDigest) matches g.call identically"
					)

					const isClientV6 = Str.includes(":")(drawn.clientIp)
					if (wantContained.length > 0 && !isClientV6) {
						c.note("IPv4 client contained in enabled OrgAllowedCidr")
					}
					if (wantContained.length > 0 && isClientV6) {
						c.note("IPv6 client contained in enabled OrgAllowedCidr")
					}
					if (wantContained.length === 0) {
						c.note("client IP refused by restricted org when no enabled CIDR matches")
					}
					const enabledKey = cidrBinaryKey(defined(enabledCidrs[0], "enabled cidr").cidrBlock)
					if (enabledKey === cidrBinaryKey("0.0.0.0/0") || enabledKey === cidrBinaryKey("::/0")) {
						c.note("catch-all CIDR (0.0.0.0/0 or ::/0) matches same family only")
					}
					if (wantSubnetIds.length > 0) {
						c.note("g.sum subnet arm with CIDR matched via cases and arm")
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 g.call writeOrgCidrBundle parity and independent bit-level CIDR containment/equality oracle"
		},
		kept: [],
		kills: []
	}
)
