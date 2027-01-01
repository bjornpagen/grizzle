||| The access read theorem checked by exhaustive finite search (grade 3 of the directive's four), against an evaluator written here,
||| independent of the checker: paired databases that agree on the principal's Read view and differ on hidden rows.
|||
||| Domain: Doc(id int8, org int8, v int8) keyed by (org, id), id in {0, 1}, org in {1, 2}, v in {0, 1}: every one of the
||| 81 keyed databases (each key absent or holding one v). The caller's claim C.org is 1; the parameter p ranges over
||| {0, 1}. The observation of a term at a database is what PostgreSQL may answer: its rows (a bag, canonical order) when
||| no evaluation fails, and whether some legal evaluation order fails (a selection's conjuncts may be evaluated in any
||| order on any row of the scanned product, hidden rows included; projections only on surviving rows).
|||
||| For every term of the corpus and grant: if Access.Terms.readingWith admits it, every two databases with equal views
||| give equal observations (soundness: one failure stops the landing). Each refused control is checked to have a pair
||| of databases that the observation tells apart (the refusal guards a real channel, seen by this evaluator).
module AccessTest

import Grizzle.UserName.Literal
import Decidable.Equality
import Data.List
import Data.String
import Data.Vect
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Roster
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Access.Views
import Grizzle.Access.Privileges
import Grizzle.Access.Endpoint
import Grizzle.Logical.Build
import Grizzle.Logical.Sql
import Grizzle.Access.Terms
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Ddl.Access
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Scalar.Sql
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Json
import Grizzle.Base.Bytes
import Grizzle.PgAxiom
import Grizzle.TypeSpelling

%default total

-- Access.ErrorChannel.relationConstraints classifies every declared constraint by an exhaustive case over
-- ConstraintRole: every role is classified (classifiesEvery), and a classification that leaves a role out does not
-- type-check.
classifiesEvery : ConstraintRole s -> List ()
classifiesEvery (KeyOf _ _) = [()]
classifiesEvery (OverlapKeyOf _ _) = [()]
classifiesEvery (PartialKeyOf _ _ _) = [()]
classifiesEvery (ProbedKeyOf _ _) = [()]
classifiesEvery (InclusionOf _ _) = [()]
classifiesEvery (PeriodReferenceOf _ _ _ _) = [()]
classifiesEvery (ImportReferenceOf _ _ _) = [()]
classifiesEvery (TupleOf _ _) = [()]
classifiesEvery (AccumulatedTupleOf _ _) = [()]
classifiesEvery (DenseSequenceOf _ _) = [()]
classifiesEvery (FirstWriterOf _) = [()]
classifiesEvery (ProvedTupleOf _) = [()]
classifiesEvery (ProbedTupleOf _ _) = [()]
classifiesEvery ProvedDenialOf = [()]
classifiesEvery (DenialOf _ _ _) = [()]
classifiesEvery (SequenceOf _) = [()]
classifiesEvery (FoldOf _) = [()]
classifiesEvery (HierarchyOf _) = [()]
classifiesEvery (ErasableLinkOf _ _ _) = [()]
classifiesEvery (EraseGuardOf _ _ _ _ _ _) = [()]
classifiesEvery (ActionBudgetOf _ _) = [()]
classifiesEvery (NoForeignRootOf _) = [()]

-- bug B31 (control classifiesEvery): the error channel's hand-kept list of constraint kinds left out the overlap key (23P01), its channel unproved
failing "forgetsOverlap is not covering"
  forgetsOverlap : ConstraintRole s -> List ()
  forgetsOverlap (KeyOf _ _) = [()]
  forgetsOverlap (InclusionOf _ _) = [()]
  forgetsOverlap (TupleOf _ _) = [()]

-- kill (control classifiesEvery): a classification of the constraint kinds written before hierarchies left out the
-- hierarchy, whose slots' key (23505) and row law (23514) would reach no error channel
failing "forgetsHierarchy is not covering"
  forgetsHierarchy : ConstraintRole s -> List ()
  forgetsHierarchy (KeyOf _ _) = [()]
  forgetsHierarchy (OverlapKeyOf _ _) = [()]
  forgetsHierarchy (PartialKeyOf _ _ _) = [()]
  forgetsHierarchy (ProbedKeyOf _ _) = [()]
  forgetsHierarchy (InclusionOf _ _) = [()]
  forgetsHierarchy (TupleOf _ _) = [()]
  forgetsHierarchy (DenseSequenceOf _ _) = [()]
  forgetsHierarchy (ProvedTupleOf _) = [()]
  forgetsHierarchy (ProbedTupleOf _ _) = [()]
  forgetsHierarchy (SequenceOf _) = [()]
  forgetsHierarchy (FoldOf _) = [()]

------------------------------------------------------------------------------------------------------------------------
-- Fixtures
------------------------------------------------------------------------------------------------------------------------

qual : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> QualName
qual n = MkQualName (MkSchemaName "T") (userNameLit n)

hDoc : (Heading EmptyRoster)
hDoc = MkHeading [MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "org"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "v"))) TyInt8] Refl

hOne : (Heading EmptyRoster)
hOne = MkHeading [MkAttribute (Authored (identLit (userNameLit "x"))) TyInt8] Refl

hTwo : (Heading EmptyRoster)
hTwo = MkHeading [MkAttribute (Authored (identLit (userNameLit "x"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "y"))) TyInt8] Refl

doc : RelRef {r = EmptyRoster} AccessTest.hDoc
doc = MkRelRef (qual "Doc") hDoc (MkNonEmpty (MkNonEmpty 1 [0]) []) []

-- A column of a context row by name, as int8 (every attribute here is int8).
col : (ctx : List (Heading EmptyRoster)) -> Nat -> IdentName -> Expr {r = EmptyRoster} ctx TyInt8
col ctx r n = case lookupRow ctx r of
  RowFound h ix => case lookupColNamed h (Authored n) of
    ColFound t c => case decEq t TyInt8 of
      Yes Refl => ECol ix c
      No _ => ELit TyInt8 (LitInteger 99)
    ColMissing => ELit TyInt8 (LitInteger 99)
  RowMissing => ELit TyInt8 (LitInteger 99)

applied : (ScalarFn EmptyRoster) -> (t : (ScalarTy EmptyRoster)) -> List (AnyExpr {r = EmptyRoster} ctx) -> Expr {r = EmptyRoster} ctx t
applied f t args = case applyFn f args of
  Found x => case asTyped t x of
    IsTyped e => e
    NotTyped _ => ELit t (LitInteger 99)
  Missing => ELit t (LitInteger 99)

cmp : CmpOp -> Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyBool
cmp op a b = applied (FnCompare op TyInt8) TyBool [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b]

divide : Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyInt8
divide a b = applied (FnArith Div TyInt8) TyInt8 [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b]

-- The claim C.org, an int8 field of a token's payload (a fixture spec: the checker mints real ones from HeldClaims).
claimOf : String -> String -> Lookup (ClaimSpec EmptyRoster)
claimOf c f = case (identName c, identName f) of
  (IsIdentName cu, IsIdentName fu) => Found (mintClaimSpec (MkQualName (MkSchemaName "S") cu.identUser) cu fu (FromToken AtPayload) TyInt8 TyInt8 InEveryArm)
  _ => Missing

orgClaim : Lookup (ClaimSpec EmptyRoster)
orgClaim = claimOf "C" "org"

claim : Expr {r = EmptyRoster} ctx TyInt8
claim = case orgClaim of
  Found k => case asTyped TyInt8 (MkAnyExpr _ (EClaim k)) of
    IsTyped e => e
    NotTyped _ => ELit TyInt8 (LitInteger 99)
  Missing => ELit TyInt8 (LitInteger 99)

param : Expr {r = EmptyRoster} ctx TyInt8
param = EParam "p" TyInt8

lit : Integer -> Expr {r = EmptyRoster} ctx TyInt8
lit i = ELit TyInt8 (LitInteger i)

oneDoc : Atoms {r = EmptyRoster} [] cenv (AccessTest.hDoc :: cenv)
oneDoc = AtomsSnoc AtomsNil (AtomRel doc)

-- σ_sel Doc projected to one column.
docOne : (cenv : List (Heading EmptyRoster)) -> List (Expr {r = EmptyRoster} (AccessTest.hDoc :: cenv) TyBool) -> IdentName -> Rel {r = EmptyRoster} [] cenv AccessTest.hOne
docOne cenv sel c = mkJoin hOne oneDoc sel (ProjCons (col (hDoc :: cenv) 0 c) ProjNil) BagHead

-- σ_sel Doc projected to two columns.
docTwo : (cenv : List (Heading EmptyRoster)) -> List (Expr {r = EmptyRoster} (AccessTest.hDoc :: cenv) TyBool) -> IdentName -> IdentName -> Rel {r = EmptyRoster} [] cenv AccessTest.hTwo
docTwo cenv sel a b = mkJoin hTwo oneDoc sel (ProjCons (col (hDoc :: cenv) 0 a) (ProjCons (col (hDoc :: cenv) 0 b) ProjNil)) BagHead

bound : (cenv : List (Heading EmptyRoster)) -> Expr {r = EmptyRoster} (AccessTest.hDoc :: cenv) TyBool
bound cenv = cmp CmpEq (col (hDoc :: cenv) 0 "org") claim

------------------------------------------------------------------------------------------------------------------------
-- The independent evaluator
------------------------------------------------------------------------------------------------------------------------

-- A row: its values in heading order (every value here is an integer; a boolean is 0 or 1).
Row : Type
Row = List Integer

-- One evaluation's result: a value, or an error.
data Val = V Integer | Fails

record Env where
  constructor MkEnv
  db : List Row
  p : Integer

-- An erased-typed argument.
data Arg : List (Heading EmptyRoster) -> Type where
  MkArg : {0 t : (ScalarTy EmptyRoster)} -> Expr {r = EmptyRoster} ctx t -> Arg ctx

argList : Args {r = EmptyRoster} ctx ts -> List (Arg ctx)
argList ArgNil = []
argList (ArgCons x xs) = MkArg x :: argList xs

at : Nat -> List a -> Lookup a
at = indexList

boolV : Bool -> Val
boolV b = V (if b then 1 else 0)

mutual
  eval : Env -> List Row -> Expr {r = EmptyRoster} ctx t -> Val
  eval _ rows (ECol r c) = case at (rowPos r) rows of
    Found row => case at (colPos c) row of
      Found x => V x
      Missing => Fails
    Missing => Fails
  eval _ _ (EClaim _) = V 1
  eval e _ (EParam _ _) = V e.p
  eval _ _ (ELit _ (LitInteger i)) = V i
  eval _ _ (ELit _ (LitBool b)) = boolV b
  eval e rows (EApply (FnCompare op _) args) = case evalArgs e rows args of
    [V a, V b] => boolV (case op of
      CmpEq => a == b
      CmpNe => a /= b
      CmpLt => a < b
      CmpLe => a <= b
      CmpGt => a > b
      CmpGe => a >= b)
    _ => Fails
  eval e rows (EApply (FnArith Div _) args) = case evalArgs e rows args of
    [V a, V b] => if b == 0 then Fails else V (div a b)
    _ => Fails
  eval e rows (EAnd x y ys) = andAll (eval e rows x :: eval e rows y :: evalList e rows ys)
  eval _ _ _ = Fails

  evalArgs : Env -> List Row -> Args {r = EmptyRoster} ctx ts -> List Val
  evalArgs _ _ ArgNil = []
  evalArgs e rows (ArgCons x xs) = eval e rows x :: evalArgs e rows xs

  evalList : Env -> List Row -> List (Expr {r = EmptyRoster} ctx t) -> List Val
  evalList _ _ [] = []
  evalList e rows (x :: xs) = eval e rows x :: evalList e rows xs

  andAll : List Val -> Val
  andAll [] = V 1
  andAll (Fails :: _) = Fails
  andAll (V 0 :: rest) = case andAll rest of
    Fails => Fails
    _ => V 0
  andAll (V _ :: rest) = andAll rest

-- What PostgreSQL may do with one candidate row of a selection, its conjuncts in any order: keep it, drop it, fail.
data RowFate = Keep | Drop | MustFail | DropOrFail

fate : List Val -> RowFate
fate vs =
  let anyFalse = any (\v => case v of { V 0 => True; _ => False }) vs
      anyFail = any (\v => case v of { Fails => True; _ => False }) vs in
  case (anyFalse, anyFail) of
    (False, False) => Keep
    (True, False) => Drop
    (False, True) => MustFail
    (True, True) => DropOrFail

-- An observation: the rows of a run that does not fail (or none: every run fails), and whether some run fails.
record Obs where
  constructor MkObs
  okRows : Lookup (List Row)
  mayFail : Bool

Eq Obs where
  a == b = a.mayFail == b.mayFail && (case (a.okRows, b.okRows) of
    (Found x, Found y) => x == y
    (Missing, Missing) => True
    _ => False)

failsOnly : Obs
failsOnly = MkObs Missing True

projRow : Env -> List Row -> Proj {r = EmptyRoster} ctx fs -> List Val
projRow _ _ ProjNil = []
projRow e rows (ProjCons x rest) = eval e rows x :: projRow e rows rest

allVals : List Val -> Lookup Row
allVals [] = Found []
allVals (V x :: rest) = mapLookup (x ::) (allVals rest)
allVals (Fails :: _) = Missing

-- The atoms' candidate rows: the product of Doc's and let-bound rows, in the context order (the last atom is row 0).
candidates : Env -> List (List Row) -> Atoms {r = EmptyRoster} renv cenv out -> List Row -> List (List Row)
candidates _ _ AtomsNil outer = [outer]
candidates e lets (AtomsSnoc rest (AtomRel _)) outer = [r :: c | c <- candidates e lets rest outer, r <- e.db]
candidates e lets (AtomsSnoc rest (AtomLet _ ix)) outer =
  let rows = case at (letPos ix) lets of { Found rs => rs; Missing => [] } in
  [r :: c | c <- candidates e lets rest outer, r <- rows]
candidates _ _ (AtomsSnoc _ _) _ = []
candidates _ _ (AtomsBuiltin _ _ _) _ = []

conjunctList : List (Expr {r = EmptyRoster} ctx TyBool) -> List (Expr {r = EmptyRoster} ctx TyBool)
conjunctList [] = []
conjunctList (EAnd a b bs :: rest) = a :: b :: bs ++ conjunctList rest
conjunctList (x :: rest) = x :: conjunctList rest

mutual
  evalRel : Env -> List (List Row) -> List Row -> Rel {r = EmptyRoster} renv cenv h -> Obs
  evalRel e lets outer (Join _ atoms sel proj sb _) =
    let fates = map (\c => (c, fate (map (eval e c) (conjunctList sel)))) (candidates e lets atoms outer)
        mustFail = any (\(_, f) => case f of { MustFail => True; _ => False }) fates
        mayFail = any (\(_, f) => case f of { DropOrFail => True; _ => False }) fates
        kept = map fst (filter (\(_, f) => case f of { Keep => True; _ => False }) fates)
        projected = map (\c => allVals (projRow e c proj)) kept in
    if mustFail then failsOnly else
      case allFound projected of
        Found rows => MkObs (Found (distinctIf sb (sort rows))) mayFail
        Missing => failsOnly
  evalRel e lets outer (GroupBy _ input _ _) = case evalRel e lets outer input of
    MkObs (Found rows) f => MkObs (Found [[cast (length rows)]]) f
    o => o
  evalRel e lets outer (Let bound body _) = case evalRel e lets outer bound of
    MkObs (Found rows) f =>
      let MkObs ok f2 = evalRel e (rows :: lets) outer body in
      MkObs ok (f || f2)
    o => o
  evalRel e lets outer (DJoin DSemi left right SemiOut _) = dependent e lets outer True left right
  evalRel e lets outer (DJoin DAnti left right AntiOut _) = dependent e lets outer False left right
  evalRel e lets outer (FacetUnion a b rest _) = unionObs (evalRel e lets outer a :: evalRel e lets outer b :: armsObs e lets outer rest)
  evalRel _ _ _ _ = failsOnly

  armsObs : Env -> List (List Row) -> List Row -> List (Rel {r = EmptyRoster} renv cenv h) -> List Obs
  armsObs _ _ _ [] = []
  armsObs e lets outer (a :: as) = evalRel e lets outer a :: armsObs e lets outer as

  dependent : Env -> List (List Row) -> List Row -> Bool -> Rel {r = EmptyRoster} renv cenv l -> Rel {r = EmptyRoster} renv (l :: cenv) r -> Obs
  dependent e lets outer keepIfAny left right = case evalRel e lets outer left of
    MkObs (Found rows) f =>
      let inner = map (\row => (row, evalRel e lets (row :: outer) right)) rows
          anyFail = f || any (\(_, o) => o.mayFail) inner
          neverOk = any (\(_, o) => case o.okRows of { Missing => True; _ => False }) inner in
      if neverOk then failsOnly
      else MkObs (Found (map fst (filter (\(_, o) => case o.okRows of
                                                        Found [] => not keepIfAny
                                                        Found _ => keepIfAny
                                                        Missing => False) inner))) anyFail
    o => o

  allFound : List (Lookup Row) -> Lookup (List Row)
  allFound [] = Found []
  allFound (Found x :: rest) = mapLookup (x ::) (allFound rest)
  allFound (Missing :: _) = Missing

  distinctIf : SetOrBag -> List Row -> List Row
  distinctIf SetHead rows = nub rows
  distinctIf BagHead rows = rows

  unionObs : List Obs -> Obs
  unionObs os =
    let f = any (.mayFail) os in
    case allFound' (map (.okRows) os) of
      Found rows => MkObs (Found (nub (sort (concat rows)))) f
      Missing => failsOnly

  allFound' : List (Lookup (List Row)) -> Lookup (List (List Row))
  allFound' [] = Found []
  allFound' (Found x :: rest) = mapLookup (x ::) (allFound' rest)
  allFound' (Missing :: _) = Missing

------------------------------------------------------------------------------------------------------------------------
-- Databases and views
------------------------------------------------------------------------------------------------------------------------

-- Every keyed database: each (org, id) absent or holding v 0 or 1. Rows are [id, org, v].
databases : List (List Row)
databases = go [(o, i) | o <- [1, 2], i <- [0, 1]]
  where
    go : List (Integer, Integer) -> List (List Row)
    go [] = [[]]
    go ((o, i) :: ks) = [rest ++ more | rest <- go ks, more <- [[], [[i, o, 0]], [[i, o, 1]]]]

valueAt : Nat -> Row -> Integer
valueAt i r = case at i r of
  Found x => x
  Missing => 99

colIndex : String -> Nat
colIndex "id" = 0
colIndex "org" = 1
colIndex _ = 2

-- The view a grant gives of a database: the bag σ_rows Doc, every column (claims C.org = 1).
viewOf : (ReadGrant EmptyRoster) -> List Row -> List Row
viewOf NoRead _ = []
-- A grant through a derived relation's body: no case of this table grants one (every case reads the base Doc), so it
-- shows nothing here.
viewOf ReadThroughBody _ = []
viewOf (ReadReleased _) _ = []
-- An import's barrier view: no case of this table reads one (every case reads the base Doc).
viewOf ReadThroughImport _ = []
viewOf (ReadGranted rows) db =
  sort (map (\r => map (\c => valueAt (colIndex c) r) ["id", "org", "v"]) (filter (holds rows) db))
  where
    constMatches : ConstBinding EmptyRoster -> Row -> Bool
    constMatches c r = case c.value of
      LitInteger i => at (colIndex (attrNameText c.attribute)) r == Found i
      LitBool b => at (colIndex (attrNameText c.attribute)) r == Found (if b then 1 else 0)
      _ => False
    holds : (ViewRows EmptyRoster) -> Row -> Bool
    holds EveryRow _ = True
    holds (ClaimBound bs cs) r =
      all (\b => at (colIndex (attrNameText b.attribute)) r == Found 1) (neToList bs)
      && all (\c => constMatches c r) cs
    holds (ConstBound cs) r = all (\c => constMatches c r) (neToList cs)
    holds (RosterBound _ bs cs) r =
      all (\b => at (colIndex (attrNameText b.attribute)) r == Found 1) bs
      && all (\c => constMatches c r) cs

------------------------------------------------------------------------------------------------------------------------
-- Cases
------------------------------------------------------------------------------------------------------------------------

-- The org-bound rows (every row where the fixture's claim is no spec, which never holds: its names are names, and the
-- cases expecting a refusal would then fail).
orgBound : (ViewRows EmptyRoster)
orgBound = case orgClaim of
  Found k => ClaimBound (MkNonEmpty (MkClaimBinding (Authored "org") TyInt8 k [] ViaClaim) []) []
  Missing => EveryRow

constV1 : (ViewRows EmptyRoster)
constV1 = ConstBound (MkNonEmpty (MkConstBinding (Authored "v") TyInt8 (LitInteger 1)) [])

orgAndV1 : (ViewRows EmptyRoster)
orgAndV1 = case orgClaim of
  Found k => ClaimBound (MkNonEmpty (MkClaimBinding (Authored "org") TyInt8 k [] ViaClaim) [])
                        [MkConstBinding (Authored "v") TyInt8 (LitInteger 1)]
  Missing => constV1

tenantAll : (ReadGrant EmptyRoster)
tenantAll = ReadGranted orgBound

constV1Grant : (ReadGrant EmptyRoster)
constV1Grant = ReadGranted constV1

tenantAndV1Grant : (ReadGrant EmptyRoster)
tenantAndV1Grant = ReadGranted orgAndV1

everyRow : (ReadGrant EmptyRoster)
everyRow = ReadGranted EveryRow

rosterGate : Lookup (RosterGate EmptyRoster)
rosterGate = case orgClaim of
  Found k => Found (MkRosterGate (qual "Roster") (MkNonEmpty (MkClaimBinding (Authored "org") TyInt8 k [] ViaClaim) []) [])
  Missing => Missing

rosterGateOnly : (ReadGrant EmptyRoster)
rosterGateOnly = case rosterGate of
  Found g => ReadGranted (RosterBound (MkNonEmpty g []) [] [])
  Missing => NoRead

rosterAndOrgGrant : (ReadGrant EmptyRoster)
rosterAndOrgGrant = case (rosterGate, orgClaim) of
  (Found g, Found k) => ReadGranted (RosterBound (MkNonEmpty g []) [MkClaimBinding (Authored "org") TyInt8 k [] ViaClaim] [])
  _ => NoRead

rosterAndV1Grant : (ReadGrant EmptyRoster)
rosterAndV1Grant = case rosterGate of
  Found g => ReadGranted (RosterBound (MkNonEmpty g []) [] [MkConstBinding (Authored "v") TyInt8 (LitInteger 1)])
  Missing => NoRead

||| Admitted (and every view-equal pair observed alike); refused with a channel this evaluator shows; or refused for a
||| channel only PostgreSQL's physical layout shows (ties broken by heap order: research/RED-TEAM/probes/access-ties.sql),
||| which this evaluator does not model.
data Expect = Admitted | RefusedWithChannel | RefusedByLayout

record Case where
  constructor MkCase
  name : String
  grant : (ReadGrant EmptyRoster)
  term : (SomeRel EmptyRoster)
  expect : Expect

top : {h : (Heading EmptyRoster)} -> Rel {r = EmptyRoster} [] [] h -> (SomeRel EmptyRoster)
top {h} r = MkSomeRel [] [] h r

-- The right side of a dependent join under Doc's left row (the left row's id at row 1 of the right region).
underLeft : List (Expr {r = EmptyRoster} [AccessTest.hDoc, AccessTest.hOne] TyBool) -> Rel {r = EmptyRoster} [] [AccessTest.hOne] AccessTest.hOne
underLeft sel = docOne [hOne] sel "id"

cases : List Case
cases =
  [ MkCase "bound read by key" tenantAll (top (docTwo [] [bound [], cmp CmpEq (col [hDoc] 0 "id") param] "id" "v")) Admitted
  , MkCase "bound read, claim on the left" tenantAll
      (top (docOne [] [cmp CmpEq claim (col [hDoc] 0 "org")] "v")) Admitted
  , MkCase "read without the binding" tenantAll (top (docTwo [] [cmp CmpEq (col [hDoc] 0 "id") param] "id" "v")) RefusedWithChannel
  , MkCase "a raising condition beside the binding" tenantAll
      (top (docOne [] [bound [], cmp CmpGt (divide (lit 1) (col [hDoc] 0 "id")) (lit 0)] "id")) RefusedWithChannel
  , MkCase "raising projection over bound rows" tenantAll
      (top (mkJoin hOne oneDoc [bound []] (ProjCons (divide (lit 1) (col [hDoc] 0 "id")) ProjNil) BagHead)) Admitted
  , MkCase "every row, every column" everyRow (top (docTwo [] [cmp CmpEq (col [hDoc] 0 "id") param] "id" "org")) Admitted
  , MkCase "count of the bound rows" tenantAll
      (top (mkGroupBy hOne (docOne [] [bound []] "id") (GroupAgg AggCount (lit 1) (CountRows CountInt8) GroupNil))) Admitted
  , MkCase "count of all rows" tenantAll
      (top (mkGroupBy hOne (docOne [] [] "id") (GroupAgg AggCount (lit 1) (CountRows CountInt8) GroupNil))) RefusedWithChannel
  , MkCase "semijoin, both sides bound" tenantAll
      (top (mkDJoin DSemi (docOne [] [bound []] "id")
              (underLeft [bound [hOne], cmp CmpNe (col [hDoc, hOne] 0 "id") (col [hDoc, hOne] 1 "x")]) SemiOut)) Admitted
  , MkCase "semijoin, right side bound via left org" tenantAll
      (top (mkDJoin DSemi (docOne [] [bound []] "org")
              (underLeft [cmp CmpEq (col [hDoc, hOne] 0 "org") (col [hDoc, hOne] 1 "x")]) SemiOut)) Admitted
  , MkCase "antijoin, right side bound via left org" tenantAll
      (top (mkDJoin DAnti (docOne [] [bound []] "org")
              (underLeft [cmp CmpEq (col [hDoc, hOne] 0 "org") (col [hDoc, hOne] 1 "x"), cmp CmpEq (col [hDoc, hOne] 0 "v") (lit 1)]) AntiOut)) Admitted
  , MkCase "semijoin, right side unbound" tenantAll
      (top (mkDJoin DSemi (docOne [] [bound []] "id")
              (underLeft [cmp CmpNe (col [hDoc, hOne] 0 "id") (col [hDoc, hOne] 1 "x")]) SemiOut)) RefusedWithChannel
  , MkCase "antijoin, right side unbound" tenantAll
      (top (mkDJoin DAnti (docOne [] [bound []] "id")
              (underLeft [cmp CmpEq (col [hDoc, hOne] 0 "id") (col [hDoc, hOne] 1 "x"), cmp CmpEq (col [hDoc, hOne] 0 "v") (lit 1)]) AntiOut)) RefusedWithChannel
  , MkCase "antijoin, left unbound" tenantAll
      (top (mkDJoin DAnti (docOne [] [] "id")
              (underLeft [bound [hOne], cmp CmpEq (col [hDoc, hOne] 0 "id") (col [hDoc, hOne] 1 "x")]) AntiOut)) RefusedWithChannel
  , MkCase "union of bound arms" tenantAll
      (top (mkFacetUnion (docOne [] [bound [], cmp CmpEq (col [hDoc] 0 "v") (lit 0)] "id") (docOne [] [bound [], cmp CmpEq (col [hDoc] 0 "id") param] "id") [])) Admitted
  , MkCase "ordered by every column, one row kept" tenantAll
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) [MkOrderKey (col [hTwo] 0 "y") Asc])
              (LimitTo (lit 1))))) Admitted
  , MkCase "ordered by one column of two, one row kept" tenantAll
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "y") Asc) []) (LimitTo (lit 1))))) RefusedByLayout
  , MkCase "nearest first" tenantAll
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (NearestFirst (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) [MkOrderKey (col [hTwo] 0 "y") Asc]) (lit 1)))) RefusedByLayout
  , MkCase "union with an unbound arm" tenantAll
      (top (mkFacetUnion (docOne [] [bound []] "id") (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id") [])) RefusedWithChannel
  , MkCase "const-bound read (v = 1)" constV1Grant
      (top (docTwo [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1), cmp CmpEq (col [hDoc] 0 "id") param] "id" "org")) Admitted
  , MkCase "const-bound read, literal on the left (1 = v)" constV1Grant
      (top (docOne [] [cmp CmpEq (lit 1) (col [hDoc] 0 "v")] "id")) Admitted
  , MkCase "const-bound read without binding" constV1Grant
      (top (docTwo [] [cmp CmpEq (col [hDoc] 0 "id") param] "id" "org")) RefusedWithChannel
  , MkCase "const-bound read with wrong literal (v = 0)" constV1Grant
      (top (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 0)] "id")) RefusedWithChannel
  , MkCase "const-bound raising condition beside v = 1" constV1Grant
      (top (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1), cmp CmpGt (divide (lit 1) (col [hDoc] 0 "id")) (lit 0)] "id")) RefusedWithChannel
  , MkCase "const-bound raising projection over v = 1" constV1Grant
      (top (mkJoin hOne oneDoc [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] (ProjCons (divide (lit 1) (col [hDoc] 0 "id")) ProjNil) BagHead)) Admitted
  , MkCase "const-bound undecided order" constV1Grant
      (top (mkOrderLimit (docTwo [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id" "org")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "y") Asc) []) (LimitTo (lit 1))))) RefusedByLayout
  , MkCase "const-bound decided order" constV1Grant
      (top (mkOrderLimit (docTwo [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id" "org")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) [MkOrderKey (col [hTwo] 0 "y") Asc]) (LimitTo (lit 1))))) Admitted
  , MkCase "const-bound semijoin, right bound via left v" constV1Grant
      (top (mkDJoin DSemi (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "v")
              (underLeft [cmp CmpEq (col [hDoc, hOne] 0 "v") (col [hDoc, hOne] 1 "x")]) SemiOut)) Admitted
  , MkCase "const-bound union with unbound arm" constV1Grant
      (top (mkFacetUnion (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id") (docOne [] [cmp CmpEq (col [hDoc] 0 "id") param] "id") [])) RefusedWithChannel
  , MkCase "claim+const-bound read (both stated)" tenantAndV1Grant
      (top (docOne [] [bound [], cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id")) Admitted
  , MkCase "claim+const-bound read missing const" tenantAndV1Grant
      (top (docOne [] [bound []] "id")) RefusedWithChannel
  , MkCase "claim+const-bound read missing claim" tenantAndV1Grant
      (top (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id")) RefusedWithChannel
  , MkCase "claim+const-bound read wrong const (v = 0)" tenantAndV1Grant
      (top (docOne [] [bound [], cmp CmpEq (col [hDoc] 0 "v") (lit 0)] "id")) RefusedWithChannel
  -- Item 33: the model evaluates a `Let` as PostgreSQL does a `MATERIALIZED` CTE, its bound in full before any
  -- reader's filter. A pure bound a reader pins and a raising bound that pins itself show no channel; both are
  -- admitted. An unpinned raising bound (whether completely unpinned or pinned only by a constant on another column)
  -- leaks hidden rows through the error channel even when the reader pins `org = C.org`.
  , MkCase "materialized let: unpinned raising projection, caller pins claim" tenantAll
      (top (mkLet
        (mkJoin hDoc oneDoc []
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "org") (ProjCons (divide (lit 1) (col [hDoc] 0 "v")) ProjNil)))
          SetHead)
        (mkJoin hTwo (AtomsSnoc AtomsNil (AtomLet hDoc (MkLetIx Z Refl))) [bound []]
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "v") ProjNil))
          SetHead))) RefusedWithChannel
  , MkCase "materialized let: const-bounded raising projection, caller pins claim" tenantAll
      (top (mkLet
        (mkJoin hDoc oneDoc [cmp CmpEq (col [hDoc] 0 "id") (lit 0)]
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "org") (ProjCons (divide (lit 1) (col [hDoc] 0 "v")) ProjNil)))
          SetHead)
        (mkJoin hTwo (AtomsSnoc AtomsNil (AtomLet hDoc (MkLetIx Z Refl))) [bound []]
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "v") ProjNil))
          SetHead))) RefusedWithChannel
  , MkCase "materialized let: unpinned pure projection, caller pins claim" tenantAll
      (top (mkLet
        (mkJoin hDoc oneDoc []
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "org") (ProjCons (col [hDoc] 0 "v") ProjNil)))
          SetHead)
        (mkJoin hTwo (AtomsSnoc AtomsNil (AtomLet hDoc (MkLetIx Z Refl))) [bound []]
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "v") ProjNil))
          SetHead))) Admitted
  , MkCase "materialized let: self-pinned raising projection" tenantAll
      (top (mkLet
        (mkJoin hDoc oneDoc [bound []]
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "org") (ProjCons (divide (lit 1) (col [hDoc] 0 "v")) ProjNil)))
          SetHead)
        (mkJoin hTwo (AtomsSnoc AtomsNil (AtomLet hDoc (MkLetIx Z Refl))) []
          (ProjCons (col [hDoc] 0 "id") (ProjCons (col [hDoc] 0 "v") ProjNil))
          SetHead))) Admitted
  , MkCase "roster gate-only raising condition" rosterGateOnly
      (top (docOne [] [cmp CmpGt (divide (lit 1) (col [hDoc] 0 "id")) (lit 0)] "id")) Admitted
  , MkCase "roster gate-only undecided order" rosterGateOnly
      (top (mkOrderLimit (docTwo [] [] "id" "v")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "y") Asc) []) (LimitTo (lit 1))))) Admitted
  , MkCase "roster gate-only nearest first" rosterGateOnly
      (top (mkOrderLimit (docTwo [] [] "id" "v")
              (NearestFirst (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) [MkOrderKey (col [hTwo] 0 "y") Asc]) (lit 1)))) Admitted
  , MkCase "roster+claim raising condition beside org = claim" rosterAndOrgGrant
      (top (docOne [] [bound [], cmp CmpGt (divide (lit 1) (col [hDoc] 0 "id")) (lit 0)] "id")) RefusedWithChannel
  , MkCase "roster+claim undecided order beside org = claim" rosterAndOrgGrant
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "y") Asc) []) (LimitTo (lit 1))))) RefusedByLayout
  , MkCase "roster+const raising condition beside v = 1" rosterAndV1Grant
      (top (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1), cmp CmpGt (divide (lit 1) (col [hDoc] 0 "id")) (lit 0)] "id")) RefusedWithChannel
  , MkCase "roster+const undecided order beside v = 1" rosterAndV1Grant
      (top (mkOrderLimit (docTwo [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id" "org")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "y") Asc) []) (LimitTo (lit 1))))) RefusedByLayout
  , MkCase "grouped read ordered by grouping key" tenantAll
      (top (mkOrderLimit
              (mkGroupBy hTwo (docOne [] [bound []] "v")
                (GroupKey (col [hOne] 0 "x") (GroupAgg AggCount (lit 1) (CountRows CountInt8) GroupNil)))
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) []) (LimitTo (lit 1))))) Admitted
  , MkCase "grouped read ordered by aggregate alone" tenantAll
      (top (mkOrderLimit
              (mkGroupBy hTwo (docOne [] [bound []] "v")
                (GroupKey (col [hOne] 0 "x") (GroupAgg AggCount (lit 1) (CountRows CountInt8) GroupNil)))
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "y") Asc) []) (LimitTo (lit 1))))) RefusedByLayout
  , MkCase "keyed read ordered by PK id beside org = claim" tenantAll
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) []) (LimitTo (lit 1))))) Admitted
  ]

------------------------------------------------------------------------------------------------------------------------
-- The check
------------------------------------------------------------------------------------------------------------------------

site : Site
site = MkSite (MkDeclPath DeclPrincipal (qual "P")) (MkDeclPath DeclQuery (qual "q")) []

admittedIn : TermJudged -> Case -> Bool
admittedIn mode c = case readingWithMode mode site (refinementEqOf EmptyRoster) (\q => if q == qual "Doc" then c.grant else NoRead) [c.term] of
  Done _ => True
  _ => False

admitted : Case -> Bool
admitted = admittedIn AsEmitted

-- The two raising materialized-let cases that must be refused `GZ0701` (`InRaisingBound`) under `AsEmitted` and
-- admitted under `BeforeOpt` (pre-Opt admission before `Opt.GroupPush` pushes reader pins into unbound lets).
letModeSplitFailures : List String
letModeSplitFailures =
  (if length raisingLetCases == 2 then [] else ["expected 2 raising materialized let cases, found " ++ show (length raisingLetCases)])
  ++ concatMap checkOne raisingLetCases
  where
    raisingLetCases : List Case
    raisingLetCases = filter (\c => isInfixOf "materialized let:" c.name && isInfixOf "caller pins claim" c.name && not (isInfixOf "pure" c.name)) cases
    checkOne : Case -> List String
    checkOne c =
      let grant = \q => if q == qual "Doc" then c.grant else NoRead
          beforeErr = case readingWithMode BeforeOpt site (refinementEqOf EmptyRoster) grant [c.term] of
            Done _ => []
            _ => [c.name ++ ": expected admitted under BeforeOpt"]
          emittedErr = case readingWithMode AsEmitted site (refinementEqOf EmptyRoster) grant [c.term] of
            Refused (MkNonEmpty r _) =>
              (if refusalCode r == "GZ0701" then [] else [c.name ++ ": expected GZ0701 under AsEmitted, got " ++ refusalCode r])
              ++ (case r.kind of
                    AccessRefused _ _ (ReadOutsideView _ (MissingConditions InRaisingBound _) _) => []
                    _ => [c.name ++ ": expected ReadOutsideView MissingConditions InRaisingBound under AsEmitted"])
            Done _ => [c.name ++ ": unexpectedly admitted under AsEmitted"]
            Internal _ => [c.name ++ ": internal error under AsEmitted"] in
      beforeErr ++ emittedErr

-- The two safe materialized-let cases (pure bound pinned by caller, self-pinned raising bound) stay admitted under both
-- `BeforeOpt` and `AsEmitted`.
letSafeBothModesFailures : List String
letSafeBothModesFailures =
  (if length safeLetCases == 2 then [] else ["expected 2 safe materialized let cases, found " ++ show (length safeLetCases)])
  ++ concatMap checkOne safeLetCases
  where
    safeLetCases : List Case
    safeLetCases = filter (\c => isInfixOf "materialized let:" c.name && (isInfixOf "pure" c.name || isInfixOf "self-pinned" c.name)) cases
    checkOne : Case -> List String
    checkOne c =
      (if admittedIn BeforeOpt c then [] else [c.name ++ ": expected admitted under BeforeOpt"])
      ++ (if admittedIn AsEmitted c then [] else [c.name ++ ": expected admitted under AsEmitted"])

observe : (SomeRel EmptyRoster) -> List Row -> Integer -> Obs
observe (MkSomeRel [] [] _ r) db p = evalRel (MkEnv db p) [] [] r
observe _ _ _ = failsOnly

-- A pair of databases with equal views and different observations, if any.
leak : Case -> Lookup String
leak c = firstFound one [(a, b, p) | a <- databases, b <- databases, p <- [0, 1]]
  where
    one : (List Row, List Row, Integer) -> Lookup String
    one (a, b, p) =
      if viewOf c.grant a == viewOf c.grant b && not (observe c.term a p == observe c.term b p)
        then Found ("D1 " ++ show a ++ " D2 " ++ show b ++ " p " ++ show p) else Missing

verdict : Case -> List String
verdict c = case (c.expect, admitted c, leak c) of
  (Admitted, True, Missing) => []
  (Admitted, True, Found w) => ["UNSOUND: " ++ c.name ++ " admitted, yet " ++ w]
  (Admitted, False, _) => ["refused, expected admitted: " ++ c.name]
  (RefusedWithChannel, False, Found _) => []
  (RefusedWithChannel, False, Missing) => ["control without a channel (the evaluator sees no leak): " ++ c.name]
  (RefusedWithChannel, True, Found w) => ["UNSOUND: " ++ c.name ++ " admitted, yet " ++ w]
  (RefusedWithChannel, True, Missing) => ["admitted, expected refused: " ++ c.name]
  (RefusedByLayout, False, _) => []
  (RefusedByLayout, True, _) => ["admitted, expected refused (ties broken by layout): " ++ c.name]

-- Lock keys of claims: two claims that share a field name (Org.id, Team.id) are two keys; one claim is one key.
claimKeyFailures : List String
claimKeyFailures = case (claimOf "Org" "id", claimOf "Team" "id", claimOf "Org" "id") of
  (Found org, Found team, Found org2) =>
    (if the (KeyTerm SpellText) (claimKey org) == claimKey team then ["Org.id and Team.id lock one key"] else [])
    ++ (if the (KeyTerm SpellText) (claimKey org) == claimKey org2 then [] else ["one claim locks two keys"])
  _ => ["the fixture's claims are no specs"]

-- PGL-01 #04: PutSite calls insertReads, so a put into a child table with a FK requires a Read policy on the parent
-- (else refused GZ0702) and derives WriterRole SELECT privilege on the parent's referenced columns.
putFkWithParent : String
putFkWithParent = "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"disclosed\",\"name\":\"childParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"pid\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"G\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"writer\",\"relation\":\"Parent\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"putChild\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pid\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"G\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"putChild\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"pid\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"pid\"}},\"name\":\"pid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"put\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

putFkWithoutParent : String
putFkWithoutParent = "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"disclosed\",\"name\":\"childParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"pid\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"G\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"putChild\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pid\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"G\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"putChild\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"pid\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"pid\"}},\"name\":\"pid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"put\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

putInsertReadsFailures : (0 pg : Pg19Assumed) -> List String
putInsertReadsFailures pg =
  let checkWith = case decodeInputBytes (bytesFromUtf8 putFkWithParent) of
        NotDecoded _ => ["putFkWithParent failed to decode"]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Done cp => case proveAccess cp (storagePlanOf ls) ls of
                Done ap =>
                  let writerPath = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName "T") (userNameLit "writer"))
                      parentQ = MkQualName (MkSchemaName "T") (userNameLit "Parent")
                      privs = privilegesOf (proofPrivileges ap) writerPath in
                  case findFirst (\(q, _) => q == parentQ) privs of
                    Found (_, pv) =>
                      if any (\a => attrNameText a == "id") pv.writerReads then []
                      else ["PutSite did not derive WriterRole SELECT on Parent.id"]
                    Missing => ["PutSite omitted Parent from writer privileges"]
                Refused _ => ["putFkWithParent unexpectedly refused access"]
                Internal _ => ["putFkWithParent internal error in proveAccess"]
              _ => ["putFkWithParent failed entailConstraints"]
          _ => ["putFkWithParent failed checkInstallation"]
      checkWithout = case decodeInputBytes (bytesFromUtf8 putFkWithoutParent) of
        NotDecoded _ => ["putFkWithoutParent failed to decode"]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Done cp => case proveAccess cp (storagePlanOf ls) ls of
                Refused rs =>
                  if any (\r => refusalCode r == "GZ0702") (neToList rs) then []
                  else ["putFkWithoutParent refused without GZ0702"]
                Done _ => ["PutSite bypassed parent Read policy check (expected GZ0702)"]
                Internal _ => ["putFkWithoutParent internal error in proveAccess"]
              _ => ["putFkWithoutParent failed entailConstraints"]
          _ => ["putFkWithoutParent failed checkInstallation"] in
  checkWith ++ checkWithout

-- PGL-01 #05: SetWise inclusions must enforce GZ0707 (ExistenceChannel) on both child writes (InclusionOut) and
-- parent deletes/updates (InclusionIn), transferring claim pins across (AsValue, AsValue) pairs; and
-- ConflictSelectUnsafe SelectDisclosed advises widening the Read policy (not declaring disclosure).
setWiseDesc : String -> String -> String -> String -> String
setWiseDesc disclosure policiesJson updatesJson changesJson =
  "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"org\",\"type\":{\"kind\":\"int4\"}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[{\"disclosure\":\"" ++ disclosure ++ "\",\"name\":\"childParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"org\",\"kind\":\"attribute\"},{\"attribute\":\"pid\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"org\",\"kind\":\"attribute\"},{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"org\",\"type\":{\"kind\":\"int4\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"G\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[" ++ policiesJson ++ "],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[" ++ updatesJson ++ "]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pid\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"G\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"G\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ changesJson ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

setWiseErrorChannelFailures : (0 pg : Pg19Assumed) -> List String
setWiseErrorChannelFailures pg =
  let orgPred = "{\"kind\":\"where\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"attribute\":\"org\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}}"
      childAll = "{\"principal\":\"writer\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}}"
      parentAll = "{\"principal\":\"writer\",\"relation\":\"Parent\",\"rows\":{\"kind\":\"all\"}}"
      parentScoped = "{\"principal\":\"writer\",\"relation\":\"Parent\",\"rows\":" ++ orgPred ++ "}"
      childScoped = "{\"principal\":\"writer\",\"relation\":\"Child\",\"rows\":" ++ orgPred ++ "}"
      insertChildUnpinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addChild\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"org\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"pid\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"org\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"pid\"}},\"name\":\"pid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]}"
      insertChildPinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addChild\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"pid\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"pid\"}},\"name\":\"pid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]}"
      deleteParentUnpinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"dropParent\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"org\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"org\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"delete\",\"target\":{\"kind\":\"relation\",\"name\":\"Parent\"}}],\"lets\":[]}]}"
      checkAccess : String -> String -> (Outcome () -> List String) -> List String
      checkAccess label desc f = case decodeInputBytes (bytesFromUtf8 desc) of
        NotDecoded (MkUnreadable _ _ msg) => [label ++ " failed to decode: " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Done cp => f (mapOutcome (\_ => ()) (proveAccess cp (storagePlanOf ls) ls))
              _ => [label ++ " failed entailConstraints"]
          _ => [label ++ " failed checkInstallation"]
      expectGz0707 : String -> Outcome () -> List String
      expectGz0707 label (Refused rs) =
        if any (\r => refusalCode r == "GZ0707") (neToList rs) then []
        else [label ++ ": expected GZ0707, got " ++ joinBy "," (map refusalCode (neToList rs))]
      expectGz0707 label (Done ()) = [label ++ ": unexpectedly admitted (expected GZ0707)"]
      expectGz0707 label (Internal _) = [label ++ ": internal error"]
      expectAdmitted : String -> Outcome () -> List String
      expectAdmitted _ (Done ()) = []
      expectAdmitted label (Refused rs) = [label ++ ": unexpectedly refused " ++ joinBy "," (map refusalCode (neToList rs))]
      expectAdmitted label (Internal _) = [label ++ ": internal error"]
      formatMsg = renderDoc (refusalMessage (MkRefusal (InDescription []) (AccessRefused (MkDeclPath DeclPrincipal (qual "writer")) (MkDeclPath DeclUpdateProgram (qual "w")) (ConflictSelectUnsafe (MkDeclPath DeclConstraint (qual "k")) SelectDisclosed))))
      formatCheck : List String
      formatCheck =
        if isInfixOf "widen the Read policy" formatMsg && not (isInfixOf "declare the disclosure" formatMsg)
          then []
          else ["ConflictSelectUnsafe SelectDisclosed gave wrong advice: " ++ formatMsg] in
  -- 1. Hidden SetWise InclusionOut: writer inserts unpinned Child into claim-scoped Parent -> GZ0707
  checkAccess "SetWise hidden InclusionOut unpinned"
    (setWiseDesc "hidden" (childAll ++ "," ++ parentScoped) "\"addChild\"" insertChildUnpinned)
    (expectGz0707 "SetWise hidden InclusionOut unpinned")
  -- 2. Disclosed SetWise InclusionOut: same write with disclosed constraint -> admitted
  ++ checkAccess "SetWise disclosed InclusionOut"
    (setWiseDesc "disclosed" (childAll ++ "," ++ parentScoped) "\"addChild\"" insertChildUnpinned)
    (expectAdmitted "SetWise disclosed InclusionOut")
  -- 3. Hidden SetWise InclusionOut pinned across (AsValue, AsValue) -> admitted
  ++ checkAccess "SetWise hidden InclusionOut claim-pinned"
    (setWiseDesc "hidden" (childScoped ++ "," ++ parentScoped) "\"addChild\"" insertChildPinned)
    (expectAdmitted "SetWise hidden InclusionOut claim-pinned")
  -- 4. Hidden SetWise InclusionIn: writer deletes unpinned Parent while Child is claim-scoped -> GZ0707
  ++ checkAccess "SetWise hidden InclusionIn unpinned delete"
    (setWiseDesc "hidden" (childScoped ++ "," ++ parentAll) "\"dropParent\"" deleteParentUnpinned)
    (expectGz0707 "SetWise hidden InclusionIn unpinned delete")
  ++ formatCheck

-- Regression suite for access prover fixes 1-4:
-- 1. Claim propagation across antijoin (`DJoin DAnti` + `Let`), `OrderLimit`, `GroupBy`, stratum `Let`, and proved `RowsAdded`.
-- 2. Nested plan parent-row claim propagation into child queries (`NestedPlan`).
-- 3. Scoped non-stored derived relations (`ThroughBodyScoped`), including negative controls for projected-away and leaky bodies.
-- 4. Leakproofness of total non-raising sum/range/least/greatest terms vs refusal of raising `int8` arithmetic.
accessProverRegressions : (0 pg : Pg19Assumed) -> List String
accessProverRegressions pg =
  let checkAccess : String -> String -> (Outcome () -> List String) -> List String
      checkAccess label desc f = case decodeInputBytes (bytesFromUtf8 desc) of
        NotDecoded (MkUnreadable _ _ msg) => [label ++ " failed to decode: " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Done cp => f (mapOutcome (\_ => ()) (proveAccess cp (storagePlanOf ls) ls))
              Refused rs => [label ++ " failed entailConstraints: " ++ joinBy "," (map refusalCode (neToList rs))]
              Internal _ => [label ++ " internal error in entailConstraints"]
          Refused rs => [label ++ " failed checkInstallation: " ++ joinBy "," (map refusalCode (neToList rs))]
          Internal _ => [label ++ " internal error in checkInstallation"]
      expectAdmitted : String -> Outcome () -> List String
      expectAdmitted _ (Done ()) = []
      expectAdmitted label (Refused rs) = [label ++ ": unexpectedly refused " ++ joinBy "; " (map (\r => refusalCode r ++ " (" ++ renderDoc (refusalMessage r) ++ ")") (neToList rs))]
      expectAdmitted label (Internal _) = [label ++ ": internal error"]
      expectCodes : String -> List String -> Outcome () -> List String
      expectCodes label want (Refused rs) =
        let got = map refusalCode (neToList rs)
            missing = filter (\c => not (elem c got)) want in
        if null missing then []
        else [label ++ ": expected " ++ joinBy "," want ++ ", got " ++ joinBy "," got]
      expectCodes label want (Done ()) = [label ++ ": unexpectedly admitted (expected " ++ joinBy "," want ++ ")"]
      expectCodes label _ (Internal _) = [label ++ ": internal error"]
      expectRaising : String -> Outcome () -> List String
      expectRaising label (Refused rs) =
        let hasRaising = any (\r => refusalCode r == "GZ0090" && isInfixOf "a term that can raise an error" (renderDoc (refusalMessage r))) (neToList rs) in
        if hasRaising then []
        else [label ++ ": expected GZ0090 RaisingTermOverHiddenRow, got " ++ joinBy "; " (map (\r => refusalCode r ++ " (" ++ renderDoc (refusalMessage r) ++ ")") (neToList rs))]
      expectRaising label (Done ()) = [label ++ ": unexpectedly admitted (expected GZ0090 RaisingTermOverHiddenRow)"]
      expectRaising label (Internal _) = [label ++ ": internal error"]

      -- Helper schema over claim `Sess(org : int4)` and claim-bound `Doc(org, id)` / `Note(org, id)` (insert-only).
      orgPred = "{\"kind\":\"where\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"attribute\":\"org\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}}"
      schemaWith : String -> String -> String -> String -> String -> String -> String -> String -> String -> String -> String
      schemaWith enumsJson refsJson sumsJson relsJson polsJson scopesJson readNames queriesJson updateNames updatesJson =
        "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"org\",\"type\":{\"kind\":\"int4\"}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[],\"endpoints\":[],\"enumerations\":[" ++ enumsJson ++ "],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"actor\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[" ++ polsJson ++ "],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[],\"name\":\"actor\",\"opens\":[],\"reads\":[" ++ readNames ++ "],\"releases\":[],\"requests\":[],\"scopes\":[" ++ scopesJson ++ "],\"updates\":[" ++ updateNames ++ "]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[" ++ queriesJson ++ "],\"refinements\":[" ++ refsJson ++ "],\"relations\":[" ++ relsJson ++ "],\"snapshots\":[],\"sums\":[" ++ sumsJson ++ "],\"updatePrograms\":[" ++ updatesJson ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      docRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Doc\"}"
      noteRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Note\"}"
      docScoped = "{\"principal\":\"actor\",\"relation\":\"Doc\",\"rows\":" ++ orgPred ++ "}"
      noteScoped = "{\"principal\":\"actor\",\"relation\":\"Note\",\"rows\":" ++ orgPred ++ "}"

      -- 1a. auth.bind pattern: insert into claim-bound Doc with antijoin(Doc, { org, id })
      insertAntiPinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addDoc\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"lets\":[]}]}"
      insertAntiUnpinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addDoc\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"org\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"org\"}},\"name\":\"org\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"lets\":[]}]}"

      -- 1b. OrderLimit + GroupBy + stratum Let preserving claim pin
      insertOrderLimitPinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"copyOne\",\"outcome\":[],\"params\":[],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"org\",\"direction\":\"asc\"},{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Note\"}}],\"lets\":[]}]}"
      insertQueryLetPinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"copyQueryLet\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[{\"name\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"kind\":\"query\",\"name\":\"pinnedRow\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"lets\":[]}]}"
      pinnedRowQuery =
        "{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"pinnedRow\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      stratumLetReadBack =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"readViaLet\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"let\",\"name\":\"pinned\"}},{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Note\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"back\"}],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"lets\":[{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"pinned\"}]}]}"
      countDocRel = "{\"definition\":{\"attributes\":[{\"name\":\"n\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"DocCount\"}"
      countDocScoped = "{\"principal\":\"actor\",\"relation\":\"DocCount\",\"rows\":" ++ orgPred ++ "}"
      insertGroupPinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"tallyDocs\",\"outcome\":[],\"params\":[],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"count\"},\"name\":\"n\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"DocCount\"}}],\"lets\":[]}]}"

      -- 1c. RowsAdded: read-back joins added(Doc) with claim-bound Note on org (without restating Sess.org)
      writeAddedOk =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addAndRead\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"added\",\"relation\":\"Doc\"}},{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Note\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"back\"}],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"lets\":[]}]}"
      writeAddedUnpinned =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addAndLeak\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"added\",\"relation\":\"Doc\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Note\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"back\"}],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}},\"name\":\"org\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"lets\":[]}]}"

      -- 2. NestedPlan: parent pins org and child joins Note on outer.org (vs unpinned child)
      nestedOk =
        "{\"body\":{\"cardinality\":\"many\",\"child\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"kind\":\"outer\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Note\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"nest\",\"name\":\"notes\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"docNotes\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      nestedUnpinned =
        "{\"body\":{\"cardinality\":\"many\",\"child\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"attribute\":\"id\",\"kind\":\"outer\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Note\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"nest\",\"name\":\"notes\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"docNotes\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"

      -- 3. Scoped non-stored derived relations under a scope over refinement `OrgId`
      scopedSchema : String -> String -> String
      scopedSchema derivedRelJson queryJson =
        "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"org\",\"type\":{\"kind\":\"refinement\",\"name\":\"OrgId\"}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"actor\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[],\"name\":\"actor\",\"opens\":[],\"reads\":[\"q\"],\"releases\":[],\"requests\":[],\"scopes\":[{\"attribute\":\"org\",\"claims\":\"Sess\",\"refinement\":\"OrgId\",\"through\":{\"kind\":\"claim\"}}],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[" ++ queryJson ++ "],\"refinements\":[{\"base\":{\"kind\":\"int4\"},\"check\":{\"kind\":\"none\"},\"name\":\"OrgId\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"refinement\",\"name\":\"OrgId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"ClosedDoc\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"refinement\",\"name\":\"OrgId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Doc\"}," ++ derivedRelJson ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      openDocDerived =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"org\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"ClosedDoc\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"org\",\"type\":{\"kind\":\"refinement\",\"name\":\"OrgId\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"OpenDoc\"}"
      hiddenOrgDerived =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"OpenDoc\"}"
      leakyDerived =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"ClosedDoc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"org\",\"type\":{\"kind\":\"refinement\",\"name\":\"OrgId\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"OpenDoc\"}"
      readOpenPinned =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"OpenDoc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      readOpenUnpinned =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"OpenDoc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"

      -- 4. Decision 1a: interval-proved totality in selection + surviving-row projections + raising-column propagation
      tagEnum = "{\"name\":\"StateTag\",\"values\":{\"kind\":\"unordered\",\"values\":[\"ok\"]}}"
      stateSum = "{\"arms\":[{\"attributes\":[{\"name\":\"v\",\"type\":{\"kind\":\"int8\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"ok\"}],\"name\":\"State\",\"tags\":\"StateTag\"}"
      spanRel = "{\"definition\":{\"attributes\":[{\"name\":\"during\",\"type\":{\"endpoint\":{\"kind\":\"int8\"},\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Span\"}"
      spanScoped = "{\"principal\":\"actor\",\"relation\":\"Span\",\"rows\":" ++ orgPred ++ "}"
      momentRef = "{\"base\":{\"kind\":\"int8\"},\"check\":{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"253402300800000000\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}},\"name\":\"Moment\"}"
      microsRef = "{\"base\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}},\"check\":{\"kind\":\"none\"},\"name\":\"Micros\"}"
      clockRefs = momentRef ++ "," ++ microsRef
      beatRel = "{\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":{\"kind\":\"refinement\",\"name\":\"Moment\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"end\",\"type\":{\"kind\":\"refinement\",\"name\":\"Moment\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"raw\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"total\",\"type\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"integral\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"at\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Beat\"}"
      beatScoped = "{\"principal\":\"actor\",\"relation\":\"Beat\",\"rows\":" ++ orgPred ++ "}"
      queryPureOps =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"attributes\":[{\"name\":\"v\",\"value\":{\"args\":[{\"args\":[{\"atom\":0,\"attribute\":\"during\",\"kind\":\"attribute\"}],\"fn\":\"lower\",\"kind\":\"compute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"least\",\"kind\":\"compute\"}}],\"kind\":\"sumMake\",\"sum\":\"State\",\"tag\":\"ok\"}},\"name\":\"st\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Positive: Moment + 3_000_000 in selection on claim-bound table
      queryMomentAddInSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Beat\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"}},\"name\":\"at\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"args\":[{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"},{\"kind\":\"literal\",\"value\":{\"integer\":\"3000000\",\"kind\":\"integer\"}}],\"fn\":\"add\",\"kind\":\"compute\"},\"op\":\"gt\",\"right\":{\"arg\":{\"atom\":0,\"attribute\":\"end\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Positive: guarded cast(Moment, raw) inside cond in selection and projection (FnAsRefinement)
      guardedMomentExpr =
        "{\"kind\":\"cond\",\"pred\":{\"arg\":{\"atom\":0,\"attribute\":\"raw\",\"kind\":\"attribute\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"253402300800000000\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}},\"whenFalse\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"},\"whenTrue\":{\"arg\":{\"atom\":0,\"attribute\":\"raw\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"refinement\",\"name\":\"Moment\"}}}"
      queryGuardedMoment =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Beat\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":" ++ guardedMomentExpr ++ "},\"name\":\"lo\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"arg\":" ++ guardedMomentExpr ++ ",\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}},\"op\":\"lt\",\"right\":{\"arg\":{\"atom\":0,\"attribute\":\"end\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Positive: guarded asMicros on NumericIntegral in projection and in selection
      asMicrosExpr =
        "{\"kind\":\"cond\",\"pred\":{\"arg\":{\"atom\":0,\"attribute\":\"total\",\"kind\":\"attribute\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"10000000000000000000\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"-10000000000000000000\",\"kind\":\"integer\"}}},\"whenFalse\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"0\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"}}},\"whenTrue\":{\"arg\":{\"arg\":{\"atom\":0,\"attribute\":\"total\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}}},\"kind\":\"cast\",\"to\":{\"kind\":\"refinement\",\"name\":\"Micros\"}}}"
      queryAsMicrosProj =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Beat\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":" ++ asMicrosExpr ++ "},\"name\":\"m\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      queryAsMicrosSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Beat\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"}},\"name\":\"at\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"arg\":" ++ asMicrosExpr ++ ",\"kind\":\"cast\",\"to\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}}},\"op\":\"ge\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"0\",\"type\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}}}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Positive: rangeOf(at, end) in projection guarded by at < end in selection
      queryRangeOfProj =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Beat\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"end\",\"kind\":\"attribute\"}],\"fn\":\"rangeOf\",\"kind\":\"compute\"}},\"name\":\"during\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"arg\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}},\"op\":\"lt\",\"right\":{\"arg\":{\"atom\":0,\"attribute\":\"end\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Positive: hex(sha256) and hex(bytea) in selection on claim-bound relation (leakproof)
      blobRel = "{\"definition\":{\"attributes\":[{\"name\":\"digest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"raw\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"content\":{\"kind\":\"opaque\"},\"kind\":\"bytea\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"digest\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Blob\"}"
      blobScoped = "{\"principal\":\"actor\",\"relation\":\"Blob\",\"rows\":" ++ orgPred ++ "}"
      queryHexInSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Blob\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"digest\",\"kind\":\"attribute\"}},\"name\":\"digest\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"args\":[{\"atom\":0,\"attribute\":\"digest\",\"kind\":\"attribute\"}],\"fn\":\"hex\",\"kind\":\"compute\"},\"op\":\"eq\",\"right\":{\"args\":[{\"atom\":0,\"attribute\":\"raw\",\"kind\":\"attribute\"}],\"fn\":\"hex\",\"kind\":\"compute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Positive: raising int8 add ONLY in root projection (surviving rows only)
      queryRaisingProjOnly =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"add\",\"kind\":\"compute\"}},\"name\":\"doubled\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Positive: GroupBy with raising aggregate ONLY in root projection (ordered by every output column)
      queryRaisingAggOnly =
        "{\"body\":{\"by\":[{\"attribute\":\"org\",\"direction\":\"asc\"},{\"attribute\":\"total\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"arg\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}],\"fn\":\"add\",\"kind\":\"compute\"},\"fn\":\"sum\",\"kind\":\"aggregate\"},\"name\":\"total\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Negative: 1 / id > 0 in selection on claim-bound relation
      queryDivInSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"div\",\"kind\":\"compute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Negative: unguarded int8 + int8 > 0 in selection on claim-bound relation
      queryAddInSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"add\",\"kind\":\"compute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Negative: Let projecting raising column subsequently read in outer selection
      helperBumpedSpan =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}],\"fn\":\"add\",\"kind\":\"compute\"}},\"name\":\"bumped\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"bumpedSpan\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      queryReadsRaisingLetInSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"bumpedSpan\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"bumped\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Negative: unguarded cast(Moment, raw) in selection
      queryUnguardedMomentInSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Beat\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"}},\"name\":\"at\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"arg\":{\"arg\":{\"atom\":0,\"attribute\":\"raw\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"refinement\",\"name\":\"Moment\"}},\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Negative: GroupBy with raising aggregate bound in Let and read in outer selection
      helperAggSpan =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"arg\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}],\"fn\":\"add\",\"kind\":\"compute\"},\"fn\":\"sum\",\"kind\":\"aggregate\"},\"name\":\"total\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"aggSpan\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      queryReadsRaisingAggInSel =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"aggSpan\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"total\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      -- Item 33: two-site caller over unpinned helper projecting raising `1 / id` with caller-side `org = Sess.org`:
      -- raise-safety gate refuses to hoist `unpinnedDivSpan`, so both arms unfold with `org = Sess.org` beside `1 / id`.
      helperUnpinnedDivSpan =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"k\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Span\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"div\",\"kind\":\"compute\"}},\"name\":\"inv\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"org\",\"kind\":\"attribute\"}},\"name\":\"org\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"unpinnedDivSpan\",\"params\":[{\"name\":\"k\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      queryTwoSiteUnpinnedDiv =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"i\"}},{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"bind\":[{\"name\":\"k\",\"value\":{\"kind\":\"param\",\"name\":\"k\"}}],\"kind\":\"query\",\"name\":\"unpinnedDivSpan\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"inv\",\"kind\":\"attribute\"}},\"name\":\"inv\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"j\"}},{\"attribute\":\"org\",\"value\":{\"attribute\":\"org\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"bind\":[{\"name\":\"k\",\"value\":{\"kind\":\"param\",\"name\":\"k\"}}],\"kind\":\"query\",\"name\":\"unpinnedDivSpan\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"inv\",\"kind\":\"attribute\"}},\"name\":\"inv\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[{\"name\":\"i\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"j\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"k\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      checkDerivedGrant : String -> String -> Bool -> List String
      checkDerivedGrant label desc wantScoped = case decodeInputBytes (bytesFromUtf8 desc) of
        NotDecoded (MkUnreadable _ _ msg) => [label ++ " failed to decode: " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci
                actorPath = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName "T") (userNameLit "actor"))
                openQ = MkQualName (MkSchemaName "T") (userNameLit "OpenDoc") in
            case buildViews ls (impliedByBase ls) of
              Done views => case viewsOf views actorPath of
                ViewsFound v => case (wantScoped, readGrant v openQ) of
                  (True, ReadGranted (ClaimBound _ _)) =>
                    case findFirst (\(p, _) => p == actorPath) (principalPolicies views) of
                      Found (_, pols) => case lookupAssoc openQ pols of
                        Found rp => case policyRows rp of
                          Missing => []
                          Found _ => [label ++ ": ThroughBodyScoped must emit no table policyRows"]
                        Missing => [label ++ ": OpenDoc missing from principalPolicies"]
                      Missing => [label ++ ": actor missing from principalPolicies"]
                  (True, _) => [label ++ ": expected ReadGranted (ClaimBound _) on OpenDoc"]
                  (False, NoRead) => []
                  (False, _) => [label ++ ": expected NoRead on leaky/projected-away OpenDoc"]
                NoViews => [label ++ ": missing views for actor"]
              Refused rs => [label ++ " buildViews refused: " ++ joinBy "," (map refusalCode (neToList rs))]
              Internal _ => [label ++ " internal error in buildViews"]
          Refused rs => [label ++ " failed checkInstallation: " ++ joinBy "," (map refusalCode (neToList rs))]
          Internal _ => [label ++ " internal error in checkInstallation"] in
  -- Fix 1a: antijoin claim pin (auth.bind pattern)
  checkAccess "Fix 1a: pinned insert with antijoin"
    (schemaWith "" "" "" docRel docScoped "" "" "" "\"addDoc\"" insertAntiPinned)
    (expectAdmitted "Fix 1a: pinned insert with antijoin")
  ++ checkAccess "Fix 1a negative: unpinned insert with antijoin"
    (schemaWith "" "" "" docRel docScoped "" "" "" "\"addDoc\"" insertAntiUnpinned)
    (expectCodes "Fix 1a negative: unpinned insert with antijoin" ["GZ0704", "GZ0707"])
  -- Fix 1b: OrderLimit, Rel Let, WriteIR stratum Let, GroupBy
  ++ checkAccess "Fix 1b: pinned insert over OrderLimit"
    (schemaWith "" "" "" (docRel ++ "," ++ noteRel) (docScoped ++ "," ++ noteScoped) "" "" "" "\"copyOne\"" insertOrderLimitPinned)
    (expectAdmitted "Fix 1b: pinned insert over OrderLimit")
  ++ checkAccess "Fix 1b: pinned insert over Rel Let"
    (schemaWith "" "" "" docRel docScoped "" "" pinnedRowQuery "\"copyQueryLet\"" insertQueryLetPinned)
    (expectAdmitted "Fix 1b: pinned insert over Rel Let")
  ++ checkAccess "Fix 1b: read-back joining WriteIR stratum Let with claim-bound table"
    (schemaWith "" "" "" (docRel ++ "," ++ noteRel) (docScoped ++ "," ++ noteScoped) "" "" "" "\"readViaLet\"" stratumLetReadBack)
    (expectAdmitted "Fix 1b: read-back joining WriteIR stratum Let with claim-bound table")
  ++ checkAccess "Fix 1b: pinned insert over GroupBy"
    (schemaWith "" "" "" (docRel ++ "," ++ countDocRel) (docScoped ++ "," ++ countDocScoped) "" "" "" "\"tallyDocs\"" insertGroupPinned)
    (expectAdmitted "Fix 1b: pinned insert over GroupBy")
  -- Fix 1c: RowsAdded
  ++ checkAccess "Fix 1c: read-back joining RowsAdded with claim-bound table"
    (schemaWith "" "" "" (docRel ++ "," ++ noteRel) (docScoped ++ "," ++ noteScoped) "" "" "" "\"addAndRead\"" writeAddedOk)
    (expectAdmitted "Fix 1c: read-back joining RowsAdded with claim-bound table")
  ++ checkAccess "Fix 1c negative: read-back reading unpinned table beside RowsAdded"
    (schemaWith "" "" "" (docRel ++ "," ++ noteRel) (docScoped ++ "," ++ noteScoped) "" "" "" "\"addAndLeak\"" writeAddedUnpinned)
    (expectCodes "Fix 1c negative: read-back reading unpinned table beside RowsAdded" ["GZ0701"])
  -- Fix 2: NestedPlan parent-row claim propagation
  ++ checkAccess "Fix 2: NestedPlan child inherits parent org pin"
    (schemaWith "" "" "" (docRel ++ "," ++ noteRel) (docScoped ++ "," ++ noteScoped) "" "\"docNotes\"" nestedOk "" "")
    (expectAdmitted "Fix 2: NestedPlan child inherits parent org pin")
  ++ checkAccess "Fix 2 negative: NestedPlan child without parent org link"
    (schemaWith "" "" "" (docRel ++ "," ++ noteRel) (docScoped ++ "," ++ noteScoped) "" "\"docNotes\"" nestedUnpinned "" "")
    (expectCodes "Fix 2 negative: NestedPlan child without parent org link" ["GZ0701"])
  -- Fix 3: Scoped non-stored derived relations (both view grant and program access proof)
  ++ checkDerivedGrant "Fix 3 view: OpenDoc filed as ThroughBodyScoped with no table policyRows"
    (scopedSchema openDocDerived readOpenPinned) True
  ++ checkAccess "Fix 3: scoped non-stored derived relation with correlated antijoin"
    (scopedSchema openDocDerived readOpenPinned)
    (expectAdmitted "Fix 3: scoped non-stored derived relation with correlated antijoin")
  ++ checkDerivedGrant "Fix 3 negative A view: derived relation projecting away scope column stays NoRead"
    (scopedSchema hiddenOrgDerived readOpenUnpinned) False
  ++ checkAccess "Fix 3 negative A: derived relation projecting away scope column refused"
    (scopedSchema hiddenOrgDerived readOpenUnpinned)
    (expectCodes "Fix 3 negative A: derived relation projecting away scope column refused" ["GZ0701"])
  ++ checkDerivedGrant "Fix 3 negative B view: derived relation leaking unscoped second atom stays NoRead"
    (scopedSchema leakyDerived readOpenPinned) False
  ++ checkAccess "Fix 3 negative B: derived relation leaking unscoped second atom refused"
    (scopedSchema leakyDerived readOpenPinned)
    (expectCodes "Fix 3 negative B: derived relation leaking unscoped second atom refused" ["GZ0701"])
  ++ checkAccess "Fix 3 negative C: unpinned read of scoped derived relation"
    (scopedSchema openDocDerived readOpenUnpinned)
    (expectCodes "Fix 3 negative C: unpinned read of scoped derived relation" ["GZ0701"])
  -- Fix 4: Interval-proved totality in selection, surviving-row projections, and raising-column propagation
  ++ checkAccess "Fix 4: sumMake + least + range lower over claim-bound relation"
    (schemaWith tagEnum "" stateSum spanRel spanScoped "" "\"q\"" queryPureOps "" "")
    (expectAdmitted "Fix 4: sumMake + least + range lower over claim-bound relation")
  ++ checkAccess "Fix 4 positive A: bounded refinement Moment + 3_000_000 in selection"
    (schemaWith "" clockRefs "" beatRel beatScoped "" "\"q\"" queryMomentAddInSel "" "")
    (expectAdmitted "Fix 4 positive A: bounded refinement Moment + 3_000_000 in selection")
  ++ checkAccess "Fix 4 positive B: guarded cast(Moment, raw) in selection and projection"
    (schemaWith "" clockRefs "" beatRel beatScoped "" "\"q\"" queryGuardedMoment "" "")
    (expectAdmitted "Fix 4 positive B: guarded cast(Moment, raw) in selection and projection")
  ++ checkAccess "Fix 4 positive C: guarded asMicros on NumericIntegral in projection"
    (schemaWith "" clockRefs "" beatRel beatScoped "" "\"q\"" queryAsMicrosProj "" "")
    (expectAdmitted "Fix 4 positive C: guarded asMicros on NumericIntegral in projection")
  ++ checkAccess "Fix 4 positive D: guarded asMicros on NumericIntegral in selection"
    (schemaWith "" clockRefs "" beatRel beatScoped "" "\"q\"" queryAsMicrosSel "" "")
    (expectAdmitted "Fix 4 positive D: guarded asMicros on NumericIntegral in selection")
  ++ checkAccess "Fix 4 positive E: rangeOf(at, end) in projection guarded by at < end in selection"
    (schemaWith "" clockRefs "" beatRel beatScoped "" "\"q\"" queryRangeOfProj "" "")
    (expectAdmitted "Fix 4 positive E: rangeOf(at, end) in projection guarded by at < end in selection")
  ++ checkAccess "Fix 4 positive H: hex(sha256) and hex(bytea) in selection on claim-bound relation"
    (schemaWith "" "" "" blobRel blobScoped "" "\"q\"" queryHexInSel "" "")
    (expectAdmitted "Fix 4 positive H: hex(sha256) and hex(bytea) in selection on claim-bound relation")
  ++ checkAccess "Fix 4 positive F: raising int8 add only in root projection"
    (schemaWith "" "" "" spanRel spanScoped "" "\"q\"" queryRaisingProjOnly "" "")
    (expectAdmitted "Fix 4 positive F: raising int8 add only in root projection")
  ++ checkAccess "Fix 4 positive G: GroupBy with raising aggregate only in root projection"
    (schemaWith "" "" "" spanRel spanScoped "" "\"q\"" queryRaisingAggOnly "" "")
    (expectAdmitted "Fix 4 positive G: GroupBy with raising aggregate only in root projection")
  ++ checkAccess "Fix 4 negative A: 1 / id > 0 in selection refused GZ0090"
    (schemaWith "" "" "" spanRel spanScoped "" "\"q\"" queryDivInSel "" "")
    (expectRaising "Fix 4 negative A: 1 / id > 0 in selection refused GZ0090")
  ++ checkAccess "Fix 4 negative B: unguarded int8 + int8 > 0 in selection refused GZ0090"
    (schemaWith "" "" "" spanRel spanScoped "" "\"q\"" queryAddInSel "" "")
    (expectRaising "Fix 4 negative B: unguarded int8 + int8 > 0 in selection refused GZ0090")
  ++ checkAccess "Fix 4 negative C: Let with raising projection read in outer selection refused GZ0090"
    (schemaWith "" "" "" spanRel spanScoped "" "\"q\"" (queryReadsRaisingLetInSel ++ "," ++ helperBumpedSpan) "" "")
    (expectRaising "Fix 4 negative C: Let with raising projection read in outer selection refused GZ0090")
  ++ checkAccess "Fix 4 negative D: unguarded cast(Moment, raw) in selection refused GZ0090"
    (schemaWith "" clockRefs "" beatRel beatScoped "" "\"q\"" queryUnguardedMomentInSel "" "")
    (expectRaising "Fix 4 negative D: unguarded cast(Moment, raw) in selection refused GZ0090")
  ++ checkAccess "Fix 4 negative E: Let over GroupBy with raising aggregate read in outer selection refused GZ0090"
    (schemaWith "" "" "" spanRel spanScoped "" "\"q\"" (queryReadsRaisingAggInSel ++ "," ++ helperAggSpan) "" "")
    (expectRaising "Fix 4 negative E: Let over GroupBy with raising aggregate read in outer selection refused GZ0090")
  ++ checkAccess "Item 33: two-site caller over unpinned raising helper stays unhoisted and admitted safely"
    (schemaWith "" "" "" spanRel spanScoped "" "\"q\"" (queryTwoSiteUnpinnedDiv ++ "," ++ helperUnpinnedDivSpan) "" "")
    (expectAdmitted "Item 33: two-site caller over unpinned raising helper stays unhoisted and admitted safely")

-- Stored derived relations under `scopeThrough`: a stored derived relation (ordered read + FK target) carrying columns
-- of a `scopeThrough` principal's scope refinement receives `StoredRows (ClaimBound [ViaMapping ...])` (emitting both
-- reader and writer RLS SELECT policies in Ddl.Access) when its body is implied under those bindings, and still
-- receives `NoRead` when its body reads an ungranted relation or leaks rows across scopes.
storedScopedDerivedFailures : (0 pg : Pg19Assumed) -> List String
storedScopedDerivedFailures pg =
  let accountRel = "{\"definition\":{\"attributes\":[{\"name\":\"sub\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"sub\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Account\"}"
      closedRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"uid\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Closed\"}"
      respRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"uid\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Resp\"}"
      secretRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Secret\"}"
      sessionRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"uid\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"}"
      -- Valid scoped derived body: Session antijoin Closed on (id, uid)
      activeValid =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"uid\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Closed\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"ActiveSession\"}"
      -- Negative body A: joins ungranted Secret base relation (NoRead) even under scope bindings
      activeUngranted =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Secret\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"ActiveSession\"}"
      -- Negative body B: joins scoped Closed on id alone without linking uid (leaks other users' Closed rows)
      activeCrossUser =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Closed\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"ActiveSession\"}"
      fkScoped =
        "{\"disclosure\":\"hidden\",\"name\":\"respInActive\",\"rule\":{\"from\":{\"relation\":\"Resp\",\"terms\":[{\"attribute\":\"uid\",\"kind\":\"attribute\"},{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveSession\",\"terms\":[{\"attribute\":\"uid\",\"kind\":\"attribute\"},{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}}"
      fkMissingScope =
        "{\"disclosure\":\"hidden\",\"name\":\"respIdInActive\",\"rule\":{\"from\":{\"relation\":\"Resp\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveSession\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}}"
      queryPinned =
        "{\"body\":{\"by\":[{\"attribute\":\"uid\",\"direction\":\"asc\"},{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"sub\",\"value\":{\"attribute\":\"sub\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Account\"}},{\"bindings\":[{\"attribute\":\"uid\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveSession\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      queryUnpinned =
        "{\"body\":{\"by\":[{\"attribute\":\"uid\",\"direction\":\"asc\"},{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveSession\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      submitResp =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"submitResp\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"sub\",\"value\":{\"attribute\":\"sub\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Account\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Resp\"}}],\"lets\":[]}]}"
      mkDesc : String -> String -> String -> String -> String -> String
      mkDesc derivedJson constraintsJson queryJson updateNames updatesJson =
        "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"sub\",\"type\":{\"kind\":\"int4\"}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[" ++ constraintsJson ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"actor\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[],\"name\":\"actor\",\"opens\":[],\"reads\":[\"q\"],\"releases\":[],\"requests\":[],\"scopes\":[{\"attribute\":\"sub\",\"claims\":\"Sess\",\"refinement\":\"UserId\",\"through\":{\"kind\":\"mapping\",\"relation\":\"Account\",\"source\":\"sub\",\"target\":\"uid\"}}],\"updates\":[" ++ updateNames ++ "]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[" ++ queryJson ++ "],\"refinements\":[{\"base\":{\"kind\":\"int4\"},\"check\":{\"kind\":\"none\"},\"name\":\"UserId\"}],\"relations\":[" ++ closedRel ++ "," ++ respRel ++ "," ++ sessionRel ++ "," ++ secretRel ++ "," ++ accountRel ++ "," ++ derivedJson ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ updatesJson ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      actorPath : DeclPath
      actorPath = MkDeclPath DeclPrincipal (qual "actor")
      activeQ : QualName
      activeQ = qual "ActiveSession"
      accountQ : QualName
      accountQ = qual "Account"
      wantVia : ClaimVia
      wantVia = ViaMapping accountQ (Authored (identLit (userNameLit "sub"))) (Authored (identLit (userNameLit "uid")))
      checkMappingBinding : String -> ViewRows r -> List String
      checkMappingBinding label (ClaimBound (MkNonEmpty b []) []) =
        (if attrNameText b.attribute == "uid" then [] else [label ++ ": expected binding on uid, got " ++ attrNameText b.attribute])
        ++ (if b.via == wantVia then [] else [label ++ ": expected ViaMapping Account(sub->uid)"])
      checkMappingBinding label _ = [label ++ ": expected single ClaimBound binding"]
      checkDdlPolicies : String -> (ls : LogicalSet) -> AccessProofs (SetRoster ls) -> List String
      checkDdlPolicies label ls ap =
        let root = schemaRoot (envOf (schemaOf ls))
            unsp = spell (Variable 4294967295)
            named : QualName -> QualIdent
            named q = case (identName q.schema.schemaText, identName q.name.userNameText) of
              (IsIdentName l, IsIdentName n) => spellIn (UserSchema l) (UserRelation n)
              _ => MkQualIdent unsp unsp
            ns = MkSqlNames root named (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement
            actorIdent = identLit (userNameLit "actor")
            roles = ddlRoles [MkGrizzleRole actorPath (spell (ReadRole root actorIdent)) (spell (WriterRole root actorIdent))] in
        case baseRender (schemaOf ls) ns of
          Done cr => case authorityObjects {ev = NoBodies} cr roles (proofViews ap) (proofPrivileges ap) AdviceOff of
            Done objs =>
              let sqls = concatMap (\o => map Grizzle.Sql.Print.render (neToList (ddlSql o))) objs
                  wantReaderPol = "CREATE POLICY \"actor__select__policy\" ON \"T\".\"ActiveSession\" AS PERMISSIVE FOR SELECT TO \"r__T__actor\" USING (\"uid\" = ANY (ARRAY(SELECT g__0.\"uid\" FROM \"T\".\"Account\" AS g__0 WHERE g__0.\"sub\" = (SELECT \"__grizzle__T\".\"cr__Sess__sub\"()))))"
                  wantWriterPol = "CREATE POLICY \"actor__writer_select__policy\" ON \"T\".\"ActiveSession\" AS PERMISSIVE FOR SELECT TO \"w__T__actor\" USING (\"uid\" = ANY (ARRAY(SELECT g__0.\"uid\" FROM \"T\".\"Account\" AS g__0 WHERE g__0.\"sub\" = (SELECT \"__grizzle__T\".\"cw__Sess__sub\"()))))"
                  hasRlsEnable = elem "ALTER TABLE \"T\".\"ActiveSession\" ENABLE ROW LEVEL SECURITY" sqls
                  hasReaderPol = elem wantReaderPol sqls
                  hasWriterPol = elem wantWriterPol sqls
                  hasWriteGrantOnStored = any (\s => isInfixOf "\"ActiveSession\"" s && (isInfixOf "GRANT INSERT" s || isInfixOf "GRANT UPDATE" s || isInfixOf "GRANT DELETE" s)) sqls in
              (if hasRlsEnable then [] else [label ++ ": missing ENABLE ROW LEVEL SECURITY on ActiveSession in:\n" ++ joinBy "\n" sqls])
              ++ (if hasReaderPol then [] else [label ++ ": missing exact reader ViaMapping RLS SELECT policy on ActiveSession in:\n" ++ joinBy "\n" sqls])
              ++ (if hasWriterPol then [] else [label ++ ": missing exact writer ViaMapping RLS SELECT policy on ActiveSession in:\n" ++ joinBy "\n" sqls])
              ++ (if not hasWriteGrantOnStored then [] else [label ++ ": StoredRows must grant no write privilege on ActiveSession"])
            Refused rs => [label ++ " authorityObjects refused: " ++ joinBy "," (map refusalCode (neToList rs))]
            Internal _ => [label ++ " internal error in authorityObjects"]
          Refused rs => [label ++ " baseRender refused: " ++ joinBy "," (map refusalCode (neToList rs))]
          Internal _ => [label ++ " internal error in baseRender"]
      withInstalled : String -> String -> ((ls : LogicalSet) -> List String) -> List String
      withInstalled label desc f = case decodeInputBytes (bytesFromUtf8 desc) of
        NotDecoded (MkUnreadable _ _ msg) => [label ++ " failed to decode: " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            if not (isStored (storagePlanOf ls) activeQ)
              then [label ++ ": expected ActiveSession to be decided Stored by Analysis.Storage"]
              else f ls
          Refused rs => [label ++ " failed checkInstallation: " ++ joinBy "," (map refusalCode (neToList rs))]
          Internal _ => [label ++ " internal error in checkInstallation"]
      checkViewAndAccess : String -> String -> Bool -> List String -> List String
      checkViewAndAccess label desc wantStoredPolicy wantCodes = withInstalled label desc $ \ls =>
        let viewErrs = case buildViews ls (impliedByBase ls) of
              Done views => case viewsOf views actorPath of
                ViewsFound v => case (wantStoredPolicy, readGrant v activeQ) of
                  (True, ReadGranted rows) =>
                    checkMappingBinding (label ++ " readGrant") rows
                    ++ (case findFirst (\(p, _) => p == actorPath) (principalPolicies views) of
                          Found (_, pols) => case lookupAssoc activeQ pols of
                            Found rp => case policyRows rp of
                              Found prows => checkMappingBinding (label ++ " policyRows") prows
                              Missing => [label ++ ": StoredRows must expose table policyRows"]
                            Missing => [label ++ ": ActiveSession missing from principalPolicies"]
                          Missing => [label ++ ": actor missing from principalPolicies"])
                  (True, _) => [label ++ ": expected ReadGranted (ClaimBound _) on stored ActiveSession"]
                  (False, NoRead) => []
                  (False, _) => [label ++ ": expected NoRead on ungranted/leaky stored ActiveSession"]
                NoViews => [label ++ ": missing views for actor"]
              Refused rs => [label ++ " buildViews refused: " ++ joinBy "," (map refusalCode (neToList rs))]
              Internal _ => [label ++ " internal error in buildViews"]
            accessErrs = case entailConstraints (schemaOf ls) ls of
              Done cp => case proveAccess cp (storagePlanOf ls) ls of
                Done ap => case wantCodes of
                  [] => checkDdlPolicies label ls ap
                  _ => [label ++ ": unexpectedly admitted (expected " ++ joinBy "," wantCodes ++ ")"]
                Refused rs => case wantCodes of
                  [] => [label ++ ": unexpectedly refused " ++ joinBy "; " (map (\r => refusalCode r ++ " (" ++ renderDoc (refusalMessage r) ++ ")") (neToList rs))]
                  _ =>
                    let got = map refusalCode (neToList rs)
                        missing = filter (\c => not (elem c got)) wantCodes in
                    if null missing then []
                    else [label ++ ": expected " ++ joinBy "," wantCodes ++ ", got " ++ joinBy "," got]
                Internal _ => [label ++ " internal error in proveAccess"]
              Refused rs => [label ++ " failed entailConstraints: " ++ joinBy "," (map refusalCode (neToList rs))]
              Internal _ => [label ++ " internal error in entailConstraints"] in
        viewErrs ++ accessErrs in
  -- 1. Positive: stored scoped derived relation under scopeThrough (ordered read + hidden FK from Resp)
  checkViewAndAccess "Stored scopeThrough derived: StoredRows (ClaimBound ViaMapping) + query & FK write admitted + RLS DDL"
    (mkDesc activeValid fkScoped queryPinned "\"submitResp\"" submitResp) True []
  -- 2. Negative A: stored derived relation reading ungranted Secret stays NoRead -> GZ0702
  ++ checkViewAndAccess "Stored scopeThrough negative A: body reading ungranted base stays NoRead"
    (mkDesc activeUngranted "" queryPinned "" "") False ["GZ0702"]
  -- 3. Negative B: stored derived relation leaking unscoped cross-user join stays NoRead -> GZ0702
  ++ checkViewAndAccess "Stored scopeThrough negative B: body leaking unscoped second atom stays NoRead"
    (mkDesc activeCrossUser "" queryPinned "" "") False ["GZ0702"]
  -- 4. Negative C: unpinned read of stored scoped derived relation refused -> GZ0701
  ++ checkViewAndAccess "Stored scopeThrough negative C: unpinned read of stored scoped derived refused"
    (mkDesc activeValid "" queryUnpinned "" "") True ["GZ0701"]
  -- 5. Negative D: hidden FK into stored scoped derived relation omitting scope column refused -> GZ0707
  ++ checkViewAndAccess "Stored scopeThrough negative D: hidden FK omitting scope column refused GZ0707"
    (mkDesc activeValid fkMissingScope queryPinned "\"submitResp\"" submitResp) True ["GZ0707"]

-- Stored derived relations under explicit per-table claim-bound policies (no `g.scope`):
-- 1. Inferred automatically from explicit `ClaimBound` base policies (`derivedBaseClaimBindings`) when implied.
-- 2. Explicitly declared claim-bound policy on the derived relation (`DerivedReadScoped`) admitted when implied.
-- 3. Negative: derived relation reading an ungranted base relation stays `NoRead` (`GZ0702`) even under explicit claim policies.
storedExplicitClaimDerivedFailures : (0 pg : Pg19Assumed) -> List String
storedExplicitClaimDerivedFailures pg =
  let closedRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"uid\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Closed\"}"
      secretRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Secret\"}"
      sessionRel = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"uid\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"}"
      activeValid =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"uid\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Closed\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"ActiveSession\"}"
      activeUngranted =
        "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Secret\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"ActiveSession\"}"
      ownPol : String -> String
      ownPol rel =
        "{\"principal\":\"actor\",\"relation\":\"" ++ rel ++ "\",\"rows\":{\"kind\":\"where\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"attribute\":\"uid\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"uid\",\"claims\":\"Sess\",\"kind\":\"claim\"}}}}"
      queryPinned =
        "{\"body\":{\"by\":[{\"attribute\":\"uid\",\"direction\":\"asc\"},{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"uid\",\"value\":{\"attribute\":\"uid\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveSession\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
      mkDesc : String -> String -> String
      mkDesc derivedJson extraPol =
        let pols = (if extraPol == "" then "" else extraPol ++ ",") ++ ownPol "Closed" ++ "," ++ ownPol "Session" in
        "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"uid\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"actor\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[" ++ pols ++ "],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[],\"name\":\"actor\",\"opens\":[],\"reads\":[\"q\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[" ++ queryPinned ++ "],\"refinements\":[{\"base\":{\"kind\":\"int4\"},\"check\":{\"kind\":\"none\"},\"name\":\"UserId\"}],\"relations\":[" ++ closedRel ++ "," ++ sessionRel ++ "," ++ secretRel ++ "," ++ derivedJson ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      checkCase : String -> String -> List String -> List String
      checkCase label desc wantCodes = case decodeInputBytes (bytesFromUtf8 desc) of
        NotDecoded (MkUnreadable _ path msg) => [label ++ " failed to decode at " ++ printJsonPath path ++ ": " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            if not (isStored (storagePlanOf ls) (qual "ActiveSession"))
              then [label ++ ": expected ActiveSession to be decided Stored"]
              else case entailConstraints (schemaOf ls) ls of
                Done cp => case proveAccess cp (storagePlanOf ls) ls of
                  Done _ => case wantCodes of
                    [] => []
                    _ => [label ++ ": unexpectedly admitted (expected " ++ joinBy "," wantCodes ++ ")"]
                  Refused rs => case wantCodes of
                    [] => [label ++ ": unexpectedly refused " ++ joinBy "; " (map (\r => refusalCode r ++ " (" ++ renderDoc (refusalMessage r) ++ ")") (neToList rs))]
                    _ =>
                      let got = map refusalCode (neToList rs)
                          missing = filter (\c => not (elem c got)) wantCodes in
                      if null missing then []
                      else [label ++ ": expected " ++ joinBy "," wantCodes ++ ", got " ++ joinBy "," got]
                  Internal _ => [label ++ ": internal error in proveAccess"]
                Refused rs => [label ++ ": failed entailConstraints: " ++ joinBy "," (map refusalCode (neToList rs))]
                Internal _ => [label ++ ": internal error in entailConstraints"]
          Refused rs => [label ++ ": failed checkInstallation: " ++ joinBy "," (map refusalCode (neToList rs))]
          Internal _ => [label ++ ": internal error in checkInstallation"] in
  checkCase "Stored derived inferred from explicit ClaimBound base policies (no g.scope)"
    (mkDesc activeValid "") []
  ++ checkCase "Stored derived with explicit ClaimBound policy (DerivedReadScoped)"
    (mkDesc activeValid (ownPol "ActiveSession")) []
  ++ checkCase "Stored derived explicit ClaimBound negative: ungranted Secret refused GZ0702"
    (mkDesc activeUngranted "") ["GZ0702"]

rosterPolicyFailures : Pg19Assumed -> List String
rosterPolicyFailures pg =
  let memberRel =
        "{\"definition\":{\"attributes\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"email\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"email\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"MG\"}},\"name\":\"Member\"}"
      orgMemberRel =
        "{\"definition\":{\"attributes\":[{\"name\":\"email\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"org\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"org\",\"email\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"OrgMember\"}"
      linkRel =
        "{\"definition\":{\"attributes\":[{\"name\":\"docId\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"email\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"docId\",\"email\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Link\"}"
      floatRel =
        "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"score\",\"type\":{\"kind\":\"float8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"FloatRoster\"}"
      docRel =
        "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"title\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Doc\"}"
      listDocs =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"title\",\"kind\":\"attribute\"}},\"name\":\"title\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listDocs\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Doc\"]}"
      addDoc =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addDoc\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"title\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"title\"}},\"name\":\"title\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"lets\":[]}]}"
      putMember =
        "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"putMember\",\"outcome\":[],\"params\":[{\"name\":\"email\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},\"name\":\"active\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"email\"}},\"name\":\"email\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"put\",\"target\":{\"kind\":\"relation\",\"name\":\"Member\"}}],\"lets\":[]}]}"
      rosterPred =
        "{\"bindings\":[{\"attribute\":\"active\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},{\"attribute\":\"email\",\"value\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Member\"}}"
      partialPkPred =
        "{\"bindings\":[{\"attribute\":\"email\",\"value\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"OrgMember\"}}"
      corrPred =
        "{\"bindings\":[{\"attribute\":\"docId\",\"value\":{\"attribute\":\"id\",\"kind\":\"field\"}},{\"attribute\":\"email\",\"value\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Link\"}}"
      antiPred =
        "{\"bindings\":[{\"attribute\":\"email\",\"value\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Member\"}}"
      floatPred =
        "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"attribute\":\"id\",\"claims\":\"Sess\",\"kind\":\"claim\"}},{\"attribute\":\"score\",\"value\":{\"attribute\":\"score\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"FloatRoster\"}}"
      mkDesc : String -> String -> String -> String -> String
      mkDesc hiddenJson policiesJson updateNames updatesJson =
        "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"email\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"score\",\"type\":{\"kind\":\"float8\"}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"email\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"MG\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"actor\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[" ++ policiesJson ++ "],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[" ++ hiddenJson ++ "],\"name\":\"actor\",\"opens\":[],\"reads\":[\"listDocs\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[" ++ updateNames ++ "]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[" ++ listDocs ++ "],\"refinements\":[],\"relations\":[" ++ memberRel ++ "," ++ linkRel ++ "," ++ orgMemberRel ++ "," ++ floatRel ++ "," ++ docRel ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ updatesJson ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      -- test/pg/cli/roster-policy.test.ts's append case as its description: `actor`'s policy on Doc is gated by Tally at
      -- `visits = 3`, Tally's count of its Visits, and `actor` serves `visit`, an insert of a Visit
      appendToOwnedSequence =
        "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"email\",\"type\":{\"kind\":\"refinement\",\"name\":\"Email\"}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"visitCount\",\"rule\":{\"kind\":\"counted\",\"member\":{\"relation\":\"Visit\",\"terms\":[{\"attribute\":\"email\",\"kind\":\"attribute\"}],\"where\":[]},\"slots\":{\"count\":\"visits\",\"owner\":\"Tally\"}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":2,\"name\":\"app\",\"principals\":[\"actor\"],\"slaMillis\":2000}],\"name\":\"T\",\"policies\":[{\"principal\":\"actor\",\"relation\":\"Doc\",\"rows\":{\"kind\":\"where\",\"predicate\":{\"bindings\":[{\"attribute\":\"email\",\"value\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}},{\"attribute\":\"visits\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"3\",\"kind\":\"integer\"}}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Tally\"}}}},{\"principal\":\"actor\",\"relation\":\"Tally\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"actor\",\"relation\":\"Visit\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[\"Tally\"],\"name\":\"actor\",\"opens\":[],\"reads\":[\"listDocs\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"visit\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listDocs\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Doc\"]}],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Email\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"email\",\"type\":{\"kind\":\"refinement\",\"name\":\"Email\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"email\",\"at\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Visit\"},{\"definition\":{\"attributes\":[{\"name\":\"email\",\"type\":{\"kind\":\"refinement\",\"name\":\"Email\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"visits\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"accumulated\",\"start\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"key\":[\"email\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Tally\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"title\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Doc\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"visit\",\"outcome\":[],\"params\":[{\"name\":\"at\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"email\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Email\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"at\"}},\"name\":\"at\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"email\"}},\"name\":\"email\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Visit\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Doc\",\"kind\":\"relation\",\"module\":\"append.schema.ts\",\"name\":\"Doc\"},{\"export\":\"Email\",\"kind\":\"refinement\",\"module\":\"append.schema.ts\",\"name\":\"Email\"},{\"export\":\"Sess\",\"kind\":\"claims\",\"module\":\"append.schema.ts\",\"name\":\"Sess\"},{\"export\":\"T\",\"kind\":\"schema\",\"module\":\"append.schema.ts\",\"name\":\"T\"},{\"export\":\"Tally\",\"kind\":\"relation\",\"module\":\"append.schema.ts\",\"name\":\"Tally\"},{\"export\":\"Visit\",\"kind\":\"relation\",\"module\":\"append.schema.ts\",\"name\":\"Visit\"},{\"export\":\"actor\",\"kind\":\"principal\",\"module\":\"append.schema.ts\",\"name\":\"actor\"},{\"export\":\"app\",\"kind\":\"loginRole\",\"module\":\"append.schema.ts\",\"name\":\"app\"},{\"export\":\"listDocs\",\"kind\":\"query\",\"module\":\"append.schema.ts\",\"name\":\"listDocs\"},{\"export\":\"visit\",\"kind\":\"updateProgram\",\"module\":\"append.schema.ts\",\"name\":\"visit\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[\"append.schema.ts\"],\"spans\":[{\"column\":20,\"file\":0,\"line\":8,\"node\":1},{\"column\":16,\"file\":0,\"line\":7,\"node\":2},{\"column\":22,\"file\":0,\"line\":6,\"node\":8},{\"column\":22,\"file\":0,\"line\":22,\"node\":13},{\"column\":4,\"file\":0,\"line\":18,\"node\":14},{\"column\":43,\"file\":0,\"line\":18,\"node\":16},{\"column\":4,\"file\":0,\"line\":19,\"node\":23},{\"column\":4,\"file\":0,\"line\":20,\"node\":25},{\"column\":24,\"file\":0,\"line\":17,\"node\":27},{\"column\":27,\"file\":0,\"line\":9,\"node\":28},{\"column\":59,\"file\":0,\"line\":9,\"node\":30},{\"column\":11,\"file\":0,\"line\":11,\"node\":31},{\"column\":17,\"file\":0,\"line\":2,\"node\":37},{\"column\":17,\"file\":0,\"line\":5,\"node\":41},{\"column\":17,\"file\":0,\"line\":4,\"node\":51},{\"column\":15,\"file\":0,\"line\":3,\"node\":62},{\"column\":24,\"file\":0,\"line\":13,\"node\":73},{\"column\":5,\"file\":0,\"line\":15,\"node\":81},{\"column\":5,\"file\":0,\"line\":15,\"node\":85}]},\"version\":44}"
      docPol = \pred => "{\"principal\":\"actor\",\"relation\":\"Doc\",\"rows\":{\"kind\":\"where\",\"predicate\":" ++ pred ++ "}}"
      memberAllPol = "{\"principal\":\"actor\",\"relation\":\"Member\",\"rows\":{\"kind\":\"all\"}}"
      docAllPol = "{\"principal\":\"actor\",\"relation\":\"Doc\",\"rows\":{\"kind\":\"all\"}}"
      -- a write admission of `actor`: the row of `rel` that must stand for any of its writes to run
      admitPol = \rel, pred => "{\"principal\":\"actor\",\"relation\":\"" ++ rel ++ "\",\"rows\":{\"kind\":\"admitsWrites\",\"predicate\":" ++ pred ++ "}}"
      emailIsClaim = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"email\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}"
      emailIsFixed = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"email\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"a@b.test\"}}}"
      activeIsTrue = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"active\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}"
      idIsClaim = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"id\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"id\",\"claims\":\"Sess\",\"kind\":\"claim\"}}"
      scoreIsClaim = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"score\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"score\",\"claims\":\"Sess\",\"kind\":\"claim\"}}"
      both = \x, y => "{\"args\":[" ++ x ++ "," ++ y ++ "],\"kind\":\"and\"}"
      either = \x, y => "{\"args\":[" ++ x ++ "," ++ y ++ "],\"kind\":\"or\"}"
      activeMember = both activeIsTrue emailIsClaim
      actorPath : DeclPath
      actorPath = MkDeclPath DeclPrincipal (qual "actor")
      checkPositive : List String
      checkPositive = case decodeInputBytes (bytesFromUtf8 (mkDesc "\"Member\"" (docPol rosterPred) "\"addDoc\"" addDoc)) of
        NotDecoded (MkUnreadable _ _ msg) => ["RosterBound positive failed to decode: " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Done cp => case proveAccess cp (storagePlanOf ls) ls of
                Done ap =>
                  let root = schemaRoot (envOf (schemaOf ls))
                      unsp = spell (Variable 4294967295)
                      named : QualName -> QualIdent
                      named q = case (identName q.schema.schemaText, identName q.name.userNameText) of
                        (IsIdentName l, IsIdentName n) => spellIn (UserSchema l) (UserRelation n)
                        _ => MkQualIdent unsp unsp
                      ns = MkSqlNames root named (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement
                      actorIdent = identLit (userNameLit "actor")
                      roles = ddlRoles [MkGrizzleRole actorPath (spell (ReadRole root actorIdent)) (spell (WriterRole root actorIdent))] in
                  case baseRender (schemaOf ls) ns of
                    Done cr => case authorityObjects {ev = NoBodies} cr roles (proofViews ap) (proofPrivileges ap) AdviceOff of
                      Done objs =>
                        let sqls = concatMap (\o => map Grizzle.Sql.Print.render (neToList (ddlSql o))) objs
                            hasPrRole = elem "CREATE ROLE \"T__policy_reader\" NOLOGIN NOINHERIT NOBYPASSRLS" sqls
                            hasPrEmailGrant = elem "GRANT SELECT (\"email\") ON TABLE \"T\".\"Member\" TO \"T__policy_reader\"" sqls
                            hasPrActiveGrant = elem "GRANT SELECT (\"active\") ON TABLE \"T\".\"Member\" TO \"T__policy_reader\"" sqls
                            hasPrPolicy = elem "CREATE POLICY \"policy__policy_reader__policy\" ON \"T\".\"Member\" AS PERMISSIVE FOR SELECT TO \"T__policy_reader\" USING (true)" sqls
                            hasPrFn = any (\s => isInfixOf "CREATE FUNCTION \"__grizzle__T\".pr__" s && isInfixOf "STABLE SECURITY DEFINER" s) sqls
                            hasPrOwner = any (\s => isInfixOf "ALTER FUNCTION \"__grizzle__T\".pr__" s && isInfixOf "OWNER TO \"T__policy_reader\"" s) sqls
                            hasInitPlanSelect = any (\s => isInfixOf "CREATE POLICY \"actor__select__policy\" ON \"T\".\"Doc\"" s && isInfixOf "USING ((SELECT \"__grizzle__T\".pr__" s) sqls
                            hasInitPlanInsert = any (\s => isInfixOf "CREATE POLICY \"actor__insert__policy\" ON \"T\".\"Doc\"" s && isInfixOf "WITH CHECK ((SELECT \"__grizzle__T\".pr__" s) sqls
                            memberGrantToActor = any (\s => isInfixOf "ON TABLE \"T\".\"Member\"" s && (isInfixOf "\"r__T__actor\"" s || isInfixOf "\"w__T__actor\"" s)) sqls in
                        (if hasPrRole then [] else ["RosterBound: missing PolicyReaderRole"])
                        ++ (if hasPrEmailGrant && hasPrActiveGrant then [] else ["RosterBound: missing PolicyReaderRole column SELECT grants on Member"])
                        ++ (if hasPrPolicy then [] else ["RosterBound: missing PolicyReaderRole FOR SELECT policy on Member"])
                        ++ (if hasPrFn && hasPrOwner then [] else ["RosterBound: missing STABLE SECURITY DEFINER pr__* function owned by PolicyReaderRole"])
                        ++ (if hasInitPlanSelect && hasInitPlanInsert then [] else ["RosterBound: missing (SELECT pr__*()) InitPlan in Doc policies"])
                        ++ (if not memberGrantToActor then [] else ["RosterBound: Member must NOT be granted to r__T__actor or w__T__actor"])
                      Refused rs => ["RosterBound authorityObjects refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                      Internal _ => ["RosterBound authorityObjects ICE"]
                    Refused _ => ["RosterBound baseRender refused"]
                    Internal _ => ["RosterBound baseRender ICE"]
                Refused rs => ["RosterBound positive proveAccess refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                Internal _ => ["RosterBound positive proveAccess ICE"]
              Refused _ => ["RosterBound entailConstraints refused"]
              Internal _ => ["RosterBound entailConstraints ICE"]
          Refused rs => ["RosterBound positive checkInstallation refused: " ++ joinBy "," (map refusalCode (neToList rs))]
          Internal _ => ["RosterBound positive checkInstallation ICE"]
      expectRefusal : String -> String -> String -> List String
      expectRefusal label desc wantCode = case decodeInputBytes (bytesFromUtf8 desc) of
        NotDecoded (MkUnreadable _ _ msg) => [label ++ " failed to decode: " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Done cp => case proveAccess cp (storagePlanOf ls) ls of
                Done _ => [label ++ ": unexpectedly admitted (expected " ++ wantCode ++ ")"]
                Refused rs =>
                  let got = map refusalCode (neToList rs) in
                  if elem wantCode got then [] else [label ++ ": expected " ++ wantCode ++ ", got " ++ joinBy "," got]
                Internal _ => [label ++ ": proveAccess ICE"]
              Refused _ => [label ++ ": entailConstraints refused"]
              Internal _ => [label ++ ": entailConstraints ICE"]
          Refused rs =>
            let got = map refusalCode (neToList rs) in
            if elem wantCode got then [] else [label ++ ": checkInstallation expected " ++ wantCode ++ ", got " ++ joinBy "," got]
          Internal _ => [label ++ ": checkInstallation ICE"]
      expectAdmitted : String -> String -> List String
      expectAdmitted label desc = case expectRefusal label desc "none" of
        [e] => if isInfixOf "unexpectedly admitted" e then [] else [e]
        es => label :: es in
  checkPositive
  ++ expectRefusal "RosterBound partial-PK semijoin" (mkDesc "\"OrgMember\"" (docPol partialPkPred) "" "") "GZ0090"
  ++ expectRefusal "RosterBound correlated semijoin" (mkDesc "\"Link\"" (docPol corrPred) "" "") "GZ0090"
  ++ expectRefusal "RosterBound antijoin" (mkDesc "\"Member\"" (docPol antiPred) "" "") "GZ0090"
  ++ expectRefusal "RosterBound float PK binding" (mkDesc "\"FloatRoster\"" (docPol floatPred) "" "") "GZ0090"
  ++ expectRefusal "RosterBound missing hiddenReads" (mkDesc "" (docPol rosterPred) "" "") "GZ0718"
  ++ expectRefusal "RosterBound non-escalation (writing roster Member)" (mkDesc "\"Member\"" (docPol rosterPred ++ "," ++ memberAllPol) "\"putMember\"" putMember) "GZ0720"
  ++ expectRefusal "RosterBound non-escalation (appending to a sequence the roster owns)" appendToOwnedSequence "GZ0720"
  ++ expectAdmitted "write admission beside a policy" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" activeMember) "\"addDoc\"" addDoc)
  -- an admission reaches no row of its relation, so a principal may keep the very roster its writes are admitted by
  ++ expectAdmitted "write admission by a roster its principal writes" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" activeMember ++ "," ++ memberAllPol) "\"putMember\"" putMember)
  -- kill (control "write admission beside a policy"): an admission counted as a policy would let a principal write a relation it holds no policy over
  ++ expectRefusal "write admission is no policy over its relation" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" activeMember) "\"putMember\"" putMember) "GZ0703"
  ++ expectRefusal "write admission of a principal without updates" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" activeMember) "" "") "GZ0718"
  ++ expectRefusal "write admission stated twice" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" activeMember ++ "," ++ admitPol "Member" emailIsClaim) "\"addDoc\"" addDoc) "GZ0104"
  ++ expectRefusal "write admission by part of the key" (mkDesc "" (docAllPol ++ "," ++ admitPol "OrgMember" emailIsClaim) "\"addDoc\"" addDoc) "GZ0090"
  ++ expectRefusal "write admission outside the key" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" activeIsTrue) "\"addDoc\"" addDoc) "GZ0090"
  ++ expectRefusal "write admission by no claim" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" emailIsFixed) "\"addDoc\"" addDoc) "GZ0090"
  ++ expectRefusal "write admission by either of two" (mkDesc "" (docAllPol ++ "," ++ admitPol "Member" (either activeIsTrue emailIsClaim)) "\"addDoc\"" addDoc) "GZ0090"
  ++ expectRefusal "write admission by a float claim" (mkDesc "" (docAllPol ++ "," ++ admitPol "FloatRoster" (both idIsClaim scoreIsClaim)) "\"addDoc\"" addDoc) "GZ0090"

-- Gate-only RosterBound (`bs = []`, `cs = []`) has no hidden-row channel (all rows visible when open, zero rows at
-- security_level = 0 when closed), so raising filters/casts and undecided orders over unorderable `g.sum` columns are
-- admitted; combined RosterBound + ClaimBound / ConstBound still has hidden rows when open and stays refused GZ0090.
rosterGateTermFailures : Pg19Assumed -> List String
rosterGateTermFailures pg =
  let noticeTagEnum = "{\"name\":\"NoticeTag\",\"values\":{\"kind\":\"unordered\",\"values\":[\"created\",\"noted\"]}}"
      noticeEventSum = "{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"created\"},{\"attributes\":[{\"name\":\"note\",\"type\":{\"bytes\":{\"bytes\":100,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"check\":{\"kind\":\"none\"},\"tag\":\"noted\"}],\"name\":\"NoticeEvent\",\"tags\":\"NoticeTag\"}"
      memberRel = "{\"definition\":{\"attributes\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"email\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"email\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Member\"}"
      noticeRel = "{\"definition\":{\"attributes\":[{\"name\":\"a\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"b\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"big\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"event\",\"type\":{\"kind\":\"sum\",\"name\":\"NoticeEvent\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"owner\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"published\",\"type\":{\"kind\":\"bool\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Notice\"}"
      rosterPred = "{\"bindings\":[{\"attribute\":\"active\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},{\"attribute\":\"email\",\"value\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Member\"}}"
      ownerPred = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"owner\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}"
      pubPred = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"published\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}"
      rosterAndClaimPred = "{\"args\":[" ++ rosterPred ++ "," ++ ownerPred ++ "],\"kind\":\"and\"}"
      rosterAndConstPred = "{\"args\":[" ++ rosterPred ++ "," ++ pubPred ++ "],\"kind\":\"and\"}"
      addCond = "{\"kind\":\"compare\",\"left\":{\"args\":[{\"atom\":0,\"attribute\":\"a\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"b\",\"kind\":\"attribute\"}],\"fn\":\"add\",\"kind\":\"compute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}"
      castCond = "{\"kind\":\"compare\",\"left\":{\"arg\":{\"atom\":0,\"attribute\":\"big\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"int4\"}},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}"
      ownerBind = "{\"attribute\":\"owner\",\"value\":{\"attribute\":\"email\",\"claims\":\"Sess\",\"kind\":\"claim\"}}"
      pubBind = "{\"attribute\":\"published\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}"
      mkRaisingQuery : String -> String
      mkRaisingQuery binds =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ binds ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[" ++ castCond ++ "," ++ addCond ++ "]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      mkSumOrderQuery : String -> String
      mkSumOrderQuery binds =
        "{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"a\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ binds ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"a\",\"kind\":\"attribute\"}},\"name\":\"a\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"event\",\"kind\":\"attribute\"}},\"name\":\"event\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      mkSumOrderByPkQuery : String -> String
      mkSumOrderByPkQuery binds =
        "{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ binds ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"event\",\"kind\":\"attribute\"}},\"name\":\"event\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      groupedByADefault =
        "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ ownerBind ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"countNatural\"},\"name\":\"n\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"a\",\"kind\":\"attribute\"}},\"name\":\"a\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      groupedByATake =
        "{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"a\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ ownerBind ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"countNatural\"},\"name\":\"n\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"a\",\"kind\":\"attribute\"}},\"name\":\"a\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      groupedByPkTake =
        "{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ ownerBind ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"a\",\"kind\":\"attribute\"},\"fn\":\"sum\",\"kind\":\"aggregate\"},\"name\":\"total\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      ungroupedCountTake =
        "{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"n\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ ownerBind ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"countNatural\"},\"name\":\"n\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      groupedByAggOnly =
        "{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"n\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ ownerBind ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"countNatural\"},\"name\":\"n\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"a\",\"kind\":\"attribute\"}},\"name\":\"a\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      groupedByPartialKey =
        "{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"a\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[" ++ ownerBind ++ "],\"source\":{\"kind\":\"relation\",\"name\":\"Notice\"}}],\"projection\":[{\"head\":{\"kind\":\"countNatural\"},\"name\":\"n\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"a\",\"kind\":\"attribute\"}},\"name\":\"a\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"b\",\"kind\":\"attribute\"}},\"name\":\"b\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"q\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Notice\"]}"
      mkDesc : String -> String -> String
      mkDesc policyPred queryJson =
        "{\"description\":{\"root\":\"T\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"email\",\"type\":{\"bytes\":{\"bytes\":254,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],\"constraints\":[],\"endpoints\":[],\"enumerations\":[" ++ noticeTagEnum ++ "],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":10,\"name\":\"app\",\"principals\":[\"actor\"],\"slaMillis\":1000}],\"name\":\"T\",\"policies\":[{\"principal\":\"actor\",\"relation\":\"Notice\",\"rows\":{\"kind\":\"where\",\"predicate\":" ++ policyPred ++ "}}],\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[\"Member\"],\"name\":\"actor\",\"opens\":[],\"reads\":[\"q\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[" ++ queryJson ++ "],\"refinements\":[],\"relations\":[" ++ noticeRel ++ "," ++ memberRel ++ "],\"snapshots\":[],\"sums\":[" ++ noticeEventSum ++ "],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      checkAccess : String -> String -> (Outcome () -> List String) -> List String
      checkAccess label desc f = case decodeInputBytes (bytesFromUtf8 desc) of
        NotDecoded (MkUnreadable _ _ msg) => [label ++ " failed to decode: " ++ msg]
        Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Done cp => f (mapOutcome (\_ => ()) (proveAccess cp (storagePlanOf ls) ls))
              Refused rs => [label ++ " entailConstraints refused: " ++ joinBy "," (map refusalCode (neToList rs))]
              Internal _ => [label ++ " entailConstraints ICE"]
          Refused rs => [label ++ " checkInstallation refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " (" ++ renderDoc (refusalMessage r) ++ ")") (neToList rs))]
          Internal _ => [label ++ " checkInstallation ICE"]
      expectAdmitted : String -> Outcome () -> List String
      expectAdmitted _ (Done ()) = []
      expectAdmitted label (Refused rs) = [label ++ ": unexpectedly refused " ++ joinBy "; " (map (\r => refusalCode r ++ " (" ++ renderDoc (refusalMessage r) ++ ")") (neToList rs))]
      expectAdmitted label (Internal _) = [label ++ ": internal error"]
      expectReason : String -> String -> Outcome () -> List String
      expectReason label needle (Refused rs) =
        if any (\r => refusalCode r == "GZ0090" && isInfixOf needle (renderDoc (refusalMessage r))) (neToList rs)
          then []
          else [label ++ ": expected GZ0090 mentioning " ++ needle ++ ", got " ++ joinBy "; " (map (\r => refusalCode r ++ " (" ++ renderDoc (refusalMessage r) ++ ")") (neToList rs))]
      expectReason label needle (Done ()) = [label ++ ": unexpectedly admitted (expected GZ0090 mentioning " ++ needle ++ ")"]
      expectReason label _ (Internal _) = [label ++ ": internal error"] in
  checkAccess "Gate-only RosterBound with raising add + cast in selection"
    (mkDesc rosterPred (mkRaisingQuery ""))
    (expectAdmitted "Gate-only RosterBound with raising add + cast in selection")
  ++ checkAccess "Gate-only RosterBound with ORDER BY LIMIT over unorderable g.sum"
    (mkDesc rosterPred (mkSumOrderQuery ""))
    (expectAdmitted "Gate-only RosterBound with ORDER BY LIMIT over unorderable g.sum")
  ++ checkAccess "Combined RosterBound+ClaimBound with raising add + cast refused"
    (mkDesc rosterAndClaimPred (mkRaisingQuery ownerBind))
    (expectReason "Combined RosterBound+ClaimBound with raising add + cast refused" "a term that can raise an error")
  ++ checkAccess "Combined RosterBound+ConstBound with raising add + cast refused"
    (mkDesc rosterAndConstPred (mkRaisingQuery pubBind))
    (expectReason "Combined RosterBound+ConstBound with raising add + cast refused" "a term that can raise an error")
  ++ checkAccess "Combined RosterBound+ClaimBound with TiesByLayout g.sum order refused"
    (mkDesc rosterAndClaimPred (mkSumOrderQuery ownerBind))
    (expectReason "Combined RosterBound+ClaimBound with TiesByLayout g.sum order refused" "an order that does not decide every row")
  ++ checkAccess "Combined RosterBound+ConstBound with TiesByLayout g.sum order refused"
    (mkDesc rosterAndConstPred (mkSumOrderQuery pubBind))
    (expectReason "Combined RosterBound+ConstBound with TiesByLayout g.sum order refused" "an order that does not decide every row")
  ++ checkAccess "Combined RosterBound+ClaimBound with PK-decided g.sum order admitted"
    (mkDesc rosterAndClaimPred (mkSumOrderByPkQuery ownerBind))
    (expectAdmitted "Combined RosterBound+ClaimBound with PK-decided g.sum order admitted")
  ++ checkAccess "ClaimBound grouped read ordered by grouping key (default result order) admitted"
    (mkDesc ownerPred groupedByADefault)
    (expectAdmitted "ClaimBound grouped read ordered by grouping key (default result order) admitted")
  ++ checkAccess "ClaimBound grouped read ordered by grouping key with LIMIT admitted"
    (mkDesc ownerPred groupedByATake)
    (expectAdmitted "ClaimBound grouped read ordered by grouping key with LIMIT admitted")
  ++ checkAccess "ClaimBound grouped read over PK ordered by PK (keyedAggregation target) admitted"
    (mkDesc ownerPred groupedByPkTake)
    (expectAdmitted "ClaimBound grouped read over PK ordered by PK (keyedAggregation target) admitted")
  ++ checkAccess "ClaimBound ungrouped aggregate ordered by count admitted"
    (mkDesc ownerPred ungroupedCountTake)
    (expectAdmitted "ClaimBound ungrouped aggregate ordered by count admitted")
  ++ checkAccess "ClaimBound grouped read ordered by aggregate alone refused"
    (mkDesc ownerPred groupedByAggOnly)
    (expectReason "ClaimBound grouped read ordered by aggregate alone refused" "an order that does not decide every row")
  ++ checkAccess "ClaimBound grouped read ordered by partial grouping key refused"
    (mkDesc ownerPred groupedByPartialKey)
    (expectReason "ClaimBound grouped read ordered by partial grouping key refused" "an order that does not decide every row")

covering
main : IO ()
main = do
  pg <- assumePg19
  let failures = concatMap verdict cases ++ letModeSplitFailures ++ letSafeBothModesFailures ++ claimKeyFailures ++ putInsertReadsFailures pg ++ setWiseErrorChannelFailures pg ++ accessProverRegressions pg ++ storedScopedDerivedFailures pg ++ storedExplicitClaimDerivedFailures pg ++ rosterPolicyFailures pg ++ rosterGateTermFailures pg
  traverse_ putStrLn failures
  putStrLn ("access: " ++ show (length cases) ++ " cases over " ++ show (length databases) ++ " databases, "
            ++ show (length failures) ++ " failures")
  if null failures then pure () else exitFailure
