/**
 * Constructs the generator refuses, notices or emits in a fixed form, each planted into a generated document. A case
 * draws a document and an author config that fits it, and plants one operation (tagged `planted`, so its command is the
 * only one in the `planted` group's modules) holding one construct from a named family; its row, computed from what was
 * drawn (the family's variant, the document's line, the config's scalar switch), says which refusals and notices
 * generation names at the plant's pointers, whether the operation keeps its command, and what the emitted modules hold.
 *
 * The rows: a deepObject over a union that admits a scalar is refused (PRM-27), with its operation when required
 * (OPR-08), unless the scalar switch admits it as one JSON value; a union of objects alone takes JSON. A discriminator
 * with no composition keyword is refused at it (DSC-05); one over allOf, a partial mapping or an inline branch refuses
 * nothing. A multipart part typed as XML over an object is refused at its media type (XML-01), with its operation when
 * required (OPR-09), and never built as a JSON part; an object part sent as JSON is one; an opaque XML body is
 * generated. A 3.0 default outside its type is refused at it (S30-27) and help omits it, where 3.1 and 3.2 keep it. A
 * 3.0 read-only body property is no flag; 3.1 and 3.2 keep it. A password property is a secret-file flag and a password
 * part a secret part flag, each with its description, where a binary part keeps its path flag and an array of
 * passwords has none. A 3.0 byte string and every base64 contentEncoding are base64 files; a 3.1 or 3.2 byte string is
 * a plain string. A number and a safe integer are numeric flags carried as JsonNumber, an int64 its own flag. A
 * requirement naming an undeclared scheme is reported once at the name (SEC-09, SEC-10 on 3.2), and with its operation
 * when no alternative remains (SEC-06). A group whose tag folds to a fixed api module's segment is refused at the tag
 * (TAG-02) and has no command. A 3.2 event stream whose itemSchema names a ready event gives its command `--follow`
 * exactly when the runtime can match a 2xx status to it: under 200, 2XX or default alone, or default beside a 200, and
 * never under default beside a 2XX or under 4XX; a stream before 3.2 names no events and is never followed. A field or
 * body whose keywords sit on several schema objects (through allOf, or beside a 3.1 or 3.2 `$ref`) takes what all of
 * them declare: its int64 width, an array's items, its base64 encoding, its help annotations, a binary body's byte
 * bound and its content type. A file flag a JSON and a multipart body share is a secret part flag when the part is a
 * password and is described by the JSON field's encoding, in either media order.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect } from "effect"
import { Digest } from "effect/crypto"
import {
	AIMS,
	brokenEmitted,
	caseGen,
	type Feature,
	generatedAt,
	sortedFacts
} from "#test/emit/constructs.fixtures.ts"
import { digestService } from "#test/support/digest.ts"

/**
 * A planted construct is refused, noticed or emitted exactly as its row says. It replaces 48 example cases (the m2 and
 * m3 fixes of dpany, dsc-fixes, s30-fixes, password-file, fmt-fixes and sec-fixes, and api.test's reserved segment),
 * so its budget is 48 independent cases; every required situation has an aimed arm, so 2 steered cases a situation
 * reach them.
 */
export const constructs = property.explore(steeredAt(caseGen, AIMS), {
	needs: { dir: Scratch.dir, digest: digestService },
	situations: [
		"a deepObject over an object or a scalar",
		"a deepObject over objects alone",
		"a discriminator with no composition",
		"a discriminator over a composition",
		"a schema-driven XML part",
		"a JSON object part",
		"an opaque XML body",
		"a default outside its type",
		"a read-only body property",
		"a password property",
		"a password or binary part",
		"a byte or base64 property",
		"a numeric property",
		"an undeclared requirement name",
		"a tag folding to a fixed api module",
		"a required deepObject refused with its operation",
		"a deepObject the scalar switch admits",
		"a required XML part refused with its operation",
		"a 3.0 default refused",
		"a nonconforming default kept as an annotation",
		"a 3.0 read-only property left out",
		"a read-only property through a reference",
		"a described password",
		"a binary part",
		"a 3.0 byte property",
		"a base64 contentEncoding",
		"an int64 property",
		"an undeclared name beside a declared one",
		"a 3.2 undeclared name",
		"a tag folding to servers",
		"a streamed response",
		"a default stream beside a 2XX response",
		"a default stream beside a 200 response",
		"a schema across objects",
		"a file flag of two media",
		"an int64 through allOf",
		"an int64 array through allOf",
		"a base64 string through allOf",
		"annotations through allOf",
		"a binary body bounded through allOf",
		"a content type beside a reference",
		"a JSON field before a password part",
		"a password part before a JSON field"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check:
		({ dir, digest }, k: Case<Feature>) =>
		(drawnCase) =>
			Effect.gen(function* () {
				const { plant } = drawnCase
				k.note(plant.family)
				k.noteAll(plant.variants)
				const root = yield* dir
				const service = yield* digest
				const generated = yield* Effect.provideService(
					generatedAt(root, drawnCase),
					Digest.Digest,
					service
				)
				assert.deepEqual(
					{
						facts: sortedFacts(generated.facts),
						commanded: generated.commanded,
						broken: plant.commanded ? brokenEmitted(generated.modules, plant.emitted) : []
					},
					{ facts: sortedFacts(plant.facts), commanded: plant.commanded, broken: [] }
				)
			}),
	oracle: {
		kind: "specification",
		name: "each planted construct's row: its refusals and notices at the plant, its command, and the emitted modules' text"
	},
	kept: [
		{
			token: ReplayToken(
				"packages/cli-generator/test/emit/constructs.test.ts#constructs:-:2.3.5.0.0.0.0.0.0.4.5.4.0.0.0.0.0.1.0.0.0.1.0.2.0.0.0.0.0.0.0.1.0.0.0.1.1.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0.0.0.1.1.0.0.0.0.1.1.0.1.4.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"a 3.2 document whose `Client` tag and `Client` schema both fold past the root's `Client` runtime import to `Client2`, the `pets` group's body reading the schema: cli/pets.ts was offered every api namespace, the `Client` group's among them, so its domain name clashed with that namespace and generation failed with name-clash (lane N-CLIGEN-EMIT, Neon cligen.2 #1); a cli module now reads domain schemas through its one `Domain` namespace, so no domain name binds beside a namespace",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"packages/cli-generator/test/emit/constructs.test.ts#constructs:-:2.3.0.0.0.0.0.0.2.0.0.1.0.0.0.3.3.0.0.0.0.0.1.0.0.1.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.1.1.0.0.1.0.1.0.0.1.1.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.1.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.1.1.0.0.0.1.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.a.0.0.0"
			),
			reason:
				"a 3.2 multipart part `{ type: string, format: binary }`: its format stayed in the validation copy with no SCH-54 notice, since removalCode spared `binary` and `byte` on every line, though only 3.0 reads them (neon-r2 cg-normalize#6)",
			since: "2026-12-09"
		}
	],
	budget: { floor: 12, steered: 84 },
	kills: [
		{
			file: "packages/cli-generator/src/names/field-facts.ts",
			original: "const fieldReads = Arr.map(field.nodes, read)",
			replacement: "const fieldReads = Arr.map(Arr.take(field.nodes, 1), read)",
			why: "A field's facts are read from its own schema object alone, never from what it reaches through allOf, as emit's own walker read them before cligen.1 #1, so an int64 integer through allOf is a numericFlag that rounds past 2^53 and a binary body through allOf loses its byte bound; the property fails."
		},
		{
			file: "packages/cli-generator/src/names/field-facts.ts",
			original: "Arr.findFirst(field.nodes, ({ keywords }) => keywords.items !== undefined)",
			replacement:
				"Arr.findFirst(Arr.take(field.nodes, 1), ({ keywords }) => keywords.items !== undefined)",
			why: "A repeated field's items are looked for on its own schema object alone, so an array of int64 integers through allOf has no items, its width is unsettled and its command is refused; the property fails."
		},
		{
			file: "packages/cli-generator/src/names/flatten.ts",
			original: 'siblings: line !== "3.0"',
			replacement: "siblings: false",
			why: "A $ref's siblings are never read, as on 3.0, so on 3.1 a contentMediaType beside a $ref to a base64 string is no content type in the file flag's help; the property fails."
		},
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original: '({ alternative, facts }) => alternative.codec === "multipart" && facts.password',
			replacement:
				'({ alternative, facts }) => alternative === source.readings[0].alternative && alternative.codec === "multipart" && facts.password',
			why: "A file flag is a secret part only when its first media alternative reads it as a password, as before cligen.1 #1, so a JSON field before a password part keeps a plain path flag; the property fails."
		},
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original: "Arr.findFirst(source.readings, (reading) =>",
			replacement: "Arr.findFirst(Arr.take(source.readings, 1), (reading) =>",
			why: "A file flag's description reads its first media alternative alone, so a password part before a JSON base64 field describes no file; the property fails."
		},
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original: "tokens: edit.path.slice(0, -1)",
			replacement: "tokens: edit.path",
			why: "A refused default's place names the default member rather than its schema object, so no field's default is refused and a 3.0 default outside its type reappears in help; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/schemas.ts",
			original: '\t"3.2": new Set()\n',
			replacement: '\t"3.2": new Set(["binary", "byte"])\n',
			why: "A 3.2 `format: binary` or `byte` is spared as if the line read it, so it stays unasserted with no SCH-54 notice; the property fails on its kept case."
		},
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original: "\t\t\t\treturn reachesDefault\n",
			replacement: "\t\t\t\treturn true\n",
			why: "A default response counts as one a 2xx status can match whatever else is declared, as before cligen.2 #6, so a default stream beside a 2XX JSON response gives its command --follow; the property fails."
		},
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original: "const reachesDefault = !Arr.every(successStatuses, (status) => named.has(status))",
			replacement: "const reachesDefault = named.size === 0",
			why: "A default response counts only when no key names a 2xx status, so a default stream beside a 200 JSON response, which 201 to 299 reach, gives its command no --follow; the property fails."
		},
		{
			file: "packages/cli-generator/src/names/fold.ts",
			original: "!reservedWords.has(value)",
			replacement: "reservedWords.has(value)",
			why: "Only a reserved word reads as a binding name (names/fold.ts isIdentifier, which SafeIdentifier refines), so no name the fold or the plan composes is a SafeIdentifier and every name the emitters read is refused, and no planted construct generates; the property fails (TESTPOLICY2's census mutant 5179ff1319, which cli-package.test.ts#binRun killed only while printer.ts checked its own literal names as it loaded)."
		},
		{
			file: "packages/cli-generator/src/generate.ts",
			original: "[...planned, ...emitted]",
			replacement: "[...emitted]",
			why: "Generation reports only the emitters' diagnostics and drops the names plan's, so a planted construct's plan refusals go unreported; the property fails (CATCH's evidence, mutant b010c7e5d4)."
		},
		{
			file: "packages/cli-generator/src/normalize/parameters.ts",
			original: "\t\t(flat.types.length > 0\n",
			replacement: "\t\t(flat.types.length > -1\n",
			why: "objectOnly reads every schema as typed, so an untyped one's anyOf and oneOf members and its properties go unread and a union of objects alone is decided by an empty type list; the property fails (CATCH's evidence, mutant cea7370574, restated on the flattened walk)."
		},
		{
			file: "packages/cli-generator/src/generate.ts",
			original:
				"[\n\t\t\tdomain,\n\t\t\t...apiFiles,\n\t\t\t...cli.files,\n\t\t\t...scaffold,\n\t\t\t{ content: printGenerationReport(report, document), path: reportPath }\n\t\t]",
			replacement:
				"[domain, ...apiFiles, ...scaffold, { content: printGenerationReport(report, document), path: reportPath }]",
			why: "Generation writes no cli module, so a planted operation's flags are never emitted; the property fails (CATCH's evidence, mutant cc03257159)."
		},
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: "\t\tArr.some(named, (key) => sameKey(operation, key))",
			replacement: "\t\tArr.every(named, (key) => sameKey(operation, key))",
			why: "Generation drops every operation unless an operation-scope refusal names them all, so a planted operation refused with its operation keeps its command; the property fails (CATCH's evidence, mutant 17eccca995)."
		},
		{
			file: "packages/cli-generator/src/generate.ts",
			original: "[...validated, ...resolution.diagnostics, ...checked, ...outside]",
			replacement: "[...validated, ...resolution.diagnostics, ...outside]",
			why: "Generation drops check's spec-text diagnostics, so an undeclared requirement name or a discriminator check refuses goes unreported; the property fails (CATCH's evidence, mutant fc539bd378)."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original:
				"node.allowReserved === undefined && node.explode === undefined && node.style === undefined",
			replacement: "false",
			why: "Every multipart part is taken to have an Encoding style, so a part's typing from its content type is lost and a schema-driven XML part is not refused; the property fails (CATCH's evidence, mutant 7c01739c69)."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "\tfor (let index = items.length - 1; index >= 0; index -= 1) {",
			replacement: "\tfor (let index = items.length - 1; index >= 0; index -= 0) {",
			why: "The resolver's ordered push never steps past its last item, so resolving a document with nested members never ends; the property fails (CATCH's evidence, mutant 041212ab52)."
		},
		{
			file: "packages/cli-generator/src/names/field-facts.ts",
			original: '\t\tdeprecated: Option.contains(member("deprecated"), true),',
			replacement: '\t\tdeprecated: !Option.contains(member("deprecated"), true),',
			why: "Every body field reads as deprecated, so its help line carries a deprecated mark it does not have; the property fails (CATCH's evidence, mutant d580f26a10)."
		},
		{
			file: "packages/cli-generator/src/check/path-items.ts",
			original: "onNone: () => [],\n\t\t\t\t\tonSome: (held) =>",
			replacement: "onNone: () => [undefined as never],\n\t\t\t\t\tonSome: (held) =>",
			why: "A path item without additionalOperations is read as holding an undefined one, so reading a planted path's operations fails; the property fails (CATCH's evidence, mutant cd059841a8)."
		},
		{
			file: "packages/cli-generator/src/names/fold.ts",
			original:
				"export const foldKebab = (input: string): Result.Result<Folded<KebabName>, EmptyFold> => {\n\tconst parts = words(input)\n\tif (parts.length === 0) {\n\t\treturn Result.fail(new EmptyFold({ input }))\n\t}",
			replacement:
				"export const foldKebab = (input: string): Result.Result<Folded<KebabName>, EmptyFold> => {\n\tconst parts = words(input)\n\tif (parts.length !== 0) {\n\t\treturn Result.fail(new EmptyFold({ input }))\n\t}",
			why: "Folding a name refuses every non-empty name, so no operation, parameter or field gets a name; the property fails (CATCH's evidence, mutant 077846b20e)."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "[member.document, member.value]",
			replacement: "[member.value]",
			why: "A document set's members lose their documents, so references between them do not resolve; the property fails (CATCH's evidence, mutant 65477481ca)."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original:
				'[\n\t\t...operation.pipe(\n\t\t\tOption.map((tokens): Source => ({\n\t\t\t\tpointer: formatPointer([...tokens, "security"]),\n\t\t\t\trows: ["SEC-01", "SEC-04"]\n\t\t\t})),\n\t\t\tOption.toArray\n\t\t),\n\t\t{ pointer: formatPointer(["security"]), rows: ["SEC-01", "SEC-03"] }\n\t]',
			replacement: '[{ pointer: formatPointer(["security"]), rows: ["SEC-01", "SEC-03"] }]',
			why: "An operation's own security list is ignored for the document's, so an undeclared name in it is never reported; the property fails (CATCH's evidence, mutant 0d376bbffa)."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original:
				'if (this.entry.line !== "3.2" || Option.isNone(schemes) || !isObject(schemes.value)) {\n\t\t\treturn\n\t\t}',
			replacement: "{}",
			why: "3.2's security scheme URIs are read on every line, so a 3.0 or 3.1 requirement name resolves where it must not; the property fails (CATCH's evidence, mutant 46487dc2a4)."
		},
		{
			file: "packages/cli-generator/src/emit/api.ts",
			original: '["operationId", str(operation.operationId)]',
			replacement: '["operationId"]',
			why: "A command's operationId statement loses its value, so the emitted api module is not TypeScript; the property fails (CATCH's evidence, mutant 83b0158956)."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "\treturn writers.length < 2",
			replacement: "\treturn writers.length >= 2",
			why: "A requirement alternative is refused unless it names two Authorization writers, inverting the conflict rule; the property fails (CATCH's evidence, mutant 0335859d0c)."
		},
		{
			file: "packages/cli-generator/src/normalize/parameters.ts",
			original: 'node.in === "path" && node.required !== true',
			replacement: "node.required !== true",
			why: "Every optional parameter is refused as a path parameter that is not required; the property fails (CATCH's evidence, mutant ae15199854)."
		},
		{
			file: "packages/cli-generator/src/names/index.ts",
			original:
				'const reservedSegments: ReadonlySet<string> = new Set(["root", "security", "servers"])',
			replacement: 'const reservedSegments: ReadonlySet<string> = new Set(["root", "security"])',
			why: "A group whose tag folds to servers is no longer refused, so its api module would overwrite api/servers.ts, the servers table; the property fails (api.test's claim, carried here)."
		}
	]
})
