||| The generated codecs: the function half of a generated module (docs/generated-module.md "Codecs"), printed as
||| TypeScript expressions from the wire layouts Grizzle.Emit.Contract states.
|||
||| Every codec is straight-line: a decoder is one object literal of runtime wire readers over a row's cells, an encoder
||| one call of the runtime's encode kit whose checks (NFC, byte bounds, the input's byte budget) refuse with the
||| member's path before any I/O. No codec checks a pattern or a value domain (PostgreSQL's domain CHECK does), keeps
||| state, or holds a DFA table. Each wire type has exactly one TypeScript type (`wireType`), one cell reader
||| (`readCell`), one parameter writer (`writeParam`) and one tag (`fixedOf`, Grizzle.Emit.Runtime) shared by keys, claims and JSON, so the
||| declarations (Emit.Dts), the values (Emit.Js) and the endpoints (Emit.Http) cannot disagree on a member.
module Grizzle.Emit.Codecs

import Data.List
import Data.List1
import Data.String
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Ast
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Ast
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Ast
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.TypeSpelling
import Grizzle.Desc.Ast
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Refusal
import Data.Vect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Emit.Contract
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Fin
import Decidable.Equality
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Emit.Contract
import Grizzle.Program
import public Grizzle.Sql.PlPgSql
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
import Grizzle.Json
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Names

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A name with its first letter upper-cased (`titles` -> `Titles`).
export
capitalized : String -> String
capitalized s = case unpack s of
  [] => ""
  (c :: cs) => pack (toUpper c :: cs)

||| A codec's parameter: `r` a row, `rows` every row, `e` an element, `a` a sum arm, `c` the kit, `i` an input,
||| `p` a payload, `k` claims. Fixed identifiers (`tsIdent` is total and leaves a valid identifier unchanged).
public export
param : String -> TsName
param = tsIdent

public export
local : String -> TsExpr
local s = EName (param s)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Which of a program's types a name derives: its input's or its row's.
public export
data ProgramPart = PartInput | PartRow

||| A TypeScript declaration a module derives from declared names, a closed set: a program's input and row types (by
||| its export name), a role's claims type (by its login's export name and the role's name), a pattern refinement
||| type's guard (by its name).
public export
data DerivedName : Type where
  ProgramType  : (program : String) -> ProgramPart -> DerivedName
  RoleClaims   : (login, role : String) -> DerivedName
  DomainGuard  : (domain : String) -> DerivedName

||| A derived name's spelling: its declared names verbatim, each followed by `$`, then its kind's tag
||| (`titles$Input`, `web$author$Claims`, `ItemId$Guard`). Injective: a declared name holds no `$` (the checker's
||| naming rule), so the `$`s split a spelling back into its names and its tag, and the tags are distinct; no case is
||| folded; and no declared name, which holds no `$`, spells a derived one.
public export
derivedText : DerivedName -> String
derivedText (ProgramType p PartInput) = p ++ "$Input"
derivedText (ProgramType p PartRow) = p ++ "$Row"
derivedText (RoleClaims l r) = l ++ "$" ++ r ++ "$Claims"
derivedText (DomainGuard d) = d ++ "$Guard"

export
derivedName : DerivedName -> TsName
derivedName d = tsIdent (derivedText d)

||| A codec's fixed parameters, a closed set, each spelled once: `a` a sum arm, `d` an error's DETAIL, `e` an element,
||| `f` a composite's fields, `i` an input, `j` a JSON body, `k` claims, `o` an output, `p` a payload, `q` an element's
||| path, `r` a row, `rows` every row, `t` a key's text, `v` a value, `l` a nested read's level, `levels` a snapshot's levels
||| by body, `n` a row's position in
||| it, `documents` a load's documents (`c`, the kit, is TsAst's `EKitArrow`'s alone).
public export
data CodecParam = PArm | PDetail | PElem | PFields | PInput | PJson | PClaims | POut | PPayload | PPath | PRow
                | PRows | PText | PValue | PLevel | PIndex | PLevels | PDocuments

||| A parameter's name, each a name by its literal's proof.
public export
param : CodecParam -> TsName
param PArm     = tsNameLit "a"
param PDetail  = tsNameLit "d"
param PElem    = tsNameLit "e"
param PFields  = tsNameLit "f"
param PInput   = tsNameLit "i"
param PJson    = tsNameLit "j"
param PClaims  = tsNameLit "k"
param POut     = tsNameLit "o"
param PPayload = tsNameLit "p"
param PPath    = tsNameLit "q"
param PRow     = tsNameLit "r"
param PRows    = tsNameLit "rows"
param PText    = tsNameLit "t"
param PValue   = tsNameLit "v"
param PLevel   = tsNameLit "l"
param PIndex   = tsNameLit "n"
param PLevels  = tsNameLit "levels"
param PDocuments = tsNameLit "documents"

||| A parameter its arrow never reads: `_x`, which `noUnusedParameters` admits.
export
unread : CodecParam -> TsName
unread PArm     = tsNameLit "_a"
unread PDetail  = tsNameLit "_d"
unread PElem    = tsNameLit "_e"
unread PFields  = tsNameLit "_f"
unread PInput   = tsNameLit "_i"
unread PJson    = tsNameLit "_j"
unread PClaims  = tsNameLit "_k"
unread POut     = tsNameLit "_o"
unread PPayload = tsNameLit "_p"
unread PPath    = tsNameLit "_q"
unread PRow     = tsNameLit "_r"
unread PRows    = tsNameLit "_rows"
unread PText    = tsNameLit "_t"
unread PValue   = tsNameLit "_v"
unread PLevel   = tsNameLit "_l"
unread PIndex   = tsNameLit "_n"
unread PLevels  = tsNameLit "_levels"
unread PDocuments = tsNameLit "_documents"

public export
local : CodecParam -> TsExpr
local p = EName (param p)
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

||| A generated export's value: `R.frozen(e)`, the runtime's deep freeze typed as the identity, so the value's object
||| literal keeps its contextual type (an arrow's parameters are typed by the export's declared type; `Object.freeze`
||| would type them `any` and widen literal members).
public export
frozen : TsExpr -> TsExpr
frozen e = ERun Frozen [e]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
strings : List String -> TsExpr
strings ss = EArray (map EString ss)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A path's keys as the array of texts a refusal carries (`["a", "b"]`).
public export
keyStrings : List PropKey -> TsExpr
keyStrings ks = EArray (map (EString . keyText) ks)

||| A sum cell's slots (Logical.SumCell): its arms with fields, in order, by tag.
sumSlots : List (PropKey, List (PropKey, Wire)) -> TsExpr
sumSlots arms = keyStrings (map fst (filter (\(_, fs) => not (isNil fs)) arms))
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

public export
natExpr : Nat -> TsExpr
natExpr n = EInteger (natToInteger n)

public export
bits64Expr : Bits64 -> TsExpr
bits64Expr b = EInteger (cast b)

||| The expression an input path names under `root` (`i.a.b`).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
pathOf : TsExpr -> List String -> TsExpr
=======
pathOf : TsExpr -> List PropKey -> TsExpr
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
pathOf : TsExpr -> List PropKey -> TsExpr
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
pathOf : TsExpr -> List PropKey -> TsExpr
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
pathOf : TsExpr -> List PropKey -> TsExpr
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
pathOf = foldl EProp

-- ---------------------------------------------------------------------------------------------------------------
-- Types: one TypeScript type per wire type

||| A scalar's TypeScript type: exact integers `bigint`, numerics their canonical decimal text, digests their 32 bytes,
||| transaction-time timestamps `bigint` epoch microseconds, dates `number` epoch days, bytes `Uint8Array`; network
||| addresses and money their PostgreSQL text.
export
scalarType : WireScalar -> TsType
scalarType WBool      = TBoolean
scalarType WInt2      = TNumber
scalarType WInt4      = TNumber
scalarType WInt8      = TBigint
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
scalarType WNatural   = TBigint
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
scalarType WNatural   = TBigint
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
scalarType WNatural   = TBigint
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
scalarType WNatural   = TBigint
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
scalarType WFloat4    = TNumber
scalarType WFloat8    = TNumber
scalarType (WNumeric NumericIntegral) = TBigint
scalarType (WNumeric _) = TString
scalarType WTimestamp = TBigint
scalarType WDate      = TNumber
scalarType WUuid      = TString
scalarType WInet      = TString
scalarType WCidr      = TString
scalarType WMoney     = TString
scalarType WSha256    = TBytes

||| A domain's TypeScript type: its alias by name (Emit.Dts declares `export type <Name> = R.Pattern<"...">` for a
||| pattern domain, its base type otherwise), so tsc evaluates each pattern once, wherever the domain is used.
export
domainType : DomainRef -> TsType
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
domainType d = TRef (tsIdent (name d)) []
=======
domainType d = TRef (tsIdent d.decl.name) []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
domainType d = TRef (tsIdent d.decl.name) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
domainType d = TRef (tsIdent d.decl.name) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
domainType d = TRef (tsIdent d.decl.name) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

mutual
  ||| The TypeScript type of a wire value. Composites and sums print inline here; Emit.Dts names the composites of
  ||| a program's input and output (`<Prog>Input`, `<Prog>Row` and their members) and refers to them by name.
  export
  wireType : Wire -> TsType
  wireType (Scalar s)     = scalarType s
  wireType (Text _)       = TString
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  wireType (Bytea _)      = TBytes
  wireType (Domain d _)   = domainType d
  wireType (Record _ fs)  = TRecord (fieldTypes fs)
  wireType (Array w)      = TArray (wireType w)
  wireType (Sum (a ::: as)) = TUnion (armType a ::: armTypes as)

  export
  fieldTypes : List (String, Wire) -> List TsField
  fieldTypes [] = []
  fieldTypes ((k, w) :: fs) = MkTsField k (wireType w) :: fieldTypes fs

  armType : (String, List (String, Wire)) -> TsType
  armType (tag, fs) = TRecord (MkTsField "tag" (TLitString tag) :: fieldTypes fs)

  armTypes : List (String, List (String, Wire)) -> List TsType
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  wireType (Bytea _ _)    = TBytes
  wireType (Domain d _)   = domainType d
  wireType (Record fs)  = TRecord (fieldTypes fs)
  wireType (Array w)      = TArray (wireType w)
  wireType (Sum _ (a ::: as)) = TUnion (armType a ::: armTypes as)
  wireType (EnumCodes _ hs)  = TUnion (map (TLitString . keyText . snd) hs)

  export
  fieldTypes : List (PropKey, Wire) -> List TsField
  fieldTypes [] = []
  fieldTypes ((k, w) :: fs) = MkTsField k (wireType w) :: fieldTypes fs

  armType : (PropKey, List (PropKey, Wire)) -> TsType
  armType (tag, fs) = TRecord (MkTsField "tag" (TLitString (keyText tag)) :: fieldTypes fs)

  armTypes : List (PropKey, List (PropKey, Wire)) -> List TsType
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
  armTypes [] = []
  armTypes (a :: as) = armType a :: armTypes as

||| A scalar wire: a scalar, a text, bytes, or a refinement type over one. What a key member and a COPY column are by
||| type, so a composite, array or sum key or column cannot be stated.
public export
data ScalarWire : Type where
  ScalarOf  : WireScalar -> ScalarWire
  TextOf    : TextFacts -> ScalarWire
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ByteaOf   : (maxBytes : Bits64) -> ScalarWire
=======
  ByteaOf   : (maxBytes : Bits64) -> ByteContent -> ScalarWire
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ByteaOf   : (maxBytes : Bits64) -> ByteContent -> ScalarWire
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ByteaOf   : (maxBytes : Bits64) -> ByteContent -> ScalarWire
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ByteaOf   : (maxBytes : Bits64) -> ByteContent -> ScalarWire
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  DomainOf  : DomainRef -> ScalarWire -> ScalarWire

||| A scalar wire as the wire it is.
export
scalarWire : ScalarWire -> Wire
scalarWire (ScalarOf s)   = Scalar s
scalarWire (TextOf f)     = Text f
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
scalarWire (ByteaOf b)    = Bytea b
=======
scalarWire (ByteaOf b c)  = Bytea b c
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
scalarWire (ByteaOf b c)  = Bytea b c
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
scalarWire (ByteaOf b c)  = Bytea b c
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
scalarWire (ByteaOf b c)  = Bytea b c
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
scalarWire (DomainOf d w) = Domain d (scalarWire w)

||| A wire read as a scalar wire, or the kind it is instead (the adapter's one check, naming what it met).
public export
data ScalarRead : Type where
  IsScalar  : ScalarWire -> ScalarRead
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotScalar : (kind : String) -> ScalarRead
=======
  NotScalar : (kind : NonScalarWire) -> ScalarRead
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NotScalar : (kind : NonScalarWire) -> ScalarRead
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NotScalar : (kind : NonScalarWire) -> ScalarRead
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NotScalar : (kind : NonScalarWire) -> ScalarRead
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
readScalar : Wire -> ScalarRead
readScalar (Scalar s)   = IsScalar (ScalarOf s)
readScalar (Text f)     = IsScalar (TextOf f)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readScalar (Bytea b)    = IsScalar (ByteaOf b)
readScalar (Domain d w) = case readScalar w of
  IsScalar sw => IsScalar (DomainOf d sw)
  NotScalar k => NotScalar k
readScalar (Record _ _) = NotScalar "composite"
readScalar (Array _)    = NotScalar "array"
readScalar (Sum _)      = NotScalar "sum"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readScalar (Bytea b c)  = IsScalar (ByteaOf b c)
readScalar (Domain d w) = case readScalar w of
  IsScalar sw => IsScalar (DomainOf d sw)
  NotScalar k => NotScalar k
readScalar (Record _) = NotScalar WireComposite
readScalar (Array _)    = NotScalar WireArray
readScalar (Sum _ _)    = NotScalar WireSum
readScalar (EnumCodes _ _) = NotScalar WireEnumeration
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

||| A scalar's tag in every kit (Grizzle.Emit.Runtime): `c.int8`, `R.wire.int8`, `R.kit.keyPart.int8`, `R.json.of.int8`.
public export
fixedOf : WireScalar -> FixedTag
fixedOf WBool      = TagBool
fixedOf WInt2      = TagInt2
fixedOf WInt4      = TagInt4
fixedOf WInt8      = TagInt8
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
fixedOf WNatural   = TagNatural
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fixedOf WNatural   = TagNatural
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fixedOf WNatural   = TagNatural
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fixedOf WNatural   = TagNatural
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedOf WFloat4    = TagFloat4
fixedOf WFloat8    = TagFloat8
fixedOf (WNumeric NumericIntegral) = TagNumericIntegral
fixedOf (WNumeric _) = TagNumeric
fixedOf WTimestamp = TagTimestamp
fixedOf WDate      = TagDate
fixedOf WUuid      = TagUuid
fixedOf WInet      = TagInet
fixedOf WCidr      = TagCidr
fixedOf WMoney     = TagMoney
fixedOf WSha256    = TagSha256

||| A scalar wire's tag in every kit.
public export
readTagOf : ScalarWire -> ReadTag
readTagOf (ScalarOf s)   = Fixed (fixedOf s)
readTagOf (TextOf _)     = ReadText
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readTagOf (ByteaOf _)    = ReadBytea
readTagOf (DomainOf _ w) = readTagOf w

||| What kind of value a wire holds, by name (a refinement type its base's): two refinement types of one name are one
||| only when their kinds agree. It names no runtime member.
wireKind : Wire -> String
wireKind (Scalar s)   = fixedName (fixedOf s)
wireKind (Text _)     = "text"
wireKind (Bytea _)    = "bytea"
wireKind (Domain _ b) = wireKind b
wireKind (Record _ _) = "record"
wireKind (Array _)    = "array"
wireKind (Sum _)      = "sum"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readTagOf (ByteaOf _ _)  = ReadBytea
readTagOf (DomainOf _ w) = readTagOf w

||| An enumerated type's live handles by their codes' texts (`R.kit.handleOf`'s names): `{ "0": "a", "2": "c" }`.
export
handleNames : List1 (Nat, PropKey) -> TsExpr
handleNames hs = EObject (map (\(c, h) => (propKey (show c), EString (keyText h))) (forget hs))

||| An enumerated type's live codes by their handles (`c.handle`'s codes): `{ a: 0, c: 2 }`.
export
handleCodes : List1 (Nat, PropKey) -> TsExpr
handleCodes hs = EObject (map (\(c, h) => (h, natExpr c)) (forget hs))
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

-- ---------------------------------------------------------------------------------------------------------------
-- Decoders: a row's text cells to fixed-shape object literals

cellOf : TsExpr -> Nat -> TsExpr
cellOf row i = ERun KitAt [row, natExpr i]

||| A parameter that may go unread: an arrow over fields that may be none (a sum arm with no field, an empty heading) names its
||| parameter `_x` when it reads nothing, which `noUnusedParameters` admits.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
paramFor : List a -> String -> TsName
paramFor [] s = param ("_" ++ s)
paramFor _  s = param s
=======
paramFor : List a -> CodecParam -> TsName
paramFor [] p = unread p
paramFor _  p = param p
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
paramFor : List a -> CodecParam -> TsName
paramFor [] p = unread p
paramFor _  p = param p
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
paramFor : List a -> CodecParam -> TsName
paramFor [] p = unread p
paramFor _  p = param p
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
paramFor : List a -> CodecParam -> TsName
paramFor [] p = unread p
paramFor _  p = param p
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An arrow handed a kit over fields that may be none reads its kit only when there is a field.
public export
kitUseFor : List a -> KitUse
kitUseFor [] = IgnoresKit
kitUseFor _  = UsesKit

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A pattern refinement type's guard, declared once per module (Emit.Js `DLocal`): `is<Name>`.
export
guardName : DomainRef -> TsName
guardName d = tsIdent ("is" ++ capitalized (name d))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A pattern refinement type's guard, declared once per module (Emit.Js `DLocal`): `<Name>$Guard`.
export
guardName : DomainRef -> TsName
guardName d = derivedName (DomainGuard d.decl.name)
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

mutual
  ||| The value of one text cell: `R.wire.<reader>(cell)`; a pattern refinement type's text narrowed once by
  ||| `R.kit.narrow` and the module's guard for it (sound: the column is the domain, whose CHECK held when the row was
  ||| written); a refinement type without a pattern is its base's value; a composite parsed once (`R.kit.composite`) and
  ||| read into its fields by position; an array element-wise; a sum by its tag (`R.kit.sum`: field 0 the tag, the
  ||| arm's fields after it).
  export
  readCell : Wire -> TsExpr -> TsExpr
  readCell (Domain d w) cell = case pattern d of
    Pattern _ => ERun KitNarrow [readCell w cell, EName (guardName d)]
    NoPattern => readCell w cell
  readCell (Scalar s)       cell = ERun (WireRead (Fixed (fixedOf s))) [cell]
  readCell (Text _)         cell = ERun (WireRead ReadText) [cell]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  readCell (Bytea _)        cell = ERun (WireRead ReadBytea) [cell]
  readCell (Record _ fs)    cell =
    ERun KitComposite [cell, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))]
  readCell (Array w)        cell =
    ECall (EProp (ERun WireArray [cell]) "map") [EArrow [param "e"] (readCell w (local "e"))]
  readCell (Sum (a ::: as)) cell = ERun KitSum [cell, EObject (armReader a :: armReaders as)]

  ||| The members of `fields`, member n read from cell n of `row` (an expression of `Cells`).
  export
  readFields : List (String, Wire) -> TsExpr -> List (String, TsExpr)
  readFields fs row = go 0 fs
    where
      go : Nat -> List (String, Wire) -> List (String, TsExpr)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  readCell (Bytea _ _)      cell = ERun (WireRead ReadBytea) [cell]
  readCell (Record fs)    cell =
    ERun KitComposite [cell, EArrow [paramFor fs PFields] (EObject (readFields fs (local PFields)))]
  readCell (Array w)        cell =
    EMap (ERun WireArray [cell]) (EArrow [param PElem] (readCell w (local PElem)))
  readCell (Sum hs (a ::: as)) cell = ERun KitSum [cell, handleNames hs, sumSlots (a :: as), EObject (armReader a :: armReaders as)]
  readCell (EnumCodes _ hs)    cell = ERun KitHandleOf [cell, handleNames hs]

  ||| The members of `fields`, member n read from cell n of `row` (an expression of `Cells`).
  export
  readFields : List (PropKey, Wire) -> TsExpr -> List (PropKey, TsExpr)
  readFields fs row = go 0 fs
    where
      go : Nat -> List (PropKey, Wire) -> List (PropKey, TsExpr)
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
      go _ [] = []
      go i ((k, w) :: rest) = (k, readCell w (cellOf row i)) :: go (S i) rest

  ||| An arm's reader: the arm's fields, the sum's fields after its tag.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  armReader : (String, List (String, Wire)) -> (String, TsExpr)
  armReader (tag, fs) = (tag, EArrow [paramFor fs "a"] (EObject (("tag", EString tag) :: readFields fs (local "a"))))

  armReaders : List (String, List (String, Wire)) -> List (String, TsExpr)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  armReader : (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  armReader (tag, fs) = (tag, EArrow [paramFor fs PArm] (EObject (("tag", EString (keyText tag)) :: readFields fs (local PArm))))

  armReaders : List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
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
  armReaders [] = []
  armReaders (a :: as) = armReader a :: armReaders as

||| Where a result row's fields come from: one column per field, or one composite column holding them all (a write's
||| read-back, a load's apply result).
public export
data RowSource : Type where
  Columns   : RowSource
  OneRecord : RowSource

||| One row's decoder: `(r) => ({ ... })`, what `Page.decode` is.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rowDecoder : RowSource -> List (String, Wire) -> TsExpr
rowDecoder Columns   fs = EArrow [paramFor fs "r"] (EObject (readFields fs (local "r")))
rowDecoder OneRecord fs =
  EArrow [param "r"]
    (ERun KitComposite [cellOf (local "r") 0, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rowDecoder : RowSource -> List (PropKey, Wire) -> TsExpr
rowDecoder Columns   fs = EArrow [paramFor fs PRow] (EObject (readFields fs (local PRow)))
rowDecoder OneRecord fs =
  EArrow [param PRow]
    (ERun KitComposite [cellOf (local PRow) 0, EArrow [paramFor fs PFields] (EObject (readFields fs (local PFields)))])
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

||| A read's decoder over every row: `R.kit.one(rows, f)` (exactly one row, else a defect) or `rows.map(f)` (the
||| rows in result-key order, which the statement's ORDER BY fixed).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rowsDecoder : Cardinality -> RowSource -> List (String, Wire) -> TsExpr
rowsDecoder One  src fs = EArrow [param "rows"] (ERun KitOne [local "rows", rowDecoder src fs])
rowsDecoder Many src fs = EArrow [param "rows"] (ECall (EProp (local "rows") "map") [rowDecoder src fs])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rowsDecoder : Cardinality -> RowSource -> List (PropKey, Wire) -> TsExpr
rowsDecoder One  src fs = EArrow [param PRows] (ERun KitOne [local PRows, rowDecoder src fs])
rowsDecoder Many src fs = EArrow [param PRows] (EMap (local PRows) (rowDecoder src fs))
rowsDecoder AtLeastOne src fs = EArrow [param PRows] (ERun KitNonEmpty [local PRows, rowDecoder src fs])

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

-- ---------------------------------------------------------------------------------------------------------------
-- Encoders: an input to its parameters, checked before any I/O

||| Where a written value goes: a statement's own parameter (bytes bound in binary), or a field or element of a
||| composite or array literal (bytes as their `\\x` hex text, since a literal is text).
public export
data ValueSite : Type where
  AsParam   : ValueSite
  InLiteral : ValueSite

||| A refused member's path: known when the encoder is printed, or under an element whose index only the runtime
||| knows (`c.rows` and `c.array` hand their element writer its path, `q`, the outer path and the index).
public export
data MemberPath : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Static : List String -> MemberPath
  Under  : TsName -> List String -> MemberPath

public export
pathExpr : MemberPath -> TsExpr
pathExpr (Static p)  = strings p
pathExpr (Under q p) = case p of
  [] => EName q
  _  => ECall (EProp (EName q) "concat") [strings p]

child : MemberPath -> String -> MemberPath
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Static : List PropKey -> MemberPath
  Under  : TsName -> List PropKey -> MemberPath

public export
pathExpr : MemberPath -> TsExpr
pathExpr (Static p)  = keyStrings p
pathExpr (Under q p) = case p of
  [] => EName q
  _  => EConcat (EName q) (keyStrings p)

child : MemberPath -> PropKey -> MemberPath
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
child (Static p)  k = Static (p ++ [k])
child (Under q p) k = Under q (p ++ [k])

||| A scalar's check on any kit: a text by its byte bound and, unless the compiler proved it NFC-closed, NFC
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| (`c.text`; `c.textNfc` checks the bound alone), bytes by their bound (`c.bytea`), or a fixed scalar by its tag.
public export
data ScalarCall : Kit -> Type where
  Bounded     : Method k 3 -> Bits64 -> ScalarCall k
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (`c.text`; `c.textNfc` checks the bound alone), bytes by their bound and content, or a fixed scalar by its tag.
public export
data ScalarCall : Kit -> Type where
  Bounded     : Method k 3 -> Bits64 -> ScalarCall k
  BytesCall   : Bits64 -> ByteContent -> ScalarCall k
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
  ||| A numeric of a declared typmod: `c.numeric(value, precision, scale, path)`.
  NumericCall : (precision : Bits32) -> (scale : Int32) -> ScalarCall k
  FixedCall   : FixedTag -> ScalarCall k

public export
scalarCall : ScalarWire -> ScalarCall k
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
scalarCall (TextOf (MkTextFacts bytes CheckNfc))  = Bounded MText bytes
scalarCall (TextOf (MkTextFacts bytes ProvedNfc)) = Bounded MTextNfc bytes
scalarCall (ByteaOf bytes) = Bounded MBytea bytes
scalarCall (ScalarOf (WNumeric (NumericFixed p sc))) = NumericCall p sc
scalarCall (ScalarOf s)    = FixedCall (fixedOf s)
scalarCall (DomainOf _ w)  = scalarCall w

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
scalarCall (TextOf (MkTextFacts bytes CheckNfc _))  = Bounded MText bytes
scalarCall (TextOf (MkTextFacts bytes ProvedNfc _)) = Bounded MTextNfc bytes
scalarCall (ByteaOf bytes content) = BytesCall bytes content
scalarCall (ScalarOf (WNumeric (NumericFixed p sc _))) = NumericCall p sc
scalarCall (ScalarOf s)    = FixedCall (fixedOf s)
scalarCall (DomainOf _ w)  = scalarCall w

public export
byteCall : Method k 4 -> Bits64 -> ByteContent -> TsExpr -> MemberPath -> TsExpr
byteCall method bytes content v p = EKit method [v, bits64Expr bytes, EString (kind content), pathExpr p]
  where
    kind : ByteContent -> String
    kind ContentUtf8 = "utf8"
    kind ContentOpaque = "opaque"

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
||| A scalar's check and value on an encoder's or a JSON reader's kit, which check every fixed scalar
||| (`c.<tag>(value, path)`). Every byte counts toward the input's budget, which `R.kit.encode` and `R.json.decode` hold.
public export
writeScalar : (k : Kit) -> (0 _ : NotCopy k) -> ScalarWire -> TsExpr -> MemberPath -> TsExpr
writeScalar k nc w v p = case scalarCall {k} w of
  Bounded m bytes  => EKit m [v, bits64Expr bytes, pathExpr p]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  BytesCall b c    => byteCall (MBytea {k}) b c v p
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  BytesCall b c    => byteCall (MBytea {k}) b c v p
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  BytesCall b c    => byteCall (MBytea {k}) b c v p
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  BytesCall b c    => byteCall (MBytea {k}) b c v p
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NumericCall pr sc => EKit {k} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p]
  FixedCall t      => EKit (MScalar t (EveryScalar nc)) [v, pathExpr p]

||| A COPY column's check and binary form (`c.<tag>(value, path)` on CopyCheck), under the budget `R.kit.copy` holds; a
||| fixed scalar the runtime writes in no binary form is an ICE naming it (inet, cidr, money).
public export
copyScalar : ScalarWire -> TsExpr -> MemberPath -> Outcome TsExpr
copyScalar w v p = case scalarCall {k = CopyKit} w of
  Bounded m bytes  => Done (EKit m [v, bits64Expr bytes, pathExpr p])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NumericCall pr sc => Done (EKit {k = CopyKit} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p])
  FixedCall t      => case binaryWriter t of
    Writes b     => Done (EKit (MScalar t (Binary b)) [v, pathExpr p])
    NoBinaryOf n => Internal (MkIce ("Emit.Codecs: a COPY column of " ++ n ++ ", which the runtime writes in no binary form"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  BytesCall b c    => Done (byteCall (MBytea {k = CopyKit}) b c v p)
  NumericCall pr sc => Done (EKit {k = CopyKit} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p])
  FixedCall t      => case binaryWriter t of
    Writes b     => Done (EKit (MScalar t (Binary b)) [v, pathExpr p])
    NoBinary     => Internal (MkIce InEmitCodecs (Mistyping (NoBinaryForm (fixedSpelling t))))
  where
    -- The spelling of the type a fixed tag writes, for the ICE naming it.
    fixedSpelling : FixedTag -> TypeSpelling
    fixedSpelling TagBool = SpellBool
    fixedSpelling TagInt2 = SpellInt2
    fixedSpelling TagInt4 = SpellInt4
    fixedSpelling TagInt8 = SpellInt8
    fixedSpelling TagNatural = SpellNatural
    fixedSpelling TagFloat4 = SpellFloat4
    fixedSpelling TagFloat8 = SpellFloat8
    fixedSpelling TagNumeric = SpellNumeric NumericAny
    fixedSpelling TagNumericIntegral = SpellNumeric NumericIntegral
    fixedSpelling TagTimestamp = SpellTimestamp
    fixedSpelling TagDate = SpellDate
    fixedSpelling TagUuid = SpellUuid
    fixedSpelling TagInet = SpellInet
    fixedSpelling TagCidr = SpellCidr
    fixedSpelling TagMoney = SpellMoney
    fixedSpelling TagSha256 = SpellSha256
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

mutual
  ||| One member's check and parameter text on an encoder's kit: a scalar's (`writeScalar`), but bytes and a digest
  ||| inside a literal are their `\\x` text (`c.byteaText`, `c.sha256Text`). A composite is the literal of its fields'
  ||| texts, an array of its elements' (`c.array` hands each element its path), a sum of its tag and its arm's fields
  ||| (`c.sumOf` dispatches on the value's tag). Every refusal carries the member's path.
  public export
  writeParam : ValueSite -> Wire -> TsExpr -> MemberPath -> TsExpr
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  writeParam InLiteral (Bytea bytes)    v p = EKit MByteaText [v, bits64Expr bytes, pathExpr p]
  writeParam InLiteral (Scalar WSha256) v p = EKit MSha256Text [v, pathExpr p]
  writeParam _ (Text f)         v p = writeScalar EncodeKit EncodeNotCopy (TextOf f) v p
  writeParam AsParam (Bytea b)  v p = writeScalar EncodeKit EncodeNotCopy (ByteaOf b) v p
  writeParam _ (Scalar s)       v p = writeScalar EncodeKit EncodeNotCopy (ScalarOf s) v p
  writeParam pl (Domain _ w)    v p = writeParam pl w v p
  writeParam _ (Record _ fs)    v p = EKit MRecord [EArray (writeFields p fs v)]
  writeParam _ (Array w)        v p =
    EKit MArray
      [v, pathExpr p, EKitArrow [param "v"] UsesKit [param "q"] (writeParam InLiteral w (local "v") (Under (param "q") []))]
  writeParam _ (Sum (a ::: as)) v p = EKit MSumOf [v, EObject (armWriter p a :: armWriters p as)]

  ||| A composite's fields, each in a literal, its path the composite's and the field's name.
  public export
  writeFields : MemberPath -> List (String, Wire) -> TsExpr -> List TsExpr
  writeFields _ [] _ = []
  writeFields p ((k, w) :: fs) v = writeParam InLiteral w (EProp v k) (child p k) :: writeFields p fs v

  armWriter : MemberPath -> (String, List (String, Wire)) -> (String, TsExpr)
  armWriter p (tag, fs) = (tag, EKitArrow [paramFor fs "a"] (kitUseFor fs) [] (EArray (writeFields p fs (local "a"))))

  armWriters : MemberPath -> List (String, List (String, Wire)) -> List (String, TsExpr)
  armWriters _ [] = []
  armWriters p (a :: as) = armWriter p a :: armWriters p as

||| Where a prepared statement's input members live: the call's input itself, or a page call's `input` member.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  writeParam InLiteral (Bytea b c)      v p = byteCall MByteaText b c v p
  writeParam InLiteral (Scalar WSha256) v p = EKit MSha256Text [v, pathExpr p]
  writeParam _ (Text f)         v p = writeScalar EncodeKit EncodeNotCopy (TextOf f) v p
  writeParam AsParam (Bytea b c) v p = writeScalar EncodeKit EncodeNotCopy (ByteaOf b c) v p
  writeParam _ (Scalar s)       v p = writeScalar EncodeKit EncodeNotCopy (ScalarOf s) v p
  writeParam pl (Domain _ w)    v p = writeParam pl w v p
  writeParam _ (Record fs)    v p = EKit MRecord [EArray (writeFields p fs v)]
  writeParam _ (Array w)        v p =
    EKit MArray
      [v, pathExpr p, EKitArrow [param PValue] UsesKit [param PPath] (writeParam InLiteral w (local PValue) (Under (param PPath) []))]
  writeParam _ (Sum hs (a ::: as)) v p = EKit MSumOf [v, handleCodes hs, sumSlots (a :: as), EObject (armWriter p a :: armWriters p as)]
  writeParam _ (EnumCodes _ hs)    v p = EKit {k = EncodeKit} MHandle [v, handleCodes hs, pathExpr p]

  ||| A composite's fields, each in a literal, its path the composite's and the field's name.
  public export
  writeFields : MemberPath -> List (PropKey, Wire) -> TsExpr -> List TsExpr
  writeFields _ [] _ = []
  writeFields p ((k, w) :: fs) v = writeParam InLiteral w (EProp v k) (child p k) :: writeFields p fs v

  armWriter : MemberPath -> (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  armWriter p (tag, fs) = (tag, EKitArrow [paramFor fs PArm] (kitUseFor fs) [] (EArray (writeFields p fs (local PArm))))

  armWriters : MemberPath -> List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
  armWriters _ [] = []
  armWriters p (a :: as) = armWriter p a :: armWriters p as

||| Where a prepared statement's input members live: the call's input itself, a page call's `input` member, or a nested
||| read's child statement's `input` member (beside its `parents`, its parent level's rows).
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
public export
data InputRoot : Type where
  WholeInput   : InputRoot
  PageInput    : InputRoot
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

rootExpr : InputRoot -> TsExpr
rootExpr WholeInput   = local "i"
rootExpr PageInput    = EProp (local "i") "input"

||| One `$n`, indexed by where the statement's input lives, so a page's own parameter cannot be stated in another
||| statement: an input member; a relation input as one composite-array text; a page's size + 1, part k of its cursor
||| or its start position.
public export
data RootParam : InputRoot -> Type where
  Member       : (path : List String) -> Wire -> RootParam root
  Rows         : (path : List String) -> (compositeType : String) -> List (String, Wire) -> RootParam root
  LimitPlusOne : RootParam PageInput
  CursorPart   : Nat -> RootParam PageInput
  PositionFrom : Int64 -> RootParam PageInput

||| A Contract parameter under a root, or the reason it cannot stand there (the adapter's ICE).
public export
data ParamRead : InputRoot -> Type where
  ParamIs  : RootParam root -> ParamRead root
  Misplaced : (what : String) -> ParamRead root

export
readParam : (root : InputRoot) -> ParamSource -> ParamRead root
readParam _ (FromField p w)   = ParamIs (Member p w)
readParam _ (FromRows p t fs) = ParamIs (Rows p t fs)
readParam PageInput (FromPage LimitPlusOne)       = ParamIs LimitPlusOne
readParam PageInput (FromPage (CursorPart k _))   = ParamIs (CursorPart k)
readParam PageInput (FromPage (PositionFrom f))   = ParamIs (PositionFrom f)
readParam _ (FromPage _)     = Misplaced "a page's own parameter outside a page statement"

||| One `$n`'s writer (`c.rows`: the server resolves its type from the function's signature; `c.limit`, `c.after`,
||| `c.position`).
export
paramExpr : {root : InputRoot} -> RootParam root -> TsExpr
paramExpr (Member p w) = writeParam AsParam w (pathOf (rootExpr root) p) (Static p)
paramExpr (Rows p _ fs) =
  EKit MRows
    [ pathOf (rootExpr root) p, strings p
    , EKitArrow [paramFor fs "e"] (kitUseFor fs) [paramFor fs "q"] (EArray (writeFields (Under (param "q") []) fs (local "e"))) ]
paramExpr LimitPlusOne     = EKit MLimit [EProp (local "i") "size"]
paramExpr (CursorPart k)   = EKit MAfter [EProp (local "i") "from", natExpr k]
paramExpr (PositionFrom f) = EKit MPosition [EProp (local "i") "from", EBigint (cast f)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ChildInput   : InputRoot

rootExpr : InputRoot -> TsExpr
rootExpr WholeInput   = local PInput
rootExpr PageInput    = EProp (local PInput) "input"
rootExpr ChildInput   = EProp (local PInput) "input"

||| One member of a program's input: a field of its wire, or a relation input (its fields, in its heading's order), which a
||| statement binds as one array a field (`c.columns`, the statement unnesting them together) and a load streams by COPY.
||| A program states each member once; every statement parameter that reads one names it by its position
||| (`FromInput`), so no parameter can restate a member's path or wire differently.
public export
data InputMember = FieldInput PropKey Wire | RowsInput PropKey (List (PropKey, Wire))

export
memberName : InputMember -> PropKey
memberName (FieldInput n _) = n
memberName (RowsInput n _) = n

||| A member's wire as the input's type states it: a relation input is an array of its rows.
export
memberWire : InputMember -> Wire
memberWire (FieldInput _ w) = w
memberWire (RowsInput _ fs) = Array (Record fs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| How many `$n` a member binds: a field one, a relation input one a field.
export
memberWidth : InputMember -> Nat
memberWidth (FieldInput _ _) = 1
memberWidth (RowsInput _ fs) = length fs
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How many `$n` a member binds: one, a field or a relation input (one array of its row type, ROW-ABI).
export
memberWidth : InputMember -> Nat
memberWidth (FieldInput _ _) = 1
memberWidth (RowsInput _ _) = 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Each member's width, by position.
export
widthsOf : (ms : List InputMember) -> Vect (length ms) Nat
widthsOf [] = []
widthsOf (m :: ms) = memberWidth m :: widthsOf ms

||| An input's members as `(name, wire)`, in order (the `<Prog>Input` type's fields).
export
inputFields : List InputMember -> List (PropKey, Wire)
inputFields = map (\m => (memberName m, memberWire m))

||| One `$n`, indexed by the program's input length `k` and by where the statement's input lives, so a page's own
||| parameter cannot be stated in another statement: input member `i` (by position, the member itself the one source of
||| its path and wire); a page's size + 1, part k of its cursor or its start position.
public export
data RootParam : Nat -> InputRoot -> Type where
  FromInput    : Fin k -> RootParam k root
  LimitPlusOne : RootParam k PageInput
  CursorPart   : Nat -> RootParam k PageInput
  PositionFrom : Int64 -> RootParam k PageInput
  ||| A child statement's parent columns: one array a column, each the column (by its position in the parent's rows)
  ||| over every parent row, in order.
  FromParents  : List1 Nat -> RootParam k ChildInput

||| How many `$n` a parameter binds: an input member its width, a page's own parameter one.
export
paramWidth : Vect k Nat -> RootParam k root -> Nat
paramWidth ws (FromInput i) = index i ws
paramWidth _ LimitPlusOne = 1
paramWidth _ (CursorPart _) = 1
paramWidth _ (PositionFrom _) = 1
paramWidth _ (FromParents cs) = length (forget cs)

||| How many `$n` parameters bind, in all.
export
paramsWidth : Vect k Nat -> List (RootParam k root) -> Nat
paramsWidth _ [] = 0
paramsWidth ws (p :: ps) = paramWidth ws p + paramsWidth ws ps

||| Every member of an input in order, each its statement's next `$n` (a read's and a write call's parameters).
export
everyMember : (ms : List a) -> List (RootParam (length ms) root)
everyMember ms = map FromInput (allFins ms)
  where
    allFins : (xs : List a) -> List (Fin (length xs))
    allFins [] = []
    allFins (_ :: xs) = FZ :: map FS (allFins xs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| A parameter's writers (`c.columns`, a relation input's one array a field, spread in their order; `c.limit`,
=======
||| A parameter's writers (`c.rows`, a relation input's one array of its row type; `c.limit`,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A parameter's writers (`c.rows`, a relation input's one array of its row type; `c.limit`,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| `c.after`, `c.position`): the server resolves each one's type from the statement's or function's signature.
export
paramExpr : {root : InputRoot} -> (ms : List InputMember) -> RootParam (length ms) root -> ParamItem
paramExpr ms (FromInput i) = case index' ms i of
  FieldInput n w => OneParam (writeParam AsParam w (pathOf (rootExpr root) [n]) (Static [n]))
  RowsInput n fs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    SpreadParams (EKit MColumns
      [ pathOf (rootExpr root) [n], keyStrings [n], natExpr (length fs)
=======
    OneParam (EKit MRows
      [ pathOf (rootExpr root) [n], keyStrings [n]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    OneParam (EKit MRows
      [ pathOf (rootExpr root) [n], keyStrings [n]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      , EKitArrow [paramFor fs PElem] (kitUseFor fs) [paramFor fs PPath] (EArray (writeFields (Under (param PPath) []) fs (local PElem))) ])
paramExpr _ LimitPlusOne     = OneParam (EKit MLimit [EProp (local PInput) "size"])
paramExpr _ (CursorPart k)   = OneParam (EKit MAfter [EProp (local PInput) "from", natExpr k])
paramExpr _ (PositionFrom f) = OneParam (EKit MPosition [EProp (local PInput) "from", EBigint (cast f)])
paramExpr _ (FromParents cs) = SpreadParams (EKit MParents [EProp (local PInput) "parents", EArray (map natExpr (forget cs))])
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

||| A prepared statement's encoder: `(i) => R.kit.encode(max, (c) => [$1, $2, ...])`, refusing with the member's
||| path, the input's byte budget held across every writer. A statement with no parameters takes `R.kit.noParams`
||| (an encoder that reads nothing names no parameter, which `noUnusedParameters` refuses).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
preparedEncoder : {root : InputRoot} -> Bits64 -> List (RootParam root) -> TsExpr
preparedEncoder _        [] = ERunValue NoParams
preparedEncoder maxBytes ps =
  EArrow [param "i"] (ERun KitEncode [bits64Expr maxBytes, EKitArrow [] UsesKit [] (EArray (map paramExpr ps))])

||| A load's COPY encoder: the PGCOPY binary stream of the relation input at `p`, one tuple per row, its columns
||| (scalar wires by type: PostgreSQL reads binary composites and arrays, but the COPY checker writes scalars only, so
||| a staging table's columns are scalars) in the order of the COPY statement's, under the same budget.
export
copyEncoder : Bits64 -> List String -> List1 (String, ScalarWire) -> Outcome TsExpr
copyEncoder maxBytes p fs =
  mapOutcome
    (\cells => EArrow [param "i"]
       (ERun KitCopy
          [pathOf (local "i") p, bits64Expr maxBytes, EKitArrow [param "e"] UsesKit [] (EArray cells)]))
    (gatherAll (\(k, w) => copyScalar w (EProp (local "e") k) (Static (p ++ [k]))) (forget fs))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
preparedEncoder : {root : InputRoot} -> Bits64 -> (ms : List InputMember) -> List (RootParam (length ms) root) -> TsExpr
preparedEncoder _        _  [] = ERunValue NoParams
preparedEncoder maxBytes ms ps =
  EArrow [param PInput] (ERun KitEncode [bits64Expr maxBytes, EKitArrow [] UsesKit [] (EParams (map (paramExpr ms) ps))])

||| What a staged array of a sum's arm field holds per element: a scalar's binary form, or an enumeration's code.
public export
data ElementWire : Type where
  ElementScalar : ScalarWire -> ElementWire
  ElementHandle : (handles : List1 (Nat, PropKey)) -> ElementWire

||| One column a load's COPY writes for each row of its relation input, past the stage's own `__o`, `__document` and
||| `__settled` (Lower.LoadStage lays them out; packages/run's `kit.copy` writes those three): a scalar field its own
||| column; an enumeration's field its code (int2); a sum field its tag's code (int2), then one array per field of each
||| arm with fields, in the wire's order, holding the field where the value is in that arm and nothing otherwise, its
||| elements of the built-in type `oid` (the stage column's element type, so COPY reads exactly that array type).
public export
data CopyCell : Type where
  CopyScalar   : (field : PropKey) -> ScalarWire -> CopyCell
  CopyHandle   : (field : PropKey) -> (handles : List1 (Nat, PropKey)) -> CopyCell
  CopySumTag   : (field : PropKey) -> (tags : List1 (Nat, PropKey)) -> CopyCell
  CopySumField : (field : PropKey) -> (arm : PropKey) -> (armField : PropKey) -> ElementWire -> (oid : Bits32) -> CopyCell

||| A built-in type's OID, fixed by PostgreSQL's catalog (pg_type.dat): what a binary array names its elements by.
export
builtinOid : BuiltinType -> Bits32
builtinOid TBool = 16
builtinOid TInt2 = 21
builtinOid TInt4 = 23
builtinOid TInt8 = 20
builtinOid TFloat4 = 700
builtinOid TFloat8 = 701
builtinOid TNumeric = 1700
builtinOid TMoney = 790
builtinOid TText = 25
builtinOid TBytea = 17
builtinOid TUuid = 2950
builtinOid TDate = 1082
builtinOid TTime = 1083
builtinOid TTimestamp = 1114
builtinOid TTimestamptz = 1184
builtinOid TInterval = 1186
builtinOid TJson = 114
builtinOid TJsonb = 3802
builtinOid TXml = 142
builtinOid TTsvector = 3614
builtinOid TTsquery = 3615
builtinOid TInet = 869
builtinOid TCidr = 650
builtinOid TOid = 26
builtinOid TXid8 = 5069
builtinOid TTid = 27
builtinOid TPgSnapshot = 5038
builtinOid TPgLsn = 3220
builtinOid TInt4Range = 3904
builtinOid TInt8Range = 3926
builtinOid TNumRange = 3906
builtinOid TDateRange = 3912
builtinOid TTsRange = 3908
builtinOid TTstzRange = 3910
builtinOid TInt4Multirange = 4451
builtinOid TInt8Multirange = 4536
builtinOid TNumMultirange = 4532
builtinOid TDateMultirange = 4535
builtinOid TTsMultirange = 4533
builtinOid TTstzMultirange = 4534
builtinOid TRegconfig = 3734

||| A load's COPY encoder of one stage: `(documents) => R.kit.copy(documents, (i) => i.<member>, ["<member>"], max,
||| (e, c, q) => [cells])`, the PGCOPY binary stream of every document's rows of the relation input `member`, one tuple a
||| row, its cells in the stage's column order (`kit.copy` numbers `__o` and `__document` and writes `__settled` false),
||| each document under its own byte budget, each refusal at its document's, row's and field's path.
export
copyEncoder : Bits64 -> PropKey -> List1 CopyCell -> Outcome TsExpr
copyEncoder maxBytes member cs =
  mapOutcome
    (\cells => EArrow [param PDocuments]
       (ERun KitCopy
          [ local PDocuments, EArrow [param PInput] (EProp (local PInput) member), keyStrings [member], bits64Expr maxBytes
          , EKitArrow [param PElem] UsesKit [param PPath] (EArray cells) ]))
    (gatherAll cell (forget cs))
  where
    at : List PropKey -> MemberPath
    at ks = Under (param PPath) ks
    element : ElementWire -> TsExpr -> MemberPath -> Outcome TsExpr
    element (ElementScalar w) v p = copyScalar w v p
    element (ElementHandle hs) v p = Done (EKit {k = CopyKit} MHandle [v, handleCodes hs, pathExpr p])
    cell : CopyCell -> Outcome TsExpr
    cell (CopyScalar k w) = copyScalar w (EProp (local PElem) k) (at [k])
    cell (CopyHandle k hs) = Done (EKit {k = CopyKit} MHandle [EProp (local PElem) k, handleCodes hs, pathExpr (at [k])])
    cell (CopySumTag k hs) = Done (EKit {k = CopyKit} MHandle [EProp (EProp (local PElem) k) "tag", handleCodes hs, pathExpr (at [k, "tag"])])
    cell (CopySumField k arm f el oid) =
      mapOutcome
        (\e => EKit MArmField [EProp (local PElem) k, EString (keyText arm), EInteger (cast oid), EKitArrow [param PArm] UsesKit [] e])
        (element el (EProp (local PArm) f) (at [k, f]))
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

-- ---------------------------------------------------------------------------------------------------------------
-- Keys: page cursors and violating rows

||| A key member's parameter text, from its decoded value: `R.kit.keyPart.<tag>(v)` (a cursor is computed from a
||| row, outside any encoder).
keyPart : ScalarWire -> TsExpr -> TsExpr
keyPart w v = ERun (KitKeyPart (readTagOf w)) [v]

||| `cursorOf`: `(r) => R.kit.cursor([the key members' texts, in key order])` (`R.kit.cursor`, opaque and URL-safe). A
||| key is at least one member, each named with its scalar wire (Check.Schema's `KeyFits`), so an empty or composite
||| key cannot be stated.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyEncoder : List1 (String, ScalarWire) -> TsExpr
keyEncoder key = EArrow [param "r"] (ERun KitCursor [EArray (map (\(k, w) => keyPart w (EProp (local "r") k)) (forget key))])

||| What a positioned page seeks by: an int8 position, or a refinement type over one.
public export
data PositionWire : ScalarWire -> Type where
  Int8Position   : PositionWire (ScalarOf WInt8)
  DomainPosition : PositionWire w -> PositionWire (DomainOf d w)

||| A positioned page's cursor: the position after the row's, `R.kit.nextPosition(r.position)` (the cursor names the
||| next position to read); the member is an int8 position by type.
export
positionCursor : (member : String) -> (w : ScalarWire) -> (0 _ : PositionWire w) -> TsExpr
positionCursor member _ _ = EArrow [param "r"] (ERun KitNextPosition [EProp (local "r") member])

||| Violating keys from DETAIL: the keys a checked constraint raised in its error's DETAIL (one array literal).
export
violatingDetail : TsExpr
violatingDetail = ERunValue DetailKeys

||| Violating keys from a read: one key, the composite literal of the violating row's key cells (already their
||| texts), one per key column, at least one by type.
export
violatingRow : List1 a -> TsExpr
violatingRow (_ ::: cols) = EArrow [param "r"] (ERun KitKeyText [EArray (go 0 (() :: map (const ()) cols))])
  where
    go : Nat -> List () -> List TsExpr
    go _ [] = []
    go i (_ :: rest) = cellOf (local "r") i :: go (S i) rest
=======
keyEncoder : List1 (PropKey, ScalarWire) -> TsExpr
keyEncoder key = EArrow [param PRow] (ERun KitCursor [EArray (map (\(k, w) => keyPart w (EProp (local PRow) k)) (forget key))])

||| What a positioned page seeks by: a natural position, or a refinement type over one.
public export
data PositionWire : ScalarWire -> Type where
  NaturalPosition : PositionWire (ScalarOf WNatural)
  DomainPosition : PositionWire w -> PositionWire (DomainOf d w)

||| A positioned page's cursor: the position after the row's, `R.kit.nextPosition(r.position)` (the cursor names the
||| next position to read); the member is a natural position by type.
export
positionCursor : (member : PropKey) -> (w : ScalarWire) -> (0 _ : PositionWire w) -> TsExpr
positionCursor member _ _ = EArrow [param PRow] (ERun KitNextPosition [EProp (local PRow) member])

=======
keyEncoder : List1 (PropKey, ScalarWire) -> TsExpr
keyEncoder key = EArrow [param PRow] (ERun KitCursor [EArray (map (\(k, w) => keyPart w (EProp (local PRow) k)) (forget key))])

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
keyEncoder : List1 (PropKey, ScalarWire) -> TsExpr
keyEncoder key = EArrow [param PRow] (ERun KitCursor [EArray (map (\(k, w) => keyPart w (EProp (local PRow) k)) (forget key))])

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
keyEncoder : List1 (PropKey, ScalarWire) -> TsExpr
keyEncoder key = EArrow [param PRow] (ERun KitCursor [EArray (map (\(k, w) => keyPart w (EProp (local PRow) k)) (forget key))])

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Violating keys from DETAIL, each typed by its key's columns: `(d) => R.kit.detailKeys(d).map((t) => R.kit.composite(t, …))`,
||| the keys a refusal raised in its error's DETAIL (one array literal of their composite texts), each read as a composite
||| of its columns by their wires.
export
violatingDetail : List1 (PropKey, Wire) -> TsExpr
violatingDetail ks =
  EArrow [param PDetail]
    (EMap (ERun KitDetailKeys [local PDetail]) (EArrow [param PText] (readCell (Record (forget ks)) (local PText))))

||| Violating keys from a read: one key per row, its key columns' cells read by their wires.
export
violatingRow : List1 (PropKey, Wire) -> TsExpr
violatingRow ks = rowDecoder Columns (forget ks)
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

-- ---------------------------------------------------------------------------------------------------------------
-- JSON: claims, and an endpoint's body and answer

||| Where a claim is read in the payload every role decodes (packages/edge oauth/attest.ts `principalPayload`,
||| `{ token, attested }`): the credential's verified claims, or the server's attestation (Desc ClaimsSource
||| `attested`, the caller's Clerk memberships read on every call), so nothing a token states can pass for an attested
||| fact.
public export
data ClaimSource : Type where
  FromToken    : ClaimSource
  FromAttested : ClaimSource

||| The payload member a claim source reads.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
sourceMember : ClaimSource -> String
=======
sourceMember : ClaimSource -> PropKey
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
sourceMember : ClaimSource -> PropKey
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
sourceMember : ClaimSource -> PropKey
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sourceMember : ClaimSource -> PropKey
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
sourceMember FromToken    = "token"
sourceMember FromAttested = "attested"

||| A claim, by its member name in the claims record (a role's `TotalMap`, so each name once): its source, its JSON
||| path under that source's member, and its wire type, a scalar, a text, bytes or a refinement type over one, so the
||| claims' canonical JSON is flat by type. The path names at least the attribute, so a claim never reads its source's
||| whole member.
public export
record Claim where
  constructor MkClaim
  source : ClaimSource
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  jsonPath : List1 String
  wire : ScalarWire

||| Who supplied a JSON value: a caller's body (its refinement types and texts are checked by PostgreSQL when the call
||| binds them: the domain CHECK, DomainRefused), or a verified token's claims, which no statement binds as a domain
||| parameter, so every claim text is NFC-checked here whatever its refinement type proves.
public export
data JsonSource : Type where
  FromBody   : JsonSource
  FromClaims : JsonSource

=======
  jsonPath : List1 PropKey
  wire : ScalarWire

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  jsonPath : List1 PropKey
  wire : ScalarWire

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  jsonPath : List1 PropKey
  wire : ScalarWire

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  jsonPath : List1 PropKey
  wire : ScalarWire

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mutual
  ||| The JSON reader of a wire type: `c.<tag>(json, path)`, refusing with the member's whole path (strict: a number
  ||| is read from its text, a text is checked as its parameter would be). Composites and sums read their members, an
  ||| array its elements. A pattern refinement type's text is narrowed by `R.kit.narrow` and the module's guard.
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  jsonRead : JsonSource -> Wire -> TsExpr -> List String -> TsExpr
  jsonRead FromClaims (Text (MkTextFacts bytes _)) v p = EKit {k = JsonKit} MText [v, bits64Expr bytes, strings p]
  jsonRead FromBody (Text f) v p = writeScalar JsonKit JsonNotCopy (TextOf f) v (Static p)
  jsonRead _ (Bytea bytes)  v p = writeScalar JsonKit JsonNotCopy (ByteaOf bytes) v (Static p)
  jsonRead src (Domain d w) v p = case pattern d of
    Pattern _ => ERun KitNarrow [jsonRead src w v p, EName (guardName d)]
    NoPattern => jsonRead src w v p
  jsonRead src (Record _ fs) v p =
    EKit JRecord [v, strings p, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers src p fs))]
  jsonRead src (Array w) v p = EKit JArray [v, strings p, EKitArrow [param "e"] UsesKit [] (jsonRead src w (local "e") p)]
  jsonRead src (Sum (a ::: as)) v p = EKit JSum [v, strings p, EObject (jsonArm src p a :: jsonArms src p as)]
  jsonRead _ (Scalar s) v p = writeScalar JsonKit JsonNotCopy (ScalarOf s) v (Static p)

  ||| The members of a JSON object `e` (the kit's element parameter) read as `fs`, each path under `p`.
  export
  jsonMembers : JsonSource -> List String -> List (String, Wire) -> List (String, TsExpr)
  jsonMembers _ _ [] = []
  jsonMembers src p ((k, w) :: fs) =
    (k, jsonRead src w (EKit JMember [local "e", EString k, strings p]) (p ++ [k])) :: jsonMembers src p fs

  jsonArm : JsonSource -> List String -> (String, List (String, Wire)) -> (String, TsExpr)
  jsonArm src p (tag, fs) =
    (tag, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (("tag", EString tag) :: jsonMembers src p fs)))

  jsonArms : JsonSource -> List String -> List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArms _ _ [] = []
  jsonArms src p (a :: as) = jsonArm src p a :: jsonArms src p as
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  jsonRead : Wire -> TsExpr -> List PropKey -> TsExpr
  jsonRead (Text f) v p = writeScalar JsonKit JsonNotCopy (TextOf f) v (Static p)
  jsonRead (Bytea b c)    v p = writeScalar JsonKit JsonNotCopy (ByteaOf b c) v (Static p)
  jsonRead (Domain d w) v p = case pattern d of
    Pattern _ => ERun KitNarrow [jsonRead w v p, EName (guardName d)]
    NoPattern => jsonRead w v p
  jsonRead (Record fs) v p =
    EKit JRecord [v, keyStrings p, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers p fs))]
  jsonRead (Array w) v p = EKit JArray [v, keyStrings p, EKitArrow [param PElem] UsesKit [] (jsonRead w (local PElem) p)]
  jsonRead (Sum _ (a ::: as)) v p = EKit JSum [v, keyStrings p, EObject (jsonArm p a :: jsonArms p as)]
  jsonRead (Scalar s) v p = writeScalar JsonKit JsonNotCopy (ScalarOf s) v (Static p)
  jsonRead (EnumCodes _ hs) v p = EKit {k = JsonKit} MHandle [v, handleCodes hs, keyStrings p]

  ||| The members of a JSON object `e` (the kit's element parameter) read as `fs`, each path under `p`.
  export
  jsonMembers : List PropKey -> List (PropKey, Wire) -> List (PropKey, TsExpr)
  jsonMembers _ [] = []
  jsonMembers p ((k, w) :: fs) =
    (k, jsonRead w (EKit JMember [local PElem, EString (keyText k), keyStrings p]) (p ++ [k])) :: jsonMembers p fs

  jsonArm : List PropKey -> (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  jsonArm p (tag, fs) =
    (tag, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (("tag", EString (keyText tag)) :: jsonMembers p fs)))

  jsonArms : List PropKey -> List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
  jsonArms _ [] = []
  jsonArms p (a :: as) = jsonArm p a :: jsonArms p as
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

mutual
  ||| The JSON writer of a wire type: `R.json.of.<tag>(v)`; composites and sums as objects with every member, arrays
  ||| element-wise. Exact integers and numerics are JSON numbers written from their exact text.
  export
  jsonWrite : Wire -> TsExpr -> TsExpr
  jsonWrite (Domain _ w)   v = jsonWrite w v
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  jsonWrite (Record _ fs)  v = ERun JsonObject [EArray (jsonFields fs v)]
  jsonWrite (Array w)      v =
    ERun JsonList [ECall (EProp v "map") [EArrow [param "e"] (jsonWrite w (local "e"))]]
  jsonWrite (Sum (a ::: as)) v = ERun JsonSumOf [v, EObject (jsonArmWriter a :: jsonArmWriters as)]
  jsonWrite (Scalar s)     v = ERun (JsonOf (Fixed (fixedOf s))) [v]
  jsonWrite (Text _)       v = ERun (JsonOf ReadText) [v]
  jsonWrite (Bytea _)      v = ERun (JsonOf ReadBytea) [v]

  export
  jsonFields : List (String, Wire) -> TsExpr -> List TsExpr
  jsonFields [] _ = []
  jsonFields ((k, w) :: fs) v = EArray [EString k, jsonWrite w (EProp v k)] :: jsonFields fs v

  ||| An arm's object: its `tag` (a JSON string, which a JS string is) and its fields.
  jsonArmWriter : (String, List (String, Wire)) -> (String, TsExpr)
  jsonArmWriter (tag, fs) =
    (tag, EArrow [paramFor fs "a"] (ERun JsonObject [EArray (EArray [EString "tag", EString tag] :: jsonFields fs (local "a"))]))

  jsonArmWriters : List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArmWriters [] = []
  jsonArmWriters (a :: as) = jsonArmWriter a :: jsonArmWriters as

||| A record's JSON decoder, under the input's byte budget:
||| `(j) => R.json.decode(max, (c) => c.record(j, [], (e, c) => ({ member: c.<tag>(c.member(e, "member", path), path) })))`.
export
jsonRecordDecoder : Bits64 -> List (String, Wire) -> TsExpr
jsonRecordDecoder maxBytes fs =
  EArrow [param "j"]
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit [] (EKit JRecord [local "j", strings [], EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers FromBody [] fs))]) ])

||| A record's JSON encoder: `(o) => R.json.object([["member", ...], ...])`.
export
jsonRecordEncoder : List (String, Wire) -> TsExpr
jsonRecordEncoder fs = EArrow [paramFor fs "o"] (ERun JsonObject [EArray (jsonFields fs (local "o"))])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  jsonWrite (Record fs)  v = ERun JsonObject [EArray (jsonFields fs v)]
  jsonWrite (Array w)      v =
    ERun JsonList [EMap v (EArrow [param PElem] (jsonWrite w (local PElem)))]
  jsonWrite (Sum _ (a ::: as)) v = ERun JsonSumOf [v, EObject (jsonArmWriter a :: jsonArmWriters as)]
  jsonWrite (Scalar s)     v = ERun (JsonOf (Fixed (fixedOf s))) [v]
  jsonWrite (Text _)       v = ERun (JsonOf ReadText) [v]
  jsonWrite (Bytea _ _)    v = ERun (JsonOf ReadBytea) [v]
  jsonWrite (EnumCodes _ _)   v = ERun (JsonOf ReadText) [v]

  export
  jsonFields : List (PropKey, Wire) -> TsExpr -> List TsExpr
  jsonFields [] _ = []
  jsonFields ((k, w) :: fs) v = EArray [EString (keyText k), jsonWrite w (EProp v k)] :: jsonFields fs v

  ||| An arm's object: its `tag` (a JSON string, which a JS string is) and its fields.
  jsonArmWriter : (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  jsonArmWriter (tag, fs) =
    (tag, EArrow [paramFor fs PArm] (ERun JsonObject [EArray (EArray [EString "tag", EString (keyText tag)] :: jsonFields fs (local PArm))]))

  jsonArmWriters : List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
  jsonArmWriters [] = []
  jsonArmWriters (a :: as) = jsonArmWriter a :: jsonArmWriters as

||| A claim's JSON reader: its scalar wire's, but a claim text is NFC-checked here whatever its refinement type proves,
||| since a verified token's claims are bound as no statement's domain parameter (a body's texts are checked by PostgreSQL
||| when the call binds them: the domain CHECK, DomainRefused).
claimRead : ScalarWire -> TsExpr -> List PropKey -> TsExpr
claimRead (TextOf (MkTextFacts bytes _ _)) v p = EKit {k = JsonKit} MText [v, bits64Expr bytes, keyStrings p]
claimRead (DomainOf d w) v p = case pattern d of
  Pattern _ => ERun KitNarrow [claimRead w v p, EName (guardName d)]
  NoPattern => claimRead w v p
claimRead w@(ScalarOf _)  v p = writeScalar JsonKit JsonNotCopy w v (Static p)
claimRead w@(ByteaOf _ _) v p = writeScalar JsonKit JsonNotCopy w v (Static p)

||| A record's JSON decoder, under the input's byte budget:
||| `(j) => R.json.decode(max, (c) => c.record(j, [], (e, c) => ({ member: c.<tag>(c.member(e, "member", path), path) })))`.
export
jsonRecordDecoder : Bits64 -> List (PropKey, Wire) -> TsExpr
jsonRecordDecoder maxBytes fs =
  EArrow [param PJson]
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit [] (EKit JRecord [local PJson, keyStrings [], EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers [] fs))]) ])

||| A record's JSON encoder: `(o) => R.json.object([["member", ...], ...])`.
export
jsonRecordEncoder : List (PropKey, Wire) -> TsExpr
jsonRecordEncoder fs = EArrow [paramFor fs POut] (ERun JsonObject [EArray (jsonFields fs (local POut))])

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

||| The most bytes a verified Clerk token holds: the edge refuses a longer one before verifying it (docs/edge.md,
||| packages/edge clerk.ts), so a payload's claims are within it.
export
clerkTokenBytes : Bits64
clerkTokenBytes = 4096

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A role's claims decoder: the edge's principal payload (`JsonObject`, `{ token, attested }`) to the role's typed
||| claims, each claim read at its source's member and JSON path by its wire type's reader and refused with that path,
||| under the token's byte bound.
export
claimsDecoder : TotalMap String Claim -> TsExpr
claimsDecoder claims =
  let cs = mapToList claims in
  EArrow [paramFor cs "p"]
    (ERun JsonDecode [bits64Expr clerkTokenBytes, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))])
  where
    claimMember : (String, Claim) -> (String, TsExpr)
    claimMember (m, MkClaim src path w) =
      let at = sourceMember src :: forget path in
      (m, jsonRead FromClaims (scalarWire w) (EKit JAt [local "p", strings at]) at)

||| The claims' canonical JSON for the prologue (`grizzle_r.claims`): members in ascending order of their UTF-8 bytes
||| (the map's own order, code points ordering as UTF-8 bytes do), as docs/desc.md's canonical JSON
||| (`R.json.canonical` writes them without whitespace).
export
claimsJson : TotalMap String Claim -> TsExpr
claimsJson claims =
  let cs = mapToList claims in
  EArrow [paramFor cs "k"] (ERun JsonCanonical [EArray (map entry cs)])
  where
    entry : (String, Claim) -> TsExpr
    entry (m, MkClaim _ _ w) = EArray [EString m, jsonWrite (scalarWire w) (EProp (local "k") m)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One arm of a claims sum a role holds: its name (the decoded claims' `tag`), the claims it alone carries, and each
||| sum's `arm` member it fixes (a role holding two sums decodes a combination of one arm of each) with that sum's arm
||| name, which the prologue's JSON states beside the claims the token carried.
public export
record ClaimsArm where
  constructor MkClaimsArm
  armName : String
  armClaims : TotalMap PropKey Claim
  armNames : List (PropKey, String)

||| A role's claims: those every call holds, and the arms of its claims sum (none: a product, decoded as one record),
||| each in the order the decoder tries them (Check.Catalogue's ClaimsArms, the first whose every member reads).
public export
data RoleClaimSet = ProductRole (TotalMap PropKey Claim) | SumRole (TotalMap PropKey Claim) (List1 ClaimsArm)

||| Every claim a role may hold, each once: the common ones and every arm's.
export
everyClaim : RoleClaimSet -> List (PropKey, Claim)
everyClaim (ProductRole cs) = mapToList cs
everyClaim (SumRole cs as) = mapToList cs ++ concatMap (mapToList . (.armClaims)) (forget as)

-- One claim read from the payload, at its source's member and JSON path.
claimMember : (PropKey, Claim) -> (PropKey, TsExpr)
claimMember (m, MkClaim src path w) =
  let at = sourceMember src :: forget path in
  (m, claimRead w (EKit JAt [local PPayload, keyStrings at]) at)

||| A role's claims decoder: the edge's principal payload (`JsonObject`, `{ token, attested }`) to the role's typed
||| claims, each claim read at its source's member and JSON path by its wire type's reader and refused with that path,
||| under the token's byte bound. A sum's claims are decided once (`c.firstArm`): the first arm whose every member reads,
||| its value `{ tag, ...common, ...its own }` (the kit tags it by the arm's name), so a member of another arm is never
||| present and none is maybe.
export
claimsDecoder : RoleClaimSet -> TsExpr
claimsDecoder (ProductRole claims) =
  let cs = mapToList claims in
  EArrow [paramFor cs PPayload]
    (ERun JsonDecode [bits64Expr clerkTokenBytes, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))])
claimsDecoder (SumRole claims arms) =
  EArrow [param PPayload]
    (ERun JsonDecode [bits64Expr clerkTokenBytes, EKitArrow [] UsesKit [] (EKit JFirstArm [EArray (map armReader (forget arms))])])
  where
    armReader : ClaimsArm -> TsExpr
    armReader a =
      let cs = mapToList claims ++ mapToList a.armClaims in
      EArray [EString a.armName, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))]

-- A claim's canonical JSON entry, read off `v`.
claimEntry : TsExpr -> (PropKey, Claim) -> TsExpr
claimEntry v (m, MkClaim _ _ w) = EArray [EString (keyText m), ERun (JsonOf (readTagOf w)) [EProp v m]]

||| The claims' canonical JSON for the prologue (`grizzle_r.claims`): members in ascending order of their UTF-8 bytes
||| (the map's own order, code points ordering as UTF-8 bytes do), as docs/desc.md's canonical JSON
||| (`R.json.canonical` writes them without whitespace). A sum's is its decoded arm's (`R.json.canonicalArm`, dispatched
||| by `tag`): the common members, that arm's own (never another arm's) and each sum's `arm`, the name of its decoded arm.
export
claimsJson : RoleClaimSet -> TsExpr
claimsJson (ProductRole claims) =
  let cs = mapToList claims in
  EArrow [paramFor cs PClaims] (ERun JsonCanonical [EArray (map (claimEntry (local PClaims)) cs)])
claimsJson (SumRole claims arms) =
  EArrow [param PClaims] (ERun JsonCanonicalArm [local PClaims, EObject (map armWriter (forget arms))])
  where
    armWriter : ClaimsArm -> (PropKey, TsExpr)
    armWriter a =
      let cs = mapToList claims ++ mapToList a.armClaims in
      (propKey a.armName, EArrow [paramFor cs PArm]
        (EArray (map (claimEntry (local PArm)) cs ++ map (\(m, n) => EArray [EString (keyText m), EString n]) a.armNames)))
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

-- ---------------------------------------------------------------------------------------------------------------
-- The program view Emit.Dts and Emit.Js print from

||| A JSON value (Emit.Contract's data half: statements, columns) as the JavaScript literal of the same
||| value. Generated values are the contract's JSON with the codecs beside it, so the data half cannot drift from
||| `packages/run/test/fixtures/*.program.json`.
export
jsonExpr : Json -> TsExpr
jsonExpr (JBool b)    = EBool b
jsonExpr (JString s)  = EString s
jsonExpr (JInt n)     = EInteger n
jsonExpr (JArray xs)  = EArray (items xs)
  where
    items : List Json -> List TsExpr
    items [] = []
    items (y :: ys) = jsonExpr y :: items ys
jsonExpr (JObject ms) = EObject (members ms)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    members : List (String, Json) -> List (String, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (k, jsonExpr v) :: members rest
=======
    members : List (String, Json) -> List (PropKey, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (propKey k, jsonExpr v) :: members rest
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    members : List (String, Json) -> List (PropKey, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (propKey k, jsonExpr v) :: members rest
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    members : List (String, Json) -> List (PropKey, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (propKey k, jsonExpr v) :: members rest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    members : List (String, Json) -> List (PropKey, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (propKey k, jsonExpr v) :: members rest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A JSON value as the edge holds it (`@bjornpagen/grizzle-text/json`'s Json): objects, arrays and numbers built by
||| the runtime's JSON writers (`R.json.object`, `R.json.list`, `R.json.of.int8` from the exact integer), strings and
||| booleans as themselves. An endpoint's schemas are JsonObjects, never plain object literals.
export
jsonValue : Json -> TsExpr
jsonValue (JString t)  = EString t
jsonValue (JBool b)    = EBool b
jsonValue (JInt n)     = ERun (JsonOf (Fixed TagInt8)) [EBigint n]
jsonValue (JArray xs)  = ERun JsonList [EArray (items xs)]
  where
    items : List Json -> List TsExpr
    items [] = []
    items (y :: ys) = jsonValue y :: items ys
jsonValue (JObject ms) = ERun JsonObject [EArray (members ms)]
  where
    members : List (String, Json) -> List TsExpr
    members [] = []
    members ((k, v) :: rest) = EArray [EString k, jsonValue v] :: members rest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A prepared statement as a program holds it: the statement's JSON (Emit.Contract) and where each `$n` comes from,
||| indexed by where its input lives.
public export
record PreparedSpec (root : InputRoot) where
  constructor MkPreparedSpec
  statement : Json
  params : List (RootParam root)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A prepared statement as a program holds it: the opaque statement (Program.mkStmt's, printed to the contract's JSON
||| only by Emit.Js) and where each `$n` comes from, one per parameter the statement states (the erased `arity`,
||| minted by `preparedOf`), indexed by the program's input length and where its input lives.
public export
record PreparedSpec (0 ev : Evidence) (k : Nat) (root : InputRoot) where
  constructor MkPreparedSpec
  statement : Stmt ev
  params : List (RootParam k root)
  ||| Each input member's width (how many `$n` it binds), by position.
  0 widths : Vect k Nat
  0 arity : paramsWidth widths params = length (stmtParams statement)

||| A prepared statement whose parameters bind exactly as many `$n` as its statement has parameter types (a relation
||| input one a field); any other count is an internal error. Its text states no `$n` past them: a statement's body is
||| indexed by its parameters (Program.Stmt).
export
preparedOf : Stmt ev -> (ms : List InputMember) -> (ps : List (RootParam (length ms) root))
          -> Outcome (PreparedSpec ev (length ms) root)
preparedOf st ms ps = case decEq (paramsWidth (widthsOf ms) ps) (length (stmtParams st)) of
  Yes ok => Done (MkPreparedSpec st ps (widthsOf ms) ok)
  No _ => Internal (MkIce InEmitCodecs (LengthsDiffer PairStatementParameters WholeInstallation))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| A page's statements, one per start (docs/generated-module.md "Page").
||| Each form with its cursor: a keyset page's key (at least one member, each a scalar wire), a positioned page's one
||| int8 position member.
public export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data PageSpec : Type where
  KeysetSpec        : (first, after : PreparedSpec PageInput) -> (cursor : List1 (String, ScalarWire)) -> PageSpec
  BidirectionalSpec : (first, after, last, before : PreparedSpec PageInput) -> (cursor : List1 (String, ScalarWire))
                   -> PageSpec
  PositionedSpec    : (at : PreparedSpec PageInput) -> (position : String) -> (w : ScalarWire) -> (0 _ : PositionWire w)
                   -> PageSpec

||| One COPY of a load: its statement and columns (JSON), the relation input it streams, its fields.
public export
record CopySpec where
  constructor MkCopySpec
  copy : String
  columns : Json
  inputPath : List String
  fields : List1 (String, ScalarWire)

||| How a refusal's violating keys are learned: from the error's DETAIL, or by a read after the rollback.
public export
data ViolatingSpec : Type where
  ViolatingFromDetail : ViolatingSpec
  ViolatingFromRead   : PreparedSpec WholeInput -> (keyColumns : List1 (String, Wire)) -> ViolatingSpec

public export
record RefusalSpec where
  constructor MkRefusalSpec
  sqlstate : String
  constraintName : String
  constraintId : String
  violating : ViolatingSpec

||| What a program is, by its case, with what each case alone holds.
public export
data CaseSpec : Type where
  ReadCase  : Cardinality -> PreparedSpec WholeInput -> CaseSpec
  PageCase  : PageSpec -> CaseSpec
  ||| A write: its refusals (each role's call of its own write function is the program's `roles`, `CallOf`).
  WriteCase : List RefusalSpec -> CaseSpec
  ||| A load: its COPYs and its refusals (each role's call of its own apply function is the program's `roles`).
  LoadCase  : List1 CopySpec -> List RefusalSpec -> CaseSpec
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A page's statements, one per start (docs/generated-module.md "Page").
||| Each form with its cursor: a keyset page's key (at least one member, each a scalar wire); a positioned page's cursor
||| is its next position, the runtime's own (its start and its rows), which no row carries.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data PageSpec : (0 ev : Evidence) -> Nat -> Type where
  KeysetSpec        : (first, after : PreparedSpec ev k PageInput) -> (cursor : List1 (PropKey, ScalarWire)) -> PageSpec ev k
  BidirectionalSpec : (first, after, last, before : PreparedSpec ev k PageInput) -> (cursor : List1 (PropKey, ScalarWire))
                   -> PageSpec ev k
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  PositionedSpec    : (at : PreparedSpec ev k PageInput) -> (position : PropKey) -> (w : ScalarWire) -> (0 _ : PositionWire w)
                   -> PageSpec ev k
=======
  PositionedSpec    : (at : PreparedSpec ev k PageInput) -> PageSpec ev k
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  PositionedSpec    : (at : PreparedSpec ev k PageInput) -> PageSpec ev k
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  PositionedSpec    : (at : PreparedSpec ev k PageInput) -> PageSpec ev k
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One COPY of a load: its staging table and columns (Program's StagingTableCopy, which prints the COPY statement and its
||| columns' JSON) and the relation input it streams (by position), whose fields its encoder writes as the stage's
||| columns lay them out (Emit.Js copyFields' CopyCells).
public export
record CopySpec (k : Nat) where
  constructor MkCopySpec
  table : StagingTableCopy
  from : Fin k

||| How a refusal's violating keys are learned: from the error's DETAIL, or by a read after the rollback.
public export
data ViolatingSpec : (0 ev : Evidence) -> Nat -> Type where
  ViolatingFromDetail : ViolatingSpec ev k
  ViolatingFromRead   : PreparedSpec ev k WholeInput -> ViolatingSpec ev k

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An expected conflict a write answers itself: a unique violation (23505) of `constraint`, the compiler's own name of
||| the key it minted (Ddl.ConstraintName.constraintIdent), rolls the call back whole and answers its arm `{ tag: arm }`
||| as the call's outcome, never a refusal (WriteIR.expected: only a key's conflict, Check.Program). Both are spelt as
||| strings only where the module is printed (Emit.Js).
public export
record ExpectedArmSpec where
  constructor MkExpectedArmSpec
  constraint : SqlIdent
  arm : UserName

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record RefusalSpec (0 ev : Evidence) (k : Nat) where
  constructor MkRefusalSpec
  sqlstate : SqlState
  constraintName : String
  constraintId : String
  ||| The constraint's key: the columns a violating row is named by, each with its wire.
  key : List1 (PropKey, Wire)
  violating : ViolatingSpec ev k

||| A write's read-back as its module states it: its field of the write's outcome and its rows' wires. Its rows are
||| answered by the write function itself, in the call's one row: each column an array of its values, after the commit
||| mark and the read-backs before it (Lower.Program), so the module reads its rows from the call's row.
public export
record ReadBackSpec where
  constructor MkReadBackSpec
  readKey : PropKey
  output : List (PropKey, Wire)

||| A nested read's child as its module states it: its field of its parent's row, its cardinality (a Many child an array
||| of its rows, a One child its one row itself, never absent), its prepared statement (over the call's input and its
||| parent level's rows, each answered row led by its parent row's ordinal), its rows' wires and its own children.
public export
data ChildSpec : (0 ev : Evidence) -> Nat -> Type where
  MkChildSpec : (field : PropKey) -> Cardinality -> PreparedSpec ev k ChildInput -> (output : List (PropKey, Wire))
             -> List (ChildSpec ev k) -> ChildSpec ev k

||| A write's or load's lock footprint as its caller packs a batch (Grizzle.LockTable): `fixed`, the entries one call's
||| transaction takes in the shared lock table whatever its relation inputs' sizes, and per relation input, by its index
||| among the program's inputs, the entries one of its rows adds. A split read's rows no caller knows: the function's
||| lock statement admits those itself (GZ005 lock_share_exceeded, before its first lock).
public export
record CallFootprint (k : Nat) where
  constructor MkCallFootprint
  fixed : Nat
  perRow : List (Fin k, Nat)

||| A snapshot's body as its module states it: its field of the snapshot's result, its read's cardinality, statement (over
||| the snapshot's whole input) and children, as a read's case holds them, and its rows' wires. Every body runs in the
||| snapshot's one transaction, at one snapshot.
public export
record BodySpec (0 ev : Evidence) (k : Nat) where
  constructor MkBodySpec
  bodyKey : PropKey
  cardinality : Cardinality
  prepared : PreparedSpec ev k WholeInput
  children : List (ChildSpec ev k)
  output : List (PropKey, Wire)

||| What a program is, by its case, with what each case alone holds.
public export
data CaseSpec : (0 ev : Evidence) -> Nat -> Type where
  ||| A read: its cardinality, its statement and its children, each run after its parents' rows (none for a flat read).
  ReadCase  : Cardinality -> PreparedSpec ev k WholeInput -> List (ChildSpec ev k) -> CaseSpec ev k
  ||| A flat read whose statement is each role's own (the program's `roles`, `CallOf`): it reads an imported relation,
  ||| which each principal reads through its own barrier view.
  RoleReadCase : Cardinality -> CaseSpec ev k
  PageCase  : PageSpec ev k -> CaseSpec ev k
  ||| A write: its refusals, its read-backs and its lock footprint (each role's call of its own write function is the
  ||| program's `roles`, `CallOf`).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  WriteCase : List (RefusalSpec ev k) -> List ReadBackSpec -> CallFootprint k -> CaseSpec ev k
=======
  WriteCase : List (RefusalSpec ev k) -> List ReadBackSpec -> CallFootprint k -> List ExpectedArmSpec -> CaseSpec ev k
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  WriteCase : List (RefusalSpec ev k) -> List ReadBackSpec -> CallFootprint k -> List ExpectedArmSpec -> CaseSpec ev k
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  WriteCase : List (RefusalSpec ev k) -> List ReadBackSpec -> CallFootprint k -> List ExpectedArmSpec -> CaseSpec ev k
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A load: its COPYs, its refusals and its lock footprint (each role's call of its own apply function is the program's
  ||| `roles`).
  LoadCase  : List1 (CopySpec k) -> List (RefusalSpec ev k) -> CallFootprint k -> CaseSpec ev k
  ||| A snapshot: its bodies, each a read, every one run in one READ ONLY REPEATABLE READ transaction.
  SnapshotCase : List1 (BodySpec ev k) -> CaseSpec ev k

||| A load's apply call: its statement (`SELECT * FROM a__…()`), which binds no parameter, its function reading this
||| transaction's stages, and answers one row per refused document (packages/run's kit.settled reads them by position).
public export
record ApplyCall (0 ev : Evidence) where
  constructor MkApplyCall
  statement : Stmt ev
  0 bindsNothing : stmtParams statement = []

||| A statement as a load's apply call: one that binds a parameter is no apply call (an internal error of its producer).
export
applyCallOf : Stmt ev -> Outcome (ApplyCall ev)
applyCallOf s with (stmtParams s) proof eq
  _ | [] = Done (MkApplyCall s eq)
  _ | (_ :: _) = Internal (MkIce InEmitCodecs (LengthsDiffer PairStatementParameters WholeInstallation))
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

||| What a role holds in a program of a case: a write's or a load's role its call of its own function (the role's
||| writer owns it), any other case's role nothing.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CallOf : CaseSpec -> Type
CallOf (WriteCase _)  = PreparedSpec WholeInput
CallOf (LoadCase _ _) = PreparedSpec WholeInput
CallOf (ReadCase _ _)  = ()
CallOf (PageCase _)    = ()

||| One program of a generated module: its declaration and (erased) the digest of the IR it was lowered from (the
||| access proofs' index), its export name, its program name, its input and output fields, where its result fields
||| come from, its input's byte budget, its case, and the roles that may run it, each once by the map, a write's or
||| load's each with its call, so a role without a call or a call without a role is not expressible.
public export
record ProgramSpec where
=======
CallOf : {k : Nat} -> CaseSpec ev k -> Type
CallOf (WriteCase _ _ _)  = PreparedSpec ev k WholeInput
=======
CallOf : {k : Nat} -> CaseSpec ev k -> Type
CallOf (WriteCase _ _ _ _)  = PreparedSpec ev k WholeInput
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CallOf : {k : Nat} -> CaseSpec ev k -> Type
CallOf (WriteCase _ _ _ _)  = PreparedSpec ev k WholeInput
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CallOf : {k : Nat} -> CaseSpec ev k -> Type
CallOf (WriteCase _ _ _ _)  = PreparedSpec ev k WholeInput
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CallOf (LoadCase _ _ _) = ApplyCall ev
CallOf (ReadCase _ _ _) = ()
CallOf (RoleReadCase _) = PreparedSpec ev k WholeInput
CallOf (PageCase _)    = ()
CallOf (SnapshotCase _) = ()

||| A child's rows of one parent row as its cardinality delivers them: `R.kit.many` (an array) or `R.kit.single` (the
||| row itself; a count other than one is the runtime's typed defect).
childRun : Cardinality -> RMember 4
childRun One  = KitSingle
childRun Many = KitMany
childRun AtLeastOne = KitSome

mutual
  ||| A nested row's object: its fields read off `r`, then each child (the `j`th of the level `l`) at its field, its
  ||| rows of the row at `ix`.
  nodeObject : List (PropKey, Wire) -> List (ChildSpec ev k) -> TsExpr -> TsExpr
  nodeObject fs kids ix = EObject (readFields fs (local PRow) ++ childFields 0 kids ix)

  childFields : Integer -> List (ChildSpec ev k) -> TsExpr -> List (PropKey, TsExpr)
  childFields _ [] _ = []
  childFields j (MkChildSpec key card _ out kids :: rest) ix =
    (key, ERun (childRun card) [local PLevel, EInteger j, ix, childRow out kids]) :: childFields (j + 1) rest ix

  ||| A child's row decoder: `(r) => ({ ... })`, or with children of its own `(r, n, l) => ({ ... })`, `n` its position
  ||| in its level `l`.
  childRow : List (PropKey, Wire) -> List (ChildSpec ev k) -> TsExpr
  childRow out [] = rowDecoder Columns out
  childRow out kids@(_ :: _) = EArrow [paramFor out PRow, param PIndex, param PLevel] (nodeObject out kids (local PIndex))

||| A flat read's rows of the level `level` decoded: its one row (`R.kit.one`, exactly one, else a defect) or its rows in
||| result-key order. A read's decoder of no children and each of a snapshot's bodies decode a level by it.
export
levelDecoder : Cardinality -> List (PropKey, Wire) -> (level : TsExpr) -> TsExpr
levelDecoder One fs level = ERun KitOne [EProp level "rows", rowDecoder Columns fs]
levelDecoder Many fs level = EMap (EProp level "rows") (rowDecoder Columns fs)
levelDecoder AtLeastOne fs level = ERun KitNonEmpty [EProp level "rows", rowDecoder Columns fs]

||| A read's decoder over its rows and its children's (`l`, the runtime's Level): its one row (`R.kit.one`, exactly one,
||| else a defect) or its rows in result-key order, each with its children by their cardinalities.
export
readDecoder : Cardinality -> List (PropKey, Wire) -> List (ChildSpec ev k) -> TsExpr
readDecoder card fs [] = EArrow [param PLevel] (levelDecoder card fs (local PLevel))
readDecoder One fs kids@(_ :: _) =
  EArrow [param PLevel] (ERun KitOne [EProp (local PLevel) "rows", EArrow [paramFor fs PRow] (nodeObject fs kids (EInteger 0))])
readDecoder Many fs kids@(_ :: _) =
  EArrow [param PLevel] (EMap (EProp (local PLevel) "rows") (EArrow [paramFor fs PRow, param PIndex] (nodeObject fs kids (local PIndex))))
readDecoder AtLeastOne fs kids@(_ :: _) =
  EArrow [param PLevel] (ERun KitNonEmpty [EProp (local PLevel) "rows", EArrow [paramFor fs PRow, param PIndex] (nodeObject fs kids (local PIndex))])

mutual
  ||| A read's rows as their type states them, by its cardinality: a Many read's a readonly array of its rows, a One
  ||| read's its row, each row its fields and its children's (a nested read's child, a snapshot's body).
  export
  deliveredType : Cardinality -> List (PropKey, Wire) -> List (ChildSpec ev k) -> TsType
  deliveredType One out kids = TRecord (fieldTypes out ++ childFieldTypes kids)
  deliveredType Many out kids = TArray (TRecord (fieldTypes out ++ childFieldTypes kids))
  deliveredType AtLeastOne out kids = TRun TyNonEmpty [TRecord (fieldTypes out ++ childFieldTypes kids)]

  ||| A nested read's child fields as its row type states them: each child at its field, its rows delivered by its
  ||| cardinality.
  export
  childFieldTypes : List (ChildSpec ev k) -> List TsField
  childFieldTypes [] = []
  childFieldTypes (MkChildSpec key card _ out kids :: rest) = MkTsField key (deliveredType card out kids) :: childFieldTypes rest

||| A nested read's row as JSON: its fields, then each child at its field, a Many child's rows a list, a One child's row
||| an object.
export
nestedJsonEncoder : List (PropKey, Wire) -> List (ChildSpec ev k) -> TsExpr
nestedJsonEncoder fs [] = jsonRecordEncoder fs
nestedJsonEncoder fs kids@(_ :: _) = EArrow [param POut] (nodeJson fs kids (local POut))
  where
    mutual
      nodeJson : List (PropKey, Wire) -> List (ChildSpec ev k) -> TsExpr -> TsExpr
      nodeJson out grand v = ERun JsonObject [EArray (jsonFields out v ++ kidsJson grand v)]

      kidsJson : List (ChildSpec ev k) -> TsExpr -> List TsExpr
      kidsJson [] _ = []
      kidsJson (MkChildSpec key One _ out grand :: rest) v =
        EArray [EString (keyText key), nodeJson out grand (EProp v key)] :: kidsJson rest v
      kidsJson (MkChildSpec key Many _ out grand :: rest) v =
        EArray [EString (keyText key), ERun JsonList [EMap (EProp v key) (EArrow [param PElem] (nodeJson out grand (local PElem)))]]
          :: kidsJson rest v
      kidsJson (MkChildSpec key AtLeastOne _ out grand :: rest) v =
        EArray [EString (keyText key), ERun JsonList [EMap (EProp v key) (EArrow [param PElem] (nodeJson out grand (local PElem)))]]
          :: kidsJson rest v

||| What a call runs after its prologue and before its own statements: nothing, or its gate statement,
||| `SELECT <internals>.gate(<its gates over the read side's claim accessors>)`, which refuses the call (GZ004,
||| NotPermitted) before any of its statements runs. A read's or a page's; a write's gates run inside its function.
public export
data CallGate : (0 ev : Evidence) -> Type where
  Ungated : CallGate ev
  GatedBy : Stmt ev -> CallGate ev

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether a caller is admitted to a program, as its role's admission statement reads it: always (an ungated program),
||| or where the conjunction of its gates over the read side's claim accessors holds. A read's call gate is
||| `SELECT <internals>.gate(<this conjunction>)` and a role's admission statement selects it as one column, both
||| printed from this one term (Lower.Program), so the list of a role's admitted programs and the refusals of its calls
||| cannot disagree; a write's function checks the same gates over the writer side's accessors.
public export
data Admission : Type where
  Open : Admission
  GatedOn : SqlExpr 0 NotNull -> Admission

||| A role's admission of every program it serves, by one statement: every program open (no statement), or the open
||| programs and one read-only statement (its JSON, Emit.Contract's) selecting, per gated program in order, whether the
||| caller's claims meet its gates (R.admittedAll).
public export
data RoleAdmission : Type where
  AllOpen : (openNames : List DeclPath) -> RoleAdmission
  Batched : (openNames : List DeclPath) -> (statement : Json) -> (gated : List1 DeclPath) -> RoleAdmission

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One program of a generated module: its declaration (its program name is the declaration's) and (erased) the digest
||| of the IR it was lowered from (the access proofs' index), its export name, its input's members (each once; every
||| statement parameter that reads one names it by position) and output fields, where its result fields come from, its
||| input's byte budget, its case, and the roles that may run it, each once by the map, a write's or load's each with
||| its call, so a role without a call or a call without a role is not expressible.
public export
record ProgramSpec (0 ev : Evidence) where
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
  constructor MkProgramSpec
  programPath : DeclPath
  0 programDigest : Digest
  exportName : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  programName : String
  input : List (String, Wire)
  output : List (String, Wire)
  source : RowSource
  maxInputBytes : Bits64
  shape : CaseSpec
  roles : TotalMap String (CallOf shape)

||| The names of the roles that may run a program, ascending.
export
roleNames : ProgramSpec -> List String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  input : List InputMember
  output : List (PropKey, Wire)
  source : RowSource
  maxInputBytes : Bits64
  shape : CaseSpec ev (length input)
  roles : TotalMap String (CallOf shape)
  gate : CallGate ev
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  admission : Admission
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  admission : Admission
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  admission : Admission
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Each caller pattern of an input (a member, or a relation member's field, whose wire is a pattern's source), in
||| input order: its constraint as the write function's pattern guard raises it (`pattern <param>`, `pattern
||| <param>.<attribute>`), and its path in the input.
export
inputPatterns : List InputMember -> List (String, List1 String)
inputPatterns = concatMap one
  where
    isPattern : Wire -> Bool
    isPattern (Text f) = case f.role of { PatternSource => True; PlainText => False }
    isPattern _ = False
    one : InputMember -> List (String, List1 String)
    one (FieldInput n w) = if isPattern w then [("pattern " ++ keyText n, keyText n ::: [])] else []
    one (RowsInput n fs) =
      concatMap (\(a, w) => if isPattern w then [("pattern " ++ keyText n ++ "." ++ keyText a, keyText n ::: [keyText a])] else []) fs

||| A program's name: its declaration's.
export
programName : (ProgramSpec ev) -> String
programName p = p.programPath.declName.name

||| The names of the roles that may run a program, ascending.
export
roleNames : (ProgramSpec ev) -> List String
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
roleNames p = mapKeys (roles p)

||| A role of a login, by its name (the login's `TotalMap`): the PostgreSQL role its calls `SET ROLE` to, its claims.
public export
record RoleSpec where
  constructor MkRoleSpec
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  dbRole : String
  claims : TotalMap String Claim

||| One plan the elected verifier checks: its statement's name, its PREPARE and EXPLAIN texts, and the plan it is
||| decided against (the chosen plan's nodes as EXPLAIN names them, data `R.kit.verdictOf` reads).
public export
record VerifySpec where
  constructor MkVerifySpec
  verifyStatement : String
  verifyPrepare : String
  verifyExplainOff : String
  verifyExplainOn : String
  expected : Json

||| A login's data members, each Emit.Contract's JSON (`loginJson`), printed in this order, the contract's: every
||| member but `name` (printed from `loginName`, so the value and its type cannot disagree), `verifier` and `roles`,
||| which the login prints itself, so no member can be missing, repeated or one of those three.
public export
record LoginData where
  constructor MkLoginData
  bindingFormatVersion : Json
  fingerprint : Json
  contractId : Json
  connections : Json
  loadConnections : Json
  slaMillis : Json
  fence : Json
  domains : Json
  prologue : Json
  handshake : Json
  cacheProbe : Json
  lease : Json

||| A login's data members as `(name, value)`, in the contract's order.
export
loginDataMembers : LoginData -> List (String, Json)
loginDataMembers d =
  [ ("bindingFormatVersion", bindingFormatVersion d), ("fingerprint", fingerprint d), ("contractId", contractId d)
  , ("connections", connections d), ("loadConnections", loadConnections d), ("slaMillis", slaMillis d)
  , ("fence", fence d), ("domains", domains d), ("prologue", prologue d), ("handshake", handshake d)
  , ("cacheProbe", cacheProbe d), ("lease", lease d) ]

||| A login: its export name, the login role's name, its data members, the verifier's lock key, record statement and
||| cases, and its roles by name, each once by the map.
public export
record LoginSpec where
  constructor MkLoginSpec
  loginExport : String
  loginName : String
  loginData : LoginData
  verifierLockKey : String
  verifierRecord : Json
  verifyCases : List VerifySpec
  loginRoles : TotalMap String RoleSpec

||| Whether a program writes: a write or a load (an endpoint's route is a read, a page or a write by type; see
||| Emit.Http's `RouteCase`).
export
caseWrites : CaseSpec -> Bool
caseWrites (WriteCase _)  = True
caseWrites (LoadCase _ _) = True
caseWrites _                = False

||| The TypeScript name of a declaration derived from an export name (`titles`, `Input` -> `TitlesInput`).
export
typeNameOf : String -> String -> TsName
typeNameOf base suffix = tsIdent (capitalized base ++ suffix)

-- ---------------------------------------------------------------------------------------------------------------
-- The names and types Emit.Dts declares and Emit.Js's values are typed by

||| `<Prog>Input`, `<Prog>Row`, `<Login>_<Role>Claims` (the underscore keeps login and role apart, so two pairs never
||| print one name).
export
inputTypeName : ProgramSpec -> TsName
inputTypeName p = typeNameOf (exportName p) "Input"

export
rowTypeName : ProgramSpec -> TsName
rowTypeName p = typeNameOf (exportName p) "Row"

export
claimsTypeName : LoginSpec -> (role : String) -> TsName
claimsTypeName l r = typeNameOf (loginExport l) ("_" ++ capitalized r ++ "Claims")
=======
  dbRole : SqlIdent
  claims : RoleClaimSet
=======
  dbRole : SqlIdent
  claims : RoleClaimSet
  admission : RoleAdmission
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  dbRole : SqlIdent
  claims : RoleClaimSet
  admission : RoleAdmission
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  dbRole : SqlIdent
  claims : RoleClaimSet
  admission : RoleAdmission
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A login as the module states it: Program's Login (its declared and PostgreSQL names, its members, its verifier's
||| statements and cases, its roles) and each of its roles' claims, in the login's role order (empty for a role that
||| reads none), so every role has its claims and no claims stand for a role the login lacks. Every member the module
||| prints is read from the Login, so the module and the login's data file (Emit.Contract.loginJson) cannot disagree.
public export
record LoginSpec where
  constructor MkLoginSpec
  login : Login
  roleClaims : Vect (length login.roles) RoleClaimSet
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

||| Each of a login's roles' claims, by the role, in the roles' order.
export
claimsPerRole : (rs : List RoleBinding) -> (RoleBinding -> RoleClaimSet) -> Vect (length rs) RoleClaimSet
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  roleAdmissions : Vect (length login.roles) RoleAdmission

||| Each of a login's roles' facts (its claims, its admission), by the role, in the roles' order.
export
claimsPerRole : (rs : List RoleBinding) -> (RoleBinding -> a) -> Vect (length rs) a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
claimsPerRole [] _ = []
claimsPerRole (r :: rs) f = f r :: claimsPerRole rs f

||| The login's export name: its declared name.
export
loginExport : LoginSpec -> String
loginExport l = userNameText l.login.declared

||| The login role's name, the role the runtime connects as.
export
loginName : LoginSpec -> String
loginName l = identText l.login.name

||| The login's members but `name`, `verifier` and `roles`, as the contract states them (Emit.Contract.loginMembers).
export
loginDataMembers : LoginSpec -> List (String, Json)
loginDataMembers l = loginMembers l.login

||| The verifier's advisory lock key, as its decimal text.
export
lockKeyText : LoginSpec -> String
lockKeyText l = show l.login.verifierLockKey

||| The verifier's record statement.
export
verifierRecordJson : LoginSpec -> Json
verifierRecordJson l = statementJson l.login.recordVerdict

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| Each role the login serves, by its name: its read role and its claims (none when it reads none).
export
loginRoles : LoginSpec -> TotalMap String RoleSpec
loginRoles l = mapFromList (withClaims l.login.roles l.roleClaims)
  where
    withClaims : (rs : List RoleBinding) -> Vect (length rs) RoleClaimSet -> List (String, RoleSpec)
    withClaims [] [] = []
    withClaims (r :: rs) (c :: cs) = (userNameText r.role, MkRoleSpec r.dbRole c) :: withClaims rs cs
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Each role the login serves, by its name: its read role, its claims (none when it reads none) and its admission.
export
loginRoles : LoginSpec -> TotalMap String RoleSpec
loginRoles l = mapFromList (withClaims l.login.roles l.roleClaims l.roleAdmissions)
  where
    withClaims : (rs : List RoleBinding) -> Vect (length rs) RoleClaimSet -> Vect (length rs) RoleAdmission -> List (String, RoleSpec)
    withClaims [] [] [] = []
    withClaims (r :: rs) (c :: cs) (a :: as) = (userNameText r.role, MkRoleSpec r.dbRole c a) :: withClaims rs cs as
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Whether a program writes: a write or a load (an endpoint's route is a read, a page or a write by type; see
||| Emit.Http's `RouteCase`).
public export
caseWrites : CaseSpec ev k -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
caseWrites (WriteCase _ _ _)  = True
=======
caseWrites (WriteCase _ _ _ _)  = True
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
caseWrites (WriteCase _ _ _ _)  = True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
caseWrites (WriteCase _ _ _ _)  = True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
caseWrites (LoadCase _ _ _) = True
caseWrites _                = False

-- ---------------------------------------------------------------------------------------------------------------
-- The names and types Emit.Dts declares and Emit.Js's values are typed by

||| `<prog>$Input`, `<prog>$Row`, `<login>$<role>$Claims` (derivedName: injective, so no two declarations print one
||| name).
export
inputTypeName : (ProgramSpec ev) -> TsName
inputTypeName p = derivedName (ProgramType (exportName p) PartInput)

export
rowTypeName : (ProgramSpec ev) -> TsName
rowTypeName p = derivedName (ProgramType (exportName p) PartRow)

export
claimsTypeName : LoginSpec -> (role : String) -> TsName
claimsTypeName l r = derivedName (RoleClaims (loginExport l) r)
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

named : TsName -> TsType
named n = TRef n []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A union of string literals, `never` when empty (a write no constraint can refuse has `K = never`).
=======
||| A union of string literals, `never` when empty.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| A union of string literals, `never` when empty.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A union of string literals, `never` when empty.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A union of string literals, `never` when empty.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
literals : List String -> TsType
literals [] = TNever
literals (x :: xs) = TUnion (TLitString x ::: map TLitString xs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The type of a program's export: `R.Read<I, O, R>`, `R.Page<I, Row, F, R>`, `R.Write<I, O, K, R>`,
||| `R.Load<I, O, K, R>`, with `I = <Prog>Input`, `Row = <Prog>Row`, a read's `O` its row or
||| a readonly array of rows by cardinality, a write's and a load's `O` the read-back row.
export
programType : ProgramSpec -> TsType
programType p =
  let i = named (inputTypeName p)
      row = named (rowTypeName p)
      rs = literals (roleNames p)
  in case shape p of
       ReadCase One _         => TRun TyRead [i, row, rs]
       ReadCase Many _        => TRun TyRead [i, TArray row, rs]
       PageCase (KeysetSpec _ _ _) => TRun TyPage [i, row, TLitString "Keyset", rs]
       PageCase (BidirectionalSpec _ _ _ _ _) => TRun TyPage [i, row, TLitString "Bidirectional", rs]
       PageCase (PositionedSpec _ _ _ _) => TRun TyPage [i, row, TLitString "Positioned", rs]
       WriteCase refusals     => TRun TyWrite [i, row, literals (map constraintId refusals), rs]
       LoadCase _ refusals    => TRun TyLoad [i, row, literals (map constraintId refusals), rs]

||| The type of a login's export: `R.Login<"name", { readonly role: R.Role<"role", <Login><Role>Claims>; ... }>`.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The type of a program's export: `R.Read<I, O, L, R>`, `R.Page<I, Row, F, L, R>`, `R.Write<I, O, Ks, L, R>`,
||| `R.Load<I, Ks, L, R>` (I one document, Ks each refusal's constraint id with its key's type), `R.Snapshot<I, O, L, R>`, L the logins
||| that serve it, by name (O its bodies' results by
||| name, its Row), with `I = <Prog>Input`, `Row = <Prog>Row`, a read's `O` its row or
||| a readonly array of rows by cardinality, a write's `O` the read-back row.
export
programType : (ProgramSpec ev) -> List1 String -> TsType
programType p logins =
  let i = named (inputTypeName p)
      row = named (rowTypeName p)
      ls = literals (forget logins)
      rs = literals (roleNames p)
  in case shape p of
       ReadCase One _ _       => TRun TyRead [i, row, ls, rs]
       ReadCase Many _ _      => TRun TyRead [i, TArray row, ls, rs]
       ReadCase AtLeastOne _ _ => TRun TyRead [i, TRun TyNonEmpty [row], ls, rs]
       RoleReadCase One       => TRun TyRoleRead [i, row, ls, rs]
       RoleReadCase Many      => TRun TyRoleRead [i, TArray row, ls, rs]
       RoleReadCase AtLeastOne => TRun TyRoleRead [i, TRun TyNonEmpty [row], ls, rs]
       PageCase (KeysetSpec _ _ _) => TRun TyPage [i, row, TLitString "Keyset", ls, rs]
       PageCase (BidirectionalSpec _ _ _ _ _) => TRun TyPage [i, row, TLitString "Bidirectional", ls, rs]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
       PageCase (PositionedSpec _ _ _ _) => TRun TyPage [i, row, TLitString "Positioned", ls, rs]
       WriteCase refusals _ _ => TRun TyWrite [i, row, refusalKeys refusals, ls, rs]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       PageCase (PositionedSpec _) => TRun TyPage [i, row, TLitString "Positioned", ls, rs]
       WriteCase refusals _ _ [] => TRun TyWrite [i, row, refusalKeys refusals, ls, rs]
       -- a program answering expected conflicts: its committed answer (tag `committed`, its read-backs its `row`) or an arm's
       WriteCase refusals _ _ (a :: as) =>
         TRun TyWrite [ i, TUnion (TRecord [MkTsField (propKey "tag") (TLitString "committed"), MkTsField (propKey "row") row]
                                  ::: map (\x => TRecord [MkTsField (propKey "tag") (TLitString (userNameText x.arm))]) (a :: as))
                      , refusalKeys refusals, ls, rs]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       LoadCase _ refusals _  => TRun TyLoad [i, refusalKeys refusals, ls, rs]
       SnapshotCase _         => TRun TySnapshot [i, row, ls, rs]
  where
    -- Each refusal's constraint id with its key's type: `{ readonly "<id>": { readonly <column>: <type>; ... }; ... }`.
    refusalKeys : List (RefusalSpec ev k) -> TsType
    refusalKeys rs = TRecord (map (\r => MkTsField (propKey r.constraintId) (TRecord (map (\(c, w) => MkTsField c (wireType w)) (forget r.key)))) rs)

||| The type of a login's export: `R.Login<"name", { readonly role: R.Role<"name", "role", <Login><Role>Claims>; ... }>`.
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
export
loginType : LoginSpec -> TsType
loginType l =
  TRun TyLogin [TLitString (loginName l), TRecord (map roleField (mapKeys (loginRoles l)))]
  where
    roleField : String -> TsField
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    roleField r = MkTsField r (TRun TyRole [TLitString r, named (claimsTypeName l r)])
=======
    roleField r = MkTsField (propKey r) (TRun TyRole [TLitString (loginName l), TLitString r, named (claimsTypeName l r)])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    roleField r = MkTsField (propKey r) (TRun TyRole [TLitString (loginName l), TLitString r, named (claimsTypeName l r)])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    roleField r = MkTsField (propKey r) (TRun TyRole [TLitString (loginName l), TLitString r, named (claimsTypeName l r)])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    roleField r = MkTsField (propKey r) (TRun TyRole [TLitString (loginName l), TLitString r, named (claimsTypeName l r)])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types a module names

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What a module's refinement types are: by name, each with its schema, pattern and base wire. One name for two
||| different refinement types (two schemas' `Id`s in one module, which TypeScript cannot tell apart) is a conflict
||| the caller reports as an ICE, naming both.
public export
data Refinements : Type where
  Distinct   : TotalMap String (DomainRef, Wire) -> Refinements
  NameShared : (name : String) -> Refinements

sameRefinement : (DomainRef, Wire) -> (DomainRef, Wire) -> Bool
sameRefinement (MkDomainRef s1 n1 p1, w1) (MkDomainRef s2 n2 p2, w2) =
  s1 == s2 && n1 == n2 && samePattern p1 p2 && wireKind w1 == wireKind w2
  where
    samePattern : DomainPattern -> DomainPattern -> Bool
    samePattern (Pattern a) (Pattern b) = a == b
    samePattern NoPattern NoPattern = True
    samePattern _ _ = False

addRefinement : Refinements -> (DomainRef, Wire) -> Refinements
addRefinement (NameShared n) _ = NameShared n
addRefinement (Distinct m) r =
  let key = Data.String.toLower (name (fst r)) in   -- names a TypeScript module tells apart only by case collide in `is<Name>`
  case lookupMap key m of
    Missing => Distinct (insertMap key r m)
    Found old => if sameRefinement old r then Distinct m else NameShared (name (fst r))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a module's refinement types are, by their guard's name (`is<Name>`, which two refinement types share whenever
||| their TypeScript types `<name>` do): each its refinement type and base wire. Two refinement types of one guard in one
||| module (two schemas' `Id`s, or an `id` and an `Id`), which TypeScript cannot tell apart, are a conflict, which the
||| caller reports as an ICE.
public export
data Refinements : Type where
  Distinct   : TotalMap TsName (DomainRef, Wire) -> Refinements
  NameShared : Refinements

-- A schema and a name are one declaration: one refinement type, whose pattern and base wire follow from it.
sameDeclaration : DomainRef -> DomainRef -> Bool
sameDeclaration a b = a.decl == b.decl

addRefinement : Refinements -> (DomainRef, Wire) -> Refinements
addRefinement NameShared _ = NameShared
addRefinement (Distinct m) r =
  let key = guardName (fst r) in
  case lookupMap key m of
    Missing => Distinct (insertMap key r m)
    Found old => if sameDeclaration (fst old) (fst r) then Distinct m else NameShared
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

mutual
  ||| Every refinement type a wire value names, outermost first, gathered into `acc`.
  export
  refinementsOf : Refinements -> Wire -> Refinements
  refinementsOf acc (Domain d w)   = refinementsOf (addRefinement acc (d, w)) w
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  refinementsOf acc (Record _ fs)  = fieldRefinements acc fs
  refinementsOf acc (Array w)      = refinementsOf acc w
  refinementsOf acc (Sum ((_, fs) ::: as)) = armRefinements (fieldRefinements acc fs) as
  refinementsOf acc (Scalar _)     = acc
  refinementsOf acc (Text _)       = acc
  refinementsOf acc (Bytea _)      = acc

  export
  fieldRefinements : Refinements -> List (String, Wire) -> Refinements
  fieldRefinements acc [] = acc
  fieldRefinements acc ((_, w) :: fs) = fieldRefinements (refinementsOf acc w) fs

  armRefinements : Refinements -> List (String, List (String, Wire)) -> Refinements
  armRefinements acc [] = acc
  armRefinements acc ((_, fs) :: rest) = armRefinements (fieldRefinements acc fs) rest

||| The refinement types a module's programs and claims name.
export
moduleRefinements : List ProgramSpec -> List LoginSpec -> Refinements
moduleRefinements ps ls =
  foldl (\acc, l => foldl roleRefinements acc (map snd (mapToList (loginRoles l))))
        (foldl (\acc, p => fieldRefinements (fieldRefinements acc (input p)) (output p)) (Distinct emptyMap) ps)
        ls
  where
    roleRefinements : Refinements -> RoleSpec -> Refinements
    roleRefinements acc r = foldl (\a, (_, c) => refinementsOf a (scalarWire (wire c))) acc (mapToList (claims r))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  refinementsOf acc (Record fs)  = fieldRefinements acc fs
  refinementsOf acc (Array w)      = refinementsOf acc w
  refinementsOf acc (Sum _ ((_, fs) ::: as)) = armRefinements (fieldRefinements acc fs) as
  refinementsOf acc (Scalar _)     = acc
  refinementsOf acc (Text _)       = acc
  refinementsOf acc (Bytea _ _)    = acc
  refinementsOf acc (EnumCodes _ _)   = acc

  export
  fieldRefinements : Refinements -> List (PropKey, Wire) -> Refinements
  fieldRefinements acc [] = acc
  fieldRefinements acc ((_, w) :: fs) = fieldRefinements (refinementsOf acc w) fs

  armRefinements : Refinements -> List (PropKey, List (PropKey, Wire)) -> Refinements
  armRefinements acc [] = acc
  armRefinements acc ((_, fs) :: rest) = armRefinements (fieldRefinements acc fs) rest

||| The refinement types a module's programs and claims name, each once, in guard-name order; two of one guard are the
||| engine's own fault (Check.Codebook keeps refinement names apart across layers).
export
moduleRefinements : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List (DomainRef, Wire))
moduleRefinements ps ls = case gathered of
  Distinct m => Done (map snd (mapToList m))
  NameShared => Internal (MkIce InEmitCodecs (TwoWhereOne TwiceRefinementName WholeInstallation))
  where
    roleRefinements : Refinements -> RoleSpec -> Refinements
    roleRefinements acc r = foldl (\a, (_, c) => refinementsOf a (scalarWire (wire c))) acc (everyClaim (claims r))

    gathered : Refinements
    gathered =
      foldl (\acc, l => foldl roleRefinements acc (map snd (mapToList (loginRoles l))))
            (foldl (\acc, p => fieldRefinements (fieldRefinements acc (inputFields (input p))) (output p)) (Distinct emptyMap) ps)
            ls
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

-- ---------------------------------------------------------------------------------------------------------------
-- An endpoint body's bound

mutual
  ||| The most bytes one value's parameter text can hold, for values whose text the budget does not see (a cursor's
  ||| key parts): a text or bytes its bound (bytes as `\x` hex), every other scalar its type's longest output text.
  export
  paramTextBytes : Wire -> Nat
  paramTextBytes (Text f)       = cast (maxBytes f)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  paramTextBytes (Bytea b)      = 2 + 2 * cast b
=======
  paramTextBytes (Bytea b _)    = 2 + 2 * cast b
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  paramTextBytes (Bytea b _)    = 2 + 2 * cast b
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  paramTextBytes (Bytea b _)    = 2 + 2 * cast b
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  paramTextBytes (Bytea b _)    = 2 + 2 * cast b
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  paramTextBytes (Domain _ w)   = paramTextBytes w
  paramTextBytes (Scalar WBool)      = 1
  paramTextBytes (Scalar WInt2)      = 6
  paramTextBytes (Scalar WInt4)      = 11
  paramTextBytes (Scalar WInt8)      = 20
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  paramTextBytes (Scalar WNatural)   = 19
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  paramTextBytes (Scalar WNatural)   = 19
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  paramTextBytes (Scalar WNatural)   = 19
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  paramTextBytes (Scalar WNatural)   = 19
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  paramTextBytes (Scalar WFloat4)    = 15
  paramTextBytes (Scalar WFloat8)    = 24
  paramTextBytes (Scalar (WNumeric _)) = 147457   -- 131072 digits before the point, 16383 after, sign and point
  paramTextBytes (Scalar WTimestamp) = 32   -- six-digit years and " BC": 294276-12-31 23:59:59.999999 BC
  paramTextBytes (Scalar WDate)      = 16   -- seven-digit years and " BC": 5874897-12-31 BC
  paramTextBytes (Scalar WUuid)      = 36
  paramTextBytes (Scalar WInet)      = 43
  paramTextBytes (Scalar WCidr)      = 43
  paramTextBytes (Scalar WMoney)     = 28
  paramTextBytes (Scalar WSha256)    = 66
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  paramTextBytes (Record _ fs)  = 2 + fieldTextBytes fs
  paramTextBytes (Array _)      = 2
  paramTextBytes (Sum _)        = 2

  fieldTextBytes : List (String, Wire) -> Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  paramTextBytes (Record fs)  = 2 + fieldTextBytes fs
  paramTextBytes (Array _)      = 2
  paramTextBytes (Sum _ _)      = 2
  paramTextBytes (EnumCodes _ _)   = 5   -- a code is a smallint of at least 0

  fieldTextBytes : List (PropKey, Wire) -> Nat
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
  fieldTextBytes [] = 0
  fieldTextBytes ((_, w) :: fs) = 3 + 2 * paramTextBytes w + fieldTextBytes fs

mutual
  ||| The JSON bytes one value holds beyond what its parameter text is charged (its structure: quotes, braces, keys,
  ||| colons and commas), arrays counting only their brackets (each element is charged on its own).
  export
  jsonOverhead : Wire -> Nat
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  jsonOverhead (Record _ fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum (a ::: as)) = max (armOverhead a) (armsOverhead as)
=======
  jsonOverhead (Record fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum _ (a ::: as)) = max (armOverhead a) (armsOverhead as)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  jsonOverhead (Record fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum _ (a ::: as)) = max (armOverhead a) (armsOverhead as)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  jsonOverhead (Record fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum _ (a ::: as)) = max (armOverhead a) (armsOverhead as)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  jsonOverhead (Record fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum _ (a ::: as)) = max (armOverhead a) (armsOverhead as)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  jsonOverhead (Array _)      = 2
  jsonOverhead (Domain _ w)   = jsonOverhead w
  jsonOverhead _              = 2

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  fieldsOverhead : List (String, Wire) -> Nat
  fieldsOverhead [] = 0
  fieldsOverhead ((k, w) :: fs) = length k + 4 + jsonOverhead w + fieldsOverhead fs

  armOverhead : (String, List (String, Wire)) -> Nat
  armOverhead (tag, fs) = 2 + 10 + length tag + fieldsOverhead fs   -- {"tag":"<tag>",...}

  armsOverhead : List (String, List (String, Wire)) -> Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  fieldsOverhead : List (PropKey, Wire) -> Nat
  fieldsOverhead [] = 0
  fieldsOverhead ((k, w) :: fs) = length (keyText k) + 4 + jsonOverhead w + fieldsOverhead fs

  armOverhead : (PropKey, List (PropKey, Wire)) -> Nat
  armOverhead (tag, fs) = 2 + 10 + length (keyText tag) + fieldsOverhead fs   -- {"tag":"<tag>",...}

  armsOverhead : List (PropKey, List (PropKey, Wire)) -> Nat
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
  armsOverhead [] = 0
  armsOverhead (a :: as) = max (armOverhead a) (armsOverhead as)

mutual
  ||| Every array element's JSON overhead inside a value: what each element adds beyond its charged text (its comma
  ||| included). Each element is charged at least 2 budget bytes (its literal's own punctuation, which the kit
  ||| charges), which bounds how many there can be.
  elementOverheads : Wire -> List Nat
  elementOverheads (Array w)      = (jsonOverhead w + 1) :: elementOverheads w
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  elementOverheads (Record _ fs)  = fieldsElements fs
  elementOverheads (Sum ((_, fs) ::: as)) = fieldsElements fs ++ armsElements as
  elementOverheads (Domain _ w)   = elementOverheads w
  elementOverheads _              = []

  fieldsElements : List (String, Wire) -> List Nat
  fieldsElements [] = []
  fieldsElements ((_, w) :: fs) = elementOverheads w ++ fieldsElements fs

  armsElements : List (String, List (String, Wire)) -> List Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  elementOverheads (Record fs)  = fieldsElements fs
  elementOverheads (Sum _ ((_, fs) ::: as)) = fieldsElements fs ++ armsElements as
  elementOverheads (Domain _ w)   = elementOverheads w
  elementOverheads _              = []

  fieldsElements : List (PropKey, Wire) -> List Nat
  fieldsElements [] = []
  fieldsElements ((_, w) :: fs) = elementOverheads w ++ fieldsElements fs

  armsElements : List (PropKey, List (PropKey, Wire)) -> List Nat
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
  armsElements [] = []
  armsElements ((_, fs) :: as) = fieldsElements fs ++ armsElements as

||| The most bytes a JSON body holding an input within `maxBytes` can hold, so the edge's body bound never refuses a
||| body the encoder admits: each charged byte is at most 6 JSON bytes (a `\u` escape; base64 and numbers expand
||| less), each element adds at most its overhead per 2 charged bytes, and the input's own object adds its fixed
||| structure. A relation input (`rows`) is an array of its rows' composites. `extra` is a page request's envelope.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
maxBodyBytes : (maxBytes : Bits64) -> (input : List (String, Wire)) -> (extra : Nat) -> Bits64
maxBodyBytes maxBytes fs extra =
  let budget = the Nat (cast maxBytes)
      perElement = foldl max 0 (fieldsElements fs)
  in cast (2 + fieldsOverhead fs + extra + 6 * budget + perElement * divNatNZ (budget + 1) 2 ItIsSucc)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
maxBodyBytes : (maxBytes : Bits64) -> (input : List (PropKey, Wire)) -> (extra : Nat) -> Bits64
maxBodyBytes maxBytes fs extra =
  let budget = the Integer (cast maxBytes)
      perElement = the Integer (cast (foldl max 0 (fieldsElements fs)))
  in cast (2 + cast (fieldsOverhead fs) + cast extra + 6 * budget + perElement * ((budget + 1) `div` 2))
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

||| A page request's envelope around its input: `{"input":…,"size":<int>,"from":{"tag":"Before","cursor":"…"}}`, the
||| cursor base64url of its key parts' array literal (each part quoted, escaped at most twice over, comma-separated).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
pageEnvelopeBytes : List (String, ScalarWire) -> Nat
pageEnvelopeBytes cursorKey =
  let literal = 2 + sum (map (\(_, w) => 3 + 2 * paramTextBytes (scalarWire w)) cursorKey)
  in length "{\"input\":,\"size\":,\"from\":{\"tag\":\"Before\",\"cursor\":\"\"}}" + 20 + 4 * divNatNZ (literal + 2) 3 ItIsSucc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
pageEnvelopeBytes : List (PropKey, ScalarWire) -> Nat
pageEnvelopeBytes cursorKey =
  let literal = 2 + sum (map (\(_, w) => 3 + 2 * paramTextBytes (scalarWire w)) cursorKey)
  in length "{\"input\":,\"size\":,\"from\":{\"tag\":\"Before\",\"cursor\":\"\"}}" + 20 + 4 * cast ((the Integer (cast (literal + 2))) `div` 3)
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

mutual
  ||| Whether a sum arm anywhere in a wire has a field named `tag`, which would overwrite the arm's discriminant in the
  ||| generated object (an ICE: Check.Schema refuses it).
  export
  armShadowsTag : Wire -> Bool
  armShadowsTag (Domain _ w)  = armShadowsTag w
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  armShadowsTag (Record _ fs) = fieldsShadowTag fs
  armShadowsTag (Array w)     = armShadowsTag w
  armShadowsTag (Sum ((_, fs) ::: as)) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
  armShadowsTag (Scalar _)    = False
  armShadowsTag (Text _)      = False
  armShadowsTag (Bytea _)     = False

  export
  fieldsShadowTag : List (String, Wire) -> Bool
  fieldsShadowTag [] = False
  fieldsShadowTag ((_, w) :: fs) = armShadowsTag w || fieldsShadowTag fs

  armsShadowTag : List (String, List (String, Wire)) -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  armShadowsTag (Record fs) = fieldsShadowTag fs
  armShadowsTag (Array w)     = armShadowsTag w
  armShadowsTag (Sum _ ((_, fs) ::: as)) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
  armShadowsTag (Scalar _)    = False
  armShadowsTag (Text _)      = False
  armShadowsTag (Bytea _ _)   = False
  armShadowsTag (EnumCodes _ _)  = False

  export
  fieldsShadowTag : List (PropKey, Wire) -> Bool
  fieldsShadowTag [] = False
  fieldsShadowTag ((_, w) :: fs) = armShadowsTag w || fieldsShadowTag fs

  armsShadowTag : List (PropKey, List (PropKey, Wire)) -> Bool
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
  armsShadowTag [] = False
  armsShadowTag ((_, fs) :: as) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
