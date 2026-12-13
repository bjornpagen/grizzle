module Grizzle.Types

import Decidable.Equality
import Grizzle.Base.Prelude

%default total

-- Strict boolean conjunction so type-level predicates reduce without Lazy.
public export
andBool : Bool -> Bool -> Bool
andBool True b = b
andBool False _ = False

public export
record SchemaName where
  constructor MkSchemaName
  raw : String

export
Eq SchemaName where
  MkSchemaName a == MkSchemaName b = a == b

export
Ord SchemaName where
  compare (MkSchemaName a) (MkSchemaName b) = compare a b

public export
record QualName where
  constructor MkQualName
  schema : SchemaName
  name : String

export
Eq QualName where
  MkQualName s1 n1 == MkQualName s2 n2 = andBool (s1 == s2) (n1 == n2)

export
Ord QualName where
  compare (MkQualName s1 n1) (MkQualName s2 n2) =
    case compare s1 s2 of { EQ => compare n1 n2; ord => ord }

public export
data SameQualName : (a, b : QualName) -> Type where
  ReflQualName : SameQualName a a
  DiffQualName : SameQualName a b

export
sameQualName : (a, b : QualName) -> SameQualName a b
sameQualName (MkQualName (MkSchemaName s1) n1) (MkQualName (MkSchemaName s2) n2) =
  case decEq s1 s2 of
    No _ => DiffQualName
    Yes Refl => case decEq n1 n2 of { Yes Refl => ReflQualName; No _ => DiffQualName }

public export
record PrincipalId where
  constructor MkPrincipalId
  raw : String

export
Eq PrincipalId where
  MkPrincipalId a == MkPrincipalId b = a == b

export
Ord PrincipalId where
  compare (MkPrincipalId a) (MkPrincipalId b) = compare a b

public export
data DeclKind : Type where
  KindDomain : DeclKind
  KindRoster : DeclKind
  KindVariant : DeclKind
  KindRelation : DeclKind
  KindConstraint : DeclKind
  KindLockGroup : DeclKind
  KindClaims : DeclKind
  KindPolicy : DeclKind
  KindQuery : DeclKind
  KindWrite : DeclKind
  KindRole : DeclKind
  KindLogin : DeclKind
  KindEndpoint : DeclKind
  KindMcp : DeclKind
  KindFlow : DeclKind
  KindFn : DeclKind

declKindTag : DeclKind -> Bits8
declKindTag KindDomain = 0
declKindTag KindRoster = 1
declKindTag KindVariant = 2
declKindTag KindRelation = 3
declKindTag KindConstraint = 4
declKindTag KindLockGroup = 5
declKindTag KindClaims = 6
declKindTag KindPolicy = 7
declKindTag KindQuery = 8
declKindTag KindWrite = 9
declKindTag KindRole = 10
declKindTag KindLogin = 11
declKindTag KindEndpoint = 12
declKindTag KindMcp = 13
declKindTag KindFlow = 14
declKindTag KindFn = 15

export
Eq DeclKind where
  a == b = declKindTag a == declKindTag b

export
Ord DeclKind where
  compare a b = compare (declKindTag a) (declKindTag b)

public export
record DeclPath where
  constructor MkDeclPath
  schema : SchemaName
  kind : DeclKind
  name : String
  members : List String

public export
childPath : DeclPath -> String -> DeclPath
childPath (MkDeclPath sc kd nm ms) seg = MkDeclPath sc kd nm (ms ++ [seg])

eqStrings : List String -> List String -> Bool
eqStrings [] [] = True
eqStrings (x :: xs) (y :: ys) = if x == y then eqStrings xs ys else False
eqStrings _ _ = False

cmpStrings : List String -> List String -> Ordering
cmpStrings [] [] = EQ
cmpStrings [] (_ :: _) = LT
cmpStrings (_ :: _) [] = GT
cmpStrings (x :: xs) (y :: ys) =
  case compare x y of { EQ => cmpStrings xs ys; ord => ord }

export
Eq DeclPath where
  MkDeclPath s1 k1 n1 m1 == MkDeclPath s2 k2 n2 m2 =
    andBool (s1 == s2) (andBool (k1 == k2) (andBool (n1 == n2) (eqStrings m1 m2)))

export
Ord DeclPath where
  compare (MkDeclPath s1 k1 n1 m1) (MkDeclPath s2 k2 n2 m2) =
    case compare s1 s2 of
      EQ => case compare k1 k2 of
        EQ => case compare n1 n2 of { EQ => cmpStrings m1 m2; ord => ord }
        ord => ord
      ord => ord

public export
record SpanPos where
  constructor MkSpanPos
  line : Bits32
  col : Bits32

export
Eq SpanPos where
  MkSpanPos l1 c1 == MkSpanPos l2 c2 = andBool (l1 == l2) (c1 == c2)

public export
data SourceSpan : Type where
  FileSpan : (file : String) -> (start : SpanPos) -> (end : SpanPos) -> SourceSpan
  SyntheticSpan : (origin : String) -> SourceSpan

export
Eq SourceSpan where
  FileSpan f1 s1 e1 == FileSpan f2 s2 e2 = andBool (f1 == f2) (andBool (s1 == s2) (e1 == e2))
  SyntheticSpan o1 == SyntheticSpan o2 = o1 == o2
  _ == _ = False

public export
data Cardinality : Type where
  One : Cardinality
  Many : Cardinality

public export
combineCardinality : Cardinality -> Cardinality -> Cardinality
combineCardinality One One = One
combineCardinality _ _ = Many

export
Eq Cardinality where
  One == One = True
  Many == Many = True
  _ == _ = False

public export
data WriteMode : Type where
  Derived : WriteMode
  InsertOnly : WriteMode
  Mutable : WriteMode

public export
canInsert : WriteMode -> Bool
canInsert Derived = False
canInsert InsertOnly = True
canInsert Mutable = True

public export
canMutate : WriteMode -> Bool
canMutate Derived = False
canMutate InsertOnly = False
canMutate Mutable = True

public export
MustBeInsertable : WriteMode -> Type
MustBeInsertable m = canInsert m = True

public export
MustBeUpdatable : WriteMode -> Type
MustBeUpdatable m = canMutate m = True

writeModeTag : WriteMode -> Bits8
writeModeTag Derived = 0
writeModeTag InsertOnly = 1
writeModeTag Mutable = 2

export
Eq WriteMode where
  a == b = writeModeTag a == writeModeTag b

public export
data OrderState : Type where
  Unordered : OrderState
  Ordered : OrderState

export
Eq OrderState where
  Unordered == Unordered = True
  Ordered == Ordered = True
  _ == _ = False

-- Type-level bit ensuring recursive rules reference self only positively.
public export
data SelfUse : Type where
  NoSelf : SelfUse
  PosSelf : SelfUse

public export
combineSelfUse : SelfUse -> SelfUse -> SelfUse
combineSelfUse NoSelf y = y
combineSelfUse PosSelf _ = PosSelf

export
Eq SelfUse where
  NoSelf == NoSelf = True
  PosSelf == PosSelf = True
  _ == _ = False

public export
data Op : Type where
  Read : Op
  Insert : Op
  Update : Op
  Delete : Op

public export
isWriteOp : Op -> Bool
isWriteOp Read = False
isWriteOp _ = True

opTag : Op -> Bits8
opTag Read = 0
opTag Insert = 1
opTag Update = 2
opTag Delete = 3

export
Eq Op where
  a == b = opTag a == opTag b

export
Ord Op where
  compare a b = compare (opTag a) (opTag b)

-- Program execution capability indexing Program.
public export
data Cap : Type where
  CapRead : Cap
  CapPage : Cap
  CapWrite : Cap
  CapLoad : Cap
  CapWatch : Cap

public export
capIsReadOnly : Cap -> Bool
capIsReadOnly CapRead = True
capIsReadOnly CapPage = True
capIsReadOnly CapWatch = True
capIsReadOnly CapWrite = False
capIsReadOnly CapLoad = False

public export
capIsPipelined : Cap -> Bool
capIsPipelined CapRead = True
capIsPipelined CapPage = True
capIsPipelined CapWrite = True
capIsPipelined CapLoad = False
capIsPipelined CapWatch = False

capTag : Cap -> Bits8
capTag CapRead = 0
capTag CapPage = 1
capTag CapWrite = 2
capTag CapLoad = 3
capTag CapWatch = 4

export
Eq Cap where
  a == b = capTag a == capTag b

export
Ord Cap where
  compare a b = compare (capTag a) (capTag b)

public export
data NumericMod : Type where
  NumUnbounded : NumericMod
  NumFixed : (precision : Bits32) -> (scale : Bits32) -> NumericMod

public export
ValidNumericPrecision : Bits32 -> Type
ValidNumericPrecision p = (Le32 1 p, Le32 p 1000)

public export
validNumericMod : NumericMod -> Bool
validNumericMod NumUnbounded = True
validNumericMod (NumFixed p s) = andBool (1 <= p) (andBool (p <= 1000) (s <= p))

public export
data RangeBase : Type where
  RangeInt32 : RangeBase
  RangeInt64 : RangeBase
  RangeNumeric : NumericMod -> RangeBase
  RangeDate : RangeBase
  RangeTimestamptz : RangeBase
  RangeWallTimestamp : RangeBase

public export
data ScalarTy : Type where
  TyBool : ScalarTy
  TyInt16 : ScalarTy
  TyInt32 : ScalarTy
  TyInt64 : ScalarTy
  TyFloat32 : ScalarTy
  TyFloat64 : ScalarTy
  TyNumeric : NumericMod -> ScalarTy
  TyText : ScalarTy
  TyBytes : ScalarTy
  TyDigest : ScalarTy
  TyUuid : ScalarTy
  TyDate : ScalarTy
  TyWallTime : ScalarTy
  TyWallTimestamp : ScalarTy
  TyTimestamptz : ScalarTy
  TyInterval : ScalarTy
  TyJsonb : ScalarTy
  TyXml : ScalarTy
  TySearchDoc : ScalarTy
  TySearchQuery : ScalarTy
  TyRange : RangeBase -> ScalarTy
  TyArray : ScalarTy -> ScalarTy
  TyDomain : QualName -> ScalarTy -> ScalarTy
  TyRoster : QualName -> OrderState -> ScalarTy
  TyVariant : QualName -> ScalarTy

public export
baseScalarTy : ScalarTy -> ScalarTy
baseScalarTy (TyDomain _ inner) = baseScalarTy inner
baseScalarTy ty = ty

public export
data SameScalarTy : (a, b : ScalarTy) -> Type where
  ReflScalarTy : SameScalarTy a a
  DiffScalarTy : SameScalarTy a b

export
sameScalarTy : (a, b : ScalarTy) -> SameScalarTy a b
sameScalarTy TyBool TyBool = ReflScalarTy
sameScalarTy TyInt16 TyInt16 = ReflScalarTy
sameScalarTy TyInt32 TyInt32 = ReflScalarTy
sameScalarTy TyInt64 TyInt64 = ReflScalarTy
sameScalarTy TyFloat32 TyFloat32 = ReflScalarTy
sameScalarTy TyFloat64 TyFloat64 = ReflScalarTy
sameScalarTy (TyNumeric NumUnbounded) (TyNumeric NumUnbounded) = ReflScalarTy
sameScalarTy (TyNumeric (NumFixed p1 s1)) (TyNumeric (NumFixed p2 s2)) =
  case decEq p1 p2 of
    No _ => DiffScalarTy
    Yes Refl => case decEq s1 s2 of { Yes Refl => ReflScalarTy; No _ => DiffScalarTy }
sameScalarTy TyText TyText = ReflScalarTy
sameScalarTy TyBytes TyBytes = ReflScalarTy
sameScalarTy TyDigest TyDigest = ReflScalarTy
sameScalarTy TyUuid TyUuid = ReflScalarTy
sameScalarTy TyDate TyDate = ReflScalarTy
sameScalarTy TyWallTime TyWallTime = ReflScalarTy
sameScalarTy TyWallTimestamp TyWallTimestamp = ReflScalarTy
sameScalarTy TyTimestamptz TyTimestamptz = ReflScalarTy
sameScalarTy TyInterval TyInterval = ReflScalarTy
sameScalarTy TyJsonb TyJsonb = ReflScalarTy
sameScalarTy TyXml TyXml = ReflScalarTy
sameScalarTy TySearchDoc TySearchDoc = ReflScalarTy
sameScalarTy TySearchQuery TySearchQuery = ReflScalarTy
sameScalarTy (TyRange RangeInt32) (TyRange RangeInt32) = ReflScalarTy
sameScalarTy (TyRange RangeInt64) (TyRange RangeInt64) = ReflScalarTy
sameScalarTy (TyRange (RangeNumeric NumUnbounded)) (TyRange (RangeNumeric NumUnbounded)) = ReflScalarTy
sameScalarTy (TyRange (RangeNumeric (NumFixed p1 s1))) (TyRange (RangeNumeric (NumFixed p2 s2))) =
  case decEq p1 p2 of
    No _ => DiffScalarTy
    Yes Refl => case decEq s1 s2 of { Yes Refl => ReflScalarTy; No _ => DiffScalarTy }
sameScalarTy (TyRange RangeDate) (TyRange RangeDate) = ReflScalarTy
sameScalarTy (TyRange RangeTimestamptz) (TyRange RangeTimestamptz) = ReflScalarTy
sameScalarTy (TyRange RangeWallTimestamp) (TyRange RangeWallTimestamp) = ReflScalarTy
sameScalarTy (TyArray t1) (TyArray t2) =
  case sameScalarTy t1 t2 of { ReflScalarTy => ReflScalarTy; DiffScalarTy => DiffScalarTy }
sameScalarTy (TyDomain q1 t1) (TyDomain q2 t2) =
  case sameQualName q1 q2 of
    DiffQualName => DiffScalarTy
    ReflQualName => case sameScalarTy t1 t2 of { ReflScalarTy => ReflScalarTy; DiffScalarTy => DiffScalarTy }
sameScalarTy (TyRoster q1 Unordered) (TyRoster q2 Unordered) =
  case sameQualName q1 q2 of { ReflQualName => ReflScalarTy; DiffQualName => DiffScalarTy }
sameScalarTy (TyRoster q1 Ordered) (TyRoster q2 Ordered) =
  case sameQualName q1 q2 of { ReflQualName => ReflScalarTy; DiffQualName => DiffScalarTy }
sameScalarTy (TyVariant q1) (TyVariant q2) =
  case sameQualName q1 q2 of { ReflQualName => ReflScalarTy; DiffQualName => DiffScalarTy }
sameScalarTy _ _ = DiffScalarTy

export
Eq ScalarTy where
  a == b = case sameScalarTy a b of { ReflScalarTy => True; DiffScalarTy => False }

public export
data FieldMode : Type where
  ModeInsertOnly : FieldMode
  ModeMutable : FieldMode
  ModeComputed : FieldMode
  ModeTxTimestamp : FieldMode
  ModeUpdateTimestamp : FieldMode
  ModeSequence : FieldMode
  ModeDerived : FieldMode
  ModeMultiplicity : FieldMode

public export
isCallerInsertable : FieldMode -> Bool
isCallerInsertable ModeInsertOnly = True
isCallerInsertable ModeMutable = True
isCallerInsertable _ = False

public export
isCallerUpdatable : FieldMode -> Bool
isCallerUpdatable ModeMutable = True
isCallerUpdatable _ = False

public export
isSystemFilled : FieldMode -> Bool
isSystemFilled ModeComputed = True
isSystemFilled ModeTxTimestamp = True
isSystemFilled ModeUpdateTimestamp = True
isSystemFilled ModeSequence = True
isSystemFilled ModeMultiplicity = True
isSystemFilled _ = False

fieldModeTag : FieldMode -> Bits8
fieldModeTag ModeInsertOnly = 0
fieldModeTag ModeMutable = 1
fieldModeTag ModeComputed = 2
fieldModeTag ModeTxTimestamp = 3
fieldModeTag ModeUpdateTimestamp = 4
fieldModeTag ModeSequence = 5
fieldModeTag ModeDerived = 6
fieldModeTag ModeMultiplicity = 7

export
Eq FieldMode where
  a == b = fieldModeTag a == fieldModeTag b

public export
record FieldSpec where
  constructor MkFieldSpec
  name : String
  ty : ScalarTy
  mode : FieldMode

export
Eq FieldSpec where
  MkFieldSpec n1 t1 m1 == MkFieldSpec n2 t2 m2 =
    andBool (n1 == n2) (andBool (t1 == t2) (m1 == m2))

eqFields : List FieldSpec -> List FieldSpec -> Bool
eqFields [] [] = True
eqFields (x :: xs) (y :: ys) = if x == y then eqFields xs ys else False
eqFields _ _ = False

-- Nominal schema-qualified heading of a base or derived relation.
public export
record Heading where
  constructor MkHeading
  qual : QualName
  fields : List FieldSpec

export
Eq Heading where
  MkHeading q1 fs1 == MkHeading q2 fs2 = andBool (q1 == q2) (eqFields fs1 fs2)

public export
fieldNamesList : List FieldSpec -> List String
fieldNamesList [] = []
fieldNamesList (MkFieldSpec nm _ _ :: fs) = nm :: fieldNamesList fs

public export
fieldNames : Heading -> List String
fieldNames (MkHeading _ fs) = fieldNamesList fs

public export
data FieldLookup : Type where
  FieldFound : FieldSpec -> FieldLookup
  FieldMissing : FieldLookup

public export
lookupFieldList : String -> List FieldSpec -> FieldLookup
lookupFieldList _ [] = FieldMissing
lookupFieldList target (f@(MkFieldSpec nm _ _) :: fs) =
  if nm == target then FieldFound f else lookupFieldList target fs

public export
lookupField : String -> Heading -> FieldLookup
lookupField target (MkHeading _ fs) = lookupFieldList target fs

public export
ColProof : Heading -> String -> FieldSpec -> Type
ColProof h col spec = lookupField col h = FieldFound spec

public export
data TyLookup : Type where
  TyFound : ScalarTy -> TyLookup
  TyMissing : TyLookup

public export
fieldLookupTy : FieldLookup -> TyLookup
fieldLookupTy (FieldFound (MkFieldSpec _ ty _)) = TyFound ty
fieldLookupTy FieldMissing = TyMissing

public export
lookupFieldTy : String -> Heading -> TyLookup
lookupFieldTy col h = fieldLookupTy (lookupField col h)

public export
HasCol : Heading -> String -> ScalarTy -> Type
HasCol h col ty = lookupFieldTy col h = TyFound ty

export
colProofHasCol :
  {0 h : Heading} -> {0 col : String} -> {0 spec : FieldSpec} ->
  ColProof h col spec -> HasCol h col spec.ty
colProofHasCol {spec = MkFieldSpec _ _ _} prf = rewrite prf in Refl

public export
hasFieldName : String -> List FieldSpec -> Bool
hasFieldName _ [] = False
hasFieldName target (MkFieldSpec nm _ _ :: fs) =
  if nm == target then True else hasFieldName target fs

public export
noDupFields : List FieldSpec -> Bool
noDupFields [] = True
noDupFields (MkFieldSpec nm _ _ :: fs) =
  if hasFieldName nm fs then False else noDupFields fs

public export
NoDupHeading : Heading -> Type
NoDupHeading (MkHeading _ fs) = noDupFields fs = True

public export
hasStr : String -> List String -> Bool
hasStr _ [] = False
hasStr target (s :: ss) = if s == target then True else hasStr target ss

public export
noDupNames : List String -> Bool
noDupNames [] = True
noDupNames (s :: ss) = if hasStr s ss then False else noDupNames ss

public export
allColsIn : List String -> Heading -> Bool
allColsIn [] _ = True
allColsIn (c :: cs) h@(MkHeading _ fs) =
  if hasFieldName c fs then allColsIn cs h else False

public export
SubHeading : List String -> Heading -> Type
SubHeading cols h = andBool (allColsIn cols h) (noDupNames cols) = True

public export
fieldLookupWritable : FieldLookup -> Bool
fieldLookupWritable (FieldFound (MkFieldSpec _ _ md)) = isCallerInsertable md
fieldLookupWritable FieldMissing = False

public export
fieldLookupMutable : FieldLookup -> Bool
fieldLookupMutable (FieldFound (MkFieldSpec _ _ md)) = isCallerUpdatable md
fieldLookupMutable FieldMissing = False

public export
isWritableCol : Heading -> String -> Bool
isWritableCol h col = fieldLookupWritable (lookupField col h)

public export
isMutableCol : WriteMode -> Heading -> String -> Bool
isMutableCol m h col = andBool (canMutate m) (fieldLookupMutable (lookupField col h))

public export
MustBeWritable : Heading -> String -> Type
MustBeWritable h col = isWritableCol h col = True

public export
MustBeMutableCol : WriteMode -> Heading -> String -> Type
MustBeMutableCol m h col = isMutableCol m h col = True
