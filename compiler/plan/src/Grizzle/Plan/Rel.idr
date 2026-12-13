||| planRel: an optimized logical term's join problem and plan. A match region's atoms become the region's relations
||| (tables by their planned seeks, relation parameters by `unnest`), its conjuncts local predicates, join edges and
||| constant predicates spelled once by Logical.Sql, its order and limit the region's; then selection. This first slice
||| plans one match region, optionally ordered and limited; every other form is refused by name.
module Grizzle.Plan.Rel

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Select

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- planRel: an optimized Rel's plan (first slice: one match region, its order and limit, over tables and relation
-- parameters; every other form refused by name).

||| What planRel reads besides the term: the program's declaration path; the demands and their planned seeks
||| (Analysis.Index.planIndexes of the program's demandsOfRel); the atoms' sizes (Analysis.Bounds); the lowering's
||| renderer for this statement; the spelled name of each index (Ddl's); a relation parameter's column arrays, as the
||| lowering spells them for `unnest`; and the first occurrence and plan name number free in the statement.
public export
record PlanInputs where
  constructor MkPlanInputs
  origin : DeclPath
  demands : List SeekDemand
  planned : Planned demands
  sizes : AtomSizes
  render : SqlRender
  indexIdent : Index -> QualIdent
  rowsArrays : String -> Heading -> List1 (SqlExpr NotNull)
  firstFree : Bits32

||| A planned term: its entry and the next occurrence and plan name number free in the statement.
public export
record PlannedRel (h : Heading) where
  constructor MkPlannedRel
  entry : PlanEntry h
  nextFree : Bits32

||| What one atom of a region reads, for this slice.
public export
data AtomRead = TableRead QualName Heading | RowsRead String Heading | OtherRead String

export
atomRead : Atom renv cenv h -> AtomRead
atomRead (AtomRel (MkRelRef q hd _)) = TableRead q hd
atomRead (AtomRows p hd) = RowsRead p hd
atomRead (AtomLet _ _) = OtherRead "a let binding's rows"
atomRead (AtomValues _ _) = OtherRead "a VALUES list"
atomRead (AtomCall fn _ _) = OtherRead ("a call of " ++ fn)

export
atomReads : Atoms renv cenv out -> List AtomRead
atomReads AtomsNil = []
atomReads (AtomsSnoc rest a) = atomReads rest ++ [atomRead a]

export
headingOfRead : AtomRead -> Lookup Heading
headingOfRead (TableRead _ hd) = Found hd
headingOfRead (RowsRead _ hd) = Found hd
headingOfRead (OtherRead _) = Missing

export
toB32 : Nat -> Bits32
toB32 n = fromInteger (natToInteger n)

export
toNat : Bits32 -> Nat
toNat b = fromInteger (cast b)

||| An Outcome as a planner result.
export
spelled : Outcome a -> Either PlanRefusal a
spelled (Done x) = Right x
spelled (Refused _) = Left TermUnspelled
spelled (Internal _) = Left TermUnspelled

export
traverseE : (a -> Either PlanRefusal b) -> List a -> Either PlanRefusal (List b)
traverseE _ [] = Right []
traverseE f (x :: xs) = case f x of
  Left why => Left why
  Right y => case traverseE f xs of
    Left why => Left why
    Right ys => Right (y :: ys)

-- The column positions an expression reads as plain columns (`ECol`), by row and column.
mutual
  export
  argPlainCols : Args ctx ts -> List (Nat, Nat)
  argPlainCols ArgNil = []
  argPlainCols (ArgCons x xs) = plainCols x ++ argPlainCols xs

  export
  plainCols : Expr ctx tp -> List (Nat, Nat)
  plainCols (ECol r c) = [(rowPos r, colPos c)]
  plainCols _ = []

export
argCount : Args ctx ts -> Nat
argCount ArgNil = 0
argCount (ArgCons _ xs) = S (argCount xs)

||| An equality of two plain columns: their (row, column) positions.
export
columnEquality : Expr ctx TyBool -> Lookup ((Nat, Nat), (Nat, Nat))
columnEquality (EApply (FnCompare CmpEq _) as) = case (argCount as, argPlainCols as) of
  (2, [a, b]) => Found (a, b)
  _ => Missing
columnEquality _ = Missing

export
isEqualityConjunct : Expr ctx TyBool -> Bool
isEqualityConjunct (EApply (FnCompare CmpEq _) _) = True
isEqualityConjunct _ = False

||| The atoms (0-based, rule order) an expression reads, n the region's atom count (atom i is row n - 1 - i).
export
atomsReadBy : Nat -> ThinMask -> List Nat
atomsReadBy n m = filter (\i => maskHas m (minus n (S i))) (natsBelow n)

||| The renderer under a region's atoms, atom 0 pushed first (so the last atom is row 0).
export
renderUnder : SqlRender -> List (SqlIdent, Heading) -> SqlRender
renderUnder = foldl (\r, ah => underAtom r (fst ah) (snd ah))

||| A planned seek of the program's plan: the first demand of relation `rel` binding exactly `eqs`.
public export
record FoundSeek where
  constructor MkFoundSeek
  index : Index
  serving : Serving
  eqPrefix : Nat
  0 seekProof : SeekProof index

export
findSeek : (ds : List SeekDemand) -> Seeks ip ds -> QualName -> List Bits32 -> Lookup FoundSeek
findSeek [] [] _ _ = Missing
findSeek (d :: ds) (s :: ss) rel eqs =
  if andB (d.demandRel == rel) (sortB32 d.eqCols == sortB32 eqs)
    then Found (MkFoundSeek (seekIndex s) (serving s) (eqPrefix s) (MkSeekProof _ d s Refl))
    else findSeek ds ss rel eqs
  where
    sortB32 : List Bits32 -> List Bits32
    sortB32 = sort

||| The accesses of table atom `i` (relation `rel`, heading `hd`, occurrence `occ`): the seek bound by the region's
||| bound classes alone, and each other atom's index nested-loop seek, each one Analysis.Index planned; its shape from
||| its serving and the atom's own non-equality conjuncts (a residual filter).
export
tableAccesses :
  PlanInputs -> RegionFacts -> Nat -> List AtomRead -> Nat -> QualName -> Heading -> Bits32 -> (filtered : Bool) ->
  List Access
tableAccesses inp f n reads i rel hd occ filtered =
  concatMap accessFor ((noRels, fixedColumns f [] (MkAtomId (toB32 i)))
                       :: map (\b => (single b, fixedColumns f (lookupOr [] (atomClasses f (toB32 b))) (MkAtomId (toB32 i))))
                              (filter (\b => not (b == i)) (natsBelow n)))
  where
    colRef : Bits32 -> ColRef
    colRef c = MkColRef i occ (catAttribute inp.render.catalogue
                 (case indexList (toNat c) hd.attributes of
                    Found at => at.attributeName
                    Missing => ""))

    accessFor : (RelSet, List Bits32) -> List Access
    accessFor (needs, eqs) =
      if andB (not (isNone needs)) (isNil eqs) then [] else
      case findSeek inp.demands inp.planned.seeks rel eqs of
        Missing => []
        Found fs =>
          let shape = case fs.serving of
                        KeyPrefix => KeySeek
                        ExactPrefix => if isNil eqs then IndexWalk else (if filtered then FilteredSeek else PrefixSeek)
              order = map (\c => MkSortKey (colRef c) SortAsc) (drop fs.eqPrefix (neToList fs.index.indexCols))
           in [MkAccess (IndexScan fs.index (inp.indexIdent fs.index) SortAsc) (SeekPlanned fs.seekProof) shape needs
                        (seekVisits inp.sizes f (MkAtomId (toB32 i)) eqs) order]

||| The SortKeys of an order over a region's output, each key a plain column of the output that the projection takes
||| from an atom's column; anything else this slice refuses.
export
orderKeys : Nat -> List RegionRel -> Proj out fs -> OrderBy (hd :: cenv) -> Either PlanRefusal (List SortKey)
orderKeys n rels proj ob = traverseE keyOf (ob.firstKey :: ob.laterKeys)
  where
    projCol : Nat -> Proj ctx gs -> Lookup (Nat, Nat)
    projCol _ ProjNil = Missing
    projCol Z (ProjCons e _) = case plainCols e of
      [rc] => Found rc
      _ => Missing
    projCol (S k) (ProjCons _ rest) = projCol k rest

    keyOf : OrderKey (hd :: cenv) -> Either PlanRefusal SortKey
    keyOf (MkOrderKey (MkAnyExpr _ e) dir) = case plainCols e of
      [(Z, k)] => case projCol k proj of
        Found (row, col) =>
          let atom = minus n (S row) in
          case indexList atom rels of
            Found rr => case indexList col rr.columns of
              Found (occ, ident) => Right (MkSortKey (MkColRef atom occ ident) (case dir of
                                                                                Asc => SortAsc
                                                                                Desc => SortDesc))
              Missing => Left (FormNotPlanned "an order key past its relation's columns")
            Missing => Left (FormNotPlanned "an order key over a correlation row")
        Missing => Left (FormNotPlanned "an order key that is not a projected column")
      _ => Left (FormNotPlanned "an order key that is not an output column")

||| The select list of a region: each output attribute labelled by its name, its term spelled under the atoms.
export
selectList : SqlRender -> Heading -> Proj out fs -> Either PlanRefusal (List (SqlIdent, SqlExpr NotNull))
selectList r hd p = go hd.attributes p
  where
    go : List Attribute -> Proj out gs -> Either PlanRefusal (List (SqlIdent, SqlExpr NotNull))
    go (a :: as) (ProjCons e rest) = case spelled (exprSql r e) of
      Left why => Left why
      Right x => map (\xs => (catAttribute r.catalogue a.attributeName, x) :: xs) (go as rest)
    go _ _ = Right []

||| Plan one match region: its atoms (tables and relation parameters), its conjuncts as local predicates, join edges
||| (an equality of two atoms' columns a hashable, mergeable key) and constant predicates, its accesses from the planned
||| seeks, its row bounds from Analysis.Bounds, then fences and selection.
planRegionOf :
  PlanInputs -> (hd : Heading) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) ->
  SetOrBag -> Lookup (OrderBy (hd :: cenv)) -> RowLimit -> Either PlanRefusal (PlannedRel hd)
planRegionOf inp hd atoms sel proj sob order limit =
  let reads = atomReads atoms
      n = length reads
   in case closeView (regionView atoms sel proj) of
        Empty _ _ => Left RegionUnclosed
        BadSlot _ => Left RegionUnclosed
        Consistent facts =>
          case traverseE headed (zip (natsBelow n) reads) of
            Left why => Left why
            Right headed' =>
              let occOf = \i => inp.firstFree + toB32 i
                  aliases = map (\ih => (spell (Alias (occOf (fst ih))), snd ih)) headed'
                  r = renderUnder inp.render aliases
                  conjs = concatMap conjuncts sel
               in case traverseE (\c => spelled (exprSql r c)) conjs of
                    Left why => Left why
                    Right predSql =>
                      let classified = zip (natsBelow (length conjs)) conjs
                          locals = concatMap (localOf n) classified
                          constants = constantsOf n classified
                       in case traverseE (relOf facts n reads locals conjs occOf) (zip (natsBelow n) reads) of
                            Left why => Left why
                            Right rels =>
                              let edges = concatMap (edgeOf n rels) classified in
                              case wantOf rels of
                                Left why => Left why
                                Right want =>
                                  case selectList r hd proj of
                                    Left why => Left why
                                    Right sel' =>
                                      let rowsOf = \s, p => boundOf inp.sizes facts (map (MkAtomId . toB32) (members s))
                                                               (classSetFromList (concatMap (\b => lookupOr [] (atomClasses facts (toB32 b))) (members p)))
                                          next = inp.firstFree + toB32 n
                                          sqlParts = MkRegionSql predSql sel'
                                       in case sob of
                                            BagHead =>
                                              finishRegion (MkJoinRegion hd rowsOf rels edges locals constants want limit BagRows)
                                                sqlParts next RowsMayRepeat
                                            SetHead =>
                                              case uniqueOutput facts (map termOfView (projViewTerms n proj)) of
                                                Missing => Left (FormNotPlanned "a set head without a key of its output (needs DISTINCT)")
                                                Found u =>
                                                  finishRegion (MkJoinRegion hd rowsOf rels edges locals constants want limit SetRows)
                                                    sqlParts next (RowsAreDistinct (MkDistinctProof facts _ u))
  where
    headed : (Nat, AtomRead) -> Either PlanRefusal (Nat, Heading)
    headed (i, rd) = case headingOfRead rd of
      Found h => Right (i, h)
      Missing => case rd of
        OtherRead what => Left (FormNotPlanned what)
        _ => Left (FormNotPlanned "an atom")

    localOf : Nat -> (Nat, Expr out TyBool) -> List LocalPred
    localOf n (k, c) = case atomsReadBy n (exprMask c) of
      [i] => [MkLocalPred k i]
      _ => []

    constantsOf : Nat -> List (Nat, Expr out TyBool) -> List Nat
    constantsOf n kcs = map fst (filter (\kc => isNil (atomsReadBy n (exprMask (snd kc)))) kcs)

    wantOf : List RegionRel -> Either PlanRefusal (List SortKey)
    wantOf rels = case order of
      Missing => Right []
      Found ob => orderKeys (length rels) rels proj ob

    colRefAt : List RegionRel -> Nat -> Nat -> Lookup ColRef
    colRefAt rels atom col = case indexList atom rels of
      Found rr => case indexList col rr.columns of
        Found (occ, ident) => Found (MkColRef atom occ ident)
        Missing => Missing
      Missing => Missing

    ||| A conjunct over two or more atoms as an inner edge: its last atom on the right, the others on the left; an
    ||| equality of one left and one right column its hashable and mergeable key (btree equality is both).
    edgeOf : Nat -> List RegionRel -> (Nat, Expr out TyBool) -> List Edge
    edgeOf n rels (k, c) = case atomsReadBy n (exprMask c) of
      (a :: b :: rest) =>
        let lastAtom = lastOf b rest
            right = single lastAtom
            left = without (fromMembers (a :: b :: rest)) right
            keyPairs = case columnEquality c of
                         Found ((r1, c1), (r2, c2)) =>
                           let a1 = minus n (S r1)
                               a2 = minus n (S r2)
                            in if andB (r1 < n) (r2 < n)
                                 then case (colRefAt rels a1 c1, colRefAt rels a2 c2) of
                                        (Found x, Found y) => if a2 == lastAtom then [(x, y)] else [(y, x)]
                                        _ => []
                                 else []
                         Missing => []
            keyed = not (isNil keyPairs)
         in [MkEdge JoinInner left right (Predicate k) keyPairs keyed keyed keyed]
      _ => []
      where
        lastOf : Nat -> List Nat -> Nat
        lastOf x [] = x
        lastOf _ (y :: ys) = lastOf y ys

    relOf : RegionFacts -> Nat -> List AtomRead -> List LocalPred -> List (Expr out TyBool) -> (Nat -> Bits32) ->
            (Nat, AtomRead) -> Either PlanRefusal RegionRel
    relOf f n reads locals conjs occOf (i, TableRead rel h) =
      let occ = occOf i
          own = map (.pred) (filter (\l => l.rel == i) locals)
          filtered = any (\k => case indexList k conjs of
                                  Found c => not (isEqualityConjunct c)
                                  Missing => False) own
          cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
       in case tableAccesses inp f n reads i rel h occ filtered of
            [] => Left (SeekNotPlanned i)
            (a :: as) => Right (MkRegionRel (TableRel occ rel (catTable inp.render.catalogue rel)) h cols (MkNonEmpty a as))
    relOf f n reads locals conjs occOf (i, RowsRead p h) =
      let occ = occOf i
          cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
          visits = boundOf inp.sizes f [MkAtomId (toB32 i)] (classSetFromList [])
       in Right (MkRegionRel (ParamArrays occ (inp.rowsArrays p h)) h cols
                   (MkNonEmpty (MkAccess ValuesScan ValuesOk WholeRows noRels visits []) []))
    relOf _ _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)

    finishRegion : (region : JoinRegion) -> RegionSql -> Bits32 -> (0 d : RowsDistinct region.rowsKind) ->
                   Either PlanRefusal (PlannedRel region.output)
    finishRegion region sqlParts next d =
      case checkBool (regionWidth region <= joinProblemCap) of
        IsFalse _ => Left (FormNotPlanned "a region past eight relations (fencing lands with the second slice)")
        IsTrue _ =>
          case selectPlan (MkProblem region []) sqlParts [] d of
            Left why => Left why
            Right e => Right (MkPlannedRel e next)

||| The plan of an optimized term, its statement's aliases and plan names numbered from `firstFree`: one match region,
||| optionally ordered and limited. Every other form (aggregation, recursion, let bindings, dependent joins, unions) is
||| refused by name until the second slice.
export
planRel : PlanInputs -> Rel renv cenv h -> Either PlanRefusal (PlannedRel h)
planRel inp (Join hd atoms sel proj sob _) = planRegionOf inp hd atoms sel proj sob Missing AllRows
planRel inp (OrderLimit ExactOrder (Join hd atoms sel proj sob _) ob lim _) =
  case lim of
    Unlimited => planRegionOf inp hd atoms sel proj sob (Found ob) AllRows
    LimitTo e => case spelled (exprSql inp.render e) of
      Left why => Left why
      Right x => planRegionOf inp hd atoms sel proj sob (Found ob) (FirstRows x)
planRel _ (OrderLimit NearestFirst _ _ _ _) = Left (FormNotPlanned "a nearest-first order")
planRel _ (OrderLimit _ _ _ _ _) = Left (FormNotPlanned "an order over a term other than one match region")
planRel _ (GroupBy _ _ _ _) = Left (FormNotPlanned "an aggregation")
planRel _ (FacetUnion _ _ _ _) = Left (FormNotPlanned "a union")
planRel _ (Fix _ _ _) = Left (FormNotPlanned "a recursive rule")
planRel _ (Let _ _ _) = Left (FormNotPlanned "a let binding")
planRel _ (DJoin _ _ _ _ _) = Left (FormNotPlanned "a dependent join")
