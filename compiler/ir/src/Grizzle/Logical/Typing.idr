||| SIGNATURE (frozen for the shared interface; the body is Logical.Build's term typer, moved): the one term typer,
||| below Check. ONLY the checker calls it (Check.Schema's feature modules, Check.Program): each term is typed ONCE and
||| the catalogue stores the result; Logical.Build and every sink read the typed values and never import this module.
||| Imports Logical.Expr and Logical.Tuple, never Check, never the description beyond ExprDesc and TypeDesc.
module Grizzle.Logical.Typing

import Data.List
import Data.List1
import Data.Fin
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Send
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

public export
data TypeEntry : Type where
  RefinementType : SchemaName -> (identity : Bool) -> (base : ScalarTy) -> Widening -> TypeEntry
  EnumType : SchemaName -> OrderState -> TypeEntry
  ||| A sum: its layer, its tag's type (its tags enumeration's TyEnum) and its arms, each its tag and fields.
  SumType : SchemaName -> (tagTy : ScalarTy) -> List (String, List (String, ScalarTy)) -> TypeEntry

||| A constant relation (a derived relation of a values body) as a program's lookup reads it: its heading, its key's
||| attributes in their stated order (each a slot of the heading, the derived check proved), and its tuples, each a
||| literal row of the heading.
public export
record ConstantEntry where
  constructor MkConstantEntry
  constantName : QualName
  heading : Heading
  key : NonEmpty (Fin (length (attributes heading)))
  tuples : List (LitRow (attributes heading))

||| What a relation name is to a constant lookup: a constant, a declared relation that is no constant, or no
||| declared relation.
public export
data ConstantOf = IsConstant ConstantEntry | NotConstant QualName | Undeclared


||| What the typer asks of the schema it types against: supplied by the checker (Check.Catalogue), never a walk of
||| the description. Every name resolved here is one the checker declared.
public export
record TypeResolver where
  constructor MkTypeResolver
  ||| A declared type as a scalar type (a refinement, enumeration, set or sum by its checked name).
  scalarOf : TypeDesc -> Outcome ScalarTy
  ||| A declared type name's entry.
  typeEntry : String -> Lookup TypeEntry
  ||| A declared function by its name.
  functionOf : String -> Lookup FunctionSig
  ||| A relation name as a constant lookup reads it.
  constantOf : Name -> ConstantOf
  ||| A declaration of a kind by its name, qualified by the layer that declares it.
  declaredName : DeclKind -> Name -> Lookup QualName

||| What a term's leaves read: the rule's atoms (attribute positions), the parent row of a nested relation, the
||| checked row (ExprField, ExprRow), a refinement's checked value (ExprValue), the parameters by name, and where a
||| refusal points.
public export
data AttrAt : Type where
  ||| A region's atoms (each by its relation and heading), a rule's attribute leaves 0 to n - 1; a leaf past them reads
  ||| `beyond`'s atom n fewer (a bound query's arm under the reading rule's row).
  RegionAtoms : (n : Nat) -> (base : Nat) -> (atoms : List (QualName, Heading)) -> (beyond : AttrAt) -> AttrAt
  ||| A rule's atoms flattened into one binding row; a leaf past them reads `beyond`'s atom.
  BindingRow : (row : Nat) -> (atoms : List (QualName, Heading)) -> (beyond : AttrAt) -> AttrAt
  NoAtoms : AttrAt

||| How a locally checked term's faults are refused, by the construct it belongs to, at its scope: a leaf naming an
||| attribute its row lacks, and a leaf reading what its scope does not hold. A tuple constraint or a side's selection
||| passes UnknownAttribute and TupleNotRowLocal c (RowScope); a computed attribute ComputedNotRowLocal (StoredRowScope);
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
data ClaimLookup = ClaimHeld ClaimSpec | ClaimRefused RefusalKind

||| The claims a program's terms may read: those of a principal's policy (Check.Claims builds the lookup from the
||| claims that principal holds, and nothing else), or none (a program's own slice reads no claim yet: a claim leaf is
||| refused NotImplemented, never read as no restriction).
public export
data TermClaims = HeldClaims (String -> String -> ClaimLookup) | ReadsNoClaim

||| Where a term stands: in a program (its parameters, clock, rule atoms and nested rows are its own, and the claims it
||| may read), or locally on one row of a relation or one value, at its scope (a tuple constraint's, a side's
||| selection, a computed attribute's, a refinement's value), where each of those is a foreign leaf, refused by the
||| construct's TermFaults at that scope.
public export
data TermContext : Type where
  InProgram : TermClaims -> TermContext
  OnRow : (relation : QualName) -> (scope : LocalScope) -> TermFaults scope -> TermContext

public export
record TermEnv where
  constructor MkTermEnv
  context : TermContext
  resolver : TypeResolver
  layer : String
  atoms : AttrAt
  outer : Lookup Nat
  row : Lookup Nat
  value : Lookup Nat
  params : TotalMap String ScalarTy
  rowsParams : TotalMap String Heading
  at : JsonPath


nameText : Name -> String
nameText n = n.text

qualText : QualName -> String
qualText q = q.name

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalTyping f)

||| An author's term refused, at the node the environment points at.
export
refuse : TermEnv -> RefusalKind -> Outcome a
refuse env k = Refused (MkNonEmpty (MkRefusal (InDescription env.at) k) [])

||| A construct of the author's the typer does not lower yet: refused at its node (GZ0090), never guessed.
export
notYet : TermEnv -> Unimplemented -> Outcome a
notYet env c = refuse env (NotImplemented c)

||| A leaf reading what its context does not hold, in any scope: refused as its construct says on a row or a value; in
||| a program, a leaf the checker refused at its node, so one reaching the typer is a construct not lowered.
foreign : TermEnv -> ({0 s : LocalScope} -> ForeignRead s) -> Outcome a
foreign env f = case env.context of
  OnRow _ _ faults => refuse env (faults.foreignLeaf f)
  InProgram _ => notYet env TermReadingUnheld

||| A leaf naming a declaration of kind `k` by `n`: read foreign as `read` says of its qualified name, or refused as no
||| declaration.
foreignNamed : TermEnv -> DeclKind -> Name -> (QualName -> {0 s : LocalScope} -> ForeignRead s) -> Outcome a
foreignNamed env k n read = case env.resolver.declaredName k n of
  Found q => foreign env (read q)
  Missing => refuse env (UnknownDeclaration k n.text NoNearest)

||| The environment at a node below its own: its refusals point there.
export
under : TermEnv -> List JsonSegment -> TermEnv
under env segs = { at := env.at ++ segs } env

shiftPos : Nat -> Lookup Nat -> Lookup Nat
shiftPos k (Found p) = Found (k + p)
shiftPos _ Missing = Missing

||| The environment under k more rows pushed onto the row context.
export
shiftRows : Nat -> TermEnv -> TermEnv
shiftRows k e = { atoms := attr e.atoms, outer := shiftPos k e.outer, row := shiftPos k e.row, value := shiftPos k e.value } e
  where
    attr : AttrAt -> AttrAt
    attr (RegionAtoms n b hs beyond) = RegionAtoms n (k + b) hs (attr beyond)
    attr (BindingRow r hs beyond) = BindingRow (k + r) hs (attr beyond)
    attr NoAtoms = NoAtoms

outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList _ [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

--------------------------------------------------------------------------------
-- The one typing of a Desc compute
--------------------------------------------------------------------------------

firstRange : List ScalarTy -> Lookup RangeOver
firstRange [] = Missing
firstRange (TyRange e :: _) = Found e
firstRange (_ :: ts) = firstRange ts

firstSearch : List ScalarTy -> Lookup SearchConfig
firstSearch [] = Missing
firstSearch (TySearch c :: _) = Found c
firstSearch (_ :: ts) = firstSearch ts

firstVector : List ScalarTy -> Lookup ScalarFn
firstVector [] = Missing
firstVector (TyVector d ok :: _) = Found (Scalar.Registry.FnCosineDistance d ok)
firstVector (_ :: ts) = firstVector ts

-- The registry's function a Desc compute names, chosen by its argument types (not yet checked against them).
candidate : ComputeFn -> List ScalarTy -> Lookup ScalarFn
candidate fn args =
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
    FnWidth => range Width
    FnPointIn => range PointIn
    FnAllen => range Allen
    FnCharLength => Found (FnText CharLength)
    FnOctetLength => Found (FnText OctetLength)
    FnUtf16Length => Found (FnText Utf16Length)
    FnConcat => Found (FnText Concat)
    FnStartsWith => Found (FnText StartsWith)
    FnEndsWith => Found (FnText EndsWith)
    FnContains => Found (FnText Contains)
    FnMatches => Found (FnText Matches)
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
    FnTextDocument => search TextDocument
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
      Found (TyEnum q o) => Found (FnSingleton q o)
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
    FnFramedSha256 => mapLookup Scalar.Registry.FnFramedSha256 (sendTys args)
    -- shard's count is no argument type: inferRaw reads it (shardTerm), so no type list alone names a shard.
    FnShard => Missing
  where
    arith : ArithOp -> Lookup ScalarTy -> Lookup ScalarFn
    arith op (Found t) = Found (FnArith op t)
    arith _ Missing = Missing

    -- the range's endpoint is in its type: a refinement's carries its base
    range : RangeOp -> Lookup ScalarFn
    range op = case firstRange args of
      Found o => Found (FnRange op o)
      Missing => Missing


    search : SearchOp -> Lookup ScalarFn
    search op = case firstSearch args of
      Found c => Found (FnSearch op c)
      Missing => Missing

    -- A set function over the enumeration of its first argument.
    set : SetOp -> Lookup ScalarFn
    set op = case args of
      (TySet q :: _) => Found (FnSet op q)
      _ => Missing

    netTy : ScalarTy -> Lookup NetTy
    netTy TyInet = Found NetInet
    netTy TyCidr = Found NetCidr
    netTy _ = Missing

    net : NetOp -> Lookup ScalarFn
    net op = case args of
      [l, r] => case (netTy l, netTy r) of
        (Found a, Found b) => Found (FnNet op a b)
        _ => Missing
      _ => Missing

shardCountOf : TermEnv -> Integer -> Outcome (n : Bits32 ** (1 <= n && n <= 2147483647) = True)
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

-- A shard's count: an integer literal, bare or typed int4, in 1..2147483647, with its range proved.
shardCount : TermEnv -> ExprDesc -> Outcome (n : Bits32 ** (1 <= n && n <= 2147483647) = True)
shardCount env (ExprLiteral (ValueInteger i)) = shardCountOf env (cast i.text)
shardCount env (ExprLiteral (ValueTyped (TypeScalar ScalarInt4) s)) = case parseInteger s of
  Just v => shardCountOf env v
  Nothing => refuse env ShardCountNotLiteral
shardCount env _ = refuse env ShardCountNotLiteral

||| The registry's function a Desc compute applies to arguments of these types, or Missing when the registry has none
||| for them (the checker refuses it at the compute's node). The one typing of a Desc compute.
export
resolveCompute : ComputeFn -> List ScalarTy -> Lookup ScalarFn
resolveCompute fn args = case candidate fn args of
  -- the registry's function only where PostgreSQL 19 defines it at these types (fnDefined): add of two texts, or a
  -- timestamp range's width (an interval), is no function
  Found f => if paramList (scalarSig f) == args && fnDefined f then Found f else Missing
  Missing => Missing

-- What a semijoin's or antijoin's source reads from a row of `rel`: a declared relation's or query's rows, the row's
-- own relation (`self`), a relation parameter, or a declared function.
sourceRead : TermEnv -> QualName -> SourceDesc -> Outcome a
sourceRead env _ (SourceRelation n) = foreignNamed env DeclRelation n (\q => ReadsRelation q)
sourceRead env _ (SourceQuery n _ _) = foreignNamed env DeclQuery n (\q => ReadsRelation q)
sourceRead env _ (SourceRelationParam _) = foreign env ReadsParameter
sourceRead env _ (SourceLet _) = foreign env ReadsParameter
sourceRead env rel SourceSelf = foreign env (ReadsRelation rel)
sourceRead env _ (SourceCall n _) = foreignNamed env DeclFunction n (\q => CallsFunction q)
sourceRead env _ (SourceBuiltin _) = notYet env ExistenceOverBuiltin

||| A sum type's qualified name.
sumQual : TypeResolver -> String -> Outcome QualName
sumQual r n = case r.typeEntry n of
  Found (SumType l _ _) => Done (MkQualName l n)
  _ => ice (Missed (LookupKind DeclSum))

||| The name of a refinement's checked value.
public export
valueName : UserName
valueName = MkUserName "value" Refl

||| The heading of a refinement's checked value: one attribute, `value`, at its base type.
public export
valueHeading : ScalarTy -> Heading
valueHeading base = MkHeading [MkAttribute valueName base] Refl

||| An attribute's name as the description spells it, as an author's name (the checker refused every other spelling).
export
attrName : String -> Outcome UserName
attrName a = case userName a of
  IsUserName u => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

||| The j-th attribute of atom i as the binding row of a rule's atoms names it, `a<i>_<j>`: positions, never the
||| author's text, so no attribute name, however long, lengthens it (an author's 62-byte attribute made `a<i>_<name>`
||| pass PostgreSQL's 63 bytes, an internal error). Distinct for distinct (i, j): the underscore ends i's digits. Its
||| text is 3 bytes plus the digits of i and j, so it fits unless the rule holds an atom or an attribute past 10^29;
||| the decider's other arm is that unreachable case (Idris proves nothing of a String built at run time).
export
bindingName : (atom : Nat) -> (position : Nat) -> Outcome UserName
bindingName i j = case userName ("a" ++ show i ++ "_" ++ show j) of
  IsUserName u => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- A term not yet at a type: a literal waits for its context's type.
-- A literal written without a type, waiting for its context's (a typed literal states its own).
public export
data UntypedLit = UText String | UInteger Integer | UDecimal String | UBool Bool

public export
data Term : List Heading -> Type where
  Typed : AnyExpr ctx -> Term ctx
  Untyped : UntypedLit -> Term ctx

untypedLiteral : UntypedLit -> Literal
untypedLiteral (UText s) = LitText s
untypedLiteral (UInteger i) = LitInteger i
untypedLiteral (UDecimal d) = LitDecimal d
untypedLiteral (UBool b) = LitBool b

export
literalOf : ValueDesc -> Literal
literalOf (ValueText s) = LitText s
literalOf (ValueInteger (MkIntegerText t _)) = LitInteger (cast t)
literalOf (ValueDecimal (MkDecimalText t _)) = LitDecimal t
literalOf (ValueBoolean b) = LitBool b
literalOf (ValueTyped _ s) = LitTyped s

-- A constant row of a heading: one value per attribute (the checker proved the arity).
export
litRowOf : (fs : List Attribute) -> List ValueDesc -> Outcome (LitRow fs)
litRowOf [] [] = Done LitNil
litRowOf (_ :: fs) (v :: vs) = mapOutcome (LitCons (literalOf v)) (litRowOf fs vs)
litRowOf _ _ = ice (LengthsDiffer PairConstantRow WholeInstallation)


-- A literal's type where nothing in its context gives one.
export
defaultTy : TypeResolver -> UntypedLit -> ScalarTy
defaultTy _ (UText _) = TyText
defaultTy _ (UInteger _) = TyInt8
defaultTy _ (UDecimal _) = TyNumeric NumericAny
defaultTy _ (UBool _) = TyBool

export
termTy : TypeResolver -> Term ctx -> ScalarTy
termTy _ (Typed a) = anyTy a
termTy cat (Untyped v) = defaultTy cat v

isIntegerTy : ScalarTy -> Bool
isIntegerTy TyInt2 = True
isIntegerTy TyInt4 = True
isIntegerTy TyInt8 = True
isIntegerTy TyNatural = True
isIntegerTy _ = False

isFractional : ScalarTy -> Bool
isFractional (TyNumeric _) = True
isFractional TyFloat4 = True
isFractional TyFloat8 = True
isFractional TyMoney = True
isFractional _ = False

-- Whether a literal written without a type can stand at a type: an integer at a numeric type, a decimal at a
-- fractional one, a boolean at bool, a text at anything PostgreSQL reads from text (not bool, not a number). A
-- refinement type's base is its declaration's, so any literal may stand there (the domain's CHECK holds it).
litFits : UntypedLit -> ScalarTy -> Bool
litFits _ (TyRefinement _) = True
litFits (UBool _) TyBool = True
litFits (UBool _) _ = False
litFits (UInteger _) t = isIntegerTy t || isFractional t
litFits (UDecimal _) t = isFractional t
litFits (UText _) t = not (t == TyBool || isIntegerTy t || isFractional t)

-- The type the terms meet at: the first typed term's a literal fits; with no typed term, the widest literal's default
-- (a decimal beside integers is numeric); numerics of two typmods meet at numeric of no typmod. Order-independent for
-- literals.
export
unifyTy : TypeResolver -> List (Term ctx) -> ScalarTy
unifyTy cat ts = case typed ts of
    Found t@(TyNumeric p) => if any (otherTypmod p) ts then TyNumeric NumericAny else t
    Found t => t
    Missing => if any isDecimal ts then TyNumeric NumericAny else case ts of
      [] => TyBool
      (t :: _) => termTy cat t
  where
    typed : List (Term ctx) -> Lookup ScalarTy
    typed [] = Missing
    typed (Typed a :: _) = Found (anyTy a)
    typed (_ :: rest) = typed rest
    isDecimal : Term ctx -> Bool
    isDecimal (Untyped (UDecimal _)) = True
    isDecimal _ = False
    otherTypmod : NumericPrecision -> Term ctx -> Bool
    otherTypmod p (Typed (MkAnyExpr (TyNumeric q) _)) = p /= q
    otherTypmod _ _ = False

export
termAt : (t : ScalarTy) -> Term ctx -> Outcome (Expr ctx t)
termAt t (Untyped v) =
  if litFits v t then Done (ELit t (untypedLiteral v))
  else ice (Mistyping (LiteralKind (spellTy t)))
termAt t (Typed a) = case asTyped t a of
  IsTyped e => Done e
  NotTyped found => ice (Mistyping (TermType (spellTy t) (spellTy found)))

export
argsAt : (ts : List ScalarTy) -> List (Term ctx) -> Outcome (Args ctx ts)
argsAt [] [] = Done ArgNil
argsAt (t :: ts) (a :: as) = andThen (termAt t a) (\x => mapOutcome (ArgCons x) (argsAt ts as))
argsAt _ _ = ice (LengthsDiffer PairArguments WholeInstallation)

||| A numeric term at a numeric type its values fit unrounded (Scalar.Registry's numericFits, a `Widens`): cast to it,
||| a cast that neither rounds nor raises; a numeric(p, s) column takes no value PostgreSQL would round to fit it.
export
numericInto : (t : ScalarTy) -> AnyExpr ctx -> Lookup (Outcome (Expr ctx t))
numericInto (TyNumeric q) (MkAnyExpr (TyNumeric p) e) = if numericFits p q
  then let f = FnCast (TyNumeric p) (TyNumeric q) in
    Found (andThen (argsAt (paramList (scalarSig f)) [Typed (MkAnyExpr _ e)]) (\as => termAt (TyNumeric q) (Typed (MkAnyExpr _ (EApply f as)))))
  else Missing
numericInto _ _ = Missing

||| A term at a type its author's context demands: one of another type is refused at the environment's node.
||| (A numeric fitting it is cast to it, numericInto.)
export
termFor : TermEnv -> (t : ScalarTy) -> Term ctx -> Outcome (Expr ctx t)
termFor env t x = let found = termTy (env.resolver) x in case x of
  Untyped v => if litFits v t then termAt t x else refuse env (TypeMismatch (spellTy t) (spellTy found))
  Typed a => if anyTy a == t then termAt t x else case numericInto t a of
    Found e => e
    Missing => refuse env (TypeMismatch (spellTy t) (spellTy found))

export
termAny : TypeResolver -> Term ctx -> AnyExpr ctx
termAny _ (Typed a) = a
termAny cat (Untyped v) = MkAnyExpr (defaultTy cat v) (ELit (defaultTy cat v) (untypedLiteral v))

||| A term at its refinement's base, when it is of a refinement type (FnAtBase); any other term as it is.
export
atBase : TermEnv -> Term ctx -> Outcome (Term ctx)
atBase env t@(Typed (MkAnyExpr (TyRefinement q) _)) = case env.resolver.typeEntry q.name of
  Found (RefinementType _ _ b Widens) => let f = FnAtBase q b in
    mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) [t])
  Found (RefinementType _ _ _ (ErasedWith g)) => refuse env (ErasureRefused (IdentityWidened g))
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
carriedTo : (t : ScalarTy) -> Term ctx -> Outcome (Term ctx)
carriedTo t x@(Typed (MkAnyExpr ty _)) =
  if ty /= t && relabels ty t
    then let f = FnCast ty t in mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) [x])
    else Done x
carriedTo _ x = Done x

-- `op` applied to two terms at one type (a numeric of a typmod carried to numeric of no typmod, where that is it).
export
compareAtTy : CmpOp -> (t : ScalarTy) -> Term ctx -> Term ctx -> Outcome (Expr ctx TyBool)
compareAtTy op t l r =
  let f = FnCompare op t in
  andThen (both (carriedTo t l) (carriedTo t r)) (\(l', r') => andThen (argsAt (paramList (scalarSig f)) [l', r']) (\as => case asTyped TyBool (MkAnyExpr _ (EApply f as)) of
    IsTyped e => Done e
    NotTyped found => ice (Mistyping (NotBool (spellTy found)))))

-- `op` applied to two terms at the type they meet at.
export
compareAt : TypeResolver -> CmpOp -> Term ctx -> Term ctx -> Outcome (Expr ctx TyBool)
compareAt cat op l r = compareAtTy op (unifyTy cat [l, r]) l r

||| Whether PostgreSQL's `=` at a type is value identity (what an equality fact needs): never a float's (-0 = 0), a
||| refinement type's by its base (Check.Schema's `baseIdentity`, recorded in the catalogue), and not decided for a
||| range, a vector, a search document, a sum or a set.
export
eqIdentity : TypeResolver -> ScalarTy -> Bool
eqIdentity _ TyFloat4 = False
eqIdentity _ TyFloat8 = False
eqIdentity _ (TyRange _) = False
eqIdentity _ (TyVector _ _) = False
eqIdentity _ (TySearch _) = False
eqIdentity _ (TySum _) = False
eqIdentity _ (TySet _) = False
eqIdentity r (TyRefinement q) = case r.typeEntry (qualText q) of
  Found (RefinementType _ identity _ _) => identity
  _ => False
eqIdentity _ _ = True

isEquality : CmpOp -> Bool
isEquality CmpEq = True
isEquality CmpNe = True
isEquality _ = False

||| The type two operands are compared at: one type (two typed operands of two types are refused, but two numerics of
||| two typmods meet at numeric of no typmod: PostgreSQL has one numeric `=` and `<`), where `=` is identity for an equality, and where PostgreSQL defines the ordering (Scalar.Registry's `fnDefined`, the one rule);
||| a literal operand must fit it.
export
comparedAt : TermEnv -> CmpOp -> Term ctx -> Term ctx -> Outcome ScalarTy
comparedAt env op l r = case (l, r) of
    (Typed a, Typed b) => case comparisonMeet (anyTy a) (anyTy b) of
      Found t => decide t
      Missing => notYet env ComparisonOfTwoTypes
    _ => let t = unifyTy (env.resolver) [l, r] in andThen (fits t l) (\_ => andThen (fits t r) (\_ => decide t))
  where
    -- A refinement is ordered as its base is: its domain keeps its base's operators (a stamp's time, an int8 under its
    -- refinement, orders as an int8).
    ordered : ScalarTy -> Bool
    ordered (TyRefinement q) = case (env.resolver).typeEntry (qualText q) of
      Found (RefinementType _ _ base _) => fnDefined (FnCompare op base)
      _ => False
    ordered t = fnDefined (FnCompare op t)

    decide : ScalarTy -> Outcome ScalarTy
    decide t = if isEquality op
      then (if eqIdentity (env.resolver) t then Done t else notYet env EqualityOfType)
      else (if ordered t then Done t else notYet env OrderingOfType)
    fits : ScalarTy -> Term ctx -> Outcome ()
    fits t (Untyped v) = if litFits v t then Done () else refuse env (TypeMismatch (spellTy t) (spellTy (defaultTy (env.resolver) v)))
    fits _ (Typed _) = Done ()

fitting : ScalarTy -> UntypedLit -> Outcome Literal
fitting t v = if litFits v t then Done (untypedLiteral v) else ice (Mistyping (LiteralKind (spellTy t)))

-- A list element of `in` at the tested term's type: an untyped literal that fits it, or a typed one of that type.
export
valueAt : TypeResolver -> ScalarTy -> ValueDesc -> Outcome Literal
valueAt r t (ValueTyped ty s) = andThen (r.scalarOf ty) (\u =>
  if u == t then Done (LitTyped s) else ice (Mistyping (TermType (spellTy t) (spellTy u))))
valueAt _ t (ValueText x) = fitting t (UText x)
valueAt _ t (ValueInteger (MkIntegerText x _)) = fitting t (UInteger (cast x))
valueAt _ t (ValueDecimal (MkDecimalText x _)) = fitting t (UDecimal x)
valueAt _ t (ValueBoolean b) = fitting t (UBool b)

-- The attribute of a row of the context, by name.
export
colAt : (ctx : List Heading) -> Nat -> UserName -> Outcome (AnyExpr ctx)
colAt ctx row a = case lookupRow ctx row of
  RowMissing => ice (PastItsEnd MRow WholeInstallation)
  RowFound h r => case lookupColNamed h a of
    ColFound t c => Done (MkAnyExpr t (ECol r c))
    ColMissing => ice (Missed (LookupMember MAttribute WholeInstallation))

||| The attribute of a row of the context, by its name as the description spells it.
export
colNamedAt : (ctx : List Heading) -> Nat -> String -> Outcome (AnyExpr ctx)
colNamedAt ctx row a = andThen (attrName a) (colAt ctx row)

||| Atom i's attribute a, and its position j in the atom's heading: refused at the term's node when the rule has no
||| atom i, or its atom (the relation it reads) lacks the attribute.
atomAttr : TermEnv -> List (QualName, Heading) -> Nat -> String -> Outcome (UserName, Nat)
atomAttr env hs i a = case indexList i hs of
  Missing => notYet env AttributeOfUnheldAtom
  Found (q, h) => case userName a of
    IsUserName u => case positionOf u Z (attributes h) of
      Found j => Done (u, j)
      Missing => refuse env (UnknownAttribute q a NoNearest)
    NotUserName _ _ => refuse env (UnknownAttribute q a NoNearest)
  where
    positionOf : UserName -> Nat -> List Attribute -> Lookup Nat
    positionOf _ _ [] = Missing
    positionOf u j (f :: fs) = if attributeName f == u then Found j else positionOf u (S j) fs

export
attrRef : TermEnv -> (ctx : List Heading) -> Nat -> String -> Outcome (AnyExpr ctx)
attrRef env ctx i a = case env.context of
  OnRow _ _ _ => foreign env ReadsRuleTerm
  InProgram _ => at env.atoms i
  where
    -- atom i of the innermost scope holding it; a leaf past a scope's atoms reads the scope beyond, that many fewer
    at : AttrAt -> Nat -> Outcome (AnyExpr ctx)
    at (RegionAtoms n b hs beyond) j = case (j < n, beyond) of
      (False, NoAtoms) => andThen (atomAttr env hs j a) (\(u, _) => colAt ctx (b + minus (minus n j) 1) u)
      (False, _) => at beyond (minus j n)
      (True, _) => andThen (atomAttr env hs j a) (\(u, _) => colAt ctx (b + minus (minus n j) 1) u)
    at (BindingRow row hs beyond) j = case (j < length hs, beyond) of
      (False, NoAtoms) => andThen (atomAttr env hs j a) (\(_, c) => andThen (bindingName j c) (colAt ctx row))
      (False, _) => at beyond (minus j (length hs))
      (True, _) => andThen (atomAttr env hs j a) (\(_, c) => andThen (bindingName j c) (colAt ctx row))
    at NoAtoms _ = foreign env ReadsRuleTerm


sumArmAttrs : TermEnv -> ScalarTy -> String -> Outcome (List (String, ScalarTy))
sumArmAttrs env (TySum q) tag = case env.resolver.typeEntry (qualText q) of
  Found (SumType _ _ arms) => case filter (\(t, _) => t == tag) arms of
    ((_, as) :: _) => Done as
    [] => refuse env (ArmNotDeclared q tag)
  _ => ice (Missed (LookupDecl (MkDeclPath DeclSum q)))
sumArmAttrs env t _ = refuse env (NotASum (spellTy t))

attrTyIn : TypeResolver -> List (String, ScalarTy) -> String -> Outcome ScalarTy
attrTyIn _ as a = case lookupAssoc a as of
  Found t => Done t
  Missing => ice (Missed (LookupMember MField WholeInstallation))

export
fnOf : TypeResolver -> String -> Outcome FunctionSig
fnOf r n = case r.functionOf n of
  Found f => Done f
  Missing => ice (Missed (LookupKind DeclFunction))

-- The argument types a compute is resolved at: a typed argument's own; a literal's, the first typed sibling's type it
-- fits, else its default (so `substring(text, 1, 3)` resolves at text, int8, int8).
export
argTypes : TypeResolver -> List (Term ctx) -> List ScalarTy
argTypes cat ts = map one ts
  where
    sibling : UntypedLit -> List (Term ctx) -> Lookup ScalarTy
    sibling _ [] = Missing
    sibling v (Typed a :: rest) = if litFits v (anyTy a) then Found (anyTy a) else sibling v rest
    sibling v (_ :: rest) = sibling v rest
    one : Term ctx -> ScalarTy
    one (Typed a) = anyTy a
    one (Untyped v) = case sibling v ts of
      Found t => t
      Missing => defaultTy cat v

-- The case's arms over its subject's sum, each the sum's arm once, in the sum's order; else each unknown and repeated
-- arm refused at its node, and the missing ones at the case's.
exactArms : TermEnv -> TermEnv -> ScalarTy -> List (CaseArmDesc, Term ctx) -> Outcome (List (CaseArmDesc, Term ctx))
exactArms env armsEnv (TySum q) arms = case env.resolver.typeEntry (qualText q) of
  Found (SumType _ _ sumArms) =>
    let declared = map fst sumArms
        tags = map (\(MkCaseArm tag _, _) => tag.text) arms
        indexed = zip [0 .. length tags] tags
        unknown = concatMap (\(i, tag) => if elem tag declared then [] else [atArm i (UnknownArm tag)]) indexed
        repeated = concatMap (\(i, tag) => if elem tag (take i tags) then [atArm i (RepeatedArm tag)] else []) indexed
        missing = case filter (\d => not (elem d tags)) declared of
          [] => []
          (m :: ms) => [MkRefusal (InDescription env.at) (CaseArmsMismatch q (MissingArms (MkNonEmpty m ms)))]
    in case unknown ++ repeated ++ missing of
         (r :: rs) => Refused (MkNonEmpty r rs)
         [] => Done (concatMap (\d => filter (\(MkCaseArm tag _, _) => tag.text == d) arms) declared)
  _ => ice (Missed (LookupDecl (MkDeclPath DeclSum q)))
  where
    atArm : Nat -> CaseArmFault -> Refusal
    atArm i f = MkRefusal (InDescription (armsEnv.at ++ [AtIndex i])) (CaseArmsMismatch q f)
exactArms env _ t _ = refuse env (NotASum (spellTy t))

-- Each arm at the case's type; an arm of another type is refused at its node.
armsFor : TermEnv -> (t : ScalarTy) -> List (CaseArmDesc, Term ctx) -> Outcome (List (CaseArm ctx t))
armsFor _ _ [] = Done []
armsFor env t ((MkCaseArm tag _, v) :: rest) = andThen (termFor env t v) (\e => mapOutcome (MkCaseArm tag.text e ::) (armsFor env t rest))

||| Named arguments at their declared parameters' types.
typedNamed : TypeResolver -> List (String, ScalarTy) -> List (String, Term ctx) -> Outcome (NamedArgs ctx)
typedNamed _ _ [] = Done NamedNil
typedNamed cat ps ((n, v) :: rest) = andThen (attrTyIn cat ps n) (\t =>
  andThen (termAt t v) (\e => mapOutcome (NamedCons n t e) (typedNamed cat ps rest)))

||| A key term of a constant lookup over a heading of attributes fs: the slot its key attribute stands at, and the term at
||| that attribute's type.
record KeyedTerm (fs : List Attribute) (ctx : List Heading) where
  constructor MkKeyedTerm
  slot : Fin (length fs)
  term : Expr ctx (attributeTy (index' fs slot))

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
sameValue _ _ = False

-- A literal row's value at a slot.
litAt : LitRow fs -> Fin (length fs) -> Literal
litAt (LitCons l _) FZ = l
litAt (LitCons _ rest) (FS j) = litAt rest j

-- A key whose every term is a literal, each with its literal; any other key is no literal key.
literalKey : List (KeyedTerm fs ctx) -> Lookup (List (KeyedTerm fs ctx, Literal))
literalKey [] = Found []
literalKey (k :: ks) = case k.term of
  ELit _ l => mapLookup ((k, l) ::) (literalKey ks)
  _ => Missing

-- The first tuple that holds a literal key: each key literal one value with the tuple's at its slot.
heldTuple : List (KeyedTerm fs ctx, Literal) -> List (LitRow fs) -> Lookup (LitRow fs)
heldTuple _ [] = Missing
heldTuple ks (t :: ts) = if all (\(k, l) => sameValue (litAt t k.slot) l) ks then Found t else heldTuple ks ts

-- Whether one tuple holds the key terms: each term equal to the tuple's value at its slot.
tupleHolds : {fs : List Attribute} -> List (KeyedTerm fs ctx) -> LitRow fs -> Outcome (Expr ctx TyBool)
tupleHolds ks tuple = mapOutcome conjoin (outcomeList (\(MkKeyedTerm slot e) =>
  compareAtTy CmpEq (attributeTy (index' fs slot)) (Typed (MkAnyExpr _ e)) (Typed (MkAnyExpr _ (ELit (attributeTy (index' fs slot)) (litAt tuple slot))))) ks)

-- Whether some tuple holds the key terms: a key of one attribute is `in` the tuples' values; a constant of no tuple
-- holds none.
constantHolds : {fs : List Attribute} -> List (KeyedTerm fs ctx) -> List (LitRow fs) -> Outcome (Expr ctx TyBool)
constantHolds [k] tuples = case map (\t => litAt t k.slot) tuples of
  [] => Done (ELit TyBool (LitBool False))
  (l :: rest) => Done (EIn k.term l rest)
constantHolds ks tuples = andThen (outcomeList (tupleHolds ks) tuples) (\ps => case ps of
  [] => Done (ELit TyBool (LitBool False))
  (p :: rest) => Done (disjoin (MkNonEmpty p rest)))

-- The constant a lookup names, or its refusal: a declared relation that is no constant (GZ0235), or no declared one.
constantNamed : TermEnv -> Name -> Outcome ConstantEntry
constantNamed env r = case env.resolver.constantOf r of
  IsConstant c => Done c
  NotConstant q => refuse env (ConstantLookup q NotAConstant)
  Undeclared => refuse env (UnknownDeclaration DeclRelation r.text NoNearest)

||| The slot of a heading's attribute by its name.
export
slotNamed : (fs : List Attribute) -> Name -> Lookup (Fin (length fs))
slotNamed [] _ = Missing
slotNamed (f :: fs) a = if userNameText (attributeName f) == a.text then Found FZ else mapLookup FS (slotNamed fs a)

-- Whether a lookup's key is the key attributes, in the key's order, of one atom of the rule over the constant itself:
-- that atom's tuple is the key's, so the key is held.
boundByAtom : TermEnv -> ConstantEntry -> NonEmpty ExprDesc -> Lookup Nat
boundByAtom env c (MkNonEmpty x xs) = case x of
  ExprAttribute (MkSafeNat i _) _ => if sameAtom i (x :: xs) (neToList c.key) && overConstant i then Found i else Missing
  _ => Missing
  where
    sameAtom : Nat -> List ExprDesc -> List (Fin (length (attributes c.heading))) -> Bool
    sameAtom _ [] [] = True
    sameAtom i (ExprAttribute j n :: rest) (k :: ks) =
      i == j.value && n.text == userNameText (attributeName (index' (attributes c.heading) k)) && sameAtom i rest ks
    sameAtom _ _ _ = False
    atomsOf : AttrAt -> List (QualName, Heading)
    atomsOf (RegionAtoms _ _ hs _) = hs
    atomsOf (BindingRow _ hs _) = hs
    atomsOf NoAtoms = []
    overConstant : Nat -> Bool
    overConstant i = case indexList i (atomsOf env.atoms) of
      Found (q, _) => q == c.constantName
      Missing => False

mutual
  ||| A Desc term in a row context, at its own type (a literal stays untyped until its context types it).
  export
  inferRaw : TermEnv -> (ctx : List Heading) -> ExprDesc -> Outcome (Term ctx)
  inferRaw env ctx (ExprAttribute i a) = mapOutcome Typed (attrRef env ctx i.value (nameText a))
  inferRaw env ctx (ExprOuter a) = case (env.context, env.outer) of
    (OnRow _ _ _, _) => foreign env ReadsRuleTerm
    (InProgram _,Found row) => mapOutcome Typed (colNamedAt ctx row (nameText a))
    (InProgram _,Missing) => ice (Unproduced ShapeParentUnnested (SubjectNode env.at))
  inferRaw env ctx (ExprParam n) = case env.context of
   OnRow _ _ _ => foreign env ReadsParameter
   InProgram _ => case lookupMap (nameText n) (env.params) of
    Found t => Done (Typed (MkAnyExpr t (EParam (nameText n) t)))
    Missing => case lookupMap (nameText n) (env.rowsParams) of
      Found _ => notYet env ParameterAsTerm
      Missing => refuse env (UnknownDeclaration DeclQuery (nameText n) NoNearest)
  inferRaw env ctx (ExprClaim c a) = case env.context of
   OnRow _ _ _ => foreign env ReadsClaim
   InProgram ReadsNoClaim => notYet env ClaimReadByProgram
   InProgram (HeldClaims held) => case held (nameText c) (nameText a) of
    ClaimHeld spec => Done (Typed (MkAnyExpr (claimType spec) (EClaim spec)))
    ClaimRefused k => refuse env k
  inferRaw env ctx (ExprField a) = rowAttr env ctx (nameText a)
  inferRaw env ctx (ExprRow a) = rowAttr env ctx (nameText a)
  inferRaw env ctx (ExprLiteral (ValueTyped t s)) =
    mapOutcome (\ty => Typed (MkAnyExpr ty (ELit ty (LitTyped s)))) (env.resolver.scalarOf t)
  inferRaw env ctx (ExprLiteral (ValueText s)) = Done (Untyped (UText s))
  inferRaw env ctx (ExprLiteral (ValueInteger (MkIntegerText t _))) = Done (Untyped (UInteger (cast t)))
  inferRaw env ctx (ExprLiteral (ValueDecimal (MkDecimalText d _))) = Done (Untyped (UDecimal d))
  inferRaw env ctx (ExprLiteral (ValueBoolean b)) = Done (Untyped (UBool b))
  inferRaw env _ ExprTransactionTime = case env.context of
    OnRow _ _ _ => foreign env ReadsTransactionTime
    InProgram _ => Done (Typed (MkAnyExpr TyTimestamp ETransactionTime))
  inferRaw env ctx (ExprCompute Desc.Ast.FnShard args) = shardTerm (under env [AtKey "args"]) ctx args
  -- A compute resolves at its arguments' own types; failing that, at their bases (each refinement-typed argument at
  -- its refinement's base, FnAtBase), sound since a refinement only narrows its base. No arithmetic or ordering is
  -- defined at a refinement itself (fnDefined), so add of two Moments is its base's, an int8 (greatest and least of one
  -- refinement keep it: their result is an argument); a range's
  -- bound keeps the refinement (upper of a range of Moments is a Moment). Failing both, a binary arithmetic of two
  -- numeric types resolves at their join (Scalar.Registry.joinOf), each argument widened to it, as PostgreSQL's
  -- operator resolution over its implicit casts does: add of a natural and an int8 is int8's.
  inferRaw env ctx (ExprCompute fn args) = andThen (inferList (under env [AtKey "args"]) 0 ctx args) (\ts =>
    case (extremum fn, ts) of
      -- greatest and least of more than two are the binary one folded from the left, each step resolved as two are
      (True, x :: y :: z :: more) => andThen (computeOf [x, y]) (\xy => folded xy (z :: more))
      _ => computeOf ts)
    where
      extremum : ComputeFn -> Bool
      extremum Desc.Ast.FnGreatest = True
      extremum Desc.Ast.FnLeast = True
      extremum _ = False

      applied : ScalarFn -> List (Term ctx) -> Outcome (Term ctx)
      applied f xs = mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) xs)

      widened : (a, t : ScalarTy) -> Promote a t -> Expr ctx a -> Outcome (Term ctx)
      widened a _ AtOwn e = Done (Typed (MkAnyExpr a e))
      widened a t (Widened _) e = applied (FnCast a t) [Typed (MkAnyExpr a e)]

      joined : List (Term ctx) -> Lookup (ScalarFn, Outcome (List (Term ctx)))
      joined [Typed (MkAnyExpr ta ea), Typed (MkAnyExpr tb eb)] = case joinOf ta tb of
        Found (JoinAt t pa pb) => case resolveCompute fn [t, t] of
          Found f@(FnArith _ _) => Found (f, mapOutcome (\(x, y) => [x, y]) (both (widened ta t pa ea) (widened tb t pb eb)))
          _ => Missing
        Missing => Missing
      joined _ = Missing

      -- greatest or least of one refinement is that refinement's (its result is one of its arguments), where its base
      -- orders: QTI's later of two DocumentTimes is a DocumentTime
      atRefinement : List ScalarTy -> Lookup ScalarFn
      atRefinement (TyRefinement q :: rest) =
        if all (== TyRefinement q) rest
          then case (env.resolver).typeEntry (qualText q) of
            Found (RefinementType _ _ base _) => if fnDefined (FnGreatest base)
              then (case fn of
                      Desc.Ast.FnGreatest => Found (Scalar.Registry.FnGreatest (TyRefinement q))
                      Desc.Ast.FnLeast => Found (Scalar.Registry.FnLeast (TyRefinement q))
                      _ => Missing)
              else Missing
            _ => Missing
          else Missing
      atRefinement _ = Missing

      computeOf : List (Term ctx) -> Outcome (Term ctx)
      computeOf ts = case atRefinement (argTypes (env.resolver) ts) of
       Found f => applied f ts
       Missing => case resolveCompute fn (argTypes (env.resolver) ts) of
          Found f => applied f ts
          Missing => andThen (gatherAll (atBase env) ts) (\bs =>
            case resolveCompute fn (argTypes (env.resolver) bs) of
              Found f => applied f bs
              Missing => case joined bs of
                Found (f, oxs) => andThen oxs (applied f)
                Missing => refuse env (ComputeAtTypes (computeFnText fn) (map spellTy (argTypes (env.resolver) ts))))

      folded : Term ctx -> List (Term ctx) -> Outcome (Term ctx)
      folded acc [] = Done acc
      folded acc (x :: more) = andThen (computeOf [acc, x]) (\next => folded next more)
  inferRaw env ctx (ExprCompare op l r) =
    andThen (both (inferRaw (under env [AtKey "left"]) ctx l) (inferRaw (under env [AtKey "right"]) ctx r)) (\(l', r') =>
      andThen (comparedAt env (cmpOf op) l' r') (\t => mapOutcome (Typed . MkAnyExpr TyBool) (compareAtTy (cmpOf op) t l' r')))
  inferRaw env ctx (ExprAnd (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => Typed (MkAnyExpr TyBool (conjoin (x' :: xs')))) (both (boolTerm (under at [AtIndex 0]) ctx x) (boolList at 1 ctx xs))
  inferRaw env ctx (ExprOr (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => Typed (MkAnyExpr TyBool (disjoin (MkNonEmpty x' xs')))) (both (boolTerm (under at [AtIndex 0]) ctx x) (boolList at 1 ctx xs))
  inferRaw env ctx (ExprNot x) = mapOutcome (\x' => Typed (MkAnyExpr TyBool (ENot x'))) (boolTerm (under env [AtKey "arg"]) ctx x)
  -- Each arm is read where its guard holds (the condition where it is taken, Computed.guardsOf): an integer arm whose
  -- values there all lie within the other's integer type is narrowed to it (`position - 1` where `position` is not 0 is
  -- a natural); an arm of any other type is refused at its node.
  inferRaw env ctx (ExprCond p a b) =
    andThen (both (boolTerm (under env [AtKey "pred"]) ctx p) (both (inferRaw (under env [AtKey "whenTrue"]) ctx a) (inferRaw (under env [AtKey "whenFalse"]) ctx b))) (\(p', a', b') =>
      let (holds, fails) = guardsOf p'
          t = condTy (env.resolver) holds fails a' b' in
      andThen (armAt (under env [AtKey "whenTrue"]) holds t a') (\x =>
        mapOutcome (\y => Typed (MkAnyExpr t (ECond p' x y))) (armAt (under env [AtKey "whenFalse"]) fails t b')))
  inferRaw env ctx (ExprBetween x lo hi) =
    andThen (both (inferRaw (under env [AtKey "arg"]) ctx x)
                  (both (inferRaw (under env [AtKey "low"]) ctx lo) (inferRaw (under env [AtKey "high"]) ctx hi))) (\(x', lo', hi') =>
      andThen (both (comparedAt (under env [AtKey "low"]) CmpGe x' lo') (comparedAt (under env [AtKey "high"]) CmpLe x' hi')) (\(tl, th) =>
      andThen (compareAtTy CmpGe tl x' lo') (\a =>
        mapOutcome (\b => Typed (MkAnyExpr TyBool (EAnd a b []))) (compareAtTy CmpLe th x' hi'))))
  inferRaw env ctx (ExprIn x (MkNonEmpty v vs)) = andThen (inferRaw (under env [AtKey "arg"]) ctx x) (\x' =>
    let t = termTy (env.resolver) x' in
    andThen (termAt t x') (\e => andThen (valueAt (env.resolver) t v) (\l =>
      mapOutcome (\ls => Typed (MkAnyExpr TyBool (EIn e l ls))) (outcomeList (valueAt (env.resolver) t) vs))))
  inferRaw env ctx (ExprCast to x) = andThen (both (inferRaw (under env [AtKey "arg"]) ctx x) (env.resolver.scalarOf to)) (\(x', target) =>
    let from = termTy (env.resolver) x'
        f = FnCast from target in
    case (from, target == from) of
      -- an erasable group's identity is cast to nothing else (its value would leave the group, unerased)
      (TyRefinement q, False) => case env.resolver.typeEntry q.name of
        Found (RefinementType _ _ _ (ErasedWith g)) => refuse env (ErasureRefused (IdentityWidened g))
        _ => mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) [x'])
      _ => mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) [x']))
  inferRaw env ctx (ExprCall fn args) = case env.context of
   OnRow _ _ _ => foreignNamed env DeclFunction fn (\q => CallsFunction q)
   InProgram _ => andThen (both (fnOf (env.resolver) (nameText fn)) (inferNamed (under env [AtKey "args"]) 0 ctx args)) (\(fd, raw) =>
    case fd of
      MkFunctionSig params (ReturnsScalarTy t) =>
        mapOutcome (\as => Typed (MkAnyExpr t (ECall (nameText fn) t as))) (typedNamed (env.resolver) params raw)
      _ => ice (Mistyping (ReturnKindDiffers (SubjectNode env.at))))
  inferRaw env ctx (ExprSumTag x) = andThen (inferRaw (under env [AtKey "arg"]) ctx x) (\x' => case termTy (env.resolver) x' of
    TySum q => case env.resolver.typeEntry (qualText q) of
      Found (SumType _ tagTy _) => mapOutcome (\e => Typed (MkAnyExpr tagTy (ESumTag tagTy e))) (termAt (TySum q) x')
      _ => ice (Missed (LookupDecl (MkDeclPath DeclSum q)))
    t => refuse (under env [AtKey "arg"]) (NotASum (spellTy t)))
  inferRaw env ctx (ExprSumAttribute x tag a) = andThen (inferRaw (under env [AtKey "arg"]) ctx x) (\x' =>
    let st = termTy (env.resolver) x' in
    andThen (sumArmAttrs env st (nameText tag)) (\as => andThen (attrTyIn (env.resolver) as (nameText a)) (\t =>
      mapOutcome (\e => Typed (MkAnyExpr t (ESumField e (nameText tag) (nameText a) t))) (termAt st x'))))
  inferRaw env ctx (ExprSumMake s tag args) = andThen (both (sumQual env.resolver (nameText s)) (inferNamed (under env [AtKey "attributes"]) 0 ctx args)) (\(q, raw) =>
    andThen (sumArmAttrs env (TySum q) (nameText tag)) (\as =>
      mapOutcome (\na => Typed (MkAnyExpr (TySum q) (ESumMake (TySum q) (nameText tag) na))) (typedNamed (env.resolver) as raw)))
  -- A case over a sum names each of the sum's arms exactly once (an unknown, a repeated or a missing arm is refused
  -- GZ0234), and its arms are held in the sum's own order, so lowering's last arm (its ELSE) is the sum's last arm and
  -- never stands for one the case left out.
  inferRaw env ctx (ExprCases x (MkNonEmpty a as)) =
    let armsEnv = under env [AtKey "arms"] in
    andThen (both (inferRaw (under env [AtKey "subject"]) ctx x) (both (armTerm armsEnv 0 ctx a) (armTerms armsEnv 1 ctx as))) (\(x', arm0, arms0) =>
    let arms = arm0 :: arms0 in
    let st = termTy (env.resolver) x' in
    andThen (termAt st x') (\subject =>
    andThen (exactArms env armsEnv st arms) (\ordered =>
      let t = unifyTy (env.resolver) (map snd ordered) in
      andThen (armsFor armsEnv t ordered) (\arms' => case arms' of
        (first :: rest) => Done (Typed (MkAnyExpr t (ECases subject first rest)))
        [] => ice (WasEmpty (EmptyOf MArm) (SubjectNode env.at))))))
  inferRaw env _ (ExprSemijoin src _) = case env.context of
    OnRow rel _ _ => sourceRead env rel src
    InProgram _ => notYet env SemijoinInScalar
  inferRaw env _ (ExprAntijoin src _) = case env.context of
    OnRow rel _ _ => sourceRead env rel src
    InProgram _ => notYet env AntijoinInScalar
  -- The attribute of the constant's one tuple of a key, accepted only where the key is proved held (GZ0235 else): a
  -- literal key is matched against the constant's tuples here (the tuple's value is the term), and a key bound by one
  -- atom over the constant reads that atom's attribute.
  inferRaw env ctx (ExprConstantAt r a key@(MkNonEmpty k0 ks0)) = case env.context of
    OnRow _ _ _ => foreignNamed env DeclRelation r (\q => ReadsRelation q)
    InProgram _ => andThen (constantNamed env r) (\c =>
      case slotNamed (attributes c.heading) a of
        Missing => refuse (under env [AtKey "attribute"]) (UnknownAttribute c.constantName (nameText a) NoNearest)
        Found j => andThen (keyTerms env ctx c k0 ks0) (\ks =>
          let t = attributeTy (index' (attributes c.heading) j) in
          case literalKey ks of
            Found lits => case heldTuple lits c.tuples of
              Found tuple => Done (Typed (MkAnyExpr t (ELit t (litAt tuple j))))
              Missing => refuse env (ConstantLookup c.constantName KeyAbsent)
            Missing => case boundByAtom env c key of
              Found i => mapOutcome Typed (attrRef env ctx i (nameText a))
              Missing => refuse env (ConstantLookup c.constantName KeyUnproved)))
  -- Whether the constant holds a tuple of a key: a boolean over the constant's tuples, needing no proof.
  inferRaw env ctx (ExprConstantHas r (MkNonEmpty k0 ks0)) = case env.context of
    OnRow _ _ _ => foreignNamed env DeclRelation r (\q => ReadsRelation q)
    InProgram _ => andThen (constantNamed env r) (\c =>
      andThen (keyTerms env ctx c k0 ks0) (\ks =>
        mapOutcome (Typed . MkAnyExpr TyBool) (constantHolds ks c.tuples)))
  inferRaw env ctx ExprValue = case env.value of
    Found row => mapOutcome Typed (colAt ctx row valueName)
    Missing => case env.context of
      OnRow _ RowScope faults => refuse env (faults.foreignLeaf ReadsRefinementValue)
      OnRow _ StoredRowScope faults => refuse env (faults.foreignLeaf ReadsRefinementValue)
      -- a value scope holds its value (typeValuePredicate's row 0)
      OnRow _ ValueScope _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))
      InProgram _ => notYet env TermReadingUnheld
  inferRaw env _ (ExprInput _) = foreign env ReadsFlowTerm
  inferRaw env _ (ExprOutput _) = foreign env ReadsFlowTerm
  inferRaw env _ ExprElement = foreign env ReadsFlowTerm
  inferRaw env _ (ExprElementAttribute _) = foreign env ReadsFlowTerm

  rowAttr : TermEnv -> (ctx : List Heading) -> String -> Outcome (Term ctx)
  rowAttr env ctx a = case env.row of
    Found row => case env.context of
      InProgram _ => mapOutcome Typed (colNamedAt ctx row a)
      OnRow _ _ faults => case lookupRow ctx row of
        RowFound h _ => if elem a (map (userNameText . attributeName) (attributes h)) then mapOutcome Typed (colNamedAt ctx row a)
                        else refuse (under env [AtKey "attribute"]) (faults.unknownAttribute a)
        RowMissing => ice (PastItsEnd MRow (SubjectNode env.at))
    Missing => case env.context of
      -- a term on a refinement's value holds no row: its attribute is the row it reads
      OnRow _ ValueScope faults => refuse env (faults.foreignLeaf (ReadsRowAttribute a))
      -- a row scope holds its row (rowEnv's row 0)
      OnRow _ RowScope _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))
      OnRow _ StoredRowScope _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))
      InProgram _ => ice (Missed (LookupMember MRow (SubjectNode env.at)))

  export
  ||| Terms at positions i, i + 1, ... below a node.
  -- `shard(count, args)`: the count, its first argument, is read as the function's own (an integer literal in
  -- 1..2147483647, never a parameter); only the arguments after it are typed and passed.
  shardTerm : TermEnv -> (ctx : List Heading) -> List ExprDesc -> Outcome (Term ctx)
  shardTerm env _ [] = refuse env ShardCountNotLiteral
  shardTerm env ctx (c :: rest) = andThen (shardCount (under env [AtIndex 0]) c) (\(n ** inRange) =>
    andThen (inferList env 1 ctx rest) (\ts => case argTypes (env.resolver) ts of
      [] => refuse env ShardNothingToShard
      tys => case sendTys tys of
        Found ss => let f = Scalar.Registry.FnShard n inRange ss in
          mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) ts)
        -- a refinement-typed argument shards at its base, as a compute resolves at its arguments' bases
        Missing => andThen (gatherAll (atBase env) ts) (\bs => case sendTys (argTypes (env.resolver) bs) of
          Found ss => let f = Scalar.Registry.FnShard n inRange ss in
            mapOutcome (\as => Typed (MkAnyExpr _ (EApply f as))) (argsAt (paramList (scalarSig f)) bs)
          Missing => refuse env (ComputeAtTypes "shard" (map spellTy tys)))))

  -- A constant lookup's key terms, each at its key attribute's type (a term of another type is refused at its node), as
  -- many as the key has attributes (GZ0235 else), each by an equality that is value identity.
  keyTerms : TermEnv -> (ctx : List Heading) -> (c : ConstantEntry) -> ExprDesc -> List ExprDesc
          -> Outcome (List (KeyedTerm (attributes c.heading) ctx))
  keyTerms env ctx c x xs =
    let expected = length (neToList c.key)
        stated = S (length xs) in
    if expected /= stated then refuse (under env [AtKey "key"]) (ConstantLookup c.constantName (KeyArity expected stated))
    else mapOutcome (\(k, ks) => k :: ks) (both (keyTermAt env 0 ctx c.key.neHead x) (keyTermsAt env 1 ctx c.key.neTail xs))

  -- The key term at position j, of the key attribute at a slot.
  keyTermAt : {fs : List Attribute} -> TermEnv -> Nat -> (ctx : List Heading) -> Fin (length fs) -> ExprDesc
           -> Outcome (KeyedTerm fs ctx)
  keyTermAt env j ctx slot x =
    let at = under env [AtKey "key", AtIndex j]
        t = attributeTy (index' fs slot) in
    if eqIdentity (env.resolver) t
      then andThen (inferRaw at ctx x) (\x' => mapOutcome (MkKeyedTerm slot) (termFor at (attributeTy (index' fs slot)) x'))
      else notYet at ConstantLookupBeyondValueIdentity

  keyTermsAt : {fs : List Attribute} -> TermEnv -> Nat -> (ctx : List Heading) -> List (Fin (length fs)) -> List ExprDesc
            -> Outcome (List (KeyedTerm fs ctx))
  keyTermsAt env j ctx (k :: ks) (x :: xs) =
    mapOutcome (\(k', ks') => k' :: ks') (both (keyTermAt env j ctx k x) (keyTermsAt env (S j) ctx ks xs))
  keyTermsAt _ _ _ _ _ = Done []

  inferList : TermEnv -> Nat -> (ctx : List Heading) -> List ExprDesc -> Outcome (List (Term ctx))
  inferList _ _ _ [] = Done []
  inferList env i ctx (x :: xs) =
    mapOutcome (\(x', xs') => x' :: xs') (both (inferRaw (under env [AtIndex i]) ctx x) (inferList env (S i) ctx xs))

  -- A cond's type: of two integer arms, the narrower arm's type where the other's values under its guard all lie
  -- within it (so cond(0 < position, position - 1, 0) is a natural), else the arms' unified type.
  condTy : TypeResolver -> Guards -> Guards -> Term ctx -> Term ctx -> ScalarTy
  condTy r holds fails a@(Typed (MkAnyExpr ta ea)) b@(Typed (MkAnyExpr tb eb)) =
    if ta /= tb && integral ta && integral tb
      then if within (tyInterval ta) (tyInterval tb) then (if fits fails eb ta then ta else tb)
           else if within (tyInterval tb) (tyInterval ta) then (if fits holds ea tb then tb else ta)
           else unifyTy r [a, b]
      else unifyTy r [a, b]
    where
      fits : Guards -> Expr ctx u -> ScalarTy -> Bool
      fits g e t = within (intervalUnder g e) (tyInterval t)
  condTy r _ _ a b = unifyTy r [a, b]

  -- A cond's arm at the cond's type, read under its guards.
  armAt : TermEnv -> Guards -> (t : ScalarTy) -> Term ctx -> Outcome (Expr ctx t)
  armAt env g t x@(Typed (MkAnyExpr ty e)) =
    if ty == t then termAt t x
    else if relabels ty t then andThen (carriedTo t x) (termAt t)
    else if integral ty && integral t && within (intervalUnder g e) (tyInterval t)
      then let f = FnCast ty t in
           andThen (argsAt (paramList (scalarSig f)) [x]) (\as => termAt t (Typed (MkAnyExpr _ (EApply f as))))
      else refuse env (TypeMismatch (spellTy t) (spellTy ty))
  armAt env _ t x@(Untyped v) = if litFits v t then termAt t x else refuse env (TypeMismatch (spellTy t) (spellTy (termTy env.resolver x)))

  export
  boolTerm : TermEnv -> (ctx : List Heading) -> ExprDesc -> Outcome (Expr ctx TyBool)
  boolTerm env ctx x = andThen (inferRaw env ctx x) (termFor env TyBool)

  ||| Predicates at positions j, j + 1, ... below a node.
  boolList : TermEnv -> Nat -> (ctx : List Heading) -> List ExprDesc -> Outcome (List (Expr ctx TyBool))
  boolList _ _ _ [] = Done []
  boolList env j ctx (x :: xs) =
    mapOutcome (\(x', xs') => x' :: xs') (both (boolTerm (under env [AtIndex j]) ctx x) (boolList env (S j) ctx xs))

  ||| Named arguments at positions i, i + 1, ... below a node, each term at its `value`.
  inferNamed : TermEnv -> Nat -> (ctx : List Heading) -> List ArgumentDesc -> Outcome (List (String, Term ctx))
  inferNamed _ _ _ [] = Done []
  inferNamed env i ctx (MkArgument n v :: rest) =
    mapOutcome (\(v', rest') => (nameText n, v') :: rest')
      (both (inferRaw (under env [AtIndex i, AtKey "value"]) ctx v) (inferNamed env (S i) ctx rest))

  ||| A case arm at position i below its `arms` node, its term at its `value`.
  armTerm : TermEnv -> Nat -> (ctx : List Heading) -> CaseArmDesc -> Outcome (CaseArmDesc, Term ctx)
  armTerm env i ctx (MkCaseArm tag v) = mapOutcome (\v' => (MkCaseArm tag v, v')) (inferRaw (under env [AtIndex i, AtKey "value"]) ctx v)

  armTerms : TermEnv -> Nat -> (ctx : List Heading) -> List CaseArmDesc -> Outcome (List (CaseArmDesc, Term ctx))
  armTerms _ _ _ [] = Done []
  armTerms env i ctx (a :: rest) = mapOutcome (\(a', rest') => a' :: rest') (both (armTerm env i ctx a) (armTerms env (S i) ctx rest))

-- `namedArgs` for atoms' arguments (a call's): inferred, then typed at the parameters.
export
namedArgs : TermEnv -> (ctx : List Heading) -> List (String, ScalarTy) -> List ArgumentDesc -> Outcome (NamedArgs ctx)
namedArgs env ctx ps args = andThen (inferNamed (under env [AtKey "args"]) 0 ctx args) (typedNamed (env.resolver) ps)

||| A Desc term at a demanded type, refused at its node when it has another.
export
typeTerm : TermEnv -> (ctx : List Heading) -> (t : ScalarTy) -> ExprDesc -> Outcome (Expr ctx t)
typeTerm env ctx t x = andThen (inferRaw env ctx x) (termFor env t)

||| A term at its own type (a literal typed by its default).
export
inferTerm : TermEnv -> (ctx : List Heading) -> ExprDesc -> Outcome (AnyExpr ctx)
inferTerm env ctx x = mapOutcome (termAny env.resolver) (inferRaw env ctx x)

-- A term over one row (position 0 of [h]) of relation `rel` at scope `s`: nothing else is read.
rowEnv : TypeResolver -> (s : LocalScope) -> TermFaults s -> QualName -> JsonPath -> TermEnv
rowEnv r s f rel at = MkTermEnv (OnRow rel s f) r (schemaText rel.schema) NoAtoms Missing (Found 0) Missing emptyMap emptyMap at

-- What a term that is not local reads, refused at `at` as its construct says. A call of a declared function is
-- refused at its node by the typer on a row (ExprCall), so a typed row term holding one is no shape the typer makes.
notLocal : TermFaults s -> JsonPath -> NotLocal s -> Outcome a
notLocal f at (ReadsForeign why) = Refused (MkNonEmpty (MkRefusal (InDescription at) (f.foreignLeaf why)) [])
notLocal _ at CallsDeclared = ice (Unproduced ShapeRowPredicate (SubjectNode at))

-- A row-local term as its proof, or its foreign leaf refused as its construct says.
rowLocalAt : TermFaults s -> JsonPath -> (e : Expr ctx t) -> Outcome (RowLocal e)
rowLocalAt f at e = case rowLocal e of
  IsRowLocal local => Done local
  NotRowLocal why => notLocal f at why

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
typeRowPredicate : TypeResolver -> TermFaults RowScope -> (rel : QualName) -> (h : Heading) -> (constraint : DeclPath)
                -> RowPredicateAt -> Outcome (TupleCheck h)
typeRowPredicate r f rel h c shape =
  let (at, MkNonEmpty x xs) = predicateTerms shape
      conj : (JsonPath, ExprDesc) -> Outcome (Expr [h] TyBool)
      conj (p, d) = typeTerm (rowEnv r RowScope f rel p) [h] TyBool d
  in andThen (both (conj x) (outcomeList conj xs)) (\(p, ps) =>
       case tupleCheck c at (conjoin (p :: ps)) of
         Right tc => Done tc
         Left why => notLocal f at why)

||| A refinement's predicate over its checked value, `[value : base]`: N-TEMPORAL's RefinementIR check, the same proof.
export
typeValuePredicate : TypeResolver -> TermFaults ValueScope -> (refinement : QualName) -> (base : ScalarTy)
                  -> (at : JsonPath) -> ExprDesc -> Outcome (TupleCheck (valueHeading base))
typeValuePredicate r f q base at x =
  let env = { value := Found 0, row := Missing } (rowEnv r ValueScope f q at) in
  andThen (typeTerm env [valueHeading base] TyBool x) (\p =>
    case tupleCheck (MkDeclPath DeclRefinement q) at p of
      Right tc => Done tc
      Left why => notLocal f at why)

||| A computed attribute's term over one stored row of `h`, at its attribute's type, row-local: N-COMPUTED's
||| ComputedColumn input.
export
typeRowTerm : TypeResolver -> TermFaults StoredRowScope -> (rel : QualName) -> (h : Heading) -> (t : ScalarTy)
           -> (at : JsonPath) -> ExprDesc -> Outcome (e : Expr [h] t ** RowLocal e)
typeRowTerm r f rel h t at x =
  andThen (typeTerm (rowEnv r StoredRowScope f rel at) [h] t x) (\e => mapOutcome (\local => (e ** local)) (rowLocalAt f at e))
