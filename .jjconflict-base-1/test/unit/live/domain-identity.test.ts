/**
 * A declared domain's identity reaches both served documents (live/member.ts wireScalarOf, live/wire.ts WireDomain and
 * scalarSchema): a login over consumer domains of each shape, an opaque id and free prose, a domain over the prose and
 * one over that, a domain over grizzle's natural and an integer domain a range's endpoint is of, beside grizzle's
 * natural itself, each the type of a field and of a parameter at every place a served program's wire holds a scalar,
 * compiled as `grizzle generate` compiles it, with no database; and a second installation declaring a domain of the
 * prose's name.
 *
 * - **Property:** at each place (a scalar parameter, a relation parameter's column, a fact's field, a read's field, a
 *   read's key column, a witness's field, a variant arm's field and a range's endpoint), of each domain the login holds
 *   there, the served file's wire leaf is exactly `{ carrier: "domain", domains, base }`, `domains` the identities
 *   `<schema>.<name>` of the domain and of each consumer's domain it is over, outermost first, `<schema>` the
 *   installation's root schema, and `base` its carrier's spec, and grizzle's natural is its carrier's spec alone; every
 *   schema of the leaf the OpenAPI document states in the program's operation (a property, or a key's tuple item)
 *   names the same identities under `x-grizzle-domains`, or none for natural; no other domain held there states the
 *   same head identity; and another installation's domain of the prose's name states its own installation's identity,
 *   so a door tells the prose from the id, and one installation's prose from another's, by the declaration alone.
 * - **Oracle:** the specification: each domain's declared name, its installation, and the chain of the consumer's
 *   domains it is over.
 * - **Features:** each place, each domain, and another installation.
 *
 * Red before this change: the wire spelled every domain as its base's carrier, `{ carrier: "text" }`, and the
 * document's schemas named no domain (the second kill restores that spelling).
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	caseGen,
	checkCase,
	type DomainKind,
	type Place
} from "#test/unit/live/domain-identity.fixtures.ts"

type Feature = Place | DomainKind | "another installation"

const situations = [
	"a scalar parameter",
	"a relation parameter's column",
	"a fact's field",
	"a read's field",
	"a read's key column",
	"a witness's field",
	"a variant arm's field",
	"a range's endpoint",
	"the id",
	"the prose",
	"the domain over the prose",
	"the domain over that",
	"the domain over natural",
	"grizzle's natural",
	"the day",
	"another installation"
] as const satisfies ReadonlyArray<Reached<Feature>>

/**
 * Every place a served program's wire holds a scalar of a declared domain states the domain's identity in the served
 * file and in the OpenAPI document, and two domains share none. Each case compiles a fresh login.
 */
export const aDeclaredDomainsIdentityReachesBothServedDocumentsAtEveryPlace = property.exhaust(
	finite(caseGen),
	{
		box: "each place a wire holds a scalar, of each domain the login holds there, and another installation",
		needs: {},
		situations,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.gen(function* () {
				yield* checkCase(c)
				if (c.kind === "place") {
					k.note(c.place)
					k.note(c.domain)
				} else {
					k.note("another installation")
				}
			}),
		oracle: {
			kind: "specification",
			name: "each domain's declared name, its installation, and the chain of the consumer's domains it is over"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/live/wire.ts",
				original: "\t\t? { ...schemaAt(spec.base), [domainsKeyword]: spec.domains }\n",
				replacement: "\t\t? schemaAt(spec.base)\n",
				why: "The OpenAPI document's schemas name no domain, though the served wire does."
			},
			{
				file: "packages/engine/src/live/member.ts",
				original:
					"\tdescriptor.domain !== undefined && isOwnedName(descriptor.domain.name)\n\t\t? domainWire(descriptor.domain, schema)\n\t\t: carrierWire(baseOf(descriptor), schema)\n",
				replacement: "\tcarrierWire(baseOf(descriptor), schema)\n",
				why: "Neither document names a domain: the wire spells each as its base's carrier."
			},
			{
				file: "packages/engine/src/live/member.ts",
				original: "\tdescriptor.domain !== undefined && isOwnedName(descriptor.domain.name)\n",
				replacement: "\tdescriptor.domain !== undefined\n",
				why: "grizzle's natural states an identity as a consumer's domain would."
			},
			{
				file: "packages/engine/src/live/member.ts",
				original:
					'\t\treturn { carrier: "domain", domains: [identity, ...over.domains], base: over.base }\n',
				replacement: '\t\treturn { carrier: "domain", domains: [identity], base: over.base }\n',
				why: "A domain over a domain names only itself, so a door reading the prose misses the title."
			},
			{
				file: "packages/engine/src/live/member.ts",
				original: "\tconst identity = domainIdentity(schema, domain.name)\n",
				replacement: "\tconst identity = domainIdentity(domain.name, domain.name)\n",
				why: "An identity names no installation, so two installations' domains of one name share it."
			},
			{
				file: "packages/engine/src/live/member.ts",
				original: "\t\t\t\tendpoint: wireScalarOf(type.range.endpoint, schema)\n",
				replacement: "\t\t\t\tendpoint: wireScalarOf(baseOf(type.range.endpoint), schema)\n",
				why: "A range's endpoint names no domain its type is of."
			}
		]
	}
)
