/**
 * What the property of decoded-path.test.ts reads: its fixture, its reads of a text's decoded path, its box (drawn paths,
 * test/support/unit/text/uri.fixtures.ts) and the host's decodedPath, which it holds the SQL to.
 */

import { decodedPath } from "@bjornpagen/grizzle-text/uri"
import { array, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Type } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { regexField } from "#compiler/text/field.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"
import {
	type DrawnPath,
	drawnPathFeatures,
	encodedPathGen,
	type PathFeature,
	pathTextOf
} from "#test/support/unit/text/uri.fixtures.ts"

/** A text within 256 bytes: what every written path is, and what its decoded path is cast into. */
const Written = str.bytes(256, regexField<string>("^.*$", ["su"]))

/** Each written path, by its id. */
const Encoded = relation("Encoded", { id: int4, text: Written }, ["id"])

export const Paths = schema("Paths", [Encoded], [])

/**
 * The reads a case holds to the model: each written path's decoded path, cast into the written paths' own type, which
 * compiles only where a decoded path is typed within its text's byte bound; and the paths that spell none, a negation
 * of it.
 */
const programs = Object.freeze({
	load: ChangeSet.empty(Paths).insert(Encoded, []),
	decoded: query(Paths).rule((r) => {
		const { id, text } = v(Encoded, "e")
		const decoded = r.decodedPath(text)
		const { path } = v(decoded, "d")
		return r
			.match(Encoded, { id, text })
			.match(decoded, { path })
			.find({ id, path: Type.cast(path, Written) })
	}),
	undecodable: query(Paths).rule((r) => {
		const { id, text } = v(Encoded, "e")
		return r
			.match(Encoded, { id, text })
			.where(r.not(r.decodedPath(text), {}))
			.find({ id })
	})
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const pathsInstall = Object.freeze({ label: "decoded_path", programs })

/** Paths installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const pathsTemplate = fixtureTemplate(import.meta, Paths, pathsInstall)

/** A case: the paths one transaction writes, one to six. */
export interface PathsCase {
	readonly paths: Arr.NonEmptyReadonlyArray<DrawnPath>
}

export const casesGen: Gen<PathsCase> = (s) => ({
	paths: [s.draw(encodedPathGen), ...s.draw(array(encodedPathGen, { min: 0, max: 5 }))]
})

/** A case's facts: its paths' texts by their ids from 1. */
export const factsOf = (c: PathsCase) => ({
	Encoded: Arr.map(c.paths, (path, i) => ({ id: i + 1, text: pathTextOf(path) }))
})

/** Rows of decoded paths, each written as its identity. */
export const decodedText = (
	rows: Iterable<{ readonly id: number; readonly path: string }>
): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(Arr.fromIterable(rows), (r) => `${r.id} ${jsonText(r.path)}`),
		Order.String
	)

/** The host's decoded paths of a case: each path's (grizzle-text uri.ts decodedPath), by its id. */
export const decodedModel = (c: PathsCase): ReadonlyArray<string> =>
	decodedText(
		Arr.flatMap(c.paths, (path, i) => {
			const decoded = decodedPath(pathTextOf(path))
			return decoded === undefined ? [] : [{ id: i + 1, path: decoded }]
		})
	)

/** The ids of rows, in order. */
export const idsOf = (rows: Iterable<{ readonly id: number }>): ReadonlyArray<number> =>
	Arr.sort(
		Arr.map(Arr.fromIterable(rows), (r) => r.id),
		Order.Number
	)

/** The ids of a case's paths that spell none on the host. */
export const undecodableModel = (c: PathsCase): ReadonlyArray<number> =>
	Arr.flatMap(c.paths, (path, i) => (decodedPath(pathTextOf(path)) === undefined ? [i + 1] : []))

/** The situations a case reaches: each of its paths' (drawnPathFeatures). */
export const pathFeatures = (c: PathsCase): ReadonlyArray<PathFeature> =>
	Arr.dedupe(Arr.flatMap(c.paths, drawnPathFeatures))
