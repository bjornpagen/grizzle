||| Exhaustive small checks of the logical IR (Grizzle.Logical.Expr, Grizzle.Logical.Rel):
|||
||| - Free-correlation masks: for every term built by the smart constructors over two headings, under a correlation
|||   context of each depth 0 to 2 (regions of up to two atoms, every selection over every pair of rows, semijoins and
|||   antijoins whose right side reads the left row, an outer row or none, and unions), the stored mask equals
|||   the rows read, computed independently from the terms' column lists (not from masks), and `masksCorrect` holds.
|||   The same after moving each term to a wider context (thinRel) and back (strengthenRel).
||| - The one equality: over every pair of a term set (columns, parameters and literals of two types, conjunctions,
|||   applications), exprEq is structural equality and the interner gives equal tokens exactly to exprEq terms.
||| - Renaming: strengthening a weakened term gives the term back; substituting by the identity changes nothing.
||| - Calls: a declared function called at each site a term can hold one (a selection, an application's or a call's
|||   argument, a call atom and its arguments, a grouping, an order key, a limit, a dependent join's right side and
|||   output, a let's binding and body, a fixpoint's arm, a union's third arm) is named by `functionsCalled`, in order.
||| - Imports: a read of an export is a program of its own source. Two reads differing only in the exporter, the
|||   generation, the export's name or the heading have different program keys and digests (an equally shaped export
|||   of the wrong owner is another program); equal sources give one key. `relationsRead` names each catalogue
|||   relation and each import in reading order, through lets, unions and dependent joins.
||| - Total orders: an OrderLimit sorts by `orderKeysOf`, its own keys then every attribute of the ordered row its own
|||   keys do not already order by as a plain column, ascending, in heading order (so a take is a function of the bag
|||   it reads: RW-6-6).
||| - Write sites: every site carries its relation's primary key; an update's or put's written attributes are every
|||   attribute it does not keep, but a key attribute taken from the input (which locates the row), so a key attribute
|||   the database fills is written; a key position outside the heading is an internal error, never a name dropped.
||| - Strata: a write's changes in statement order, a parent before its child, each strongly connected component of
|||   the inclusions among its inserts (or, reversed, its deletes) one co-written stratum, independent changes in the
|||   program's order.
||| Any failure exits 1.
module LogicalTest

import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Calls
import Grizzle.Refusal
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Encoding.Sha256

%default total

------------------------------------------------------------------------------------------------------------------------
-- Fixtures
------------------------------------------------------------------------------------------------------------------------

qual : String -> QualName
qual n = MkQualName (MkSchemaName "Test") n

-- Two headings: P (a int8, b int8) and Q (c int8).
hP : Heading
hP = MkHeading (qual "P") [MkAttribute "a" TyInt8, MkAttribute "b" TyInt8] Refl

hQ : Heading
hQ = MkHeading (qual "Q") [MkAttribute "c" TyInt8] Refl

hT : Heading
hT = MkHeading (qual "T") [] Refl

refP : RelRef LogicalTest.hP
refP = MkRelRef (qual "P") hP (MkNonEmpty (MkNonEmpty 0 []) [])

refQ : RelRef LogicalTest.hQ
refQ = MkRelRef (qual "Q") hQ (MkNonEmpty (MkNonEmpty 0 []) [])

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
        ColFound t c => case sameScalarTy t TyInt8 of
          ScalarTysEqual Refl => [ECol r c]
          ScalarTysDiffer => []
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

callCols : Atoms renv cenv out -> List Nat
callCols _ = []

mutual
  readRows : Rel renv cenv h -> List Nat
  readRows (Join _ atoms sel p _ _) =
    let n = atomsN atoms in nub (callCols atoms ++ outerRows n (concatMap exprCols sel ++ projCols p))
  readRows (GroupBy _ input _ _) = readRows input
  readRows (OrderLimit _ input _ _ _) = readRows input
  readRows (FacetUnion a b rest _) = nub (readRows a ++ readRows b ++ armsRows rest)
  readRows (Fix base arm _) = nub (readRows base ++ readRows arm)
  readRows (Let bound body _) = nub (readRows bound ++ readRows body)
  readRows (DJoin _ left right out _) = nub (readRows left ++ outerOf 1 (readRows right) ++ doutRows out)

  armsRows : List (Rel renv cenv h) -> List Nat
  armsRows [] = []
  armsRows (a :: as) = readRows a ++ armsRows as

  doutRows : DOut k cenv l r h -> List Nat
  doutRows (InnerOut _ p) = outerRows 2 (projCols p)
  doutRows (OneOut _ p) = outerRows 2 (projCols p)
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
  failIf (not (masksCorrect r)) "masksCorrect" label
  ++ failIf (not (sameRows (maskRows w r) (readRows r))) "mask = rows read" label
  ++ failIf (not (relMask r == recomputeMask r)) "stored = recomputed" label
  ++ (let wide = thinRel {c' = hQ :: cenv} (Drop ThinId) r in
      failIf (not (masksCorrect wide)) "masksCorrect after thinRel" label
      ++ (case strengthenRel (Drop ThinId) wide of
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
     , MkAnyExpr (TyNumeric (NumericFixed 10 2)) (ELit (TyNumeric (NumericFixed 10 2)) (LitDecimal "1.0"))
     , MkAnyExpr TyText (ELit TyText (LitText "a")), MkAnyExpr TyText (ELit TyText (LitText "1:a"))
     , MkAnyExpr TyTimestamp ETransactionTime ]
  ++ [MkAnyExpr TyBool (eqInt8 a b) | a <- columns ctxPQ, b <- columns ctxPQ]

-- Structural equality written out case by case (the reference the key is checked against).
refEq : AnyExpr ctx -> AnyExpr ctx -> Bool
refEq (MkAnyExpr t1 e1) (MkAnyExpr t2 e2) = t1 == t2 && exprCols e1 == exprCols e2 && shape e1 == shape e2
  where
    shape : Expr ctx t -> String
    shape (ECol _ _) = "col"
    shape (EParam n t) = "param " ++ n ++ " " ++ scalarTyKey t
    shape (ELit t (LitInteger i)) = "int " ++ show i ++ " " ++ scalarTyKey t
    shape (ELit t (LitDecimal d)) = "dec " ++ d ++ " " ++ scalarTyKey t
    shape (ELit t (LitText s)) = "text " ++ s ++ " " ++ scalarTyKey t
    shape ETransactionTime = "now"
    shape (EApply f _) = "apply " ++ fnKey f
    shape _ = "other"

equalityFailures : List Failure
equalityFailures =
  let indexed = zip [0 .. 100000] termSet
      vs = foldl (\acc, e => snd (internExpr e acc)) emptyValues termSet in
  concatMap (\(i, a) => concatMap (\(j, b) =>
    failIf (exprEq (anyExpr a) (anyExpr b) /= refEq a b) "exprEq is structural equality" (show i ++ " vs " ++ show j)
    ++ failIf ((fst (internExpr a vs) == fst (internExpr b vs)) /= exprEq (anyExpr a) (anyExpr b))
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

------------------------------------------------------------------------------------------------------------------------
-- Calls
------------------------------------------------------------------------------------------------------------------------

hG : Heading
hG = MkHeading (qual "G") [MkAttribute "g" TyInt8] Refl

callInt : String -> Expr ctx TyInt8
callInt fn = ECall fn TyInt8 NamedNil

callBool : String -> Expr ctx TyBool
callBool fn = ECall fn TyBool NamedNil

plain : Rel renv cenv LogicalTest.hT
plain = mkJoin hT AtomsNil [] ProjNil SetHead

selecting : String -> Rel renv cenv LogicalTest.hT
selecting fn = mkJoin hT AtomsNil [callBool fn] ProjNil SetHead

-- Each term holds its calls at one site; the names `functionsCalled` must give, in reading order.
callCases : List (String, List String, List String)
callCases =
  [ ("selection", functionsCalled (selecting {renv = []} {cenv = []} "f"), ["f"])
  , ("application argument", functionsCalled {renv = []} {cenv = []}
      (mkJoin hT AtomsNil [eqInt8 (callInt "f") (ELit TyInt8 (LitInteger 1))] ProjNil SetHead), ["f"])
  , ("call argument", functionsCalled {renv = []} {cenv = []}
      (mkJoin hT AtomsNil [ECall "f" TyBool (NamedCons "x" TyInt8 (callInt "g") NamedNil)] ProjNil SetHead),
     ["f", "g"])
  , ("call atom", functionsCalled {renv = []} {cenv = []}
      (mkJoin hT (AtomsSnoc AtomsNil (AtomCall "f" hQ (NamedCons "x" TyInt8 (callInt "g") NamedNil))) [callBool "h"]
              ProjNil SetHead), ["f", "g", "h"])
  , ("grouping", functionsCalled {renv = []} {cenv = []} (mkGroupBy hG (selecting "f") (GroupKey (callInt "g") GroupNil)),
     ["f", "g"])
  , ("order and limit", functionsCalled {renv = []} {cenv = []}
      (mkOrderLimit ExactOrder (selecting "f") (MkOrderBy (MkOrderKey (MkAnyExpr TyInt8 (callInt "g")) Asc) [])
                    (LimitTo (callInt "h"))), ["f", "g", "h"])
  , ("dependent join", functionsCalled {renv = []} {cenv = []}
      (mkDJoin DInner (selecting "f") (selecting "g") (InnerOut hG (ProjCons (callInt "h") ProjNil))), ["f", "g", "h"])
  , ("semijoin's right side", functionsCalled {renv = []} {cenv = []} (mkDJoin DSemi plain (selecting "f") SemiOut),
     ["f"])
  , ("let", functionsCalled {renv = []} {cenv = []} (mkLet (selecting "f") (selecting "g")), ["f", "g"])
  , ("fixpoint", functionsCalled {renv = []} {cenv = []} (mkFix (selecting "f") (selecting "g")), ["f", "g"])
  , ("union", functionsCalled {renv = []} {cenv = []} (mkFacetUnion plain (selecting "f") [plain, selecting "g"]),
     ["f", "g"])
  , ("none", functionsCalled {renv = []} {cenv = []} (mkFacetUnion plain plain []), []) ]

callFailures : List Failure
callFailures = concatMap (\(label, got, want) => failIf (got /= want) "functionsCalled" label) callCases

------------------------------------------------------------------------------------------------------------------------
-- Imports
------------------------------------------------------------------------------------------------------------------------

-- metis's IssuedItem at generation 1, as an interface states it; each of otherSources differs from it in one part.
issued : ExportSource
issued = MkExportSource "metis" 1 "IssuedItem"

importAs : (h : Heading) -> ExportSource -> Rel renv cenv h
importAs h src = mkJoin h (AtomsSnoc AtomsNil (AtomImport (MkImportRef src h))) [] (identityProj {ctx = cenv} h) SetHead

importOf : ExportSource -> Rel renv cenv LogicalTest.hQ
importOf = importAs hQ

readOf : {h : Heading} -> Rel [] [] h -> LogicalProgram
readOf r = ReadLogical (MkReadIR (MkDeclPath DeclQuery (qual "issued")) [] Many [] (OutNode h [])
                                 (MkNestedPlan r ByResultKey NoChildren) Unpaged)

otherSources : List (String, ExportSource)
otherSources =
  [ ("another exporter", { exporter := "qti" } issued)
  , ("another generation", { generation := 2 } issued)
  , ("another export", { exportName := "IssuedQuestion" } issued)
  ]

importFailures : List Failure
importFailures =
  let base = readOf (importOf issued) in
  concatMap (\(label, v) => let other = readOf (importOf v) in
               failIf (programKey other == programKey base) "programKey" label
               ++ failIf (compareDigest (programDigest other) (programDigest base) == EQ) "programDigest" label)
            otherSources
  ++ failIf (programKey (readOf (importAs hR issued)) == programKey base) "programKey" "another heading"
  ++ failIf (programKey (readOf (importOf issued)) /= programKey base) "programKey" "one source, one key"
  ++ failIf (map readName (relationsRead {renv = []} {cenv = []} nested)
             /= ["import IssuedItem", "import IssuedQuestion", "import IssuedItem", "relation P"])
            "relationsRead" "a let, a union and a dependent join"
  where
    hR : Heading
    hR = MkHeading (qual "Q") [MkAttribute "d" TyInt8] Refl
    readName : ReadTarget -> String
    readName (LocalRel q) = "relation " ++ q.name
    readName (ImportedExport x) = "import " ++ x.exportName
    nested : Rel renv cenv LogicalTest.hQ
    nested = mkLet (importOf issued)
               (mkDJoin DSemi (mkFacetUnion (importOf ({ exportName := "IssuedQuestion" } issued)) (importOf issued) [])
                        (mkJoin hT (AtomsSnoc AtomsNil (AtomRel refP)) [] ProjNil SetHead) SemiOut)

------------------------------------------------------------------------------------------------------------------------
-- Total orders
------------------------------------------------------------------------------------------------------------------------

-- An order key as text: a plain column of row 0 by its position, anything else by its function, with its direction.
keyText : OrderKey ctx -> String
keyText (MkOrderKey (MkAnyExpr _ e) d) = term e ++ (case d of { Asc => "+"; Desc => "-" })
  where
    term : Expr ctx t -> String
    term (ECol r c) = if rowPos r == 0 then show (colPos c) else "outer"
    term (ECall fn _ _) = fn
    term _ = "other"

orderOf : List (OrderKey (LogicalTest.hP :: [])) -> List String
orderOf [] = []
orderOf (k :: ks) = map keyText (orderKeysOf hP (MkOrderBy k ks))

colKey : Nat -> Logical.Rel.Direction -> OrderKey (LogicalTest.hP :: [])
colKey p d = case columns [hP] of
  cols => case drop p cols of
    (e :: _) => MkOrderKey (MkAnyExpr TyInt8 e) d
    [] => MkOrderKey (MkAnyExpr TyInt8 (callInt "past")) d

orderCases : List (String, List String, List String)
orderCases =
  [ ("one column of two", orderOf [colKey 0 Asc], ["0+", "1+"])
  , ("the second column, descending", orderOf [colKey 1 Desc], ["1-", "0+"])
  , ("every column", orderOf [colKey 1 Asc, colKey 0 Desc], ["1+", "0-"])
  , ("a computed key", orderOf [MkOrderKey (MkAnyExpr TyInt8 (callInt "score")) Desc], ["score-", "0+", "1+"]) ]

orderFailures : List Failure
orderFailures = concatMap (\(label, got, want) => failIf (got /= want) "orderKeysOf" label) orderCases

------------------------------------------------------------------------------------------------------------------------
-- Write sites
------------------------------------------------------------------------------------------------------------------------

colP : Nat -> Expr [LogicalTest.hP] TyInt8
colP p = case drop p (columns [hP]) of
  (e :: _) => e
  [] => callInt "past"

-- A change of P (key a) fed by P's own rows, by its operation, assignment and key positions.
siteText : Logical.Write.ChangeOp -> Assignment [LogicalTest.hP] (attributes LogicalTest.hP) -> NonEmpty Nat -> String
siteText op asg pk =
  case siteOf (MkChange op hP (MkRelRef (qual "P") hP (MkNonEmpty pk [])) hP (mkJoin hP (AtomsSnoc AtomsNil (AtomRel refP)) [] (identityProj {ctx = []} hP) BagHead) [] asg) of
    Done (UpdateSite _ key set _) => "update " ++ show (neToList key) ++ " " ++ show set
    Done (PutSite _ key set) => "put " ++ show (neToList key) ++ " " ++ show set
    Done (DeleteSite _ key _) => "delete " ++ show (neToList key)
    Done (InsertSite _ key) => "insert " ++ show (neToList key)
    Done (InsertOrSelectSite _ key) => "insert or select " ++ show (neToList key)
    Refused _ => "refused"
    Internal _ => "internal error"

siteCases : List (String, String, String)
siteCases =
  [ ("an update locating by its key", siteText UpdateOp (AssignFrom (colP 0) (AssignFrom (colP 1) AssignNil)) (MkNonEmpty 0 []),
     "update [\"a\"] [\"b\"]")
  , ("an update whose key the database fills", siteText UpdateOp (AssignFilled (AssignKept AssignNil)) (MkNonEmpty 0 []),
     "update [\"a\"] [\"a\"]")
  , ("a put filling a non-key attribute", siteText PutOp (AssignFrom (colP 0) (AssignFilled AssignNil)) (MkNonEmpty 0 []),
     "put [\"a\"] [\"b\"]")
  , ("a delete names its key", siteText DeleteOp (AssignFrom (colP 0) (AssignKept AssignNil)) (MkNonEmpty 0 []), "delete [\"a\"]")
  , ("an insert names its key", siteText (InsertOp RefuseConflict) (AssignFrom (colP 0) (AssignFrom (colP 1) AssignNil)) (MkNonEmpty 0 [1]),
     "insert [\"a\", \"b\"]")
  , ("a key position outside the heading", siteText UpdateOp (AssignFrom (colP 0) (AssignFrom (colP 1) AssignNil)) (MkNonEmpty 0 [5]),
     "internal error") ]

-- A change of relation `n` (heading P's attributes under n's name), by its operation.
changeOf : Logical.Write.ChangeOp -> String -> Change
changeOf op n =
  let h = MkHeading (qual n) (attributes hP) Refl
      ref = MkRelRef (qual n) h (MkNonEmpty (MkNonEmpty 0 []) []) in
  MkChange op h ref h (mkJoin h (AtomsSnoc AtomsNil (AtomRel ref)) [] (identityProj {ctx = []} h) BagHead) [] (AssignKept (AssignKept AssignNil))

-- The strata as text: each change by its relation, a co-written stratum in braces.
strataText : List Stratum -> List String
strataText = map one
  where
    rel : Change -> String
    rel c = (relRefName (target c)).name
    one : Stratum -> String
    one (Single c) = rel c
    one (CoWrite c d cs) = "{" ++ concat (intersperse " " (map rel (c :: d :: cs))) ++ "}"

ins : String -> Change
ins = changeOf (InsertOp RefuseConflict)

-- (from, to): from's rows include to's (to is the parent).
strataCases : List (String, List String, List String)
strataCases =
  [ ("a parent before its child, whatever the program's order",
     strataText (orderChanges [("Child", "Parent")] [ins "Child", ins "Parent"]), ["Parent", "Child"])
  , ("a mirror is one co-written statement",
     strataText (orderChanges [("Title", "State"), ("State", "Title")] [ins "Title", ins "State"]), ["{Title State}"])
  , ("a three-relation cycle with a child after it and an independent change in program order",
     strataText (orderChanges [("A", "B"), ("B", "C"), ("C", "A"), ("D", "A")] [ins "D", ins "E", ins "A", ins "B", ins "C"]),
     ["E", "{A B C}", "D"])
  , ("a self-inclusion is a single change",
     strataText (orderChanges [("Turn", "Turn")] [ins "Turn"]), ["Turn"])
  , ("deletes: a child before its parent, a mirror co-written",
     strataText (orderChanges [("Child", "Parent"), ("X", "Y"), ("Y", "X")]
                  [changeOf DeleteOp "Parent", changeOf DeleteOp "Child", changeOf DeleteOp "X", changeOf DeleteOp "Y"]),
     ["Child", "Parent", "{X Y}"])
  , ("updates stay single, after the inserts and before the deletes",
     strataText (orderChanges [] [changeOf DeleteOp "R", changeOf UpdateOp "R", ins "R"]), ["R", "R", "R"]) ]

strataFailures : List Failure
strataFailures = concatMap (\(label, got, want) => failIf (got /= want) "orderChanges" (label ++ ": " ++ show got)) strataCases

siteFailures : List Failure
siteFailures = concatMap (\(label, got, want) => failIf (got /= want) "siteOf" (label ++ ": " ++ got)) siteCases

main : IO ()
main = do
  let failures = maskFailures ++ equalityFailures ++ renameFailures ++ callFailures ++ importFailures ++ orderFailures
                 ++ siteFailures ++ strataFailures
  case failures of
    [] => putStrLn ("grizzle-logical-test: every check holds (" ++ show termCount ++ " relational terms, "
                    ++ show (length termSet) ++ " scalar terms, " ++ show (length termSet * length termSet) ++ " pairs)")
    fs => do
      traverse_ (\(MkFailure p i) => putStrLn ("FAIL " ++ p ++ ": " ++ i)) fs
      putStrLn ("grizzle-logical-test: " ++ show (length fs) ++ " failures")
      exitFailure
