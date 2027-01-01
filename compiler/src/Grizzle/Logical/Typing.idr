||| SIGNATURE (frozen for the shared interface; the body is Logical.Build's term typer, moved): the one term typer,
||| below Check. ONLY the checker calls it (Check.Schema's feature modules, Check.Program): each term is typed ONCE and
||| the catalogue stores the result; Logical.Build and every sink read the typed values and never import this module.
||| Imports Logical.Expr and Logical.Tuple, never Check, never the description beyond ExprDesc and TypeDesc.
module Grizzle.Logical.Typing

import Data.List
import Data.List1
import Data.Fin
import Data.String
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.PgText
import Grizzle.Encoding.Nfc
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Send
import Grizzle.Scalar.Image
import Grizzle.Logical.Expr
import Grizzle.Logical.Tuple
import Grizzle.Logical.Computed
import Grizzle.Scalar.Interval
import Grizzle.Schema.Env

%default total

||| A declared type name as the typer needs it: a refinement (whether its `=` is value identity), an enumeration (its
||| order state), or a sum (each arm's tag and typed attributes), each with its declaring layer.
||| Whether a refinement's terms may be read at its base: an erasable lock group's identity may not (its value at the base
||| would leave the group, unerased by its erase), every other refinement may.
public export
data Widening : Type where
  Widens : Widening
  ErasedWith : (group : QualName) -> Widening

||| What a refinement's declaration states of its values: the interval its check bounds over an integral base
||| (RefinedValues), and whether it admits every value of its base type (no check of its own, and no bound of its base
||| beyond its scalar type), so a value of the base is one of the refinement by construction.
public export
record RefinementFacts where
  constructor MkRefinementFacts
  values : RefinedValues
  admitsBase : Bool

public export
data TypeEntry : (0 r : Roster) -> Type where
  RefinementType : Slot r KRefinement -> (identity : Bool) -> (base : ScalarTy r) -> Widening -> RefinementFacts -> TypeEntry r
  EnumType : Slot r KEnum -> TypeEntry r
  ||| A sum: its slot, its tag's type (its tags enumeration's TyEnum) and its arms, each its tag and fields.
  SumType : Slot r KSum -> (tagTy : ScalarTy r) -> List (String, List (String, ScalarTy r)) -> TypeEntry r

||| A constant relation (a derived relation of a values body) as a program's lookup reads it: its heading, its key's
||| attributes in their stated order (each a slot of the heading, the derived check proved), and its tuples, each a
||| literal row of the heading.
public export
record ConstantEntry (0 r : Roster) where
  constructor MkConstantEntry
  constantName : QualName
  heading : (Heading r)
  key : NonEmpty (Fin (length (attributes heading)))
  tuples : List (LitRow {r} (attributes heading))

||| What a relation name is to a constant lookup: a constant, a declared relation that is no constant, or no
||| declared relation.
public export
data ConstantOf : (0 r : Roster) -> Type where
  IsConstant : ConstantEntry r -> ConstantOf r
  NotConstant : QualName -> ConstantOf r
  Undeclared : ConstantOf r


||| What the typer asks of the schema it types against: supplied by the checker (Check.Catalogue), never a walk of
||| the description. Every name resolved here is one the checker declared.
public export
record TypeResolver (0 r : Roster) where
  constructor MkTypeResolver
  ||| A declared type as a scalar type (a refinement, enumeration, set or sum by its checked name).
  scalarOf : TypeDesc -> Outcome (ScalarTy r)
  ||| A declared type name's entry.
  typeEntry : UserName -> Lookup (TypeEntry r)
  ||| A declared function by its name.
  functionOf : String -> Lookup (FunctionSig r)
  ||| A relation name as a constant lookup reads it.
  constantOf : Name -> ConstantOf r
  ||| A declaration of a kind by its name, qualified by the layer that declares it.
  declaredName : DeclKind -> Name -> Lookup QualName
  ||| Each user type's name and each enumeration's order, for refusals and orderings.
  spell : RosterSpell r
  ||| How each sum's cell lays out its arms' fields, which a sum's binary form (a digest's or a shard's argument) reads.
  sumLayout : SumLayout r
  ||| The range of a refinement's values, where the roster ranges it natively (a range of Moments over int8); none else.
  refinementRange : Slot r KRefinement -> Lookup (RangeTy r)

||| What a term's leaves read: the rule's atoms (attribute positions), the parent row of a nested relation, the
||| checked row (ExprField, ExprRow), a refinement's checked value (ExprValue), the parameters by name, and where a
||| refusal points.
public export
data AttrAt : (0 r : Roster) -> Type where
  ||| A rule of `n` atoms, the first of them held (each by its relation and heading, the rows below `base`): an attribute
  ||| leaf of a held atom reads its row; one of an atom the rule states after them (a builtin's or a bound query's
  ||| argument reads only the atoms before its own) is refused; a leaf past the rule's atoms reads `beyond`'s atom n
  ||| fewer (a bound query's arm under the reading rule's row).
  RegionAtoms : (n : Nat) -> (base : Nat) -> (atoms : List (RuleSubject, Heading r)) -> (beyond : AttrAt r) -> AttrAt r
  ||| A rule's atoms flattened into one binding row; a leaf past them reads `beyond`'s atom. `marks` are the nodes of the
  ||| rule's head where a test stands as a value (a mark, Logical.Rel's DMark), in order: mark j is the row's boolean
  ||| column `Positional (length atoms + j) 0`, which a semijoin at that node reads and an antijoin reads negated.
  BindingRow : (row : Nat) -> (atoms : List (RuleSubject, Heading r)) -> (marks : List JsonPath) -> (beyond : AttrAt r) -> AttrAt r
  NoAtoms : AttrAt r

||| How a locally checked term's faults are refused, by the construct it belongs to, at its scope: a leaf naming an
||| attribute its row lacks, and a leaf reading what its scope does not hold. A tuple constraint or a side's selection
||| passes UnknownAttribute (OfDecl and) TupleNotRowLocal c (RowScope); a computed attribute ComputedNotRowLocal (StoredRowScope);
||| a refinement RefinementNotValueLocal (ValueScope). A program's terms have none: a leaf a program may not read was
||| refused by the checker at its node.
public export
record TermFaults (scope : LocalScope) where
  constructor MkTermFaults
  unknownAttribute : String -> RefusalKind
  foreignLeaf : ForeignRead scope -> RefusalKind

||| What a claim leaf names, where its term stands: a field of claims the term's principal holds (its spec, minted by
||| Check.Claims from that holding), or the refusal the check decided for it (claims not declared, not held, a field
||| they lack).
public export
data ClaimLookup : (0 r : Roster) -> Type where
  ClaimHeld : ClaimSpec r -> ClaimLookup r
  ClaimRefused : RefusalKind -> ClaimLookup r

||| The claims a program's terms may read: those of a principal's policy (Check.Claims builds the lookup from the
||| claims that principal holds, and nothing else), or none (a program's own slice reads no claim yet: a claim leaf is
||| refused NotImplemented, never read as no restriction).
public export
data TermClaims : (0 r : Roster) -> Type where
  HeldClaims : (Name -> Name -> ClaimLookup r) -> TermClaims r
  ReadsNoClaim : TermClaims r

||| Where a term stands: in a program (its parameters, clock, rule atoms and nested rows are its own, and the claims it
||| may read), or locally on one row of a relation or one value, at its scope (a tuple constraint's, a side's
||| selection, a computed attribute's, a refinement's value), where each of those is a foreign leaf, refused by the
||| construct's TermFaults at that scope.
public export
data TermContext : (0 r : Roster) -> Type where
  InProgram : TermClaims r -> TermContext r
  OnRow : (relation : QualName) -> (scope : LocalScope) -> TermFaults scope -> TermContext r

public export
record TermEnv (0 r : Roster) where
  constructor MkTermEnv
  context : TermContext r
  resolver : (TypeResolver r)
  layer : String
  atoms : (AttrAt r)
  outer : Lookup Nat
  row : Lookup Nat
  value : Lookup Nat
  params : TotalMap Name (ScalarTy r)
  rowsParams : TotalMap Name (Heading r)
  at : JsonPath
  ||| The nodes where a claim some arms carry only may stand: one side of an `=` conjunct of the conjunction being typed
  ||| (Check.Claims.armSafeLeaves), none outside one. Any other such claim is refused at its node.
  armSafe : List JsonPath
  ||| What the guards where a term stands state of order: each pair (lo, hi) of terms, by their keys seen through the
  ||| casts that keep a value (Computed's orderKeyOf), stated strictly below the other by a conjunct of the rule's selection or
  ||| of the condition a `cond` arm is taken under. What a range's endpoints are proved by (rangeOf's EndsOrdered).
  below : List (ExprKey r, ExprKey r)


ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalTyping f)

||| An author's term refused, at the node the environment points at.
export
refuse : (TermEnv r) -> RefusalKind -> Outcome a
refuse env k = Refused (MkNonEmpty (MkRefusal (InDescription env.at) k) [])

||| A construct of the author's the typer does not lower yet: refused at its node (GZ0090), never guessed.
export
notYet : (TermEnv r) -> Unimplemented -> Outcome a
notYet env c = refuse env (NotImplemented c)

||| A leaf reading what its context does not hold, in any scope: refused as its construct says on a row or a value; in
||| a program, a leaf the checker refused at its node, so one reaching the typer is a construct not lowered.
foreign : (TermEnv r) -> ({0 s : LocalScope} -> ForeignRead s) -> Outcome a
foreign env f = case env.context of
  OnRow _ _ faults => refuse env (faults.foreignLeaf f)
  InProgram _ => notYet env TermReadingUnheld

||| A leaf naming a declaration of kind `k` by `n`: read foreign as `read` says of its qualified name, or refused as no
||| declaration.
foreignNamed : (TermEnv r) -> DeclKind -> Name -> (QualName -> {0 s : LocalScope} -> ForeignRead s) -> Outcome a
foreignNamed env k n read = case env.resolver.declaredName k n of
  Found q => foreign env (read q)
  Missing => refuse env (UnknownDeclaration k n.text NoNearest)

||| The environment at a node below its own: its refusals point there.
export
under : (TermEnv r) -> List JsonSegment -> (TermEnv r)
under env segs = { at := env.at ++ segs } env

shiftPos : Nat -> Lookup Nat -> Lookup Nat
shiftPos k (Found p) = Found (k + p)
shiftPos _ Missing = Missing

||| The environment under k more rows pushed onto the row context.
export
shiftRows : Nat -> (TermEnv r) -> (TermEnv r)
shiftRows k e = { atoms := attr e.atoms, outer := shiftPos k e.outer, row := shiftPos k e.row, value := shiftPos k e.value } e
  where
    attr : AttrAt r -> AttrAt r
    attr (RegionAtoms n b hs beyond) = RegionAtoms n (k + b) hs (attr beyond)
    attr (BindingRow r hs ms beyond) = BindingRow (k + r) hs ms (attr beyond)
    attr NoAtoms = NoAtoms

outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList _ [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

--------------------------------------------------------------------------------
-- The one typing of a Desc compute
--------------------------------------------------------------------------------

firstRange : List (ScalarTy r) -> Lookup (RangeTy r)
firstRange [] = Missing
firstRange (TyRange e :: _) = Found e
firstRange (_ :: ts) = firstRange ts

firstSearch : List (ScalarTy r) -> Lookup SearchConfig
firstSearch [] = Missing
firstSearch (TySearch c :: _) = Found c
firstSearch (_ :: ts) = firstSearch ts

-- The match a call's pattern argument (its second) names: its mode's.
patternMatch : List (ScalarTy r) -> Lookup (ScalarFn r)
patternMatch [_, TyPattern m] = Found (FnMatches m)
patternMatch _ = Missing

firstVector : List (ScalarTy r) -> Lookup (ScalarFn r)
firstVector [] = Missing
firstVector (TyVector d ok :: _) = Found (Scalar.Registry.FnCosineDistance d ok)
firstVector (_ :: ts) = firstVector ts

-- The registry's function a Desc compute names, chosen by its argument types (not yet checked against them).
candidate : SumLayout r -> ComputeFn -> List (ScalarTy r) -> Lookup (ScalarFn r)
candidate sums fn args =
  let first = headLookup args in
  case fn of
    FnAdd => arith Add first
    FnSub => arith Sub first
    FnMul => arith Mul first
    FnDiv => arith Div first
    FnMod => arith Mod first
    FnNeg => arith Neg first
    FnQuot => arith Quot first
    FnAbs => arith Abs first
    FnSign => arith Sign first
    FnRound => arith Round first
    FnTrunc => arith Trunc first
    FnCeil => arith Ceil first
    FnFloor => arith Floor first
    FnGcd => arith Gcd first
    FnLcm => arith Lcm first
    FnPower => arith Power first
    FnSqrt => arith Sqrt first
    FnWidthBucket => arith WidthBucket first
    FnMinScale => arith MinScale first
    Desc.Ast.FnLeast => case first of { Found t => Found (Scalar.Registry.FnLeast t); Missing => Missing }
    Desc.Ast.FnGreatest => case first of { Found t => Found (Scalar.Registry.FnGreatest t); Missing => Missing }
    FnLower => range Lower
    FnUpper => range Upper
    FnWidth => range (Width ValuesOfBase)
    FnPointIn => range PointIn
    FnAllen => range Allen
    -- a range of two endpoints is typed by its own rule (inferRaw's rangeOf), which proves it never empty: no type list
    -- alone names one
    FnRangeOf => Missing
    FnCharLength => Found (FnText CharLength)
    FnOctetLength => Found (FnText OctetLength)
    FnUtf16Length => Found (FnText Utf16Length)
    FnConcat => Found (FnText Concat)
    FnStartsWith => Found (FnText StartsWith)
    FnEndsWith => Found (FnText EndsWith)
    FnContains => Found (FnText Contains)
    Desc.Ast.FnMatches => patternMatch args
    FnTranslate => Found (FnText Translate)
    FnLowerAscii => Found (FnText LowerAscii)
    FnLowercase => Found (FnText Lowercase)
    FnCollapse => Found (FnText Collapse)
    FnResolveReference => Found (FnText ResolveReference)
    FnCutBefore => Found (FnText CutBefore)
    FnCutFrom => Found (FnText CutFrom)
    FnTrim => Found (FnText Trim)
    FnReplace => Found (FnText Replace)
    FnIsXsdPattern => Found (FnText IsXsdPattern)
    FnParseFloat8 => Found (FnText ParseFloat8)
    FnParseNumeric => Found (FnText ParseNumeric)
    FnUtf8Text => Found (FnText Utf8Text)
    FnFromBase64 => Found (FnText FromBase64)
    FnSha256 => case first of
      Found TyText => Found (FnText Sha256Text)
      _ => Found (FnText Sha256Bytes)
    -- `textDocument`'s configuration is a literal search configuration name, not an argument type: inferGuarded reads it
    -- (`textDocumentTermGuarded`), so no type list alone names a textDocument.
    FnTextDocument => Missing
    FnWebsearchMatches => search WebsearchMatches
    FnPlainMatches => search PlainMatches
    FnWebsearchRank => search WebsearchRank
    FnPlainRank => search PlainRank
    FnWebsearchRankCd => search WebsearchRankCd
    FnPlainRankCd => search PlainRankCd
    FnUnion => set Union
    FnIntersection => set Intersection
    FnDifference => set Difference
    FnCardinality => set Cardinality
    FnSubset => set Subset
    FnDisjoint => set Disjoint
    Desc.Ast.FnSingleton => case first of
      Found (TyEnum q) => Found (FnSingleton q)
      _ => Missing
    FnNetWithin => net NetWithin
    FnNetStrictlyWithin => net NetStrictlyWithin
    FnNetContains => net NetContains
    FnNetStrictlyContains => net NetStrictlyContains
    FnNetOverlaps => net NetOverlaps
    FnWall => Found (FnTime Wall)
    FnEpoch res => Found (FnTime (Epoch res))
    FnEpochDay => Found (FnTime EpochDay)
    FnDateOfEpochDay => Found (FnTime DateOfEpochDay)
    Desc.Ast.FnFloatBits => Found Scalar.Registry.FnFloatBits
    Desc.Ast.FnCosineDistance => case firstVector args of
      Found f => Found f
      Missing => Missing
    FnPlusMillis => Found (FnTime PlusMillis)
    FnUtcHour => Found (FnTime UtcHour)
    FnFramedSha256 => mapLookup Scalar.Registry.FnFramedSha256 (sendTys sums args)
    -- shard's count is no argument type: inferRaw reads it (shardTerm), so no type list alone names a shard.
    FnShard => Missing
    Desc.Ast.FnSumDigest => case args of
      [TySum d] => mapLookup Scalar.Registry.FnSumDigest (sumImageOf sums d)
      _ => Missing
    Desc.Ast.FnHmacSha256 => case args of
      [k, m] => case (hmacInput k, hmacInput m) of
        (Found k', Found m') => Found (Scalar.Registry.FnHmacSha256 k' m')
        _ => Missing
      _ => Missing
    FnHex => case args of
      [TySha256] => Found (FnText HexSha256)
      [TyBytea] => Found (FnText HexBytes)
      _ => Missing
  where
    hmacInput : ScalarTy r -> Lookup HmacInput
    hmacInput TyBytea = Found HmacBytea
    hmacInput TySha256 = Found HmacSha256
    hmacInput TyText = Found HmacText
    hmacInput _ = Missing

    arith : ArithOp -> Lookup (ScalarTy r) -> Lookup (ScalarFn r)
    arith op (Found t) = Found (FnArith op t)
    arith _ Missing = Missing

    -- the range's endpoint is in its type: a refinement's carries its base
    range : RangeOp -> Lookup (ScalarFn r)
    range op = case firstRange args of
      Found o => Found (FnRange op o)
      Missing => Missing


    search : SearchOp -> Lookup (ScalarFn r)
    search op = case firstSearch args of
      Found c => Found (FnSearch op c)
      Missing => Missing

    -- A set function over the enumeration of its first argument.
    set : SetOp -> Lookup (ScalarFn r)
    set op = case args of
      (TySet q :: _) => Found (FnSet op q)
      _ => Missing

    netTy : (ScalarTy r) -> Lookup NetTy
    netTy TyInet = Found NetInet
    netTy TyCidr = Found NetCidr
    netTy _ = Missing

    net : NetOp -> Lookup (ScalarFn r)
    net op = case args of
      [l, r] => case (netTy l, netTy r) of
        (Found a, Found b) => Found (FnNet op a b)
        _ => Missing
      _ => Missing

shardCountOf : (TermEnv r) -> Integer -> Outcome (n : Bits32 ** (1 <= n && n <= 2147483647) = True)
shardCountOf env v =
  if 1 <= v && v <= 2147483647
    then let n : Bits32 = cast v in case decEqBool (1 <= n && n <= 2147483647) of
      Yes p => Done (n ** p)
      No _ => ice (Unadmitted (AdmittedRange (SubjectNode env.at)))
    else refuse env (ShardCountOutOfRange v)
  where
    decEqBool : (b : Bool) -> Dec (b = True)
    decEqBool True = Yes Refl
    decEqBool False = No absurd

-- A `textDocument`'s configuration: a text literal naming a declared SearchConfig (`"simple"` or `"english"`).
searchConfigLit : ExprDesc -> Lookup SearchConfig
searchConfigLit (ExprLiteral (ValueText t)) = readWord searchWords t.raw
searchConfigLit (ExprLiteral (ValueTyped (TypeText _ _) s)) = readWord searchWords s
searchConfigLit _ = Missing

-- A shard's count: an integer literal, bare or typed int4, in 1..2147483647, with its range proved.
shardCount : (TermEnv r) -> ExprDesc -> Outcome (n : Bits32 ** (1 <= n && n <= 2147483647) = True)
shardCount env (ExprLiteral (ValueInteger i)) = shardCountOf env (cast i.text)
shardCount env (ExprLiteral (ValueTyped (TypeScalar ScalarInt4) s)) = case parseInteger s of
  Just v => shardCountOf env v
  Nothing => refuse env ShardCountNotLiteral
shardCount env _ = refuse env ShardCountNotLiteral

||| The registry's function a Desc compute applies to arguments of these types, or Missing when the registry has none
||| for them (the checker refuses it at the compute's node). The one typing of a Desc compute.
export
resolveCompute : RosterSpell r -> SumLayout r -> ComputeFn -> List (ScalarTy r) -> Lookup (ScalarFn r)
resolveCompute sp sums fn args = case candidate sums fn args of
  -- the registry's function only where PostgreSQL 19 defines it at these types (fnDefined): add of two texts, or a
  -- timestamp range's width (an interval), is no function
  Found f => if paramList (scalarSig f) == args && fnDefined sp f then Found f else Missing
  Missing => Missing

-- What a semijoin's or antijoin's source reads from a row of `rel`: a declared relation's or query's rows, the row's
-- own relation (`self`), a relation parameter, or a declared function.
sourceRead : (TermEnv r) -> QualName -> SourceDesc -> Outcome a
sourceRead env _ (SourceRelation n) = foreignNamed env DeclRelation n (\q => ReadsRelation q)
sourceRead env _ (SourceQuery n _ _) = foreignNamed env DeclQuery n (\q => ReadsRelation q)
sourceRead env _ (SourceRelationParam _) = foreign env ReadsParameter
sourceRead env _ (SourceLet _) = foreign env ReadsParameter
sourceRead env _ (SourceAdded r) = foreignNamed env DeclRelation r (\q => ReadsRelation q)
sourceRead env rel SourceSelf = foreign env (ReadsRelation rel)
sourceRead env _ (SourceCall n _) = foreignNamed env DeclFunction n (\q => CallsFunction q)
sourceRead env _ (SourceBuiltin _) = notYet env ExistenceOverBuiltin
sourceRead env _ (SourceSumArm _ _) = notYet env SumArmRows
-- den's expansion resolves every request source to its relation first
sourceRead env _ (SourceRequest _) = Internal (MkIce InLogicalTyping (Missed (LookupKind DeclFlow)))
sourceRead env _ (SourceRequestSequence _ _) = Internal (MkIce InLogicalTyping (Missed (LookupKind DeclFlow)))

||| A sum type's qualified name.
sumQual : TypeResolver r -> Name -> Outcome (Slot r KSum)
sumQual res n = case textUserName n.text of
  Found u => case res.typeEntry u of
    Found (SumType d _ _) => Done d
    _ => ice (Missed (LookupKind DeclSum))
  Missing => ice (Missed (LookupKind DeclSum))

||| The name of a refinement's checked value.
public export
valueName : IdentName
valueName = identLit (userNameLit "value")

||| The heading of a refinement's checked value: one attribute, `value`, at its base type.
public export
valueHeading : ScalarTy r -> Heading r
valueHeading base = MkHeading [MkAttribute (Authored valueName) base] Refl

||| An attribute's name as the description spells it, as an author's name (the checker refused every other spelling).
export
attrName : String -> Outcome IdentName
attrName a = case identName a of
  IsIdentName u => Done u
  NotIdentName _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- A term not yet at a type: a literal waits for its context's type.
-- A literal written without a type, waiting for its context's (a typed literal states its own).
public export
data UntypedLit = UText String | UInteger Integer | UDecimal String | UBool Bool

public export
data Term : List (Heading r) -> Type where
  Typed : AnyExpr {r} ctx -> Term ctx
  Untyped : UntypedLit -> Term {r} ctx

untypedLiteral : UntypedLit -> Literal
untypedLiteral (UText s) = LitText s
untypedLiteral (UInteger i) = LitInteger i
untypedLiteral (UDecimal d) = LitDecimal d
untypedLiteral (UBool b) = LitBool b

export
literalOf : ValueDesc -> Literal
literalOf (ValueText s) = LitText s.raw
literalOf (ValueInteger (MkIntegerText t _)) = LitInteger (cast t)
literalOf (ValueDecimal (MkDecimalText t _)) = LitDecimal t
literalOf (ValueBoolean b) = LitBool b
literalOf (ValueTyped _ s) = LitTyped s

-- A constant row of a heading: one value per attribute (the checker proved the arity).
export
litRowOf : (fs : List (Attribute r)) -> List ValueDesc -> Outcome (LitRow {r} fs)
litRowOf [] [] = Done LitNil
litRowOf (_ :: fs) (v :: vs) = mapOutcome (LitCons (literalOf v)) (litRowOf fs vs)
litRowOf _ _ = ice (LengthsDiffer PairConstantRow WholeInstallation)


-- A literal's type where nothing in its context gives one.
export
defaultTy : (TypeResolver r) -> UntypedLit -> (ScalarTy r)
defaultTy _ (UText _) = TyText
defaultTy _ (UInteger _) = TyInt8
defaultTy _ (UDecimal _) = TyNumeric NumericAny
defaultTy _ (UBool _) = TyBool

export
termTy : (TypeResolver r) -> Term {r} ctx -> (ScalarTy r)
termTy _ (Typed a) = anyTy a
termTy cat (Untyped v) = defaultTy cat v

isIntegerTy : (ScalarTy r) -> Bool
isIntegerTy TyInt2 = True
isIntegerTy TyInt4 = True
isIntegerTy TyInt8 = True
isIntegerTy TyNatural = True
isIntegerTy _ = False

isNumericVal : (ScalarTy r) -> Bool
isNumericVal (TyNumeric _) = True
isNumericVal _ = False

isFractional : (ScalarTy r) -> Bool
isFractional (TyNumeric NumericIntegral) = False
isFractional (TyNumeric _) = True
isFractional TyFloat4 = True
isFractional TyFloat8 = True
isFractional TyMoney = True
isFractional _ = False

fitsInt2 : Integer -> Bool
fitsInt2 n = -32768 <= n && n <= 32767

fitsInt4 : Integer -> Bool
fitsInt4 n = -2147483648 <= n && n <= 2147483647

fitsInt8 : Integer -> Bool
fitsInt8 n = -9223372036854775808 <= n && n <= 9223372036854775807

fitsNatural : Integer -> Bool
fitsNatural n = 0 <= n && n <= 9223372036854775807

isAsciiDigit' : Char -> Bool
isAsciiDigit' c = '0' <= c && c <= '9'

isHexChar' : Char -> Bool
isHexChar' c = isAsciiDigit' c || ('a' <= c && c <= 'f') || ('A' <= c && c <= 'F')

parseIntStr : String -> Lookup Integer
parseIntStr s = if isIntegerText s then Found (cast s) else Missing

parseNatDigits : List Char -> Lookup Nat
parseNatDigits [] = Missing
parseNatDigits cs = if all isAsciiDigit' cs then Found (go 0 cs) else Missing
  where
    go : Nat -> List Char -> Nat
    go acc [] = acc
    go acc (c :: rest) = go (acc * 10 + cast (ord c - ord '0')) rest

parseHexGroup : List Char -> Lookup Nat
parseHexGroup [] = Missing
parseHexGroup cs = if length cs <= 4 && all isHexChar' cs then Found (go 0 cs) else Missing
  where
    hexVal : Char -> Nat
    hexVal c =
      if isAsciiDigit' c then cast (ord c - ord '0')
      else if 'a' <= c && c <= 'f' then cast (ord c - ord 'a' + 10)
      else cast (ord c - ord 'A' + 10)
    go : Nat -> List Char -> Nat
    go acc [] = acc
    go acc (c :: rest) = go (acc * 16 + hexVal c) rest

splitOnChar : Char -> List Char -> List (List Char)
splitOnChar sep cs = go [] cs
  where
    go : List Char -> List Char -> List (List Char)
    go cur [] = [reverse cur]
    go cur (c :: rest) = if c == sep then reverse cur :: go [] rest else go (c :: cur) rest

-- Arbitrary-precision finite decimal representation within PostgreSQL 19 numeric digit bounds:
-- (negative, significant int digits, significant frac digits).
parseDecimalExact : List Char -> Lookup (Bool, List Char, List Char)
parseDecimalExact s =
  let (neg, body) = case s of
        ('-' :: rest) => (True, rest)
        cs => (False, cs) in
  case splitOnChar '.' body of
    [ip] =>
      if not (isNil ip) && all isAsciiDigit' ip && isMissing (numericPartsFault ip [])
        then let si = dropWhile (== '0') ip in Found (if isNil si then False else neg, si, [])
        else Missing
    [ip, fp] =>
      if not (isNil ip) && not (isNil fp) && all isAsciiDigit' ip && all isAsciiDigit' fp && isMissing (numericPartsFault ip fp)
        then let si = dropWhile (== '0') ip
                 sf = reverse (dropWhile (== '0') (reverse fp)) in
             Found (if isNil si && isNil sf then False else neg, si, sf)
        else Missing
    _ => Missing

compareDecimalExact : (Bool, List Char, List Char) -> (Bool, List Char, List Char) -> Ordering
compareDecimalExact (n1, i1, f1) (n2, i2, f2) =
  if n1 /= n2 then (if n1 then LT else GT)
  else
    let mag = case compare (length i1) (length i2) of
          EQ => case compare i1 i2 of
            EQ => compare f1 f2
            o => o
          o => o in
    if n1 then (case mag of { LT => GT; EQ => EQ; GT => LT }) else mag

-- Whether a numeric literal fits `numeric(pr, sc)` without rounding (or is NaN; no ±Infinity on fixed typmod) and stays
-- within PostgreSQL 19's numeric digit bounds.
fixedNumericFits : Bits32 -> Int32 -> List Char -> Bool
fixedNumericFits pr sc s =
  if s == unpack "NaN" then True
  else
    let body = case s of { ('-' :: rest) => rest; cs => cs } in
    case splitOnChar '.' body of
      [ip] => not (isNil ip) && all isAsciiDigit' ip && fitsParts ip []
      [ip, fp] => not (isNil ip) && not (isNil fp) && all isAsciiDigit' ip && all isAsciiDigit' fp && fitsParts ip fp
      _ => False
  where
    fitsParts : List Char -> List Char -> Bool
    fitsParts ip fp =
      if isFound (numericPartsFault ip fp) then False
      else
        let p = cast {to = Integer} pr
            scI = cast {to = Integer} sc
            si = dropWhile (== '0') ip
            sf = reverse (dropWhile (== '0') (reverse fp)) in
        if isNil si && isNil sf then True
        else if scI >= 0 then
          cast (length sf) <= scI
          && (if not (isNil si) then cast (length si) <= p - scI
              else if p < scI then cast (length (takeWhile (== '0') fp)) >= scI - p
              else True)
        else
          isNil sf
          && cast (length (takeWhile (== '0') (reverse si))) >= negate scI
          && cast (length si) <= p - scI

-- Valid finite float text (decimal or scientific notation, no NaN/Infinity).
validFiniteFloatText : List Char -> Bool
validFiniteFloatText s =
  let body = case s of
        ('-' :: rest) => rest
        ('+' :: rest) => rest
        cs => cs in
  case break (\c => c == 'e' || c == 'E') body of
    (mant, []) => validMant mant
    (mant, _ :: expPart) => validMant mant && validExp expPart
  where
    validMant : List Char -> Bool
    validMant cs = case splitOnChar '.' cs of
      [ip] => not (isNil ip) && all isAsciiDigit' ip
      [ip, fp] => (not (isNil ip) || not (isNil fp)) && all isAsciiDigit' ip && all isAsciiDigit' fp
      _ => False
    validExp : List Char -> Bool
    validExp ('+' :: ds) = not (isNil ds) && all isAsciiDigit' ds
    validExp ('-' :: ds) = not (isNil ds) && all isAsciiDigit' ds
    validExp ds = not (isNil ds) && all isAsciiDigit' ds

validFloatText : List Char -> Bool
validFloatText s = s == unpack "NaN" || s == unpack "Infinity" || s == unpack "-Infinity" || s == unpack "+Infinity" || validFiniteFloatText s

validMoneyText : List Char -> Bool
validMoneyText s =
  let body = case s of { ('-' :: rest) => rest; cs => cs } in
  case splitOnChar '.' body of
    [ip] => not (isNil ip) && all isAsciiDigit' ip
    [ip, fp] => not (isNil ip) && (length fp == 1 || length fp == 2) && all isAsciiDigit' ip && all isAsciiDigit' fp
    _ => False

validByteaText : List Char -> Bool
validByteaText s = case s of
  ('\\' :: 'x' :: rest) => all isHexChar' rest && mod (length rest) 2 == 0
  _ => False

validSha256Text : List Char -> Bool
validSha256Text s = case s of
  ('\\' :: 'x' :: rest) => length rest == 64 && all isHexChar' rest
  _ => False

validUuidText : List Char -> Bool
validUuidText s = case splitOnChar '-' s of
  [a, b, c, d, e] =>
    length a == 8 && length b == 4 && length c == 4 && length d == 4 && length e == 12
    && all isHexChar' a && all isHexChar' b && all isHexChar' c && all isHexChar' d && all isHexChar' e
  _ => False

isLeapYear' : Integer -> Bool
isLeapYear' y = (mod y 4 == 0 && mod y 100 /= 0) || mod y 400 == 0

daysInMonth' : Integer -> Nat -> Nat
daysInMonth' y 2 = if isLeapYear' y then 29 else 28
daysInMonth' _ 4 = 30
daysInMonth' _ 6 = 30
daysInMonth' _ 9 = 30
daysInMonth' _ 11 = 30
daysInMonth' _ m = if 1 <= m && m <= 12 then 31 else 0

-- Exact Gregorian civil date to days since 1970-01-01 (Howard Hinnant's algorithm, pure integer arithmetic).
daysFromCivil : Integer -> Nat -> Nat -> Integer
daysFromCivil y m d =
  let mI = cast {to = Integer} m
      dI = cast {to = Integer} d
      y' = if mI <= 2 then y - 1 else y
      era = (if y' >= 0 then y' else y' - 399) `div` 400
      yoe = y' - era * 400
      doy = (153 * (mI + (if mI > 2 then -3 else 9)) + 2) `div` 5 + dI - 1
      doe = yoe * 365 + yoe `div` 4 - yoe `div` 100 + doy in
  era * 146097 + doe - 719468

parseDateDays : List Char -> Lookup Integer
parseDateDays s = case splitOnChar '-' s of
  [ys, ms, ds] =>
    if length ys >= 4 && length ms == 2 && length ds == 2
      then case (parseNatDigits ys, parseNatDigits ms, parseNatDigits ds) of
        (Found y, Found m, Found d) =>
          let yI = cast {to = Integer} y in
          if y >= 1 && 1 <= m && m <= 12 && 1 <= d && d <= daysInMonth' yI m
            then Found (daysFromCivil yI m d)
            else Missing
        _ => Missing
      else Missing
  _ => Missing

parseTimestampMicros : List Char -> Lookup Integer
parseTimestampMicros s =
  case break (\c => c == 'T' || c == 't' || c == ' ') s of
    (datePart, _ :: rest) => case parseDateDays datePart of
      Missing => Missing
      Found days => parseTimeAndTz days rest
    _ => Missing
  where
    parseFracMicros : List Char -> Lookup Integer
    parseFracMicros [] = Missing
    parseFracMicros ds =
      if length ds <= 6 && all isAsciiDigit' ds
        then case parseNatDigits ds of
          Found n => Found (cast n * pow10 (minus 6 (length ds)))
          Missing => Missing
        else Missing
      where
        pow10 : Nat -> Integer
        pow10 Z = 1
        pow10 (S k) = 10 * pow10 k

    parseTzOffsetSec : List Char -> Lookup Integer
    parseTzOffsetSec ['Z'] = Found 0
    parseTzOffsetSec ['z'] = Found 0
    parseTzOffsetSec (sgn :: rest) =
      if sgn /= '+' && sgn /= '-' then Missing
      else
        let sign = if sgn == '+' then 1 else -1 in
        case splitOnChar ':' rest of
          [hs] => if length hs == 2 then
                    case parseNatDigits hs of
                      Found hh => if hh <= 15 then Found (sign * cast hh * 3600) else Missing
                      Missing => Missing
                  else if length hs == 4 then
                    case (parseNatDigits (take 2 hs), parseNatDigits (drop 2 hs)) of
                      (Found hh, Found mm) => if hh <= 15 && mm <= 59 then Found (sign * (cast hh * 3600 + cast mm * 60)) else Missing
                      _ => Missing
                  else Missing
          [hs, ms] => if length hs == 2 && length ms == 2 then
                        case (parseNatDigits hs, parseNatDigits ms) of
                          (Found hh, Found mm) => if hh <= 15 && mm <= 59 then Found (sign * (cast hh * 3600 + cast mm * 60)) else Missing
                          _ => Missing
                      else Missing
          _ => Missing
    parseTzOffsetSec [] = Missing

    parseTimeAndTz : Integer -> List Char -> Lookup Integer
    parseTimeAndTz days cs =
      case break (\c => c == 'Z' || c == 'z' || c == '+' || c == '-') cs of
        (timePart, tzPart) => case parseTzOffsetSec tzPart of
          Missing => Missing
          Found tzSec =>
            let (hms, fracUs) = case splitOnChar '.' timePart of
                  [t] => (Found t, Found 0)
                  [t, f] => (Found t, parseFracMicros f)
                  _ => (Missing, Missing) in
            case (hms, fracUs) of
              (Found tcs, Found us) => case splitOnChar ':' tcs of
                [hs, ms, ss] =>
                  if length hs == 2 && length ms == 2 && length ss == 2
                    then case (parseNatDigits hs, parseNatDigits ms, parseNatDigits ss) of
                      (Found hh, Found mm, Found sc) =>
                        if hh <= 23 && mm <= 59 && sc <= 59
                          then let localSec = days * 86400 + cast hh * 3600 + cast mm * 60 + cast sc in
                               Found ((localSec - tzSec) * 1000000 + us)
                          else Missing
                      _ => Missing
                    else Missing
                _ => Missing
              _ => Missing

parseIpv4Addr : List Char -> Lookup Integer
parseIpv4Addr cs = case splitOnChar '.' cs of
  [a, b, c, d] => case (octet a, octet b, octet c, octet d) of
    (Found x, Found y, Found z, Found w) => Found (((cast x * 256 + cast y) * 256 + cast z) * 256 + cast w)
    _ => Missing
  _ => Missing
  where
    octet : List Char -> Lookup Nat
    octet [] = Missing
    octet ['0'] = Found 0
    octet ('0' :: _ :: _) = Missing
    octet ds = if length ds <= 3 then
                 case parseNatDigits ds of
                   Found n => if n <= 255 then Found n else Missing
                   Missing => Missing
               else Missing

data SplitV6 = V6Single (List (List Char)) | V6Double (List (List Char)) (List (List Char)) | V6Bad

-- Expand an IPv6 address (without prefix) into its 8 16-bit groups, or Missing if malformed.
parseIpv6Groups : List Char -> Lookup (List Nat)
parseIpv6Groups cs =
  case splitDoubleColon cs of
    V6Single gs => if length gs == 8 then parseGroups gs else Missing
    V6Double left right =>
      if length left + length right < 8
        then case (parseGroups left, parseGroups right) of
          (Found ls, Found rs) => Found (ls ++ replicate (minus 8 (length ls + length rs)) 0 ++ rs)
          _ => Missing
        else Missing
    V6Bad => Missing
  where
    nonEmptyGroups : List Char -> List (List Char)
    nonEmptyGroups [] = []
    nonEmptyGroups xs = splitOnChar ':' xs

    splitDoubleColon : List Char -> SplitV6
    splitDoubleColon xs = go [] xs
      where
        go : List Char -> List Char -> SplitV6
        go acc [] = V6Single (splitOnChar ':' (reverse acc))
        go acc (':' :: ':' :: rest) =
          if hasDouble rest then V6Bad
          else V6Double (nonEmptyGroups (reverse acc)) (nonEmptyGroups rest)
          where
            hasDouble : List Char -> Bool
            hasDouble (':' :: ':' :: _) = True
            hasDouble (_ :: r) = hasDouble r
            hasDouble [] = False
        go acc (c :: rest) = go (c :: acc) rest

    parseGroups : List (List Char) -> Lookup (List Nat)
    parseGroups [] = Found []
    parseGroups (g :: gs) = case (parseHexGroup g, parseGroups gs) of
      (Found n, Found ns) => Found (n :: ns)
      _ => Missing

pow2 : Nat -> Integer
pow2 Z = 1
pow2 (S k) = 2 * pow2 k

ipv6HostZero : List Nat -> Nat -> Bool
ipv6HostZero gs p = go 0 gs
  where
    go : Nat -> List Nat -> Bool
    go _ [] = True
    go idx (g :: rest) =
      let startBit = idx * 16
          endBit = startBit + 16 in
      let ok = if p >= endBit then True
               else if p <= startBit then g == 0
               else mod (cast {to = Integer} g) (pow2 (minus endBit p)) == 0 in
      ok && go (S idx) rest

validInetOrCidr : (requireZeroHost : Bool) -> List Char -> Bool
validInetOrCidr zeroHost s = case splitOnChar '/' s of
  [addr] => case parseIpv4Addr addr of
    Found _ => True
    Missing => case parseIpv6Groups addr of { Found _ => True; Missing => False }
  [addr, pfx] => case parseNatDigits pfx of
    Missing => False
    Found p => case parseIpv4Addr addr of
      Found v => p <= 32 && (not zeroHost || mod v (pow2 (minus 32 p)) == 0)
      Missing => case parseIpv6Groups addr of
        Found gs => p <= 128 && (not zeroHost || ipv6HostZero gs p)
        Missing => False
  _ => False

stripQuotes : List Char -> List Char
stripQuotes s = case s of
  ('"' :: rest) => case reverse rest of
    ('"' :: mid) => reverse mid
    _ => s
  _ => s

-- Bounded, non-empty PostgreSQL range text matching `rangeShape` (Ddl.Objects): rejects "empty", open/unbounded
-- endpoints, infinite endpoints, inverted bounds and empty discrete ranges like "(1,2)".
validRangeText : RangeBase -> List Char -> Bool
validRangeText rb s = case s of
  (openC :: rest) =>
    if openC /= '[' && openC /= '(' then False
    else case reverse rest of
      (closeC :: innerRev) =>
        if closeC /= ']' && closeC /= ')' then False
        else
          let loInc = openC == '['
              hiInc = closeC == ']' in
          case splitOnChar ',' (reverse innerRev) of
            [loCs, hiCs] =>
              let loS = stripQuotes loCs
                  hiS = stripQuotes hiCs in
              if isNil loS || isNil hiS then False
              else case rb of
                RangeInt4 => case (parseIntStr (pack loS), parseIntStr (pack hiS)) of
                  (Found lo, Found hi) =>
                    fitsInt4 lo && fitsInt4 hi
                    && (if loInc then lo else lo + 1) < (if hiInc then hi + 1 else hi)
                  _ => False
                RangeInt8 => case (parseIntStr (pack loS), parseIntStr (pack hiS)) of
                  (Found lo, Found hi) =>
                    fitsInt8 lo && fitsInt8 hi
                    && (if loInc then lo else lo + 1) < (if hiInc then hi + 1 else hi)
                  _ => False
                RangeDate => case (parseDateDays loS, parseDateDays hiS) of
                  (Found lo, Found hi) =>
                    (if loInc then lo else lo + 1) < (if hiInc then hi + 1 else hi)
                  _ => False
                RangeNumeric => case (parseDecimalExact loS, parseDecimalExact hiS) of
                  (Found lo, Found hi) => case compareDecimalExact lo hi of
                    LT => True
                    EQ => loInc && hiInc
                    GT => False
                  _ => False
                RangeTimestamp => case (parseTimestampMicros loS, parseTimestampMicros hiS) of
                  (Found lo, Found hi) => loInc && not hiInc && lo < hi
                  _ => False
            _ => False
      _ => False
  _ => False

validVectorText : Bits32 -> List Char -> Bool
validVectorText d s = case s of
  ('[' :: rest) => case reverse rest of
    (']' :: innerRev) =>
      let elems = splitOnChar ',' (reverse innerRev) in
      cast (length elems) == d && all (\cs => validFiniteFloatText (unpack (trim (pack cs)))) elems
    _ => False
  _ => False

validPatternText : String -> Bool
validPatternText s = not (hasNul s) && isNfc s && not (isPrefixOf "***" s) && not (isPrefixOf "(?" s)

validEnumHandle : TypeResolver r -> Slot r KEnum -> NameCheck -> Bool
validEnumHandle _ _ EmptyName = False
validEnumHandle res d (IsName s) = case res.sumLayout.handles d of
  Found hs => elem s (neToList hs)
  Missing => False

-- Whether a typed literal text `s` is a valid, NUL-free value of `t` (unwrapping refinements to their base + interval).
validTypedFor : TypeResolver r -> ScalarTy r -> String -> Bool
validTypedFor res t s = if hasNul s then False else go 2 t
  where
    chars : List Char
    chars = unpack s
    go : Nat -> ScalarTy r -> Bool
    go Z _ = False
    go (S k) TyBool = s == "true" || s == "false"
    go (S k) TyInt2 = case parseIntStr s of { Found n => fitsInt2 n; Missing => False }
    go (S k) TyInt4 = case parseIntStr s of { Found n => fitsInt4 n; Missing => False }
    go (S k) TyInt8 = case parseIntStr s of { Found n => fitsInt8 n; Missing => False }
    go (S k) TyNatural = case parseIntStr s of { Found n => fitsNatural n; Missing => False }
    go (S k) (TyNumeric NumericAny) = s == "Infinity" || s == "-Infinity" || s == "NaN" || ((isIntegerText s || isDecimalText s) && isMissing (numericTextFault s))
    go (S k) (TyNumeric NumericIntegral) = isIntegerText s && isMissing (numericTextFault s)
    go (S k) (TyNumeric (NumericFixed p sc _)) = fixedNumericFits p sc chars
    go (S k) TyFloat4 = validFloatText chars
    go (S k) TyFloat8 = validFloatText chars
    go (S k) TyMoney = validMoneyText chars
    go (S k) TyText = isNfc s
    go (S k) TyBytea = validByteaText chars
    go (S k) TySha256 = validSha256Text chars
    go (S k) TyUuid = validUuidText chars
    go (S k) TyDate = case parseDateDays chars of { Found _ => True; Missing => False }
    go (S k) TyTimestamp = case parseTimestampMicros chars of { Found _ => True; Missing => False }
    go (S k) TyInet = validInetOrCidr False chars
    go (S k) TyCidr = validInetOrCidr True chars
    go (S k) (TyRange rt) = validRangeText (rangeBase rt) chars
    go (S k) (TyVector d _) = validVectorText d chars
    go (S k) (TyEnum d) = validEnumHandle res d (mkName s)
    go (S k) (TyPattern _) = validPatternText s
    go (S k) (TyRefinement q) = case res.typeEntry (res.spell.slotName q).name of
      Found (RefinementType _ _ base _ facts) =>
        go k base && (case (parseIntStr s, facts.values) of
          (Found n, ValuesWithin lo hi) => lo <= n && n <= hi
          _ => True)
      _ => False
    go (S k) (TySum _) = False
    go (S k) (TySearch _) = False
    go (S k) (TySet d) = case parseSetHandles s of
      Found hs => all (\h => validEnumHandle res d (mkName h)) hs
      Missing => False

numericRangeEndpointsFault : List Char -> Lookup LiteralFault
numericRangeEndpointsFault s = case s of
  (openC :: rest) =>
    if openC /= '[' && openC /= '(' then Missing
    else case reverse rest of
      (closeC :: innerRev) =>
        if closeC /= ']' && closeC /= ')' then Missing
        else case splitOnChar ',' (reverse innerRev) of
          [loCs, hiCs] => case numericTextFault (pack (stripQuotes loCs)) of
            Found f => Found f
            Missing => numericTextFault (pack (stripQuotes hiCs))
          _ => Missing
      _ => Missing
  _ => Missing

typedNumericFault : TypeResolver r -> Nat -> ScalarTy r -> String -> Lookup LiteralFault
typedNumericFault _ Z _ _ = Missing
typedNumericFault _ (S _) (TyNumeric _) s = numericTextFault s
typedNumericFault _ (S _) (TyRange rt) s = case rangeBase rt of
  RangeNumeric => numericRangeEndpointsFault (unpack s)
  _ => Missing
typedNumericFault res (S k) (TyRefinement q) s = case res.typeEntry (res.spell.slotName q).name of
  Found (RefinementType _ _ base _ _) => typedNumericFault res k base s
  _ => Missing
typedNumericFault _ (S _) _ _ = Missing

-- Validate a typed literal at its resolved ScalarTy, refusing NUL/non-NFC text, out-of-range numbers, unknown enum
-- handles, empty/unbounded ranges, invalid refinements, or raw sum/search/set literals at the literal's own node.
validateTyped : (TermEnv r) -> (ScalarTy r) -> String -> Outcome Literal
validateTyped env TyText s =
  if not (hasNul s) && isNfc s then Done (LitTyped s) else refuse env (LiteralNotNfc s)
validateTyped env (TyPattern _) s =
  if hasNul s || not (isNfc s) then refuse env (LiteralNotNfc s)
  else if validPatternText s then Done (LitTyped s)
  else refuse env (InvalidLiteral LiteralNumeric (NotADecimal s))
validateTyped env (TySet d) s =
  if validTypedFor env.resolver (TySet d) s
    then case parseSetHandles s of
      Found hs => Done (LitSet (env.resolver.spell.slotName d) (sort hs))
      Missing => refuse env (InvalidLiteral LiteralNumeric (NotADecimal s))
    else refuse env (InvalidLiteral LiteralNumeric (NotADecimal s))
validateTyped env (TyRefinement q) s =
  if validTypedFor env.resolver (TyRefinement q) s
    then case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
      Found (RefinementType _ _ (TySet d) _ _) => case parseSetHandles s of
        Found hs => Done (LitSet (env.resolver.spell.slotName d) (sort hs))
        Missing => refuse env (LiteralOutsideRefinement (env.resolver.spell.slotName q) s)
      _ => Done (LitTyped s)
    else case typedNumericFault env.resolver 2 (TyRefinement q) s of
      Found fault => refuse env (InvalidLiteral LiteralNumeric fault)
      Missing => refuse env (LiteralOutsideRefinement (env.resolver.spell.slotName q) s)
validateTyped env t s =
  if validTypedFor env.resolver t s
    then Done (LitTyped s)
    else case typedNumericFault env.resolver 2 t s of
      Found fault => refuse env (InvalidLiteral LiteralNumeric fault)
      Missing => refuse env (InvalidLiteral LiteralNumeric (NotADecimal s))

-- Whether a literal written without a type can stand at a type (without a resolver: base types only).
-- Every UInteger and UDecimal is already checked against PostgreSQL 19's numeric digit bounds at its sole construction
-- sites (`inferGuarded` and `valueAt`).
litFitsBase : UntypedLit -> (ScalarTy r) -> Bool
litFitsBase (UBool _) TyBool = True
litFitsBase (UBool _) _ = False
litFitsBase (UInteger n) TyInt2 = fitsInt2 n
litFitsBase (UInteger n) TyInt4 = fitsInt4 n
litFitsBase (UInteger n) TyInt8 = fitsInt8 n
litFitsBase (UInteger n) TyNatural = fitsNatural n
litFitsBase (UInteger _) (TyNumeric NumericAny) = True
litFitsBase (UInteger _) (TyNumeric NumericIntegral) = True
litFitsBase (UInteger n) (TyNumeric (NumericFixed p s _)) = fixedNumericFits p s (unpack (show n))
litFitsBase (UInteger _) TyFloat4 = True
litFitsBase (UInteger _) TyFloat8 = True
litFitsBase (UInteger _) TyMoney = True
litFitsBase (UInteger _) _ = False
litFitsBase (UDecimal _) (TyNumeric NumericAny) = True
litFitsBase (UDecimal _) (TyNumeric NumericIntegral) = False
litFitsBase (UDecimal d) (TyNumeric (NumericFixed p s _)) = fixedNumericFits p s (unpack d)
litFitsBase (UDecimal _) TyFloat4 = True
litFitsBase (UDecimal _) TyFloat8 = True
litFitsBase (UDecimal d) TyMoney = validMoneyText (unpack d)
litFitsBase (UDecimal _) _ = False
litFitsBase (UText s) TyText = not (hasNul s) && isNfc s
litFitsBase (UText s) TyDate = case parseDateDays (unpack s) of { Found _ => True; Missing => False }
litFitsBase (UText s) TyTimestamp = case parseTimestampMicros (unpack s) of { Found _ => True; Missing => False }
litFitsBase (UText s) TyUuid = validUuidText (unpack s)
litFitsBase (UText s) TyInet = validInetOrCidr False (unpack s)
litFitsBase (UText s) TyCidr = validInetOrCidr True (unpack s)
litFitsBase (UText s) (TyRange rt) = validRangeText (rangeBase rt) (unpack s)
litFitsBase (UText s) TyBytea = validByteaText (unpack s)
litFitsBase (UText s) TySha256 = validSha256Text (unpack s)
litFitsBase (UText s) (TyVector d _) = validVectorText d (unpack s)
litFitsBase (UText _) _ = False

-- Whether a literal written without a type can stand at a type: an integer within the target's bounds, a decimal at a
-- fitting fractional type (never NumericIntegral), a boolean at bool, a text at text/date/timestamp/uuid/inet/cidr/
-- bounded non-empty range/declared enum handle (never sum, search, set or pattern). A refinement validates against its
-- declared base type (and integral interval when known), never a wildcard.
litFits : TypeResolver r -> UntypedLit -> (ScalarTy r) -> Bool
litFits res v (TyRefinement q) = case res.typeEntry (res.spell.slotName q).name of
  Found (RefinementType _ _ base _ facts) =>
    litFitsBase v base && (case (v, facts.values) of
      (UInteger n, ValuesWithin lo hi) => lo <= n && n <= hi
      _ => True)
  _ => False
litFits res (UText s) (TyEnum d) = validEnumHandle res d (mkName s)
litFits _ v t = litFitsBase v t

-- The type the terms meet at: the first typed term's a literal fits; with no typed term, the widest literal's default
-- (a decimal beside integers is numeric); numerics of two typmods meet at numeric of no typmod. Order-independent for
-- literals.
export
unifyTy : (TypeResolver r) -> List (Term {r} ctx) -> (ScalarTy r)
unifyTy cat ts = case typed ts of
    Found t@(TyNumeric p) => if any (otherTypmod p) ts then TyNumeric NumericAny else t
    Found t => t
    Missing => if any isDecimal ts then TyNumeric NumericAny else case ts of
      [] => TyBool
      (t :: _) => termTy cat t
  where
    typed : List (Term {r} ctx) -> Lookup (ScalarTy r)
    typed [] = Missing
    typed (Typed a :: _) = Found (anyTy a)
    typed (_ :: rest) = typed rest
    isDecimal : Term {r} ctx -> Bool
    isDecimal (Untyped (UDecimal _)) = True
    isDecimal _ = False
    otherTypmod : NumericPrecision -> Term {r} ctx -> Bool
    otherTypmod p (Typed (MkAnyExpr (TyNumeric q) _)) = p /= q
    otherTypmod _ _ = False

termAtRes : TypeResolver r -> (t : (ScalarTy r)) -> Term {r} ctx -> Outcome (Expr ctx t)
termAtRes res t (Untyped v) =
  if litFits res v t then Done (ELit t (untypedLiteral v))
  else ice (Mistyping (LiteralKind (icedTy t)))
termAtRes _ t (Typed a) = case asTyped t a of
  IsTyped e => Done e
  NotTyped found => ice (Mistyping (TermType (icedTy t) (icedTy found)))

argsAtRes : TypeResolver r -> (ts : List (ScalarTy r)) -> List (Term {r} ctx) -> Outcome (Args ctx ts)
argsAtRes _ [] [] = Done ArgNil
argsAtRes res (t :: ts) (a :: as) = andThen (termAtRes res t a) (\x => mapOutcome (ArgCons x) (argsAtRes res ts as))
argsAtRes _ _ _ = ice (LengthsDiffer PairArguments WholeInstallation)

export
termAt : (t : (ScalarTy r)) -> Term {r} ctx -> Outcome (Expr ctx t)
termAt t (Untyped v) =
  if litFitsBase v t then Done (ELit t (untypedLiteral v))
  else ice (Mistyping (LiteralKind (icedTy t)))
termAt t (Typed a) = case asTyped t a of
  IsTyped e => Done e
  NotTyped found => ice (Mistyping (TermType (icedTy t) (icedTy found)))

export
argsAt : (ts : List (ScalarTy r)) -> List (Term {r} ctx) -> Outcome (Args ctx ts)
argsAt [] [] = Done ArgNil
argsAt (t :: ts) (a :: as) = andThen (termAt t a) (\x => mapOutcome (ArgCons x) (argsAt ts as))
argsAt _ _ = ice (LengthsDiffer PairArguments WholeInstallation)

||| A numeric term at a numeric type its values fit unrounded (Scalar.Registry's numericFits, a `Widens`): cast to it,
||| a cast that neither rounds nor raises; a numeric(p, s) column takes no value PostgreSQL would round to fit it.
export
numericInto : (t : (ScalarTy r)) -> AnyExpr {r} ctx -> Lookup (Outcome (Expr ctx t))
numericInto (TyNumeric q) (MkAnyExpr (TyNumeric p) e) = if numericFits p q
  then let f = FnCast (TyNumeric p) (TyNumeric q) in
    Found (andThen (argsAt (paramList (scalarSig f)) [Typed (MkAnyExpr _ e)]) (\as => termAt (TyNumeric q) (Typed (MkAnyExpr _ (EApply f as)))))
  else Missing
numericInto _ _ = Missing

||| A term at a type its author's context demands: one of another type is refused at the environment's node.
||| (A numeric fitting it is cast to it, numericInto.)
export
termFor : (TermEnv r) -> (t : (ScalarTy r)) -> Term {r} ctx -> Outcome (Expr ctx t)
termFor env t x = let found = termTy (env.resolver) x in case x of
  Untyped v => if litFits env.resolver v t then termAtRes env.resolver t x else refuse env (TypeMismatch (spellIn env.resolver.spell t) (spellIn env.resolver.spell found))
  Typed a => if anyTy a == t then termAtRes env.resolver t x else case numericInto t a of
    Found e => e
    Missing => refuse env (TypeMismatch (spellIn env.resolver.spell t) (spellIn env.resolver.spell found))

export
termAny : (TypeResolver r) -> Term {r} ctx -> AnyExpr ctx
termAny _ (Typed a) = a
termAny cat (Untyped v) = MkAnyExpr (defaultTy cat v) (ELit (defaultTy cat v) (untypedLiteral v))

||| A term at its refinement's base, when it is of a refinement type (FnAtBase); any other term as it is.
export
atBase : (TermEnv r) -> Term {r} ctx -> Outcome (Term ctx)
atBase env t@(Typed (MkAnyExpr (TyRefinement q) _)) = case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
  Found (RefinementType _ _ b Widens facts) => let f = FnAtBase q b facts.values in
    mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) [t])
  Found (RefinementType _ _ _ (ErasedWith g) _) => refuse env (ErasureRefused (IdentityWidened g))
  _ => Done t
atBase _ t = Done t

export
cmpOf : CompareOp -> CmpOp
cmpOf CompareEq = CmpEq
cmpOf CompareNe = CmpNe
cmpOf CompareLt = CmpLt
cmpOf CompareLe = CmpLe
cmpOf CompareGt = CmpGt
cmpOf CompareGe = CmpGe


-- A term at the type it is compared at, where its own type reaches it by a relabel (Scalar.Registry.relabels: a
-- natural at int8, a numeric of a typmod at numeric of no typmod), which changes no value and keeps an index of the
-- term serving the comparison; a cast to another typmod would round and hide the index. Any other term as it is.
carriedTo : (t : (ScalarTy r)) -> Term {r} ctx -> Outcome (Term ctx)
carriedTo t x@(Typed (MkAnyExpr ty _)) =
  if ty /= t && relabels ty t
    then let f = FnCast ty t in mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) [x])
    else Done x
carriedTo _ x = Done x

-- `op` applied to two terms at one type (a numeric of a typmod carried to numeric of no typmod, where that is it).
compareAtTyRes : TypeResolver r -> CmpOp -> (t : (ScalarTy r)) -> Term {r} ctx -> Term ctx -> Outcome (Expr ctx TyBool)
compareAtTyRes res op t l rt =
  let f = FnCompare op t in
  andThen (both (carriedTo t l) (carriedTo t rt)) (\(l', r') => andThen (argsAtRes res (paramList (scalarSig f)) [l', r']) (\as => case asTyped TyBool (MkAnyExpr _ (EApply f as)) of
    IsTyped e => Done e
    NotTyped found => ice (Mistyping (NotBool (icedTy found)))))

compareAtTy : CmpOp -> (t : (ScalarTy r)) -> Term {r} ctx -> Term ctx -> Outcome (Expr ctx TyBool)
compareAtTy op t l rt =
  let f = FnCompare op t in
  andThen (both (carriedTo t l) (carriedTo t rt)) (\(l', r') => andThen (argsAt (paramList (scalarSig f)) [l', r']) (\as => case asTyped TyBool (MkAnyExpr _ (EApply f as)) of
    IsTyped e => Done e
    NotTyped found => ice (Mistyping (NotBool (icedTy found)))))

||| Whether PostgreSQL's `=` at a type is value identity (what an equality fact needs): never a float's (-0 = 0), a
||| refinement type's by its base (Check.Schema's `baseIdentity`, recorded in the catalogue), a discrete range's
||| (`int4`, `int8`, `date`, or a refinement over one: PostgreSQL canonicalizes every value to `[lo, hi)` or `empty`),
||| never a continuous range's (`numeric`, `timestamp`), a sum's where every field of every arm has it (its cell's `=`
||| is its tag's and its fields', record by record), and not decided for a vector, a search document or a set.
export
eqIdentity : (TypeResolver r) -> (ScalarTy r) -> Bool
eqIdentity res = go (S res.sumLayout.sums)
  where
    discreteRange : RangeBase -> Bool
    discreteRange RangeInt4 = True
    discreteRange RangeInt8 = True
    discreteRange RangeDate = True
    discreteRange RangeNumeric = False
    discreteRange RangeTimestamp = False

    go : Nat -> ScalarTy r -> Bool
    go _ TyFloat4 = False
    go _ TyFloat8 = False
    go _ (TyRange rt) = discreteRange (rangeBase rt)
    go _ (TyVector _ _) = False
    go _ (TySearch _) = False
    go _ (TySet _) = True
    go _ (TyPattern _) = False
    go _ (TyRefinement q) = case res.typeEntry (res.spell.slotName q).name of
      Found (RefinementType _ identity _ _ _) => identity
      _ => False
    go Z (TySum _) = False
    go (S k) (TySum q) = case res.typeEntry (res.spell.slotName q).name of
      Found (SumType _ _ arms) => all (\(_, fs) => all (\(_, t) => go k t) fs) arms
      _ => False
    go _ _ = True

||| Whether PostgreSQL defines `=` (and btree ordering for UNION) at every type of a disjoint-arm union, reflexive on
||| Grizzle's values (float NaN is forbidden at the type boundary).
export
pgUnionEq : (TypeResolver r) -> (ScalarTy r) -> Bool
pgUnionEq res = go (S (S res.sumLayout.sums))
  where
    go : Nat -> ScalarTy r -> Bool
    go Z _ = False
    go (S k) (TyRefinement q) = case res.typeEntry (res.spell.slotName q).name of
      Found (RefinementType _ _ base _ _) => go k base
      _ => False
    go (S k) (TySum q) = case res.typeEntry (res.spell.slotName q).name of
      Found (SumType _ _ arms) => all (\(_, fs) => all (\(_, t) => go k t) fs) arms
      _ => False
    go _ TyFloat4 = True
    go _ TyFloat8 = True
    go _ (TyRange _) = True
    go _ (TyVector _ _) = False
    go _ (TySearch _) = False
    go _ (TySet _) = True
    go _ (TyPattern _) = False
    go _ _ = True

isEquality : CmpOp -> Bool
isEquality CmpEq = True
isEquality CmpNe = True
isEquality _ = False

||| Two operands compared by `op`, at the type they are compared at: one type (two typed operands of two types are
||| refused, but two numerics of two typmods meet at numeric of no typmod: PostgreSQL has one numeric `=` and `<`), where
||| `=` is identity for an equality, and where PostgreSQL defines the ordering (Scalar.Registry's `fnDefined`, the one
||| rule: a refinement is ordered as its base is); a literal operand must fit it. A refinement orders against its own
||| base too, read at its base (FnAtBase), and against no other type: two refinements of one base stay two types, and an
||| equality of a refinement and its base stays refused, so a refinement's identity is nominal.
export
compared : (TermEnv r) -> CmpOp -> Term {r} ctx -> Term ctx -> Outcome (Expr ctx TyBool)
compared env op l rt = case (l, rt) of
    (Typed a, Typed b) => case comparisonMeet (anyTy a) (anyTy b) of
      Found t => decide t l rt
      Missing => case (againstBase (anyTy a) (anyTy b), againstBase (anyTy b) (anyTy a)) of
        (Found t, _) => andThen (atBase env l) (\l' => decide t l' rt)
        (_, Found t) => andThen (atBase env rt) (\r' => decide t l r')
        _ => notYet env ComparisonOfTwoTypes
    _ => let t = unifyTy (env.resolver) [l, rt] in andThen (fits t l) (\_ => andThen (fits t rt) (\_ => decide t l rt))
  where
    -- The type an ordering meets a refinement and an operand of its base at (the base's meet with it); none for an
    -- equality, or where the other operand is not of the refinement's base.
    againstBase : (ScalarTy r) -> (ScalarTy r) -> Lookup (ScalarTy r)
    againstBase (TyRefinement q) other = if isEquality op then Missing
      else case (env.resolver).typeEntry ((env.resolver).spell.slotName q).name of
        Found (RefinementType _ _ base _ _) => comparisonMeet base other
        _ => Missing
    againstBase _ _ = Missing

    decide : (ScalarTy r) -> Term {r} ctx -> Term ctx -> Outcome (Expr ctx TyBool)
    decide t x y = if isEquality op
      then (if eqIdentity (env.resolver) t then compareAtTyRes env.resolver op t x y else notYet env EqualityOfType)
      else (if fnDefined env.resolver.spell (FnCompare op t) then compareAtTyRes env.resolver op t x y else notYet env OrderingOfType)
    fits : (ScalarTy r) -> Term {r} ctx -> Outcome ()
    fits t (Untyped v) = if litFits env.resolver v t then Done () else refuse env (TypeMismatch (spellIn env.resolver.spell t) (spellIn env.resolver.spell (defaultTy (env.resolver) v)))
    fits _ (Typed _) = Done ()

fitting : (TermEnv r) -> (ScalarTy r) -> UntypedLit -> Outcome Literal
fitting env t v =
  if litFits env.resolver v t then Done (untypedLiteral v)
  else refuse env (TypeMismatch (spellIn env.resolver.spell t) (spellIn env.resolver.spell (defaultTy env.resolver v)))

-- A list element of `in` at the tested term's type: an untyped literal that fits it, or a typed one of that type (or a
-- numeric whose values fit unrounded, `numericFits`), validated at its type; any other is refused at the element's node.
export
valueAt : (TermEnv r) -> (ScalarTy r) -> ValueDesc -> Outcome Literal
valueAt env t (ValueTyped ty s) = andThen (env.resolver.scalarOf ty) (\u =>
  if u == t || fitsNumeric u t then validateTyped env u s
  else refuse env (TypeMismatch (spellIn env.resolver.spell t) (spellIn env.resolver.spell u)))
  where
    fitsNumeric : ScalarTy r -> ScalarTy r -> Bool
    fitsNumeric (TyNumeric p) (TyNumeric q) = numericFits p q
    fitsNumeric _ _ = False
valueAt env t (ValueText x) = fitting env t (UText x.raw)
valueAt env t (ValueInteger (MkIntegerText x _)) = case numericTextFault x of
  Found fault => refuse env (InvalidLiteral LiteralNumeric fault)
  Missing => fitting env t (UInteger (cast x))
valueAt env t (ValueDecimal (MkDecimalText x _)) = case numericTextFault x of
  Found fault => refuse env (InvalidLiteral LiteralNumeric fault)
  Missing => fitting env t (UDecimal x)
valueAt env t (ValueBoolean b) = fitting env t (UBool b)

||| A constant relation's row checked cell-by-cell against its heading at `[AtIndex colIx]`.
export
litRowChecked : (TermEnv r) -> (fs : List (Attribute r)) -> Nat -> List ValueDesc -> Outcome (LitRow {r} fs)
litRowChecked _ [] _ [] = Done LitNil
litRowChecked env (f :: fs) colIx (v :: vs) =
  mapOutcome (\(l, ls) => LitCons l ls)
    (both (valueAt (under env [AtIndex colIx]) (attributeTy f) v) (litRowChecked env fs (S colIx) vs))
litRowChecked _ _ _ _ = ice (LengthsDiffer PairConstantRow WholeInstallation)

-- The attribute of a row of the context, by name.
export
colAt : (ctx : List (Heading r)) -> Nat -> AttrName -> Outcome (AnyExpr {r} ctx)
colAt ctx row a = case lookupRow ctx row of
  RowMissing => ice (PastItsEnd MRow WholeInstallation)
  RowFound h r => case lookupColNamed h a of
    ColFound t c => Done (MkAnyExpr t (ECol r c))
    ColMissing => ice (Missed (LookupMember MAttribute WholeInstallation))

||| The attribute of a row of the context, by its name as the description spells it.
export
colNamedAt : (ctx : List (Heading r)) -> Nat -> String -> Outcome (AnyExpr {r} ctx)
colNamedAt ctx row a = andThen (attrName a) (colAt ctx row . Authored)

||| Atom i's attribute a, and its position j in the atom's heading: refused at the term's node when the rule has no
||| atom i, or its atom (the relation it reads) lacks the attribute.
atomAttr : (TermEnv r) -> List (RuleSubject, (Heading r)) -> Nat -> String -> Outcome (IdentName, Nat)
atomAttr env hs i a = case indexList i hs of
  Missing => notYet env AttributeOfUnheldAtom
  Found (q, h) => case identName a of
    IsIdentName u => case positionOf u Z (attributes h) of
      Found j => Done (u, j)
      Missing => refuse env (UnknownAttribute q a NoNearest)
    NotIdentName _ => refuse env (UnknownAttribute q a NoNearest)
  where
    positionOf : IdentName -> Nat -> List (Attribute r) -> Lookup Nat
    positionOf _ _ [] = Missing
    positionOf u j (f :: fs) = if isAuthored u (attributeName f) then Found j else positionOf u (S j) fs

export
attrRef : TermEnv r -> (ctx : List (Heading r)) -> Nat -> String -> Outcome (AnyExpr {r} ctx)
attrRef env ctx i a = case env.context of
  OnRow _ _ _ => foreign env ReadsRuleTerm
  InProgram _ => at env.atoms i
  where
    -- atom i of the innermost scope holding it; a leaf past a scope's atoms reads the scope beyond, that many fewer
    at : AttrAt r -> Nat -> Outcome (AnyExpr ctx)
    at (RegionAtoms n b hs beyond) j = case (j < n, beyond) of
      (False, NoAtoms) => andThen (atomAttr env hs j a) (\(u, _) => colAt ctx (b + minus (minus (length hs) j) 1) (Authored u))
      (False, _) => at beyond (minus j n)
      (True, _) => andThen (atomAttr env hs j a) (\(u, _) => colAt ctx (b + minus (minus (length hs) j) 1) (Authored u))
    at (BindingRow row hs _ beyond) j = case (j < length hs, beyond) of
      (False, NoAtoms) => andThen (atomAttr env hs j a) (\(_, c) => colAt ctx row (Positional j c))
      (False, _) => at beyond (minus j (length hs))
      (True, _) => andThen (atomAttr env hs j a) (\(_, c) => colAt ctx row (Positional j c))
    at NoAtoms _ = foreign env ReadsRuleTerm


export
sumArmInfo : (TermEnv r) -> (ScalarTy r) -> String -> Outcome (ScalarTy r, List (String, (ScalarTy r)))
sumArmInfo env (TySum q) tag = case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
  Found (SumType _ tagTy arms) => case filter (\(t, _) => t == tag) arms of
    ((_, as) :: _) => Done (tagTy, as)
    [] => refuse env (ArmNotDeclared (env.resolver.spell.slotName q) tag)
  _ => ice (Missed (LookupDecl (MkDeclPath DeclSum (env.resolver.spell.slotName q))))
sumArmInfo env t _ = refuse env (NotASum (spellIn env.resolver.spell t))

export
sumArmAttrs : (TermEnv r) -> (ScalarTy r) -> String -> Outcome (List (String, (ScalarTy r)))
sumArmAttrs env ty tag = mapOutcome snd (sumArmInfo env ty tag)

export
fnOf : TypeResolver r -> String -> Outcome (FunctionSig r)
fnOf res n = case res.functionOf n of
  Found f => Done f
  Missing => ice (Missed (LookupKind DeclFunction))

-- The argument types a compute is resolved at: a typed argument's own; a literal's, the first typed sibling's type it
-- fits, else its default (so `substring(text, 1, 3)` resolves at text, int8, int8).
export
argTypes : (TypeResolver r) -> List (Term {r} ctx) -> List (ScalarTy r)
argTypes cat ts = map one ts
  where
    sibling : UntypedLit -> List (Term {r} ctx) -> Lookup (ScalarTy r)
    sibling _ [] = Missing
    sibling v (Typed a :: rest) = if litFits cat v (anyTy a) then Found (anyTy a) else sibling v rest
    sibling v (_ :: rest) = sibling v rest
    one : Term {r} ctx -> (ScalarTy r)
    one (Typed a) = anyTy a
    one (Untyped v) = case sibling v ts of
      Found t => t
      Missing => defaultTy cat v

-- The case's arms over its subject's sum, each the sum's arm once, in the sum's order; else each unknown and repeated
-- arm refused at its node, and the missing ones at the case's.
exactArms : (TermEnv r) -> (TermEnv r) -> (ScalarTy r) -> List (CaseArmDesc, Term {r} ctx) -> Outcome (List (CaseArmDesc, Term ctx))
exactArms env armsEnv (TySum q) arms = case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
  Found (SumType _ _ sumArms) =>
    let declared = map fst sumArms
        tags = map (\(MkCaseArm tag _, _) => tag.text) arms
        indexed = zip [0 .. length tags] tags
        unknown = concatMap (\(i, tag) => if elem tag declared then [] else [atArm i (UnknownArm tag)]) indexed
        repeated = concatMap (\(i, tag) => if elem tag (take i tags) then [atArm i (RepeatedArm tag)] else []) indexed
        missing = case filter (\d => not (elem d tags)) declared of
          [] => []
          (m :: ms) => [MkRefusal (InDescription env.at) (CaseArmsMismatch (env.resolver.spell.slotName q) (MissingArms (MkNonEmpty m ms)))]
    in case unknown ++ repeated ++ missing of
         (r :: rs) => Refused (MkNonEmpty r rs)
         [] => Done (concatMap (\d => filter (\(MkCaseArm tag _, _) => tag.text == d) arms) declared)
  _ => ice (Missed (LookupDecl (MkDeclPath DeclSum (env.resolver.spell.slotName q))))
  where
    atArm : Nat -> CaseArmFault -> Refusal
    atArm i f = MkRefusal (InDescription (armsEnv.at ++ [AtIndex i])) (CaseArmsMismatch (env.resolver.spell.slotName q) f)
exactArms env _ t _ = refuse env (NotASum (spellIn env.resolver.spell t))

-- Each arm at the case's type; an arm of another type is refused at its node.
armsFor : (TermEnv r) -> (t : (ScalarTy r)) -> List (CaseArmDesc, Term {r} ctx) -> Outcome (List (CaseArm ctx t))
armsFor _ _ [] = Done []
armsFor env t ((MkCaseArm tag _, v) :: rest) = andThen (termFor env t v) (\e => mapOutcome (MkCaseArm tag e ::) (armsFor env t rest))

||| Named arguments at their declared parameters' or arm fields' types: each argument is checked at its own node
||| (`under argsEnv [AtIndex i, AtKey "value"]`) via `termFor`, so fitting numerics widen cleanly (`numericInto`) and
||| incompatible terms emit `TypeMismatch` rather than an internal compiler error.
typedNamed : (argsEnv : TermEnv r) -> RuleSubject -> Nat -> List (String, (ScalarTy r)) -> List (String, Term {r} ctx) -> Outcome (NamedArgs ctx)
typedNamed _ _ _ _ [] = Done NamedNil
typedNamed argsEnv subject i ps ((n, v) :: rest) =
  let one : Outcome (AnyExpr {r} ctx)
      one = case lookupAssoc n ps of
        Found t => mapOutcome (MkAnyExpr t) (termFor (under argsEnv [AtIndex i, AtKey "value"]) t v)
        Missing => refuse (under argsEnv [AtIndex i]) (UnknownAttribute subject n NoNearest) in
  mapOutcome (\(MkAnyExpr t e, more) => NamedCons n t e more) (both one (typedNamed argsEnv subject (S i) ps rest))

||| A key term of a constant lookup over a heading of attributes fs: the slot its key attribute stands at, and the term at
||| that attribute's type.
record KeyedTerm (fs : List (Attribute r)) (ctx : List (Heading r)) where
  constructor MkKeyedTerm
  slot : Fin (length fs)
  term : Expr {r} ctx (attributeTy (index' fs slot))

-- Whether two literals of one type are one value by their spelling (PostgreSQL's input text): equal spellings are one
-- value; unequal spellings may still be one (decimal 1.0 and 1.00), so a match is sound and a miss is a refusal only.
sameValue : Literal -> Literal -> Bool
sameValue (LitText a) (LitText b) = a == b
sameValue (LitTyped a) (LitTyped b) = a == b
sameValue (LitText a) (LitTyped b) = a == b
sameValue (LitTyped a) (LitText b) = a == b
sameValue (LitInteger a) (LitInteger b) = a == b
sameValue (LitInteger a) (LitTyped b) = show a == b
sameValue (LitTyped a) (LitInteger b) = a == show b
sameValue (LitDecimal a) (LitDecimal b) = a == b
sameValue (LitDecimal a) (LitTyped b) = a == b
sameValue (LitTyped a) (LitDecimal b) = a == b
sameValue (LitBool a) (LitBool b) = a == b
sameValue (LitSet q1 a) (LitSet q2 b) = q1 == q2 && a == b
sameValue _ _ = False

-- A literal row's value at a slot.
litAt : LitRow {r} fs -> Fin (length fs) -> Literal
litAt (LitCons l _) FZ = l
litAt (LitCons _ rest) (FS j) = litAt rest j

-- A key whose every term is a literal, each with its literal; any other key is no literal key.
literalKey : List (KeyedTerm {r} fs ctx) -> Lookup (List (KeyedTerm fs ctx, Literal))
literalKey [] = Found []
literalKey (k :: ks) = case k.term of
  ELit _ l => mapLookup ((k, l) ::) (literalKey ks)
  _ => Missing

-- The first tuple that holds a literal key: each key literal one value with the tuple's at its slot.
heldTuple : List (KeyedTerm {r} fs ctx, Literal) -> List (LitRow fs) -> Lookup (LitRow fs)
heldTuple _ [] = Missing
heldTuple ks (t :: ts) = if all (\(k, l) => sameValue (litAt t k.slot) l) ks then Found t else heldTuple ks ts

-- Whether one tuple holds the key terms: each term equal to the tuple's value at its slot.
tupleHolds : {fs : List (Attribute r)} -> List (KeyedTerm {r} fs ctx) -> LitRow fs -> Outcome (Expr ctx TyBool)
tupleHolds ks tuple = mapOutcome conjoin (outcomeList (\(MkKeyedTerm slot e) =>
  compareAtTy CmpEq (attributeTy (index' fs slot)) (Typed (MkAnyExpr _ e)) (Typed (MkAnyExpr _ (ELit (attributeTy (index' fs slot)) (litAt tuple slot))))) ks)

-- Whether some tuple holds the key terms: a key of one attribute is `in` the tuples' values; a constant of no tuple
-- holds none.
constantHolds : {fs : List (Attribute r)} -> List (KeyedTerm {r} fs ctx) -> List (LitRow fs) -> Outcome (Expr ctx TyBool)
constantHolds [k] tuples = case map (\t => litAt t k.slot) tuples of
  [] => Done (ELit TyBool (LitBool False))
  (l :: rest) => Done (EIn k.term l rest)
constantHolds ks tuples = andThen (outcomeList (tupleHolds ks) tuples) (\ps => case ps of
  [] => Done (ELit TyBool (LitBool False))
  (p :: rest) => Done (disjoin (MkNonEmpty p rest)))

-- The constant a lookup names, or its refusal: a declared relation that is no constant (GZ0235), or no declared one.
constantNamed : (TermEnv r) -> Name -> Outcome (ConstantEntry r)
constantNamed env r = case env.resolver.constantOf r of
  IsConstant c => Done c
  NotConstant q => refuse env (ConstantLookup q NotAConstant)
  Undeclared => refuse env (UnknownDeclaration DeclRelation r.text NoNearest)

||| The slot of a heading's attribute by its name.
export
slotNamed : (fs : List (Attribute r)) -> Name -> Lookup (Fin (length fs))
slotNamed [] _ = Missing
slotNamed (f :: fs) a = if attrNameText (attributeName f) == a.text then Found FZ else mapLookup FS (slotNamed fs a)

-- Whether a lookup's key is the key attributes, in the key's order, of one atom of the rule over the constant itself:
-- that atom's tuple is the key's, so the key is held.
boundByAtom : (TermEnv r) -> (ConstantEntry r) -> NonEmpty ExprDesc -> Lookup Nat
boundByAtom env c (MkNonEmpty x xs) = case x of
  ExprAttribute (MkSafeNat i _) _ => if sameAtom i (x :: xs) (neToList c.key) && overConstant i then Found i else Missing
  _ => Missing
  where
    sameAtom : Nat -> List ExprDesc -> List (Fin (length (attributes c.heading))) -> Bool
    sameAtom _ [] [] = True
    sameAtom i (ExprAttribute j n :: rest) (k :: ks) =
      i == j.value && n.text == attrNameText (attributeName (index' (attributes c.heading) k)) && sameAtom i rest ks
    sameAtom _ _ _ = False
    atomsOf : AttrAt r -> List (RuleSubject, Heading r)
    atomsOf (RegionAtoms _ _ hs _) = hs
    atomsOf (BindingRow _ hs _ _) = hs
    atomsOf NoAtoms = []
    overConstant : Nat -> Bool
    overConstant i = case indexList i (atomsOf env.atoms) of
      Found (q, _) => q == OfDecl c.constantName
      Missing => False

||| A test standing as a value at the term's node: the mark the binding row holds for that node (its boolean column,
||| `Positional (length atoms + j) 0` for mark j), through `via` (the semijoin's mark itself, the antijoin's negated). A
||| node no mark names (a test in a rule of no binding row, a derived relation's or a row predicate's, or under a term
||| the head's marks do not reach) is refused as the construct not lowered (`no`).
markRef : (TermEnv r) -> (ctx : List (Heading r)) -> Unimplemented -> (Expr {r} ctx TyBool -> Expr ctx TyBool) -> Outcome (Term {r} ctx)
markRef env ctx no via = case env.atoms of
  BindingRow row hs ms _ => case findIndexOf env.at 0 ms of
    Found j => andThen (colAt ctx row (Positional (length hs + j) 0)) (\a => case asTyped TyBool a of
      IsTyped e => Done (Typed (MkAnyExpr TyBool (via e)))
      NotTyped _ => ice (Mistyping (ReturnKindDiffers (SubjectNode env.at))))
    Missing => notYet env no
  _ => notYet env no
  where
    findIndexOf : JsonPath -> Nat -> List JsonPath -> Lookup Nat
    findIndexOf _ _ [] = Missing
    findIndexOf p j (q :: qs) = if p == q then Found j else findIndexOf p (S j) qs

--------------------------------------------------------------------------------
-- Order where a term stands: what makes a range never empty
--------------------------------------------------------------------------------

||| A type at its refinement's base (a refinement's base type), any other type itself: what order reads (Computed's orderKeyOf).
export
refinedBase : TypeResolver r -> ScalarTy r -> ScalarTy r
refinedBase res t@(TyRefinement q) = case res.typeEntry (res.spell.slotName q).name of
  Found (RefinementType _ _ b _ _) => b
  _ => t
refinedBase _ t = t

||| A proof that one endpoint lies strictly below another where they stand, by their order keys: a guard states it, or
||| the upper is the lower plus an integer literal of at least 1. Minted only by `below`, which a range of the two
||| requires (rangeOf), so no range a term builds is empty.
public export
data EndsOrdered : (0 lo : ExprKey r) -> (0 hi : ExprKey r) -> Type where
  Stated : EndsOrdered lo hi
  Successor : (k : Integer) -> (0 pos : (k >= 1) = True) -> EndsOrdered lo hi

-- An integer literal's value, or none.
literalInteger : ExprKey r -> Lookup Integer
literalInteger (KLit _ (LitInteger n)) = Found n
literalInteger (KLit _ (LitTyped s)) = if isIntegerText s then Found (cast s) else Missing
literalInteger _ = Missing

-- The upper as the lower plus a literal of at least 1.
successorOf : TypeResolver r -> ExprKey r -> ExprKey r -> Lookup (EndsOrdered lo hi)
successorOf res l (KApply (FnArith Add _) [x, y]) =
  case (orderKeyOf (refinedBase res) x == l, literalInteger y, orderKeyOf (refinedBase res) y == l, literalInteger x) of
    (True, Found k, _, _) => atLeastOne k
    (_, _, True, Found k) => atLeastOne k
    _ => Missing
  where
    atLeastOne : Integer -> Lookup (EndsOrdered lo hi)
    atLeastOne k = case decEq (k >= 1) True of
      Yes pos => Found (Successor k pos)
      No _ => Missing
successorOf _ _ _ = Missing

||| Whether the guards where a term stands prove `lo` below `hi`: a stated guard, else `hi` the successor of `lo`.
export
below : TypeResolver r -> List (ExprKey r, ExprKey r) -> (lo, hi : ExprKey r) -> Lookup (EndsOrdered lo hi)
below res facts lo hi =
  let l = orderKeyOf (refinedBase res) lo
      h = orderKeyOf (refinedBase res) hi in
  if elem (l, h) facts then Found Stated else successorOf res l h

mutual
  -- A term in a row context under enclosing `cond` guards, at its own type (a literal stays untyped until its context
  -- types it).
  inferGuarded : Guards r -> (TermEnv r) -> (ctx : List (Heading r)) -> ExprDesc -> Outcome (Term {r} ctx)
  inferGuarded _ env ctx (ExprAttribute i a) = mapOutcome Typed (attrRef env ctx i.value a.text)
  inferGuarded _ env ctx (ExprOuter a) = case (env.context, env.outer) of
    (OnRow _ _ _, _) => foreign env ReadsRuleTerm
    (InProgram _,Found row) => mapOutcome Typed (colNamedAt ctx row a.text)
    (InProgram _,Missing) => ice (Unproduced ShapeParentUnnested (SubjectNode env.at))
  inferGuarded _ env ctx (ExprParam n) = case env.context of
   OnRow _ _ _ => foreign env ReadsParameter
   InProgram _ => case lookupMap n (env.params) of
    Found t => Done (Typed (MkAnyExpr t (EParam n.text t)))
    Missing => case lookupMap n (env.rowsParams) of
      Found _ => notYet env ParameterAsTerm
      Missing => refuse env (UnknownDeclaration DeclQuery n.text NoNearest)
  inferGuarded _ env ctx (ExprClaim c a) = case env.context of
   OnRow _ _ _ => foreign env ReadsClaim
   InProgram ReadsNoClaim => notYet env ClaimReadByProgram
   InProgram (HeldClaims held) => case held c a of
    ClaimHeld spec => case claimPresence spec of
      InEveryArm => Done (Typed (MkAnyExpr (claimType spec) (EClaim spec)))
      ArmName => Done (Typed (MkAnyExpr (claimType spec) (EClaim spec)))
      InArms _ => if elem env.at env.armSafe then Done (Typed (MkAnyExpr (claimType spec) (EClaim spec)))
                    else refuse env (ArmClaimOutsideConjunct c a)
    ClaimRefused k => refuse env k
  inferGuarded _ env ctx (ExprField a) = rowAttr env ctx a
  inferGuarded _ env ctx (ExprRow a) = rowAttr env ctx a
  inferGuarded _ env ctx (ExprLiteral (ValueTyped (TypePattern fs) s)) =
    let ty = TyPattern (MkMatchMode (elem MatchCaseless fs) (elem MatchDotAll fs)) in
    mapOutcome (\lit => Typed (MkAnyExpr ty (ELit ty lit))) (validateTyped env ty s)
  inferGuarded _ env ctx (ExprLiteral (ValueTyped t s)) =
    andThen (env.resolver.scalarOf t) (\ty =>
      mapOutcome (\lit => Typed (MkAnyExpr ty (ELit ty lit))) (validateTyped env ty s))
  inferGuarded _ env ctx (ExprLiteral (ValueText s)) = Done (Untyped (UText s.raw))
  inferGuarded _ env ctx (ExprLiteral (ValueInteger (MkIntegerText t _))) = case numericTextFault t of
    Found fault => refuse env (InvalidLiteral LiteralNumeric fault)
    Missing => Done (Untyped (UInteger (cast t)))
  inferGuarded _ env ctx (ExprLiteral (ValueDecimal (MkDecimalText d _))) = case numericTextFault d of
    Found fault => refuse env (InvalidLiteral LiteralNumeric fault)
    Missing => Done (Untyped (UDecimal d))
  inferGuarded _ env ctx (ExprLiteral (ValueBoolean b)) = Done (Untyped (UBool b))
  inferGuarded _ env _ ExprTransactionTime = case env.context of
    OnRow _ _ _ => foreign env ReadsTransactionTime
    InProgram _ => Done (Typed (MkAnyExpr TyTimestamp ETransactionTime))
  -- The range [lo, hi) of two endpoints, of their one type (a refinement the roster ranges, or a base PostgreSQL ranges),
  -- typed only where lo is proved below hi (`below`: a guard where it stands states it, or hi is lo plus a literal of at
  -- least 1), so no range a term builds is empty; else refused at the compute, the precondition named.
  inferGuarded guards env ctx (ExprCompute Desc.Ast.FnRangeOf [lo, hi]) =
    andThen (both (inferGuarded guards (under env [AtKey "args", AtIndex 0]) ctx lo) (inferGuarded guards (under env [AtKey "args", AtIndex 1]) ctx hi)) (\(lo', hi') =>
      andThen (endpointOf (unifyTy env.resolver [lo', hi'])) (\e =>
        let f = FnRange Make e in
        andThen (both (termFor (under env [AtKey "args", AtIndex 0]) (rangeElemTy e) lo')
                      (termFor (under env [AtKey "args", AtIndex 1]) (rangeElemTy e) hi')) (\(loE, hiE) =>
          andThen (argsAt (paramList (scalarSig f)) [Typed (MkAnyExpr _ loE), Typed (MkAnyExpr _ hiE)]) (\as =>
            case below env.resolver env.below (exprKey loE) (exprKey hiE) of
              Found _ => Done (Typed (MkAnyExpr _ (EApply f as)))
              Missing => refuse env (PartialOperation (fnKey env.resolver.spell f) LowerBelowUpper)))))
    where
      endpointOf : ScalarTy r -> Outcome (RangeTy r)
      endpointOf t@(TyRefinement d) = case env.resolver.refinementRange d of
        Found e => Done e
        Missing => refuse env (ComputeAtTypes (wireWord computeWords Desc.Ast.FnRangeOf) [spellIn env.resolver.spell t, spellIn env.resolver.spell t])
      endpointOf t = case rangeBaseOfTy t of
        IsRangeBase b => Done (RangeBuiltin b)
        NotRangeBase => refuse env (ComputeAtTypes (wireWord computeWords Desc.Ast.FnRangeOf) [spellIn env.resolver.spell t, spellIn env.resolver.spell t])
  inferGuarded guards env ctx (ExprCompute Desc.Ast.FnShard args) = shardTermGuarded guards (under env [AtKey "args"]) ctx args
  inferGuarded guards env ctx (ExprCompute Desc.Ast.FnTextDocument args) = textDocumentTermGuarded guards env ctx args
  -- A compute resolves at its arguments' own types; failing that, at their bases (each refinement-typed argument at
  -- its refinement's base, FnAtBase), sound since a refinement only narrows its base. No arithmetic or ordering is
  -- defined at a refinement itself (fnDefined), so add of two Moments is its base's, an int8 (greatest and least of one
  -- refinement keep it: their result is an argument); a range's
  -- bound keeps the refinement (upper of a range of Moments is a Moment). Failing both, a binary arithmetic of two
  -- numeric types resolves at their join (Scalar.Registry.joinOf), each argument widened to it, as PostgreSQL's
  -- operator resolution over its implicit casts does: add of a natural and an int8 is int8's.
  inferGuarded guards env ctx (ExprCompute fn args) = andThen (inferListGuarded guards (under env [AtKey "args"]) 0 ctx args) (\ts =>
    case (extremum fn, ts) of
      -- greatest and least of more than two are the binary one folded from the left, each step resolved as two are
      (True, x :: y :: z :: more) => andThen (computeOf [x, y]) (\xy => folded xy (z :: more))
      _ => computeOf ts)
    where
      extremum : ComputeFn -> Bool
      extremum Desc.Ast.FnGreatest = True
      extremum Desc.Ast.FnLeast = True
      extremum _ = False

      applied : (ScalarFn r) -> List (Term {r} ctx) -> Outcome (Term ctx)
      applied f xs = mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAtRes env.resolver (paramList (scalarSig f)) xs)

      widened : (a, t : (ScalarTy r)) -> Promote {r} a t -> Expr ctx a -> Outcome (Term ctx)
      widened a _ AtOwn e = Done (Typed (MkAnyExpr a e))
      widened a t (Widened _) e = applied (FnCast a t) [Typed (MkAnyExpr a e)]

      joined : List (Term {r} ctx) -> Lookup ((ScalarFn r), Outcome (List (Term ctx)))
      joined [Typed (MkAnyExpr ta ea), Typed (MkAnyExpr tb eb)] = case joinOf ta tb of
        Found (JoinAt t pa pb) => case resolveCompute env.resolver.spell env.resolver.sumLayout fn [t, t] of
          Found f@(FnArith _ _) => Found (f, mapOutcome (\(x, y) => [x, y]) (both (widened ta t pa ea) (widened tb t pb eb)))
          _ => Missing
        Missing => Missing
      joined _ = Missing

      attachRangeBounds : ScalarFn r -> ScalarFn r
      attachRangeBounds (FnRange (Width _) e@(RangeRefined q _ _)) =
        case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
          Found (RefinementType _ _ _ _ facts) => FnRange (Width facts.values) e
          _ => FnRange (Width ValuesOfBase) e
      attachRangeBounds f = f

      computeOf : List (Term {r} ctx) -> Outcome (Term ctx)
      computeOf ts = case resolveCompute env.resolver.spell env.resolver.sumLayout fn (argTypes (env.resolver) ts) of
        Found f => applied (attachRangeBounds f) ts
        Missing => andThen (gatherAll (atBase env) ts) (\bs =>
          case resolveCompute env.resolver.spell env.resolver.sumLayout fn (argTypes (env.resolver) bs) of
            Found f => applied (attachRangeBounds f) bs
            Missing => case joined bs of
              Found (f, oxs) => andThen oxs (applied f)
              Missing => refuse env (ComputeAtTypes (wireWord computeWords fn) (map (spellIn env.resolver.spell) (argTypes (env.resolver) ts))))

      folded : Term {r} ctx -> List (Term ctx) -> Outcome (Term ctx)
      folded acc [] = Done acc
      folded acc (x :: more) = andThen (computeOf [acc, x]) (\next => folded next more)
  inferGuarded guards env ctx (ExprCompare op l r) =
    andThen (both (inferGuarded guards (under env [AtKey "left"]) ctx l) (inferGuarded guards (under env [AtKey "right"]) ctx r)) (\(l', r') =>
      mapOutcome (Typed . MkAnyExpr TyBool) (compared env (cmpOf op) l' r'))
  inferGuarded guards env ctx (ExprAnd (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => Typed (MkAnyExpr TyBool (conjoin (x' :: xs')))) (both (boolTermGuarded guards (under at [AtIndex 0]) ctx x) (boolListGuarded guards at 1 ctx xs))
  inferGuarded guards env ctx (ExprOr (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => Typed (MkAnyExpr TyBool (disjoin (MkNonEmpty x' xs')))) (both (boolTermGuarded guards (under at [AtIndex 0]) ctx x) (boolListGuarded guards at 1 ctx xs))
  inferGuarded guards env ctx (ExprNot x) = mapOutcome (\x' => Typed (MkAnyExpr TyBool (ENot x'))) (boolTermGuarded guards (under env [AtKey "arg"]) ctx x)
  -- Each arm is read where its guard holds (the condition where it is taken, Computed.guardsOf): an integer arm whose
  -- values there all lie within the other's integer type is narrowed to it (`position - 1` where `position` is not 0 is
  -- a natural); a cast to an interval-bounded refinement whose guard proves the value inside the interval emits
  -- `FnAsRefinement`; an arm of any other type is refused at its node.
  -- The arm taken where the condition holds is typed under what it states of order (belowFacts), so a range there may
  -- rest on it.
  inferGuarded guards env ctx (ExprCond p a b) =
    let pO = boolTermGuarded guards (under env [AtKey "pred"]) ctx p
        holdsBelow = case pO of { Done p' => belowFacts (refinedBase env.resolver) p'; _ => [] }
        (holds, fails) = case pO of { Done p' => guardsOf p'; _ => ([], []) }
        trueGuards = holds ++ guards
        falseGuards = fails ++ guards in
    andThen (both pO (both (inferGuarded trueGuards ({ below $= (holdsBelow ++) } (under env [AtKey "whenTrue"])) ctx a)
                           (inferGuarded falseGuards (under env [AtKey "whenFalse"]) ctx b))) (\(p', a', b') =>
      let t = condTy (env.resolver) trueGuards falseGuards a' b' in
      andThen (armAt (under env [AtKey "whenTrue"]) trueGuards t a') (\x =>
        mapOutcome (\y => Typed (MkAnyExpr t (ECond p' x y))) (armAt (under env [AtKey "whenFalse"]) falseGuards t b')))
  inferGuarded guards env ctx (ExprBetween x lo hi) =
    andThen (both (inferGuarded guards (under env [AtKey "arg"]) ctx x)
                  (both (inferGuarded guards (under env [AtKey "low"]) ctx lo) (inferGuarded guards (under env [AtKey "high"]) ctx hi))) (\(x', lo', hi') =>
      mapOutcome (\(a, b) => Typed (MkAnyExpr TyBool (EAnd a b []))) (both (compared (under env [AtKey "low"]) CmpGe x' lo') (compared (under env [AtKey "high"]) CmpLe x' hi')))
  inferGuarded guards env ctx (ExprIn x (MkNonEmpty v vs)) = andThen (inferGuarded guards (under env [AtKey "arg"]) ctx x) (\x' =>
    let t = termTy (env.resolver) x'
        valsEnv = under env [AtKey "values"] in
    if not (eqIdentity env.resolver t)
      then notYet env EqualityOfType
      else andThen (termFor (under env [AtKey "arg"]) t x') (\e =>
        andThen (both (valueAt (under valsEnv [AtIndex 0]) t v) (valuesAt valsEnv 1 t vs)) (\(l, ls) =>
          Done (Typed (MkAnyExpr TyBool (EIn e l ls))))))
    where
      valuesAt : (TermEnv r) -> Nat -> (ScalarTy r) -> List ValueDesc -> Outcome (List Literal)
      valuesAt _ _ _ [] = Done []
      valuesAt venv i t (y :: ys) = mapOutcome (\(z, zs) => z :: zs) (both (valueAt (under venv [AtIndex i]) t y) (valuesAt venv (S i) t ys))
  inferGuarded guards env ctx (ExprCast to x) = andThen (both (inferGuarded guards (under env [AtKey "arg"]) ctx x) (env.resolver.scalarOf to)) (\(x', target) =>
    let from = termTy (env.resolver) x'
        f = FnCast from target
        plainCast : Outcome (Term ctx)
        plainCast = mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAtRes env.resolver (paramList (scalarSig f)) [x']) in
    case (from, target == from) of
      -- an erasable group's identity is cast to nothing else (its value would leave the group, unerased);
      -- any other widening refinement cast to its base emits FnAtBase (preserving ValuesWithin and leakproofness,
      -- byte-identical SQL); casting to another refinement over the same base whose bounds cover the source's emits
      -- FnAsRefinement over FnAtBase.
      (TyRefinement q, False) => case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
        Found (RefinementType _ _ _ (ErasedWith g) _) => refuse env (ErasureRefused (IdentityWidened g))
        Found (RefinementType _ _ base Widens facts) =>
          if target == base
            then let g = FnAtBase q base facts.values in
                 mapOutcome (\as => Typed (MkAnyExpr _ (EApply g as))) (argsAtRes env.resolver (paramList (scalarSig g)) [x'])
            else case target of
              TyRefinement q2 => case env.resolver.typeEntry (env.resolver.spell.slotName q2).name of
                Found (RefinementType _ _ base2 _ facts2) =>
                  let fitsTarget = base == base2 && (facts2.admitsBase || (case (facts.values, facts2.values) of
                        (ValuesWithin lo1 hi1, ValuesWithin lo2 hi2) => lo2 <= lo1 && hi1 <= hi2
                        _ => False)) in
                  if fitsTarget
                    then let g1 = FnAtBase q base facts.values
                             g2 = FnAsRefinement q2 base in
                         andThen (argsAtRes env.resolver (paramList (scalarSig g1)) [x']) (\as1 =>
                           mapOutcome (\as2 => Typed (MkAnyExpr _ (EApply g2 as2)))
                             (argsAtRes env.resolver (paramList (scalarSig g2)) [Typed (MkAnyExpr _ (EApply g1 as1))]))
                    else plainCast
                _ => plainCast
              _ => plainCast
        _ => plainCast
      -- a value of a refinement's base, cast to a refinement admitting every base value or whose interval predicate is
      -- proved by the value's interval under enclosing guards, is one by construction (`FnAsRefinement`, byte-identical SQL)
      (_, False) => case target of
        TyRefinement q => case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
          Found (RefinementType _ _ base _ facts) =>
            let provedWithin = base == from && (facts.admitsBase || (case (facts.values, x') of
                  (ValuesWithin lo hi, Typed (MkAnyExpr _ e)) =>
                    within (intervalUnder guards e) (between lo hi)
                  (ValuesWithin lo hi, Untyped (UInteger n)) =>
                    lo <= n && n <= hi
                  _ => False)) in
            if provedWithin
              then let g = FnAsRefinement q base in mapOutcome (\as => Typed (MkAnyExpr _ (EApply g as))) (argsAtRes env.resolver (paramList (scalarSig g)) [x'])
              else plainCast
          _ => plainCast
        _ => plainCast
      _ => plainCast)
  inferGuarded guards env ctx (ExprCall fn args) = case env.context of
   OnRow _ _ _ => foreignNamed env DeclFunction fn (\q => CallsFunction q)
   InProgram _ =>
    let argsEnv = under env [AtKey "args"]
        subject = case env.resolver.declaredName DeclFunction fn of
          Found q => OfDecl q
          Missing => OfLocal (MkSchemaName env.layer) fn.text in
    andThen (both (fnOf (env.resolver) fn.text) (inferNamedGuarded guards argsEnv 0 ctx args)) (\(fd, raw) =>
     case fd of
       MkFunctionSig params (ReturnsScalarTy t) =>
         mapOutcome (\as => Typed (MkAnyExpr t (ECall fn.text t as))) (typedNamed argsEnv subject 0 params raw)
       _ => ice (Mistyping (ReturnKindDiffers (SubjectNode env.at))))
  inferGuarded guards env ctx (ExprSumTag x) = andThen (inferGuarded guards (under env [AtKey "arg"]) ctx x) (\x' => case termTy (env.resolver) x' of
    TySum q => case env.resolver.typeEntry (env.resolver.spell.slotName q).name of
      Found (SumType _ tagTy _) => mapOutcome (\e => Typed (MkAnyExpr tagTy (ESumTag tagTy e))) (termAt (TySum q) x')
      _ => ice (Missed (LookupDecl (MkDeclPath DeclSum (env.resolver.spell.slotName q))))
    t => refuse (under env [AtKey "arg"]) (NotASum (spellIn env.resolver.spell t)))
  inferGuarded guards env ctx (ExprSumAttribute x tag a) = andThen (inferGuarded guards (under env [AtKey "arg"]) ctx x) (\x' =>
    let st = termTy (env.resolver) x' in
    andThen (sumArmAttrs env st tag.text) (\as =>
      let subject = case st of
            TySum q => OfDecl (env.resolver.spell.slotName q)
            _ => OfLocal (MkSchemaName env.layer) tag.text in
      case lookupAssoc a.text as of
        Found t => mapOutcome (\e => Typed (MkAnyExpr t (ESumField e tag a t))) (termAt st x')
        Missing => refuse (under env [AtKey "attribute"]) (UnknownAttribute subject a.text NoNearest)))
  inferGuarded guards env ctx (ExprSumMake s tag args) =
    let argsEnv = under env [AtKey "attributes"] in
    andThen (both (sumQual env.resolver s) (inferNamedGuarded guards argsEnv 0 ctx args)) (\(q, raw) =>
      andThen (sumArmAttrs env (TySum q) tag.text) (\as =>
        mapOutcome (\na => Typed (MkAnyExpr (TySum q) (ESumMake (TySum q) tag na)))
          (typedNamed argsEnv (OfDecl (env.resolver.spell.slotName q)) 0 as raw)))
  -- A case over a sum names each of the sum's arms exactly once (an unknown, a repeated or a missing arm is refused
  -- GZ0234), and its arms are held in the sum's own order, so lowering's last arm (its ELSE) is the sum's last arm and
  -- never stands for one the case left out.
  inferGuarded guards env ctx (ExprCases x (MkNonEmpty a as)) =
    let armsEnv = under env [AtKey "arms"] in
    andThen (both (inferGuarded guards (under env [AtKey "subject"]) ctx x) (both (armTermGuarded guards armsEnv 0 ctx a) (armTermsGuarded guards armsEnv 1 ctx as))) (\(x', arm0, arms0) =>
    let arms = arm0 :: arms0 in
    let st = termTy (env.resolver) x' in
    andThen (termAt st x') (\subject =>
    andThen (exactArms env armsEnv st arms) (\ordered =>
      let t = unifyTy (env.resolver) (map snd ordered) in
      andThen (armsFor armsEnv t ordered) (\arms' => case arms' of
        (first :: rest) => Done (Typed (MkAnyExpr t (ECases subject first rest)))
        [] => ice (WasEmpty (EmptyOf MArm) (SubjectNode env.at))))))
  inferGuarded _ env ctx (ExprSemijoin src _) = case env.context of
    OnRow rel _ _ => sourceRead env rel src
    InProgram _ => markRef env ctx SemijoinValueOutsideHead (\m => m)
  inferGuarded _ env ctx (ExprAntijoin src _) = case env.context of
    OnRow rel _ _ => sourceRead env rel src
    InProgram _ => markRef env ctx AntijoinValueOutsideHead ENot
  -- The attribute of the constant's one tuple of a key, accepted only where the key is proved held (GZ0235 else): a
  -- literal key is matched against the constant's tuples here (the tuple's value is the term), and a key bound by one
  -- atom over the constant reads that atom's attribute.
  inferGuarded guards env ctx (ExprConstantAt r a key@(MkNonEmpty k0 ks0)) = case env.context of
    OnRow _ _ _ => foreignNamed env DeclRelation r (\q => ReadsRelation q)
    InProgram _ => andThen (constantNamed env r) (\c =>
      case slotNamed (attributes c.heading) a of
        Missing => refuse (under env [AtKey "attribute"]) (UnknownAttribute (OfDecl c.constantName) a.text NoNearest)
        Found j => andThen (keyTermsGuarded guards env ctx c k0 ks0) (\ks =>
          let t = attributeTy (index' (attributes c.heading) j) in
          case literalKey ks of
            Found lits => case heldTuple lits c.tuples of
              Found tuple => Done (Typed (MkAnyExpr t (ELit t (litAt tuple j))))
              Missing => refuse env (ConstantLookup c.constantName KeyAbsent)
            Missing => case boundByAtom env c key of
              Found i => mapOutcome Typed (attrRef env ctx i a.text)
              Missing => refuse env (ConstantLookup c.constantName KeyUnproved)))
  -- Whether the constant holds a tuple of a key: a boolean over the constant's tuples, needing no proof.
  inferGuarded guards env ctx (ExprConstantHas r (MkNonEmpty k0 ks0)) = case env.context of
    OnRow _ _ _ => foreignNamed env DeclRelation r (\q => ReadsRelation q)
    InProgram _ => andThen (constantNamed env r) (\c =>
      andThen (keyTermsGuarded guards env ctx c k0 ks0) (\ks =>
        mapOutcome (Typed . MkAnyExpr TyBool) (constantHolds ks c.tuples)))
  inferGuarded _ env ctx ExprValue = case env.value of
    Found row => mapOutcome Typed (colAt ctx row (Authored valueName))
    Missing => case env.context of
      OnRow _ RowScope faults => refuse env (faults.foreignLeaf ReadsRefinementValue)
      OnRow _ StoredRowScope faults => refuse env (faults.foreignLeaf ReadsRefinementValue)
      -- a value scope holds its value (typeValuePredicate's row 0)
      OnRow _ ValueScope _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))
      InProgram _ => notYet env TermReadingUnheld
  inferGuarded _ env _ (ExprInput _) = foreign env ReadsFlowTerm
  inferGuarded _ env _ (ExprOutput _) = foreign env ReadsFlowTerm
  inferGuarded _ env _ ExprElement = foreign env ReadsFlowTerm
  inferGuarded _ env _ (ExprElementAttribute _) = foreign env ReadsFlowTerm

  rowAttr : (TermEnv r) -> (ctx : List (Heading r)) -> Name -> Outcome (Term {r} ctx)
  rowAttr env ctx attr = let a = attr.text in case env.row of
    Found row => case env.context of
      InProgram _ => mapOutcome Typed (colNamedAt ctx row a)
      OnRow _ _ faults => case lookupRow ctx row of
        RowFound h _ => if elem a (map (attrNameText . attributeName) (attributes h)) then mapOutcome Typed (colNamedAt ctx row a)
                        else refuse (under env [AtKey "attribute"]) (faults.unknownAttribute a)
        RowMissing => ice (PastItsEnd MRow (SubjectNode env.at))
    Missing => case env.context of
      -- a term on a refinement's value holds no row: its attribute is the row it reads
      OnRow _ ValueScope faults => refuse env (faults.foreignLeaf (ReadsRowAttribute a))
      -- a row scope holds its row (rowEnv's row 0)
      OnRow _ RowScope _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))
      OnRow _ StoredRowScope _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))
      InProgram _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))

  -- `textDocument(configuration, text)`: the configuration, its first argument, is a literal naming a `SearchConfig`
  -- (`"simple"` or `"english"`, never a parameter); only the text argument after it is typed and passed (at its base
  -- when it is a widening refinement over text).
  textDocumentTermGuarded : Guards r -> (TermEnv r) -> (ctx : List (Heading r)) -> List ExprDesc -> Outcome (Term {r} ctx)
  textDocumentTermGuarded guards env ctx [cfgArg, textArg] = case searchConfigLit cfgArg of
    Found cfg =>
      let textEnv = under env [AtKey "args", AtIndex 1]
          f = FnSearch TextDocument cfg in
      andThen (inferGuarded guards textEnv ctx textArg) (\t => case t of
        Untyped v =>
          if litFits env.resolver v TyText
            then mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAtRes env.resolver (paramList (scalarSig f)) [t])
            else refuse env (ComputeAtTypes (wireWord computeWords Desc.Ast.FnTextDocument) [SpellText, spellIn env.resolver.spell (termTy env.resolver t)])
        Typed a =>
          if anyTy a == TyText
            then mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAtRes env.resolver (paramList (scalarSig f)) [t])
            else andThen (atBase textEnv t) (\b =>
              if termTy env.resolver b == TyText
                then mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAtRes env.resolver (paramList (scalarSig f)) [b])
                else refuse env (ComputeAtTypes (wireWord computeWords Desc.Ast.FnTextDocument) [SpellText, spellIn env.resolver.spell (anyTy a)])))
    Missing =>
      andThen (inferListGuarded guards (under env [AtKey "args"]) 0 ctx [cfgArg, textArg]) (\ts =>
        refuse env (ComputeAtTypes (wireWord computeWords Desc.Ast.FnTextDocument) (map (spellIn env.resolver.spell) (argTypes env.resolver ts))))
  textDocumentTermGuarded guards env ctx args =
    andThen (inferListGuarded guards (under env [AtKey "args"]) 0 ctx args) (\ts =>
      refuse env (ComputeAtTypes (wireWord computeWords Desc.Ast.FnTextDocument) (map (spellIn env.resolver.spell) (argTypes env.resolver ts))))

  -- `shard(count, args)`: the count, its first argument, is read as the function's own (an integer literal in
  -- 1..2147483647, never a parameter); only the arguments after it are typed and passed.
  shardTermGuarded : Guards r -> (TermEnv r) -> (ctx : List (Heading r)) -> List ExprDesc -> Outcome (Term {r} ctx)
  shardTermGuarded _ env _ [] = refuse env ShardCountNotLiteral
  shardTermGuarded guards env ctx (c :: rest) = andThen (shardCount (under env [AtIndex 0]) c) (\(n ** inRange) =>
    andThen (inferListGuarded guards env 1 ctx rest) (\ts => case argTypes (env.resolver) ts of
      [] => refuse env ShardNothingToShard
      tys => case sendTys env.resolver.sumLayout tys of
        Found ss => let f = Scalar.Registry.FnShard n inRange ss in
          mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAtRes env.resolver (paramList (scalarSig f)) ts)
        -- a refinement-typed argument shards at its base, as a compute resolves at its arguments' bases
        Missing => andThen (gatherAll (atBase env) ts) (\bs => case sendTys env.resolver.sumLayout (argTypes (env.resolver) bs) of
          Found ss => let f = Scalar.Registry.FnShard n inRange ss in
            mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAtRes env.resolver (paramList (scalarSig f)) bs)
          Missing => refuse env (ComputeAtTypes "shard" (map (spellIn env.resolver.spell) tys)))))

  -- A constant lookup's key terms, each at its key attribute's type (a term of another type is refused at its node), as
  -- many as the key has attributes (GZ0235 else), each by an equality that is value identity.
  keyTermsGuarded : Guards r -> (TermEnv r) -> (ctx : List (Heading r)) -> (c : (ConstantEntry r)) -> ExprDesc -> List ExprDesc
                 -> Outcome (List (KeyedTerm (attributes c.heading) ctx))
  keyTermsGuarded guards env ctx c x xs =
    let expected = length (neToList c.key)
        stated = S (length xs) in
    if expected /= stated then refuse (under env [AtKey "key"]) (ConstantLookup c.constantName (KeyArity expected stated))
    else mapOutcome (\(k, ks) => k :: ks) (both (keyTermAtGuarded guards env 0 ctx c.key.neHead x) (keyTermsAtGuarded guards env 1 ctx c.key.neTail xs))

  -- The key term at position j, of the key attribute at a slot.
  keyTermAtGuarded : {fs : List (Attribute r)} -> Guards r -> (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> Fin (length fs) -> ExprDesc
                  -> Outcome (KeyedTerm fs ctx)
  keyTermAtGuarded guards env j ctx slot x =
    let at = under env [AtKey "key", AtIndex j]
        t = attributeTy (index' fs slot) in
    if eqIdentity (env.resolver) t
      then andThen (inferGuarded guards at ctx x) (\x' => mapOutcome (MkKeyedTerm slot) (termFor at (attributeTy (index' fs slot)) x'))
      else notYet at ConstantLookupBeyondValueIdentity

  keyTermsAtGuarded : {fs : List (Attribute r)} -> Guards r -> (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> List (Fin (length fs)) -> List ExprDesc
                   -> Outcome (List (KeyedTerm fs ctx))
  keyTermsAtGuarded guards env j ctx (k :: ks) (x :: xs) =
    mapOutcome (\(k', ks') => k' :: ks') (both (keyTermAtGuarded guards env j ctx k x) (keyTermsAtGuarded guards env (S j) ctx ks xs))
  keyTermsAtGuarded _ _ _ _ _ _ = Done []

  inferListGuarded : Guards r -> (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> List ExprDesc -> Outcome (List (Term {r} ctx))
  inferListGuarded _ _ _ _ [] = Done []
  inferListGuarded guards env i ctx (x :: xs) =
    mapOutcome (\(x', xs') => x' :: xs') (both (inferGuarded guards (under env [AtIndex i]) ctx x) (inferListGuarded guards env (S i) ctx xs))

  -- A cond's type: of two integer arms, the narrower arm's type where the other's values under its guard all lie
  -- within it (so cond(0 < position, position - 1, 0) is a natural), else the arms' unified type.
  condTy : (TypeResolver r) -> Guards r -> Guards r -> Term {r} ctx -> Term ctx -> (ScalarTy r)
  condTy res holds fails a@(Typed (MkAnyExpr ta ea)) b@(Typed (MkAnyExpr tb eb)) =
    if ta /= tb && integral ta && integral tb
      then if within (tyInterval ta) (tyInterval tb) then (if fits fails eb ta then ta else tb)
           else if within (tyInterval tb) (tyInterval ta) then (if fits holds ea tb then tb else ta)
           else unifyTy res [a, b]
      else unifyTy res [a, b]
    where
      fits : Guards r -> Expr {r} ctx u -> (ScalarTy r) -> Bool
      fits g e t = within (intervalUnder g e) (tyInterval t)
  condTy res _ _ a b = unifyTy res [a, b]

  -- A cond's arm at the cond's type, read under its guards.
  armAt : (TermEnv r) -> Guards r -> (t : (ScalarTy r)) -> Term {r} ctx -> Outcome (Expr ctx t)
  armAt env g t x@(Typed (MkAnyExpr ty e)) =
    if ty == t then termAt t x
    else if relabels ty t then andThen (carriedTo t x) (termAt t)
    else if integral ty && integral t && within (intervalUnder g e) (tyInterval t)
      then let f = FnCast ty t in
           andThen (argsAt (paramList (scalarSig f)) [x]) (\as => termAt t (Typed (MkAnyExpr _ (EApply f as))))
      else refuse env (TypeMismatch (spellIn env.resolver.spell t) (spellIn env.resolver.spell ty))
  armAt env _ t x@(Untyped v) = if litFits env.resolver v t then termAtRes env.resolver t x else refuse env (TypeMismatch (spellIn env.resolver.spell t) (spellIn env.resolver.spell (termTy env.resolver x)))

  boolTermGuarded : Guards r -> (TermEnv r) -> (ctx : List (Heading r)) -> ExprDesc -> Outcome (Expr {r} ctx TyBool)
  boolTermGuarded guards env ctx x = andThen (inferGuarded guards env ctx x) (termFor env TyBool)

  boolListGuarded : Guards r -> (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> List ExprDesc -> Outcome (List (Expr {r} ctx TyBool))
  boolListGuarded _ _ _ _ [] = Done []
  boolListGuarded guards env j ctx (x :: xs) =
    mapOutcome (\(x', xs') => x' :: xs') (both (boolTermGuarded guards (under env [AtIndex j]) ctx x) (boolListGuarded guards env (S j) ctx xs))

  inferNamedGuarded : Guards r -> (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> List ArgumentDesc -> Outcome (List (String, Term {r} ctx))
  inferNamedGuarded _ _ _ _ [] = Done []
  inferNamedGuarded guards env i ctx (MkArgument n v :: rest) =
    mapOutcome (\(v', rest') => (n.text, v') :: rest')
      (both (inferGuarded guards (under env [AtIndex i, AtKey "value"]) ctx v) (inferNamedGuarded guards env (S i) ctx rest))

  armTermGuarded : Guards r -> (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> CaseArmDesc -> Outcome (CaseArmDesc, Term {r} ctx)
  armTermGuarded guards env i ctx (MkCaseArm tag v) = mapOutcome (\v' => (MkCaseArm tag v, v')) (inferGuarded guards (under env [AtIndex i, AtKey "value"]) ctx v)

  armTermsGuarded : Guards r -> (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> List CaseArmDesc -> Outcome (List (CaseArmDesc, Term {r} ctx))
  armTermsGuarded _ _ _ _ [] = Done []
  armTermsGuarded guards env i ctx (a :: rest) = mapOutcome (\(a', rest') => a' :: rest') (both (armTermGuarded guards env i ctx a) (armTermsGuarded guards env (S i) ctx rest))

||| A term in a row context, at its own type (a literal stays untyped until its context types it).
export
inferRaw : (TermEnv r) -> (ctx : List (Heading r)) -> ExprDesc -> Outcome (Term {r} ctx)
inferRaw = inferGuarded []

||| Terms at positions i, i + 1, ... below a node.
export
shardTerm : (TermEnv r) -> (ctx : List (Heading r)) -> List ExprDesc -> Outcome (Term {r} ctx)
shardTerm = shardTermGuarded []

export
boolTerm : (TermEnv r) -> (ctx : List (Heading r)) -> ExprDesc -> Outcome (Expr {r} ctx TyBool)
boolTerm = boolTermGuarded []

-- `namedArgs` for atoms' arguments (a call's): inferred, then typed at the parameters via `termFor`.
export
namedArgs : (TermEnv r) -> (ctx : List (Heading r)) -> RuleSubject -> List (String, (ScalarTy r)) -> List ArgumentDesc -> Outcome (NamedArgs {r} ctx)
namedArgs env ctx subject ps args =
  let argsEnv = under env [AtKey "args"] in
  andThen (inferNamedGuarded [] argsEnv 0 ctx args) (typedNamed argsEnv subject 0 ps)

||| A Desc term at a demanded type, refused at its node when it has another.
export
typeTerm : (TermEnv r) -> (ctx : List (Heading r)) -> (t : (ScalarTy r)) -> ExprDesc -> Outcome (Expr {r} ctx t)
typeTerm env ctx t x = andThen (inferRaw env ctx x) (termFor env t)

||| A term at its own type (a literal typed by its default).
export
inferTerm : (TermEnv r) -> (ctx : List (Heading r)) -> ExprDesc -> Outcome (AnyExpr {r} ctx)
inferTerm env ctx x = mapOutcome (termAny env.resolver) (inferRaw env ctx x)

-- A term over one row (position 0 of [h]) of relation `rel` at scope `s`: nothing else is read.
rowEnv : (TypeResolver r) -> (s : LocalScope) -> TermFaults s -> QualName -> JsonPath -> (TermEnv r)
rowEnv res s f rel at = MkTermEnv (OnRow rel s f) res (schemaText rel.schema) NoAtoms Missing (Found 0) Missing emptyMap emptyMap at [] []

-- What a term that is not local reads, refused at `at` as its construct says. A call of a declared function is
-- refused at its node by the typer on a row (ExprCall), so a typed row term holding one is no shape the typer makes.
notLocal : RosterSpell r -> TermFaults s -> JsonPath -> NotLocal {rr = r} s -> Outcome a
notLocal _ f at (ReadsForeign why) = Refused (MkNonEmpty (MkRefusal (InDescription at) (f.foreignLeaf why)) [])
notLocal sp f at (CallsStableCast c) = Refused (MkNonEmpty (MkRefusal (InDescription at) (f.foreignLeaf (CallsStable (stableBuiltin sp c)))) [])
notLocal _ _ at CallsDeclared = ice (Unproduced ShapeRowPredicate (SubjectNode at))

-- A row-local term as its proof, or its foreign leaf refused as its construct says.
rowLocalAt : RosterSpell r -> TermFaults s -> JsonPath -> (e : Expr {r} ctx t) -> Outcome (RowLocal e)
rowLocalAt sp f at e = case localEither (rowLocal e) of
  Right local => Done local
  Left why => notLocal sp f at why

||| A row predicate as its description holds it, so the node of each term is read off the shape, never stated beside it:
||| one term at its own node (a tuple constraint's `predicate`), or a conjunct array at its node, conjunct j at index j
||| below it (a side's or a conditional key's selection).
public export
data RowPredicateAt : Type where
  PredicateNode : (at : JsonPath) -> ExprDesc -> RowPredicateAt
  ConjunctArray : (at : JsonPath) -> NonEmpty ExprDesc -> RowPredicateAt

-- The node the whole predicate stands at, and each term with the node it stands at.
predicateTerms : RowPredicateAt -> (JsonPath, NonEmpty (JsonPath, ExprDesc))
predicateTerms (PredicateNode at x) = (at, MkNonEmpty (at, x) [])
predicateTerms (ConjunctArray at (MkNonEmpty x xs)) =
  (at, MkNonEmpty (at ++ [AtIndex 0], x) (zipWith (\i, d => (at ++ [AtIndex i], d)) [1 .. length xs] xs))

||| A predicate over one row of `h` (a tuple constraint's, a side's selection conjuncts, a conditional key's
||| selection, a derived relation's tuple constraint): each term typed at Boolean at the node its shape gives it,
||| their conjunction's RowLocal proof decided here once (a stable built-in refused by the construct's foreignLeaf, at
||| the predicate's node).
export
typeRowPredicate : (TypeResolver r) -> TermFaults RowScope -> (rel : QualName) -> (h : (Heading r)) -> (constraint : DeclPath)
                -> RowPredicateAt -> Outcome (TupleCheck h)
typeRowPredicate res f rel h c shape =
  let (at, MkNonEmpty x xs) = predicateTerms shape
      conj : (JsonPath, ExprDesc) -> Outcome (Expr {r} [h] TyBool)
      conj (p, d) = typeTerm (rowEnv res RowScope f rel p) [h] TyBool d
  in andThen (both (conj x) (outcomeList conj xs)) (\(p, ps) =>
       case tupleCheck c at (conjoin (p :: ps)) of
         Right tc => Done tc
         Left why => notLocal res.spell f at why)

||| A refinement's predicate over its checked value, `[value : base]`: N-TEMPORAL's RefinementIR check, the same proof.
export
typeValuePredicate : (TypeResolver r) -> TermFaults ValueScope -> (refinement : QualName) -> (base : (ScalarTy r))
                  -> (at : JsonPath) -> ExprDesc -> Outcome (TupleCheck (valueHeading base))
typeValuePredicate res f q base at x =
  let env = { value := Found 0, row := Missing } (rowEnv res ValueScope f q at) in
  andThen (typeTerm env [valueHeading base] TyBool x) (\p =>
    case tupleCheck (MkDeclPath DeclRefinement q) at p of
      Right tc => Done tc
      Left why => notLocal res.spell f at why)

||| A computed attribute's term over one stored row of `h`, at its attribute's type, row-local: N-COMPUTED's
||| ComputedColumn input.
export
typeRowTerm : (TypeResolver r) -> TermFaults StoredRowScope -> (rel : QualName) -> (h : (Heading r)) -> (t : (ScalarTy r))
           -> (at : JsonPath) -> ExprDesc -> Outcome (e : Expr [h] t ** RowLocal e)
typeRowTerm res f rel h t at x =
  andThen (typeTerm (rowEnv res StoredRowScope f rel at) [h] t x) (\e => mapOutcome (\local => (e ** local)) (rowLocalAt res.spell f at e))
