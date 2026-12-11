/**
 * The served workload in the installation (physical/install/compile.ts, its programs' plans asked an index for):
 * access requests merge with law maintenance against the key and law indexes, every installed index stands on a law id
 * or the workload's access, and the installation of any sub-workload of the worked example holds exactly the objects
 * of the whole workload's that the laws and the login alone install or one of its own programs asks for, as installing
 * each of those programs alone asks for it (its reads' indexes and its parameters' types), and
 * the laws' own index where the whole workload's serving one is wider for programs the sub-workload drops: a law's
 * request lands on a wider index a program asks for, and on an index of its own without one (physical/indexes/engine.ts
 * planIndexes). It stands on every law the laws alone stand on. Each table's storage parameters, which stand on its
 * role's writes and its indexes, are those its own writes and indexes give (physical/ddl/fill.ts addTableStorage): a
 * role that serves a ChangeSet updates in place only what its ChangeSets state, one that serves none writes by direct
 * SQL as the empty workload's does.
 *
 * A workload that cannot install is refused with its reason. Each case draws the worked example or Board, a workload of
 * drawn programs of its fixtures served through one login, and at most one defect: a workload compiled over the other
 * schema (MalformedDescription), or a prefix search over a drawn text field of the worked example, which its bound
 * statement ranges (sql/bind.ts), refused (UnrepresentableKey) exactly where its pattern bounds no length, the
 * wildcard; the healthy workload installs.
 *
 * Oracles: the installations of the whole workload, of the laws alone and of each program alone (a second
 * implementation of a sub-workload's objects); the specification of each defect's refusal.
 *
 * Features: an index only removed programs asked for, a key or law object a kept program asks for too, an index a kept
 * program asks for alone, a law's own index where the whole workload's is wider for a dropped program, the empty
 * workload; each defect and the healthy workload.
 */

import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { refused, succeeded } from "#test/support/assert.ts"
import * as W from "#test/support/fixtures/api/work.ts"
import {
	all,
	alone,
	hasAccess,
	hasLaw,
	type InstallFeature,
	installCaseGen,
	installOf,
	isStorage,
	justified,
	lawsAlone,
	lawsAloneIdents,
	lawsOf,
	servingWith,
	storageOf,
	type SubFeature,
	writesDirectly,
	subWorkloadGen,
	wholeIdents
} from "#test/support/unit/workload/install.fixtures.ts"

/**
 * The worked example's workload in the installation holds exactly the objects a law stands on or one of the workload's
 * own programs asks for, byte for byte the same.
 *
 * Budget: its suite's count before the conversion (unit/workload/install-sub: 20 independent cases and 16 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const theWorkedExamplesWorkloadInTheInstallationHoldsExactlyTheObjectsALawStandsOnOrOneOfTheWorkloadsOwnProgramsAsksForByteForByteTheSame =
	property.explore(subWorkloadGen, {
		needs: {},
		situations: [
			"an index only removed programs asked for",
			"a key or law object a kept program asks for too",
			"an index a kept program asks for alone",
			"a law's own index, where the whole workload's is wider for a dropped program",
			"a sub-workload of queries alone, whose role writes by direct SQL",
			"the empty workload"
		] satisfies ReadonlyArray<Reached<SubFeature>>,
		check: (_, c: Case<SubFeature>) => (kept) =>
			Effect.sync(() => {
				const sub = succeeded(servingWith(W.Work, Rec.fromEntries(kept)), "a sub-workload installs")
				for (const o of justified(sub)) {
					assert.ok(hasLaw(o.reasons) || hasAccess(o.reasons), `${o.ident} stands on nothing`)
				}
				const asked = new Set(
					Arr.flatMap(kept, ([name]) => [...defined(alone.get(name), name).asked])
				)
				/**
				 * Each object a kept program asks for, and the sealed sessions' table (physical/ddl/session.ts), whose key
				 * every login's Db reads at each transaction's prologue, programs or none, so it stands on the access in
				 * every installation.
				 */
				const askedAccess = new Set([
					...Arr.flatMap(kept, ([name]) => [...defined(alone.get(name), name).access]),
					...Arr.flatMap(all.manifest.objects, (o) => (o.kind === "sessions" ? [o.ident] : []))
				])
				/**
				 * Each table's storage parameters stand on the role's writes and the installation's indexes, neither a law
				 * nor a program's access (physical/ddl/fill.ts addTableStorage): the sub-workload holds those its own writes
				 * and indexes give (storageOf), whatever the whole workload's or the laws alone's give theirs.
				 */
				const expectedStorage = storageOf(sub, kept)
				if (writesDirectly(kept) && kept.length > 0) {
					c.note("a sub-workload of queries alone, whose role writes by direct SQL")
				}
				unorderedEqual(
					Arr.map(Arr.filter(sub.manifest.objects, isStorage), (o) => ({
						ident: o.ident,
						law: hasLaw(o.reasons),
						access: hasAccess(o.reasons)
					})),
					Arr.map([...expectedStorage], (ident) => ({ ident, law: false, access: false }))
				)
				/**
				 * The whole workload's objects the laws alone install or a kept program asks for, each standing on the
				 * access only where a kept program asks for it: one only the access stands on goes with the programs that
				 * asked for it.
				 */
				const keptWhole = Arr.filter(
					Arr.filter(all.manifest.objects, (o) => !isStorage(o)),
					(o) => {
						const access = askedAccess.has(o.ident)
						const standsElsewhere = Arr.some(o.reasons, (r) => r.kind !== "access")
						if (standsElsewhere && access) {
							c.note("a key or law object a kept program asks for too")
						}
						if (!standsElsewhere && access) {
							c.note("an index a kept program asks for alone")
						}
						if (!standsElsewhere && !access) {
							c.note("an index only removed programs asked for")
						}
						return asked.has(o.ident) || lawsAloneIdents.has(o.ident)
					}
				)
				/** The laws a kept program's object serves beside it, an object the laws alone do not install. */
				const widened = new Set(lawsOf(Arr.filter(keptWhole, (o) => !lawsAloneIdents.has(o.ident))))
				/**
				 * The laws alone's objects the whole workload holds none of, whose laws no kept program's object serves: a
				 * law's own index, where the whole workload's serving one is wider for programs the sub-workload drops.
				 */
				const lawsOwn = Arr.filter(
					Arr.filter(lawsAlone.manifest.objects, (o) => !isStorage(o)),
					(o) => {
						const own =
							!wholeIdents.has(o.ident) &&
							Arr.every(o.reasons, (r) => r.kind !== "law" || !widened.has(r.law))
						if (own) {
							c.note("a law's own index, where the whole workload's is wider for a dropped program")
						}
						return own
					}
				)
				unorderedEqual(
					Arr.map(
						Arr.filter(sub.manifest.objects, (o) => !isStorage(o)),
						(o) => ({
							ident: o.ident,
							access: hasAccess(o.reasons)
						})
					),
					Arr.map([...keptWhole, ...lawsOwn], (o) => ({
						ident: o.ident,
						access: askedAccess.has(o.ident)
					}))
				)
				assert.deepEqual(lawsOf(sub.manifest.objects), lawsOf(lawsAlone.manifest.objects))
				/** The same workload listed in reverse installs the same statements. */
				const reversed = succeeded(servingWith(W.Work, Rec.fromEntries(Arr.reverse(kept))))
				assert.deepEqual(reversed.statements, sub.statements)
				if (kept.length === 0) {
					c.note("the empty workload")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the whole workload's installation, the laws' alone and each program's alone: a sub-workload's objects are exactly those"
		},
		budget: { floor: 5, steered: 16 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/workload/install.test.ts#theWorkedExamplesWorkloadInTheInstallationHoldsExactlyTheObjectsALawStandsOnOrOneOfTheWorkloadsOwnProgramsAsksForByteForByteTheSame:-:0"
				),
				reason: "the empty workload",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/workload/install.test.ts#theWorkedExamplesWorkloadInTheInstallationHoldsExactlyTheObjectsALawStandsOnOrOneOfTheWorkloadsOwnProgramsAsksForByteForByteTheSame:1f.0:1.0.0.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"switchToManualDescribed alone: its ChangeSet serves the role's writes, so the mutable relations it never updates in place hold no fill, which the empty workload's role, writing by direct SQL, gives them",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\tb.graph.addReasons(candidate.index.object, [reasonOf(entry.request)])",
				replacement: "\t\t\tb.graph.addReasons(candidate.index.object, [])",
				why: "A request that lands on an index already planned adds no reason to it (indexes/engine.ts planIndexes), so a key or law index a program asks for stands on no access; the sub-workload property fails."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "\t\t\t\t\t\tif (changes.length === 0) {\n",
				replacement: "\t\t\t\t\t\tif (running.length === 0) {\n",
				why: "A role serving programs none of which is a ChangeSet is counted served, not a direct writer (installationWrites): a sub-workload of queries alone installs no fill of a mutable relation its role may update in place by direct SQL; the sub-workload property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/fill.ts",
				original: "\tif (!hot) {\n",
				replacement: "\tif (!hot && fields.length === 0) {\n",
				why: "A table some write updates in place, every field of which an update may write an index reads, keeps a fill no update can use in place (fill.ts filled): a sub-workload whose role updates such a relation holds one its writes and indexes do not give; the sub-workload property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\tanchors.some((h) => founds(at, h, n.occurrence)) ||\n\t\t\t\t\tborrowed(n.occurrence))\n",
				replacement: "\t\t\t\t\tanchors.some((h) => founds(at, h, n.occurrence)))\n",
				why: "A law's occurrence in another unit than the written row's is held only where the whole rule's unit holds it: switchToManualDescribed, which borrows Entity at the task it updates and Task at the arms it moves, is refused on the mirror laws between Task and its arms, which no other call can make true at that task while it holds both, and the worked example installs no workload."
			}
		]
	})

/**
 * A workload that cannot install is refused with its reason: another schema's, an unbounded prefix search.
 *
 * Budget: its suite's count before the conversion (unit/workload/install-refused: 40 independent cases and 32 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const aWorkloadThatCannotInstallIsRefusedWithItsReasonAnotherSchemasOrAnUnboundedPrefixSearch =
	property.explore(installCaseGen, {
		needs: {},
		situations: [
			"none",
			"a workload over another schema",
			"a prefix search over a bounded text",
			"a prefix search over the wildcard",
			"admitted over Board"
		] satisfies ReadonlyArray<Reached<InstallFeature>>,
		check: (_, k: Case<InstallFeature>) => (c) =>
			Effect.sync(() => {
				k.note(c.defect.kind)
				const { installed, refusal } = installOf(c)
				if (c.defect.kind === "a prefix search") {
					k.note(
						Option.isSome(refusal)
							? "a prefix search over the wildcard"
							: "a prefix search over a bounded text"
					)
				}
				if (Option.isSome(refusal)) {
					refused(installed, refusal.value)
					return
				}
				if (!c.work) {
					k.note("admitted over Board")
				}
				succeeded(installed, "an installable workload installs")
			}),
		oracle: {
			kind: "specification",
			name: "a workload installs only on its own schema, and with keys whose B-tree entry its patterns bound"
		},
		budget: { floor: 10, steered: 32 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tif (ranged !== undefined) {\n",
				replacement: "\t\tif (false) {\n",
				why: "The binder reads no range: a prefix search over the wildcard text binds nothing, a filter of a scan, so its read asks no index, nothing refuses its key, and the workload installs where its B-tree entry is unbounded."
			}
		]
	})
