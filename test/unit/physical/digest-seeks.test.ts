/**
 * A lookup that binds a text of no byte bound by equality seeks by the text's declared digest, and one that binds no
 * digest of it is refused (docs/limits.md "Keys and indexes"). Over a relation T(k, g, t) keyed by k, its text `t` of no byte
 * bound, which declares `h = Crypto.sha256(t)` where a case draws it, and a served read of T that states `t` equal to a
 * value in a drawn form (a literal or a parameter its match binds, an equality, with a value of t's type or of another
 * text type, or a membership its where states, an equality with another match's text, one variable another match's
 * text binds, a negation's literal or parameter, a parameter it binds the text to through a query of T that delivers
 * the text and its digest; and, by the digest's lineage, through queries that deliver the text and never its digest
 * (check/carry.ts): a parameter through one, a literal through one over a query that delivers both, one variable S's
 * text and two such queries bind, one variable S's text of another type and a chain of two such queries over one that
 * delivers both bind, and a negation's correlation of S's text with T's or with one such query's; and, of a match of S
 * that binds no column of S from outside, an equality with its text and one variable its text binds, each of T's text
 * or of one through two such queries), binding T's key k besides where a case draws it:
 *
 * - a read that binds k reads one row by T's key, its text rechecked on it: it installs, and no index is created on T;
 * - otherwise, where T declares h, the read binds h wherever it binds t (a where's equality or membership by
 *   check/checker.ts RuleCheck `#stateDigests`; a match's literal or parameter, one variable two matches bind and a
 *   negation's literal, parameter or correlation, each an equality of t its read's level holds, by the binding,
 *   sql/bind.ts owedEqualities; each query between them carrying h beside t, check/carry.ts; and a joined match whose text
 *   the digest equality reads staying a join operand, never the semi-join's existence test, lower/optimize/existence
 *   joinedAbove), and the one index created on T holds h and never t, which its comment names as filtered beside it;
 * - where T declares no digest, the installation is refused as UnrepresentableKey (DigestFault `undeclaredDigest`) naming t
 *   and no digest;
 * - S matched at its key by a parameter is read first, at that key, and T at S's text (lower/optimize/existence
 *   keyedOutside, lower/shapes/region chainOrder), never T whole with S tested at its key and T's text for each row;
 *   a match of S that binds none of its columns from outside drives where T declares h and T's key stays free, S read
 *   whole and T sought by its digest at each row of S (`joinedAbove`); where T is read first, its key bound or, S an
 *   existence test its where joins to T's text, no digest of t declared, S is probed by its own text u, of no byte bound
 *   and no digest, and refused naming u; S whose key the read delivers, which one variable joins, is no existence test
 *   and drives where T's key is free, T probed by t and refused naming t where T declares no digest.
 *
 * An attachment's child is such a read at each parent: one that holds a stored relation's key at its parent's field,
 * T's k, or U's (k, g) with g a literal, and binds that relation's text t by equality, to a literal, a parameter or the
 * text of a match of S at its key, alone or beside a match of O at a field it binds, no key prefix of O, and finds a
 * computed value and a count, which fence it apart from its correlation. Alone, every relation it reads is bound at a
 * key prefix, T or U by its parent's field and S at its key by a literal, and it reads the one row by the key at each
 * parent and rechecks t on it whatever t is (cte-policy attachmentRead `perKey`, keyPrefixBound). Beside O, it is read
 * so where t is of no byte bound and no digest (keyHeld): it installs, and no index is created on T or U. Fenced beside
 * O, that child was derived whole, its key's binding a hash join's outside it, and refused for a lookup of the text
 * alone (fz14's public read, 2026-12-08). Where t has a byte bound, or its digest h is declared, the child beside O is
 * derived whole, one pass and a hash, and looks T or U up by t or h for every parent at once, an index created for it:
 * read at each parent, each seek descends the key's index again (qti-pie's ledger sessionsOf, a child's item-session
 * controls at each of 1,000 sessions' keys, 12,870 buffers where derived whole they read 8,033).
 *
 * Oracle: the rule restated: no B-tree entry holds a text of no byte bound, a digest of 32 bytes is one any entry holds,
 * and a read by a key reads one row. Kept: the shapes of the consumer reads refused at 710c2d1d3, pantry's law probes
 * of a branch rule's target and the ledger's three reads of a test part's submission mode, and pantry's Head negation.
 * test/pg/reads/digest-seeks.test.ts holds the forms' rows to the undigested model on PostgreSQL.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	type AttachedBeside,
	type AttachedCase,
	attachedCaseGen,
	type AttachedKey,
	type AttachedKind,
	type AttachedText,
	type DigestCase,
	digestCaseGen,
	type Form,
	installAttachedCase,
	installDigestCase
} from "#test/unit/physical/digest-seeks.fixtures.ts"

type DigestFeature = Form | "sought by its digest" | "refused undigested" | "read by its key"

/**
 * Whether the case's read leads with T and probes S by its own text u at each row of T: S matched whole, and T's key
 * bound, or S an existence test, its text joined to T's by the where and none of its columns delivered, where T
 * declares no digest whose equality keeps S a join operand (lower/optimize/existence joinedAbove). S whose key the read
 * delivers, one variable its text and T's bind, drives where T's key is free, and T is probed by t.
 */
const probesS = (s: DigestCase): boolean =>
	Str.endsWith("of a whole match")(s.form) &&
	(s.keyed || (!s.digest && Str.includes("joined text")(s.form)))

/** Where a created index's comment ends with the keys it leaves out (core/identity.ts accessIndex). */
const filteredTail = " filtered beside it, not indexed: no byte bound fits the entry"

/** A read that binds a text of no byte bound by equality seeks by the text's declared digest and rechecks the text, a read by a key reads one row, and a read that binds no digest of the text is refused naming it. */
export const aLookupThatBindsATextOfNoByteBoundByEqualitySeeksByItsDeclaredDigestAndOneThatBindsNoDigestOfItIsRefused =
	property.exhaust(finite(digestCaseGen), {
		box: "each form, sought by its digest, refused, or read by its key",
		needs: {},
		situations: [
			"a literal",
			"a parameter",
			"an equality",
			"an equality of another text type",
			"a membership",
			"a joined text",
			"a shared variable",
			"a negated literal",
			"a negated parameter",
			"an imported text",
			"a carried parameter",
			"a carried literal",
			"a carried join",
			"a carried join of another text type",
			"a correlated negation",
			"a carried negation",
			"a joined text of a whole match",
			"a shared variable of a whole match",
			"a carried joined text of a whole match",
			"a carried shared variable of a whole match",
			"sought by its digest",
			"refused undigested",
			"read by its key"
		] satisfies ReadonlyArray<Reached<DigestFeature>>,
		check: (_, c: Case<DigestFeature>) => (s: DigestCase) =>
			Effect.sync(() => {
				const installed = installDigestCase(s)
				if (probesS(s)) {
					const keys = refused(installed, "UnrepresentableKey").reason.keys
					assert.ok(
						Arr.some(keys, (k) => k.fault.kind === "undeclaredDigest" && k.fault.field === "u"),
						`S, read at T's row, is probed by its text u, of no byte bound and no digest, and refused naming u (${Arr.join(
							Arr.map(keys, (k) => k.fault.kind),
							", "
						)})`
					)
					c.note("refused undigested")
					return
				}
				if (!s.keyed && !s.digest) {
					const keys = refused(installed, "UnrepresentableKey").reason.keys
					assert.ok(
						Arr.some(keys, (k) => k.fault.kind === "undeclaredDigest" && k.fault.field === "t"),
						`the read of T by its text t, of no byte bound and no digest, is refused naming t (${Arr.join(
							Arr.map(keys, (k) => k.fault.kind),
							", "
						)})`
					)
					c.note("refused undigested")
					return
				}
				const installation = succeeded(installed, "the case's installation")
				const created = Arr.filter(
					installation.indexes,
					(x) => x.relation === "T" && x.index.kind === "created"
				)
				if (s.keyed) {
					assert.equal(
						created.length,
						0,
						"a read by T's key reads one row through the key's own index"
					)
					c.note("read by its key")
					return
				}
				const [index, ...others] = created
				assert.ok(index !== undefined && others.length === 0, "one index created for the read of T")
				const held = Arr.map(index.keys, (k) => (k.column.kind === "field" ? k.column.field : ""))
				assert.ok(Arr.contains(held, "h"), `the index holds t's digest h (${Arr.join(held, ", ")})`)
				assert.ok(!Arr.contains(held, "t"), `the index never holds t (${Arr.join(held, ", ")})`)
				const [comment] = Arr.flatMap(installation.statements, (st) =>
					st.kind === "comment" && st.on.kind === "INDEX" && st.on.name.name === index.index.name
						? [st.text]
						: []
				)
				assert.ok(
					comment !== undefined && Str.endsWith(`, t${filteredTail}`)(comment),
					`the index's comment names t as filtered beside it (${comment ?? "none"})`
				)
				c.noteAll([s.form, "sought by its digest"])
			}),
		oracle: {
			kind: "specification",
			name: "README's lookup rule: no B-tree entry holds a text of no byte bound; a lookup binding one by equality seeks by its declared 32-byte digest, reads one row by a key, or is refused"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/digest-seeks.test.ts#aLookupThatBindsATextOfNoByteBoundByEqualitySeeksByItsDeclaredDigestAndOneThatBindsNoDigestOfItIsRefused:-:d.0"
				),
				reason:
					"pantry's law probes of a branch rule's target (laws BranchResolution in ResolvedBranchRule and ResolvedBranchRule in ForwardBranchRule, qti-pie 5fab9435): Attribute(package, kind, name, start, value) probed by a Named identifier, a text of another type, joined to the target branchResolutionRows delivers through namingBranchRuleRows from attributeValues, which alone delivers valueDigest; refused undigestedText at 710c2d1d3",
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/unit/physical/digest-seeks.test.ts#aLookupThatBindsATextOfNoByteBoundByEqualitySeeksByItsDeclaredDigestAndOneThatBindsNoDigestOfItIsRefused:-:b.0"
				),
				reason:
					'the ledger\'s result_suite reads answerTestItem, deliveredTestsOf and takeGuarded (qti-pie 5fab9435, member-controls.ts): TestPart matched at submission "individual", the mode testPartRows delivers from attributeValues without its digest, which Attribute(kind, name, package, path, value), (kind, name, package, value) and (kind, name, value) read by; refused undigestedText at 710c2d1d3',
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/unit/physical/digest-seeks.test.ts#aLookupThatBindsATextOfNoByteBoundByEqualitySeeksByItsDeclaredDigestAndOneThatBindsNoDigestOfItIsRefused:-:f.0"
				),
				reason:
					"pantry's Head (lom.ts): a lesson's package no package of the lesson claims, r.not(lessonClaims, { catalog, earlier, entry }), its catalog and entry correlated with the lesson's, texts lessonClaims delivers from Node.stringValue without stringValueDigest",
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/unit/physical/digest-seeks.test.ts#aLookupThatBindsATextOfNoByteBoundByEqualitySeeksByItsDeclaredDigestAndOneThatBindsNoDigestOfItIsRefused:-:5.0"
				),
				reason:
					"S's text equated to T's by a where, T declaring h: since 83df0e6352 R02 counts the class's binders, so S became an existence test and the digest equality h = sha256(u) was read at T's own text, h = sha256(t), seeking by no digest: refused undigestedText on the merged tree (floor stream 0x126db407, case 4)",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/unit/physical/digest-seeks.test.ts#aLookupThatBindsATextOfNoByteBoundByEqualitySeeksByItsDeclaredDigestAndOneThatBindsNoDigestOfItIsRefused:-:6.0"
				),
				reason:
					"S's text and T's one variable, which the checker then split into a region equality to state the digest's equality beside it (the binding's since, sql/bind.ts owedEqualities): the same semi-join, its digest equality read at T's own text, refused undigestedText on the merged tree",
				since: "2026-11-27"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "\t!keyedOutside(physical, region, leaving) &&\n",
				replacement: "",
				why: "A match the read's parameter binds at its key is an existence test again: S at s = $1 leaves the region for a semi-join, so T is read whole and S probed at its key and T's text for each row, the read binds t nowhere, and the installation refuses nothing though T declares no digest (the joined text and the shared variable)."
			},
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "\t\t\t!heldOrJoined(node, only) &&\n",
				replacement: "",
				why: "A lone existence-only match is taken before its key is read: S at s = $1 relates T's text to no variable another match binds, so its removal keeps every restriction the region states and it becomes a semi-join, T read whole and refused nothing though T declares no digest."
			},
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original:
					"\t\treturn t === 0 ? 0 : once(p.placed.occurrence.source) ? 1 : t === 1 ? 2 : 3\n",
				replacement:
					"\t\treturn t === 0 ? 3 : once(p.placed.occurrence.source) ? 1 : t === 1 ? 2 : 0\n",
				why: "The chain leads with an occurrence a join alone binds, before the one a key lookup binds from parameters: T leads, read whole, and S follows at its key and T's text, so the read binds t nowhere and the installation refuses nothing though T declares no digest (the joined text and the shared variable)."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: '\t\tif (fn === "in" && x !== undefined && isNonEmpty(values)) {\n',
				replacement: "\t\tif (false) {\n",
				why: "A membership states no digest of its values: the read binds t by its membership alone, so the installation refuses it undigestedText though T declares h (a membership). An OR of h's equalities, the membership's other spelling, is no mutant of it: the binding reads one as the other (sql/bind.ts conjunctsOf), one search of T by h's membership."
			},
			{
				file: "packages/engine/src/physical/access/catalog.ts",
				original: '\treturn carrier === "text"\n',
				replacement:
					'\treturn field.desc.kind === "text" ? { kind: "search", column, types: pg } : carrier === "text"\n',
				why: "The binding reads a declared text as no B-tree's column, as it read a text of no byte bound: a read binding t by equality alone asks nothing, so the installation refuses nothing, and T is scanned whole at every call though T declares no digest."
			},
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "\t\t\t\t!joinedAbove(cx, cell, region, test.existential) &&\n",
				replacement: "",
				why: "A match whose text a digest equality joins to T's is an existence test again: the semi-join takes S out of the region and the equality reads T's own text, h = sha256(t), so T is read whole and S probed at its own text u, of no byte bound and no digest, for each row: refused undigestedText naming u, though T declares h and S read whole first seeks T by it (the joined text of a whole match)."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\tthis.#filters = [...this.#filters, ...owed]",
				replacement: "\t\tthis.#filters = [...this.#filters]",
				why: "The digest equalities the rule's filters owe are dropped: a read that states t equal to a parameter, a term or a list in its where binds t alone, so its index filters t beside the columns it holds, and the installation refuses it though T declares h."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					'\t\tif ((source.kind !== "query" && source.kind !== "step") || !isNonEmpty(equated)) {',
				replacement: "\t\tif (true) {",
				why: "No query carries the digest of the text it copies (check/carry.ts): a read that binds T's text through a query that delivers it without its digest binds the text alone, its parameter, literal, join or negation stating no digest, and is refused though T declares h."
			},
			{
				file: "packages/engine/src/check/carry.ts",
				original: "\tconst carried = carry(source.query, [text], digests, memo)",
				replacement:
					"\tconst carried = { query: source.query, digests: new Map<string, string>() }",
				why: "A query carries the digest of a text it copies only from a stored relation, never through a query it matches: a read of T's text through two such queries binds the text alone and is refused though T declares h."
			},
			{
				file: "packages/engine/src/ir/law.ts",
				original: '\t\t\tw.desc.fn !== "sha256"\n',
				replacement: '\t\t\t(w.desc.fn !== "sha256" && w.desc.fn !== "lowerAscii")\n',
				why: "A generation of the text that is no digest, T's l = Text.lowerAscii(t), recognized as its digest: the read equates l with the value's SHA-256, a text with a digest, and seeks by no digest, where T declares h."
			},
			{
				file: "packages/engine/src/physical/ddl/context.ts",
				original: "\t\t\t\tdigests: stored.digests,",
				replacement: "\t\t\t\tdigests: new Map(),",
				why: "A stored relation's index target declares no digest (physical/ddl/context.ts BuiltTarget `digests`), as a lookup read its relation's digests off a model that held no laws of it did: a read that binds T's text by equality and seeks by h, its declared digest, is refused as undigested."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original:
					"\t\t\t\t\trefusedUndigested(b, r, stated.label, table.target, stated, keyed(r.relation))",
				replacement: "\t\t\t\t\tfalse",
				why: "A read that binds a text of no byte bound by equality and no digest of it is admitted: its index filters the text beside the columns it holds, reading every row they find."
			}
		]
	})

type AttachedFeature = AttachedKey | AttachedBeside | AttachedText | AttachedKind

/**
 * Whether every relation a case's child reads is bound at a key prefix: alone, T or U by its parent's field, and S,
 * where the child binds the text to S's, at its key by a literal.
 */
const keyBound = (s: AttachedCase): boolean => s.beside === "alone"

/**
 * An attachment's child that holds a stored relation's key at its parent's field reads that relation's one row by the
 * key at each parent and rechecks its text there where every relation it reads is bound at a key prefix by the field,
 * or where it binds the text, of no byte bound and no digest, by equality, however its other matches bind; one beside
 * another match whose text is bounded or sought by its digest is derived whole, looking the text up for every parent
 * at once.
 */
export const anAttachmentsChildThatHoldsAKeyAtItsParentsFieldReadsThatRowByTheKeyAndRechecksItsTextThere =
	property.exhaust(finite(attachedCaseGen), {
		box: "T's key or U's key of two fields held at the parent's field, alone or beside a match no key prefix binds, by a literal, a parameter or a keyed match's text, of no byte bound, of a byte bound or with its digest",
		needs: {},
		situations: [
			"T's key",
			"U's key of two fields",
			"alone",
			"beside a match no key prefix binds",
			"a literal",
			"a parameter",
			"a keyed match's text",
			"of no byte bound",
			"of a byte bound",
			"with its digest"
		] satisfies ReadonlyArray<Reached<AttachedFeature>>,
		check: (_, c: Case<AttachedFeature>) => (s: AttachedCase) =>
			Effect.sync(() => {
				const installation = succeeded(installAttachedCase(s), "the case's installation")
				const created = Arr.filter(
					installation.indexes,
					(x) => (x.relation === "T" || x.relation === "U") && x.index.kind === "created"
				)
				c.noteAll([s.key, s.beside, s.text, s.kind])
				if (keyBound(s) || s.kind === "of no byte bound") {
					assert.equal(
						created.length,
						0,
						"the child reads the row its parent's field holds the key of through the key's own index"
					)
					return
				}
				const sought = s.kind === "of a byte bound" ? "t" : "h"
				assert.ok(
					Arr.some(created, (x) =>
						Arr.some(x.keys, (k) => k.column.kind === "field" && k.column.field === sought)
					),
					`the child, derived whole, looks its relation up by ${sought} for every parent at once (${Arr.join(
						Arr.map(created, (x) => x.index.name),
						", "
					)})`
				)
			}),
		oracle: {
			kind: "specification",
			name: "README's lookup rule: a lookup whose other equalities, a parent's field among them, bind a key of its relation reads its one row and rechecks the text on it; a bounded text, or one sought by its digest, is looked up as itself"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/digest-seeks.test.ts#anAttachmentsChildThatHoldsAKeyAtItsParentsFieldReadsThatRowByTheKeyAndRechecksItsTextThere:-:0.1.2.1"
				),
				reason:
					"T's key beside O, t of a byte bound bound to S's text at S's key s = 1: the binding (sql/bind.ts #reach) took S's key, which a literal holds whole, for the anchor of each parent's row and read the child, derived whole, per parent, so no index looked T up by t; red at b9d858f8",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t? [...rows.keys()].some((a) => !constant.has(a)) || [...reached.values()].includes("key")\n',
				replacement: '\t\t\t? rows.size > 0 || [...reached.values()].includes("key")\n',
				why: "A key the child's own values hold whole (S's at a literal) reads as the anchor each parent's row binds: the child, derived whole, is read per parent, its relation sought by its key at each, and no index looks T or U up by its text for every parent at once."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\tif (keyed || keyHeld(rows, correlated)) {\n",
				replacement: "\tif (keyed) {\n",
				why: "A child whose correlation holds a key of a relation it reads beside a match no key prefix binds is derived whole: its key's binding is a hash join's outside it, and the lookup of its text alone is refused."
			},
			{
				file: "packages/engine/src/ir/unit-bound.ts",
				original: "\t\t\t\t\t\tconstant: new Set(constant),\n",
				replacement: "\t\t\t\t\t\tconstant: new Set(),\n",
				why: "A key held by the parent's field beside a literal reads as held by no constant: U's (k, g) at k alone holds none, the child is derived whole beside O, and the lookup of U's text is refused."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					"\t!keyCovered(base, closedUnder(base, new Set(), constant)) &&\n\tbase.heading.some((c) => fixed.has(c.name) && undigested(base, c))\n",
				replacement: "\t!keyCovered(base, closedUnder(base, new Set(), constant))\n",
				why: "A child whose correlation holds a key reads per key whatever its text: a bounded text, or one sought by its digest, which a read of every parent at once looks up, is sought by the key at each parent, one index descent each where derived whole it is one pass and a hash (qti-pie's ledger sessionsOf)."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\ttextBoundsOf(field.type) === undefined &&\n",
				replacement: "",
				why: "A text of a byte bound reads as one of none: the child that binds it is read per key, where a B-tree entry holds the text and the child derived whole looks it up for every parent at once."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					'\t!(base.relationKind === "relation" && base.digests.some((d) => d.text === field.name))\n',
				replacement: '\t!(base.relationKind === "relation" && false)\n',
				why: "A text whose relation declares its digest reads as undigested: the child is read per key, where derived whole it seeks the text's digest for every parent at once, the binding owing it wherever the text is bound by equality."
			},
			{
				file: "packages/engine/src/ir/unit-bound.ts",
				original: "\t\t\t\t\t\tfixed: new Set([...constant, ...equated.map((b) => b.column)])\n",
				replacement: "\t\t\t\t\t\tfixed: new Set(constant)\n",
				why: "A text bound to a keyed match's text reads as bound by no equality: the child is derived whole, its relation joined to S at the text alone, and the lookup of the text is refused."
			}
		]
	})
