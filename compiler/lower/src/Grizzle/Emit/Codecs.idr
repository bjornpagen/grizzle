||| What the generated codecs are printed from: their names, each wire type's one
||| TypeScript type (`wireType`) and one tag (`fixedOf`, Grizzle.Emit.Runtime), the scalar wires keys and COPY columns
||| are by type, where a statement's parameters come from (`RootParam`), claims, and the program view Emit.Dts and
||| Emit.Js print from, so the declarations (Emit.Dts), the values (Emit.Js) and the endpoints (Emit.Http) cannot
||| disagree on a member. The codecs themselves are printed by Grizzle.Emit.CodecPrint.
module Grizzle.Emit.Codecs

import Data.List
import Data.List1
import Data.String
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Refusal
import Data.Vect
import Grizzle.Emit.Contract
import Grizzle.Json
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Names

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

||| A generated export's value: `R.frozen(e)`, the runtime's deep freeze typed as the identity, so the value's object
||| literal keeps its contextual type (an arrow's parameters are typed by the export's declared type; `Object.freeze`
||| would type them `any` and widen literal members).
public export
frozen : TsExpr -> TsExpr
frozen e = ERun Frozen [e]

public export
strings : List String -> TsExpr
strings ss = EArray (map EString ss)

public export
natExpr : Nat -> TsExpr
natExpr n = EInteger (natToInteger n)

public export
bits64Expr : Bits64 -> TsExpr
bits64Expr b = EInteger (cast b)

||| The expression an input path names under `root` (`i.a.b`).
public export
pathOf : TsExpr -> List String -> TsExpr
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
domainType d = TRef (tsIdent (name d)) []

mutual
  ||| The TypeScript type of a wire value. Composites and sums print inline here; Emit.Dts names the composites of
  ||| a program's input and output (`<Prog>Input`, `<Prog>Row` and their members) and refers to them by name.
  export
  wireType : Wire -> TsType
  wireType (Scalar s)     = scalarType s
  wireType (Text _)       = TString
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
  armTypes [] = []
  armTypes (a :: as) = armType a :: armTypes as

||| A scalar wire: a scalar, a text, bytes, or a refinement type over one. What a key member and a COPY column are by
||| type, so a composite, array or sum key or column cannot be stated.
public export
data ScalarWire : Type where
  ScalarOf  : WireScalar -> ScalarWire
  TextOf    : TextFacts -> ScalarWire
  ByteaOf   : (maxBytes : Bits64) -> ScalarWire
  DomainOf  : DomainRef -> ScalarWire -> ScalarWire

||| A scalar wire as the wire it is.
export
scalarWire : ScalarWire -> Wire
scalarWire (ScalarOf s)   = Scalar s
scalarWire (TextOf f)     = Text f
scalarWire (ByteaOf b)    = Bytea b
scalarWire (DomainOf d w) = Domain d (scalarWire w)

||| A wire read as a scalar wire, or the kind it is instead (the adapter's one check, naming what it met).
public export
data ScalarRead : Type where
  IsScalar  : ScalarWire -> ScalarRead
  NotScalar : (kind : String) -> ScalarRead

export
readScalar : Wire -> ScalarRead
readScalar (Scalar s)   = IsScalar (ScalarOf s)
readScalar (Text f)     = IsScalar (TextOf f)
readScalar (Bytea b)    = IsScalar (ByteaOf b)
readScalar (Domain d w) = case readScalar w of
  IsScalar sw => IsScalar (DomainOf d sw)
  NotScalar k => NotScalar k
readScalar (Record _ _) = NotScalar "composite"
readScalar (Array _)    = NotScalar "array"
readScalar (Sum _)      = NotScalar "sum"

||| A scalar's tag in every kit (Grizzle.Emit.Runtime): `c.int8`, `R.wire.int8`, `R.kit.keyPart.int8`, `R.json.of.int8`.
public export
fixedOf : WireScalar -> FixedTag
fixedOf WBool      = TagBool
fixedOf WInt2      = TagInt2
fixedOf WInt4      = TagInt4
fixedOf WInt8      = TagInt8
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

||| A parameter that may go unread: an arrow over fields that may be none (a sum arm with no field, an empty heading) names its
||| parameter `_x` when it reads nothing, which `noUnusedParameters` admits.
public export
paramFor : List a -> String -> TsName
paramFor [] s = param ("_" ++ s)
paramFor _  s = param s

||| An arrow handed a kit over fields that may be none reads its kit only when there is a field.
public export
kitUseFor : List a -> KitUse
kitUseFor [] = IgnoresKit
kitUseFor _  = UsesKit

||| A pattern refinement type's guard, declared once per module (Emit.Js `DLocal`): `is<Name>`.
export
guardName : DomainRef -> TsName
guardName d = tsIdent ("is" ++ capitalized (name d))

||| Where a result row's fields come from: one column per field, or one composite column holding them all (a write's
||| read-back, a load's apply result).
public export
data RowSource : Type where
  Columns   : RowSource
  OneRecord : RowSource

||| Where a prepared statement's input members live: the call's input itself, a page call's `input` member, or a
||| live refresh's `input` member (beside its changed `keys`).
public export
data InputRoot : Type where
  WholeInput   : InputRoot
  PageInput    : InputRoot
  RefreshInput : InputRoot

export
rootExpr : InputRoot -> TsExpr
rootExpr WholeInput   = local "i"
rootExpr PageInput    = EProp (local "i") "input"
rootExpr RefreshInput = EProp (local "i") "input"

||| One `$n`, indexed by where the statement's input lives, so a page's or a refresh's own parameter cannot be stated
||| in another statement: an input member; a relation input as one composite-array text; a page's size + 1, part k of
||| its cursor or its start position; a refresh's changed keys.
public export
data RootParam : InputRoot -> Type where
  Member       : (path : List String) -> Wire -> RootParam root
  Rows         : (path : List String) -> (compositeType : String) -> List (String, Wire) -> RootParam root
  LimitPlusOne : RootParam PageInput
  CursorPart   : Nat -> RootParam PageInput
  PositionFrom : Int64 -> RootParam PageInput
  LiveKeys     : RootParam RefreshInput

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
readParam RefreshInput (FromLiveKeys _)           = ParamIs LiveKeys
readParam _ (FromPage _)     = Misplaced "a page's own parameter outside a page statement"
readParam _ (FromLiveKeys _) = Misplaced "a refresh's changed keys outside a live refresh"

||| One member of a watch's live key: its name in the row, its column in the relation (a change names columns, and
||| a row's member may be renamed), its scalar wire.
public export
record LiveKeyPart where
  constructor MkLiveKeyPart
  keyMember : String
  keyColumn : String
  keyWire : ScalarWire

||| What a positioned page seeks by: an int8 position, or a refinement type over one.
public export
data PositionWire : ScalarWire -> Type where
  Int8Position   : PositionWire (ScalarOf WInt8)
  DomainPosition : PositionWire w -> PositionWire (DomainOf d w)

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
sourceMember : ClaimSource -> String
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
  jsonPath : List1 String
  wire : ScalarWire

-- ---------------------------------------------------------------------------------------------------------------
-- The program view Emit.Dts and Emit.Js print from

||| A JSON value (Emit.Contract's data half: statements, columns, live facts) as the JavaScript literal of the same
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
    members : List (String, Json) -> List (String, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (k, jsonExpr v) :: members rest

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

||| A prepared statement as a program holds it: the statement's JSON (Emit.Contract) and where each `$n` comes from,
||| indexed by where its input lives.
public export
record PreparedSpec (root : InputRoot) where
  constructor MkPreparedSpec
  statement : Json
  params : List (RootParam root)

||| A page's statements, one per start (docs/generated-module.md "Page").
||| Each form with its cursor: a keyset page's key (at least one member, each a scalar wire), a positioned page's one
||| int8 position member.
public export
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
  ||| A watch: its snapshot, its live key (each member's row name, column and wire, so the row side and the change
  ||| side are one list), its relation (`schema.table`), and the statement that re-reads rows by changed key.
  WatchCase : PreparedSpec WholeInput -> (liveKey : List1 LiveKeyPart) -> (relation : String)
           -> (refresh : PreparedSpec RefreshInput) -> CaseSpec

||| What a role holds in a program of a case: a write's or a load's role its call of its own function (the role's
||| writer owns it), any other case's role nothing.
public export
CallOf : CaseSpec -> Type
CallOf (WriteCase _)  = PreparedSpec WholeInput
CallOf (LoadCase _ _) = PreparedSpec WholeInput
CallOf (ReadCase _ _)  = ()
CallOf (PageCase _)    = ()
CallOf (WatchCase _ _ _ _) = ()

||| One program of a generated module: its declaration and (erased) the digest of the IR it was lowered from (the
||| access proofs' index), its export name, its program name, its input and output fields, where its result fields
||| come from, its input's byte budget, its case, and the roles that may run it, each once by the map, a write's or
||| load's each with its call, so a role without a call or a call without a role is not expressible.
public export
record ProgramSpec where
  constructor MkProgramSpec
  programPath : DeclPath
  0 programDigest : Digest
  exportName : String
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
roleNames p = mapKeys (roles p)

||| A role of a login, by its name (the login's `TotalMap`): the PostgreSQL role its calls `SET ROLE` to, its claims.
public export
record RoleSpec where
  constructor MkRoleSpec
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
  live : Json

||| A login's data members as `(name, value)`, in the contract's order.
export
loginDataMembers : LoginData -> List (String, Json)
loginDataMembers d =
  [ ("bindingFormatVersion", bindingFormatVersion d), ("fingerprint", fingerprint d), ("contractId", contractId d)
  , ("connections", connections d), ("loadConnections", loadConnections d), ("slaMillis", slaMillis d)
  , ("fence", fence d), ("domains", domains d), ("prologue", prologue d), ("handshake", handshake d)
  , ("cacheProbe", cacheProbe d), ("lease", lease d), ("live", live d) ]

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

named : TsName -> TsType
named n = TRef n []

||| A union of string literals, `never` when empty (a write no constraint can refuse has `K = never`).
export
literals : List String -> TsType
literals [] = TNever
literals (x :: xs) = TUnion (TLitString x ::: map TLitString xs)

||| The type of a program's export: `R.Read<I, O, R>`, `R.Page<I, Row, F, R>`, `R.Write<I, O, K, R>`,
||| `R.Load<I, O, K, R>`, `R.Watch<I, Row, R>`, with `I = <Prog>Input`, `Row = <Prog>Row`, a read's `O` its row or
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
       WatchCase _ _ _ _      => TRun TyWatch [i, row, rs]

||| The type of a login's export: `R.Login<"name", { readonly role: R.Role<"role", <Login><Role>Claims>; ... }>`.
export
loginType : LoginSpec -> TsType
loginType l =
  TRun TyLogin [TLitString (loginName l), TRecord (map roleField (mapKeys (loginRoles l)))]
  where
    roleField : String -> TsField
    roleField r = MkTsField r (TRun TyRole [TLitString r, named (claimsTypeName l r)])

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types a module names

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

mutual
  ||| Every refinement type a wire value names, outermost first, gathered into `acc`.
  export
  refinementsOf : Refinements -> Wire -> Refinements
  refinementsOf acc (Domain d w)   = refinementsOf (addRefinement acc (d, w)) w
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

-- ---------------------------------------------------------------------------------------------------------------
-- An endpoint body's bound

mutual
  ||| The most bytes one value's parameter text can hold, for values whose text the budget does not see (a cursor's
  ||| key parts): a text or bytes its bound (bytes as `\x` hex), every other scalar its type's longest output text.
  export
  paramTextBytes : Wire -> Nat
  paramTextBytes (Text f)       = cast (maxBytes f)
  paramTextBytes (Bytea b)      = 2 + 2 * cast b
  paramTextBytes (Domain _ w)   = paramTextBytes w
  paramTextBytes (Scalar WBool)      = 1
  paramTextBytes (Scalar WInt2)      = 6
  paramTextBytes (Scalar WInt4)      = 11
  paramTextBytes (Scalar WInt8)      = 20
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
  paramTextBytes (Record _ fs)  = 2 + fieldTextBytes fs
  paramTextBytes (Array _)      = 2
  paramTextBytes (Sum _)        = 2

  fieldTextBytes : List (String, Wire) -> Nat
  fieldTextBytes [] = 0
  fieldTextBytes ((_, w) :: fs) = 3 + 2 * paramTextBytes w + fieldTextBytes fs

mutual
  ||| The JSON bytes one value holds beyond what its parameter text is charged (its structure: quotes, braces, keys,
  ||| colons and commas), arrays counting only their brackets (each element is charged on its own).
  export
  jsonOverhead : Wire -> Nat
  jsonOverhead (Record _ fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum (a ::: as)) = max (armOverhead a) (armsOverhead as)
  jsonOverhead (Array _)      = 2
  jsonOverhead (Domain _ w)   = jsonOverhead w
  jsonOverhead _              = 2

  fieldsOverhead : List (String, Wire) -> Nat
  fieldsOverhead [] = 0
  fieldsOverhead ((k, w) :: fs) = length k + 4 + jsonOverhead w + fieldsOverhead fs

  armOverhead : (String, List (String, Wire)) -> Nat
  armOverhead (tag, fs) = 2 + 10 + length tag + fieldsOverhead fs   -- {"tag":"<tag>",...}

  armsOverhead : List (String, List (String, Wire)) -> Nat
  armsOverhead [] = 0
  armsOverhead (a :: as) = max (armOverhead a) (armsOverhead as)

mutual
  ||| Every array element's JSON overhead inside a value: what each element adds beyond its charged text (its comma
  ||| included). Each element is charged at least 2 budget bytes (its literal's own punctuation, which the kit
  ||| charges), which bounds how many there can be.
  elementOverheads : Wire -> List Nat
  elementOverheads (Array w)      = (jsonOverhead w + 1) :: elementOverheads w
  elementOverheads (Record _ fs)  = fieldsElements fs
  elementOverheads (Sum ((_, fs) ::: as)) = fieldsElements fs ++ armsElements as
  elementOverheads (Domain _ w)   = elementOverheads w
  elementOverheads _              = []

  fieldsElements : List (String, Wire) -> List Nat
  fieldsElements [] = []
  fieldsElements ((_, w) :: fs) = elementOverheads w ++ fieldsElements fs

  armsElements : List (String, List (String, Wire)) -> List Nat
  armsElements [] = []
  armsElements ((_, fs) :: as) = fieldsElements fs ++ armsElements as

||| The most bytes a JSON body holding an input within `maxBytes` can hold, so the edge's body bound never refuses a
||| body the encoder admits: each charged byte is at most 6 JSON bytes (a `\u` escape; base64 and numbers expand
||| less), each element adds at most its overhead per 2 charged bytes, and the input's own object adds its fixed
||| structure. A relation input (`rows`) is an array of its rows' composites. `extra` is a page request's envelope.
export
maxBodyBytes : (maxBytes : Bits64) -> (input : List (String, Wire)) -> (extra : Nat) -> Bits64
maxBodyBytes maxBytes fs extra =
  let budget = the Nat (cast maxBytes)
      perElement = foldl max 0 (fieldsElements fs)
  in cast (2 + fieldsOverhead fs + extra + 6 * budget + perElement * divNatNZ (budget + 1) 2 ItIsSucc)

||| A page request's envelope around its input: `{"input":…,"size":<int>,"from":{"tag":"Before","cursor":"…"}}`, the
||| cursor base64url of its key parts' array literal (each part quoted, escaped at most twice over, comma-separated).
export
pageEnvelopeBytes : List (String, ScalarWire) -> Nat
pageEnvelopeBytes cursorKey =
  let literal = 2 + sum (map (\(_, w) => 3 + 2 * paramTextBytes (scalarWire w)) cursorKey)
  in length "{\"input\":,\"size\":,\"from\":{\"tag\":\"Before\",\"cursor\":\"\"}}" + 20 + 4 * divNatNZ (literal + 2) 3 ItIsSucc

mutual
  ||| Whether a sum arm anywhere in a wire has a field named `tag`, which would overwrite the arm's discriminant in the
  ||| generated object (an ICE: Check.Schema refuses it).
  export
  armShadowsTag : Wire -> Bool
  armShadowsTag (Domain _ w)  = armShadowsTag w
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
  armsShadowTag [] = False
  armsShadowTag ((_, fs) :: as) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
