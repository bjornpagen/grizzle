/**
 * The runtime against PostgreSQL 19 (packages/run over node-postgres, NodeDb): a drawn sequence of calls of the
 * hand-written generated module packages/run/test/fixtures/web.schema.g.js on a fresh clone of its installation
 * (web.install.sql beside it), each call's outcome checked against a model of the
 * installation's state: loads COPY items through the staging table and apply them, writes align items by calling the
 * installed function, reads and keyset pages read them back, and a stale installation (its contract dropped) refuses
 * every call after it. Each outcome is the one docs/generated-module.md "Errors" states: a value, Refused with its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * constraint (Item.key, Alignment.key, Alignment.item), DomainRefused naming the domain whose CHECK refused the input,
=======
 * constraint (Item.key, Alignment.key, Alignment.item), DomainRefused naming the schema and domain whose CHECK refused the input,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * constraint (Item.key, Alignment.key, Alignment.item), DomainRefused naming the schema and domain whose CHECK refused the input,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * constraint (Item.key, Alignment.key, Alignment.item), DomainRefused naming the schema and domain whose CHECK refused the input,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * constraint (Item.key, Alignment.key, Alignment.item), DomainRefused naming the schema and domain whose CHECK refused the input,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * or Stale.
 *
 * Oracle: a model, the installation's items and alignments as sets, and the contract's classification of each call.
 *
 * Features: each call's kind and each outcome the contract names.
 */

import {
	type CopyDb,
	Deadline,
	load,
	NodeDb,
	page,
	type Principal,
	principal,
	type QueryDb,
	read,
	write
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Array as Arr, Duration, Effect, FileSystem, Layer } from "effect"
=======
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted } from "effect"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import * as Pg from "pg"
import {
	align,
	author,
	type Item,
	itemsPage,
	loadItems,
	titles,
	web
} from "#run-fixtures/web.schema.g.js"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The CPU a worker may spend opening the installation's template: one install of a few dozen statements.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/** The installation's SQL file, beside the generated module it binds. */
const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

/** The fixture's installation, built once per member by the bootstrap superuser over the member's socket. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "web",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(sql)),
				(client) => Effect.promise(() => client.end())
			)
		})
})

/** A connected session of the member's bootstrap superuser over its socket, in `database`. */
const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

/** One call of a drawn sequence. */
type Call =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	| { readonly tag: "Load"; readonly items: ReadonlyArray<Item> }
=======
	| { readonly tag: "Load"; readonly documents: ReadonlyArray<ReadonlyArray<Item>> }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	| { readonly tag: "Load"; readonly documents: ReadonlyArray<ReadonlyArray<Item>> }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	| { readonly tag: "Load"; readonly documents: ReadonlyArray<ReadonlyArray<Item>> }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	| { readonly tag: "Load"; readonly documents: ReadonlyArray<ReadonlyArray<Item>> }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly tag: "Align"; readonly item: string }
	| { readonly tag: "Titles"; readonly standard: string }
	| { readonly tag: "Walk"; readonly size: number }
	| { readonly tag: "Retire" }

const ids = ["i_a", "i_b", "i_c", "i_d", "BAD-ID"] as const
const standards = ["S.1", "S.2", "bad standard"] as const

const itemGen: Gen<Item> = (source) => ({
	id: source.draw(element(ids)),
	title: `t${source.draw(int(0, 9))}`,
	standard: source.draw(element(["S.1", "S.2"] as const))
})

const callGen: Gen<Call> = weighted<Call>([
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	[3, (source): Call => ({ tag: "Load", items: source.draw(array(itemGen, { min: 1, max: 3 })) })],
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[
		3,
		(source): Call => ({
			tag: "Load",
			documents: source.draw(array(array(itemGen, { min: 1, max: 3 }), { min: 1, max: 3 }))
		})
	],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[3, (source): Call => ({ tag: "Align", item: source.draw(element(ids)) })],
	[2, (source): Call => ({ tag: "Titles", standard: source.draw(element(standards)) })],
	[2, (source): Call => ({ tag: "Walk", size: source.draw(int(1, 3)) })],
	[1, (): Call => ({ tag: "Retire" })]
])

const callsGen: Gen<ReadonlyArray<Call>> = array(callGen, { min: 1, max: 8 })

/** An outcome, as the model and the runtime both state it. */
type Outcome =
	| { readonly tag: "Value"; readonly value: unknown }
	| { readonly tag: "Error"; readonly error: string; readonly detail: string }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
type Situation =
	| "a load applied"
	| "a load refused for a duplicate key"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A load's document's verdict, as the model and the runtime both state it. */
type Verdict =
	| { readonly tag: "Applied" }
	| { readonly tag: "Refused"; readonly error: string; readonly detail: string }

type Situation =
	| "a load applied"
	| "a load refused for a duplicate key"
	| "a load refused for a repeated row"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| "an item aligned"
	| "an alignment refused for its key"
	| "an alignment refused for a missing item"
	| "a domain refusal"
	| "titles read"
	| "a walk over every page"
	| "a stale installation"

const situations: ReadonlyArray<Situation> = [
	"a load applied",
	"a load refused for a duplicate key",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	"a load refused for a repeated row",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	"a load refused for a repeated row",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"a load refused for a repeated row",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"a load refused for a repeated row",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"an item aligned",
	"an alignment refused for its key",
	"an alignment refused for a missing item",
	"a domain refusal",
	"titles read",
	"a walk over every page",
	"a stale installation"
]

/** The model's state: the items by id, the aligned item ids, whether the installation was retired. */
interface Model {
	items: Map<string, Item>
	aligned: Set<string>
	retired: boolean
}

const validId = (id: string): boolean => id !== "BAD-ID"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** What the contract says `call` answers in `model`, and the model after it. */
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Whether a document holds a row twice (a relation input is a set). */
const repeatsARow = (items: ReadonlyArray<Item>): boolean =>
	Arr.some(items, (a, i) =>
		Arr.some(
			items.slice(0, i),
			(b) => a.id === b.id && a.title === b.title && a.standard === b.standard
		)
	)

/**
 * What the contract says `call` answers in `model`, and the model after it. A load's documents are encoded before
 * anything is sent, so a row repeated in its document refuses the whole load first, whatever the installation.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const expect = (
	model: Model,
	call: Call
): { readonly outcome: Outcome; readonly situation: Situation } => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (call.tag === "Load" && Arr.some(call.documents, repeatsARow)) {
		return {
			outcome: { tag: "Error", error: "InputRefused", detail: "" },
			situation: "a load refused for a repeated row"
		}
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (model.retired || call.tag === "Retire") {
		model.retired = true
		return {
			outcome: { tag: "Error", error: "Stale", detail: "Migrated" },
			situation: "a stale installation"
		}
	}
	switch (call.tag) {
		case "Load": {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			const seen = new Set<string>()
			for (const i of call.items) {
				if (!validId(i.id)) {
					return {
						outcome: { tag: "Error", error: "DomainRefused", detail: "ItemId" },
						situation: "a domain refusal"
					}
				}
				if (seen.has(i.id) || model.items.has(i.id)) {
					return {
						outcome: { tag: "Error", error: "Refused", detail: "Item.key" },
						situation: "a load refused for a duplicate key"
					}
				}
				seen.add(i.id)
			}
			for (const i of call.items) {
				model.items.set(i.id, i)
			}
			return {
				outcome: { tag: "Value", value: BigInt(call.items.length) },
				situation: "a load applied"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const verdicts = Arr.map(call.documents, (items): Verdict => {
				const seen = new Set<string>()
				for (const i of items) {
					if (!validId(i.id)) {
						return { tag: "Refused", error: "DomainRefused", detail: "qti.ItemId" }
					}
					if (seen.has(i.id) || model.items.has(i.id)) {
						return { tag: "Refused", error: "Refused", detail: "Item.key" }
					}
					seen.add(i.id)
				}
				for (const i of items) {
					model.items.set(i.id, i)
				}
				return { tag: "Applied" }
			})
			const refusedBy = (error: string): boolean =>
				Arr.some(verdicts, (v) => v.tag === "Refused" && v.error === error)
			return {
				outcome: { tag: "Value", value: verdicts },
				situation: refusedBy("Refused")
					? "a load refused for a duplicate key"
					: refusedBy("DomainRefused")
						? "a domain refusal"
						: "a load applied"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
		}
		case "Align": {
			if (!validId(call.item)) {
				return {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					outcome: { tag: "Error", error: "DomainRefused", detail: "ItemId" },
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.ItemId" },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.ItemId" },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.ItemId" },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.ItemId" },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					situation: "a domain refusal"
				}
			}
			if (!model.items.has(call.item)) {
				return {
					outcome: { tag: "Error", error: "Refused", detail: "Alignment.item" },
					situation: "an alignment refused for a missing item"
				}
			}
			if (model.aligned.has(call.item)) {
				return {
					outcome: { tag: "Error", error: "Refused", detail: "Alignment.key" },
					situation: "an alignment refused for its key"
				}
			}
			model.aligned.add(call.item)
			return {
				outcome: { tag: "Value", value: { item: call.item, standard: "S.1" } },
				situation: "an item aligned"
			}
		}
		case "Titles": {
			if (call.standard === "bad standard") {
				return {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					outcome: { tag: "Error", error: "DomainRefused", detail: "StandardId" },
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.StandardId" },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.StandardId" },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.StandardId" },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					outcome: { tag: "Error", error: "DomainRefused", detail: "qti.StandardId" },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					situation: "a domain refusal"
				}
			}
			const rows = Arr.map(
				Arr.sort(
					Arr.filter([...model.items.values()], (i) => i.standard === call.standard),
					(a: Item, b: Item) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
				),
				(i) => i.title
			)
			return { outcome: { tag: "Value", value: rows }, situation: "titles read" }
		}
		case "Walk": {
			const rows = Arr.map(
				Arr.sort([...model.items.values()], (a: Item, b: Item) =>
					a.id < b.id ? -1 : a.id > b.id ? 1 : 0
				),
				(i) => ({ id: i.id, title: i.title })
			)
			return { outcome: { tag: "Value", value: rows }, situation: "a walk over every page" }
		}
	}
}

const detailOf = (error: { readonly _tag: string }): string =>
	"reason" in error && typeof error.reason === "string"
		? error.reason
		: "constraint" in error && typeof error.constraint === "string"
			? error.constraint
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			: "domain" in error && typeof error.domain === "string"
				? error.domain
=======
			: "domain" in error && typeof error.domain === "string" && "schema" in error
				? `${String(error.schema)}.${error.domain}`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			: "domain" in error && typeof error.domain === "string" && "schema" in error
				? `${String(error.schema)}.${error.domain}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			: "domain" in error && typeof error.domain === "string" && "schema" in error
				? `${String(error.schema)}.${error.domain}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			: "domain" in error && typeof error.domain === "string" && "schema" in error
				? `${String(error.schema)}.${error.domain}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				: "phase" in error && typeof error.phase === "string"
					? `${error.phase}${"detail" in error && typeof error.detail === "string" ? ` ${error.detail}` : ""}`
					: ""

/** A call's outcome: its value, or its error's tag and the one field that tells it apart. */
const outcomeOf = <A, E extends { readonly _tag: string }, R>(
	call: Effect.Effect<A, E, R>
): Effect.Effect<Outcome, never, R> =>
	call.pipe(
		Effect.match({
			onSuccess: (value): Outcome => ({ tag: "Value", value }),
			onFailure: (e): Outcome => ({ tag: "Error", error: e._tag, detail: detailOf(e) })
		})
	)

/** Every page of the items, walked by cursor from the first. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const walked = (size: number, who: Principal<"author">) =>
=======
const walked = (size: number, who: Principal<"l_qti_web", "author">) =>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
const walked = (size: number, who: Principal<"l_qti_web", "author">) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const walked = (size: number, who: Principal<"l_qti_web", "author">) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const walked = (size: number, who: Principal<"l_qti_web", "author">) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Effect.gen(function* () {
		let next = yield* page(itemsPage, { input: {}, size, from: { tag: "First" } }, who)
		let rows: ReadonlyArray<{ readonly id: string; readonly title: string }> = next.rows
		while (next.after.tag === "More") {
			next = yield* page(
				itemsPage,
				{ input: {}, size, from: { tag: "After", cursor: next.after.cursor } },
				who
			)
			rows = Arr.appendAll(rows, next.rows)
		}
		return rows
	})

/** The runtime's outcome of `call`, under a generous deadline. */
const ran = (
	call: Call,
	retire: Effect.Effect<void>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
): Effect.Effect<Outcome, never, QueryDb | CopyDb> => {
=======
): Effect.Effect<Outcome, never, QueryDb<"l_qti_web"> | CopyDb<"l_qti_web">> => {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
): Effect.Effect<Outcome, never, QueryDb<"l_qti_web"> | CopyDb<"l_qti_web">> => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
): Effect.Effect<Outcome, never, QueryDb<"l_qti_web"> | CopyDb<"l_qti_web">> => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
): Effect.Effect<Outcome, never, QueryDb<"l_qti_web"> | CopyDb<"l_qti_web">> => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const who = principal(author, { sub: "user_1" })
	const within = Deadline.within(Duration.seconds(10))
	switch (call.tag) {
		case "Load":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			return load(loadItems, { items: call.items }, who).pipe(within, outcomeOf)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return load(
				loadItems,
				Arr.map(call.documents, (items) => ({ items })),
				who
			).pipe(
				Effect.map((outcomes) =>
					Arr.map(outcomes, (o): Verdict =>
						o.tag === "Applied"
							? { tag: "Applied" }
							: { tag: "Refused", error: o.refusal._tag, detail: detailOf(o.refusal) }
					)
				),
				within,
				outcomeOf
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "Align":
			return write(align, { item: call.item }, who).pipe(within, outcomeOf)
		case "Titles":
			return read(titles, { standard: call.standard }, who).pipe(within, outcomeOf)
		case "Walk":
			return walked(call.size, who).pipe(within, outcomeOf)
		case "Retire":
			return Effect.andThen(retire, read(titles, { standard: "S.1" }, who).pipe(within, outcomeOf))
	}
}

/** Every drawn sequence of calls answers, call by call, what the contract states over the model's state. */
export const everyDrawnSequenceOfCallsAnswersWhatTheContractStatesOverTheModelsState =
	property.explore(callsGen, {
		needs: { db: Database.fresh(installed) },
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ db }, c: Case<Situation>) =>
			(calls) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member = clone.member
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						const connection: Pg.ClientConfig = {
							user: "l_qti_web",
							password: "web",
							database: clone.name,
							port: member.port,
							...(member.tls.kind === "tls"
								? { host: "localhost", ssl: { ca: member.tls.ca, servername: "localhost" } }
								: { host: member.socket })
						}
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						const retire = Effect.acquireUseRelease(
							Effect.promise(() => superuserClient(member, clone.name)),
							(client) =>
								Effect.promise(() =>
									client.query(`UPDATE "__grizzle_qti".installation SET contracts = '{}'`)
								),
							(client) => Effect.promise(() => client.end())
						).pipe(Effect.asVoid)
						const model: Model = { items: new Map(), aligned: new Set(), retired: false }
						const run = Effect.forEach(calls, (call) =>
							Effect.map(ran(call, retire), (actual) => {
								const expected = expect(model, call)
								c.note(expected.situation)
								assert.deepEqual(actual, expected.outcome, call.tag)
							})
						)
						const services = yield* Layer.build(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							NodeDb.layer({ login: web, connection, deploymentId: "d_test" })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							NodeDb.layer({
								login: web,
								reach: reachOf(member, clone.name, { tag: "Direct" }, memberCa),
								credential: { tag: "Password", secret: () => Effect.succeed(Redacted.make("web")) },
								host: { tag: "LongLived" },
								deploymentId: "d_test"
							})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						)
						yield* Effect.provideContext(run, services)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "a model of the installation's items and alignments"
		},
		kept: [],
		kills: []
	})
