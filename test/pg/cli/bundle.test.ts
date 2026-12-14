/**
 * The cross-installation check on the engine's real path (compiler/compile Pipeline: every installation checked once,
 * then checkedAll's Check.Published.checkBundle): grizzle-compile, as the Idris gate builds it in the checkout, answers
 * whole requests of two installations, QTI publishing Qti.items (Item's id and title) to Web's visitor and the e2e
 * fixture (compiler/core/test/desc-corpus/e2e-v1-0.desc) importing it as Zone, pinned to its definition.
 *
 * - generate of the consumer alone is refused GZ1109 at Web (its publisher is not in the request);
 * - generate of both is generated;
 * - the same pair written by g.publish and g.import generates, the visitor's reads of Zone each a statement of its own
 *   over its barrier view (a keyed one binding the key), and a principal Qti does not offer `items` to is refused GZ1102;
 * - plan reports a missing publisher before declining to decide a live migration.
 * - an unrecognised recipient and a non-key import name the defective consumer.
 * - a consumer pinned to another definition than the publisher's is refused GZ1110 at Web;
 * - the two written by the TypeScript API from one schema module are refused GZ1015 at Web, the second to export it
 *   (a generated module is one installation's), never an internal error;
 * - migrateNew of both (QTI serving one login, as every migrated installation does) is one coordinated migration
 *   (Pipeline's coordinatedOf, Migrate.Coordinated, each root answered in the request's order): QTI's folder
 *   creates its source view, Web's takes its offer on it and creates its barrier view; and the same bundle again, from
 *   the snapshots it answered, changes neither.
 *
 * Oracle: the specification, Pipeline's checkedAll and coordinatedOf.
 */

import {
	type Answer,
	type Installed,
	readCanonical,
	requestLine,
	textOf
} from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Predicate,
	Record as Rec,
	String as Str
} from "effect"
import { exchange } from "#cli/engine.ts"
import {
	bundleExports,
	pinned,
	publisherText,
	zoneText
} from "#test/unit/schema/publish.fixtures.ts"

/** The e2e fixture importing Zone(id int4) keyed by id from Qti's Qti.items, pinned to `definition`. */
const consumerOf = (e2e: string, definition: string): string =>
	Str.replace('"name":"Tag"}],"sums":', `"name":"Tag"},${zoneText(definition)}],"sums":`)(e2e)

/**
 * The compile input descOf writes for the installation `name` of publish.fixtures.ts's two, as its text, each
 * installation exported by the schema module `moduleOf` names for its export; `stranger` adds a principal of Web
 * reading `zones` that Qti does not offer `items` to.
 */
const writtenInput = (
	root: string,
	name: string,
	moduleOf: (e: string) => string,
	stranger: boolean
): string => {
	const x = bundleExports()
	const exports: Readonly<Record<string, unknown>> = stranger
		? { ...x, stranger: g.principal("stranger", x.Web, [], [x.zones], [], [], []) }
		: x
	const described = descOf(
		root,
		Arr.map(Rec.toEntries(exports), ([e, value]) => ({
			module: moduleOf(e),
			export: e,
			value
		}))
	)
	assert.ok(described.kind === "described", "publish.fixtures.ts describes")
	const input = Option.getOrElse(
		Arr.findFirst(described.inputs, (i) => i.description.root === name),
		() => assert.fail(`the installation ${name}`)
	)
	const w = encodeInput(input)
	return w.kind === "text" ? w.text : assert.fail(`${w.refusal.path}: ${w.refusal.message}`)
}

/**
 * Qti's compile input serving one login (`editor_app`, its principal `editor` reading nothing): an installation
 * migrates only with a login contract its snapshot accepts.
 */
const served = (publisher: string): string =>
	Str.replace(
		'"loginRoles":[],"name":"Qti","policies":[],"principals":[]',
		'"loginRoles":[{"connections":4,"name":"editor_app","principals":["editor"],"slaMillis":10000}],"name":"Qti","policies":[],"principals":[{"claims":[],"hiddenReads":[],"name":"editor","reads":[],"releases":[],"updates":[]}]'
	)(publisher)

const installed = (input: string): Installed => ({
	input,
	history: { kind: "fresh" },
	planAdvice: "off",
	installer: "bootstrapSuperuser"
})

const cases = [
	"consumer alone",
	"plan without publisher",
	"unknown recipient",
	"non-key import",
	"both",
	"stale pin",
	"migrate both",
	"written by the TypeScript API",
	"an unoffered principal",
	"one schema module"
] as const
type BundleCase = (typeof cases)[number]

/** Each refusal's code and the root it stands at. */
const refusedAt = (a: Answer): ReadonlyArray<string> =>
	a.kind === "refused"
		? Arr.map(
				a.refusals,
				(r) =>
					`${r.code} ${r.at.kind === "authorization" || r.at.kind === "source" ? r.at.kind : r.at.root}`
			)
		: [a.kind]

export const theEngineChecksARequestsInstallationsTogether = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...cases] satisfies ReadonlyArray<Reached<BundleCase>>,
		check:
			({ checkout }, c: Case<BundleCase>) =>
			(which) =>
				Effect.gen(function* () {
					const root = yield* checkout
					const fs = yield* FileSystem.FileSystem
					const corpus = yield* fs.readFileString(
						`${root}/compiler/core/test/desc-corpus/e2e-v1-0.desc`
					)
					const e2e = Str.trim(corpus)
					const engine = {
						executable: `${root}/compiler/compile/build/exec/grizzle-compile`,
						args: []
					}
					const consumer = consumerOf(e2e, pinned)
					const ask = (line: string) => Effect.orDie(exchange(engine, line))
					switch (which) {
						case "plan without publisher": {
							const a = yield* ask(
								requestLine({
									kind: "plan",
									installations: [installed(consumer)],
									authorization: { renames: [], drops: [], fills: [] }
								})
							)
							assert.deepEqual(refusedAt(a), ["GZ1109 Web"], "plan resolves every import")
							break
						}
						case "unknown recipient": {
							const unknown = Str.replace(
								'"principal":"visitor"',
								'"principal":"auditor"'
							)(publisherText)
							const a = yield* ask(
								requestLine({
									kind: "generate",
									installations: [installed(unknown), installed(consumer)]
								})
							)
							assert.deepEqual(
								refusedAt(a),
								["GZ0105 Web"],
								"the consumer must declare the offered principal"
							)
							break
						}
						case "non-key import": {
							const nonKey = Str.replace(
								zoneText(pinned),
								Str.replaceAll('"id"', '"title"')(zoneText(pinned))
							)(consumer)
							const a = yield* ask(
								requestLine({
									kind: "generate",
									installations: [installed(publisherText), installed(nonKey)]
								})
							)
							assert.deepEqual(
								refusedAt(a),
								["GZ1104 Web"],
								"the diagnostic names the key in the import definition"
							)
							break
						}
						case "consumer alone": {
							const a = yield* ask(
								requestLine({ kind: "generate", installations: [installed(consumer)] })
							)
							assert.deepEqual(
								refusedAt(a),
								["GZ1109 Web"],
								"an import whose publisher the request lacks"
							)
							break
						}
						case "both": {
							const a = yield* ask(
								requestLine({
									kind: "generate",
									installations: [installed(publisherText), installed(consumer)]
								})
							)
							assert.equal(
								a.kind,
								"generated",
								`a publisher and its consumer generate: ${Arr.join(refusedAt(a), "; ")}`
							)
							break
						}
						case "stale pin": {
							const stale = consumerOf(e2e, Str.padStart(64, "0")(""))
							const a = yield* ask(
								requestLine({
									kind: "generate",
									installations: [installed(publisherText), installed(stale)]
								})
							)
							assert.deepEqual(
								refusedAt(a),
								["GZ1110 Web"],
								"an import pinned to another definition"
							)
							break
						}
						case "written by the TypeScript API": {
							const own = (e: string) => (e === "Qti" ? "qti.schema.ts" : "web.schema.ts")
							const qti = writtenInput(root, "Qti", own, false)
							const web = writtenInput(root, "Web", own, false)
							const a = yield* ask(
								requestLine({ kind: "generate", installations: [installed(qti), installed(web)] })
							)
							assert.equal(
								a.kind,
								"generated",
								`g.publish and g.import, described, generate: ${Arr.join(refusedAt(a), "; ")}`
							)
							const js =
								a.kind === "generated"
									? Arr.join(
											Arr.map(a.modules, (m) => m.js),
											"\n"
										)
									: ""
							assert.ok(
								Str.includes('tag: "RoleRead", name: "zone"')(js) &&
									Str.includes(
										'FROM \\"Web__imports\\".\\"visitor__Zone\\" AS g__0 WHERE g__0.\\"id\\" = $1::int4'
									)(js),
								"the visitor's keyed read of Zone reads its own barrier view, its key bound"
							)
							break
						}
						case "an unoffered principal": {
							const qti = writtenInput(
								root,
								"Qti",
								(e) => (e === "Qti" ? "qti.schema.ts" : "web.schema.ts"),
								true
							)
							const web = writtenInput(
								root,
								"Web",
								(e) => (e === "Qti" ? "qti.schema.ts" : "web.schema.ts"),
								true
							)
							const a = yield* ask(
								requestLine({ kind: "generate", installations: [installed(qti), installed(web)] })
							)
							assert.deepEqual(
								refusedAt(a),
								["GZ1102 Web"],
								"a principal Qti does not offer items to reads no import of it"
							)
							break
						}
						case "one schema module": {
							const one = () => "bundle.schema.ts"
							const a = yield* ask(
								requestLine({
									kind: "generate",
									installations: [
										installed(writtenInput(root, "Qti", one, false)),
										installed(writtenInput(root, "Web", one, false))
									]
								})
							)
							assert.deepEqual(
								refusedAt(a),
								["GZ1015 Web"],
								"a schema module two installations export is refused at the second, never an internal error"
							)
							break
						}
						case "migrate both": {
							const qti = served(publisherText)
							const a = yield* ask(
								requestLine({
									kind: "migrateNew",
									installations: [
										{ installed: installed(qti), folder: "1_init" },
										{ installed: installed(consumer), folder: "1_init" }
									],
									authorization: { renames: [], drops: [], fills: [] }
								})
							)
							assert.ok(
								a.kind === "migrations",
								`a publisher and its consumer migrate: ${Arr.join(refusedAt(a), "; ")}`
							)
							assert.deepEqual(
								Arr.map(a.migrations, (m) => `${m.root} ${m.change.kind}`),
								["Qti folder", "Web folder"],
								"one coordinated migration drafts a folder for each"
							)
							const texts = (root: string) =>
								Arr.join(
									Arr.flatMap(a.migrations, (m) =>
										m.root === root && m.change.kind === "folder"
											? Arr.map(m.change.files, (x) => x.text)
											: []
									),
									""
								)
							assert.ok(
								Str.includes(`CREATE VIEW "Qti__published"."items"`)(texts("Qti")),
								"the publisher's folder creates its source view"
							)
							assert.ok(
								Str.includes(
									`GRANT SELECT ("id") ON TABLE "Qti__published"."items" TO "Web__importer"`
								)(texts("Web")) &&
									Str.includes(`CREATE VIEW "Web__imports"."visitor__Zone"`)(texts("Web")),
								"the consumer's folder takes its offer and creates its barrier view"
							)
							const committed = (root: string, text: string): Installed => ({
								...installed(text),
								history: {
									kind: "installed",
									snapshot: Option.getOrElse(
										Arr.findFirst(
											a.migrations,
											(m) => m.root === root && m.change.kind === "folder"
										).pipe(
											Option.flatMap((m) =>
												m.change.kind === "folder" ? Option.some(m.change.snapshot) : Option.none()
											)
										),
										() => assert.fail(`${root}'s snapshot`)
									)
								}
							})
							const again = yield* ask(
								requestLine({
									kind: "migrateNew",
									installations: [
										{ installed: committed("Qti", qti), folder: "2_again" },
										{ installed: committed("Web", consumer), folder: "2_again" }
									],
									authorization: { renames: [], drops: [], fills: [] }
								})
							)
							assert.deepEqual(
								again.kind === "migrations"
									? Arr.map(again.migrations, (m) => `${m.root} ${m.change.kind}`)
									: refusedAt(again),
								["Qti unchanged", "Web unchanged"],
								"the same bundle again changes nothing"
							)
							const snapshotIn = (answer: Answer, root: string): string =>
								answer.kind === "migrations"
									? Option.getOrElse(
											Arr.findFirst(answer.migrations, (m) => m.root === root).pipe(
												Option.flatMap((m) =>
													m.change.kind === "folder"
														? Option.some(m.change.snapshot)
														: Option.none()
												)
											),
											() => assert.fail(`${root}'s folder: ${Arr.join(refusedAt(answer), "; ")}`)
										)
									: assert.fail(`${root}'s folder: ${Arr.join(refusedAt(answer), "; ")}`)
							const at = (text: string, snapshot: string): Installed => ({
								...installed(text),
								history: { kind: "installed", snapshot }
							})
							const auth = { renames: [], drops: [], fills: [] }
							const q0 = snapshotIn(a, "Qti")
							const w0 = snapshotIn(a, "Web")
							const relogged = Str.replace('"name":"site"', '"name":"site2"')(consumer)
							const second = yield* ask(
								requestLine({
									kind: "migrateNew",
									installations: [
										{ installed: at(qti, q0), folder: "2_site2" },
										{ installed: at(relogged, w0), folder: "2_site2" }
									],
									authorization: auth
								})
							)
							const w1 = snapshotIn(second, "Web")
							const parsed = (text: string): object => {
								const r = readCanonical(text)
								return r.kind === "read" && Predicate.isObject(r.value)
									? r.value
									: assert.fail("a snapshot is canonical JSON")
							}
							const acceptedOf = (text: string): ReadonlyArray<unknown> => {
								const s = parsed(text)
								return Predicate.hasProperty(s, "accepted") && Arr.isArray(s.accepted)
									? s.accepted
									: assert.fail("a snapshot accepts contracts")
							}
							const idOf = (c: unknown): string =>
								Predicate.isObject(c) && Predicate.hasProperty(c, "id") && typeof c.id === "string"
									? c.id
									: assert.fail("a contract's id")
							const windowed = textOf({
								...parsed(w1),
								accepted: Arr.sort(
									[...acceptedOf(w0), ...acceptedOf(w1)],
									Order.mapInput(Order.String, idOf)
								)
							})
							const extra =
								'{"definition":{"attributes":[{"name":"id","type":{"kind":"int4"},"writing":{"kind":"caller"}}],"key":["id"],"kind":"base","writeMode":{"clock":{"kind":"own"},"kind":"insertOnly"}},"name":"Extra"},'
							const moved = Str.replace('"relations":[{', `"relations":[${extra}{`)(qti)
							const third = yield* ask(
								requestLine({
									kind: "migrateNew",
									installations: [
										{ installed: at(moved, q0), folder: "2_extra" },
										{ installed: at(relogged, windowed), folder: "3_held" }
									],
									authorization: auth
								})
							)
							assert.deepEqual(
								third.kind === "migrations"
									? Arr.map(third.migrations, (m) => `${m.root} ${m.change.kind}`)
									: refusedAt(third),
								["Qti folder", "Web unchanged"],
								"a reader holding its two adjacent generations keeps both while its publisher moves: its committed predecessor is the contract its own snapshot retains"
							)
							break
						}
					}
					c.note(which)
				}),
		oracle: { kind: "specification", name: "Pipeline's checkedAll and coordinatedOf" },
		box: "QTI publishing Qti.items to Web's visitor and the e2e fixture importing it, through the built engine",
		kept: [],
		kills: []
	}
)
