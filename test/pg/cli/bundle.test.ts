/**
 * The cross-installation check on the engine's real path (Grizzle.Compile.Pipeline: every installation checked once,
 * then checkedStage's Check.Published.checkBundle): grizzle-compile, as the Idris gate builds it in the checkout, answers
 * whole requests of two installations, QTI publishing Qti.items (Item's id and title) to Web's visitor and the e2e
 * fixture (compiler/test/core/desc-corpus/e2e-v1-0.desc) importing it as Zone, pinned to its definition.
 *
 * - generate of the consumer alone is refused GZ1109 at Web (its publisher is not in the request);
 * - generate of both is generated;
 * - the same pair written by g.publish and g.import generates, the visitor's reads of Zone each a statement of its own
 *   over its barrier view (a keyed one binding the key), and a principal Qti does not offer `items` to is refused GZ1102;
 * - plan reports a missing publisher, as the draft of the same request does (a plan is the draft's decision);
 * - an unrecognised recipient and a non-key import name the defective consumer.
 * - a consumer pinned to another definition than the publisher's is refused GZ1110 at Web;
 * - a request of two installations, one refused at its own check and the other at planning, answers both refusals in
 *   one run (a refusal of one installation hides no other's) and generates nothing;
 * - the two written by the TypeScript API from one schema module are refused GZ1015 at Web, the second to export it
 *   (a generated module is one installation's), never an internal error;
 * - migrateNew of both (QTI serving one login, as every migrated installation does) is one coordinated migration
 *   (Pipeline's coordinatedOf, Migrate.Coordinated, each root answered in the request's order): QTI's folder
 *   creates its source view, Web's takes its offer on it and creates its barrier view; and the same bundle again, from
 *   the snapshots it answered, changes neither.
 * - a publisher that newly offers `items` to Web drafts a snapshot-only folder beside Web's; with Web's folder
 *   committed and the publisher's snapshot-only folder omitted, the next migrateNew strictly refuses the committed
 *   bundle with GZ1013 at Web (no fallback to recorded barrier views), and once the publisher's snapshot-only folder is
 *   present beside Web's the same migrateNew resolves unchanged.
 *
 * Oracle: the specification, Pipeline's checkedStage, throughAll and coordinatedOf.
 */

import {
	type Answer,
	type Authorization,
	type Installed,
	readCanonical,
	requestLine,
	textOf
} from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import type { Relation, Schema } from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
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
import { openResidentEngine } from "#test/support/engine.ts"
import { bundleExports, pinned, publisherText } from "#test/unit/schema/publish.fixtures.ts"

/** The fixtures each have one layer. The wire writer orders all its declarations after the change. */
const withLayer = (text: string, change: (layer: Schema) => Schema): string => {
	const read = decodeInput(text)
	if (read.kind === "refused") {
		return assert.fail(`${read.refusal.path}: ${read.refusal.message}`)
	}
	const { input } = read
	const { schemas } = input.description
	assert.equal(schemas.length, 1)
	const written = encodeInput({
		...input,
		description: { ...input.description, schemas: [change(schemas[0])] }
	})
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Import Zone keyed by Qti.items' id, or deliberately request the non-key title. */
const consumerOf = (e2e: string, definition: string, column: "id" | "title"): string =>
	withLayer(e2e, (layer) => ({
		...layer,
		relations: [
			...layer.relations,
			{
				name: "Zone",
				definition: {
					kind: "imported",
					source: {
						installation: "Qti",
						publicationSchema: "Qti",
						publication: "items",
						definition: { kind: "pinnedDigest", digest: definition }
					},
					heading: [{ name: column, type: { kind: "int4" } }],
					key: [column]
				}
			}
		]
	}))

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
		? { ...x, stranger: g.principal("stranger", x.Web, [], [x.zones], [], [], [], [], [], []) }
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
const served = (...extra: ReadonlyArray<Relation>): string =>
	withLayer(publisherText, (layer) => ({
		...layer,
		relations: [...layer.relations, ...extra],
		loginRoles: [{ connections: 4, name: "editor_app", principals: ["editor"], slaMillis: 10000 }],
		principals: [
			{
				claims: [],
				hiddenReads: [],
				name: "editor",
				opens: [],
				reads: [],
				releases: [],
				requests: [],
				scopes: [],
				updates: []
			}
		]
	}))

const deadline = (input: string, slaMillis: number) =>
	withLayer(input, (layer) => ({
		...layer,
		loginRoles: Arr.map(layer.loginRoles, (role) => ({ ...role, slaMillis }))
	}))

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
	"partial bundle commit without publisher folder",
	"written by the TypeScript API",
	"an unoffered principal",
	"one schema module",
	"every refusal of every installation",
	"publisher planning refusal beside importer planning refusal"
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

/** The snapshot of the folder an answer drafts for `root`. */
const snapshotIn = (answer: Answer, root: string): string =>
	answer.kind === "migrations"
		? Option.getOrElse(
				Arr.findFirst(answer.migrations, (m) => m.root === root).pipe(
					Option.flatMap((m) =>
						m.change.kind === "folder" ? Option.some(m.change.snapshot) : Option.none()
					)
				),
				() => assert.fail(`${root}'s folder: ${Arr.join(refusedAt(answer), "; ")}`)
			)
		: assert.fail(`${root}'s folder: ${Arr.join(refusedAt(answer), "; ")}`)

/** An installation whose newest committed folder holds `snapshot`. */
const at = (text: string, snapshot: string): Installed => ({
	...installed(text),
	history: { kind: "installed", snapshot }
})

/** An installation whose newest committed folder holds `snapshot`, drafted after the folder holding `previous`. */
const following = (text: string, previous: string, snapshot: string): Installed => ({
	...installed(text),
	history: { kind: "following", previous, snapshot }
})

/** The authorization of a request that declares nothing. */
const auth: Authorization = { contract: false, renames: [], drops: [], fills: [], reshapes: [] }

/** Each installation's change by its kind, a drafted folder with the number of SQL files it holds. */
const changesOf = (a: Answer): ReadonlyArray<string> =>
	a.kind === "migrations"
		? Arr.map(a.migrations, (m) =>
				m.change.kind === "folder"
					? `${m.root} folder of ${m.change.files.length}`
					: `${m.root} ${m.change.kind}`
			)
		: refusedAt(a)

export const theEngineChecksARequestsInstallationsTogether = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...cases] satisfies ReadonlyArray<Reached<BundleCase>>,
		check:
			({ checkout }, c: Case<BundleCase>) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const root = yield* checkout
						const resident = yield* openResidentEngine(
							`${root}/compiler/build/exec/grizzle-compile`,
							[]
						)
						const fs = yield* FileSystem.FileSystem
						const corpus = yield* fs.readFileString(
							`${root}/compiler/test/core/desc-corpus/e2e-v1-0.desc`
						)
						const e2e = Str.trim(corpus)
						const consumer = consumerOf(e2e, pinned, "id")
						const ask = (line: string) => Effect.orDie(resident.exchange(line))
						const draft = (qti: Installed, web: Installed, folder: string) =>
							ask(
								requestLine({
									kind: "migrateNew",
									installations: [
										{ installed: qti, folder, retirePredecessor: { kind: "none" }, steps: [] },
										{ installed: web, folder, retirePredecessor: { kind: "none" }, steps: [] }
									],
									authorization: auth
								})
							)
						switch (which) {
							case "plan without publisher": {
								const a = yield* ask(
									requestLine({
										kind: "plan",
										installations: [
											{
												installed: installed(consumer),
												retirePredecessor: { kind: "none" },
												steps: []
											}
										],
										authorization: {
											contract: false,
											renames: [],
											drops: [],
											fills: [],
											reshapes: []
										}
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
								const nonKey = consumerOf(e2e, pinned, "title")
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
								const stale = consumerOf(e2e, Str.padStart(64, "0")(""), "id")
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
									Arr.some(
										Str.split(js, "\n"),
										(line) =>
											Str.includes('tag: "RoleRead", name: "zone"')(line) &&
											Str.includes('FROM \\"__grizzle__Web__imports\\".pb__')(line) &&
											Str.includes('WHERE g__0.\\"id\\" = $1::int4')(line)
									),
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
							case "every refusal of every installation": {
								const qti = withLayer(publisherText, (layer) => ({
									...layer,
									principals: [
										{
											claims: [],
											hiddenReads: [],
											name: "editor",
											opens: [],
											reads: ["nowhere"],
											releases: [],
											requests: [],
											scopes: [],
											updates: []
										}
									]
								}))
								const web = withLayer(e2e, (layer) => ({
									...layer,
									queries: [
										{
											body: {
												arms: [
													{
														atoms: [{ bindings: [], source: { kind: "relation", name: "Tag" } }],
														projection: [
															{
																head: {
																	kind: "term",
																	value: { atom: 0, attribute: "tag", kind: "attribute" }
																},
																name: "tag"
															}
														],
														selection: []
													}
												],
												kind: "rules"
											},
											cardinality: "many",
											gates: [],
											name: "allTags",
											params: [],
											premise: { kind: "none" },
											scans: []
										},
										...layer.queries
									],
									principals: Arr.map(layer.principals, (p) => ({
										...p,
										reads: ["allTags", ...p.reads]
									}))
								}))
								const a = yield* ask(
									requestLine({ kind: "generate", installations: [installed(qti), installed(web)] })
								)
								assert.deepEqual(
									refusedAt(a),
									["GZ0105 Qti", "GZ0307 Web"],
									"a check's refusal of one installation hides no planning refusal of another"
								)
								break
							}
							case "publisher planning refusal beside importer planning refusal": {
								const qti = withLayer(publisherText, (layer) => ({
									...layer,
									queries: [
										{
											body: {
												arms: [
													{
														atoms: [{ bindings: [], source: { kind: "relation", name: "Item" } }],
														projection: [
															{
																head: {
																	kind: "term",
																	value: { atom: 0, attribute: "id", kind: "attribute" }
																},
																name: "id"
															}
														],
														selection: []
													}
												],
												kind: "rules"
											},
											cardinality: "many",
											gates: [],
											name: "allItems",
											params: [],
											premise: { kind: "none" },
											scans: []
										},
										...layer.queries
									],
									policies: [
										{
											principal: "editor",
											relation: "Item",
											rows: { kind: "all" }
										}
									],
									principals: [
										{
											claims: [],
											hiddenReads: [],
											name: "editor",
											opens: [],
											reads: ["allItems"],
											releases: [],
											requests: [],
											scopes: [],
											updates: []
										}
									]
								}))
								const web = withLayer(consumer, (layer) => ({
									...layer,
									queries: [
										{
											body: {
												arms: [
													{
														atoms: [{ bindings: [], source: { kind: "relation", name: "Tag" } }],
														projection: [
															{
																head: {
																	kind: "term",
																	value: { atom: 0, attribute: "tag", kind: "attribute" }
																},
																name: "tag"
															}
														],
														selection: []
													}
												],
												kind: "rules"
											},
											cardinality: "many",
											gates: [],
											name: "allTags",
											params: [],
											premise: { kind: "none" },
											scans: []
										},
										...layer.queries
									],
									principals: Arr.map(layer.principals, (p) => ({
										...p,
										reads: ["allTags", ...p.reads]
									}))
								}))
								const a = yield* ask(
									requestLine({ kind: "generate", installations: [installed(qti), installed(web)] })
								)
								assert.deepEqual(
									refusedAt(a),
									["GZ0307 Qti", "GZ0307 Web"],
									"an unrelated planning refusal in a publisher never skips its importer's planning (Pipeline.idr:500)"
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
							case "partial bundle commit without publisher folder": {
								const offering = served()
								const withheld = withLayer(offering, (layer) => ({
									...layer,
									publications: Arr.map(layer.publications, (p) => ({
										...p,
										recipients: [{ installation: "Atlas", principal: "reader" }]
									}))
								}))
								const first = yield* draft(installed(withheld), installed(e2e), "1_init")
								const q0 = snapshotIn(first, "Qti")
								const w0 = snapshotIn(first, "Web")
								const second = yield* draft(at(offering, q0), at(consumer, w0), "2_read")
								assert.deepEqual(
									Arr.map(changesOf(second), (item) =>
										Str.startsWith("Web folder")(item) ? "Web folder" : item
									),
									["Qti folder of 0", "Web folder"],
									"an offer changes no object of its publisher: its folder is its snapshot alone, drafted beside its reader's"
								)
								const q1 = snapshotIn(second, "Qti")
								const w1 = snapshotIn(second, "Web")
								const partial = yield* draft(
									at(offering, q0),
									following(consumer, w0, w1),
									"3_next"
								)
								assert.deepEqual(
									refusedAt(partial),
									["GZ1013 Web"],
									"a reader's folder committed without its publisher's snapshot-only folder is strictly refused GZ1013 at the reader's snapshot"
								)
								const restored = yield* draft(
									following(offering, q0, q1),
									following(consumer, w0, w1),
									"3_next"
								)
								assert.deepEqual(
									changesOf(restored),
									["Qti unchanged", "Web unchanged"],
									"restoring the publisher's snapshot-only folder resolves the committed bundle with no further change"
								)
								break
							}
							case "migrate both": {
								const qti = served()
								const a = yield* ask(
									requestLine({
										kind: "migrateNew",
										installations: [
											{
												installed: installed(qti),
												folder: "1_init",
												retirePredecessor: { kind: "none" },
												steps: []
											},
											{
												installed: installed(consumer),
												folder: "1_init",
												retirePredecessor: { kind: "none" },
												steps: []
											}
										],
										authorization: {
											contract: false,
											renames: [],
											drops: [],
											fills: [],
											reshapes: []
										}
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
								const sourcePrefix = `CREATE VIEW "__grizzle__Qti__published".`
								const [, afterSource = ""] = Str.split(sourcePrefix)(texts("Qti"))
								const [sourceView] = Str.split(" ")(afterSource)
								assert.ok(
									Str.startsWith("ps__")(sourceView),
									"the publisher's folder creates its source view"
								)
								assert.ok(
									Str.includes(
										`GRANT SELECT ("id") ON TABLE "__grizzle__Qti__published".${sourceView} TO "Web__importer"`
									)(texts("Web")) &&
										Str.includes(`CREATE VIEW "__grizzle__Web__imports".pb__`)(texts("Web")),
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
													m.change.kind === "folder"
														? Option.some(m.change.snapshot)
														: Option.none()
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
											{
												installed: committed("Qti", qti),
												folder: "2_again",
												retirePredecessor: { kind: "none" },
												steps: []
											},
											{
												installed: committed("Web", consumer),
												folder: "2_again",
												retirePredecessor: { kind: "none" },
												steps: []
											}
										],
										authorization: {
											contract: false,
											renames: [],
											drops: [],
											fills: [],
											reshapes: []
										}
									})
								)
								assert.deepEqual(
									again.kind === "migrations"
										? Arr.map(again.migrations, (m) => `${m.root} ${m.change.kind}`)
										: refusedAt(again),
									["Qti unchanged", "Web unchanged"],
									"the same bundle again changes nothing"
								)
								const q0 = snapshotIn(a, "Qti")
								const w0 = snapshotIn(a, "Web")
								const site2 = deadline(consumer, 1001)
								const second = yield* ask(
									requestLine({
										kind: "migrateNew",
										installations: [
											{
												installed: at(qti, q0),
												folder: "2_site2",
												retirePredecessor: { kind: "none" },
												steps: []
											},
											{
												installed: at(site2, w0),
												folder: "2_site2",
												retirePredecessor: { kind: "none" },
												steps: []
											}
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
									Predicate.isObject(c) &&
									Predicate.hasProperty(c, "id") &&
									typeof c.id === "string"
										? c.id
										: assert.fail("a contract's id")
								const servingOf = (text: string): string => {
									const s = parsed(text)
									return Predicate.hasProperty(s, "generation") &&
										Predicate.isObject(s.generation) &&
										Predicate.hasProperty(s.generation, "contract") &&
										typeof s.generation.contract === "string"
										? s.generation.contract
										: assert.fail("a snapshot's generation serves a contract")
								}
								const ownOf = (text: string): unknown =>
									Option.getOrElse(
										Arr.findFirst(acceptedOf(text), (c) => idOf(c) === servingOf(text)),
										() => assert.fail("a snapshot accepts the contract it serves")
									)
								/** `current` restated adjacent to `prior`: accepting the contract each serves, its window naming prior's. */
								const windowed = (prior: string, current: string) =>
									textOf({
										...parsed(current),
										accepted: Arr.sort(
											[ownOf(prior), ownOf(current)],
											Order.mapInput(Order.String, idOf)
										),
										window: { kind: "adjacent", previous: servingOf(prior) }
									})
								const moved = served({
									name: "Extra",
									definition: {
										kind: "base",
										attributes: [
											{ name: "id", type: { kind: "int4" }, writing: { kind: "caller" } }
										],
										key: ["id"],
										writeMode: { kind: "insertOnly", clock: { kind: "own" } }
									}
								})
								const third = yield* ask(
									requestLine({
										kind: "migrateNew",
										installations: [
											{
												installed: at(moved, q0),
												folder: "2_extra",
												retirePredecessor: { kind: "none" },
												steps: []
											},
											{
												installed: following(site2, w0, windowed(w0, w1)),
												folder: "3_held",
												retirePredecessor: { kind: "none" },
												steps: []
											}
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
								const site3 = deadline(consumer, 1002)
								const fourth = yield* ask(
									requestLine({
										kind: "migrateNew",
										installations: [
											{
												installed: at(qti, q0),
												folder: "2_site3",
												retirePredecessor: { kind: "none" },
												steps: []
											},
											{
												installed: following(site3, w0, w1),
												folder: "3_site3",
												retirePredecessor: { kind: "none" },
												steps: []
											}
										],
										authorization: auth
									})
								)
								const w2 = snapshotIn(fourth, "Web")
								const held = (previous: string, current: string) =>
									ask(
										requestLine({
											kind: "migrateNew",
											installations: [
												{
													installed: at(qti, q0),
													folder: "2_again",
													retirePredecessor: { kind: "none" },
													steps: []
												},
												{
													installed: following(site3, previous, current),
													folder: "4_again",
													retirePredecessor: { kind: "none" },
													steps: []
												}
											],
											authorization: auth
										})
									)
								const adjacent = yield* held(w1, windowed(w1, w2))
								assert.deepEqual(
									adjacent.kind === "migrations"
										? Arr.map(adjacent.migrations, (m) => `${m.root} ${m.change.kind}`)
										: refusedAt(adjacent),
									["Qti unchanged", "Web unchanged"],
									"a true [W1, W2] history is read: W2 follows W1"
								)
								const gap = yield* held(w0, w2)
								assert.deepEqual(refusedAt(gap), ["GZ1013 Web"], "W0 cannot immediately precede W2")
								const stale = yield* held(w1, windowed(w0, w2))
								assert.deepEqual(
									refusedAt(stale),
									["GZ1013 Web"],
									"W2 cannot keep W0 when its real predecessor is W1"
								)
								/** W2 restated alone (same) though it serves another contract than W1: a changed singleton is no window. */
								const w2Alone = textOf({
									...parsed(w2),
									accepted: [ownOf(w2)],
									window: { kind: "alone", why: "same" }
								})
								const changedAlone = yield* held(w1, w2Alone)
								assert.deepEqual(
									refusedAt(changedAlone),
									["GZ1013 Web"],
									"W2 serving another contract than W1 cannot state its window alone, same"
								)
								break
							}
						}
						c.note(which)
					})
				),
		oracle: {
			kind: "specification",
			name: "Pipeline's checkedStage, throughAll and coordinatedOf"
		},
		box: "QTI publishing Qti.items to Web's visitor and the e2e fixture importing it, through the built engine",
		kept: [],
		kills: []
	}
)
