||| A read's cardinality, proved where it is planned: a read claiming at least one row (AtLeastOne) or exactly one (One)
||| is admitted only where the claim is a theorem of the schema and the call, never checked when it runs.
|||
||| At least one rests on a premise the call's own structure carries (Logical.Program ReadPremise): a row of a relation
||| the call holds (a den task's input row, under the claim the task's transaction holds), read by the read's atom 0 at
||| its key, which the read's parameters alone bind. From that row a chain of inclusion dependencies (native, or
||| set-wise over every child row) reaches every other atom of the read, each hop landing on every attribute the read
||| binds the reached atom by, so a row of each exists for the held row's values; the read is one rule (a join, ordered
||| at most), its selection equalities of attributes and parameters alone, so nothing filters the rows the chain
||| proves. A derived relation's rows count only where the read reads it as an atom: no body is compared with another.
||| At most one is Analysis.Closure's UniqueOutput over no output term: the parameters fix every atom's row by keys.
||| A read of caller-supplied keys states no premise and is refused: a schema law proves no row exists for values from
||| outside.
module Grizzle.Analysis.Cardinality

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Check.Schema
import Grizzle.Check.Schema.SetWise
import Grizzle.Schema.Env
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Definitions
import Grizzle.Logical.Program
import Grizzle.Logical.Write
import Grizzle.Analysis.Closure

%default total

||| One inclusion a chain may hop: every row of `from` (each of its rows: no filter on the child side) has a row of
||| `to` agreeing with it at the pairs' columns.
record Hop where
  constructor MkHop
  from : QualName
  to : QualName
  pairs : List (Bits32, Bits32)

||| Every inclusion of the schema a chain may hop: each native one, and each set-wise one over every child row.
hopsOf : (s : CheckedSchema) -> List Hop
hopsOf s = concatMap out (declarations (envOf s) KRelation)
  where
    pos : Column s r -> Bits32
    pos col = cast (columnPos col)

    out : Decl (envOf s) KRelation -> List Hop
    out r = concatMap one (inclusionsOut s r)
      where
        one : CheckedInclusion s -> List Hop
        one (NativeInclusion i) =
          [MkHop (declName (envOf s) (nativeChild i)) (declName (envOf s) (nativeParent i))
                 (map (\pr => (pos pr.childColumn, pos pr.parentColumn)) (neToList (nativePairs i)))]
        one (SetWise {child} {parent} w) = case w.childRows of
          EveryRowOf => case w.pairs of
            -- Resolve column positions through CheckedSchema's sorted heading (`columnPos`, as
            -- Logical.SetWiseCheck.fromSetWise does), never raw `headingIn` positions (`w.pairs`).
            EqualPairs _ => case allPairs (neToList w.columns) of
              Found ps@(_ :: _) => [MkHop (declName (envOf s) child) (declName (envOf s) parent) ps]
              _ => []
            -- a predecessor read pairs no column with its equal: no hop
            ShiftedPairs => []
          Filtered _ _ => []
          where
            colPosOf : (rel : Decl (envOf s) KRelation) -> IdentNameCheck -> Lookup Bits32
            colPosOf rel attr = case attr of
              IsIdentName u => mapLookup pos (column s rel u)
              NotIdentName _ => Missing
            allPairs : List PairedAttributes -> Lookup (List (Bits32, Bits32))
            allPairs [] = Found []
            allPairs (pa :: rest) = case (colPosOf child (identName pa.childAttribute), colPosOf parent (identName pa.parentAttribute), allPairs rest) of
              (Found c, Found p, Found more) => Found ((c, p) :: more)
              _ => Missing

-- Each base or derived relation atom of a region with its row position (0 = last atom, matching Logical.Rel.Atoms).
atomTargets : Atoms {r} renv c out -> List (Nat, QualName)
atomTargets AtomsNil = []
atomTargets (AtomsSnoc rest a) =
  let here = case a of
        AtomRel (MkRelRef q _ _ _) => [(0, q)]
        AtomDerived (MkDerivedRef q _ _) => [(0, q)]
        _ => []
  in here ++ map (\(i, q) => (S i, q)) (atomTargets rest)
atomTargets (AtomsBuiltin rest _ _) = map (\(i, q) => (S i, q)) (atomTargets rest)

-- Each output column projected directly from a region atom's column: (outCol, (rowIdx, atomCol)).
projCols : Bits32 -> Proj {r} ctx fs -> List (Bits32, (Nat, Bits32))
projCols _ ProjNil = []
projCols k (ProjCons e rest) =
  let here = case e of
        ECol (MkRowIx row _) (MkColIx col _ _) => [(k, (row, cast col))]
        _ => []
  in here ++ projCols (k + 1) rest

-- Symmetric column-to-column equalities stated in a region's selection.
selColEqs : List (Expr {r} ctx TyBool) -> List ((Nat, Bits32), (Nat, Bits32))
selColEqs es = concatMap one (concatMap conjuncts es)
  where
    one : Expr {r} ctx TyBool -> List ((Nat, Bits32), (Nat, Bits32))
    one e = case equalityRead e of
      EqualityOf (ECol (MkRowIx r1 _) (MkColIx c1 _ _)) (ECol (MkRowIx r2 _) (MkColIx c2 _ _)) =>
        [((r1, cast c1), (r2, cast c2)), ((r2, cast c2), (r1, cast c1))]
      _ => []

-- Transitive closure of column-to-column equalities from a starting (row, col).
eqClass : List ((Nat, Bits32), (Nat, Bits32)) -> (Nat, Bits32) -> List (Nat, Bits32)
eqClass eqs start = go (length eqs) [start]
  where
    step : List (Nat, Bits32) -> List (Nat, Bits32)
    step cs = nub (cs ++ concatMap (\(a, b) => if elem a cs then [b] else []) eqs)
    go : Nat -> List (Nat, Bits32) -> List (Nat, Bits32)
    go Z cs = cs
    go (S k) cs = let cs' = step cs in if length cs' == length cs then cs else go k cs'

-- Output grouping keys of a GroupBy: whether at least one GroupKey is present (so empty input yields no group) and each
-- output column projected directly from an input column (outCol, inCol).
groupKeyPairs : Bits32 -> Grouping {r} ctx fs -> (Bool, List (Bits32, Bits32))
groupKeyPairs _ GroupNil = (False, [])
groupKeyPairs k (GroupKey e rest) =
  let (_, ps) = groupKeyPairs (k + 1) rest
      here = case e of
        ECol (MkRowIx Z _) (MkColIx c _ _) => [(k, cast c)]
        _ => []
  in (True, here ++ ps)
groupKeyPairs k (GroupAgg _ _ _ rest) = groupKeyPairs (k + 1) rest

-- Definitional witness hops of a derived relation's body: every row of the body comes from a witnessing row of each
-- positive atom agreeing on the projected (and equated) columns.
termWitnesses : Rel {r} [] [] h -> List (QualName, List (Bits32, Bits32))
termWitnesses (Join _ atoms sel proj _ _) =
  let pcols = projCols 0 proj
      eqs = selColEqs sel in
  concatMap (\(rowIdx, target) =>
    case nub (concatMap (\(outCol, src) =>
           concatMap (\(r', c') => if r' == rowIdx then [(outCol, c')] else []) (eqClass eqs src)) pcols) of
      [] => []
      ps => [(target, ps)]) (atomTargets atoms)
termWitnesses (OrderLimit input _ _) = termWitnesses input
termWitnesses (DJoin DSemi left _ SemiOut _) = termWitnesses left
termWitnesses (DJoin DAnti left _ AntiOut _) = termWitnesses left
termWitnesses (GroupBy _ input g _) = case groupKeyPairs 0 g of
  (False, _) => []
  (True, kps) =>
    concatMap (\(target, inPairs) =>
      case nub (concatMap (\(oc, ic) => concatMap (\(ic', tc) => if ic == ic' then [(oc, tc)] else []) inPairs) kps) of
        [] => []
        ps => [(target, ps)]) (termWitnesses input)
termWitnesses _ = []

||| Definitional witness inclusions implied by derived relations' bodies (e.g. `LeafyCell = π(CellLeaf)` proves
||| `LeafyCell(blueprint, version, cell) ⊆ CellLeaf(blueprint, version, cell)`).
defHops : Definitions r -> List Hop
defHops defs = concatMap (\(from, def) => map (\(to, ps) => MkHop from to ps) (termWitnesses def.defBody)) (mapToList defs)

-- A conjunct's operand the chain reads through: an attribute or a parameter (no constant, claim or computed term).
plainSide : Expr {r} ctx tp -> Bool
plainSide (ECol _ _) = True
plainSide (EParam _ _) = True
plainSide _ = False

-- A conjunct that equates two attributes or an attribute and a parameter: one the chain's classes account for.
plainEquality : Expr {r} ctx TyBool -> Bool
plainEquality c = case equalityRead c of
  EqualityOf a b => plainSide a && plainSide b
  NotAnEquality => False

-- How the read's root reads its rows: one rule (a join, under an order of no limit at most) whose every conjunct is a
-- plain equality; one rule filtering beyond them; or another term (a union, a negation, an aggregate, a limit).
data RuleShape = PlainRule | FilteredRule | OtherTerm

ruleShape : Rel {r} renv cenv h -> RuleShape
ruleShape (Join _ _ sel _ _ _) = if all plainEquality (concatMap conjuncts sel) then PlainRule else FilteredRule
ruleShape (OrderLimit rh (ExactOrder _ Unlimited) _) = ruleShape rh
ruleShape _ = OtherTerm

-- Each element with its position.
positioned : List a -> List (Bits32, a)
positioned = go 0
  where
    go : Bits32 -> List a -> List (Bits32, a)
    go _ [] = []
    go k (x :: xs) = (k, x) :: go (k + 1) xs

-- The relation an atom reads: a base or a derived relation (a parameter's rows, a let, a call or constant rows none).
relationOf : RegionAtom r -> Lookup QualName
relationOf a = case a.atomSource of
  Table q => Found q
  Derived q => Found q
  _ => Missing

-- The value at position `i` of a list, or none.
nth : Nat -> List a -> Lookup a
nth _ [] = Missing
nth Z (x :: _) = Found x
nth (S k) (_ :: xs) = nth k xs

-- Whether every value of the first list is among the second's.
within : Eq a => List a -> List a -> Bool
within xs ys = all (\x => elem x ys) xs

||| A read's cardinality proved over its root (`root`, the term that runs) at its node, under the inclusions of `s`:
||| Many always; AtLeastOne and One where the term unconditionally yields one row (`Logical.Write.yieldsOne`: an
||| ungrouped total aggregate of count/sum or a constant row, under lets and unlimited orders, needing no premise), or
||| where the premise, the chain and (for One) the keys prove it, else refused CardinalityUnproved naming the half that
||| fails.
export
provedCardinality : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> (s : CheckedSchema)
                 -> Definitions r -> (read : QualName)
                 -> JsonPath -> Cardinality -> ReadPremise -> Rel {r} renv cenv h -> Outcome ()
provedCardinality _ _ _ _ Many _ _ = Done ()
provedCardinality s defs q at card premise root = case yieldsOne root of
  YieldsOneRow _ => Done ()
  MayYieldNone => case premise of
    NoPremise => no NoPremise
    HeldRow held => case ruleShape root of
      OtherTerm => no BeyondOneRule
      FilteredRule => no SelectionBeyondEquality
      PlainRule => andThen (decompose root) (\rs => case rs.regions of
        [e] => case e.closure of
          EmptyRegion _ => no NoRowEver
          Consistent f => region held f
        _ => no BeyondOneRule)
  where
    no : CardinalityFault -> Outcome ()
    no fault = Refused (MkNonEmpty (MkRefusal (InDescription at) (CardinalityUnproved q card fault)) [])

    region : {0 q' : SomeRel r} -> {0 sub : SomeRel r} -> {0 at' : RegionAt {r} q' sub} -> QualName -> Facts {r} q' at' -> Outcome ()
    region held f =
      let atoms = atomsOf f
          hops = hopsOf s ++ defHops defs
          bound = boundClassesOf f
          -- every class an atom's column shares with another atom, a second column of its own, or a fixed term
          constrained : AtomAt {r} q' at' -> List Bits32
          constrained a =
            let cs = columnClasses f a
                others = concatMap (columnClasses f) (filter (\b => atomPosition b /= atomPosition a) atoms) in
            map fst (filter (\(_, c) => elem c bound || elem c others || length (filter (== c) cs) > 1) (positioned cs))
          classAt : AtomAt {r} q' at' -> Bits32 -> Lookup (ClassAt {r} q' at')
          classAt a j = nth (cast j) (columnClasses f a)
          -- A relation the chain has reached, and what it knows of a row of it: each known column's class (the values the
          -- held row carried along the hops). A reached atom starts a state of its own relation, every column known.
          stateOf : AtomAt {r} q' at' -> Lookup (QualName, List (Bits32, ClassAt {r} q' at'))
          stateOf a = mapLookup (\n => (n, positioned (columnClasses f a))) (relationOf (atomOf a))
          -- a hop from a state: the row of its target the inclusion proves, knowing the target columns its pairs carry
          hopFrom : (QualName, List (Bits32, ClassAt {r} q' at')) -> Hop -> List (QualName, List (Bits32, ClassAt {r} q' at'))
          hopFrom (rel, known) hop =
            if rel /= hop.from then []
            else case concatMap (\(fc, tc) => case lookupAssoc fc known of { Found c => [(tc, c)]; Missing => [] }) hop.pairs of
              [] => []
              carried => [(hop.to, carried)]
          -- a state lands on atom `a`: one relation, every column the read binds `a` by known, each of its class
          lands : (QualName, List (Bits32, ClassAt {r} q' at')) -> AtomAt {r} q' at' -> Bool
          lands (rel, known) a = case relationOf (atomOf a) of
            Found ra => ra == rel && all (\j => case (lookupAssoc j known, classAt a j) of { (Found x, Found y) => x == y; _ => False }) (constrained a)
            Missing => False
          -- the atoms the chain reaches from the states it holds, each round hopping every state and landing every atom,
          -- until neither grows; a round adds a state or an atom, and there are finitely many of each
          reach : Nat -> List (QualName, List (Bits32, ClassAt {r} q' at')) -> List (AtomAt {r} q' at') -> List (AtomAt {r} q' at')
          reach Z _ reached = reached
          reach (S k) states reached =
            let landed = filter (\a => not (elem a reached) && any (\st => lands st a) states) atoms
                hopped = filter (\st => not (elem st states)) (concatMap (\st => concatMap (hopFrom st) hops) states)
                started = concatMap (\a => case stateOf a of { Found st => [st]; Missing => [] }) landed in
            case (landed, hopped) of
              ([], []) => reached
              _ => reach k (states ++ nub (hopped ++ started)) (reached ++ landed)
      in case filter (\a => atomPosition a == 0) atoms of
        [driver] => case (relationOf (atomOf driver), (atomOf driver).keys) of
          (Found rd, key :: _) =>
            if rd /= held then no (PremiseNotRead held)
            else
              let keyClasses = concatMap (\j => case classAt driver j of { Found c => [c]; Missing => [] }) (neToList key)
                  byParam = \c => case boundOfClass f c of { BoundBy (FParam _ _) => True; _ => False } in
              if not (length keyClasses == length (neToList key) && all byParam keyClasses) then no (PremiseKeyUnbound held)
              else if not (within bound keyClasses) then no SelectionBeyondEquality
              else case filter (\a => not (elem a (reach (S (length hops) * S (length atoms)) (concatMap (\st => [st]) (case stateOf driver of { Found st => [st]; Missing => [] })) [driver]))) atoms of
                (a :: _) => no (Unreached (case relationOf (atomOf a) of { Found n => n; Missing => held }))
                [] => case card of
                  One => case uniqueOutput f [] of
                    IsUnique _ => Done ()
                    NotUnique a => no (NotFixed (case relationOf (atomOf a) of { Found n => n; Missing => held }))
                  _ => Done ()
          _ => no (PremiseNotRead held)
        _ => no (PremiseNotRead held)

||| Whether a term yields at most one row in every state (an update program's outcome arm, Plan.Catalogue), or why the
||| engine cannot prove it: an aggregate of no grouping; a set of no attribute; a rule whose parameters and literals fix
||| every atom's row by a key (Analysis.Closure's UniqueOutput over no output term), or whose equalities answer no row;
||| any of these under a let, an order, or a semijoin or antijoin keeping its left rows.
export
atMostOneRow : Rel {r} renv cenv h -> Outcome (Either OutcomeFault ())
atMostOneRow (GroupBy _ _ g _) = Done (case keyless g of
  Found _ => Right ()
  Missing => Left ArmRowsUnfixed)
atMostOneRow (Let _ body _) = atMostOneRow body
atMostOneRow (OrderLimit input _ _) = atMostOneRow input
atMostOneRow (DJoin DSemi left _ SemiOut _) = atMostOneRow left
atMostOneRow (DJoin DAnti left _ AntiOut _) = atMostOneRow left
atMostOneRow t@(Join hd _ _ _ sb _) = case (attributes hd, sb) of
  ([], SetHead) => Done (Right ())
  _ => region t
  where
    region : Rel {r} rv cv hh -> Outcome (Either OutcomeFault ())
    region q = andThen (decompose q) (\rs => Done (case rs.regions of
      [e] => case e.closure of
        EmptyRegion _ => Right ()
        Consistent f => case uniqueOutput f [] of
          IsUnique _ => Right ()
          NotUnique a => Left (case relationOf (atomOf a) of { Found n => ArmRowsOf n; Missing => ArmRowsUnfixed })
      _ => Left ArmRowsUnfixed))
atMostOneRow _ = Done (Left ArmRowsUnfixed)
