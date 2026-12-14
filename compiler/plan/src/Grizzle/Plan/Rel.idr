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
spelled (Refused rs) = Left (TermRefused rs)
spelled (Internal ice) = Left (TermBroken ice)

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

||| The renderer a region's terms are spelled under once its occurrences are bound: row j below n is atom n - 1 - j
||| (atom 0 pushed first, as the rule binds them), read through `cols` at its occurrence; past them `skip` rows the
||| region's terms never reach here (a correlated region's outer row, spelled by correlatedSpell), then the statement's
||| own.
renderBound : SqlRender -> Nat -> (skip : Nat) -> (Nat -> Bits32) -> (Bits32 -> Nat -> SqlExpr NotNull) -> SqlRender
renderBound r n skip occOf cols = MkSqlRender r.catalogue ({ stmtColumn := col } r.statement)
  where
    col : Nat -> Nat -> SqlExpr NotNull
    col j p = if j < n then cols (occOf (minus n (S j))) p else stmtColumn r.statement (minus j (n + skip)) p

||| A region term as a Spell: the occurrences it reads (exprMask, exactly), each with its columns' names in its
||| heading's order (`columnsOf` by atom), and its SQL once Plan.Project has bound them in the region applying it.
termSpell : SqlRender -> Nat -> (skip : Nat) -> (Nat -> Bits32) -> (Nat -> List SqlIdent) -> Expr ctx tp -> Spell
termSpell r n skip occOf columnsOf e =
  MkSpell (map (\i => (occOf i, columnsOf i)) (atomsReadBy n (exprMask e))) (\cols => exprSql (renderBound r n skip occOf cols) e)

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

||| The region's atom at position `i`.
export
atomAt : Facts q at -> Nat -> Lookup (AtomAt q at)
atomAt f i = findFirst (\a => atomPosition a == toB32 i) (atomsOf f)

||| The classes of every column of the region's atoms at the given positions.
classesOfAtoms : Facts q at -> List Nat -> List (ClassAt q at)
classesOfAtoms f is = concatMap (\b => case atomAt f b of
                                         Found a => columnClasses f a
                                         Missing => []) is

||| The accesses of table atom `i` (relation `rel`, heading `hd`, occurrence `occ`) of a match region whose atoms are
||| the join region's relations from `base`: the seek bound by the region's bound classes alone (`outer` the join
||| region's relations those bindings read, none but for a correlated region), and each other atom's index nested-loop
||| seek, each one Analysis.Index planned; its shape from its serving and the atom's own non-equality conjuncts (a
||| residual filter).
export
tableAccesses :
  PlanInputs -> Facts q at -> AtomAt q at -> (base : Nat) -> (outer : RelSet) -> Nat -> List AtomRead -> Nat -> QualName ->
  Heading -> Bits32 -> (filtered : Bool) -> List Access
tableAccesses inp f ai base outer n reads i rel hd occ filtered =
  concatMap accessFor ((outerOf (fixedColumns f [] ai), fixedColumns f [] ai)
                       :: map (\b => let cols = fixedColumns f (classesOfAtoms f [b]) ai
                                      in (union (outerOf cols) (single (base + b)), cols))
                              (filter (\b => not (b == i)) (natsBelow n)))
  where
    ||| `outer` when a bound column's class is bound by the correlated outer row, none otherwise.
    outerOf : List Bits32 -> RelSet
    outerOf cs =
      let classes = columnClasses f ai
          isOuter = \c => case indexList (toNat c) classes of
                            Found k => case boundOfClass f k of
                              Outer _ _ => True
                              _ => False
                            Missing => False
       in if any isOuter cs then outer else noRels

    colRef : Bits32 -> ColRef
    colRef c = MkColRef (base + i) occ (catAttribute inp.render.catalogue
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
                        (seekVisits inp.sizes f ai eqs) order]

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

||| The select list of a region: each output attribute labelled by its name, its term a Spell.
selectList : SqlRender -> Nat -> (Nat -> Bits32) -> (Nat -> List SqlIdent) -> Heading -> Proj out fs -> List (SqlIdent, Spell)
selectList r n occOf columnsOf hd p = go hd.attributes p
  where
    go : List Attribute -> Proj out gs -> List (SqlIdent, Spell)
    go (a :: as) (ProjCons e rest) = (catAttribute r.catalogue a.attributeName, termSpell r n 0 occOf columnsOf e) :: go as rest
    go _ _ = []

||| One match region's share of a join region: its relations (the join region's from `base`), the conjuncts it applies
||| as its relations' own predicates, inner edges and constants (ordinals from `predBase`), each conjunct's Spell, and
||| its relations' column names.
record Part where
  constructor MkPart
  rels : List RegionRel
  edges : List Edge
  locals : List LocalPred
  constants : List Nat
  preds : List Spell
  columnsOf : Nat -> List SqlIdent

||| A conjunct over one atom: its relation's own predicate.
localOf : (base, predBase, n : Nat) -> (Nat, Expr out TyBool) -> List LocalPred
localOf base predBase n (k, c) = case atomsReadBy n (exprMask c) of
  [i] => [MkLocalPred (predBase + k) (base + i)]
  _ => []

||| The conjuncts over no atom: constant predicates.
constantsOf : (predBase, n : Nat) -> List (Nat, Expr out TyBool) -> List Nat
constantsOf predBase n kcs = map (\kc => predBase + fst kc) (filter (\kc => isNil (atomsReadBy n (exprMask (snd kc)))) kcs)

colRefAt : (base : Nat) -> List RegionRel -> Nat -> Nat -> Lookup ColRef
colRefAt base rels atom col = case indexList atom rels of
  Found rr => case indexList col rr.columns of
    Found (occ, ident) => Found (MkColRef (base + atom) occ ident)
    Missing => Missing
  Missing => Missing

||| A conjunct over two or more atoms as an inner edge: its last atom on the right, the others on the left; an
||| equality of one left and one right column its hashable and mergeable key (btree equality is both).
edgeOf : (base, predBase, n : Nat) -> List RegionRel -> (Nat, Expr out TyBool) -> List Edge
edgeOf base predBase n rels (k, c) = case atomsReadBy n (exprMask c) of
  (a :: b :: rest) =>
    let lastAtom = lastOf b rest
        right = single (base + lastAtom)
        left = without (fromMembers (map (base +) (a :: b :: rest))) right
        keyPairs = case columnEquality c of
                     Found ((r1, c1), (r2, c2)) =>
                       let a1 = minus n (S r1)
                           a2 = minus n (S r2)
                        in if andB (r1 < n) (r2 < n)
                             then case (colRefAt base rels a1 c1, colRefAt base rels a2 c2) of
                                    (Found x, Found y) => if a2 == lastAtom then [(x, y)] else [(y, x)]
                                    _ => []
                             else []
                     Missing => []
        keyed = not (isNil keyPairs)
     in [MkEdge JoinInner left right (Predicate (predBase + k)) keyPairs keyed keyed keyed]
  _ => []
  where
    lastOf : Nat -> List Nat -> Nat
    lastOf x [] = x
    lastOf _ (y :: ys) = lastOf y ys

||| The relation of atom `i` of a match region (the join region's relation `base + i`, occurrence `occOf i`), its
||| seeks bound by the region's bound classes reading `outer`.
relOf :
  PlanInputs -> Facts q at -> (base : Nat) -> (outer : RelSet) -> Nat -> List AtomRead -> List LocalPred ->
  List (Expr out TyBool) -> (predBase : Nat) -> (Nat -> Bits32) -> (Nat, AtomRead) -> Either PlanRefusal RegionRel
relOf inp f base outer n reads locals conjs predBase occOf (i, TableRead rel h) =
  let occ = occOf i
      own = map (\l => minus l.pred predBase) (filter (\l => l.rel == base + i) locals)
      filtered = any (\k => case indexList k conjs of
                              Found c => not (isEqualityConjunct c)
                              Missing => False) own
      cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
   in case (case atomAt f i of
              Found ai => tableAccesses inp f ai base outer n reads i rel h occ filtered
              Missing => []) of
        [] => Left (SeekNotPlanned (base + i))
        (a :: as) => Right (MkRegionRel (TableRel occ rel (catTable inp.render.catalogue rel)) h cols (MkNonEmpty a as))
relOf inp f base _ n reads locals conjs predBase occOf (i, RowsRead p h) =
  let occ = occOf i
      cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
      visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
   in Right (MkRegionRel (ParamArrays occ (inp.rowsArrays p h)) h cols
               (MkNonEmpty (MkAccess ValuesScan ValuesOk WholeRows noRels visits []) []))
relOf _ _ _ _ _ _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)

||| A match region's part of a join region: its atoms the join region's relations from `base` (occurrences from
||| `firstFree + base`), `conjs` its conjuncts applied inside it (ordinals from `predBase`), its seeks bound by its
||| bound classes reading `outer`.
partOf :
  PlanInputs -> Facts q at -> (base : Nat) -> (outer : RelSet) -> (skip : Nat) -> (predBase : Nat) -> Atoms renv cenv out ->
  List (Expr out TyBool) -> Either PlanRefusal Part
partOf inp facts base outer skip predBase atoms conjs =
  let reads = atomReads atoms
      n = length reads
      occOf = \i => inp.firstFree + toB32 (base + i)
      classified = zip (natsBelow (length conjs)) conjs
      locals = concatMap (localOf base predBase n) classified
   in case traverseE (relOf inp facts base outer n reads locals conjs predBase occOf) (zip (natsBelow n) reads) of
        Left why => Left why
        Right rels =>
          let columnsOf = \i => case indexList i rels of
                                  Found rr => map snd rr.columns
                                  Missing => []
           in Right (MkPart rels (concatMap (edgeOf base predBase n rels) classified) locals (constantsOf predBase n classified)
                       (map (termSpell inp.render n skip occOf columnsOf) conjs) columnsOf)

||| Partition the region into join problems of at most eight relations (Plan.Enumerate.partitionFences, its fences
||| named from `next`), then select its plan; the statement's SQL is bound to the problems' regions only when it is
||| printed (Plan.Project), so a predicate partitioning moved into a fence is spelled there.
finishRegion : (region : JoinRegion) -> RegionSql -> Bits32 -> (0 d : RowsDistinct region.rowsKind) ->
               Either PlanRefusal (PlannedRel region.output)
finishRegion region sqlParts next d =
  case partitionFences next region of
    FenceRefused why => Left (FenceUnbuilt why)
    Fenced p kind out =>
      case selectPlan p sqlParts (replace {p = RowsDistinct} (sym kind) d) of
        Left why => Left why
        Right e => Right (MkPlannedRel (replace {p = PlanEntry} out e) (next + toB32 (length p.fences)))

||| The rows kind of a region's head, with its proof: a set head only with Analysis.Closure's proof that the head's
||| terms hold a key of the region.
headKind : Facts q at -> SetOrBag -> Either PlanRefusal (rk : RowsKind ** RowsDistinct rk)
headKind _ BagHead = Right (BagRows ** RowsMayRepeat)
headKind facts SetHead = case uniqueOutput facts (headTerms facts) of
  NotUnique _ => Left (FormNotPlanned "a set head without a key of its output (needs DISTINCT)")
  IsUnique u => Right (SetRows ** RowsAreDistinct (MkDistinctProof _ _ _ _ u))

||| Plan one match region: its atoms (tables and relation parameters), its conjuncts as local predicates, join edges
||| (an equality of two atoms' columns a hashable, mergeable key) and constant predicates, its accesses from the planned
||| seeks, its row bounds from Analysis.Bounds, then fences and selection.
planRegionOf :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} ->
  PlanInputs -> Facts q at -> (hd : Heading) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) ->
  SetOrBag -> Lookup (OrderBy (hd :: cenv)) -> RowLimit -> Either PlanRefusal (PlannedRel hd)
planRegionOf inp facts hd atoms sel proj sob order limit =
  let n = length (atomReads atoms)
      occOf = \i => inp.firstFree + toB32 i
   in case partOf inp facts 0 noRels 0 0 atoms (concatMap conjuncts sel) of
        Left why => Left why
        Right part => case (wantOf part.rels, headKind facts sob) of
          (Left why, _) => Left why
          (_, Left why) => Left why
          (Right want, Right (rk ** d)) =>
            let rowsOf = \s, p => boundOf inp.sizes facts (filterMapLookup (atomAt facts) (members s))
                                     (classesOf (classesOfAtoms facts (members p)))
             in finishRegion (MkJoinRegion hd rowsOf part.rels part.edges part.locals part.constants want limit rk)
                  (MkRegionSql part.preds (selectList inp.render n occOf part.columnsOf hd proj))
                  (inp.firstFree + toB32 n) d
  where
    wantOf : List RegionRel -> Either PlanRefusal (List SortKey)
    wantOf rels = case order of
      Missing => Right []
      Found ob => orderKeys (length rels) rels proj ob

-- ---------------------------------------------------------------------------------------------------------------
-- A semijoin or antijoin of two match regions (DJoin DSemi / DAnti, the right side correlated with the left's output):
-- one join region of both sides' atoms, the right side's own conjuncts inside it, the correlated ones one semijoin or
-- antijoin edge from the left atoms they read to the whole right side, printed EXISTS / NOT EXISTS (PostgreSQL pulls
-- both up into one join problem).

||| The left output's columns as the left atoms' plain columns, by output position: (atom, column).
plainHead : Nat -> Proj out fs -> List (Lookup (Nat, Nat))
plainHead n ProjNil = []
plainHead n (ProjCons e rest) =
  (case plainCols e of
     [(row, col)] => if row < n then Found (minus n (S row), col) else Missing
     _ => Missing) :: plainHead n rest

||| A correlated conjunct's Spell: the right side's atoms (rows below `nr`) through its occurrences, the left output's
||| column p (row `nr`) through the left atom `heads` names for it, the statement's rows past both.
correlatedSpell :
  SqlRender -> (nr : Nat) -> (Nat -> Bits32) -> (Nat -> List SqlIdent) -> List (Lookup (Nat, Nat)) -> (Nat -> Bits32) ->
  (Nat -> List SqlIdent) -> Expr ctx TyBool -> Spell
correlatedSpell r nr occR colsR heads occL colsL e =
  let leftAtoms = nub (concatMap (\h => case h of
                                          Found (a, _) => [a]
                                          Missing => []) heads)
   in MkSpell (map (\i => (occR i, colsR i)) (atomsReadBy nr (exprMask e)) ++ map (\a => (occL a, colsL a)) leftAtoms)
        (\cols => exprSql (MkSqlRender r.catalogue ({ stmtColumn := col cols } r.statement)) e)
  where
    col : (Bits32 -> Nat -> SqlExpr NotNull) -> Nat -> Nat -> SqlExpr NotNull
    col cols j p =
      if j < nr then cols (occR (minus nr (S j))) p
      else if j == nr
        then case indexList p heads of
               Found (Found (a, c)) => cols (occL a) c
               _ => cols (occL 0) p
        else stmtColumn r.statement (minus j (S nr)) p

||| Whether a conjunct of the right side reads the left output (row `nr`).
correlated : (nr : Nat) -> Expr ctx TyBool -> Bool
correlated nr c = maskHas (exprMask c) nr

||| The one conjunct of several: their SQL joined by AND.
conjoined : List Spell -> Spell
conjoined sps = MkSpell (concatMap (.reads) sps) (\cols => andAll (map (\sp => sp.spelling cols) sps))
  where
    andAll : List (Outcome (SqlExpr NotNull)) -> Outcome (SqlExpr NotNull)
    andAll [] = Done (ELit (LitBool True))
    andAll [x] = x
    andAll (x :: y :: rest) = andThen x (\a => mapOutcome (EBinOp OpAnd a) (andAll (y :: rest)))

||| Plan `left ⋉ right` or `left ▷ right` over two match regions with their facts.
planSemi :
  {0 ql, subl, qr, subr : SomeRel} -> {0 atl : RegionAt ql subl} -> {0 atr : RegionAt qr subr} ->
  PlanInputs -> JoinType -> Facts ql atl -> Facts qr atr ->
  (hd : Heading) -> Atoms renv cenv outl -> List (Expr outl TyBool) -> Proj outl (attributes hd) -> SetOrBag ->
  Atoms renv (hd :: cenv) outr -> List (Expr outr TyBool) ->
  Either PlanRefusal (PlannedRel hd)
planSemi inp kind fl fr hd atomsL selL projL sobL atomsR selR =
  let nl = length (atomReads atomsL)
      nr = length (atomReads atomsR)
      conjsL = concatMap conjuncts selL
      conjsR = concatMap conjuncts selR
      inside = filter (\c => not (correlated nr c)) conjsR
      across = filter (correlated nr) conjsR
      heads = plainHead nl projL
      leftAtoms = nub (concatMap (\h => case h of
                                        Found (a, _) => [a]
                                        Missing => []) heads)
      outerSet = fromMembers leftAtoms
   in if any (\h => case h of
                      Found _ => False
                      Missing => True) heads
        then Left (FormNotPlanned "a correlation through a left output column that is not an atom's column")
        else if isNil across then Left (FormNotPlanned "an uncorrelated semijoin or antijoin")
        else case (partOf inp fl 0 noRels 0 0 atomsL conjsL, partOf inp fr nl outerSet 1 (length conjsL) atomsR inside) of
          (Left why, _) => Left why
          (_, Left why) => Left why
          (Right pl, Right pr) => case headKind fl sobL of
            Left why => Left why
            Right (rk ** d) =>
              let occL = \i => inp.firstFree + toB32 i
                  occR = \i => inp.firstFree + toB32 (nl + i)
                  k = length conjsL + length inside
                  spells = map (correlatedSpell inp.render nr occR pr.columnsOf heads occL pl.columnsOf) across
                             ++ filterMapLookup (\k' => indexList (minus k' (length conjsL)) pr.preds) pr.constants
                  keys = concatMap (keyOf nl nr heads pl.rels pr.rels) across
                  keysOnly = andB (length keys == length across) (isNil pr.constants)
                  rightSet = fromMembers (map (nl +) (natsBelow nr))
                  edge = MkEdge kind outerSet rightSet (Predicate k) keys keysOnly (not (isNil keys)) (not (isNil keys))
                  rowsOf = \s, p =>
                    let sl = filter (\i => i < nl) (members s)
                        sr = map (\i => minus i nl) (filter (\i => i >= nl) (members s))
                        pl' = filter (\i => i < nl) (members p)
                        pr' = map (\i => minus i nl) (filter (\i => i >= nl) (members p))
                        lrows = boundOf inp.sizes fl (filterMapLookup (atomAt fl) sl) (classesOf (classesOfAtoms fl pl'))
                        bound = subsetOf outerSet (union s p)
                        rrows = if isNil sr then atMost 1
                                else if bound
                                  then boundOf inp.sizes fr (filterMapLookup (atomAt fr) sr) (classesOf (classesOfAtoms fr pr'))
                                  else foldl (\acc, a => boundProduct acc (seekVisits inp.sizes fr a [])) (atMost 1)
                                         (filterMapLookup (atomAt fr) sr)
                     in boundProduct lrows rrows
               in finishRegion
                    (MkJoinRegion hd rowsOf (pl.rels ++ pr.rels) (pl.edges ++ pr.edges ++ [edge]) (pl.locals ++ pr.locals)
                       pl.constants [] AllRows rk)
                    (MkRegionSql (pl.preds ++ pr.preds ++ [conjoined spells]) (selectList inp.render nl occL pl.columnsOf hd projL))
                    (inp.firstFree + toB32 (nl + nr)) d
  where
    ||| A correlated equality of a right atom's column and a left output column as an edge key (left column, right
    ||| column).
    keyOf : (nl, nr : Nat) -> List (Lookup (Nat, Nat)) -> List RegionRel -> List RegionRel -> Expr outr TyBool ->
            List (ColRef, ColRef)
    keyOf nl nr heads relsL relsR c = case columnEquality c of
      Found ((r1, c1), (r2, c2)) =>
        let pair = \ri, ci, ro, co =>
                     if andB (ri < nr) (ro == nr)
                       then case indexList co heads of
                              Found (Found (la, lc)) => case (colRefAt 0 relsL la lc, colRefAt nl relsR (minus nr (S ri)) ci) of
                                (Found x, Found y) => [(x, y)]
                                _ => []
                              _ => []
                       else []
         in pair r1 c1 r2 c2 ++ pair r2 c2 r1 c1
      Missing => []

||| The plan of a term whose one region's facts are `facts`: one match region, optionally ordered and limited.
planShape :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} -> PlanInputs -> Facts q at -> Rel renv cenv h ->
  Either PlanRefusal (PlannedRel h)
planShape inp facts (Join hd atoms sel proj sob _) = planRegionOf inp facts hd atoms sel proj sob Missing AllRows
planShape inp facts (OrderLimit ExactOrder (Join hd atoms sel proj sob _) ob lim _) =
  case lim of
    Unlimited => planRegionOf inp facts hd atoms sel proj sob (Found ob) AllRows
    LimitTo e => case spelled (exprSql inp.render e) of
      Left why => Left why
      Right x => planRegionOf inp facts hd atoms sel proj sob (Found ob) (FirstRows x)
planShape _ _ (OrderLimit NearestFirst _ _ _ _) = Left (FormNotPlanned "a nearest-first order")
planShape _ _ (OrderLimit _ _ _ _ _) = Left (FormNotPlanned "an order over a term other than one match region")
planShape _ _ (GroupBy _ _ _ _) = Left (FormNotPlanned "an aggregation")
planShape _ _ (FacetUnion _ _ _ _) = Left (FormNotPlanned "a union")
planShape _ _ (Fix _ _ _) = Left (FormNotPlanned "a recursive rule")
planShape _ _ (Let _ _ _) = Left (FormNotPlanned "a let binding")
planShape _ _ (DJoin _ _ _ _ _) = Left (FormNotPlanned "a dependent join over other than two match regions")

||| The plan of a term whose two regions' facts are `fl` and `fr` (decompose's order: a dependent join's left, then
||| its right): a semijoin or antijoin of two match regions.
planPair :
  {0 ql, subl, qr, subr : SomeRel} -> {0 atl : RegionAt ql subl} -> {0 atr : RegionAt qr subr} ->
  PlanInputs -> Facts ql atl -> Facts qr atr -> Rel renv cenv h -> Either PlanRefusal (PlannedRel h)
planPair inp fl fr (DJoin DSemi (Join hd atomsL selL projL sobL _) (Join _ atomsR selR _ _ _) SemiOut _) =
  planSemi inp JoinSemi fl fr hd atomsL selL projL sobL atomsR selR
planPair inp fl fr (DJoin DAnti (Join hd atomsL selL projL sobL _) (Join _ atomsR selR _ _ _) AntiOut _) =
  planSemi inp JoinAnti fl fr hd atomsL selL projL sobL atomsR selR
planPair _ _ _ _ = Left (FormNotPlanned "a term of two regions other than a semijoin or antijoin of two match regions")

||| The plan of an optimized term, its statement's aliases and plan names numbered from `firstFree`: its regions
||| (Analysis.Closure.decompose, every token indexed by the term): one match region, or a semijoin or antijoin of two.
export
planRel : PlanInputs -> Rel renv cenv h -> Either PlanRefusal (PlannedRel h)
planRel inp q =
  case decompose q of
    Refused rs => Left (TermRefused rs)
    Internal ice => Left (TermBroken ice)
    Done rs => case rs.regions of
      [e] => case e.closure of
        EmptyRegion _ => Left RegionUnclosed
        Consistent facts => planShape inp facts q
      [el, er] => case (el.closure, er.closure) of
        (Consistent fl, Consistent fr) => planPair inp fl fr q
        _ => Left RegionUnclosed
      _ => Left (FormNotPlanned "a term of more than two regions")
