/**
 * The role prefix, used verbatim (core/identity.ts parseRolePrefix, roleInSpace), with no database.
 *
 * A prefix names an installation's roles in the cluster: `<prefix>__<stem>`, exactly as its connection gives it, never
 * converted as a declared name, so `qti_pie_v2` stays `qti_pie_v2`.
 *
 * Properties, each against the specification spelled here apart from the code under test (arkregex over the text):
 * - Verbatim: for a drawn valid prefix, lowercase words and digit runs joined by single underscores, led by a letter,
 *   and a drawn stem, two conversions joined by `__`, that fit 63 bytes together, the prefix parses to
 *   itself and the installed role is exactly `prefix + "__" + stem`.
 * - Refused: a drawn text over lowercase and uppercase letters, digits, `_`, `-` and a space, of zero to 70
 *   characters, perhaps led by `pg_`, `pg` itself, or a run of `q` exactly at the budget or one byte past it, parses
 *   exactly when the specification admits it: `[a-z][a-z0-9]*(_[a-z0-9]+)*`, so no `__` and no last `_`, neither `pg` nor led by `pg_` (either leads
 *   every role with `pg_`, PostgreSQL's own), and short enough that the longest
 *   hashed role name, `__aside_` and a ten-character digest, fits under it in 63 bytes (`<prefix>__<name>`), so at most
 *   63 - 2 - 18 = 43 bytes; every other text is refused.
 *
 * - Parted: for two texts drawn about one word (the word, with `_`, `__`, a digit or a word after it), every one
 *   parseRolePrefix admits leads each role it installs as itself, the role's text before its first `__`, so two
 *   installations' roles never share a lead and a sweep of roles by `<prefix>__` reaches its own installation's alone.
 *
 * Features: a digit inside a word, several words; refused for a character, a leading digit, a leading underscore, a
 * `__`, a trailing underscore, `pg_`, `pg` alone, emptiness and length; a prefix at the budget, and one byte past it;
 * parted for two prefixes, one prefix, a prefix and its extension, and a refused text.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	type InternalsNameFeature,
	internalsNameCase,
	internalsNameGen,
	pairGen,
	pairingCase,
	type PairingFeature,
	refusedCase,
	type RefusedFeature,
	schemaNameCase,
	type SchemaNameFeature,
	schemaNameGen,
	textGen,
	validCase,
	type ValidFeature,
	validGen
} from "#test/unit/core/role-prefix.fixtures.ts"

/** The role prefix, used verbatim installs every drawn valid prefix, led by a letter, digits and single underscores and all, as exactly prefix, __ and the stem. Its budget is its suite's before it was a property (test/unit/core/role-prefix.test.ts at 4ca3036a): 256 runs and 32 steered cases. */
export const theRolePrefixUsedVerbatimInstallsEveryDrawnValidPrefixDigitsAndSingleUnderscoresAndAllAsExactlyPrefixAndTheStem =
	property.explore(validGen, {
		needs: {},
		budget: { floor: 64, steered: 32 },
		situations: ["a digit inside a word", "several words"] satisfies ReadonlyArray<
			Reached<ValidFeature>
		>,
		check: (_, c: Case<ValidFeature>) => (value) => validCase(value, c),
		oracle: { kind: "specification", name: "`<prefix>__<stem>`, the prefix as given" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: `\tspace.kind === "stems" ? name : \`\${space.prefix}\${roleSeparator}\${name}\``,
				replacement: `\tspace.kind === "stems" ? name : \`\${conversionOf(space.prefix)}\${roleSeparator}\${name}\``,
				why: "roleInSpace converts the prefix as a declared name, so `qti_pie_v2` installs as `qti_pie_v_2`; the verbatim property fails."
			}
		]
	})

/** The role prefix, used verbatim parses a drawn text as a prefix exactly when it is a lowercase identifier segment led by a letter with no __, neither pg nor led by pg_, within the 43 bytes the longest hashed role name leaves, and refuses every other. Its budget is its suite's before it was a property (test/unit/core/role-prefix.test.ts at 4ca3036a): 256 runs and 32 steered cases. */
export const theRolePrefixUsedVerbatimParsesADrawnTextAsAPrefixExactlyWhenItIsALowercaseIdentifierSegmentWithNoNotLedByPgWithinThe43BytesTheLongestHashedRoleNameLeavesAndRefusesEveryOther =
	property.explore(textGen, {
		needs: {},
		budget: { floor: 64, steered: 32 },
		situations: [
			"a prefix",
			"a character",
			"a leading digit",
			"a leading underscore",
			"a double underscore",
			"a trailing underscore",
			"pg_ first",
			"pg alone",
			"empty",
			"too long",
			"a prefix at the budget",
			"a prefix one byte past the budget"
		] satisfies ReadonlyArray<Reached<RefusedFeature>>,
		check: (_, c: Case<RefusedFeature>) => (value) => refusedCase(value, c),
		oracle: {
			kind: "specification",
			name: "[a-z][a-z0-9]*(_[a-z0-9]+)*, neither pg nor led by pg_, at most 63 - 2 - |__aside_<digest>| bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					'const reservedLead = (lead: string): boolean => lead === "pg" || lead.startsWith("pg_")',
				replacement: 'const reservedLead = (lead: string): boolean => lead.startsWith("pg_")',
				why: "The prefix pg is admitted, which leads every role it installs with pg__, PostgreSQL's own; the refused property fails at pg alone."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: "\tif (!lowerUnit(prefix.charCodeAt(0))) {",
				replacement: "\tif (isAsciiDigit(prefix.charCodeAt(0))) {",
				why: "A prefix led by _ is admitted, whose roles _ and __ lead, the hashed names' lead; the refused property fails at a leading underscore."
			}
		]
	})

/**
 * The role prefix, parted: every prefix parseRolePrefix admits leads each role it installs as itself, the role's text
 * before its first `__`, so no two installations' roles share a lead.
 */
export const theRolePrefixPartedEveryAdmittedPrefixLeadsEachRoleItInstallsAsItselfSoNoTwoInstallationsRolesShareALead =
	property.explore(pairGen, {
		needs: {},
		budget: { floor: 64, steered: 32 },
		situations: [
			"two prefixes",
			"one prefix",
			"a prefix and its extension",
			"a refused text"
		] satisfies ReadonlyArray<Reached<PairingFeature>>,
		check: (_, c: Case<PairingFeature>) => (pairing) => pairingCase(pairing, c),
		oracle: {
			kind: "specification",
			name: "a role's lead, its text before its first __, is the prefix that installed it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: "(at === prefix.length - 1 || prefix.charCodeAt(at + 1) === 0x5f)",
				replacement: "prefix.charCodeAt(at + 1) === 0x5f",
				why: "A prefix ended by _ is admitted, so a___web__x of prefix a_ leads with a, another installation's prefix, and a sweep of a__ roles reaches both; the parted property fails."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: "(at === prefix.length - 1 || prefix.charCodeAt(at + 1) === 0x5f)",
				replacement: "at === prefix.length - 1",
				why: "A prefix holding __ is admitted, so its roles lead with the text before its first __, another prefix; the parted property fails."
			}
		]
	})

/**
 * A schema's name is refused as reserved exactly when its conversion is pg or starts with pg_, either of which leads
 * every role of its schema, `<schema>__<name>`, with pg_, PostgreSQL's own (42939).
 */
export const aSchemaNameIsRefusedAsReservedExactlyWhenItsConversionLeadsItsRolesWithPg =
	property.explore(schemaNameGen, {
		needs: {},
		budget: { floor: 64, steered: 16 },
		situations: [
			"pg alone",
			"led by pg_",
			"led by pg and more",
			"led by p_g"
		] satisfies ReadonlyArray<Reached<SchemaNameFeature>>,
		check: (_, c: Case<SchemaNameFeature>) => (name) => schemaNameCase(name, c),
		oracle: {
			kind: "specification",
			name: "a conversion of pg, or led by pg_, leads its roles with pg_, which PostgreSQL reserves"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					'const reservedLead = (lead: string): boolean => lead === "pg" || lead.startsWith("pg_")',
				replacement: 'const reservedLead = (lead: string): boolean => lead.startsWith("pg_")',
				why: "A schema named pg is admitted, so its logins and roles install as pg__<name>, which PostgreSQL refuses; the property fails at pg alone."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					'\t\t\treservedLead(conversion)\n\t\t\t\t? Result.err({ kind: "reserved", conversion })\n\t\t\t\t: conversion === internalsWord',
				replacement:
					'\t\t\tconversion === "pg"\n\t\t\t\t? Result.err({ kind: "reserved", conversion })\n\t\t\t\t: conversion === internalsWord',
				why: "A schema name whose conversion starts with pg_ is admitted, only pg itself refused as reserved (core/identity.ts parseSchemaName; lane CATCH's arm-swap at grizzle 0baff5d6 also refused every other name, so no module that declares a schema loaded, and this form survived on the worlds model's host semantics, which declares no pg_ name); the property fails."
			}
		]
	})

/**
 * A schema's name is refused as an installation's internals schema exactly when its conversion is grizzle or starts
 * with grizzle_, and as too long exactly when its conversion passes 53 bytes, so the internals schema `__grizzle_<root>`
 * of every installation it may root fits PostgreSQL's 63 and is no declared schema.
 */
export const aSchemaNameIsRefusedAsAnInternalsSchemasOrTooLongForItsOwnExactlyWhenItIs =
	property.explore(internalsNameGen, {
		needs: {},
		budget: { floor: 64, steered: 16 },
		situations: [
			"grizzle alone",
			"led by grizzle_",
			"led by grizzle and more",
			"at the bound",
			"past the bound"
		] satisfies ReadonlyArray<Reached<InternalsNameFeature>>,
		check: (_, c: Case<InternalsNameFeature>) => (name) => internalsNameCase(name, c),
		oracle: {
			kind: "specification",
			name: "grizzle_<root> is an installation's internals schema and fits 63 bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: `\t\t\t\t: conversion === internalsWord || conversion.startsWith(\`\${internalsWord}_\`)`,
				replacement: `\t\t\t\t: conversion.startsWith(\`\${internalsWord}_\`)`,
				why: "A schema named grizzle is admitted, beside the internals schemas every installation names __grizzle_<root>; the property fails at grizzle alone."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					"export const schemaNameMaxBytes: number = maxIdentifierBytes - internalsPrefix.length",
				replacement: "export const schemaNameMaxBytes: number = maxIdentifierBytes",
				why: "A schema name of 54 to 63 bytes is admitted, so __grizzle_ and it pass 63 bytes and PostgreSQL cuts its internals schema's name short; the property fails past the bound."
			}
		]
	})
