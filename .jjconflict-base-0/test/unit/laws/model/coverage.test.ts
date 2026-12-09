/**
 * A coverage law, a containment pairing a range field of each side, lowers natively (fin.md §7, w4-w7 §2.5): each
 * selected side's guarded term, its scalar, is a law column and its range its own field (laws/model/plan.ts
 * sideColumns); the target is keyed WITHOUT OVERLAPS over exactly its terms, by its declared
 * range key or by a key over its projected side; and the law is `FOREIGN KEY (f…, PERIOD s) REFERENCES B (g…, PERIOD t)`
 * with the index over its referencing columns, and always deferred: it references the target's range as a period, so
 * one ChangeSet may replace the facts covering a source's range by others that still cover it, a range cut or split,
 * which the target's WITHOUT OVERLAPS key admits only once the facts they overlap are deleted, after the reference is
 * checked if it were immediate. A target whose ranges may overlap within a key, one keyed
 * WITHOUT OVERLAPS over no such terms, is refused with fin.md §7's sentence.
 *
 * Every installation holds a range key's law columns before the key names them, so a key over a selected side is its own
 * ALTER TABLE ... ADD CONSTRAINT after them (42703 otherwise).
 *
 * The oracle is fin.md §7 turned into a checker, over the natives' structure: PostgreSQL's PERIOD references are no
 * part of the host model of the natives, so their semantics are NP's (test/pg/laws/coverage.test.ts), judged by
 * PostgreSQL.
 *
 * Bound: every coverage of a source selected or not into five targets: unselected and keyed by its range key, with a
 * payload field or none; unselected and unkeyed; selected and keyed by a key over its side; selected and unkeyed. Ten
 * shapes, exhausted.
 *
 * Features: a selected source, a selected target, an unkeyed target, a replaceable target, an irreplaceable target.
 *
 * Checked at the COMMIT alone, a PERIOD reference orders no statement of a write, so it closes no cycle of the foreign
 * keys that do (laws/model/model.ts fkEdges): a plain reference whose only cycle runs through one is immediate. The
 * oracle is the deferral rule over the cycles a plain closer makes. Bound: A → C → B closed back into A by a PERIOD
 * reference, a plain one or nothing, exhausted.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Closer,
	checkCloser,
	checkShape,
	closers,
	type Feature,
	features,
	shapeGen
} from "#test/unit/laws/model/coverage.fixtures.ts"

/** A coverage law lowers to a PERIOD reference into a WITHOUT OVERLAPS key every coverage of a selected or unselected source into a selected or unselected, keyed or unkeyed target. */
export const aCoverageLawLowersToAPERIODReferenceIntoAWITHOUTOVERLAPSKeyEveryCoverageOfASelectedOrUnselectedSourceIntoASelectedOrUnselectedKeyedOrUnkeyedTarget =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (s) =>
			Effect.sync(() => {
				if (s.source === "selected") {
					c.note("a selected source")
				}
				if (s.target === "selected") {
					c.note("a selected target")
				}
				if (!s.keyed) {
					c.note("an unkeyed target")
				} else {
					c.note(
						s.target === "selected" || s.payload
							? "a replaceable target"
							: "an irreplaceable target"
					)
				}
				checkShape(s)
			}),
		oracle: {
			kind: "specification",
			name: "fin.md §7's coverage lowering and its refusal as a checker"
		},
		box: "a source selected or not into a target selected or not, keyed or not, with a payload field or none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\t\tif (!declared && !projected) {\n\t\t\treturn refuseWith({\n\t\t\t\t_tag: "UnsupportedLawFamily",\n\t\t\t\tat: loc,\n\t\t\t\tcapability: { kind: "unkeyedCoverage" }\n\t\t\t})\n\t\t}',
				replacement: "",
				why: "A coverage into a target keyed WITHOUT OVERLAPS over none of its terms lowers instead of being refused (laws/model/plan.ts coverage)."
			}
		]
	})

/** A PERIOD foreign key closes no cycle of the foreign keys that order a write's statements, so a reference whose only cycle runs through one is immediate, and a plain closer defers it. */
export const aPERIODForeignKeyClosesNoCycleOfTheForeignKeysThatOrderAWritesStatementsSoAReferenceWhoseOnlyCycleRunsThroughOneIsImmediateAndAPlainCloserDefersIt =
	property.exhaust(
		finite((source) => source.draw(element(closers))),
		{
			needs: {},
			situations: closers satisfies ReadonlyArray<Reached<Closer>>,
			check: (_, c: Case<Closer>) => (closer) =>
				Effect.sync(() => {
					c.note(closer)
					checkCloser(closer)
				}),
			oracle: {
				kind: "specification",
				name: "the deferral rule over the cycles of the foreign keys that order a write's statements, a PERIOD one none of them"
			},
			box: "references A → C → B closed back into A by a PERIOD foreign key, a plain one or nothing",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/model.ts",
					original:
						'n.kind === "ForeignKey" && n.deferral !== "deferred" ? [[n.relation.name, n.target.name]] : []',
					replacement:
						'(n.kind === "ForeignKey" && n.deferral !== "deferred") || n.kind === "PeriodForeignKey" ? [[n.relation.name, n.target.name]] : []',
					why: "A PERIOD foreign key closes a cycle of the foreign keys that order a write's statements, so a reference whose only cycle runs through it is deferred (laws/model/model.ts fkEdges)."
				},
				{
					file: "packages/engine/src/laws/model/model.ts",
					original:
						'n.kind === "ForeignKey" && n.deferral !== "deferred" ? [[n.relation.name, n.target.name]] : []',
					replacement:
						'n.kind === "ForeignKey" && n.deferral === "immediate" ? [[n.relation.name, n.target.name]] : []',
					why: "The rule's own foreign keys are no edges of the cycle graph, so a cycle of them is none and a reference on it is immediate (laws/model/model.ts fkEdges)."
				}
			]
		}
	)
