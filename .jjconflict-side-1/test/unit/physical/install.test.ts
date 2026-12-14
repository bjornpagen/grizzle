/**
 * The fresh installation as a whole (physical/install/compile.ts), over generated schemas, extended types and range keys
 * included, with the one login whose full role writes every relation (`oracleLogin`):
 *
 * - **Install order:** the manifest is the install order: phases in order, every edge from an earlier object to a later
 *   one, and every statement after the statements that create what it reads, read off its DDL as PostgreSQL resolves
 *   it, whichever kinds the reader and the read are (a schema, a relation, a type, a function, a role), never by any
 *   kind's rank: a row function after the domain its parameter is of, a domain after the constant its CHECK calls, a
 *   trigger after its table and the function it executes, a grant after its role; every object needed and justified,
 *   and every constraint or index justified by a law or a program, but for the CHECKs that enforce a range or vector
 *   column's own type. What justifies a kind is total over src's PhysicalKind by the union itself, so a new kind is a
 *   compile error here until its justification is stated.
 * - **No function, nothing of one:** a schema that declares no function (fn) installs no function owner, declared
 *   function or row type but a delta its laws alone justify, so what it drafts is what it drafted before a level could
 *   declare one.
 * - **Declaration order (metamorphic):** the SQL is byte for byte the same whatever order the relations and statements
 *   are declared in.
 * - **Identifiers:** the installed schema is the conversion of the schema's declared name, and a declared name the rule
 *   refuses (its own, or a conversion PostgreSQL reserves with pg_) is refused at its declaration, IdentifierTooLong for
 *   a conversion past 63 bytes and MalformedDescription for any other; only an admitted
 *   identifier (plain lowercase, at most 63 bytes, outside pg_, drawn up to that bound) names the vector schema or the
 *   extension schema, which lies outside the installed one; no schema the installation creates takes a
 *   schema it names, and its relations lie in the installed schema.
 *
 * What the installed catalog holds is PostgreSQL's to judge, in the database suites.
 *
 * Oracles: the statements' own reads and creations, and what justifies each kind (justifiedBy); the declared order's installation, against the permuted one's; the
 * naming door's rule of a declared name and of an identifier, restated, each broken name built by the rule it breaks.
 *
 * Features: a foreign key, a constant, a domain, a law index and a type CHECK; relations and statements reordered; each
 * broken rule refused at each slot, an extension schema that is the schema, and each spelling installed.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { shuffled } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { DeployPhase, PhysicalKind } from "#compiler/ir/products.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { phaseOrder } from "#compiler/physical/obligations/graph.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import * as work from "#test/support/fixtures/ir/work.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { ownedInput, owning } from "#test/support/policy.ts"
import {
	admitted,
	type DeclaredFault,
	generatedGen,
	type IdentifierFault,
	installed,
	justifiedBy,
	loginOver,
	namesGen,
	type OrderFeature,
	type SchemaSlot,
	spell,
	type Spelling,
	readsAfterTheirCreation,
	typeChecks
} from "#test/support/unit/physical/install.fixtures.ts"

/** The fresh installation is in install order, every object needed and justified, every edge kept. Its budget is its suite's before it was a property (test/unit/physical/install.test.ts at 4ca3036a): 100 runs and 100 steered cases. */
export const theFreshInstallationIsInInstallOrderEveryObjectNeededAndJustifiedEveryEdgeKept =
	property.explore(generatedGen, {
		needs: {},
		budget: { floor: 25, steered: 100 },
		situations: [
			"a foreign key",
			"a constant",
			"a domain",
			"a law index",
			"a type CHECK"
		] satisfies ReadonlyArray<Reached<OrderFeature>>,
		check: (_, c: Case<OrderFeature>) => (desc) =>
			Effect.sync(() => {
				const i = installed(desc)
				const checks = typeChecks(i)
				const objects = i.manifest.objects
				const rank = (p: DeployPhase) => phaseOrder.indexOf(p)
				for (const [k, current] of objects.entries()) {
					if (k > 0) {
						assert.ok(rank(current.phase) >= rank(defined(objects[k - 1]).phase), current.ident)
					}
				}
				const position = new Map(Arr.map(objects, (o, k) => [o.ident, k]))
				for (const e of i.manifest.edges) {
					assert.ok(
						defined(position.get(e.from)) < defined(position.get(e.to)),
						`${e.from} before ${e.to}`
					)
				}
				const creates = (kind: PhysicalKind) => Arr.some(objects, (o) => o.kind === kind)
				assert.ok(creates("schema"), "the installation creates its namespace")
				/** A row type a law alone justifies: a delta a rule's judge reads, which no declared function is. */
				const lawsRowType = (o: (typeof objects)[number]): boolean =>
					Arr.every(o.reasons, (r) => r.kind === "law")
				assert.deepEqual(
					Arr.filter(
						objects,
						(o) =>
							o.kind === "functionOwner" ||
							o.kind === "declaredFunction" ||
							(o.kind === "rowType" && !lawsRowType(o))
					),
					[],
					"a schema that declares no function installs no function owner, declared function or row type but a law's delta"
				)
				assert.deepEqual(
					readsAfterTheirCreation(objects),
					[],
					"every statement after the statements that create what it reads"
				)
				if (creates("foreignKey")) {
					c.note("a foreign key")
				}
				if (creates("constant")) {
					c.note("a constant")
				}
				if (creates("domain")) {
					c.note("a domain")
				}
				for (const o of objects) {
					assert.equal(o.state, "needed")
					assert.ok(o.reasons.length > 0, o.ident)
					if (o.kind === "index" && Arr.some(o.reasons, (r) => r.kind === "law")) {
						c.note("a law index")
					}
					const lawful = Arr.some(o.reasons, (r) => r.kind === "law" || r.kind === "access")
					const typeCheck =
						checks.has(o.ident) && Arr.every(o.reasons, (r) => r.kind === "enforcement")
					switch (justifiedBy[o.kind]) {
						case "any reason":
							break
						case "a law or a program":
							assert.ok(lawful, o.ident)
							break
						case "a law, a program or its column's type":
							if (typeCheck) {
								c.note("a type CHECK")
							}
							assert.ok(lawful || typeCheck, o.ident)
							break
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "what each statement reads, as PostgreSQL resolves it, and what justifies each kind"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/install.test.ts#theFreshInstallationIsInInstallOrderEveryObjectNeededAndJustifiedEveryEdgeKept:1f.2:1.h.0.1.1.0.0.0.0.0.0.0.0"
				),
				reason:
					"one relation keyed by a text of a language proved in no NFC: its NFC CHECK's row function takes the text's domain, so it installs after that domain, which a rank of every constant before every domain refused (floor stream seed 0x47c39192, case 2, main 8f926915)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/obligations/graph.ts",
				original: '\t"structure",\n\t"indexes",',
				replacement: '\t"indexes",\n\t"structure",',
				why: "The Indexes phase is ordered before Structure, its tables'."
			},
			{
				file: "packages/engine/src/physical/ddl/functions.ts",
				original: "\tif (first === undefined) {\n\t\treturn out\n\t}\n",
				replacement: "",
				why: "An installation that declares no function holds the function owner, a role and its grants no function needs, so a schema without fn drafts what it did not."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original:
					'\t\t\tphase: "setup"\n\t\t},\n\t\t[]\n\t)\n\tfor (const table of b.graph.nodes()) {\n\t\tif (judgedTables.has(table.kind)) {\n\t\t\tb.addBeside(table, guardTrigger("truncate", table, fn, reasons), [fnNode])\n',
				replacement:
					'\t\t\tphase: "validate"\n\t\t},\n\t\t[]\n\t)\n\tfor (const table of b.graph.nodes()) {\n\t\tif (judgedTables.has(table.kind)) {\n\t\t\tb.addBeside(table, guardTrigger("truncate", table, fn, reasons), [fnNode].slice(1))\n',
				why: "A table's TRUNCATE trigger is created before the guard function it executes, the function in Validate and no edge from it to the trigger, so the manifest's own edges hold and only the trigger's DDL tells: CREATE TRIGGER would name a function that does not yet exist."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original:
					'\t\t\tb.addBeside(table, guardTrigger("truncate", table, fn, reasons), [fnNode])\n',
				replacement:
					'\t\t\tb.add({ ...guardTrigger("truncate", table, fn, reasons), phase: "setup" }, [fnNode])\n',
				why: "A table's TRUNCATE trigger is created in Setup, before the table it is on, with no edge from it, so only the trigger's DDL tells: CREATE TRIGGER would name a table that does not yet exist."
			},
			{
				file: "packages/engine/src/physical/obligations/graph.ts",
				original: '\t\t\tdefined(after.get(to), "an object of the graph").add(from)\n',
				replacement: "\t\t\tvoid from\n",
				why: "The install order drops the edges an object's statements name (namedEdges), so a ready object takes its place by kind rank alone: an NFC CHECK's row function, a constant, is created before the text domain its parameter is of, which a rank of every constant before every domain accepted."
			}
		]
	})

/** The fresh installation compiles byte-identical SQL whatever order the relations and statements are declared in. Its budget is its suite's before it was a property (test/unit/physical/install.test.ts at 4ca3036a): 60 runs and 60 steered cases. */
export const theFreshInstallationCompilesByteIdenticalSQLWhateverOrderTheRelationsAndStatementsAreDeclaredIn =
	property.explore(
		(source) => {
			const desc = source.draw(generatedGen)
			const all = (n: number) => ({ min: n, max: n })
			return {
				desc,
				relations: source.draw(shuffled(desc.relations, all(desc.relations.length))),
				statements: source.draw(shuffled(desc.statements, all(desc.statements.length)))
			}
		},
		{
			needs: {},
			budget: { floor: 15, steered: 60 },
			situations: ["relations reordered", "statements reordered"] satisfies ReadonlyArray<
				Reached<"relations reordered" | "statements reordered">
			>,
			check:
				(_, c: Case<"relations reordered" | "statements reordered">) =>
				({ desc, relations, statements }) =>
					Effect.sync(() => {
						if (Arr.some(relations, (r, k) => r !== desc.relations[k])) {
							c.note("relations reordered")
						}
						if (Arr.some(statements, (s, k) => s !== desc.statements[k])) {
							c.note("statements reordered")
						}
						const declared = installed(desc).statements
						assert.deepEqual(installed({ ...desc, relations, statements }).statements, declared)
					}),
			oracle: {
				kind: "universal",
				name: "an installation is invariant under its declaration's order"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/model.ts",
					original: "next.getOrInsertComputed(b, () => [])",
					replacement: "{}",
					why: "Operator mutant 486fb72f4f at packages/engine/src/laws/model/model.ts:611 in fkCyclesOf: `next.set(b, [])` becomes `{}`; the property fails (the census, lane TESTPOLICY2). Restated over its getOrInsertComputed spelling (lane UNIFY7)."
				}
			]
		}
	)

/** The fresh installation names its schema, vector schema and extension schema by admitted identifiers only. Its budget is its suite's before it was a property (test/unit/physical/install.test.ts at 4ca3036a): 200 runs and 200 steered cases. */
export const theFreshInstallationNamesItsSchemaVectorSchemaAndExtensionSchemaByAdmittedIdentifiersOnly =
	property.explore(namesGen, {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: [
			"a leading underscore refused",
			"a leading digit refused",
			"an outside character refused",
			"a conversion past 63 bytes refused",
			"the empty name refused",
			"a pg_ conversion refused",
			"uppercase refused",
			"leading digit refused",
			"pg_ prefix refused",
			"outside character refused",
			"64 bytes refused",
			"empty refused",
			"schema refused",
			"vector schema refused",
			"extension schema refused",
			"an extension schema that is the schema",
			"snake installed",
			"camel installed",
			"Pascal installed",
			"a trailing underscore installed"
		] satisfies ReadonlyArray<
			Reached<
				| `${DeclaredFault} refused`
				| `${IdentifierFault} refused`
				| "schema refused"
				| `${SchemaSlot} refused`
				| "an extension schema that is the schema"
				| `${Spelling} installed`
			>
		>,
		check:
			(
				_,
				c: Case<
					| `${DeclaredFault} refused`
					| `${IdentifierFault} refused`
					| "schema refused"
					| `${SchemaSlot} refused`
					| "an extension schema that is the schema"
					| `${Spelling} installed`
				>
			) =>
			(n) =>
				Effect.sync(() => {
					if (n.broken.kind === "schema") {
						c.note(`${n.broken.name.rule} refused`)
						c.note("schema refused")
						refused(
							ownedInput({ ...work.WorkDesc, name: n.broken.name.name }),
							n.broken.name.rule === "a conversion past 63 bytes"
								? "IdentifierTooLong"
								: "MalformedDescription"
						)
						return
					}
					const owned = owning({
						...work.WorkDesc,
						name: spell(n.schema.words, n.schema.spelling)
					})
					const schema = Arr.join(n.schema.words, "_")
					const at = (slot: SchemaSlot, name: string) =>
						n.broken.kind === "identifier" && n.broken.slot === slot ? n.broken.name.name : name
					const extensionSchema = at(
						"extension schema",
						n.extensionIsSchema ? schema : n.extensionSchema
					)
					const vectorSchema = at("vector schema", n.vectorSchema)
					const login = loginOver(owned.desc)
					const result = fixtureInstallation(owned, {
						...installOptions(owned, testKey, "pinned"),
						vectorSchema,
						extensionSchema,
						logins: [login]
					})
					const named = [vectorSchema, extensionSchema]
					if (!Arr.every(named, admitted)) {
						if (n.broken.kind === "identifier") {
							c.note(`${n.broken.name.rule} refused`)
							c.note(`${n.broken.slot} refused`)
						}
						refused(result, "MalformedDescription")
						return
					}
					if (extensionSchema === schema) {
						c.note("an extension schema that is the schema")
						refused(result, "MalformedDescription")
						return
					}
					c.note(`${n.schema.spelling} installed`)
					const i = succeeded(result)
					assert.deepEqual(
						Arr.map(i.worlds, (w) => ({
							name: w.name,
							roles: Arr.map(w.roles, (r) => r.name)
						})),
						[{ name: login.name, roles: Arr.map(login.roles, (r) => r.name) }]
					)
					for (const created of i.statements) {
						if (created.kind === "createSchema" && created.name !== schema) {
							assert.ok(!named.includes(created.name), created.name)
						}
					}
					for (const r of work.WorkDesc.relations) {
						assert.equal(i.names.relation(r.name).schema, schema)
					}
				}),
		oracle: {
			kind: "specification",
			name: "the naming door's rule of a declared name and of an admitted identifier"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/install/compile.ts",
				original:
					'\tif (name.length === 0 || name.length > maxIdentifierBytes || name.startsWith("pg_")) {',
				replacement:
					'\tif (name.length === 0 || name.length > maxIdentifierBytes + 1 || name.startsWith("pg_")) {',
				why: "An identifier of 64 bytes is admitted for the vector schema and the extension schema."
			}
		]
	})
