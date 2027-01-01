||| Exhaustive small checks of the logical IR (Grizzle.Logical.Expr, Grizzle.Logical.Rel):
|||
||| - Free-correlation masks: for every term built by the smart constructors over two headings, under a correlation
|||   context of each depth 0 to 2 (regions of up to two atoms, every selection over every pair of rows, semijoins and
|||   antijoins whose right side reads the left row, an outer row or none, and unions), the stored mask equals
|||   the rows read, computed independently from the terms' column lists (not from masks); every stored mask is its
|||   node's formula by its type (Rel's MaskOf).
|||   The same after moving each term to a wider context (thinRel) and back (strengthenRel).
||| - The one equality: over every pair of a term set (columns, parameters and literals of two types, conjunctions,
|||   applications), exprEq is structural equality and the interner gives equal tokens exactly to exprEq terms.
||| - Renaming: strengthening a weakened term gives the term back; substituting by the identity changes nothing.
||| - Instantiation (instExpr, instRel): over every term above and a call, a series builtin, a let reading a relation
|||   parameter, a fixpoint, a grouping and an inner dependent join, the identity instantiation renders as the term,
|||   one by a thinning as thinRel, one along the relation environment as thinLets; row 0 replaced by a projection
|||   reads its terms there; a parameter map's terms and a rows map's atoms are moved under the binders they land
|||   below; renameRow of a heading to itself is its identity projection, renameRowBy follows a positional shift.
||| - Digest lineage: a head carries a declared digest link exactly while it copies the digest and its source from one
|||   row of a relation that declares it, and a union carries what every arm carries.
||| Any failure exits 1.
module LogicalTest

import Grizzle.UserName.Literal
import Decidable.Equality
import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.TypeSpelling
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Send
import Grizzle.Scalar.Image
import Grizzle.Desc.Ast
import Grizzle.PgText
import Grizzle.Logical.Typing
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Data.Vect
import Data.Fin
import Grizzle.Schema.Names
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Sql
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Doc
import Grizzle.Ice
import Grizzle.Logical.Tuple

%default total

------------------------------------------------------------------------------------------------------------------------
-- Fixtures
------------------------------------------------------------------------------------------------------------------------

qual : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> QualName
qual n = MkQualName (MkSchemaName "Test") (userNameLit n)

-- The roster the checks type against: the refinements Qti.Moment (over int8) and Test.Day (over date), each ranging
-- natively; the sum Test.S of two arms; its tags, the ordered enumeration Test.Tag of two labels.
R : Roster
R = MkRoster (MkCounts 0 2 1 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [MkEnumMeta Ordered 2] [1] [RangesOver RangeInt8, RangesOver RangeDate] [True, True] [Ordered, Ordered]

momentSlot : Slot R KRefinement
momentSlot = MkSlot FZ

daySlot : Slot R KRefinement
daySlot = MkSlot (FS FZ)

sumSlot : Slot R KSum
sumSlot = MkSlot FZ

tagSlot : Slot R KEnum
tagSlot = MkSlot FZ

momentQ : QualName
momentQ = MkQualName (MkSchemaName "Qti") (userNameLit "Moment")

sumQ : QualName
sumQ = qual "S"

-- Each slot by its declaration's name, each enumeration at the roster's order.
-- The roster's one sum, Test.S, whose arms hold no field: its cell lays out no arm.
layoutR : SumLayout R
layoutR = MkSumLayout 1 (\_ => Found (MkSumShape (MkSlot FZ) (MkNonEmpty (MkName "a" Refl, []) [(MkName "b" Refl, [])]))) (\_ => Missing)

-- The sum laid out with a timestamp in its first arm, a type with no identity image.
timedR : SumLayout R
timedR = MkSumLayout 1 (\_ => Found (MkSumShape (MkSlot FZ) (MkNonEmpty (MkName "a" Refl, [TyTimestamp]) [(MkName "b" Refl, [])]))) (\_ => Missing)

spellR : RosterSpell R
spellR = MkRosterSpell slotQ (enumOrderOf R) (refinementOrderOf R)
  where
    slotQ : {k : SlotKind} -> Slot R k -> QualName
    slotQ {k = KRefinement} d = if finToNat d.slotIx == 0 then momentQ else qual "Day"
    slotQ {k = KSum} _ = sumQ
    slotQ {k = KEnum} _ = qual "Tag"
    slotQ _ = qual "none"

-- Two headings: P (a int8, b int8) and Q (c int8).
hP : Heading R
hP = MkHeading [MkAttribute (Authored (identLit (userNameLit "a"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "b"))) TyInt8] Refl

hQ : Heading R
hQ = MkHeading [MkAttribute (Authored (identLit (userNameLit "c"))) TyInt8] Refl

hT : Heading R
hT = MkHeading [] Refl

refP : RelRef LogicalTest.hP
refP = MkRelRef (qual "P") hP (MkNonEmpty (MkNonEmpty 0 []) []) []

refQ : RelRef LogicalTest.hQ
refQ = MkRelRef (qual "Q") hQ (MkNonEmpty (MkNonEmpty 0 []) []) []

-- Every column of every row of a context, as int8 terms (each attribute here is int8).
columns : (ctx : List (Heading R)) -> List (Expr ctx TyInt8)
columns ctx = concatMap rowCols (positions (length ctx))
  where
    positions : Nat -> List Nat
    positions Z = []
    positions (S n) = positions n ++ [n]
    rowCols : Nat -> List (Expr ctx TyInt8)
    rowCols p = case lookupRow ctx p of
      RowMissing => []
      RowFound h r => concatMap (\i => case lookupColAt h i of
        ColFound t c => case decEq t TyInt8 of
          Yes Refl => [ECol r c]
          No _ => []
        ColMissing => []) (positions (length (attributes h)))

eqInt8 : Expr ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
eqInt8 a b = case applyFn (FnCompare CmpEq TyInt8) [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b] of
  Found x => case asTyped TyBool x of
    IsTyped e => e
    NotTyped _ => ELit TyBool (LitBool False)
  Missing => ELit TyBool (LitBool False)

-- The selections the checks use over a context: none, and one equality per pair of columns.
selections : (ctx : List (Heading R)) -> List (List (Expr ctx TyBool))
selections ctx = [] :: [[eqInt8 x y] | x <- columns ctx, y <- columns ctx]

------------------------------------------------------------------------------------------------------------------------
-- The rows a term reads, from its terms' column lists (independent of masks)
------------------------------------------------------------------------------------------------------------------------

-- The correlation rows (positions >= n, less n) the pairs read.
outerRows : Nat -> List (Nat, Nat) -> List Nat
outerRows n cols = nub (map (\(r, _) => minus r n) (filter (\(r, _) => r >= n) cols))

projCols : Proj ctx fs -> List (Nat, Nat)
projCols ProjNil = []
projCols (ProjCons e rest) = exprCols e ++ projCols rest

atomsN : Atoms renv cenv out -> Nat
atomsN AtomsNil = Z
atomsN (AtomsSnoc rest _) = S (atomsN rest)
atomsN (AtomsBuiltin rest _ _) = S (atomsN rest)

callCols : Atoms renv cenv out -> List Nat
callCols _ = []

mutual
  readRows : Rel renv cenv h -> List Nat
  readRows (Join _ atoms sel p _ _) =
    let n = atomsN atoms in nub (callCols atoms ++ outerRows n (concatMap exprCols sel ++ projCols p))
  readRows (GroupBy _ input _ _) = readRows input
  readRows (OrderLimit input _ _) = readRows input
  readRows (FacetUnion a b rest _) = nub (readRows a ++ readRows b ++ armsRows rest)
  readRows (Fix base arm _) = nub (readRows base ++ readRows arm)
  readRows (Let bound body _) = nub (readRows bound ++ readRows body)
  readRows (DJoin _ left right out _) = nub (readRows left ++ outerOf 1 (readRows right) ++ doutRows out)

  armsRows : List (Rel renv cenv h) -> List Nat
  armsRows [] = []
  armsRows (a :: as) = readRows a ++ armsRows as

  doutRows : DOut k cenv l r h -> List Nat
  doutRows (InnerOut _ p) = outerRows 2 (projCols p)
  doutRows _ = []

  outerOf : Nat -> List Nat -> List Nat
  outerOf n rows = map (\r => minus r n) (filter (\r => r >= n) rows)

maskRows : Nat -> Rel renv cenv h -> List Nat
maskRows width r = filter (maskHas (relMask r)) (take width [0, 1, 2, 3, 4])

sameRows : List Nat -> List Nat -> Bool
sameRows xs ys = sort (nub xs) == sort (nub ys)

------------------------------------------------------------------------------------------------------------------------
-- Terms
------------------------------------------------------------------------------------------------------------------------

-- Regions over P and Q (zero, one or two atoms) with every selection over their rows and the context.
regions : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
regions cenv =
  [mkJoin hT AtomsNil s ProjNil SetHead | s <- selections cenv]
  ++ [mkJoin hT (AtomsSnoc AtomsNil (AtomRel refP)) s ProjNil BagHead | s <- selections (hP :: cenv)]
  ++ [mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refP)) (AtomRel refQ)) s ProjNil SetHead
     | s <- selections (hQ :: hP :: cenv)]

-- Dependent joins of a region over P with each region under P's row, and lets and unions of them.
composites : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
composites cenv =
  let lefts = take 3 (regions cenv)
      rights = regions (hT :: cenv) in
  [mkDJoin DSemi l r SemiOut | l <- lefts, r <- rights]
  ++ [mkDJoin DAnti l r AntiOut | l <- lefts, r <- take 4 rights]
  ++ [mkFacetUnion a b [] | a <- take 4 (regions cenv), b <- take 4 (regions cenv)]

correlations : List (List (Heading R))
correlations = [[], [hP], [hQ, hP]]

record Failure where
  constructor MkFailure
  property : String
  input : String

failIf : Bool -> String -> String -> List Failure
failIf bad p i = if bad then [MkFailure p i] else []

checkTerm : (cenv : List (Heading R)) -> Nat -> Rel [] cenv LogicalTest.hT -> List Failure
checkTerm cenv i r =
  let w = length cenv
      label = "context depth " ++ show w ++ ", term " ++ show i in
  failIf (not (sameRows (maskRows w r) (readRows r))) "mask = rows read" label
  ++ (let wide = thinRel {c' = hQ :: cenv} (Drop ThinId) r in
      (case strengthenRel (Thinned (Drop ThinId)) wide of
            StrongRel back => failIf (not (relMask back == relMask r)) "strengthenRel undoes thinRel" label
            RelReadsDropped => [MkFailure "strengthenRel undoes thinRel" label]))

maskFailures : List Failure
maskFailures = concatMap (\cenv => concatMap (\(i, r) => checkTerm cenv i r) (zip [0 .. 10000] (regions cenv ++ composites cenv))) correlations

------------------------------------------------------------------------------------------------------------------------
-- Equality and interning
------------------------------------------------------------------------------------------------------------------------

ctxPQ : List (Heading R)
ctxPQ = [hQ, hP]

termSet : List (AnyExpr LogicalTest.ctxPQ)
termSet =
  map (MkAnyExpr TyInt8) (columns ctxPQ)
  ++ [ MkAnyExpr TyInt8 (EParam "x" TyInt8), MkAnyExpr TyInt4 (EParam "x" TyInt4)
     , MkAnyExpr TyInt8 (ELit TyInt8 (LitInteger 1)), MkAnyExpr TyInt4 (ELit TyInt4 (LitInteger 1))
     , MkAnyExpr (TyNumeric NumericAny) (ELit (TyNumeric NumericAny) (LitDecimal "1.0"))
     , MkAnyExpr (TyNumeric (NumericFixed 10 2 Refl)) (ELit (TyNumeric (NumericFixed 10 2 Refl)) (LitDecimal "1.0"))
     , MkAnyExpr TyText (ELit TyText (LitText "a")), MkAnyExpr TyText (ELit TyText (LitText "1:a"))
     , MkAnyExpr TyTimestamp ETransactionTime ]
  ++ [MkAnyExpr TyBool (eqInt8 a b) | a <- columns ctxPQ, b <- columns ctxPQ]

-- Structural equality written out case by case (the reference the key is checked against).
refEq : {ctx : List (Heading R)} -> AnyExpr ctx -> AnyExpr ctx -> Bool
refEq (MkAnyExpr t1 e1) (MkAnyExpr t2 e2) = t1 == t2 && exprCols e1 == exprCols e2 && shape e1 == shape e2
  where
    shape : Expr ctx t -> String
    shape (ECol _ _) = "col"
    shape (EParam n t) = "param " ++ n ++ " " ++ spellingText (spellIn spellR t)
    shape (ELit t (LitInteger i)) = "int " ++ show i ++ " " ++ spellingText (spellIn spellR t)
    shape (ELit t (LitDecimal d)) = "dec " ++ d ++ " " ++ spellingText (spellIn spellR t)
    shape (ELit t (LitText s)) = "text " ++ s ++ " " ++ spellingText (spellIn spellR t)
    shape ETransactionTime = "now"
    shape (EApply f _) = "apply " ++ fnKey spellR f
    shape _ = "other"

equalityFailures : List Failure
equalityFailures =
  let indexed = zip [0 .. 100000] termSet
      vs = foldl (\acc, e => snd (internExpr (anyExpr e) acc)) emptyValues termSet in
  concatMap (\(i, a) => concatMap (\(j, b) =>
    failIf (exprEq (anyExpr a) (anyExpr b) /= refEq a b) "exprEq is structural equality" (show i ++ " vs " ++ show j)
    ++ failIf ((fst (internExpr (anyExpr a) vs) == fst (internExpr (anyExpr b) vs)) /= exprEq (anyExpr a) (anyExpr b))
         "tokens equal exactly when exprEq" (show i ++ " vs " ++ show j)) indexed) indexed

renameFailures : List Failure
renameFailures = concatMap (\(i, MkAnyExpr _ e) =>
    (case strengthenExpr (Thinned (Drop ThinId)) (thinExpr {ys = hT :: ctxPQ} (Drop ThinId) e) of
       Strong e' => failIf (not (exprEq e e')) "strengthen undoes weaken" (show i)
       ReadsDropped => [MkFailure "strengthen undoes weaken" (show i)])
    ++ failIf (not (exprEq e (substExpr (SubstThin ThinId) e))) "identity substitution" (show i))
  (zip [0 .. 100000] termSet)

termCount : Nat
termCount = sum (map (\cenv => length (regions cenv) + length (composites cenv)) correlations)

momentTy : RangeTy R
momentTy = RangeRefined momentSlot RangeInt8 Refl


-- An epoch reading of the variable x__1, printed.
epochSql : Resolution -> String
epochSql res = case identName "Web" of
  IsIdentName root => case (scalarRendered {r = R} {ar = 0} (FnTime (Epoch res)) [EUnqualCol (spell (Variable 1))]).render
                                  spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement) of
    Done e => printExpr e
    _ => "no sql"
  NotIdentName _ => "no root"

-- den's computes (Den.Lower.Schema's lease bound, Root's computed digest) resolve to the registry's functions at their
-- signatures' argument types, so a term over them types instead of reaching Build unresolved.
computeCases : List (String, Bool)
computeCases =
  [ ("plusMillis(timestamp, int8)", resolved (resolveCompute spellR layoutR Desc.Ast.FnPlusMillis [TyTimestamp, TyInt8]) (FnTime PlusMillis))
  , ("utcHour(timestamp)", resolved (resolveCompute spellR layoutR Desc.Ast.FnUtcHour [TyTimestamp]) (FnTime UtcHour))
  , ("framedSha256(text, sha256)", resolved (resolveCompute spellR layoutR Desc.Ast.FnFramedSha256 [TyText, TySha256])
                                            (Scalar.Registry.FnFramedSha256 (SendText ::: [SendSha256])))
  , ("sumDigest(sum) is a sha256, the sum's identity image", case resolveCompute spellR layoutR Desc.Ast.FnSumDigest [TySum sumSlot] of
      Found f => fnKey spellR f == fnKey spellR (Scalar.Registry.FnSumDigest (MkSumImage sumSlot (MkSlot FZ) (MkNonEmpty (MkArmImage (MkName "a" Refl) []) [])))
                   && sigReturn (scalarSig f) == TySha256
      Missing => False)
  , ("a sum holding a timestamp has no sumDigest", case resolveCompute spellR timedR Desc.Ast.FnSumDigest [TySum sumSlot] of
      Found _ => False
      Missing => True)
  , ("upper of a range of a refinement over int8 is a bound of the refinement", case resolveCompute spellR layoutR Desc.Ast.FnUpper [TyRange momentTy] of
      Found f => fnKey spellR f == fnKey spellR (FnRange Upper momentTy) && sigReturn (scalarSig f) == TyRefinement momentSlot
      Missing => False)
  , ("width of a range of a refinement over int8 is an int8", case resolveCompute spellR layoutR Desc.Ast.FnWidth [TyRange momentTy] of
      Found f => sigReturn (scalarSig f) == TyInt8
      Missing => False)
  , ("epochMicros(timestamp) is the transaction time's whole microseconds since 1970, an int8",
      resolved (resolveCompute spellR layoutR (Desc.Ast.FnEpoch ResolutionMicros) [TyTimestamp]) (FnTime (Epoch ResolutionMicros))
        && sigReturn (scalarSig {r = R} (FnTime (Epoch ResolutionMicros))) == TyInt8)
  , ("epochMillis(timestamp) is its whole milliseconds, an int8", resolved (resolveCompute spellR layoutR (Desc.Ast.FnEpoch ResolutionMillis) [TyTimestamp]) (FnTime (Epoch ResolutionMillis)))
  , ("an epoch reading at another type is no function", case resolveCompute spellR layoutR (Desc.Ast.FnEpoch ResolutionMicros) [TyDate] of
      Missing => True
      Found _ => False)
  , ("epochMicros prints timestamptz_send's microseconds since 2000 plus 1970's offset",
      epochSql ResolutionMicros == "pg_catalog.timestamptz_send(x__1)::int8 + 946684800000000")
  , ("epochMillis floors the exact milliseconds before the offset",
      epochSql ResolutionMillis == "pg_catalog.floor(pg_catalog.timestamptz_send(x__1)::int8 * 0.001)::int8 + 946684800000")
  , ("plusMillis at another type is no function", case resolveCompute spellR layoutR Desc.Ast.FnPlusMillis [TyTimestamp, TyText] of
      Missing => True
      Found _ => False)
  , ("hex(bytea) is text", resolved (resolveCompute spellR layoutR Desc.Ast.FnHex [TyBytea]) (FnText HexBytes)
      && sigReturn (scalarSig {r = R} (FnText HexBytes)) == TyText)
  , ("hex(sha256) is text", resolved (resolveCompute spellR layoutR Desc.Ast.FnHex [TySha256]) (FnText HexSha256)
      && sigReturn (scalarSig {r = R} (FnText HexSha256)) == TyText)
  , ("hex(text) is no function", case resolveCompute spellR layoutR Desc.Ast.FnHex [TyText] of
      Missing => True
      Found _ => False)
  , ("hex of two arguments is no function", case resolveCompute spellR layoutR Desc.Ast.FnHex [TyBytea, TyBytea] of
      Missing => True
      Found _ => False) ]
  where
    resolved : Lookup (ScalarFn R) -> ScalarFn R -> Bool
    resolved (Found f) g = fnKey spellR f == fnKey spellR g
    resolved Missing _ = False

-- A range of timestamps, and a range of the refinement Test.Day over date.
rangeOfTimestamp : ScalarTy R
rangeOfTimestamp = TyRange (RangeBuiltin RangeTimestamp)

dayRange : ScalarTy R
dayRange = TyRange (RangeRefined daySlot RangeDate Refl)

-- A range's SQL type is its base's built-in range, the DDL's (a range of Day over date is a daterange).
rangeCases : List (String, Bool)
rangeCases =
  [ ("a range of a refinement over date is a daterange, as its column's DDL states", case identName "Web" of
      IsIdentName root => printType (sqlTypeOf spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement) dayRange) == "daterange"
      NotIdentName _ => False) ]

-- N-SWEEP's silent wrong answers, held: a compute outside its domain (add of two texts; a timestamp range's width,
-- which PostgreSQL types interval) resolves to no function, so the typer refuses it by name.
domainCases : List (String, Bool)
domainCases =
  [ ("add(text, text) is no function", case resolveCompute spellR layoutR Desc.Ast.FnAdd [TyText, TyText] of
      Missing => True
      Found _ => False)
  , ("width of a range of timestamps is no int8 function (PostgreSQL's is an interval)",
      case resolveCompute spellR layoutR Desc.Ast.FnWidth [rangeOfTimestamp] of
        Missing => True
        Found _ => False) ]

-- A sum Test.S of the arms a and b, each of no attribute, and a row of one column `s` of it.
sumRow : Heading R
sumRow = MkHeading [MkAttribute (Authored (identLit (userNameLit "s"))) (TySum sumSlot)] Refl

sumResolver : TypeResolver R
sumResolver = MkTypeResolver scalar entry (\_ => Missing) (\_ => Undeclared) (\_, _ => Missing) spellR layoutR (\_ => Missing)
  where
    scalar : TypeDesc -> Outcome (ScalarTy R)
    scalar (TypeScalar ScalarInt8) = Done TyInt8
    scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellIn spellR TyInt8))))
    entry : UserName -> Lookup (TypeEntry R)
    entry n = if n == sumQ.name then Found (SumType sumSlot (TyEnum tagSlot) [("a", []), ("b", [])]) else Missing

nameOf : String -> Name
nameOf s = case mkName s of
  IsName n => n
  EmptyName => MkName "empty" Refl

-- `cases s of tags`, each arm the integer 1, typed over the row: the refusal codes, "admitted", or the internal error.
casesOver : List String -> String
casesOver [] = "no arm"
casesOver (t :: ts) =
  let arm = \x => MkCaseArm (nameOf x) (ExprLiteral (ValueTyped (TypeScalar ScalarInt8) "1"))
      faults = MkTermFaults (\a => UnknownAttribute (OfDecl (qual "R")) a NoNearest) (ComputedNotRowLocal (qual "R") "c") in
  case typeRowTerm sumResolver faults (qual "R") sumRow TyInt8 [] (ExprCases (ExprField (nameOf "s")) (MkNonEmpty (arm t) (map arm ts))) of
    Done _ => "admitted"
    Refused rs => joinBy " " (map refusalCode (neToList rs))
    Internal e => "internal: " ++ renderDoc (iceDoc e)

-- A case over a sum names each of its arms once: an unknown, a repeated or a missing arm is refused GZ0234, never
-- a case whose last arm stands for every other.
caseCases : List (String, Bool)
caseCases =
  [ ("a case naming each arm once is admitted", casesOver ["a", "b"] == "admitted")
  , ("a case missing an arm is refused GZ0234", casesOver ["a"] == "GZ0234")
  , ("a case naming an arm twice is refused GZ0234", casesOver ["a", "a", "b"] == "GZ0234")
  , ("a case naming an arm the sum has not is refused GZ0234", casesOver ["a", "b", "c"] == "GZ0234") ]

-- A constant Test.Rates (code text, rate int8) keyed by code, of the tuples (EUR, 2) and (USD, 1), and Test.Other of
-- the same heading, which is no constant; a program reads them under one atom, over the relation `atom` names.
ratesQ : QualName
ratesQ = qual "Rates"

ratesOver : QualName -> Heading R
ratesOver q = MkHeading [MkAttribute (Authored (identLit (userNameLit "code"))) TyText, MkAttribute (Authored (identLit (userNameLit "rate"))) TyInt8] Refl

constantResolver : TypeResolver R
constantResolver = MkTypeResolver scalar (\_ => Missing) (\_ => Missing) constant (\_, _ => Missing) spellR layoutR (\_ => Missing)
  where
    scalar : TypeDesc -> Outcome (ScalarTy R)
    scalar (TypeScalar ScalarInt8) = Done TyInt8
    scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellIn spellR TyInt8))))
    constant : Name -> ConstantOf R
    constant n = if n.text == ratesQ.name.userNameText
      then IsConstant (MkConstantEntry ratesQ (ratesOver ratesQ) (MkNonEmpty FZ [])
             [LitCons (LitText "EUR") (LitCons (LitTyped "2") LitNil), LitCons (LitText "USD") (LitCons (LitTyped "1") LitNil)])
      else if n.text == "Other" then NotConstant (qual "Other") else Undeclared

-- A program term over one atom of `atom`, with the text parameter `p`: the refusal codes, "admitted" with what it
-- types to (a literal's text, a column, or another term), or the internal error.
inProgram : QualName -> ExprDesc -> String
inProgram atom x =
  let env = MkTermEnv (InProgram ReadsNoClaim) constantResolver "Test" (RegionAtoms 1 0 [(OfDecl atom, ratesOver atom)] NoAtoms)
              Missing Missing Missing (singletonMap (MkName "p" Refl) TyText) emptyMap [] [] [] in
  case inferRaw env [ratesOver atom] x of
    Done (Typed (MkAnyExpr _ (ELit _ (LitTyped t)))) => "literal " ++ t
    Done (Typed (MkAnyExpr _ (ECol _ _))) => "column"
    Done (Typed (MkAnyExpr TyBool _)) => "boolean"
    Done _ => "admitted"
    Refused rs => joinBy " " (map refusalCode (neToList rs))
    Internal e => "internal: " ++ renderDoc (iceDoc e)

lit : (s : String) -> {auto 0 ok : hasNul s = False} -> ExprDesc
lit s = ExprLiteral (ValueText (pgText s))

-- constantAt yields the attribute of its key's tuple only where the key is proved held (a literal key a tuple holds,
-- or the key attributes of an atom over the constant itself), refused GZ0235 otherwise; constantHas needs no proof.
constantCases : List (String, Bool)
constantCases =
  [ ("constantAt by a literal key a tuple holds is that tuple's attribute",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (lit "EUR") [])) == "literal 2")
  , ("constantAt by a literal key no tuple holds is refused GZ0235",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (lit "GBP") [])) == "GZ0235")
  , ("constantAt by a parameter is refused GZ0235 (the key is not proved held)",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (ExprParam (nameOf "p")) [])) == "GZ0235")
  , ("constantAt by the key of an atom over the constant reads that atom's attribute",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (ExprAttribute (safeNat 0) (nameOf "code")) [])) == "column")
  , ("constantAt by the key of an atom over another relation is refused GZ0235",
      inProgram (qual "Other") (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (ExprAttribute (safeNat 0) (nameOf "code")) [])) == "GZ0235")
  , ("constantAt of an attribute the constant has not is refused GZ0103",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "fee") (MkNonEmpty (lit "EUR") [])) == "GZ0103")
  , ("constantHas of no declared relation is refused GZ0105",
      inProgram ratesQ (ExprConstantHas (nameOf "Nowhere") (MkNonEmpty (lit "EUR") [])) == "GZ0105")
  , ("constantHas by a parameter is a boolean",
      inProgram ratesQ (ExprConstantHas (nameOf "Rates") (MkNonEmpty (ExprParam (nameOf "p")) [])) == "boolean")
  , ("constantHas by more key terms than the key has is refused GZ0235",
      inProgram ratesQ (ExprConstantHas (nameOf "Rates") (MkNonEmpty (lit "EUR") [lit "x"])) == "GZ0235")
  , ("constantHas of a relation that is no constant is refused GZ0235",
      inProgram ratesQ (ExprConstantHas (nameOf "Other") (MkNonEmpty (lit "EUR") [])) == "GZ0235") ]

-- Aggregate typing and named-argument typing (`ExprSumMake`, `ExprCall`, `ExprIn`) for `NumericIntegral`:
-- SUM(int8), SUM(natural), SUM(numeric(integral)), and SUM(numeric(p, s <= 0)) yield `TyNumeric NumericIntegral`
-- (exact arbitrary-precision integer); valid numeric widenings succeed via `numericInto`; invalid mismatches and
-- fractional literals emit `GZ0205` `TypeMismatch` at the exact argument path, never `GZ0920` ICE.
sumReprCases : List (String, Bool)
sumReprCases =
  [ ("aggTypingOf COUNT(*) is natural", aggResult AggCount TyInt8 == Found TyNatural)
  , ("aggTypingOf SUM(int2) is int8", aggResult AggSum TyInt2 == Found TyInt8)
  , ("aggTypingOf SUM(int4) is int8", aggResult AggSum TyInt4 == Found TyInt8)
  , ("aggTypingOf SUM(int8) is NumericIntegral", aggResult AggSum TyInt8 == Found (TyNumeric NumericIntegral))
  , ("aggTypingOf SUM(natural) is NumericIntegral", aggResult AggSum TyNatural == Found (TyNumeric NumericIntegral))
  , ("aggTypingOf SUM(NumericIntegral) is NumericIntegral", aggResult AggSum (TyNumeric NumericIntegral) == Found (TyNumeric NumericIntegral))
  , ("aggTypingOf SUM(numeric(20, 0)) is NumericIntegral", aggResult AggSum (TyNumeric (NumericFixed 20 0 Refl)) == Found (TyNumeric NumericIntegral))
  , ("aggTypingOf SUM(numeric(5, -2)) is NumericIntegral", aggResult AggSum (TyNumeric (NumericFixed 5 (-2) Refl)) == Found (TyNumeric NumericIntegral))
  , ("aggTypingOf SUM(numeric(5, 2)) is NumericAny", aggResult AggSum (TyNumeric (NumericFixed 5 2 Refl)) == Found (TyNumeric NumericAny))
  , ("aggTypingOf SUM(NumericAny) is NumericAny", aggResult AggSum (TyNumeric NumericAny) == Found (TyNumeric NumericAny))
  , ("aggAt widens SUM(int8) to NumericAny", sumFits TyInt8 (TyNumeric NumericAny))
  , ("aggAt holds SUM(int8) at NumericIntegral", sumFits TyInt8 (TyNumeric NumericIntegral))
  , ("aggAt refuses SUM(int8) narrowed to int8", not (sumFits TyInt8 TyInt8))
  , ("aggAt refuses SUM(int8) narrowed to numeric(20, 0)", not (sumFits TyInt8 (TyNumeric (NumericFixed 20 0 Refl))))
  , ("aggAt refuses SUM(NumericAny) narrowed to NumericIntegral", not (sumFits (TyNumeric NumericAny) (TyNumeric NumericIntegral)))
  , ("ExprSumMake exact NumericIntegral matches worked.seconds",
      typeCheck (ExprSumMake (nameOf "S") (nameOf "worked") [MkArgument (nameOf "seconds") (ExprParam (nameOf "ni"))]) == "ok")
  , ("ExprSumMake widens NumericIntegral -> NumericAny cleanly",
      typeCheck (ExprSumMake (nameOf "S") (nameOf "approx") [MkArgument (nameOf "amount") (ExprParam (nameOf "ni"))]) == "ok")
  , ("ExprSumMake widens numeric(20, 0) -> NumericIntegral cleanly",
      typeCheck (ExprSumMake (nameOf "S") (nameOf "worked") [MkArgument (nameOf "seconds") (ExprParam (nameOf "n20"))]) == "ok")
  , ("ExprSumMake admits integer literal into NumericIntegral",
      checkIntLit "42" (\v => ExprSumMake (nameOf "S") (nameOf "worked") [MkArgument (nameOf "seconds") (ExprLiteral v)]) == "ok")
  , ("ExprSumMake refuses NumericAny -> NumericIntegral with GZ0205 at exact path (never GZ0920)",
      typeCheck (ExprSumMake (nameOf "S") (nameOf "worked") [MkArgument (nameOf "seconds") (ExprParam (nameOf "na"))]) == "refused:GZ0205@attributes.0.value")
  , ("ExprSumMake refuses int8 -> NumericIntegral with GZ0205 at exact path (never GZ0920)",
      typeCheck (ExprSumMake (nameOf "S") (nameOf "worked") [MkArgument (nameOf "seconds") (ExprParam (nameOf "i8"))]) == "refused:GZ0205@attributes.0.value")
  , ("ExprSumMake refuses decimal literal 1.5 into NumericIntegral with GZ0205",
      checkDecLit "1.5" (\v => ExprSumMake (nameOf "S") (nameOf "worked") [MkArgument (nameOf "seconds") (ExprLiteral v)]) == "refused:GZ0205@attributes.0.value")
  , ("ExprSumMake refuses unknown attribute with GZ0103 at argument path",
      typeCheck (ExprSumMake (nameOf "S") (nameOf "worked") [MkArgument (nameOf "bogus") (ExprParam (nameOf "ni"))]) == "refused:GZ0103@attributes.0")
  , ("ExprCall widens NumericIntegral -> NumericAny cleanly",
      typeCheck (ExprCall (nameOf "fn") [MkArgument (nameOf "x") (ExprParam (nameOf "ni")), MkArgument (nameOf "y") (ExprParam (nameOf "ni"))]) == "ok")
  , ("ExprCall refuses NumericAny -> NumericIntegral with GZ0205 at exact arg path (never GZ0920)",
      typeCheck (ExprCall (nameOf "fn") [MkArgument (nameOf "x") (ExprParam (nameOf "na")), MkArgument (nameOf "y") (ExprParam (nameOf "na"))]) == "refused:GZ0205@args.0.value")
  , ("ExprIn admits NumericIntegral literal in NumericAny list",
      typeCheck (ExprIn (ExprParam (nameOf "na")) (MkNonEmpty (ValueTyped (TypeNumeric PrecisionIntegral) "5") [])) == "ok")
  , ("ExprIn refuses NumericAny typed literal in NumericIntegral list with GZ0205 (never GZ0920)",
      typeCheck (ExprIn (ExprParam (nameOf "ni")) (MkNonEmpty (ValueTyped (TypeNumeric PrecisionAny) "1.5") [])) == "refused:GZ0205@values.0")
  , ("ExprIn refuses decimal literal 1.5 in NumericIntegral list with GZ0205",
      checkDecLit "1.5" (\v => ExprIn (ExprParam (nameOf "ni")) (MkNonEmpty v [])) == "refused:GZ0205@values.0") ]
  where
    aggResult : AggFn -> ScalarTy R -> Lookup (ScalarTy R)
    aggResult fn t = case aggTypingOf spellR fn t t of
      AggDefined res _ => Found res
      AggUndefined => Missing
    sumFits : ScalarTy R -> ScalarTy R -> Bool
    sumFits arg target = case aggTypingOf spellR AggSum arg arg of
      AggDefined res typing => case aggAt AggSum arg res typing target of
        AggFits _ => True
        AggDiffers => False
      AggUndefined => False
    segText : JsonSegment -> String
    segText (AtKey k) = k
    segText (AtIndex i) = show i
    pathText : RefusalAt -> String
    pathText (InDescription ps) = joinBy "." (map segText ps)
    pathText _ = "other"
    sumResolver : TypeResolver R
    sumResolver = MkTypeResolver scalar entry fn (\_ => Undeclared) (\_, _ => Missing) spellR layoutR (\_ => Missing)
      where
        scalar : TypeDesc -> Outcome (ScalarTy R)
        scalar (TypeScalar ScalarInt8) = Done TyInt8
        scalar (TypeNumeric PrecisionAny) = Done (TyNumeric NumericAny)
        scalar (TypeNumeric PrecisionIntegral) = Done (TyNumeric NumericIntegral)
        scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellIn spellR TyInt8))))
        entry : UserName -> Lookup (TypeEntry R)
        entry u = if u.userNameText == "S"
          then Found (SumType sumSlot (TyEnum tagSlot)
                 [ ("worked", [("seconds", TyNumeric NumericIntegral)])
                 , ("approx", [("amount", TyNumeric NumericAny)]) ])
          else Missing
        fn : String -> Lookup (FunctionSig R)
        fn "fn" = Found (MkFunctionSig [("x", TyNumeric NumericIntegral), ("y", TyNumeric NumericAny)] (ReturnsScalarTy (TyNumeric NumericIntegral)))
        fn _ = Missing
    sumParams : TotalMap Name (ScalarTy R)
    sumParams = mapFromList
      [ (nameOf "ni", TyNumeric NumericIntegral)
      , (nameOf "na", TyNumeric NumericAny)
      , (nameOf "n20", TyNumeric (NumericFixed 20 0 Refl))
      , (nameOf "i8", TyInt8) ]
    typeCheck : ExprDesc -> String
    typeCheck x =
      let env = MkTermEnv (InProgram ReadsNoClaim) sumResolver "Test" NoAtoms Missing Missing Missing sumParams emptyMap [] [] [] in
      case inferRaw env [] x of
        Done _ => "ok"
        Refused (MkNonEmpty r _) => "refused:" ++ refusalCode r ++ "@" ++ pathText r.at
        Internal e => "internal:" ++ renderDoc (iceDoc e)
    checkIntLit : String -> (ValueDesc -> ExprDesc) -> String
    checkIntLit s mk = case decEq (isIntegerText s) True of
      Yes p => typeCheck (mk (ValueInteger (MkIntegerText s p)))
      No _ => "invalid-int-lit"
    checkDecLit : String -> (ValueDesc -> ExprDesc) -> String
    checkDecLit s mk = case decEq (isDecimalText s) True of
      Yes p => typeCheck (mk (ValueDecimal (MkDecimalText s p)))
      No _ => "invalid-dec-lit"

hClock : Heading R
hClock = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "chk"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "id"))) TyInt4
  , MkAttribute (Authored (identLit (userNameLit "n"))) TyInt4
  , MkAttribute (Authored (identLit (userNameLit "prior"))) TyInt8 ] Refl

hClockIn : Heading R
hClockIn = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "chk"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "id"))) TyInt4
  , MkAttribute (Authored (identLit (userNameLit "n"))) TyInt4 ] Refl

putSiteExcludesComputed : Bool
putSiteExcludesComputed =
  let idAttr = Authored (identLit (userNameLit "id"))
      nAttr = Authored (identLit (userNameLit "n"))
      ref : RelRef LogicalTest.hClock
      ref = MkRelRef (qual "Clock") hClock (MkNonEmpty (MkNonEmpty 1 []) []) []
      inRef : RelRef LogicalTest.hClockIn
      inRef = MkRelRef (qual "ClockIn") hClockIn (MkNonEmpty (MkNonEmpty 1 []) []) []
      inp : Rel {r = R} [] [] LogicalTest.hClockIn
      inp = mkJoin hClockIn (AtomsSnoc AtomsNil (AtomRel inRef)) [] (identityProj {ctx = []} hClockIn) BagHead
      asg : Assignment {r = R} [LogicalTest.hClockIn] (attributes LogicalTest.hClock)
      asg = AssignChecked (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl))
              (AssignFrom (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt4 Refl))
                (AssignFrom (ECol (MkRowIx 0 Refl) (MkColIx 2 TyInt4 Refl))
                  (AssignFilled AssignNil)))
      ch : Change R []
      ch = MkChange PutOp hClock ref hClockIn inp [] asg in
  case siteOf ch of
    PutSite _ [k] [s] => k == idAttr && s == nAttr
    _ => False

typingSafetyCases : List (String, Bool)
typingSafetyCases =
  -- Bonus 8x GZ0249: constant pattern literals (g.pattern(...).of(...))
  [ ("g.matches admits constant pattern literal (fastMathSubject shape, GZ0249)",
      typeCheck (ExprCompute Desc.Ast.FnMatches
        [ ExprParam (nameOf "txt")
        , ExprLiteral (ValueTyped (TypePattern []) "^[^a-z0-9]*f[^a-z0-9]*a[^a-z0-9]*s[^a-z0-9]*t[^a-z0-9]*m[^a-z0-9]*a[^a-z0-9]*t[^a-z0-9]*h(.|\\n)*$") ]) == "ok")
  , ("g.matches admits case-insensitive constant pattern literal",
      typeCheck (ExprCompute Desc.Ast.FnMatches [ExprParam (nameOf "txt"), ExprLiteral (ValueTyped (TypePattern [MatchCaseless]) "abc")]) == "ok")
  , ("pattern literal restating flags (?i) is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypePattern []) "(?i)abc")) == "refused:GZ0102@")
  , ("pattern literal with ARE director *** is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypePattern []) "***:abc")) == "refused:GZ0102@")
  , ("pattern literal containing NUL is refused GZ0207 (never ICE)",
      typeCheck (ExprLiteral (ValueTyped (TypePattern []) "a\0b")) == "refused:GZ0207@")
  -- S5/0002: FnRangeOf uses termFor instead of argsAt (never GZ0920 ICE)
  , ("FnRangeOf refuses mismatched typed endpoints with GZ0205 (never GZ0920)",
      typeCheck (ExprCompute Desc.Ast.FnRangeOf [ExprParam (nameOf "i4"), ExprParam (nameOf "i8")]) == "refused:GZ0205@args.1")
  , ("FnRangeOf admits successor int8 bounds (i8, i8 + 1)",
      checkIntLit "1" (\one => ExprCompute Desc.Ast.FnRangeOf [ExprParam (nameOf "i8"), ExprCompute Desc.Ast.FnAdd [ExprParam (nameOf "i8"), ExprLiteral one]]) == "ok")
  -- S2 F20c + Gate-4 #2: ExprIn / eqIdentity gate (discrete ranges have value-identity =; continuous ranges do not)
  , ("ExprIn on float8 is refused GZ0090 EqualityOfType",
      typeCheck (ExprIn (ExprParam (nameOf "f8")) (MkNonEmpty (ValueTyped (TypeScalar ScalarFloat8) "0") [])) == "refused:GZ0090@")
  , ("ExprIn on continuous numrange is refused GZ0090 EqualityOfType",
      typeCheck (ExprIn (ExprParam (nameOf "nrng")) (MkNonEmpty (ValueTyped (TypeRange (TypeNumeric PrecisionAny)) "[1,2)") [])) == "refused:GZ0090@")
  , ("ExprIn on continuous tstzrange is refused GZ0090 EqualityOfType",
      typeCheck (ExprIn (ExprParam (nameOf "trng")) (MkNonEmpty (ValueTyped (TypeRange (TypeScalar ScalarTimestamp)) "[2026-01-01T00:00:00Z,2026-01-02T00:00:00Z)") [])) == "refused:GZ0090@")
  , ("ExprIn on discrete int4range is admitted",
      typeCheck (ExprIn (ExprParam (nameOf "rng")) (MkNonEmpty (ValueTyped (TypeRange (TypeScalar ScalarInt4)) "[1,2)") [])) == "ok")
  , ("ExprCompare eq on discrete refined int8range (Moment) is admitted",
      typeCheck (ExprCompare CompareEq (ExprParam (nameOf "mrng")) (ExprParam (nameOf "mrng"))) == "ok")
  , ("ExprCompare eq on discrete daterange is admitted",
      typeCheck (ExprCompare CompareEq (ExprParam (nameOf "drng")) (ExprParam (nameOf "drng"))) == "ok")
  , ("ExprCompare eq on continuous numrange is refused GZ0090 EqualityOfType",
      typeCheck (ExprCompare CompareEq (ExprParam (nameOf "nrng")) (ExprParam (nameOf "nrng"))) == "refused:GZ0090@")
  , ("ExprIn on vector is refused GZ0090 EqualityOfType",
      typeCheck (ExprIn (ExprParam (nameOf "vec")) (MkNonEmpty (ValueTyped (TypeVector (MkSafeInt 2 Refl)) "[1,2]") [])) == "refused:GZ0090@")
  , ("ExprIn on int4 with valid integer is admitted",
      checkIntLit "7" (\v => ExprIn (ExprParam (nameOf "i4")) (MkNonEmpty v [])) == "ok")
  , ("ExprIn on enum with declared handle is admitted",
      typeCheck (ExprIn (ExprParam (nameOf "tag")) (MkNonEmpty (ValueTyped (TypeEnum (nameOf "Tag") SubsetEvery) "a") [])) == "ok")
  , ("ExprIn on enum with undeclared handle is refused GZ0102 at values.0 (never ICE)",
      typeCheck (ExprIn (ExprParam (nameOf "tag")) (MkNonEmpty (ValueTyped (TypeEnum (nameOf "Tag") SubsetEvery) "Bogus") [])) == "refused:GZ0102@values.0")
  -- S2 F7: ValueTyped & litFits validation
  , ("ValueTyped natural -1 is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarNatural) "-1")) == "refused:GZ0102@")
  , ("ValueTyped natural 0 is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarNatural) "0")) == "ok")
  , ("ValueTyped int2 40000 is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarInt2) "40000")) == "refused:GZ0102@")
  , ("ValueTyped int4 -2147483648 is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarInt4) "-2147483648")) == "ok")
  , ("ValueTyped range empty is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarInt4)) "empty")) == "refused:GZ0102@")
  , ("ValueTyped range (,5) is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarInt4)) "(,5)")) == "refused:GZ0102@")
  , ("ValueTyped range [5,1] is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarInt4)) "[5,1]")) == "refused:GZ0102@")
  , ("ValueTyped discrete empty range (1,2) is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarInt4)) "(1,2)")) == "refused:GZ0102@")
  , ("ValueTyped range [1,2) is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarInt4)) "[1,2)")) == "ok")
  , ("ValueTyped range [1,1] is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarInt4)) "[1,1]")) == "ok")
  , ("ValueTyped date range with infinity is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarDate)) "[2026-01-01,infinity)")) == "refused:GZ0102@")
  , ("ValueTyped leap-day date range is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeScalar ScalarDate)) "[2024-02-29,2024-03-01)")) == "ok")
  , ("ValueTyped undeclared enum handle is refused GZ0102 (never ICE)",
      typeCheck (ExprLiteral (ValueTyped (TypeEnum (nameOf "Tag") SubsetEvery) "Bogus")) == "refused:GZ0102@")
  , ("ValueTyped declared enum handle is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeEnum (nameOf "Tag") SubsetEvery) "a")) == "ok")
  , ("ValueTyped non-int at int refinement is refused GZ0206",
      typeCheck (ExprLiteral (ValueTyped (TypeRefinement (nameOf "Moment")) "not_an_int")) == "refused:GZ0206@")
  , ("ValueTyped out-of-interval int at Moment refinement is refused GZ0206",
      typeCheck (ExprLiteral (ValueTyped (TypeRefinement (nameOf "Moment")) "-5")) == "refused:GZ0206@")
  , ("ValueTyped valid int at Moment refinement is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeRefinement (nameOf "Moment")) "42")) == "ok")
  , ("untyped boolean compared to Moment refinement is refused GZ0205 (no refinement wildcard)",
      typeCheck (ExprCompare CompareEq (ExprParam (nameOf "mom")) (ExprLiteral (ValueBoolean True))) == "refused:GZ0205@")
  , ("ValueTyped non-leap Feb 29 date is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarDate) "2026-02-29")) == "refused:GZ0102@")
  , ("ValueTyped infinity date is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarDate) "infinity")) == "refused:GZ0102@")
  , ("ValueTyped bad uuid is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarUuid) "not-a-uuid")) == "refused:GZ0102@")
  , ("ValueTyped short sha256 is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarSha256) "\\xdead")) == "refused:GZ0102@")
  , ("ValueTyped cidr with non-zero host bits is refused GZ0102",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarCidr) "192.168.1.1/24")) == "refused:GZ0102@")
  , ("ValueTyped valid cidr 192.168.1.0/24 is admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarCidr) "192.168.1.0/24")) == "ok")
  , ("ValueTyped float8 -Infinity and Infinity (isFinite) are admitted",
      typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarFloat8) "-Infinity")) == "ok"
      && typeCheck (ExprLiteral (ValueTyped (TypeScalar ScalarFloat8) "Infinity")) == "ok")
  , ("ValueTyped text containing NUL is refused GZ0207 (never ICE)",
      typeCheck (ExprLiteral (ValueTyped (TypeText [] BytesUnbounded) "a\0b")) == "refused:GZ0207@")
  -- PutSite setCols excludes AssignFilled and AssignChecked (GENERATED ALWAYS computed columns), keeping stored non-key AssignFrom
  , ("PutOp siteOf excludes AssignFilled and AssignChecked computed columns from PutSite setCols",
      putSiteExcludesComputed)
  -- PostgreSQL 19 numeric digit bounds (131072 integer digits, 16383 fraction digits)
  , ("ValueTyped numeric any admits 131072 integer digits",
      typeCheck (ExprLiteral (ValueTyped (TypeNumeric PrecisionAny) intAtLimit)) == "ok")
  , ("ValueTyped numeric any refuses 131073 integer digits with GZ0102 naming 131072",
      isRefusedWith "GZ0102" "" "131072" (ExprLiteral (ValueTyped (TypeNumeric PrecisionAny) intPastLimit)))
  , ("ValueTyped numeric any refuses -131073 integer digits at nested compare right with GZ0102 naming 131072",
      isRefusedWith "GZ0102" "right" "131072"
        (ExprCompare CompareEq (ExprParam (nameOf "na")) (ExprLiteral (ValueTyped (TypeNumeric PrecisionAny) ("-" ++ intPastLimit)))))
  , ("ValueTyped numeric any admits 16383 fraction digits",
      typeCheck (ExprLiteral (ValueTyped (TypeNumeric PrecisionAny) fracAtLimit)) == "ok")
  , ("ValueTyped numeric any refuses 16384 fraction digits with GZ0102 naming 16383",
      isRefusedWith "GZ0102" "" "16383" (ExprLiteral (ValueTyped (TypeNumeric PrecisionAny) fracPastLimit)))
  , ("ValueTyped numeric any admits 131072 integer + 16383 fraction digits together",
      typeCheck (ExprLiteral (ValueTyped (TypeNumeric PrecisionAny) (intAtLimit ++ "." ++ zeros16383))) == "ok")
  , ("ValueTyped numeric integral admits 131072 digits",
      typeCheck (ExprLiteral (ValueTyped (TypeNumeric PrecisionIntegral) intAtLimit)) == "ok")
  , ("ValueTyped numeric integral refuses 131073 digits with GZ0102 naming 131072",
      isRefusedWith "GZ0102" "" "131072" (ExprLiteral (ValueTyped (TypeNumeric PrecisionIntegral) intPastLimit)))
  , ("ValueTyped numeric(10, 2) refuses 16384 trailing fraction zeros with GZ0102 naming 16383",
      isRefusedWith "GZ0102" "" "16383"
        (ExprLiteral (ValueTyped (TypeNumeric (PrecisionFixed (MkSafeInt 10 Refl) (MkSafeInt 2 Refl))) fracPastLimit)))
  , ("ValueTyped numeric range admits 131072-digit and 16383-fraction endpoints",
      typeCheck (ExprLiteral (ValueTyped (TypeRange (TypeNumeric PrecisionAny)) ("[" ++ fracAtLimit ++ "," ++ intAtLimit ++ "]"))) == "ok")
  , ("ValueTyped numeric range refuses 131073-digit endpoint with GZ0102 naming 131072",
      isRefusedWith "GZ0102" "" "131072"
        (ExprLiteral (ValueTyped (TypeRange (TypeNumeric PrecisionAny)) ("[0," ++ intPastLimit ++ "]"))))
  , ("ValueTyped numeric range refuses 16384-fraction endpoint with GZ0102 naming 16383",
      isRefusedWith "GZ0102" "" "16383"
        (ExprLiteral (ValueTyped (TypeRange (TypeNumeric PrecisionAny)) ("[" ++ fracPastLimit ++ ",1]"))))
  , ("untyped ValueInteger of 131073 digits in ExprCompare right is refused GZ0102 at right naming 131072",
      checkIntLitWith "GZ0102" "right" "131072" intPastLimit
        (\v => ExprCompare CompareEq (ExprParam (nameOf "na")) (ExprLiteral v)))
  , ("untyped ValueDecimal of 16384 fraction digits in ExprIn values.0 is refused GZ0102 at values.0 naming 16383",
      checkDecLitWith "GZ0102" "values.0" "16383" fracPastLimit
        (\v => ExprIn (ExprParam (nameOf "na")) (MkNonEmpty v []))) ]
  where
    repeatZero : Nat -> String
    repeatZero n = pack (replicate n '0')
    zeros16383 : String
    zeros16383 = repeatZero 16383
    intAtLimit : String
    intAtLimit = "1" ++ repeatZero 131071
    intPastLimit : String
    intPastLimit = "1" ++ repeatZero 131072
    fracAtLimit : String
    fracAtLimit = "0." ++ zeros16383
    fracPastLimit : String
    fracPastLimit = "0." ++ repeatZero 16384
    segText : JsonSegment -> String
    segText (AtKey k) = k
    segText (AtIndex i) = show i
    pathText : RefusalAt -> String
    pathText (InDescription ps) = joinBy "." (map segText ps)
    pathText _ = "other"
    safetyLayout : SumLayout R
    safetyLayout = MkSumLayout 1
      (\_ => Found (MkSumShape tagSlot (MkNonEmpty (MkName "a" Refl, []) [(MkName "b" Refl, [])])))
      (\_ => Found (MkNonEmpty (MkName "a" Refl) [MkName "b" Refl]))
    safetyResolver : TypeResolver R
    safetyResolver = MkTypeResolver scalar entry (\_ => Missing) (\_ => Undeclared) (\_, _ => Missing) spellR safetyLayout (\_ => Missing)
      where
        scalar : TypeDesc -> Outcome (ScalarTy R)
        scalar (TypeScalar ScalarInt2) = Done TyInt2
        scalar (TypeScalar ScalarInt4) = Done TyInt4
        scalar (TypeScalar ScalarInt8) = Done TyInt8
        scalar (TypeScalar ScalarNatural) = Done TyNatural
        scalar (TypeScalar ScalarFloat8) = Done TyFloat8
        scalar (TypeScalar ScalarDate) = Done TyDate
        scalar (TypeScalar ScalarUuid) = Done TyUuid
        scalar (TypeScalar ScalarSha256) = Done TySha256
        scalar (TypeScalar ScalarCidr) = Done TyCidr
        scalar (TypeNumeric PrecisionAny) = Done (TyNumeric NumericAny)
        scalar (TypeNumeric PrecisionIntegral) = Done (TyNumeric NumericIntegral)
        scalar (TypeNumeric (PrecisionFixed _ _)) = Done (TyNumeric (NumericFixed 10 2 Refl))
        scalar (TypeText _ _) = Done TyText
        scalar (TypeRange (TypeScalar ScalarInt4)) = Done (TyRange (RangeBuiltin RangeInt4))
        scalar (TypeRange (TypeScalar ScalarDate)) = Done (TyRange (RangeBuiltin RangeDate))
        scalar (TypeRange (TypeNumeric _)) = Done (TyRange (RangeBuiltin RangeNumeric))
        scalar (TypeRange (TypeScalar ScalarTimestamp)) = Done (TyRange (RangeBuiltin RangeTimestamp))
        scalar (TypeVector _) = Done (TyVector 2 Refl)
        scalar (TypeEnum _ _) = Done (TyEnum tagSlot)
        scalar (TypeRefinement _) = Done (TyRefinement momentSlot)
        scalar (TypePattern _) = Refused (MkNonEmpty (MkRefusal (InDescription []) PatternOutsideParameter) [])
        scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellIn spellR TyInt8))))
        entry : UserName -> Lookup (TypeEntry R)
        entry u =
          if u.userNameText == "Moment" then Found (RefinementType momentSlot True TyInt8 Widens (MkRefinementFacts (ValuesWithin 0 9223372036854775807) False))
          else if u.userNameText == "Tag" then Found (EnumType tagSlot)
          else Missing
    safetyParams : TotalMap Name (ScalarTy R)
    safetyParams = mapFromList
      [ (nameOf "txt", TyText)
      , (nameOf "i4", TyInt4)
      , (nameOf "i8", TyInt8)
      , (nameOf "f8", TyFloat8)
      , (nameOf "rng", TyRange (RangeBuiltin RangeInt4))
      , (nameOf "drng", TyRange (RangeBuiltin RangeDate))
      , (nameOf "mrng", TyRange momentTy)
      , (nameOf "nrng", TyRange (RangeBuiltin RangeNumeric))
      , (nameOf "trng", TyRange (RangeBuiltin RangeTimestamp))
      , (nameOf "vec", TyVector 2 Refl)
      , (nameOf "tag", TyEnum tagSlot)
      , (nameOf "mom", TyRefinement momentSlot)
      , (nameOf "na", TyNumeric NumericAny) ]
    typeCheck : ExprDesc -> String
    typeCheck x =
      let env = MkTermEnv (InProgram ReadsNoClaim) safetyResolver "Test" NoAtoms Missing Missing Missing safetyParams emptyMap [] [] [] in
      case inferRaw env [] x of
        Done _ => "ok"
        Refused (MkNonEmpty r _) => "refused:" ++ refusalCode r ++ "@" ++ pathText r.at
        Internal e => "internal:" ++ renderDoc (iceDoc e)
    isRefusedWith : String -> String -> String -> ExprDesc -> Bool
    isRefusedWith code path needle x =
      let env = MkTermEnv (InProgram ReadsNoClaim) safetyResolver "Test" NoAtoms Missing Missing Missing safetyParams emptyMap [] [] [] in
      case inferRaw env [] x of
        Refused (MkNonEmpty r _) =>
          refusalCode r == code && pathText r.at == path && isInfixOf needle (renderDoc (refusalDoc r.kind))
        _ => False
    checkIntLit : String -> (ValueDesc -> ExprDesc) -> String
    checkIntLit s mk = case decEq (isIntegerText s) True of
      Yes p => typeCheck (mk (ValueInteger (MkIntegerText s p)))
      No _ => "invalid-int-lit"
    checkIntLitWith : String -> String -> String -> String -> (ValueDesc -> ExprDesc) -> Bool
    checkIntLitWith code path needle s mk = case decEq (isIntegerText s) True of
      Yes p => isRefusedWith code path needle (mk (ValueInteger (MkIntegerText s p)))
      No _ => False
    checkDecLitWith : String -> String -> String -> String -> (ValueDesc -> ExprDesc) -> Bool
    checkDecLitWith code path needle s mk = case decEq (isDecimalText s) True of
      Yes p => isRefusedWith code path needle (mk (ValueDecimal (MkDecimalText s p)))
      No _ => False

computeFailures : List Failure
computeFailures = concatMap (\(label, ok) => failIf (not ok) "resolveCompute" label) (computeCases ++ domainCases ++ rangeCases)
                   ++ concatMap (\(label, ok) => failIf (not ok) "cases" label) caseCases
                   ++ concatMap (\(label, ok) => failIf (not ok) "constants" label) constantCases
                   ++ concatMap (\(label, ok) => failIf (not ok) "sumRepr" label) sumReprCases
                   ++ concatMap (\(label, ok) => failIf (not ok) "typingSafety" label) typingSafetyCases

-- Control: a write's gate stands in the empty context: a literal (and a claim, by its spec) is a term of it.
gateOfLiteral : List (Expr {r = R} [] TyBool)
gateOfLiteral = [ELit TyBool (LitBool True)]

-- bug B41 (control gateOfLiteral): an authorization gate read as a filter of the rows it gates (v1's `match(gate)`
-- inside a write's body), so a caller it refuses got `unchanged`, never a refusal. A gate is typed in the empty
-- context (WriteIR.gates : List (Expr {r = R} [] TyBool)), refused GZ004 NotPermitted before any statement: no row is there
-- for it to read.
failing "Mismatch between: Found h and Missing"
  gateOfRow : (h : Heading R) -> ColIx h TyBool -> List (Expr {r = R} [] TyBool)
  gateOfRow h c = [ECol (MkRowIx 0 Refl) c]

------------------------------------------------------------------------------------------------------------------------
-- Digest lineage: a head carries a relation's digest link exactly while it copies both fields from one linked row
------------------------------------------------------------------------------------------------------------------------

-- DT (d sha256, t text); a linked reference declares d the digest of t, a plain one declares nothing.
hDT : Heading R
hDT = MkHeading [MkAttribute (Authored (identLit (userNameLit "d"))) TySha256, MkAttribute (Authored (identLit (userNameLit "t"))) TyText] Refl

refDT : Bool -> RelRef LogicalTest.hDT
refDT linked = MkRelRef (qual "DT") hDT (MkNonEmpty (MkNonEmpty 1 []) [])
                        (if linked then [MkDigestOf DigestsText (MkColIx 0 TySha256 Refl) (MkColIx 1 TyText Refl)] else [])

copyDT : RowIx ctx LogicalTest.hDT -> RowIx ctx LogicalTest.hDT -> Proj ctx (attributes LogicalTest.hDT)
copyDT rd rt = ProjCons (ECol rd (MkColIx 0 TySha256 Refl)) (ProjCons (ECol rt (MkColIx 1 TyText Refl)) ProjNil)

oneDT : Bool -> Rel renv cenv LogicalTest.hDT
oneDT l = mkJoin hDT (AtomsSnoc AtomsNil (AtomRel (refDT l))) [] (copyDT (MkRowIx 0 Refl) (MkRowIx 0 Refl)) SetHead

-- Two atoms: the first (`deep`) is row 1, the second (`near`) row 0; each field is copied from row 1 when its flag is
-- set.
twoDT : (deep, near, dFar, tFar : Bool) -> Rel [] [] LogicalTest.hDT
twoDT deep near dFar tFar =
  mkJoin hDT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel (refDT deep))) (AtomRel (refDT near))) [] (copyDT (row dFar) (row tFar))
         BagHead
  where
    row : Bool -> RowIx [LogicalTest.hDT, LogicalTest.hDT] LogicalTest.hDT
    row False = MkRowIx 0 Refl
    row True = MkRowIx 1 Refl

letDT : Bool -> Rel [] [] LogicalTest.hDT
letDT l =
  mkLet (oneDT {renv = []} {cenv = []} l)
        (mkJoin hDT (AtomsSnoc AtomsNil (AtomLet hDT (MkLetIx 0 Refl))) [] (copyDT (MkRowIx 0 Refl) (MkRowIx 0 Refl)) BagHead)

twoLetDT : (deep, near, dFar, tFar : Bool) -> Rel [] [] LogicalTest.hDT
twoLetDT deep near dFar tFar =
  mkLet (oneDT {renv = []} {cenv = []} deep)
        (mkLet (oneDT {renv = [hDT]} {cenv = []} near)
               (mkJoin hDT (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet hDT (MkLetIx 1 Refl))) (AtomLet hDT (MkLetIx 0 Refl)))
                       [] (copyDT (row dFar) (row tFar)) BagHead))
  where
    row : Bool -> RowIx [LogicalTest.hDT, LogicalTest.hDT] LogicalTest.hDT
    row False = MkRowIx 0 Refl
    row True = MkRowIx 1 Refl

djoinInnerDT : (left, right, dLeft, tLeft : Bool) -> Rel [] [] LogicalTest.hDT
djoinInnerDT left right dLeft tLeft =
  mkDJoin DInner (oneDT {renv = []} {cenv = []} left) (oneDT {renv = []} {cenv = [hDT]} right)
          (InnerOut hDT (copyDT (row dLeft) (row tLeft)))
  where
    row : Bool -> RowIx [LogicalTest.hDT, LogicalTest.hDT] LogicalTest.hDT
    row False = MkRowIx 0 Refl
    row True = MkRowIx 1 Refl

fixDT : Bool -> Rel [] [] LogicalTest.hDT
fixDT l =
  mkFix (oneDT {renv = []} {cenv = []} l)
        (mkJoin hDT (AtomsSnoc AtomsNil (AtomLet hDT (MkLetIx 0 Refl))) [] (copyDT (MkRowIx 0 Refl) (MkRowIx 0 Refl)) SetHead)

carriesLink : Rel renv cenv LogicalTest.hDT -> Bool
carriesLink r = map (\(MkDigestOf _ d s) => (colPos d, colPos s)) (headDigests r) == [(0, 1)]

carriesNone : Rel renv cenv LogicalTest.hDT -> Bool
carriesNone r = null (headDigests r)

carries : Bool -> Rel renv cenv LogicalTest.hDT -> Bool
carries True = carriesLink
carries False = carriesNone

lineageFailures : List Failure
lineageFailures =
  concat [failIf (not (carries l (oneDT {renv = []} {cenv = []} l))) "headDigests one atom" (show l) | l <- bools]
  ++ concat [failIf (not (carries (dFar == tFar && (if dFar then deep else near)) (twoDT deep near dFar tFar)))
                    "headDigests two atoms" (show (the (List Bool) [deep, near, dFar, tFar]))
            | deep <- bools, near <- bools, dFar <- bools, tFar <- bools]
  ++ concat [failIf (not (carries (a && b) (mkFacetUnion (oneDT {renv = []} {cenv = []} a) (oneDT {renv = []} {cenv = []} b) []))) "headDigests union" (show (the (List Bool) [a, b]))
            | a <- bools, b <- bools]
  ++ concat [failIf (not (carries l (mkDJoin DSemi (oneDT {renv = []} {cenv = []} l) (oneDT {renv = []} {cenv = [hDT]} False) SemiOut)))
                    "headDigests semijoin" (show l)
            | l <- bools]
  ++ concat [failIf (not (carries l (letDT l))) "headDigests let" (show l) | l <- bools]
  ++ concat [failIf (not (carries (dFar == tFar && (if dFar then deep else near)) (twoLetDT deep near dFar tFar)))
                    "headDigests two lets" (show (the (List Bool) [deep, near, dFar, tFar]))
            | deep <- bools, near <- bools, dFar <- bools, tFar <- bools]
  ++ concat [failIf (not (carries (dLeft == tLeft && (if dLeft then left else right)) (djoinInnerDT left right dLeft tLeft)))
                    "headDigests djoin inner" (show (the (List Bool) [left, right, dLeft, tLeft]))
            | left <- bools, right <- bools, dLeft <- bools, tLeft <- bools]
  ++ concat [failIf (not (carries False (fixDT l))) "headDigests fix recursive arm" (show l) | l <- bools]
  where
    bools : List Bool
    bools = [False, True]

------------------------------------------------------------------------------------------------------------------------
-- Instantiation (instExpr, instRel): the identity, thinning, row replacement, parameters, relation parameters, renaming
------------------------------------------------------------------------------------------------------------------------

-- A relation's rendering: every atom, builtin, term and output by its spelling, each node by its tag.
es : Expr {r = R} ctx t -> String
es e = "<" ++ exprSpelling spellR e ++ ">"

builtinSig : Builtin {r = R} ctx f -> String
builtinSig (BRest a b) = "Br" ++ es a ++ es b
builtinSig (BSplit a s) = "Bs" ++ es a ++ s.text
builtinSig (BSplitLast a s) = "Bl" ++ es a ++ s.text
builtinSig (BTokens a) = "Bt" ++ es a
builtinSig (BSeries a b) = "Bn" ++ es a ++ es b
builtinSig (BSumArm _ cell _ _ tag _) = "Ba" ++ es cell ++ tag

atomSig : Atom {r = R} renv cenv h -> String
atomSig (AtomRel ref) = "R" ++ (relRefName ref).name.userNameText
atomSig (AtomDerived ref) = "D" ++ (derivedRefName ref).name.userNameText
atomSig (AtomLet _ ix) = "L" ++ show (letPos ix)
atomSig (AtomRows (RowsOfParam p) _) = "W" ++ p
atomSig (AtomRows RowsOfParent _) = "P"
atomSig (AtomRows (RowsAdded q) _) = "A" ++ q.name.userNameText
atomSig (AtomValues _ rows) = "V" ++ show (length rows)
atomSig (AtomCall fn _ args) = "C" ++ fn ++ namedSpelling spellR args

atomsSig : Atoms {r = R} renv cenv out -> List String
atomsSig AtomsNil = []
atomsSig (AtomsSnoc rest a) = atomsSig rest ++ [atomSig a]
atomsSig (AtomsBuiltin rest b _) = atomsSig rest ++ [builtinSig b]

groupingSig : Grouping {r = R} ctx fs -> String
groupingSig GroupNil = "."
groupingSig (GroupKey e rest) = "k" ++ es e ++ groupingSig rest
groupingSig (GroupAgg _ e _ rest) = "a" ++ es e ++ groupingSig rest

specSig : OrderSpec {r = R} cenv h -> String
specSig spec = orderSig (specOrder spec) ++ limitSig (specLimit spec)
  where
    keySig : OrderKey {r = R} ctx -> String
    keySig (MkOrderKey e Asc) = es e ++ "+"
    keySig (MkOrderKey e Desc) = es e ++ "-"
    orderSig : OrderBy {r = R} ctx -> String
    orderSig (MkOrderBy k ks) = concatMap keySig (k :: ks)
    limitSig : Limit {r = R} c -> String
    limitSig Unlimited = "u"
    limitSig (LimitTo e) = "t" ++ es e

mutual
  relSig : Rel {r = R} renv cenv h -> String
  relSig (Join _ atoms sel p sb _) =
    "J(" ++ joinBy "," (atomsSig atoms) ++ "|" ++ concatMap es sel ++ "|" ++ projSpelling spellR p
    ++ (case sb of { SetHead => "s"; BagHead => "b" }) ++ ")"
  relSig (GroupBy _ input g _) = "G(" ++ relSig input ++ "|" ++ groupingSig g ++ ")"
  relSig (OrderLimit input spec _) = "O(" ++ relSig input ++ "|" ++ specSig spec ++ ")"
  relSig (FacetUnion a b rest _) = "U(" ++ relSig a ++ relSig b ++ relsSig rest ++ ")"
  relSig (Fix base arm _) = "F(" ++ relSig base ++ relSig arm ++ ")"
  relSig (Let bound body _) = "T(" ++ relSig bound ++ relSig body ++ ")"
  relSig (DJoin k left right out _) =
    "D" ++ (case k of { DInner => "i"; DSemi => "s"; DAnti => "a"; DMark => "m" }) ++ "(" ++ relSig left ++ relSig right
    ++ (case out of { InnerOut _ p => projSpelling spellR p; _ => "" }) ++ ")"

  relsSig : List (Rel {r = R} renv cenv h) -> String
  relsSig [] = ""
  relsSig (q :: qs) = relSig q ++ relsSig qs

-- Two relations render alike and store one mask.
sameRel : Rel {r = R} renv cenv h -> Rel {r = R} renv2 cenv2 h2 -> Bool
sameRel a b = relSig a == relSig b && relMask a == relMask b

data AnyRel : List (Heading R) -> Type where
  MkAnyRel : {h : Heading R} -> Rel [] cenv h -> AnyRel cenv

colA, colB : ColIx LogicalTest.hP TyInt8
colA = MkColIx 0 TyInt8 Refl
colB = MkColIx 1 TyInt8 Refl

pOf : Rel [] cenv LogicalTest.hP
pOf = mkJoin hP (AtomsSnoc AtomsNil (AtomRel refP)) [] (identityProj hP) SetHead

emptyT : Rel renv cenv LogicalTest.hT
emptyT = mkJoin hT AtomsNil [] ProjNil SetHead

-- A call atom of a parameter, ordered by a parameter and limited by one.
callOrdered : Expr (LogicalTest.hP :: cenv) TyInt8 -> Rel [] cenv LogicalTest.hP
callOrdered key =
  mkOrderLimit (mkJoin hP (AtomsSnoc AtomsNil (AtomCall "f" hP (NamedCons "x" TyInt8 (EParam "x" TyInt8) NamedNil)))
                       [] (identityProj hP) BagHead)
               (ExactOrder (MkOrderBy (MkOrderKey key Asc) []) (LimitTo (EParam "n" TyInt8)))

-- A series builtin after an atom over P, from a parameter (or a term) to P's column a.
seriesOf : Expr (LogicalTest.hP :: cenv) TyInt8 -> Rel [] cenv LogicalTest.hT
seriesOf low =
  mkJoin hT (AtomsBuiltin (AtomsSnoc AtomsNil (AtomRel refP)) (BSeries low (ECol (MkRowIx 0 Refl) colA)) Refl) [] ProjNil BagHead

-- A let whose body reads its binding and the relation parameter rs.
letRows : Rel [] cenv LogicalTest.hT
letRows = mkLet emptyT (mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet hT (MkLetIx 0 Refl))) (AtomRows (RowsOfParam "rs") hQ))
                                [] ProjNil SetHead)

-- A region over Q under P's row, its selection reading Q's c and P's b.
regionUnderP : Rel [] (LogicalTest.hP :: cenv) LogicalTest.hT
regionUnderP = mkJoin hT (AtomsSnoc AtomsNil (AtomRel refQ)) [eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) colB)]
                      ProjNil SetHead

extras : (cenv : List (Heading R)) -> List (AnyRel cenv)
extras cenv =
  [ MkAnyRel (callOrdered {cenv} (EParam "k" TyInt8))
  , MkAnyRel (seriesOf {cenv} (EParam "lo" TyInt8))
  , MkAnyRel (letRows {cenv})
  , MkAnyRel (mkFix (emptyT {cenv}) (mkJoin hT (AtomsSnoc AtomsNil (AtomLet hT (MkLetIx 0 Refl))) [] ProjNil SetHead))
  , MkAnyRel (mkGroupBy hQ (pOf {cenv}) (GroupKey (ECol (MkRowIx 0 Refl) colB) GroupNil))
  , MkAnyRel (mkDJoin DInner (pOf {cenv}) (regionUnderP {cenv})
                      (InnerOut hQ (ProjCons (ECol (MkRowIx 1 Refl) colA) ProjNil))) ]

instTerms : (cenv : List (Heading R)) -> List (AnyRel cenv)
instTerms cenv = map MkAnyRel (regions cenv ++ composites cenv) ++ extras cenv

-- Identity, thin agreement on the correlation context (a row dropped below, and kept above a dropped one), and on the
-- relation environment.
instLawsAt : (cenv : List (Heading R)) -> Nat -> AnyRel cenv -> List Failure
instLawsAt cenv i (MkAnyRel q) =
  let label = "context depth " ++ show (length cenv) ++ ", term " ++ show i in
  failIf (not (sameRel (instRel ThinId (SubstThin ThinId) NoParams NoRows q) q)) "instRel identity" label
  ++ failIf (not (sameRel (instRel ThinId (SubstThin (Drop {y = hQ} ThinId)) NoParams NoRows q) (thinRel {c' = hQ :: cenv} (Drop ThinId) q)))
       "instRel (SubstThin t) = thinRel t" label
  ++ failIf (not (sameRel (instRel (Drop {y = hQ} ThinId) (SubstThin ThinId) NoParams NoRows q) (thinLets {r' = [hQ]} (Drop ThinId) q)))
       "instRel lt = thinLets lt" label
  ++ keepAbove cenv q label
  where
    keepAbove : (c : List (Heading R)) -> Rel [] c h -> String -> List Failure
    keepAbove [] _ _ = []
    keepAbove (x :: rest) q' l =
      let t = Keep {x} (Drop {y = hT} (ThinId {xs = rest})) in
      failIf (not (sameRel (instRel ThinId (SubstThin t) NoParams NoRows q') (thinRel t q'))) "instRel (SubstThin (Keep (Drop id))) = thinRel" l

-- The columns of a context, those of row `pos` read as the parameters a0, a1 when `params` (the reference a row
-- replacement by those parameters must render as).
colsBy : Bool -> Nat -> (ctx : List (Heading R)) -> List (Expr ctx TyInt8)
colsBy params pos ctx = concatMap rowCols (positions (length ctx))
  where
    positions : Nat -> List Nat
    positions Z = []
    positions (S n) = positions n ++ [n]
    rowCols : Nat -> List (Expr ctx TyInt8)
    rowCols p = case lookupRow ctx p of
      RowMissing => []
      RowFound h r => concatMap (\i => case lookupColAt h i of
        ColFound t c => case decEq t TyInt8 of
          Yes Refl => [if params && p == pos then EParam ("a" ++ show i) TyInt8 else ECol r c]
          No _ => []
        ColMissing => []) (positions (length (attributes h)))

selectionsBy : Bool -> Nat -> (ctx : List (Heading R)) -> List (List (Expr ctx TyBool))
selectionsBy params pos ctx = [] :: [[eqInt8 x y] | x <- colsBy params pos ctx, y <- colsBy params pos ctx]

-- Regions (zero, one or two atoms) whose selections read the context row at `k` (below the region's own atoms).
regionsBy : Bool -> Nat -> (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
regionsBy f k cenv =
  [mkJoin hT AtomsNil s ProjNil SetHead | s <- selectionsBy f k cenv]
  ++ [mkJoin hT (AtomsSnoc AtomsNil (AtomRel refP)) s ProjNil BagHead | s <- selectionsBy f (S k) (hP :: cenv)]
  ++ [mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refP)) (AtomRel refQ)) s ProjNil SetHead
     | s <- selectionsBy f (2 + k) (hQ :: hP :: cenv)]

replacedBy : Bool -> (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
replacedBy f cenv = regionsBy f 0 cenv ++ [mkDJoin DSemi l r SemiOut | l <- take 3 (regionsBy f 0 cenv), r <- regionsBy f 1 (hT :: cenv)]

-- Row 0 (P) replaced by the parameters a0, a1: each term reads them where it read P's columns, every other row moved
-- down one: as the same term built reading the parameters, strengthened past row 0.
rowReplaceFailures : (rest : List (Heading R)) -> List Failure
rowReplaceFailures rest =
  let p = the (Proj rest (attributes LogicalTest.hP)) (ProjCons (EParam "a0" TyInt8) (ProjCons (EParam "a1" TyInt8) ProjNil)) in
  concatMap (\(i, qc, qp) =>
    let label = "rest depth " ++ show (length rest) ++ ", term " ++ show i in
    case strengthenRel (Thinned (Drop ThinId)) qp of
      StrongRel want => failIf (not (sameRel (instRel ThinId (SubstRow p (SubstThin ThinId)) NoParams NoRows qc) want))
                          "instRel (SubstRow p id) reads p for row 0" label
      RelReadsDropped => [MkFailure "row replacement reference reads row 0" label])
    (zip3 [0 .. 100000] (replacedBy False (hP :: rest)) (replacedBy True (hP :: rest)))

-- k maps to P's column a of the reader's row 0, x int8 to 5: under the order's own row and the builtin's atom the
-- placed term reads that row one further out.
paramsAt1 : ParamSub [LogicalTest.hP]
paramsAt1 = MkParamSub (\n, t => case decEq t TyInt8 of
  Yes Refl => if n == "k" || n == "lo" then Found (ECol (MkRowIx 0 Refl) colA) else if n == "x" then Found (ELit TyInt8 (LitInteger 5)) else Missing
  No _ => Missing)

paramFailures : List Failure
paramFailures =
  failIf (not (exprEq (instExpr (SubstThin ThinId) paramsAt1 (EParam "x" TyInt8)) (ELit {ctx = [hP]} TyInt8 (LitInteger 5))))
    "instExpr reads a held parameter" "x int8"
  ++ failIf (not (exprEq (instExpr (SubstThin ThinId) paramsAt1 (EParam "x" TyInt4)) (EParam {ctx = [hP]} "x" TyInt4)))
       "instExpr keeps a parameter held at another type" "x int4"
  ++ failIf (not (exprEq (instExpr (SubstThin ThinId) paramsAt1 (EParam "y" TyInt8)) (EParam {ctx = [hP]} "y" TyInt8)))
       "instExpr keeps an unheld parameter" "y"
  ++ failIf (not (sameRel (instRel ThinId (SubstThin ThinId) paramsAt1 NoRows (callOrdered {cenv = [hP]} (EParam "k" TyInt8)))
                          (callOrderedWant (ECol (MkRowIx 1 Refl) colA))))
       "instRel moves a parameter's term under the order's row" "k"
  ++ failIf (not (sameRel (instRel ThinId (SubstThin ThinId) paramsAt1 NoRows (seriesOf {cenv = [hP]} (EParam "lo" TyInt8)))
                          (seriesOf {cenv = [hP]} (ECol (MkRowIx 1 Refl) colA))))
       "instRel moves a parameter's term past the atoms before a builtin" "lo"
  where
    callOrderedWant : Expr [LogicalTest.hP, LogicalTest.hP] TyInt8 -> Rel [] [LogicalTest.hP] LogicalTest.hP
    callOrderedWant key =
      mkOrderLimit (mkJoin hP (AtomsSnoc AtomsNil (AtomCall "f" hP (NamedCons "x" TyInt8 (ELit TyInt8 (LitInteger 5)) NamedNil)))
                           [] (identityProj hP) BagHead)
                   (ExactOrder (MkOrderBy (MkOrderKey key Asc) []) (LimitTo (EParam "n" TyInt8)))

-- The callee's let body after placement: its binding as let 0, the reader's Q as let 1.
letRowsPlaced : Rel [LogicalTest.hT, LogicalTest.hQ] [] LogicalTest.hT
letRowsPlaced = mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet hT (MkLetIx 0 Refl))) (AtomLet hQ (MkLetIx 1 Refl))) [] ProjNil SetHead

readQ : (hd : Heading R) -> Lookup (Atom [LogicalTest.hQ] [] hd)
readQ hd with (decEq hQ hd)
  readQ _ | Yes Refl = Found (AtomLet hQ (MkLetIx 0 Refl))
  readQ _ | No _ = Missing

readersQ : RowsSub [LogicalTest.hQ] []
readersQ = MkRowsSub (\p, hd => if p == "rs" then readQ hd else Missing)

-- rs maps to the reader's let 0 (of Q): under the callee's own let it is the reader's let 1.
rowsFailures : List Failure
rowsFailures =
  failIf (not (sameRel (instRel (Drop ThinId) (SubstThin ThinId) NoParams readersQ (letRows {cenv = []})) (mkLet emptyT letRowsPlaced)))
    "instRel places a relation parameter's atom under the callee's let" "rs"
  ++ failIf (not (sameRel (instRel (Drop ThinId) (SubstThin ThinId) NoParams (NoRows {renv' = [hQ]}) (letRows {cenv = []}))
                          (thinLets {r' = [hQ]} (Drop ThinId) (letRows {cenv = []}))))
       "instRel keeps an unheld relation parameter" "rs"

-- Positional names of an atom, as the binding row names them.
hPos1 : Heading R
hPos1 = MkHeading [MkAttribute (Positional 1 0) TyInt8, MkAttribute (Positional 1 1) TyText] Refl

hPos2 : Heading R
hPos2 = MkHeading [MkAttribute (Positional 2 0) TyInt8, MkAttribute (Positional 2 1) TyText] Refl

shiftAtom : AttrName -> AttrName
shiftAtom (Positional i j) = Positional (S i) j
shiftAtom a = a

renameFound : Lookup (Proj {r = R} ctx fs) -> List (ExprKey R) -> Bool
renameFound (Found p) ks = projKeys p == ks
renameFound Missing _ = False

renameRowFailures : List Failure
renameRowFailures =
  failIf (not (renameFound (renameRow {ctx = []} hP hP) (projKeys (identityProj {ctx = []} hP)))) "renameRow h h = identityProj h" "P"
  ++ failIf (not (renameFound (renameRowBy {ctx = []} shiftAtom hPos1 hPos2) [KCol 0 0, KCol 0 1]))
       "renameRowBy shifts positional names" "1 -> 2"
  ++ failIf (renameFound (renameRowBy {ctx = []} id hPos1 hPos2) [KCol 0 0, KCol 0 1])
       "renameRowBy refuses a name the target lacks" "1 -> 2 unshifted"
  ++ failIf (renameFound (renameRow {ctx = []} hP (MkHeading [MkAttribute (Authored (identLit (userNameLit "a"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "b"))) TyText] Refl)) [KCol 0 0, KCol 0 1])
       "renameRow refuses a type that differs" "b int8 -> text"

-- The scalar law beside the proved one: instExpr (SubstThin t) NoParams e = thinExpr t e.
instExprFailures : List Failure
instExprFailures = concatMap (\(i, MkAnyExpr _ e) =>
    failIf (not (exprEq (instExpr (SubstThin (Drop {y = hT} ThinId)) NoParams e) (thinExpr (Drop ThinId) e))) "instExpr (SubstThin t) = thinExpr t" (show i)
    ++ failIf (not (exprEq (instExpr (SubstThin ThinId) NoParams e) e)) "instExpr identity" (show i))
  (zip [0 .. 100000] termSet)

instFailures : List Failure
instFailures =
  concatMap (\cenv => concatMap (\(i, q) => instLawsAt cenv i q) (zip [0 .. 100000] (instTerms cenv))) correlations
  ++ rowReplaceFailures [] ++ rowReplaceFailures [hQ]
  ++ paramFailures ++ rowsFailures ++ renameRowFailures ++ instExprFailures

allFinsLinearFailures : List Failure
allFinsLinearFailures =
  concatMap (\n => failIf (map finToNat (toList (allFinsLinear n)) /= natsBelow n) "allFinsLinear ascending order" (show n))
            (the (List Nat) [0, 1, 7, 1000])
  ++ failIf (map (\sl => finToNat sl.slotIx) (toList (slotsOfKind R KRefinement)) /= [0, 1]) "slotsOfKind exact order" "KRefinement"
  where
    natsBelow : Nat -> List Nat
    natsBelow Z = []
    natsBelow (S k) = go 0 (S k)
      where
        go : Nat -> Nat -> List Nat
        go _ Z = []
        go i (S m) = i :: go (S i) m

main : IO ()
main = do
  let failures = maskFailures ++ equalityFailures ++ renameFailures ++ computeFailures ++ lineageFailures ++ instFailures ++ allFinsLinearFailures
  case failures of
    [] => putStrLn ("grizzle-logical-test: every check holds (" ++ show termCount ++ " relational terms, "
                    ++ show (length termSet) ++ " scalar terms, " ++ show (length termSet * length termSet) ++ " pairs)")
    fs => do
      traverse_ (\(MkFailure p i) => putStrLn ("FAIL " ++ p ++ ": " ++ i)) fs
      putStrLn ("grizzle-logical-test: " ++ show (length fs) ++ " failures")
      exitFailure
