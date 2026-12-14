/**
 * The cross-installation check on the engine's real path (compiler/compile Pipeline: every installation checked once,
 * then checkedAll's Check.Published.checkBundle): grizzle-compile, as the Idris gate builds it in the checkout, answers
 * whole requests of two installations, QTI publishing Qti.items (Item's id and title) to Web's visitor and the e2e
 * fixture (compiler/core/test/desc-corpus/e2e-v1-0.desc) importing it as Zone, pinned to its definition.
 *
 * - generate of the consumer alone is refused GZ1109 at Web (its publisher is not in the request);
 * - generate of both is generated;
 * - a consumer pinned to another definition than the publisher's is refused GZ1110 at Web;
 * - migrateNew of both is refused GZ0090 (not implemented: a publication's offers and an import's bindings install
 *   only in the bundle's one coordinated transaction, not landed yet), so no folder installs half a bundle.
 *
 * Oracle: the specification, Pipeline's checkedAll and crossInstallation.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { type Answer, type Installed, requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { exchange } from "#cli/engine.ts"

/** Qti.items' definition digest (Check.Schema.Publication.publicationDigest), the pin a current consumer states. */
const pinned = "62bf8397d69e5277b89dc54e976d0819aca1ee7695197733088bc1b651e1c26b"

const publisher =
	'{"description":{"root":"Qti","schemas":[{"bases":[],"claims":[],"constraints":[],"endpoints":[],' +
	'"enumerations":[],"flows":[],"functions":[],"lockGroups":[],"loginRoles":[],"name":"Qti","policies":[],' +
	'"principals":[],"psqlLogins":[],"publications":[{"attributes":["id","title"],"name":"items",' +
	'"recipients":[{"installation":"Web","principal":"visitor"}],"relation":"Item"}],' +
	'"queries":[],"refinements":[],"relations":[{"definition":{"attributes":[{"name":"id","type":{"kind":"int4"},' +
	'"writing":{"kind":"caller"}},{"name":"title","type":{"kind":"int4"},"writing":{"kind":"caller"}}],' +
	'"key":["id"],"kind":"base","writeMode":{"clock":{"kind":"own"},"kind":"insertOnly"}},"name":"Item"}],' +
	'"sums":[],"updatePrograms":[],"watches":[]}]},"emit":{"exports":[]},"format":"grizzle.desc",' +
	'"spans":{"files":[],"spans":[]},"version":11}'

/** The e2e fixture importing Zone(id int4) keyed by id from Qti's Qti.items, pinned to `definition`. */
const consumerOf = (e2e: string, definition: string): string =>
	Str.replace(
		'"name":"Tag"}],"sums":',
		`"name":"Tag"},{"definition":{"heading":[{"name":"id","type":{"kind":"int4"}}],"key":["id"],"kind":"imported","source":{"definition":"${definition}","installation":"Qti","publication":"items","publicationSchema":"Qti"}},"name":"Zone"}],"sums":`
	)(e2e)

const installed = (input: string): Installed => ({
	input,
	history: { kind: "fresh" },
	planAdvice: "off",
	installer: "bootstrapSuperuser"
})

const cases = ["consumer alone", "both", "stale pin", "migrate both"] as const
type BundleCase = (typeof cases)[number]

/** Each refusal's code and the root it stands at. */
const refusedAt = (a: Answer): ReadonlyArray<string> =>
	a.kind === "refused"
		? Arr.map(a.refusals, (r) => `${r.code} ${r.at.kind === "authorization" || r.at.kind === "source" ? r.at.kind : r.at.root}`)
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
					const corpus = yield* fs.readFileString(`${root}/compiler/core/test/desc-corpus/e2e-v1-0.desc`)
					const e2e = Str.trim(corpus)
					const engine = { executable: `${root}/compiler/compile/build/exec/grizzle-compile`, args: [] }
					const consumer = consumerOf(e2e, pinned)
					const ask = (line: string) => Effect.orDie(exchange(engine, line))
					switch (which) {
						case "consumer alone": {
							const a = yield* ask(requestLine({ kind: "generate", installations: [installed(consumer)] }))
							assert.deepEqual(refusedAt(a), ["GZ1109 Web"], "an import whose publisher the request lacks")
							break
						}
						case "both": {
							const a = yield* ask(
								requestLine({ kind: "generate", installations: [installed(publisher), installed(consumer)] })
							)
							assert.equal(a.kind, "generated", `a publisher and its consumer generate: ${Arr.join(refusedAt(a), "; ")}`)
							break
						}
						case "stale pin": {
							const stale = consumerOf(e2e, Str.padStart(64, "0")(""))
							const a = yield* ask(
								requestLine({ kind: "generate", installations: [installed(publisher), installed(stale)] })
							)
							assert.deepEqual(refusedAt(a), ["GZ1110 Web"], "an import pinned to another definition")
							break
						}
						case "migrate both": {
							const a = yield* ask(
								requestLine({
									kind: "migrateNew",
									installations: [
										{ installed: installed(publisher), folder: "1_init" },
										{ installed: installed(consumer), folder: "1_init" }
									],
									authorization: { renames: [], drops: [], fills: [] }
								})
							)
							assert.deepEqual(
								refusedAt(a),
								["GZ0090 Qti", "GZ0090 Web"],
								"a migration of a publication and of an import waits for the coordinated transaction"
							)
							break
						}
					}
					c.note(which)
				}),
		oracle: { kind: "specification", name: "Pipeline's checkedAll and crossInstallation" },
		box: "QTI publishing Qti.items to Web's visitor and the e2e fixture importing it, through the built engine",
		kept: [],
		kills: []
	}
)
