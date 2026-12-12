/**
 * A login's OpenAPI document (packages/openapi/src/openapi.ts), over logins drawn as `grizzle generate` compiles them,
 * with no database (test/support/served-login.ts compiledLogin): roles reading a generated schema's queries, an ordered
 * one read whole or paged, writing relations through ChangeSets whose facts each call supplies, perhaps through a query
 * entry that reads a context.
 *
 * Properties, of each login's document, read off its served file alone as generate writes it (ServedEntry openapi):
 * - Valid: it validates against the official OpenAPI 3.2 schema, vendored with its SHA-256, and against the OAS base
 *   schema, which validates its every Schema Object under the OAS dialect, offline (test/support/openapi/validator.ts).
 * - Canonical: its text is its value's canonical JSON, a final newline after it, so check compares bytes.
 * - One operation per program: its paths are exactly `/<login>/<role>/<program>` of each member of each role, each with
 *   one POST, its operationId `<role>.<program>` and its tags the role alone, its `grizzle-wire` header the one value of
 *   its wire's digest; and the document's root `x-grizzle-wire`, as the client reads it (packages/openapi/src/document.ts
 *   documentWire), records this grizzle's format (core/format-version.ts formatOf) and names the login, and holds every
 *   role by its name, one serving no program among them, with its served witness, whether its calls send the bearer
 *   token (exactly where it reads a context of a token's claims), and each of its programs' served wire.
 * - Each shape once: no Schema Object stands at two places in the document (every position JSON Schema 2020-12 reads a
 *   schema at, from each component, each request body, each event stream's item schema and each parameter's schema)
 *   unless its canonical text is no longer than the reference to the component of its digest
 *   (`{"$ref":"#/components/schemas/shared.<its SHA-256 in base32>"}`), and no record or array stands at two places in
 *   the document's wire (the root's roles and table) unless its text is no longer than a reference to the table's next
 *   entry (`{"$ref":"#/x-grizzle-wire/shared/<n>"}`). Every reference is read through as a reader does,
 *   so the properties above read the document as its readers do.
 * - Events by shape: each operation's stream is the events of its member's shape (live/events.ts events), one component
 *   each, discriminated by `event`; a read's upsert carries its row and `after`, and a write's answer is its
 *   outcome; a paged member's body takes its window. An answered read's `ready` (an answered(...) or a clocked
 *   member's) says in its `x-stream` that `end` follows it, and no other's does.
 * - Described, each name once: one tag per role, in the login's order, whose description names every context the role
 *   reads and says its calls need a bearer token exactly where it reads one; each operation's summary says what its
 *   program is (live or answered at its call's instant, paged by window, or a write); each operation's
 *   description names every relation its program writes, its key's fields and its parameters; and its
 *   `grizzle-wire` header's description names what a call naming no digest and one naming another are answered
 *   (live/events.ts wireRefusals).
 * - Short: what each text may depend on bounds it, whatever the program's size. A summary depends on its program's
 *   kind and shape alone; a body's description on its input's kind, its parameters' count and its facts' count by op;
 *   a tag's description on its role's name, its programs' count by what they do, and its contexts. Each is held to
 *   that within each document and, by a property whose case is two or three logins, across the documents of a case:
 *   two operations or roles alike in what it may depend on have the same text, so no summary grows with its program's
 *   relations.
 * - Bearer exactly where used: the document declares its bearer scheme exactly when some role reads a context, and an
 *   operation's security names it exactly when its role reads one.
 * - Exact errors: each operation's error event admits exactly the kinds of CallError its call over HTTP may end with:
 *   those the classification's tables (adapter live/call-error.ts readings) read the failures of the HTTP door and of
 *   the Db's opening as, and of its answer's sources: a live read's run and subscription, an answered read's run
 *   alone, and a ChangeSet's run and its refusing outcome.
 *
 * - Built once per role and member: a document's build makes one witness schema per role, a fact of the role alone,
 *   and one set of slot schemas per member (kernel/calls.ts callCounts), where each member built its role's witness
 *   again, 206 s of a 514 s generate of qti-pie's ledger result composition at grizzle 6c5a8bd1 (lane GENPERF); and
 *   each carrier's schema at most once a document, as many builds (live/wire.ts schemaAt) as its leaves' specs each
 *   built once, where each leaf built its spelling's language and printed its pattern again, 9 s of metis's suite
 *   installation's served files (packages/engine/src/live/schema.ts LeafSchemas).
 *
 * Oracle: the served file the document is read off, its members and their wires, the event model's own table, and the
 * classification's tables.
 *
 * Features: a list read, a paged read, an answered read, a write, a role reading a context, a
 * role reading none, a login no role of which reads a context, a schema shared, a wire node shared.
 */

import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { followed, type Gen, map, steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseSketchGen } from "#test/support/oracle/public/generate.ts"
import { lawLevelGen } from "#test/support/oracle/public/laws.ts"
import {
	type Document,
	documentBuildsOncePerRoleAndMember,
	documentHolds,
	type ResolvedDocument,
	resolvedDocument,
	resolvedDocuments,
	sharedDocumentsGen,
	tagSeenAgain,
	type Feature,
	unseen,
	documentsGen
} from "#test/support/unit/live/openapi.fixtures.ts"

/** A login's document: a case sketch and a law level, resolved after them (resolvedDocument). */
const oneDocument: Gen<ResolvedDocument> = map(
	followed(
		(source) => [source.draw(caseSketchGen), source.draw(lawLevelGen)] as const,
		([sketch, level]) => resolvedDocument(sketch, level)
	),
	([, document]) => document
)

/** A cross-document case's documents, each resolved after them in order (resolvedDocuments). */
const resolvedOf = (
	documents: Gen<ReadonlyArray<Document>>
): Gen<ReadonlyArray<ResolvedDocument>> =>
	map(followed(documents, resolvedDocuments), ([, resolved]) => resolved)

/**
 * A login's OpenAPI document validates, is canonical, and holds one operation per program, its events its shape's.
 *
 * Budget: its suite's count before the conversion (unit/live/openapi-logins: 60 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const aLoginsOpenAPIDocumentValidatesIsCanonicalAndHoldsOneOperationPerProgramItsEventsItsShapes =
	property.explore(oneDocument, {
		needs: {},
		situations: [
			"a list read",
			"a paged read",
			"an answered read",
			"a write",
			"a role reading a context",
			"a role reading none",
			"a login no role of which reads a context",
			"a schema shared",
			"a wire node shared"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: Case<Feature>) => (document) => documentHolds(notes, unseen(), document),
		oracle: {
			kind: "specification",
			name: "the served file the document is read off and the event model's own table"
		},
		budget: { floor: 15, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\t\tevents[shape.shape]",
				replacement: '\t\tevents[shape.shape === "list" ? "answeredList" : shape.shape]',
				why: "A live read's events are drawn from the answered shape's, with no `remove` and a ready that says `end` follows it."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original:
					'\t\t\treturn [["x-stream", descriptor.next === "end" ? { role, next: descriptor.next } : { role }]]',
				replacement: '\t\t\treturn [["x-stream", { role }]]',
				why: "An answered read's ready does not say that `end` follows it."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: `\t\t\treturn \`An answered \${what}, once at the call's instant\``,
				replacement: `\t\t\treturn \`A live \${what}, once at the call's instant\``,
				why: "An answered read's summary says live: answered treated as live."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\t\tappendAll(operations, own)",
				replacement: `\t\tappendAll(operations, own.length > 0 ? [...own, { ...own[0], path: \`/\${file.login}/\${role.name}\` }] : own)`,
				why: "An operation for each role beside its programs'."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: `\t\t\t: [\`It \${deed.kind} \${listed(deed.relations)}.\`]),`,
				replacement: `\t\t\t: [\`It \${deed.kind} \${listed(deed.relations.slice(0, -1))}.\`]),`,
				why: "An operation's description names all its written relations but its last."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: `\t\t\tdescription: \`The digest of the program's wire form, as x-grizzle-wire states it: a call naming none is answered \${wireRefusals.absent}, and one naming another form \${wireRefusals.other}, so no client decodes by a form the server no longer serves.\`,`,
				replacement: `\t\t\tdescription: \`The digest of the program's wire form, as x-grizzle-wire states it: a call naming none is answered \${wireRefusals.absent}, and one naming another form refused, so no client decodes by a form the server no longer serves.\`,`,
				why: "The `grizzle-wire` header's description names no stale answer."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\tfile.roles.some(readsContext)",
				replacement: "\tfile.roles.some(readsContext) || file.roles.length > 0",
				why: "The bearer scheme is declared for every login."
			},
			{
				file: "packages/engine/src/live/shape.ts",
				original: "\t\t.filter(([kind]) => kinds.has(kind))\n",
				replacement: "",
				why: "Every error event admits every kind, as before."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "{ post: operationJson(o, operationSchemas(at)) }",
				replacement: "{ post: operationJson(o, { ...operationSchemas(at), body: o.body }) }",
				why: "Each request body is written as its operation built it, every schema in it inline."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\tconst wires = shareRepeated([wire], wireSharing)",
				replacement: "\tconst wires = { roots: [wire], table: [] }",
				why: "The document's wire is written whole, each repeated node at every place it stands."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\t\t\t[formatKey]: formatOf.openapi,",
				replacement: "",
				why: "The document's wire records no format, so a client reads a document of any grizzle as this one's."
			}
		]
	})

/**
 * A login's OpenAPI documents are short: a summary, a body's description and a tag's description depend on what each
 * may depend on alone, across the two or three documents of a case as within each.
 *
 * Budget: openapi-logins's count (unit/live/openapi-logins, 60 independent cases and none steered), the claim it held
 * across those cases before the conversion. Every case holds one case sketch's documents at two law levels
 * (documentsGen), each of a login of its own, so a text is seen again where the logins' roles coincide; two logins whose
 * roles coincide in name, contexts and deed counts but write different relations are kept (its kept token, found by the
 * kill's mutant at the runner's budget and shrunk). A witness whose turn aims at a tag's description seen again draws
 * the second document of the first's login (sharedDocumentsGen), so every role's tag is seen again, rather than leave
 * the situation to the tape: its fixed floor witnesses missed it once bbf0a29d drew a law level's order.
 */
export const aLoginsOpenAPIDocumentIsShortEachTextDependingOnWhatItMayDependOnAloneAcrossDocuments =
	property.explore(
		steeredAtList(resolvedOf(documentsGen), [[tagSeenAgain, resolvedOf(sharedDocumentsGen)]]),
		{
			needs: {},
			situations: [
				"a summary seen again under what it may depend on",
				"a body's description seen again under what it may depend on",
				"a tag's description seen again under what it may depend on"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, notes: Case<Feature>) => (documents) =>
				Effect.gen(function* () {
					const seen = unseen()
					for (const document of documents) {
						yield* documentHolds(notes, seen, document)
					}
				}),
			oracle: {
				kind: "specification",
				name: "the served file each document is read off: what each text may depend on"
			},
			budget: { floor: 15, steered: 0 },
			kept: [
				{
					token: ReplayToken(
						"test/unit/live/openapi.test.ts#aLoginsOpenAPIDocumentIsShortEachTextDependingOnWhatItMayDependOnAloneAcrossDocuments:-:3.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.0.1.0.0.1.0.0.1.0.1.0.1.2.1.0.1.0.0.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.1.0.0.1.0.1.0.0"
					),
					reason:
						"two logins whose roles share a name, contexts and deed counts but write different relations, so a role's description that named its relations would differ under what it may depend on",
					since: "2026-11-16"
				}
			],
			kills: [
				{
					file: "test/support/unit/live/openapi.fixtures.ts",
					original: '\t\t[sketch, source.draw(lawLevelGen), "first\'s"]',
					replacement: '\t\t[sketch, source.draw(lawLevelGen), "drawn"]',
					why: "The aim's second document draws a login of its own, so no witness sees a role's tag again but by the tape's luck; the property fails on its unreached tag's description seen again."
				},
				{
					file: "packages/openapi/src/openapi.ts",
					original: '\t\t\treturn "A write"',
					replacement: `\t\t\treturn member.wire.member.shape === "write" && member.wire.member.outcome.kind === "change"\n\t\t\t\t? \`A write of \${listed(member.wire.member.outcome.relations)}\`\n\t\t\t\t: "A write"`,
					why: "A write's summary names the relations it writes."
				},
				{
					file: "packages/openapi/src/openapi.ts",
					original: `\t\treturn count === 0 ? [] : [\`\${count} \${deedWords[kind]}\`]`,
					replacement: `\t\treturn count === 0\n\t\t\t? []\n\t\t\t: [\n\t\t\t\t\t\`\${count} \${deedWords[kind]} \${listed(\n\t\t\t\t\t\tprograms.flatMap((program) =>\n\t\t\t\t\t\t\tprogram.deed.kind === kind && program.deed.kind !== "reads" ? program.deed.relations : []\n\t\t\t\t\t\t)\n\t\t\t\t\t)}\`\n\t\t\t\t]`,
					why: "A role's description names the relations its programs write."
				},
				{
					file: "packages/openapi/src/openapi.ts",
					original: `\t\t\treturn \`The call's input: \${params}; \${factsWords(input.facts)}.\``,
					replacement: `\t\t\treturn \`The call's input: \${params}; \${factsWords(input.facts)}, \${listed(input.facts.map((f) => f.relation))}.\``,
					why: "A body's description names the relations of its facts."
				}
			]
		}
	)

/**
 * A login's OpenAPI document is built once per role and member: one witness schema per role, one set of slot schemas
 * per member, its build linear in them; and each carrier's schema at most once, however many leaves share its spec.
 *
 * Budget: 20 runs, each one login's document counted once.
 */
export const aLoginsOpenAPIDocumentBuildsOneWitnessSchemaPerRoleAndOneSetOfSlotSchemasPerMember =
	property.explore(oneDocument, {
		needs: { calls: callCounting },
		situations: [],
		check: () => (document) => documentBuildsOncePerRoleAndMember(document),
		oracle: {
			kind: "specification",
			name: "the served file's roles and members, the counted builds"
		},
		budget: { floor: 5, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/live/openapi.test.ts#aLoginsOpenAPIDocumentBuildsOneWitnessSchemaPerRoleAndOneSetOfSlotSchemasPerMember:-:3.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.1.2.1.2.1.0.1.2.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.cn4.8ff.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.cn4.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.0.0.1.0.0.0.0.0.1.0.0.1.1.0.1.0.0.0.1.1.0"
				),
				reason:
					"a page of a cross join of one relation with itself under its <> of a float, its order led by the first read's float: the seek past the anchor, one row comparison of both reads, bounds the first read's walk by its leading column, and a split of that walk around 0 stated it in each seek, which reads the first read alone (sql/bind.ts walkBounds)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\treturn conjuncts.filter(ownRead(written, enclosing)).filter((c) => {",
				replacement: "\treturn conjuncts.filter((c) => {",
				why: "A walk's bound that reads another item of its level is stated in each seek of the walk's split, where that item is out of reach: print scope refuses the statement (42P01)."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\t\tconst items = eventsOf(shape, witness, operationId, leaves)",
				replacement:
					"\t\tconst items = eventsOf(shape, witnessSchema(roleWitness(role), leaves.of), operationId, leaves)",
				why: "Each member builds its role's witness schema again, members times relations times fields: 206 s of a generate."
			},
			{
				file: "packages/engine/src/live/schema.ts",
				original:
					"\t\treturn this.#carriers.getOrInsertComputed(jsonText(spec), () => scalarSchema(spec))",
				replacement: "\t\treturn scalarSchema(spec)",
				why: "Each leaf builds its carrier's schema again, its spelling's language built and its pattern printed at every field of its type: 9 s of metis's suite installation's served files."
			}
		]
	})
