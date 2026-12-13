||| The semantic layer's core types: scalar types, attributes and headings, the write modes of relations, the
||| operations a policy names, a program's capability, where a declaration was written and how it is named.
|||
||| Every name is architecture section 1.4's (docs/names.md): a scalar type is one of the schema description's
||| `Type` kinds, with refinement, sum and enumerated types named so. The types here are data; the facts proved
||| about them live in the modules that decide them.
module Grizzle.Types

import Decidable.Equality
import Grizzle.Base.Prelude

%default total

------------------------------------------------------------------------------
-- Names
------------------------------------------------------------------------------

||| A schema layer's name, as the schema description spells it.
public export
record SchemaName where
  constructor MkSchemaName
  schemaText : String

||| A declaration's name qualified by the schema layer that declares it.
public export
record QualName where
  constructor MkQualName
  schema : SchemaName
  name : String

export
eqSchemaName : SchemaName -> SchemaName -> Bool
eqSchemaName (MkSchemaName a) (MkSchemaName b) = a == b

export
compareSchemaName : SchemaName -> SchemaName -> Ordering
compareSchemaName (MkSchemaName a) (MkSchemaName b) = compare a b

export
eqQualName : QualName -> QualName -> Bool
eqQualName (MkQualName s1 n1) (MkQualName s2 n2) = if n1 == n2 then eqSchemaName s1 s2 else False

export
compareQualName : QualName -> QualName -> Ordering
compareQualName (MkQualName s1 n1) (MkQualName s2 n2) = case compareSchemaName s1 s2 of
  EQ => compare n1 n2
  o => o

export
Eq SchemaName where
  (==) = eqSchemaName

export
Ord SchemaName where
  compare = compareSchemaName

export
Eq QualName where
  (==) = eqQualName

export
Ord QualName where
  compare = compareQualName

||| Propositional equality of two qualified names, decided; the differing arm carries nothing the checker uses.
public export
data SameQualName : QualName -> QualName -> Type where
  QualNamesEqual : (0 prf : a = b) -> SameQualName a b
  QualNamesDiffer : SameQualName a b

||| String equality reflected into a propositional one, from the primitive comparison.
data SameString : String -> String -> Type where
  StringsEqual : (0 prf : a = b) -> SameString a b
  StringsDiffer : SameString a b

sameString : (a, b : String) -> SameString a b
sameString a b = case decEq a b of
  Yes prf => StringsEqual prf
  No _ => StringsDiffer

export
sameQualName : (a, b : QualName) -> SameQualName a b
sameQualName (MkQualName (MkSchemaName s1) n1) (MkQualName (MkSchemaName s2) n2) =
  case sameString s1 s2 of
    StringsDiffer => QualNamesDiffer
    StringsEqual ps => case sameString n1 n2 of
      StringsDiffer => QualNamesDiffer
      StringsEqual pn => QualNamesEqual (rewrite ps in rewrite pn in Refl)

||| The principal a verified token names (its `sub` claim): the subject of a policy's claims.
public export
record PrincipalId where
  constructor MkPrincipalId
  principalText : String

export
Eq PrincipalId where
  MkPrincipalId a == MkPrincipalId b = a == b

export
Ord PrincipalId where
  compare (MkPrincipalId a) (MkPrincipalId b) = compare a b

------------------------------------------------------------------------------
-- Scalar types
------------------------------------------------------------------------------

||| A `numeric`'s typmod: none (every numeric value), or a precision and scale.
public export
data NumericPrecision : Type where
  NumericAny : NumericPrecision
  NumericFixed : (precision : Bits32) -> (scale : Int32) -> NumericPrecision

||| The text search configurations a search document is built with.
public export
data SearchConfig : Type where
  SearchSimple : SearchConfig
  SearchEnglish : SearchConfig

||| Whether an enumerated type's handles are a sequence (declared comparison order) or a set.
public export
data OrderState : Type where
  Ordered : OrderState
  Unordered : OrderState

||| The type of an attribute, a parameter or a literal: one of the schema description's `Type` kinds. A text's
||| patterns and byte bound, and the handles a column of an enumerated type admits, are refinements the
||| attribute's declaration carries; they are not part of the type, so two texts of different bounds compare.
public export
data ScalarTy : Type where
  TyBool : ScalarTy
  TyInt2 : ScalarTy
  TyInt4 : ScalarTy
  TyInt8 : ScalarTy
  ||| An `int8` of at least 0.
  TyNatural : ScalarTy
  TyFloat4 : ScalarTy
  TyFloat8 : ScalarTy
  TyMoney : ScalarTy
  TyDate : ScalarTy
  ||| A transaction-time timestamp: a `timestamptz` the database stamps, in microseconds.
  TyTimestamp : ScalarTy
  TyUuid : ScalarTy
  TyBytea : ScalarTy
  ||| A SHA-256 digest: exactly 32 bytes.
  TySha256 : ScalarTy
  TyInet : ScalarTy
  TyCidr : ScalarTy
  TyNumeric : NumericPrecision -> ScalarTy
  TyText : ScalarTy
  ||| A range over its endpoint type.
  TyRange : ScalarTy -> ScalarTy
  TyVector : (dimensions : Bits32) -> ScalarTy
  TySearch : SearchConfig -> ScalarTy
  ||| A refinement type `{ x : base | p }`, by name; its base and predicate are its declaration's.
  TyRefinement : QualName -> ScalarTy
  ||| A sum type, by name.
  TySum : QualName -> ScalarTy
  ||| One handle of an enumerated type, by name.
  TyEnum : QualName -> OrderState -> ScalarTy
  ||| A set of an enumerated type's handles.
  TySet : QualName -> ScalarTy

export
eqNumericPrecision : NumericPrecision -> NumericPrecision -> Bool
eqNumericPrecision NumericAny NumericAny = True
eqNumericPrecision (NumericFixed p1 s1) (NumericFixed p2 s2) = andB (p1 == p2) (s1 == s2)
eqNumericPrecision _ _ = False

export
eqSearchConfig : SearchConfig -> SearchConfig -> Bool
eqSearchConfig SearchSimple SearchSimple = True
eqSearchConfig SearchEnglish SearchEnglish = True
eqSearchConfig _ _ = False

export
eqOrderState : OrderState -> OrderState -> Bool
eqOrderState Ordered Ordered = True
eqOrderState Unordered Unordered = True
eqOrderState _ _ = False

export
eqScalarTy : ScalarTy -> ScalarTy -> Bool
eqScalarTy TyBool TyBool = True
eqScalarTy TyInt2 TyInt2 = True
eqScalarTy TyInt4 TyInt4 = True
eqScalarTy TyInt8 TyInt8 = True
eqScalarTy TyNatural TyNatural = True
eqScalarTy TyFloat4 TyFloat4 = True
eqScalarTy TyFloat8 TyFloat8 = True
eqScalarTy TyMoney TyMoney = True
eqScalarTy TyDate TyDate = True
eqScalarTy TyTimestamp TyTimestamp = True
eqScalarTy TyUuid TyUuid = True
eqScalarTy TyBytea TyBytea = True
eqScalarTy TySha256 TySha256 = True
eqScalarTy TyInet TyInet = True
eqScalarTy TyCidr TyCidr = True
eqScalarTy (TyNumeric a) (TyNumeric b) = eqNumericPrecision a b
eqScalarTy TyText TyText = True
eqScalarTy (TyRange a) (TyRange b) = eqScalarTy a b
eqScalarTy (TyVector a) (TyVector b) = a == b
eqScalarTy (TySearch a) (TySearch b) = eqSearchConfig a b
eqScalarTy (TyRefinement a) (TyRefinement b) = eqQualName a b
eqScalarTy (TySum a) (TySum b) = eqQualName a b
eqScalarTy (TyEnum a oa) (TyEnum b ob) = if eqOrderState oa ob then eqQualName a b else False
eqScalarTy (TySet a) (TySet b) = eqQualName a b
eqScalarTy _ _ = False

export
Eq NumericPrecision where
  (==) = eqNumericPrecision

export
Eq SearchConfig where
  (==) = eqSearchConfig

export
Eq OrderState where
  (==) = eqOrderState

export
Eq ScalarTy where
  (==) = eqScalarTy

||| A name spelt so that no two names share a spelling, whatever bytes they hold: its length in code points, a colon,
||| then the name.
public export
lengthPrefixed : String -> String
lengthPrefixed n = show (length n) ++ ":" ++ n

||| The one canonical text of a qualified name: injective, whatever bytes its parts hold.
public export
qualNameKey : QualName -> String
qualNameKey (MkQualName (MkSchemaName s) n) = lengthPrefixed s ++ lengthPrefixed n

||| The one canonical spelling of a scalar type: injective (two types share a spelling only if they are equal),
||| typmods included, a named type by its qualified name.
public export
scalarTyKey : ScalarTy -> String
scalarTyKey TyBool = "bool"
scalarTyKey TyInt2 = "int2"
scalarTyKey TyInt4 = "int4"
scalarTyKey TyInt8 = "int8"
scalarTyKey TyNatural = "natural"
scalarTyKey TyFloat4 = "float4"
scalarTyKey TyFloat8 = "float8"
scalarTyKey TyMoney = "money"
scalarTyKey TyDate = "date"
scalarTyKey TyTimestamp = "timestamp"
scalarTyKey TyUuid = "uuid"
scalarTyKey TyBytea = "bytea"
scalarTyKey TySha256 = "sha256"
scalarTyKey TyInet = "inet"
scalarTyKey TyCidr = "cidr"
scalarTyKey (TyNumeric NumericAny) = "numeric"
scalarTyKey (TyNumeric (NumericFixed p s)) = "numeric(" ++ show p ++ "," ++ show s ++ ")"
scalarTyKey TyText = "text"
scalarTyKey (TyRange t) = "range(" ++ scalarTyKey t ++ ")"
scalarTyKey (TyVector n) = "vector(" ++ show n ++ ")"
scalarTyKey (TySearch SearchSimple) = "search(simple)"
scalarTyKey (TySearch SearchEnglish) = "search(english)"
scalarTyKey (TyRefinement q) = "refinement(" ++ qualNameKey q ++ ")"
scalarTyKey (TySum q) = "sum(" ++ qualNameKey q ++ ")"
scalarTyKey (TyEnum q Ordered) = "enum(ordered," ++ qualNameKey q ++ ")"
scalarTyKey (TyEnum q Unordered) = "enum(unordered," ++ qualNameKey q ++ ")"
scalarTyKey (TySet q) = "set(" ++ qualNameKey q ++ ")"

||| Propositional equality of two scalar types, decided structurally.
public export
data SameScalarTy : ScalarTy -> ScalarTy -> Type where
  ScalarTysEqual : (0 prf : a = b) -> SameScalarTy a b
  ScalarTysDiffer : SameScalarTy a b

data SameNumeric : NumericPrecision -> NumericPrecision -> Type where
  NumericEqual : (0 prf : a = b) -> SameNumeric a b
  NumericDiffer : SameNumeric a b

sameNumeric : (a, b : NumericPrecision) -> SameNumeric a b
sameNumeric NumericAny NumericAny = NumericEqual Refl
sameNumeric (NumericFixed p1 s1) (NumericFixed p2 s2) = case decEq p1 p2 of
  No _ => NumericDiffer
  Yes pp => case decEq s1 s2 of
    No _ => NumericDiffer
    Yes ps => NumericEqual (rewrite pp in rewrite ps in Refl)
sameNumeric _ _ = NumericDiffer

lift1 : {0 f : a -> ScalarTy} -> {0 x, y : a} -> (0 prf : x = y) -> SameScalarTy (f x) (f y)
lift1 Refl = ScalarTysEqual Refl

export
sameScalarTy : (a, b : ScalarTy) -> SameScalarTy a b
sameScalarTy TyBool TyBool = ScalarTysEqual Refl
sameScalarTy TyInt2 TyInt2 = ScalarTysEqual Refl
sameScalarTy TyInt4 TyInt4 = ScalarTysEqual Refl
sameScalarTy TyInt8 TyInt8 = ScalarTysEqual Refl
sameScalarTy TyNatural TyNatural = ScalarTysEqual Refl
sameScalarTy TyFloat4 TyFloat4 = ScalarTysEqual Refl
sameScalarTy TyFloat8 TyFloat8 = ScalarTysEqual Refl
sameScalarTy TyMoney TyMoney = ScalarTysEqual Refl
sameScalarTy TyDate TyDate = ScalarTysEqual Refl
sameScalarTy TyTimestamp TyTimestamp = ScalarTysEqual Refl
sameScalarTy TyUuid TyUuid = ScalarTysEqual Refl
sameScalarTy TyBytea TyBytea = ScalarTysEqual Refl
sameScalarTy TySha256 TySha256 = ScalarTysEqual Refl
sameScalarTy TyInet TyInet = ScalarTysEqual Refl
sameScalarTy TyCidr TyCidr = ScalarTysEqual Refl
sameScalarTy (TyNumeric a) (TyNumeric b) = case sameNumeric a b of
  NumericEqual prf => lift1 {f = TyNumeric} prf
  NumericDiffer => ScalarTysDiffer
sameScalarTy TyText TyText = ScalarTysEqual Refl
sameScalarTy (TyRange a) (TyRange b) = case sameScalarTy a b of
  ScalarTysEqual prf => lift1 {f = TyRange} prf
  ScalarTysDiffer => ScalarTysDiffer
sameScalarTy (TyVector a) (TyVector b) = case decEq a b of
  Yes prf => lift1 {f = TyVector} prf
  No _ => ScalarTysDiffer
sameScalarTy (TySearch SearchSimple) (TySearch SearchSimple) = ScalarTysEqual Refl
sameScalarTy (TySearch SearchEnglish) (TySearch SearchEnglish) = ScalarTysEqual Refl
sameScalarTy (TyRefinement a) (TyRefinement b) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = TyRefinement} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TySum a) (TySum b) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = TySum} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TyEnum a Ordered) (TyEnum b Ordered) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = \q => TyEnum q Ordered} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TyEnum a Unordered) (TyEnum b Unordered) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = \q => TyEnum q Unordered} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TySet a) (TySet b) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = TySet} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy _ _ = ScalarTysDiffer

------------------------------------------------------------------------------
-- Attributes and headings
------------------------------------------------------------------------------

||| How an attribute of a base relation gets its value.
public export
data FieldMode : Type where
  ||| The caller gives it.
  Caller : FieldMode
  ||| The transaction-time timestamp of the writing transaction.
  CommitTimestamp : FieldMode
  ||| A computed attribute: an expression over the row's other attributes.
  Computed : FieldMode
  ||| Kept by the update program's delta rules.
  Maintained : FieldMode
  ||| An aggregate the update program keeps, from a start value.
  MaintainedAggregate : FieldMode
  ||| A position in a sequence: the caller gives it (positions are dense).
  Position : FieldMode

export
eqFieldMode : FieldMode -> FieldMode -> Bool
eqFieldMode Caller Caller = True
eqFieldMode CommitTimestamp CommitTimestamp = True
eqFieldMode Computed Computed = True
eqFieldMode Maintained Maintained = True
eqFieldMode MaintainedAggregate MaintainedAggregate = True
eqFieldMode Position Position = True
eqFieldMode _ _ = False

export
Eq FieldMode where
  (==) = eqFieldMode

||| Whether the caller writes the attribute.
public export
callerWrites : FieldMode -> Bool
callerWrites Caller = True
callerWrites CommitTimestamp = False
callerWrites Computed = False
callerWrites Maintained = False
callerWrites MaintainedAggregate = False
callerWrites Position = True

||| An attribute: its name, its type and how it gets its value.
public export
record FieldSpec where
  constructor MkFieldSpec
  fieldName : String
  fieldTy : ScalarTy
  fieldMode : FieldMode

export
eqFieldSpec : FieldSpec -> FieldSpec -> Bool
eqFieldSpec (MkFieldSpec n1 t1 m1) (MkFieldSpec n2 t2 m2) =
  if eqFieldMode m1 m2 then (if n1 == n2 then eqScalarTy t1 t2 else False) else False

export
Eq FieldSpec where
  (==) = eqFieldSpec

||| A relation's heading: its qualified name and its attributes, in the order of their names' bytes.
public export
record Heading where
  constructor MkHeading
  relation : QualName
  attributes : List FieldSpec

eqFieldSpecs : List FieldSpec -> List FieldSpec -> Bool
eqFieldSpecs [] [] = True
eqFieldSpecs (x :: xs) (y :: ys) = if eqFieldSpec x y then eqFieldSpecs xs ys else False
eqFieldSpecs _ _ = False

export
eqHeading : Heading -> Heading -> Bool
eqHeading (MkHeading q1 a1) (MkHeading q2 a2) = if eqQualName q1 q2 then eqFieldSpecs a1 a2 else False

export
Eq Heading where
  (==) = eqHeading

||| The attribute of a name in a list of attributes.
public export
lookupAttribute : String -> List FieldSpec -> Lookup FieldSpec
lookupAttribute _ [] = Missing
lookupAttribute n (f :: fs) = if fieldName f == n then Found f else lookupAttribute n fs

||| The attribute of a name in a heading.
public export
headingAttribute : Heading -> String -> Lookup FieldSpec
headingAttribute h n = lookupAttribute n (attributes h)

||| Whether a list of names holds no name twice: sorted (a stable merge sort), then each name compared with the next,
||| O(n log n).
public export
distinctNames : List String -> Bool
distinctNames names = adjacentDiffer (sortNames (length names) (map (\n => [n]) names))
  where
    merge : Nat -> List String -> List String -> List String
    merge Z as bs = as ++ bs
    merge (S f) [] bs = bs
    merge (S f) as [] = as
    merge (S f) (a :: as) (b :: bs) = if b < a then b :: merge f (a :: as) bs else a :: merge f as (b :: bs)
    pairs : List (List String) -> List (List String)
    pairs (a :: b :: rest) = merge (length a + length b) a b :: pairs rest
    pairs rest = rest
    -- fuel: the number of runs halves each round
    sortNames : Nat -> List (List String) -> List String
    sortNames _ [] = []
    sortNames _ [run] = run
    sortNames Z runs = concat runs
    sortNames (S f) runs = sortNames f (pairs runs)
    adjacentDiffer : List String -> Bool
    adjacentDiffer (a :: b :: rest) = if a == b then False else adjacentDiffer (b :: rest)
    adjacentDiffer _ = True

||| The names of a list of attributes, in order.
public export
attributeNames : List FieldSpec -> List String
attributeNames [] = []
attributeNames (f :: fs) = fieldName f :: attributeNames fs

------------------------------------------------------------------------------
-- Relations, cardinality, operations, capabilities
------------------------------------------------------------------------------

||| How a relation is written: a derived relation (by its rules), an insert-only base relation, or a mutable one.
public export
data WriteMode : Type where
  Derived : WriteMode
  InsertOnly : WriteMode
  Mutable : WriteMode

export
eqWriteMode : WriteMode -> WriteMode -> Bool
eqWriteMode Derived Derived = True
eqWriteMode InsertOnly InsertOnly = True
eqWriteMode Mutable Mutable = True
eqWriteMode _ _ = False

export
Eq WriteMode where
  (==) = eqWriteMode

||| Whether an update program may insert into a relation of the mode.
public export
insertable : WriteMode -> Bool
insertable Derived = False
insertable InsertOnly = True
insertable Mutable = True

||| Whether an update program may update or delete rows of a relation of the mode.
public export
updatable : WriteMode -> Bool
updatable Mutable = True
updatable _ = False

||| How many rows a nested relation or a query yields: exactly one, or any number.
public export
data Cardinality : Type where
  One : Cardinality
  Many : Cardinality

export
eqCardinality : Cardinality -> Cardinality -> Bool
eqCardinality One One = True
eqCardinality Many Many = True
eqCardinality _ _ = False

export
Eq Cardinality where
  (==) = eqCardinality

||| How a recursive rule uses its own relation: not at all, or positively (never under an antijoin).
public export
data SelfUse : Type where
  NoSelf : SelfUse
  PositiveSelf : SelfUse

export
eqSelfUse : SelfUse -> SelfUse -> Bool
eqSelfUse NoSelf NoSelf = True
eqSelfUse PositiveSelf PositiveSelf = True
eqSelfUse _ _ = False

export
Eq SelfUse where
  (==) = eqSelfUse

||| The operations a policy authorizes on a relation.
public export
data Op : Type where
  Read : Op
  Insert : Op
  Update : Op
  Delete : Op

export
opIndex : Op -> Bits8
opIndex Read = 0
opIndex Insert = 1
opIndex Update = 2
opIndex Delete = 3

export
Eq Op where
  a == b = opIndex a == opIndex b

export
Ord Op where
  compare a b = compare (opIndex a) (opIndex b)

||| What a program does when called: one statement's rows, a page of them, an update program's call, a bulk load, or
||| a watch of changes.
public export
data Cap : Type where
  CapRead : Cap
  CapPage : Cap
  CapWrite : Cap
  CapLoad : Cap
  CapWatch : Cap

export
capIndex : Cap -> Bits8
capIndex CapRead = 0
capIndex CapPage = 1
capIndex CapWrite = 2
capIndex CapLoad = 3
capIndex CapWatch = 4

export
Eq Cap where
  a == b = capIndex a == capIndex b

export
Ord Cap where
  compare a b = compare (capIndex a) (capIndex b)

||| Whether a program of the capability writes.
public export
capWrites : Cap -> Bool
capWrites CapWrite = True
capWrites CapLoad = True
capWrites _ = False

------------------------------------------------------------------------------
-- Declarations and where they were written
------------------------------------------------------------------------------

||| The kinds of declaration a schema description holds.
public export
data DeclKind : Type where
  DeclSchema : DeclKind
  DeclRefinement : DeclKind
  DeclEnumeration : DeclKind
  DeclSum : DeclKind
  DeclRelation : DeclKind
  DeclConstraint : DeclKind
  DeclLockGroup : DeclKind
  DeclFunction : DeclKind
  DeclClaims : DeclKind
  DeclPolicy : DeclKind
  DeclQuery : DeclKind
  DeclUpdateProgram : DeclKind
  DeclPrincipal : DeclKind
  DeclLoginRole : DeclKind
  DeclEndpoint : DeclKind
  DeclFlow : DeclKind

public export
declKindIndex : DeclKind -> Bits8
declKindIndex DeclSchema = 0
declKindIndex DeclRefinement = 1
declKindIndex DeclEnumeration = 2
declKindIndex DeclSum = 3
declKindIndex DeclRelation = 4
declKindIndex DeclConstraint = 5
declKindIndex DeclLockGroup = 6
declKindIndex DeclFunction = 7
declKindIndex DeclClaims = 8
declKindIndex DeclPolicy = 9
declKindIndex DeclQuery = 10
declKindIndex DeclUpdateProgram = 11
declKindIndex DeclPrincipal = 12
declKindIndex DeclLoginRole = 13
declKindIndex DeclEndpoint = 14
declKindIndex DeclFlow = 15

||| Every declaration kind, in index order.
public export
allDeclKinds : List DeclKind
allDeclKinds =
  [ DeclSchema, DeclRefinement, DeclEnumeration, DeclSum, DeclRelation, DeclConstraint, DeclLockGroup, DeclFunction
  , DeclClaims, DeclPolicy, DeclQuery, DeclUpdateProgram, DeclPrincipal, DeclLoginRole, DeclEndpoint, DeclFlow ]

||| The declaration kind of an index (the inverse of `declKindIndex`).
export
declKindFromIndex : Bits8 -> Lookup DeclKind
declKindFromIndex i = go allDeclKinds
  where
    go : List DeclKind -> Lookup DeclKind
    go [] = Missing
    go (k :: ks) = if declKindIndex k == i then Found k else go ks

export
Eq DeclKind where
  a == b = declKindIndex a == declKindIndex b

export
Ord DeclKind where
  compare a b = compare (declKindIndex a) (declKindIndex b)

||| The words a refusal names a kind by.
public export
declKindWord : DeclKind -> String
declKindWord DeclSchema = "schema layer"
declKindWord DeclRefinement = "refinement type"
declKindWord DeclEnumeration = "enumerated type"
declKindWord DeclSum = "sum type"
declKindWord DeclRelation = "relation"
declKindWord DeclConstraint = "integrity constraint"
declKindWord DeclLockGroup = "lock group"
declKindWord DeclFunction = "function"
declKindWord DeclClaims = "claims"
declKindWord DeclPolicy = "policy"
declKindWord DeclQuery = "query"
declKindWord DeclUpdateProgram = "update program"
declKindWord DeclPrincipal = "principal"
declKindWord DeclLoginRole = "login role"
declKindWord DeclEndpoint = "endpoint"
declKindWord DeclFlow = "flow"

||| The namespaces of declaration names: relations, queries and update programs share one (a principal names each
||| by name);
||| every other kind is its own.
public export
data Namespace : Type where
  ProgramsAndRelations : Namespace
  OwnNamespace : DeclKind -> Namespace

export
declNamespace : DeclKind -> Namespace
declNamespace DeclRelation = ProgramsAndRelations
declNamespace DeclQuery = ProgramsAndRelations
declNamespace DeclUpdateProgram = ProgramsAndRelations
declNamespace k = OwnNamespace k

export
Eq Namespace where
  ProgramsAndRelations == ProgramsAndRelations = True
  OwnNamespace a == OwnNamespace b = a == b
  _ == _ = False

||| One segment of a path from a JSON value down to a value inside it: a member of an object, by its name, or an element of an
||| array, by its position.
public export
data JsonSegment : Type where
  AtKey : String -> JsonSegment
  AtIndex : Nat -> JsonSegment

export
Eq JsonSegment where
  AtKey a == AtKey b = a == b
  AtIndex a == AtIndex b = a == b
  _ == _ = False

||| A path from a JSON value's root down to a value inside it, root first. A node of the schema description is named
||| by its path under `description`.
public export
JsonPath : Type
JsonPath = List JsonSegment

||| A declaration of the schema description, by kind and qualified name.
public export
record DeclPath where
  constructor MkDeclPath
  declKind : DeclKind
  declName : QualName

export
Eq DeclPath where
  MkDeclPath k1 n1 == MkDeclPath k2 n2 = if k1 == k2 then eqQualName n1 n2 else False

||| The one canonical text of a declaration: its kind's index and its qualified name's key, injective.
public export
declPathKey : DeclPath -> String
declPathKey (MkDeclPath k n) = show (declKindIndex k) ++ ":" ++ qualNameKey n

export
Ord DeclPath where
  compare (MkDeclPath k1 n1) (MkDeclPath k2 n2) = case compare k1 k2 of
    EQ => compareQualName n1 n2
    o => o

||| Where a node was written: a file by its path from the project root, and a 1-based line and column.
public export
record SourceSpan where
  constructor MkSourceSpan
  file : String
  line : Bits32
  column : Bits32

export
Eq SourceSpan where
  MkSourceSpan f1 l1 c1 == MkSourceSpan f2 l2 c2 = if l1 == l2 then (if c1 == c2 then f1 == f2 else False) else False

||| Propositional equality of two headings, decided: the qualified name, then each attribute's name, type and mode.
public export
data SameHeading : Heading -> Heading -> Type where
  HeadingsEqual : (0 prf : a = b) -> SameHeading a b
  HeadingsDiffer : SameHeading a b

data SameFieldMode : FieldMode -> FieldMode -> Type where
  FieldModesEqual : (0 prf : a = b) -> SameFieldMode a b
  FieldModesDiffer : SameFieldMode a b

sameFieldMode : (a, b : FieldMode) -> SameFieldMode a b
sameFieldMode Caller Caller = FieldModesEqual Refl
sameFieldMode CommitTimestamp CommitTimestamp = FieldModesEqual Refl
sameFieldMode Computed Computed = FieldModesEqual Refl
sameFieldMode Maintained Maintained = FieldModesEqual Refl
sameFieldMode MaintainedAggregate MaintainedAggregate = FieldModesEqual Refl
sameFieldMode Position Position = FieldModesEqual Refl
sameFieldMode _ _ = FieldModesDiffer

data SameFields : List FieldSpec -> List FieldSpec -> Type where
  FieldsEqual : (0 prf : a = b) -> SameFields a b
  FieldsDiffer : SameFields a b

sameFields : (a, b : List FieldSpec) -> SameFields a b
sameFields [] [] = FieldsEqual Refl
sameFields (MkFieldSpec n1 t1 m1 :: xs) (MkFieldSpec n2 t2 m2 :: ys) =
  case sameString n1 n2 of
    StringsDiffer => FieldsDiffer
    StringsEqual pn => case sameScalarTy t1 t2 of
      ScalarTysDiffer => FieldsDiffer
      ScalarTysEqual pt => case sameFieldMode m1 m2 of
        FieldModesDiffer => FieldsDiffer
        FieldModesEqual pm => case sameFields xs ys of
          FieldsDiffer => FieldsDiffer
          FieldsEqual pr => FieldsEqual (rewrite pn in rewrite pt in rewrite pm in rewrite pr in Refl)
sameFields _ _ = FieldsDiffer

export
sameHeading : (a, b : Heading) -> SameHeading a b
sameHeading (MkHeading q1 f1) (MkHeading q2 f2) = case sameQualName q1 q2 of
  QualNamesDiffer => HeadingsDiffer
  QualNamesEqual pq => case sameFields f1 f2 of
    FieldsDiffer => HeadingsDiffer
    FieldsEqual pf => HeadingsEqual (rewrite pq in rewrite pf in Refl)
