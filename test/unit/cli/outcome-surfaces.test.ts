/**
 * Failing-first property PD (L1a S0): generated `.g.d.ts`, `.client.g.ts`, and OpenAPI 3.2 surfaces for a write
 * program with refused, unchanged, committed, and expected arms must match an independent derivation from the arm
 * list, and placing any pre-state arm after a committed arm must be refused with `GZ0607` (`OutcomeArmOrder`).
 *
 * Oracle: pure derivation of expected union arms, HTTP response statuses, and refusal envelopes from the declared
 * arm configuration, independent of the compiler emitters.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { requestLine } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Option, Path, String as Str } from "effect"
import { openResidentEngine } from "#test/support/engine.ts"
import { repoRoot } from "#test/support/files.ts"

/** Resolves `compiler/build/exec/grizzle-compile`, falling back through `node_modules` inside a mutant worker tree. */
const builtEngineExecutable = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const direct = `${repoRoot}/compiler/build/exec/grizzle-compile`
	if (yield* fs.exists(direct)) {
		return direct
	}
	const realPnpm = yield* fs
		.realPath(`${repoRoot}/node_modules/.pnpm`)
		.pipe(Effect.orElseSucceed(() => `${repoRoot}/node_modules/.pnpm`))
	return `${path.dirname(path.dirname(realPnpm))}/compiler/build/exec/grizzle-compile`
})

interface SurfaceConfig {
	readonly hasRefused: boolean
	readonly hasUnchanged: boolean
	readonly hasCommitted: boolean
	readonly hasExpected: boolean
}

const buildSurfaceSchema = (cfg: SurfaceConfig) => {
	const Id = g.str.bytes(64)
	const Owner = g.relation("Owner", { docId: Id, actor: Id }, (o) => [o.docId, o.actor])
	const Approval = g.relation("Approval", { docId: Id, actor: Id, note: Id }, (a) => [
		a.docId,
		a.actor
	])
	const noteValid = g.tupleConstraint("noteValid", g.disclosed, Approval, (a) =>
		g.ne(a.note, Id.of(""))
	)
	const L = g.schema("OutcomeSurfaces", [Owner, Approval], [noteValid])
	const body = g
		.transition(L)
		.params({ docId: Id, actor: Id, note: Id })
		.changes((u, p) => [
			u.insert(Approval, (r) => r.project({ docId: p.docId, actor: p.actor, note: p.note })),
			u.readBack("recorded", (q) =>
				q.rule((r) => {
					const { a } = r.vars({ a: Approval })
					return r
						.atom(Approval, { docId: a.docId, actor: a.actor, note: a.note })
						.select(g.eq(a.docId, p.docId))
						.select(g.eq(a.actor, p.actor))
						.project({ docId: a.docId, actor: a.actor, note: a.note })
				})
			)
		])

	const expected = cfg.hasExpected ? [g.expectedRefusal(noteValid, "emptyNote", 422)] : []

	const writeApproval = g.updateProgram("writeApproval", L, g.call, body, expected, [], (q) => [
		...(cfg.hasRefused
			? [
					g.refuseUnless(
						"notOwner",
						403,
						q.rule((r, p) =>
							r.atom(Owner, { docId: p.docId, actor: p.actor }).project({ docId: p.docId })
						)
					)
				]
			: []),
		...(cfg.hasUnchanged
			? [
					g.unchangedWhen(
						"alreadyApproved",
						q.rule((r, p) =>
							r.atom(Approval, { docId: p.docId, actor: p.actor }).project({ docId: p.docId })
						)
					)
				]
			: []),
		...(cfg.hasCommitted
			? [
					g.outcomeArm(
						"completed",
						q.rule((r, p) =>
							r.atom(Owner, { docId: p.docId, actor: p.actor }).project({ docId: p.docId })
						)
					),
					g.outcomeArm(
						"recordedOnly",
						q.rule((r) => r.project({ done: g.bool.of(true) }))
					)
				]
			: [])
	])

	const writer = g.principal(
		"writer",
		L,
		[],
		[Owner, Approval],
		[writeApproval],
		[],
		[],
		[g.policy(Owner, g.allTuples), g.policy(Approval, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", L, [writer], 4, 5_000)
	const api = g.http("api", L, app, writer, [
		g.route(g.PUT, writeApproval, (p) => ["docs", p.docId, "approval"])
	])

	return descOf(repoRoot, [
		{ module: "surfaces.schema.ts", export: "OutcomeSurfaces", value: L },
		{ module: "surfaces.schema.ts", export: "writeApproval", value: writeApproval },
		{ module: "surfaces.schema.ts", export: "writer", value: writer },
		{ module: "surfaces.schema.ts", export: "app", value: app },
		{ module: "surfaces.schema.ts", export: "api", value: api }
	])
}

const atPath = (value: Json, ...keys: ReadonlyArray<string>): Option.Option<Json> =>
	Arr.reduce(keys, Option.some(value), (acc, key) =>
		Option.flatMap(acc, (v) =>
			isObject(v) ? Option.fromNullishOr(v.members.get(key)) : Option.none()
		)
	)

const hasOutcomeRefusalCode = (schema: Json, code: string): boolean => {
	if (!isObject(schema)) {
		return false
	}
	const props = schema.members.get("properties")
	if (props !== undefined && isObject(props)) {
		const tagProp = props.members.get("_tag")
		const codeProp = props.members.get("code")
		if (
			tagProp !== undefined &&
			isObject(tagProp) &&
			tagProp.members.get("const") === "OutcomeRefusal" &&
			codeProp !== undefined &&
			isObject(codeProp) &&
			codeProp.members.get("const") === code
		) {
			return true
		}
	}
	const oneOf = schema.members.get("oneOf")
	return (
		oneOf !== undefined &&
		isArray(oneOf) &&
		Arr.some(oneOf.items, (item) => hasOutcomeRefusalCode(item, code))
	)
}

/** Independent derivation of `.g.d.ts`, `.client.g.ts`, and OpenAPI against the declared arm configuration. */
export const outcomeSurfacesMatchIndependentDerivation = property.exhaust(
	finite((source): SurfaceConfig => ({
		hasRefused: source.draw(boolean),
		hasUnchanged: source.draw(boolean),
		hasCommitted: source.draw(boolean),
		hasExpected: source.draw(boolean)
	})),
	{
		needs: {},
		situations: [],
		check: () => (cfg) =>
			Effect.scoped(
				Effect.gen(function* () {
					const described = buildSurfaceSchema(cfg)
					if (described.kind !== "described") {
						assert.fail(`describe refused: ${JSON.stringify(described.refusals)}`)
					}
					const [compileInput] = described.inputs
					if (compileInput === undefined) {
						assert.fail("expected one compile input")
					}
					const encoded = encodeInput(compileInput)
					if (encoded.kind !== "text") {
						assert.fail(`encodeInput failed: ${JSON.stringify(encoded)}`)
					}
					const executable = yield* builtEngineExecutable
					const resident = yield* openResidentEngine(executable, [])
					const answer = yield* resident.engine.exchange(
						requestLine({
							kind: "generate",
							installations: [
								{
									input: encoded.text,
									history: { kind: "fresh" },
									planAdvice: "off",
									installer: "bootstrapSuperuser"
								}
							]
						})
					)
					if (answer.kind !== "generated") {
						assert.fail(`expected generated answer, got ${answer.kind}: ${JSON.stringify(answer)}`)
					}
					const mod = Arr.head(answer.modules)
					const client = Arr.head(answer.clients)
					const openapiDoc = Arr.findFirst(answer.documents, (d) => d.kind === "openapi")
					if (Option.isNone(mod) || Option.isNone(client) || Option.isNone(openapiDoc)) {
						assert.fail("missing generated module, client, or openapi document")
					}
					const dts = mod.value.dts
					const clientTs = client.value.text
					const parsedOpenApi = readJson(openapiDoc.value.text)
					if (parsedOpenApi.tag !== "Read") {
						assert.fail("openapi JSON unreadable")
					}

					const anyArm = cfg.hasRefused || cfg.hasUnchanged || cfg.hasCommitted || cfg.hasExpected
					if (!anyArm) {
						assert.ok(
							Str.includes("export type writeApproval$Output = writeApproval$Row;")(clientTs),
							"zero-arm program keeps bare row output (additivity)"
						)
						assert.ok(
							!Str.includes("OutcomeRefusal")(clientTs),
							"zero-arm client omits OutcomeRefusal preamble (additivity)"
						)
						return
					}

					if (cfg.hasCommitted) {
						assert.ok(
							Str.includes(
								'{ readonly tag: "completed"; readonly docId: string; readonly row: writeApproval$Row }'
							)(dts),
							".g.d.ts includes completed arm with fields and row"
						)
						assert.ok(
							Str.includes(
								'{ readonly tag: "recordedOnly"; readonly done: boolean; readonly row: writeApproval$Row }'
							)(dts),
							".g.d.ts includes recordedOnly arm with fields and row"
						)
						assert.ok(
							Str.includes('commitTags: ["completed", "recordedOnly"]')(mod.value.js),
							".g.js includes commitTags for committed arms"
						)
						assert.ok(
							Str.includes(
								'{ readonly tag: "completed"; readonly docId: string; readonly row: writeApproval$Row }'
							)(clientTs),
							"client includes completed arm with fields and row"
						)
						assert.ok(
							Str.includes(
								'{ readonly tag: "recordedOnly"; readonly done: boolean; readonly row: writeApproval$Row }'
							)(clientTs),
							"client includes recordedOnly arm with fields and row"
						)
						const disc200 = atPath(
							parsedOpenApi.value,
							"paths",
							"/docs/{docId}/approval",
							"put",
							"responses",
							"200",
							"content",
							"application/json",
							"schema",
							"discriminator",
							"propertyName"
						)
						assert.deepEqual(
							disc200,
							Option.some("tag"),
							"OpenAPI 200 schema declares tag discriminator for armed write"
						)
					} else {
						assert.ok(
							Str.includes('readonly tag: "committed"; readonly row: writeApproval$Row')(dts),
							".g.d.ts tags committed arm when pre-state/expected arms exist"
						)
					}

					if (cfg.hasUnchanged) {
						assert.ok(
							Str.includes('{ readonly tag: "alreadyApproved" }')(dts),
							".g.d.ts includes unchanged arm"
						)
						assert.ok(
							Str.includes('{ readonly tag: "alreadyApproved" }')(clientTs),
							"client $Output includes 200 unchanged arm"
						)
					}

					const schema403 = atPath(
						parsedOpenApi.value,
						"paths",
						"/docs/{docId}/approval",
						"put",
						"responses",
						"403",
						"content",
						"application/json",
						"schema"
					)
					if (cfg.hasRefused) {
						assert.ok(
							Str.includes('{ readonly tag: "notOwner" }')(dts),
							".g.d.ts includes refused arm"
						)
						assert.ok(
							Str.includes("OutcomeRefusal")(clientTs),
							"client includes OutcomeRefusal for predicate refusal"
						)
						assert.ok(
							Option.isSome(schema403) && hasOutcomeRefusalCode(schema403.value, "notOwner"),
							"OpenAPI 403 documents OutcomeRefusal code notOwner"
						)
					} else {
						assert.ok(
							!Str.includes("OutcomeRefusal")(clientTs),
							"client without predicate refusal arms omits OutcomeRefusal"
						)
					}
				})
			),
		oracle: {
			kind: "specification",
			name: "Independent derivation of .g.d.ts, .client.g.ts, and OpenAPI arm sets from (hasRefused, hasUnchanged, hasCommitted, hasExpected)"
		},
		box: "all 16 combinations of refused, unchanged, committed, and expected arms",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original:
					'form: { kind: "refused", polarity: "absent", status: refusalStatusWord(status) },',
				replacement:
					'form: status > 0 ? { kind: "unchanged", polarity: "absent" } : { kind: "refused", polarity: "absent", status: refusalStatusWord(status) },',
				why: "Encoding refuseUnless as unchanged drops 403 OutcomeRefusal from OpenAPI and client surfaces."
			},
			{
				file: "packages/schema/src/program.ts",
				original: 'form: { kind: "unchanged", polarity: "present" },',
				replacement:
					'form: { kind: "refused", polarity: "present", status: refusalStatusWord(409) },',
				why: "Encoding unchangedWhen as refused removes the 200 unchanged arm from client $Output and adds OutcomeRefusal."
			},
			{
				file: "packages/schema/src/program.ts",
				original: 'form: { kind: "committed" },',
				replacement: 'form: { kind: "unchanged", polarity: "present" },',
				why: "Encoding outcomeArm as unchanged drops committed arms from .g.d.ts and client $Output."
			}
		]
	}
)

/** Placing any refused or unchanged arm after a committed arm must be refused at check with GZ0607. */
export const preStateArmAfterCommittedIsRefusedGZ0607 = property.exhaust(
	finite((source) => ({
		kind: source.draw(element(["refused", "unchanged"] as const)),
		polarity: source.draw(element(["present", "absent"] as const))
	})),
	{
		needs: {},
		situations: [],
		check: () => (cfg) =>
			Effect.scoped(
				Effect.gen(function* () {
					const Id = g.str.bytes(64)
					const Item = g.relation("Item", { id: Id }, (x) => [x.id])
					const L = g.schema("ArmOrder", [Item], [])
					const body = g
						.transition(L)
						.params({ id: Id })
						.changes((u, p) => [u.insert(Item, (r) => r.project({ id: p.id }))])
					const prog = g.updateProgram("badOrder", L, g.call, body, [], [], (q) => [
						g.outcomeArm(
							"done",
							q.rule((r) => r.project({ ok: g.bool.of(true) }))
						),
						cfg.kind === "refused"
							? cfg.polarity === "present"
								? g.refuseWhen(
										"late",
										409,
										q.rule((r, p) => r.atom(Item, { id: p.id }).project({ id: p.id }))
									)
								: g.refuseUnless(
										"late",
										409,
										q.rule((r, p) => r.atom(Item, { id: p.id }).project({ id: p.id }))
									)
							: cfg.polarity === "present"
								? g.unchangedWhen(
										"late",
										q.rule((r, p) => r.atom(Item, { id: p.id }).project({ id: p.id }))
									)
								: g.unchangedUnless(
										"late",
										q.rule((r, p) => r.atom(Item, { id: p.id }).project({ id: p.id }))
									)
					])
					const writer = g.principal(
						"writer",
						L,
						[],
						[Item],
						[prog],
						[],
						[],
						[g.policy(Item, g.allTuples)],
						[],
						[]
					)
					const app = g.loginRole("app", L, [writer], 4, 5_000)
					const described = descOf(repoRoot, [
						{ module: "order.schema.ts", export: "ArmOrder", value: L },
						{ module: "order.schema.ts", export: "badOrder", value: prog },
						{ module: "order.schema.ts", export: "writer", value: writer },
						{ module: "order.schema.ts", export: "app", value: app }
					])
					if (described.kind !== "described") {
						assert.fail(`describe refused: ${JSON.stringify(described.refusals)}`)
					}
					const [compileInput] = described.inputs
					if (compileInput === undefined) {
						assert.fail("expected one compile input")
					}
					const encoded = encodeInput(compileInput)
					if (encoded.kind !== "text") {
						assert.fail(`encodeInput failed: ${JSON.stringify(encoded)}`)
					}
					const executable = yield* builtEngineExecutable
					const resident = yield* openResidentEngine(executable, [])
					const answer = yield* resident.engine.exchange(
						requestLine({
							kind: "generate",
							installations: [
								{
									input: encoded.text,
									history: { kind: "fresh" },
									planAdvice: "off",
									installer: "bootstrapSuperuser"
								}
							]
						})
					)
					assert.equal(answer.kind, "refused", "out-of-order pre-state arm must be refused")
					if (answer.kind === "refused") {
						assert.ok(
							Arr.some(answer.refusals, (r) => r.code === "GZ0607"),
							`expected GZ0607 OutcomeArmOrder, got: ${Arr.join(
								Arr.map(answer.refusals, (r) => `${r.code}: ${r.message}`),
								"; "
							)}`
						)
					}
				})
			),
		oracle: {
			kind: "specification",
			name: "Every pre-state arm (refused or unchanged, present or absent) after a committed arm is refused GZ0607"
		},
		box: "2 pre-state kinds x 2 polarities placed after a committed arm",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original:
					'form: { kind: "refused", polarity: "present", status: refusalStatusWord(status) },',
				replacement:
					'form: status > 0 ? { kind: "committed" } : { kind: "refused", polarity: "present", status: refusalStatusWord(status) },',
				why: "Encoding refuseWhen as a committed arm hides out-of-order refused arms from the GZ0607 check."
			},
			{
				file: "packages/schema/src/program.ts",
				original: 'form: { kind: "unchanged", polarity: "absent" },',
				replacement: 'form: { kind: "committed" },',
				why: "Encoding unchangedUnless as a committed arm hides out-of-order unchanged arms from the GZ0607 check."
			}
		]
	}
)
