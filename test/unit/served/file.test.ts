/**
 * A served file reads back as the runtime reads it: a login's compiled file, written by servedText and read by
 * servedFile from the JSON value an import of the file yields, is the file the compile served, member by member (Maps
 * and Sets in order, canonical values by their class and payload, a record's undefined members as absent ones), and a
 * file missing any one member does not read back so.
 *
 * Every file is a real login's, compiled as `grizzle generate` compiles it (test/support/served-login.ts compiledLogin,
 * adapter/served/compile.ts snapshotCompiled then servedEntryOf), with no database:
 *
 * - Logins drawn over generated public schemas extended by their law levels (test/support/oracle/public, laws.ts),
 *   under the level's codes, holes and all: roles that read the case's queries, an ordered one whole or paged
 *   (paged(...)), write relations through ChangeSets, and perhaps a query entry reading a context.
 * - A writer of a generated write schema (test/support/oracle/write) running one drawn ChangeSet as a served call
 *   supplies it, its array members' facts the call's and its other members queries.
 * - A writer of the Search fixture (test/support/fixtures/api/search.ts) running its scoring read-back, its query's
 *   vector parameter closed by ChangeSet.bind over the caller's buffer, which the caller writes again after the bind.
 *
 * Properties, of each file:
 * - Round trip: the file read back is the file written (runtimeDifference finds no member that differs).
 * - Declared members alone: every record the file holds, read back, holds only members its type declares at its place
 *   (test/support/served-members.ts undeclaredMembers, over served/forms.ts ServedFile as the TypeScript checker
 *   resolves it), so no object wider than its place's type is written whole: a written relation's heading holds each
 *   column's name and type, never the rest of its field.
 * - Each shape once: no record, array, Map or Set the file's JSON value holds as a value stands at two places (its
 *   members but its rosters, the codebook's own form a load reads first, and its table's entries; within each, a
 *   record's members but its `~` marker, a revived array's items, a Map's keys and values, a Set's members) unless its
 *   canonical text is no longer than a reference to the table's next entry (`"~s:<n>"`). A file is of grizzle's
 *   format (core/format-version.ts artifactFormat) or no served file: without its format, or of another, it is refused
 *   at `format` before anything of it is read. And the table is read whole or not at all: the file without its table is
 *   refused as a malformed served file at `shared` (MalformedArtifact), and with its table cut short of its last entry, which only its members reference, is refused so too, never read with a reference standing for nothing.
 * - A member dropped: one member of the file's JSON value, drawn among all of them, left out; the file read back differs from the
 *   one written, or the reader refuses it: a member the encoder drops is never one the decoder makes up, and no form
 *   the reader cannot read throws.
 * - Each refusal, as an application serving the file meets it: served (servedLogin's builder) answers the reader's
 *   CompileError as a failed Result, never a throw.
 * - A host's read: the file's bytes, written to disk, read back and parsed, as an application reads its committed file;
 *   served (adapter/served/served.ts served), which names the file's roles, its login's role read (roleNameOf), and the
 *   layer over it built with no database (DbLayer.make), which loads it (served/load.ts loadServed).
 * - A stale file: the first SQL text of one program, drawn among those stating one, edited, and the file written as
 *   generate writes one; check's difference finder (served/difference.ts servedDifference), reading both texts as a
 *   layer does, names that program.
 * - A bound vector reads back as the vector bound, bit for bit, -0 as 0, the one zero the codec writes
 *   (core/canonical.ts canonicalOf); a vector with a component that is not finite has no canonical text, and no served
 *   file holds it: the served compile refuses it by its name (served-members.ts opaqueBinding), as its bind read it,
 *   whatever the caller writes to it after.
 *
 * The oracle is the file the compile served, compared as the runtime reads it, and, for the members each record holds,
 * the TypeScript checker's resolution of the type its place declares.
 */

import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect } from "effect"
import {
	type BoundFeature,
	boundSpace,
	boundTrip,
	type ChangeFeature,
	changeSpace,
	changeTrip,
	type Feature,
	loginSpace,
	loginTrip
} from "#test/unit/served/file.fixtures.ts"

/**
 * A served file reads back every drawn login's file as the runtime reads it, and no member is dropped unseen.
 *
 * A case is drawn whole before it runs, its login's roles included (file.fixtures.ts LoginCase), and every situation is
 * aimed: a witness pending one draws a login serving every member over an ordered case under a law level with a hole
 * in an unordered roster, which reaches them all (loginSpace).
 */
export const aServedFileReadsBackEveryDrawnLoginsFileAsTheRuntimeReadsItAndNoMemberIsDroppedUnseen =
	property.explore(loginSpace, {
		needs: { dir: Scratch.dir },
		check: (resources, notes: Case<Feature>) => (loginCase) =>
			Effect.flatMap(resources.dir, (dir) => loginTrip(dir, loginCase, notes.note)).pipe(
				Effect.scoped,
				Effect.orDie
			),
		oracle: {
			kind: "specification",
			name: "the file the compile served, compared as the runtime reads it"
		},
		budget: { floor: 15 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/served/file.test.ts#aServedFileReadsBackEveryDrawnLoginsFileAsTheRuntimeReadsItAndNoMemberIsDroppedUnseen:-:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.0.1.0.1.2.1.0.0.0.1.0.1.2.1.2.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.pa8.1.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0"
				),
				reason:
					"a set operation every arm of which its own conditions prove empty died on the binder's refusal (bind.ts Body, 608be870's); it is an empty read, its first arm read `WHERE false` beside its placeholders (sql/bind.ts emptied, pruned)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/refusals.ts",
				original:
					"\t\trelations: new Map(Arr.map(relations, (r) => [r.name, headingColumns(r.heading)] as const)),",
				replacement:
					"\t\trelations: new Map(Arr.map(relations, (r) => [r.name, r.heading] as const)),",
				why: "A written relation's heading served as its fields whole, each column's handle, position, description and writing beside the name and type its Heading declares, as every served file of a writer held them before: qti-pie's author_app held 512 such columns across its roles' refusals, its result_suite 876 and seated 7, grizzle's own server 10; declared members alone fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original:
					'\t\t\tif (typeof key !== "string" || key === revivedKey || !Object.hasOwn(record, key)) {\n',
				replacement: '\t\t\tif (typeof key !== "string" || key === revivedKey) {\n',
				why: "A revived member is read by any key the file lists, an inherited one among them: a file listing toString reads Object.prototype.toString into its members where its frame refuses it."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: '\t\tfileRoles(read["roles"])\n',
				replacement: "",
				why: "A file of no role, or holding one role twice, is read as a login's: the layer refuses the first as another login's file, and served dies on the second."
			},
			{
				file: "packages/grizzle/src/adapter/served/served.ts",
				original:
					"\tResult.map(toResult(servedFile(file)), (read) => servedOf<L, C>(read, name, clock))",
				replacement:
					"\tResult.succeed(servedOf<L, C>(Result.getOrThrow(toResult(servedFile(file))), name, clock))",
				why: "served throws the reader's refusal, as servedLogin threw before it answered a Result: an application reading a served file at run time catches a throw where its type says it gets the CompileError."
			},
			{
				file: "packages/engine/src/core/formatted.ts",
				original: "\treturn format === formatOf[file]",
				replacement: "\treturn true",
				why: "A served file of no format, or of another, is read as this grizzle's; the format refusals fail."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: `\t\t\tconst written = shareRepeated([new ServedWriter().record(members)], servedSharing)\n\t\t\tconst wire: RostersWire = Object.fromEntries(\n\t\t\t\tArray.from(rosters, ([roster, codes]) => [roster, rosterWire(codes)])\n\t\t\t)\n\t\t\tconst [root] = written.roots\n\t\t\treturn {\n\t\t\t\t...membersRecord(defined(root, "a served file's members")),`,
				replacement: `\t\t\tconst written = shareRepeated([new ServedWriter().record(members)], { ...servedSharing, reference: (node) => node })\n\t\t\tconst wire: RostersWire = Object.fromEntries(\n\t\t\t\tArray.from(rosters, ([roster, codes]) => [roster, rosterWire(codes)])\n\t\t\t)\n\t\t\tconst [root] = written.roots\n\t\t\treturn {\n\t\t\t\t...membersRecord(defined(root, "a served file's members")),`,
				why: "Every repeated shape stands written at each place it repeats, its table entry referenced by none; each shape once fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: '\t\t\t\treturn { frame: "M", slots: node.entries.flat() }',
				replacement: "\t\t\treturn undefined",
				why: "No Map is ever an entry of the table; each shape once fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: "\tif (!isList(shared)) {",
				replacement: "\tif (shared === null) {",
				why: "The reader iterates `shared` without reading it as a list; the table's refusal fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: `\t\t\t\t\t(String(Number(payload)) === payload ? this.#shared[Number(payload)] : undefined) ??\n\t\t\t\t\tunread(\n\t\t\t\t\t\twithin,\n\t\t\t\t\t\t\`a reference to an entry of the file's table read before it, one of \${this.#shared.length}, not ~\${tag}:\${payload}\`\n\t\t\t\t\t)`,
				replacement: "\t\t\t\t\tthis.#shared[Number(payload)]",
				why: "A reference is read as whatever the table holds at its index, an entry not read yet included; the table cut short is read rather than refused."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: '\t\t\t\treturn rosterOf(this.#handles, "unordered", payload, within)',
				replacement: '\t\t\t\treturn rosterOf(this.#handles, "ordered", payload, within)',
				why: "An unordered roster is read back as an ordered one, over its live handles in code order; the round trip fails."
			},
			{
				file: "packages/engine/src/core/canonical.ts",
				original: "\tvalue instanceof Map\n",
				replacement: "\tfalse\n",
				why: "The served file's equality reads a Map as outside the model, so two files of one Map differ at the first member holding one, and check names that member, not the stale program."
			}
		]
	})

/**
 * A served file reads back every served ChangeSet as the runtime reads it, and no member is dropped unseen.
 *
 * A case is drawn whole before it runs, its ChangeSet resolved (file.fixtures.ts ChangeCase), and every situation is
 * aimed: a witness pending one serves the planted arm that reaches it (changeSpace).
 */
export const aServedFileReadsBackEveryServedChangeSetAsTheRuntimeReadsItAndNoMemberIsDroppedUnseen =
	property.explore(changeSpace, {
		needs: { dir: Scratch.dir },
		check: (resources, notes: Case<ChangeFeature>) => (changeCase) =>
			Effect.gen(function* () {
				if (changeCase.kind === "none") {
					return
				}
				const dir = yield* resources.dir
				yield* changeTrip(
					dir,
					changeCase.group,
					changeCase.schema,
					changeCase.c,
					changeCase.pick,
					notes.note
				)
			}).pipe(Effect.scoped, Effect.orDie),
		oracle: {
			kind: "specification",
			name: "the served change forms, compared as the runtime reads them"
		},
		budget: { floor: 15 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/refusals.ts",
				original:
					"\t\trelations: new Map(Arr.map(relations, (r) => [r.name, headingColumns(r.heading)] as const)),",
				replacement:
					"\t\trelations: new Map(Arr.map(relations, (r) => [r.name, r.heading] as const)),",
				why: "A written relation's heading served as its fields whole, each column's handle, position, description and writing beside the name and type its Heading declares, as every served file of a writer held them before: qti-pie's author_app held 512 such columns across its roles' refusals, its result_suite 876 and seated 7, grizzle's own server 10; declared members alone fails."
			},
			{
				file: "test/support/worlds/execute/build.ts",
				original:
					'\t\t\tif (typeof value === "boolean") {\n\t\t\t\treturn value ? compute.and([term]) : compute.not(term)\n\t\t\t}\n',
				replacement: "",
				why: "A selection compares a boolean field with its value again, the projected key's selector `c = true` over G1R2 and G1R12, which every builder refuses (a boolean term is a predicate itself): the planted group's schema dies a defect."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: `\t\t\tconst written = shareRepeated([new ServedWriter().record(members)], servedSharing)\n\t\t\tconst wire: RostersWire = Object.fromEntries(\n\t\t\t\tArray.from(rosters, ([roster, codes]) => [roster, rosterWire(codes)])\n\t\t\t)\n\t\t\tconst [root] = written.roots\n\t\t\treturn {\n\t\t\t\t...membersRecord(defined(root, "a served file's members")),`,
				replacement: `\t\t\tconst written = shareRepeated([new ServedWriter().record(members)], { ...servedSharing, reference: (node) => node })\n\t\t\tconst wire: RostersWire = Object.fromEntries(\n\t\t\t\tArray.from(rosters, ([roster, codes]) => [roster, rosterWire(codes)])\n\t\t\t)\n\t\t\tconst [root] = written.roots\n\t\t\treturn {\n\t\t\t\t...membersRecord(defined(root, "a served file's members")),`,
				why: "Every repeated shape stands written at each place it repeats, its table entry referenced by none; each shape once fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: '\t\t\t\treturn { frame: "M", slots: node.entries.flat() }',
				replacement: "\t\t\treturn undefined",
				why: "No Map is ever an entry of the table; each shape once fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: "\tif (!isList(shared)) {",
				replacement: "\tif (shared === null) {",
				why: "The reader iterates `shared` without reading it as a list; the table's refusal fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: `\t\t\t\t\t(String(Number(payload)) === payload ? this.#shared[Number(payload)] : undefined) ??\n\t\t\t\t\tunread(\n\t\t\t\t\t\twithin,\n\t\t\t\t\t\t\`a reference to an entry of the file's table read before it, one of \${this.#shared.length}, not ~\${tag}:\${payload}\`\n\t\t\t\t\t)`,
				replacement: "\t\t\t\t\tthis.#shared[Number(payload)]",
				why: "A reference is read as whatever the table holds at its index, an entry not read yet included; the table cut short is read rather than refused."
			}
		]
	})

/**
 * A served file reads back every vector a served ChangeSet binds bit for bit as it was bound, and refuses one that is
 * not finite by name.
 *
 * Every situation is aimed: a witness pending one binds a vector constructed to reach it (boundSpace).
 */
export const aServedFileReadsBackEveryVectorAServedChangeSetBindsBitForBitAsItWasBoundAndRefusesOneThatIsNotFiniteByName =
	property.explore(boundSpace, {
		needs: { dir: Scratch.dir },
		check:
			(resources, notes: Case<BoundFeature>) =>
			([components, at, later, pick, account]) =>
				Effect.flatMap(resources.dir, (dir) =>
					boundTrip(dir, components, at, later, pick, account, notes.note)
				).pipe(Effect.scoped, Effect.orDie),
		oracle: {
			kind: "specification",
			name: "the vector bound, bit for bit with -0 as 0, or its refusal by name where it is not finite"
		},
		budget: { floor: 15 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/served/file.test.ts#aServedFileReadsBackEveryVectorAServedChangeSetBindsBitForBitAsItWasBoundAndRefusesOneThatIsNotFiniteByName:-:2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason: "a vector bound with NaN and written finite after: its bind read it with no text",
				since: "2026-11-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/served/json.ts",
				original: `\t\t\tconst written = shareRepeated([new ServedWriter().record(members)], servedSharing)\n\t\t\tconst wire: RostersWire = Object.fromEntries(\n\t\t\t\tArray.from(rosters, ([roster, codes]) => [roster, rosterWire(codes)])\n\t\t\t)\n\t\t\tconst [root] = written.roots\n\t\t\treturn {\n\t\t\t\t...membersRecord(defined(root, "a served file's members")),`,
				replacement: `\t\t\tconst written = shareRepeated([new ServedWriter().record(members)], { ...servedSharing, reference: (node) => node })\n\t\t\tconst wire: RostersWire = Object.fromEntries(\n\t\t\t\tArray.from(rosters, ([roster, codes]) => [roster, rosterWire(codes)])\n\t\t\t)\n\t\t\tconst [root] = written.roots\n\t\t\treturn {\n\t\t\t\t...membersRecord(defined(root, "a served file's members")),`,
				why: "Every repeated shape stands written at each place it repeats, its table entry referenced by none; each shape once fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: '\t\t\t\treturn { frame: "M", slots: node.entries.flat() }',
				replacement: "\t\t\treturn undefined",
				why: "No Map is ever an entry of the table; each shape once fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: "\tif (!isList(shared)) {",
				replacement: "\tif (shared === null) {",
				why: "The reader iterates `shared` without reading it as a list; the table's refusal fails."
			},
			{
				file: "packages/engine/src/served/json.ts",
				original: `\t\t\t\t\t(String(Number(payload)) === payload ? this.#shared[Number(payload)] : undefined) ??\n\t\t\t\t\tunread(\n\t\t\t\t\t\twithin,\n\t\t\t\t\t\t\`a reference to an entry of the file's table read before it, one of \${this.#shared.length}, not ~\${tag}:\${payload}\`\n\t\t\t\t\t)`,
				replacement: "\t\t\t\t\tthis.#shared[Number(payload)]",
				why: "A reference is read as whatever the table holds at its index, an entry not read yet included; the table cut short is read rather than refused."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: '\tb.statements.length === 0 ? "own" : "write"',
				replacement: '\t"write"',
				why: "A ChangeSet of reads alone lowers its read-back to admit nothing, as one after a statement of its write's own, so its flight holds no statement that admits its caller parameters and its compile dies an internal invariant (write/program/admission.ts readBackAdmitted), as the vector ChangeSet's did since PLANONCE folded the admission into the flight."
			}
		]
	})
