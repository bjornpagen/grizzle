# Verdicts: dup-literals
Status: stop | Cost: $1.01

Checked against origin/main 9074d9de (Neon read 88111d2d). A probe ran the main tree's engine sources, exported with git archive to ~/.cache/grizzle/N-NEON-R3-tmp/batch-pubsearch/dup-literals/tree/packages/engine/probe3.ts.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---|---|---|---|
| 1 | In-band "~" tagging in LiteralDesc collides with plain text | DISPROVED | core/canonical.ts::taggedValueOf reads only an object that carries the canonicalTag method, never a string. isDecimalLike requires that object too. VectorText (ir/carriers.ts:275) is a Canonicalizable class, not a string. In canonical JSON a plain string that starts with "~" has its "~" doubled (escapeString), and the decoder's #string undoes it. Probe: bareLiteralKind("~m:100") and bareLiteralKind("~d:42") both give "text"; untypedLiteral("~m:100") at text gives the text "~m:100"; untypedLiteral(Float32Array) is an object, which irLiteral at text refuses ("a string"), and its bareLiteralKind is undefined. The leftover wrapper objects ({float}, {sha256}, {handles}, {range}) are documented in ir/desc.ts LiteralDesc ("wrapped so that no literal is mistaken for a record"). | Drop |
| 2a | HostCast and foldCast disagree on float overflow and underflow | DISPROVED | They are two semantics on purpose. HostCast backs grizzle's casts, which castOverloads registers as ieee("round") (registry.ts:2322, 2339 and the exactInteger casts). The Totality JSDoc defines that as IEEE: overflow is ±Infinity and underflow the rounded subnormal or zero. In SQL the cast is rendered guarded, so PostgreSQL never raises (lower/conservative/expr/total.ts ieeeForm, then ieeeCastForm). foldCast's one caller is sql/bind.ts castFolded, which folds a native `::type` cast in an emitted AST the way PostgreSQL's planner does, and that cast raises 22003. foldCast's NaN pass is documented: apply_typmod_special passes NaN. | Drop |
| 2b | textCast re-resolves its lexical target on every evaluation | PROVED | cast.ts::parseText calls lexicalTargetOf(to) once per value, allocating each time. evaluate.ts::castOperand stages `base = baseOf(to)` once and then calls host.convert(text, base) on every value. A cast with no lexical form is refused per value ("lexical") rather than at staging. | Land |
| 3a | storedAdmission and admittedLiteral re-parse a literal after its proof | OPEN | storedAdmission (scalar/literal.ts) runs literalDescFor, then assigned, then irLiteral, and returns the LiteralDesc, dropping the TypedLiteral. admittedLiteral (compute/literal.ts) runs literalOf again on an AdmittedClosedRelation cell and defects if that fails. The Description holds LiteralDesc because it is the serializable form. See the options in verdicts.json. | Owner decision |
| 3b | untypedLiteral diverges from hostLiteral | PROVED | Probe: Object.is(untypedLiteral(-0), -0) is true, so -0 is carried as a bare number. Canonical JSON writes it as 0 ("-0 writes as 0"), where hostLiteral wraps it as {float:"-0"} for exactly that reason. So the Description text of a -0 operand equals that of 0, and its decode reads 0. `{start:1,end:2,extra:3}` is read as {range:{start:1,end:2}}, dropping the extra key (round 2 repr-schema-model split-b #8 noted this as "true but minor"; it was never landed); hostLiteral refuses that input. There is no hostRead, so a throwing getter on a plain record escapes as a raw throw. sha256, set and date-range literals are refused. And hostLiteral's tsvector arm returns the fault "textType", whose message is "a string", where no literal of any host kind exists. | Land |
| 3c | literalAt.compared leaves oppositeLiteralProblem's overflow and infinity faults unreachable | PROVED | Probe at numeric(5,1): literalAt.compared on 99999.9 and on 9999.96 gives {kind:"host", what:"a value that fits numeric(5,1) once rounded to its scale"}, and on Infinity gives host "a finite value…". oppositeLiteralProblem gives "digits" for the first two and "outside" for Infinity. Only 1.25 reaches "outside" (digits). analysis/theory/laws.ts selector also computes the problem only when irLiteral succeeded. typing.ts operand calls asWritten before this.literal, so a comparison does reach these faults. The same compared literal is therefore refused as the structured literalOutside in one place and as rounding prose, the wrong semantics for a comparison, in the other two. The accepted sets agree. | Land |
| 4 | literalEquality compares exactMoney, sha256, ranges, vectors and floats by === | DISPROVED | Its two callers (program/records.ts headColumn through distinctLiterals, runtime/read/record.ts constantOf) read a ConstantColumn. The only builder of one is query/build/terms.ts literalTerm through constantColumn, and literalType gives it one of six conversions: text, int4, int8, bool, numeric or money. unionColumn keeps the conversion of the constant columns it merges. None of the carriers the finding names reaches it. The type is wider than the domain; that is landed as 7a. | Drop |
| 5 | numeric(p,0) is split across "numeric" and "exactInteger", breaking the hostOfLiteral/literalOfHost round trip | DISPROVED | The split is designed and documented. The values/identity.ts CarrierSpec JSDoc says an integer numeric's spec is the exact integer's and its host value a bigint, while the evaluator computes with a Numeric (evaluatedValue/heldValue convert between them). Both literalOfHost callers (lower/conservative/expr/share.ts #constant, physical/ddl/expr.ts foldedConstant) pass evaluator values, which are Numeric for numeric(p,0). No caller composes hostOfLiteral at a spec carrier with literalOfHost. | Drop |
| 6a | A variant's money attribute is decoded from cash_out text | DISPROVED | scalar/registry.ts::isArmFieldType refuses money and exactMoney (also variant, bytes, tsvector and vector), so no arm holds money. | Drop |
| 6b | A variant arm's field spec is the full CarrierSpec, so attributeConversion carries a defect arm | PROVED | scalar/values/identity.ts::VariantFieldSpec.spec is CarrierSpec. convert.ts::attributeConversion has `case "bytes": defect(...)` and passes the other forbidden carriers (money, exactMoney, tsvector, vector, variant) on to textConversion. isArmFieldType decides the subset as a boolean, and the type throws that away. | Land |
| 7a | literalsField is half-built: 19 of 21 carriers throw | PROVED (narrowed) | Only six conversions can reach it (see #4). Of its 19 unsupported arms, 15 (int2, float4, float8, uuid, date, inet, cidr, sha256, tsvector, the ranges, exactInteger, exactMoney and vector) are unreachable, which a wider type admits. literalEquality's ternary over the 21-carrier CellConversion is the same width problem. | Land |
| 7b | A union of int4, int8, numeric or money head literals is refused as unsupported | OPEN | Reachable: two arms that write 1 and 2 at one key reach literalsField's int4 arm, which throws unsupported. See the options in verdicts.json. | Owner decision |
| 7c | The two-or-more literal precondition is unexpressed, so a one-value bool widens | DISPROVED | Fixed at 7da7ffb8 (round 2 repr-schema-model #b12): headColumn deduplicates by distinctLiterals, and a single value is a head literal stored nowhere. | Drop |
| 8 | LiteralValue admits {kind:"null"} for one variant-lowering site | PROVED | core/literal.ts::LiteralValue's JSDoc says "No literal is NULL", yet its last arm is null. The only producer is lower/conservative/expr/variant.ts (an inactive arm's attributes in a composite). Every consumer must still handle it: physical/ddl/expr.ts refuses it at runtime as MalformedDescription ("an array literal's element is never NULL"); physical/ddl/row-functions.ts, physical/planned/graph.ts, sql/bind.ts (two switches) and sql/print.ts each carry a null arm; and core/certificate.ts KeySource `constant` can hold one. | Land |
| 9 | physical/ddl/literal.ts re-parses grizzle's own pack text, with fallbacks | PROVED (in part) | keyAt::valuesOf re-parses each planned pack's printed text (heldElements, then elementsOf of pack.text) and falls back to `?? []` and `payloads?.[i] ?? 0n`. keyCodesAt does `counts[b.count]?.get(owner) ?? 0n` and `bases.get(owner) ?? 0n`. physical/ddl/constants.ts ownerFunction writes a value at every owner of the product, so those fallbacks only hide a broken invariant of grizzle's own installation. The "non-exhaustive payloads" consequence is wrong: Payloads (sql/constants.ts) has only "one", every payload being code 0, and "codes", so 0n is right for "one". The endsWith check of the function name reads foreign migration text and is minor. | Land |
| 10 | conversionSpecs fabricates dummy CarrierSpecs | DISPROVED | Each entry is the real spec of its carrier's plain type: numeric of no typmod within numericOwnBound is numeric's own type (CarrierSpec JSDoc), a range of no width is a range, and an exactInteger of no typmod is the computed exact integer. Its one caller, runtime/read/text.ts columnText, uses it through codec/scalar.ts specText, which is parseValue plus canonicalText. That is an admission and the value's one text, not decoding, so a DecodeSpec split would delete none of it. | Drop |
| 11 | TypeRef's `kind: "builtin"` holds three shapes, two with dummy precision/scale | PROVED | core/literal.ts::TypeRef: the plain arm's name ranges over BuiltinTypeName, "numeric" included, with `precision: undefined, scale: undefined`; the numeric-typmod arm shares the name "numeric"; and the bit arm carries `precision: undefined, scale: undefined` beside its length, with "bit" missing from builtinTypeNames. Readers pull the arms apart with negative tests: physical/derived/definition.ts:99 `column.precision === undefined && column.name !== "bit"`, sql/print.ts:1060 `type.name === "bit" \|\| type.precision !== undefined`, and sql/build.ts:103 and :265, sql/carriers.ts:72 and :82, and sql/bind.ts foldTargetOf, each on `name === "bit"` or on precision. | Land |
| 12 | PackReader's nested optionals, and lost owner provenance | PROVED | physical/ddl/literal.ts::namedConstants maps a dependent key's bases and counts functions to `relation: undefined` while it iterates the very relation `r` that owns them. An edit to an owner pack is therefore reported with no relation: cli/files-check.ts readerText prints neither a relation nor a key, maybe nothing at all. PackReader's `{relation \| undefined; differs: {cell; key \| undefined} \| undefined}` also admits a key with no relation (readerOf never builds one), and readerOrder sorts by nested undefined ternaries. | Land |

## 2b. textCast's lexical target is staged once

**Evidence.** cast.ts parseText calls `lexicalTargetOf(to)` on every value. evaluate.ts castOperand's text arm returns `(v) => host.convert(hostOf("text", v), base)`.

**Fix.** Delete parseText and the `to` parameter of HostCast's text arm. castOperand's text arm resolves `lexicalTargetOf(baseOf(to))` once, refuses a target with no form at staging, and returns `(v) => parseBy(target, hostOf("text", v))`.

**Files.** packages/engine/src/scalar/compute/cast.ts, packages/engine/src/scalar/compute/evaluate.ts.

## 3b. One host reader of an untyped literal

**Evidence.** Probe output: `untyped -0: true` (the bare number), `untyped range extra: {"range":{"start":1,"end":2}}`. untypedLiteral reads `value.start` and `value.end` without hostRead. scalar/literal.ts hostLiteral returns `Result.err("textType")` for tsvector.

**Fix.** untypedLiteral becomes the host-kind dispatch over the one host reader that scalar/literal.ts already has. It runs under hostRead, wraps -0 as {float:"-0"}, refuses a range with other keys (`keys.length !== 2`, as hostLiteral does), and reads digests, sets and date ranges as hostLiteral does. Delete numberLiteral and the inline range reading. The tsvector arm gets its own no-literal fault, as bytea has byteaLiteral.

**Files.** packages/engine/src/schema/literal.ts, packages/engine/src/scalar/literal.ts, packages/engine/src/core/errors.ts, packages/engine/src/scalar/values/fault.ts.

## 3c. A compared literal is judged as written in one pass

**Evidence.** Probe lines `99999.9 compared: {"ok":false,"error":{"kind":"host",…"once rounded to its scale"}}` and `inf compared: … host …`, against `opposite: … digits` and `… outside`.

**Fix.** literalOf takes the LiteralMeeting. `compared` parses a numeric with parseNumeric and a real with parseReal, returning the LiteralOutside fault directly; `stored` uses normalizeNumeric and toReal. That deletes oppositeLiteralProblem's re-parse and asWritten, laws.ts selector's two-step judgment and typing.ts's separate asWritten call. Every compared literal then has one refusal, literalOutside.

**Files.** packages/engine/src/scalar/compute/literal.ts, packages/engine/src/scalar/compute/typing.ts, packages/engine/src/analysis/theory/laws.ts, packages/engine/src/scalar/compute/evaluate.ts.

## 6b. Arm field specs typed to the arm carriers

**Evidence.** `case "bytes": defect("no variant arm holds bytea")` in convert.ts attributeConversion, and VariantFieldSpec.spec typed CarrierSpec.

**Fix.** One `as const` roster of arm carriers. isArmFieldType reads it, and VariantFieldSpec.spec becomes `Extract<CarrierSpec, {carrier: ArmCarrier}>`. attributeConversion switches over arm carriers only, with no defect arm.

**Files.** packages/engine/src/scalar/registry.ts, packages/engine/src/scalar/values/identity.ts, packages/engine/src/scalar/values/convert.ts, packages/engine/src/codec/scalar.ts.

## 7a. A head literal's conversion is one of the head carriers

**Evidence.** query/build/terms.ts literalType is the sole source of a ConstantColumn's conversion: text, int4, int8, bool, numeric or money.

**Fix.** ConstantColumn.conversion becomes `HeadConversion = {carrier: "text" | "int4" | "int8" | "bool" | "numeric" | "money"}`. literalEquality becomes a record over it (money's and numeric's `equals`, `===` for the rest), and literalsField switches over it. Delete the 15 unreachable arms and the ternary.

**Files.** packages/engine/src/core/decoder.ts, packages/engine/src/query/build/terms.ts, packages/engine/src/scalar/values/convert.ts, packages/engine/src/schema/literals.ts.

## 8. No NULL literal

**Evidence.** See the table. The only producer is variant.ts:204 and :208.

**Fix.** Delete LiteralValue's null arm. A composite's item becomes `Expr | {kind: "absent"; type: TypeRef}`, an attribute outside the tagged arm that only the composite node holds and the printer prints `NULL::type`. Delete the null arms in physical/ddl/expr.ts (including its runtime refusal), row-functions.ts, planned/graph.ts and sql/bind.ts, and the print.ts literal arm. KeySource `constant` can then hold no NULL.

**Files.** packages/engine/src/core/literal.ts, packages/engine/src/sql/ast.ts, packages/engine/src/sql/print.ts, packages/engine/src/sql/transform.ts, packages/engine/src/sql/bind.ts, packages/engine/src/lower/conservative/expr/variant.ts, packages/engine/src/physical/ddl/expr.ts, packages/engine/src/physical/ddl/row-functions.ts, packages/engine/src/physical/planned/graph.ts.

## 9. Planned packs read as structure

**Evidence.** See the table.

**Fix.** The installation's PackConstant carries its elements, the bigint list writePack prints, beside its text, so keyAt reads planned packs from them and never re-parses grizzle's own text. The pack lookups become `defined(...)`; `?? []`, `?? 0n` and `counts[...]?.` are deleted. valuesOf switches on payloads.kind ("one" gives 0n, "codes" gives its function's elements).

**Files.** packages/engine/src/sql/ast.ts, packages/engine/src/sql/print.ts, packages/engine/src/physical/ddl/literal.ts.

## 11. TypeRef's arms carry only their own fields

**Evidence.** See the table.

**Fix.** Split TypeRef into `{kind: "builtin"; name: Exclude<BuiltinTypeName, "numeric">; array}`, `{kind: "numeric"; typmod: {precision; scale} | undefined; array}`, `{kind: "bit"; length}` and the named arm. Delete the dummy `precision: undefined, scale: undefined` fields. The negative tests in definition.ts:99, print.ts:1060, build.ts, carriers.ts and bind.ts foldTargetOf become switches on kind. This is a format change if TypeRef reaches a snapshot (migration bankruptcy applies).

**Files.** packages/engine/src/core/literal.ts, packages/engine/src/sql/build.ts, packages/engine/src/sql/print.ts, packages/engine/src/sql/carriers.ts, packages/engine/src/sql/bind.ts, packages/engine/src/physical/derived/definition.ts, and the other TypeRef constructors and readers under packages/engine/src/sql and packages/engine/src/physical.

## 12. A pack reader names what reads it

**Evidence.** namedConstants: `...owners.map((functions) => ({ functions, relation: undefined }))`. readerText prints nothing for such a reader.

**Fix.** NamedConstant and PackReader become a union. `relation`: relation name, plus `differs: {cell; key} | undefined`. `owner`: owning relation name, role "bases" or "count" with the count's index, plus `differs: {cell} | undefined`. `unplanned`: `differs: {cell} | undefined`. namedConstants keeps the owner's relation, readerOrder orders by kind and then name, and readerText renders each arm.

**Files.** packages/engine/src/physical/ddl/literal.ts, packages/engine/src/plan/migration.ts, packages/grizzle/src/cli/files-check.ts.
