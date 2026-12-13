||| problemOf: an optimized logical term's join problem, indexed by the term. A match region's atoms become the region's relations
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
import Grizzle.Logical.Write
import Grizzle.Scalar.Sql
import Grizzle.Sql.Prepared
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
-- The problem of an optimized Rel (first slice: one match region, its order and limit, over tables and relation
-- parameters; every other form refused by name).

-- ---------------------------------------------------------------------------------------------------------------
-- The problem of a term, indexed by it.

||| The order a statement's rows must leave in: none, or the term's own order (exact, or nearest-first).
public export
data OrderReq : Heading -> Type where
  Unordered : OrderReq h
  OrderedBy : OrderMode -> OrderBy [h] -> OrderReq h

||| The order a term states for its rows.
public export
orderReqOf : Rel [] [] h -> OrderReq h
orderReqOf (OrderLimit mode _ ob _ _) = OrderedBy mode ob
orderReqOf _ = Unordered

||| The rows kind a match region's head states.
public export
kindOf : SetOrBag -> RowsKind
kindOf SetHead = SetRows
kindOf BagHead = BagRows

||| Whether a term's rows are a set or a bag: its match region's head, through an order and limit; every other form is a
||| set (a relation).
public export
rowsKindOf : Rel [] [] h -> RowsKind
rowsKindOf (Join _ _ _ _ sob _) = kindOf sob
rowsKindOf (OrderLimit _ t _ _ _) = rowsKindOf t
rowsKindOf _ = SetRows

||| The wire type of each `$n` of a statement over parameters `ps`, in order: a scalar parameter's type, and a relation
||| parameter as one array per attribute (read back by `unnest`).
public export
paramTypesOf : SqlNames -> List ParamSpec -> List SqlType
paramTypesOf _ [] = []
paramTypesOf ns (ScalarParam _ t :: ps) = sqlTypeOf ns t :: paramTypesOf ns ps
paramTypesOf ns (RowsParam _ hd :: ps) = map (\a => TyArray (sqlTypeOf ns a.attributeTy)) hd.attributes ++ paramTypesOf ns ps

||| A statement's join problem, made only by `problemOf` from the term `t` over parameters `ps`: its fenced problems and
||| its SQL, its output heading the term's, its rows the kind the term states (a set with the proof that they are
||| distinct), the wire type of each parameter, derived from `ps`, and its result columns, from the heading.
export
data Problem : (0 ps : List ParamSpec) -> (0 t : Rel [] [] h) -> (0 ord : OrderReq h) -> (0 rk : RowsKind) -> Type where
  MkProblem : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h} -> {0 rk : RowsKind}
           -> (paramTypes : List SqlType) -> (columns : List Column) -> (joins : JoinProblem) -> (sql : RegionSql)
           -> (0 out : joins.top.output = h) -> (0 kind : joins.top.rowsKind = rk) -> (0 distinct : RowsDistinct rk)
           -> Problem {h} ps t ord rk

export
problemParamTypes : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h}
  -> {0 rk : RowsKind} -> Problem ps t ord rk -> List SqlType
problemParamTypes (MkProblem ts _ _ _ _ _ _) = ts

||| The statement's result columns: each output attribute by the label its select list gives it, and its type.
export
problemColumns : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h}
  -> {0 rk : RowsKind} -> Problem ps t ord rk -> List Column
problemColumns (MkProblem _ cs _ _ _ _ _) = cs

export
problemJoins : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h}
  -> {0 rk : RowsKind} -> Problem ps t ord rk -> JoinProblem
problemJoins (MkProblem _ _ j _ _ _ _) = j

export
problemSql : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h}
  -> {0 rk : RowsKind} -> Problem ps t ord rk -> RegionSql
problemSql (MkProblem _ _ _ sql _ _ _) = sql

export
0 problemOut : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h}
  -> {0 rk : RowsKind} -> (p : Problem {h} ps t ord rk) -> (problemJoins p).top.output = h
problemOut (MkProblem _ _ _ _ out _ _) = out

export
0 problemKind : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h}
  -> {0 rk : RowsKind} -> (p : Problem ps t ord rk) -> (problemJoins p).top.rowsKind = rk
problemKind (MkProblem _ _ _ _ _ kind _) = kind

export
0 problemDistinct : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 t : Rel [] [] h} -> {0 ord : OrderReq h}
  -> {0 rk : RowsKind} -> Problem ps t ord rk -> RowsDistinct rk
problemDistinct (MkProblem _ _ _ _ _ _ d) = d

||| What problemOf reads besides the term: the program's declaration path; the demands and their planned seeks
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
||| (atom 0 pushed first, as the rule binds them), read through `cols` at its occurrence; the rows past the region's
||| are the statement's own.
renderBound : SqlRender -> Nat -> (Nat -> Bits32) -> (Bits32 -> Nat -> SqlExpr NotNull) -> SqlRender
renderBound r n occOf cols = MkSqlRender r.catalogue ({ stmtColumn := col } r.statement)
  where
    col : Nat -> Nat -> SqlExpr NotNull
    col j p = if j < n then cols (occOf (minus n (S j))) p else stmtColumn r.statement (minus j n) p

||| A region term as a Spell: the occurrences it reads (exprMask, exactly), each with its columns' names in its
||| heading's order (`columnsOf` by atom), and its SQL once Plan.Project has bound them in the region applying it.
termSpell : SqlRender -> Nat -> (Nat -> Bits32) -> (Nat -> List SqlIdent) -> Expr ctx tp -> Spell
termSpell r n occOf columnsOf e =
  MkSpell (map (\i => (occOf i, columnsOf i)) (atomsReadBy n (exprMask e))) (\cols => exprSql (renderBound r n occOf cols) e)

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
||| The region's atom at position `i`.
export
atomAt : Facts q at -> Nat -> Lookup (AtomAt q at)
atomAt f i = findFirst (\a => atomPosition a == toB32 i) (atomsOf f)

||| The classes of every column of the region's atoms at the given positions.
classesOfAtoms : Facts q at -> List Nat -> List (ClassAt q at)
classesOfAtoms f is = concatMap (\b => case atomAt f b of
                                         Found a => columnClasses f a
                                         Missing => []) is

export
tableAccesses :
  PlanInputs -> Facts q at -> AtomAt q at -> Nat -> List AtomRead -> Nat -> QualName -> Heading -> Bits32 ->
  (filtered : Bool) -> List Access
tableAccesses inp f ai n reads i rel hd occ filtered =
  concatMap accessFor ((noRels, fixedColumns f [] ai)
                       :: map (\b => (single b, fixedColumns f (classesOfAtoms f [b]) ai))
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
    go (a :: as) (ProjCons e rest) = (catAttribute r.catalogue a.attributeName, termSpell r n occOf columnsOf e) :: go as rest
    go _ _ = []

-- The proof a head's rows are what it states: a bag's may repeat; a set's are distinct by the proof given (its
-- output's key, Analysis.Closure's UniqueOutput), asked for only for a set.
distinctOf : (sob : SetOrBag) -> Lazy (Either PlanRefusal DistinctProof) -> Either PlanRefusal (RowsDistinct (kindOf sob))
distinctOf BagHead _ = Right RowsMayRepeat
distinctOf SetHead unique = case unique of
  Left why => Left why
  Right d => Right (RowsAreDistinct d)

-- One region's problem: partitioned into join problems of at most eight relations (Plan.Enumerate.partitionFences,
-- its fences named from `next`), its SQL bound to the problems' regions only when printed (Plan.Project), its
-- parameter types derived from `ps` and its columns from `hd`.
regionProblem : (names : SqlNames) -> (ps : List ParamSpec) -> (hd : Heading) -> {0 t : Rel [] [] hd}
             -> {0 ord : OrderReq hd} -> {0 rk : RowsKind} -> (next : Bits32) -> (region : JoinRegion) -> RegionSql
             -> (0 rout : region.output = hd) -> (0 rkind : region.rowsKind = rk) -> (0 d : RowsDistinct rk)
             -> Either PlanRefusal (Problem ps t ord rk)
regionProblem names ps hd next region sqlParts rout rkind d =
  case partitionFences next region of
    FenceRefused why => Left (FenceUnbuilt why)
    Fenced p kind out =>
      let columns = zipWith (\l, a => MkColumn (identText (fst l)) (sqlTypeOf names a.attributeTy))
                      sqlParts.select hd.attributes in
      Right (MkProblem (paramTypesOf names ps) columns p sqlParts (trans out rout) (trans kind rkind) d)

||| Plan one match region: its atoms (tables and relation parameters), its conjuncts as local predicates, join edges
||| (an equality of two atoms' columns a hashable, mergeable key) and constant predicates, its accesses from the planned
||| seeks, its row bounds from Analysis.Bounds, then fences and selection.
planRegionOf :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} ->
  PlanInputs -> (ps : List ParamSpec) -> Facts q at -> (hd : Heading) -> {0 t : Rel [] [] hd} -> {0 ord : OrderReq hd} ->
  Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) ->
  (sob : SetOrBag) -> Lookup (OrderBy (hd :: cenv)) -> RowLimit -> Either PlanRefusal (Problem ps t ord (kindOf sob))
planRegionOf inp ps facts hd atoms sel proj sob order limit =
  let reads = atomReads atoms
      n = length reads
   in     let occOf = \i => inp.firstFree + toB32 i
              conjs = concatMap conjuncts sel
              classified = zip (natsBelow (length conjs)) conjs
              locals = concatMap (localOf n) classified
              constants = constantsOf n classified
           in case traverseE (relOf facts n reads locals conjs occOf) (zip (natsBelow n) reads) of
                Left why => Left why
                Right rels =>
                  let edges = concatMap (edgeOf n rels) classified in
                  case wantOf rels of
                    Left why => Left why
                    Right want =>
                      let rowsOf = \s, p => boundOf inp.sizes facts (filterMapLookup (atomAt facts) (members s))
                                               (classesOf (classesOfAtoms facts (members p)))
                          columnsOf = \i => case indexList i rels of
                                                Found rr => map snd rr.columns
                                                Missing => []
                          sqlParts = MkRegionSql (map (termSpell inp.render n occOf columnsOf) conjs)
                                       (selectList inp.render n occOf columnsOf hd proj)
                       in case distinctOf sob (case uniqueOutput facts (headTerms facts) of
                                                 NotUnique _ => Left (FormNotPlanned "a set head without a key of its output (needs DISTINCT)")
                                                 IsUnique u => Right (MkDistinctProof _ _ _ _ u)) of
                            Left why => Left why
                            Right d =>
                              regionProblem (sqlNames inp.render.catalogue) ps hd (inp.firstFree + toB32 n)
                                (MkJoinRegion hd rowsOf rels edges locals constants want limit (kindOf sob)) sqlParts Refl Refl d
  where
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

    relOf : Facts q at -> Nat -> List AtomRead -> List LocalPred -> List (Expr out TyBool) -> (Nat -> Bits32) ->
            (Nat, AtomRead) -> Either PlanRefusal RegionRel
    relOf f n reads locals conjs occOf (i, TableRead rel h) =
      let occ = occOf i
          own = map (.pred) (filter (\l => l.rel == i) locals)
          filtered = any (\k => case indexList k conjs of
                                  Found c => not (isEqualityConjunct c)
                                  Missing => False) own
          cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
       in case (case atomAt f i of
                  Found ai => tableAccesses inp f ai n reads i rel h occ filtered
                  Missing => []) of
            [] => Left (SeekNotPlanned i)
            (a :: as) => Right (MkRegionRel (TableRel occ rel (catTable inp.render.catalogue rel)) h cols (MkNonEmpty a as))
    relOf f n reads locals conjs occOf (i, RowsRead p h) =
      let occ = occOf i
          cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
          visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
       in Right (MkRegionRel (ParamArrays occ (inp.rowsArrays p h)) h cols
                   (MkNonEmpty (MkAccess ValuesScan ValuesOk WholeRows noRels visits []) []))
    relOf _ _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)

||| The problem of a term whose one region's facts are `facts`: one match region, optionally ordered and limited. Every
||| other form (aggregation, recursion, let bindings, dependent joins, unions) is refused by name until the second
||| slice.
shapeProblem :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} -> PlanInputs -> (ps : List ParamSpec) -> Facts q at ->
  (t : Rel [] [] h) -> Either PlanRefusal (Problem ps t (orderReqOf t) (rowsKindOf t))
shapeProblem inp ps facts (Join hd atoms sel proj sob _) = planRegionOf inp ps facts hd atoms sel proj sob Missing AllRows
shapeProblem inp ps facts (OrderLimit ExactOrder (Join hd atoms sel proj sob _) ob lim _) =
  case lim of
    Unlimited => planRegionOf inp ps facts hd atoms sel proj sob (Found ob) AllRows
    LimitTo e => case spelled (exprSql inp.render e) of
      Left why => Left why
      Right x => planRegionOf inp ps facts hd atoms sel proj sob (Found ob) (FirstRows x)
shapeProblem _ _ _ (OrderLimit NearestFirst _ _ _ _) = Left (FormNotPlanned "a nearest-first order")
shapeProblem _ _ _ (OrderLimit _ _ _ _ _) = Left (FormNotPlanned "an order over a term other than one match region")
shapeProblem _ _ _ (GroupBy _ _ _ _) = Left (FormNotPlanned "an aggregation")
shapeProblem _ _ _ (FacetUnion _ _ _ _) = Left (FormNotPlanned "a union")
shapeProblem _ _ _ (Fix _ _ _) = Left (FormNotPlanned "a recursive rule")
shapeProblem _ _ _ (Let _ _ _) = Left (FormNotPlanned "a let binding")
shapeProblem _ _ _ (DJoin _ _ _ _ _) = Left (FormNotPlanned "a dependent join")

||| The join problem of an optimized term over parameters `ps`, its statement's aliases and plan names numbered from
||| `firstFree`: its regions (Analysis.Closure.decompose, every token indexed by the term), this slice taking a term
||| of one region. The only maker of a Problem.
export
problemOf : PlanInputs -> (ps : List ParamSpec) -> (t : Rel [] [] h) ->
            Either PlanRefusal (Problem ps t (orderReqOf t) (rowsKindOf t))
problemOf inp ps t =
  case decompose t of
    Refused rs => Left (TermRefused rs)
    Internal ice => Left (TermBroken ice)
    Done rs => case rs.regions of
      [e] => case e.closure of
        EmptyRegion _ => Left RegionUnclosed
        Consistent facts => shapeProblem inp ps facts t
      _ => Left (FormNotPlanned "a term of more than one region")
