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
import Grizzle.Schema.Env
import Grizzle.TypeSpelling
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Send
import Grizzle.Desc.Ast
import Grizzle.Logical.Typing
import Grizzle.Schema.Env
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Data.Vect
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Sql
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Logical.Tuple

%default total

------------------------------------------------------------------------------------------------------------------------
-- Fixtures
------------------------------------------------------------------------------------------------------------------------

qual : String -> QualName
qual n = MkQualName (MkSchemaName "Test") n

-- Two headings: P (a int8, b int8) and Q (c int8).
hP : Heading
hP = MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyInt8] Refl

hQ : Heading
hQ = MkHeading [MkAttribute (Authored (userNameLit "c")) TyInt8] Refl

hT : Heading
hT = MkHeading [] Refl

refP : RelRef LogicalTest.hP
refP = MkRelRef (qual "P") hP (MkNonEmpty (MkNonEmpty 0 []) []) []

refQ : RelRef LogicalTest.hQ
refQ = MkRelRef (qual "Q") hQ (MkNonEmpty (MkNonEmpty 0 []) []) []

-- Every column of every row of a context, as int8 terms (each attribute here is int8).
columns : (ctx : List Heading) -> List (Expr ctx TyInt8)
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
selections : (ctx : List Heading) -> List (List (Expr ctx TyBool))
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
regions : (cenv : List Heading) -> List (Rel [] cenv LogicalTest.hT)
regions cenv =
  [mkJoin hT AtomsNil s ProjNil SetHead | s <- selections cenv]
  ++ [mkJoin hT (AtomsSnoc AtomsNil (AtomRel refP)) s ProjNil BagHead | s <- selections (hP :: cenv)]
  ++ [mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refP)) (AtomRel refQ)) s ProjNil SetHead
     | s <- selections (hQ :: hP :: cenv)]

-- Dependent joins of a region over P with each region under P's row, and lets and unions of them.
composites : (cenv : List Heading) -> List (Rel [] cenv LogicalTest.hT)
composites cenv =
  let lefts = take 3 (regions cenv)
      rights = regions (hT :: cenv) in
  [mkDJoin DSemi l r SemiOut | l <- lefts, r <- rights]
  ++ [mkDJoin DAnti l r AntiOut | l <- lefts, r <- take 4 rights]
  ++ [mkFacetUnion a b [] | a <- take 4 (regions cenv), b <- take 4 (regions cenv)]

correlations : List (List Heading)
correlations = [[], [hP], [hQ, hP]]

record Failure where
  constructor MkFailure
  property : String
  input : String

failIf : Bool -> String -> String -> List Failure
failIf bad p i = if bad then [MkFailure p i] else []

checkTerm : (cenv : List Heading) -> Nat -> Rel [] cenv LogicalTest.hT -> List Failure
checkTerm cenv i r =
  let w = length cenv
      label = "context depth " ++ show w ++ ", term " ++ show i in
  failIf (not (sameRows (maskRows w r) (readRows r))) "mask = rows read" label
  ++ (let wide = thinRel {c' = hQ :: cenv} (Drop ThinId) r in
      (case strengthenRel (Drop ThinId) wide of
            StrongRel back => failIf (not (relMask back == relMask r)) "strengthenRel undoes thinRel" label
            RelReadsDropped => [MkFailure "strengthenRel undoes thinRel" label]))

maskFailures : List Failure
maskFailures = concatMap (\cenv => concatMap (\(i, r) => checkTerm cenv i r) (zip [0 .. 10000] (regions cenv ++ composites cenv))) correlations

------------------------------------------------------------------------------------------------------------------------
-- Equality and interning
------------------------------------------------------------------------------------------------------------------------

ctxPQ : List Heading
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
refEq : AnyExpr ctx -> AnyExpr ctx -> Bool
refEq (MkAnyExpr t1 e1) (MkAnyExpr t2 e2) = t1 == t2 && exprCols e1 == exprCols e2 && shape e1 == shape e2
  where
    shape : Expr ctx t -> String
    shape (ECol _ _) = "col"
    shape (EParam n t) = "param " ++ n ++ " " ++ spellingText (spellTy t)
    shape (ELit t (LitInteger i)) = "int " ++ show i ++ " " ++ spellingText (spellTy t)
    shape (ELit t (LitDecimal d)) = "dec " ++ d ++ " " ++ spellingText (spellTy t)
    shape (ELit t (LitText s)) = "text " ++ s ++ " " ++ spellingText (spellTy t)
    shape ETransactionTime = "now"
    shape (EApply f _) = "apply " ++ fnKey f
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
    (case strengthenExpr (Drop ThinId) (thinExpr {ys = hT :: ctxPQ} (Drop ThinId) e) of
       Strong e' => failIf (not (exprEq e e')) "strengthen undoes weaken" (show i)
       ReadsDropped => [MkFailure "strengthen undoes weaken" (show i)])
    ++ failIf (not (exprEq e (substExpr (SubstThin ThinId) e))) "identity substitution" (show i))
  (zip [0 .. 100000] termSet)

termCount : Nat
termCount = sum (map (\cenv => length (regions cenv) + length (composites cenv)) correlations)

momentQ : QualName
momentQ = MkQualName (MkSchemaName "Qti") "Moment"

momentTy : RangeOver
momentTy = OverRefined momentQ RangeInt8


-- An epoch reading of the variable x__1, printed.
epochSql : Resolution -> String
epochSql res = case userName "Web" of
  IsUserName root => printExpr {p = 0} ((scalarRendered (FnTime (Epoch res)) [EUnqualCol (spell (Variable 1))]).render
                                  (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing)))
  NotUserName _ _ => "no root"

-- den's computes (Den.Lower.Schema's lease bound, Root's computed digest) resolve to the registry's functions at their
-- signatures' argument types, so a term over them types instead of reaching Build unresolved.
computeCases : List (String, Bool)
computeCases =
  [ ("plusMillis(timestamp, int8)", resolved (resolveCompute Desc.Ast.FnPlusMillis [TyTimestamp, TyInt8]) (FnTime PlusMillis))
  , ("utcHour(timestamp)", resolved (resolveCompute Desc.Ast.FnUtcHour [TyTimestamp]) (FnTime UtcHour))
  , ("framedSha256(text, sha256)", resolved (resolveCompute Desc.Ast.FnFramedSha256 [TyText, TySha256])
                                            (Scalar.Registry.FnFramedSha256 (SendText ::: [SendSha256])))
  , ("upper of a range of a refinement over int8 is a bound of the refinement", case resolveCompute Desc.Ast.FnUpper [TyRange momentTy] of
      Found f => fnKey f == fnKey (FnRange Upper momentTy) && sigReturn (scalarSig f) == TyRefinement momentQ
      Missing => False)
  , ("width of a range of a refinement over int8 is an int8", case resolveCompute Desc.Ast.FnWidth [TyRange momentTy] of
      Found f => sigReturn (scalarSig f) == TyInt8
      Missing => False)
  , ("epochMicros(timestamp) is the transaction time's whole microseconds since 1970, an int8",
      resolved (resolveCompute (Desc.Ast.FnEpoch ResolutionMicros) [TyTimestamp]) (FnTime (Epoch ResolutionMicros))
        && sigReturn (scalarSig (FnTime (Epoch ResolutionMicros))) == TyInt8)
  , ("epochMillis(timestamp) is its whole milliseconds, an int8", resolved (resolveCompute (Desc.Ast.FnEpoch ResolutionMillis) [TyTimestamp]) (FnTime (Epoch ResolutionMillis)))
  , ("an epoch reading at another type is no function", case resolveCompute (Desc.Ast.FnEpoch ResolutionMicros) [TyDate] of
      Missing => True
      Found _ => False)
  , ("epochMicros prints timestamptz_send's microseconds since 2000 plus 1970's offset",
      epochSql ResolutionMicros == "pg_catalog.timestamptz_send(x__1)::int8 + 946684800000000")
  , ("epochMillis floors the exact milliseconds before the offset",
      epochSql ResolutionMillis == "pg_catalog.floor(pg_catalog.timestamptz_send(x__1)::int8 * 0.001)::int8 + 946684800000")
  , ("plusMillis at another type is no function", case resolveCompute Desc.Ast.FnPlusMillis [TyTimestamp, TyText] of
      Missing => True
      Found _ => False) ]
  where
    resolved : Lookup ScalarFn -> ScalarFn -> Bool
    resolved (Found f) g = fnKey f == fnKey g
    resolved Missing _ = False

-- A range of timestamps, and a range of the refinement Test.Day over date.
rangeOfTimestamp : ScalarTy
rangeOfTimestamp = TyRange (OverBase RangeTimestamp)

dayRange : ScalarTy
dayRange = TyRange (OverRefined (qual "Day") RangeDate)

-- A range's SQL type is its base's built-in range, the DDL's (a range of Day over date is a daterange).
rangeCases : List (String, Bool)
rangeCases =
  [ ("a range of a refinement over date is a daterange, as its column's DDL states", case userName "Web" of
      IsUserName root => printType (sqlTypeOf (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing)) dayRange) == "daterange"
      NotUserName _ _ => False) ]

-- N-SWEEP's silent wrong answers, held: a compute outside its domain (add of two texts; a timestamp range's width,
-- which PostgreSQL types interval) resolves to no function, so the typer refuses it by name.
domainCases : List (String, Bool)
domainCases =
  [ ("add(text, text) is no function", case resolveCompute Desc.Ast.FnAdd [TyText, TyText] of
      Missing => True
      Found _ => False)
  , ("width of a range of timestamps is no int8 function (PostgreSQL's is an interval)",
      case resolveCompute Desc.Ast.FnWidth [rangeOfTimestamp] of
        Missing => True
        Found _ => False) ]

-- A sum Test.S of the arms a and b, each of no attribute, and a row of one column `s` of it.
sumQ : QualName
sumQ = qual "S"

sumRow : Heading
sumRow = MkHeading [MkAttribute (Authored (userNameLit "s")) (TySum sumQ)] Refl

sumResolver : TypeResolver
sumResolver = MkTypeResolver scalar entry (\_ => Missing) (\_ => Undeclared) (\_, _ => Missing)
  where
    scalar : TypeDesc -> Outcome ScalarTy
    scalar (TypeScalar ScalarInt8) = Done TyInt8
    scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellTy TyInt8))))
    entry : String -> Lookup TypeEntry
    entry n = if n == sumQ.name then Found (SumType (MkSchemaName "Test") (TyEnum (MkQualName (MkSchemaName "Test") "Tag") Ordered) [("a", []), ("b", [])]) else Missing

nameOf : String -> Name
nameOf s = case mkName s of
  IsName n => n
  EmptyName => MkName "empty" Refl

-- `cases s of tags`, each arm the integer 1, typed over the row: the refusal codes, "admitted", or the internal error.
casesOver : List String -> String
casesOver [] = "no arm"
casesOver (t :: ts) =
  let arm = \x => MkCaseArm (nameOf x) (ExprLiteral (ValueTyped (TypeScalar ScalarInt8) "1"))
      faults = MkTermFaults (\a => UnknownAttribute (qual "R") a NoNearest) (ComputedNotRowLocal (qual "R") "c") in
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

ratesOver : QualName -> Heading
ratesOver q = MkHeading [MkAttribute (Authored "code") TyText, MkAttribute (Authored "rate") TyInt8] Refl

constantResolver : TypeResolver
constantResolver = MkTypeResolver scalar (\_ => Missing) (\_ => Missing) constant (\_, _ => Missing)
  where
    scalar : TypeDesc -> Outcome ScalarTy
    scalar (TypeScalar ScalarInt8) = Done TyInt8
    scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellTy TyInt8))))
    constant : Name -> ConstantOf
    constant n = if n.text == ratesQ.name
      then IsConstant (MkConstantEntry ratesQ (ratesOver ratesQ) (MkNonEmpty FZ [])
             [LitCons (LitText "EUR") (LitCons (LitTyped "2") LitNil), LitCons (LitText "USD") (LitCons (LitTyped "1") LitNil)])
      else if n.text == "Other" then NotConstant (qual "Other") else Undeclared

-- A program term over one atom of `atom`, with the text parameter `p`: the refusal codes, "admitted" with what it
-- types to (a literal's text, a column, or another term), or the internal error.
inProgram : QualName -> ExprDesc -> String
inProgram atom x =
  let env = MkTermEnv (InProgram ReadsNoClaim) constantResolver "Test" (RegionAtoms 1 0 [(atom, ratesOver atom)] NoAtoms)
              Missing Missing Missing (singletonMap "p" TyText) emptyMap [] in
  case inferRaw env [ratesOver atom] x of
    Done (Typed (MkAnyExpr _ (ELit _ (LitTyped t)))) => "literal " ++ t
    Done (Typed (MkAnyExpr _ (ECol _ _))) => "column"
    Done (Typed (MkAnyExpr TyBool _)) => "boolean"
    Done _ => "admitted"
    Refused rs => joinBy " " (map refusalCode (neToList rs))
    Internal e => "internal: " ++ renderDoc (iceDoc e)

lit : String -> ExprDesc
lit = ExprLiteral . ValueText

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

computeFailures : List Failure
computeFailures = concatMap (\(label, ok) => failIf (not ok) "resolveCompute" label) (computeCases ++ domainCases ++ rangeCases)
                   ++ concatMap (\(label, ok) => failIf (not ok) "cases" label) caseCases
                   ++ concatMap (\(label, ok) => failIf (not ok) "constants" label) constantCases

-- Control: a write's gate stands in the empty context: a literal (and a claim, by its spec) is a term of it.
gateOfLiteral : List (Expr [] TyBool)
gateOfLiteral = [ELit TyBool (LitBool True)]

-- bug B41 (control gateOfLiteral): an authorization gate read as a filter of the rows it gates (v1's `match(gate)`
-- inside a write's body), so a caller it refuses got `unchanged`, never a refusal. A gate is typed in the empty
-- context (WriteIR.gates : List (Expr [] TyBool)), refused GZ004 NotPermitted before any statement: no row is there
-- for it to read.
failing "Mismatch between: Found h and Missing"
  gateOfRow : (h : Heading) -> ColIx h TyBool -> List (Expr [] TyBool)
  gateOfRow h c = [ECol (MkRowIx 0 Refl) c]

------------------------------------------------------------------------------------------------------------------------
-- Digest lineage: a head carries a relation's digest link exactly while it copies both fields from one linked row
------------------------------------------------------------------------------------------------------------------------

-- DT (d sha256, t text); a linked reference declares d the digest of t, a plain one declares nothing.
hDT : Heading
hDT = MkHeading [MkAttribute (Authored (userNameLit "d")) TySha256, MkAttribute (Authored (userNameLit "t")) TyText] Refl

refDT : Bool -> RelRef LogicalTest.hDT
refDT linked = MkRelRef (qual "DT") hDT (MkNonEmpty (MkNonEmpty 1 []) [])
                        (if linked then [MkDigestOf DigestsText (MkColIx 0 TySha256 Refl) (MkColIx 1 TyText Refl)] else [])

copyDT : RowIx ctx LogicalTest.hDT -> RowIx ctx LogicalTest.hDT -> Proj ctx (attributes LogicalTest.hDT)
copyDT rd rt = ProjCons (ECol rd (MkColIx 0 TySha256 Refl)) (ProjCons (ECol rt (MkColIx 1 TyText Refl)) ProjNil)

oneDT : Bool -> Rel [] cenv LogicalTest.hDT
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

carriesLink : Rel renv cenv LogicalTest.hDT -> Bool
carriesLink r = map (\(MkDigestOf _ d s) => (colPos d, colPos s)) (headDigests r) == [(0, 1)]

carriesNone : Rel renv cenv LogicalTest.hDT -> Bool
carriesNone r = null (headDigests r)

carries : Bool -> Rel renv cenv LogicalTest.hDT -> Bool
carries True = carriesLink
carries False = carriesNone

lineageFailures : List Failure
lineageFailures =
  concat [failIf (not (carries l (oneDT {cenv = []} l))) "headDigests one atom" (show l) | l <- bools]
  ++ concat [failIf (not (carries (dFar == tFar && (if dFar then deep else near)) (twoDT deep near dFar tFar)))
                    "headDigests two atoms" (show (the (List Bool) [deep, near, dFar, tFar]))
            | deep <- bools, near <- bools, dFar <- bools, tFar <- bools]
  ++ concat [failIf (not (carries (a && b) (mkFacetUnion (oneDT {cenv = []} a) (oneDT b) []))) "headDigests union" (show (the (List Bool) [a, b]))
            | a <- bools, b <- bools]
  ++ concat [failIf (not (carries l (mkDJoin DSemi (oneDT {cenv = []} l) (oneDT {cenv = [hDT]} False) SemiOut)))
                    "headDigests semijoin" (show l)
            | l <- bools]
  where
    bools : List Bool
    bools = [False, True]

main : IO ()
main = do
  let failures = maskFailures ++ equalityFailures ++ renameFailures ++ computeFailures ++ lineageFailures
  case failures of
    [] => putStrLn ("grizzle-logical-test: every check holds (" ++ show termCount ++ " relational terms, "
                    ++ show (length termSet) ++ " scalar terms, " ++ show (length termSet * length termSet) ++ " pairs)")
    fs => do
      traverse_ (\(MkFailure p i) => putStrLn ("FAIL " ++ p ++ ": " ++ i)) fs
      putStrLn ("grizzle-logical-test: " ++ show (length fs) ++ " failures")
      exitFailure
