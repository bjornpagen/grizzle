||| An inclusion dependency PostgreSQL cannot check as a native FOREIGN KEY: a side over a mutable or derived
||| relation, or a side with a selection or overlap terms. Owner N-SETWISE.
|||
||| Contract with Check.Schema: `checkSetWise` is called for every inclusion dependency whose sides both resolved and
||| are not both plain sides of insert-only base relations, `rule` its rule's node, the sides' arity and types already
||| checked (as for a native one); an Accepted SetWiseInclusion is stored in the checked schema
||| (Check.Schema.setWiseInclusions, by the constraint's path).
|||
||| Each is decided into the commit-time probes that enforce it (FK option 1). PostgreSQL checks a FOREIGN KEY's child
||| side unplanned (ri_FastPathCheck, a probe of the referenced key's index at each child insert or update), but its
||| parent side, a delete or key update of a referenced row, through a planned SPI query; and it references only a key
||| of every row. So a containment this module admits is checked at commit, read as the denial "child ▷ parent is
||| empty" (its violation query), whose delta (Analysis.Delta) has exactly two kinds of term:
|||
||| - a child row arrives (inserted, or its paired or selected columns updated): some parent row must hold its paired
|||   values, a probe of the parent by the paired columns (every `Containment`);
||| - a parent row leaves (deleted, or its paired or selected columns updated), possible only where the parent is
|||   mutable: no child row may hold its old values unless a parent row still does, a probe of the child by the paired
|||   columns, then the parent again (`ProbeBothWays`).
|||
||| A child row's departure never adds a violation, and an insert-only parent never loses one, so neither is probed:
||| what is provable emits nothing. Each probe seeks by an index whose leading columns are the paired columns
||| (`IndexDemand`); the physical planner covers every demand, and a demand it leaves uncovered is an internal compiler
||| error, never a scan. A side whose paired columns cannot lead a btree entry is refused here
||| (InclusionDependencyUnindexed), at the side.
|||
||| Under READ COMMITTED a probe sees only committed rows, so two transactions could each pass a probe the other's
||| write breaks (a child arriving while its only parent leaves; two parents of one child's values leaving at once).
||| Where the parent may lose rows, every probe of the parent locks the parent row it finds (`ParentLock`): FOR KEY
||| SHARE, as ri_FastPathCheck does, where the paired columns lie within the parent's primary key, since every write
||| that moves such a row away from its value (a delete, an update of a key column) takes FOR UPDATE, which KEY SHARE
||| blocks; FOR SHARE otherwise, since an update of a paired column no unique index covers takes only FOR NO KEY UPDATE,
||| which KEY SHARE lets through. A concurrent write that would move the row away waits for the prober to end, and a
||| prober that waited on a row that left seeks again, so the later of two conflicting transactions sees the earlier's
||| write and refuses (or one of them is chosen as a deadlock's victim and retried). An insert-only parent's rows never
||| leave, so its probes lock nothing.
|||
||| A predecessor containment (Check.Schema.Predecessor, a child attribute read as the value one less: a prefix-closed
||| family, a count reaching its last member, a chain of slots) is between insert-only relations by construction, so its
||| obligation is `ProbeArrivals` at the parent's positions (`arrivalsInto`), each arriving row whose predecessor reads
||| are above zero sought at its reads' values. The probe runs at commit, after every statement of the transaction, so it
||| reads the transaction's own rows: a family written whole in one transaction holds whatever order its rows were
||| inserted in.
|||
||| An overlap term (Temporal) on either side is refused here: a temporal containment is its own obligation.
|||
||| A side's selection (Side) restricts it: only an arriving child row the child's selection picks is sought, and only
||| parent rows the parent's selection picks hold one (a parent row leaving the selection by an update leaves).
|||
||| An inclusion over a derived relation is refused here until the derived relation's typed definition is admitted
||| (Check.Schema.Derived); its probes are then the violation query's delta over the definition, read inline.
module Grizzle.Check.Schema.SetWise

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.KeySize
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.TupleConstraint

%default total

||| What the writes the schema allows can do to a side's rows, as a containment reads them.
public export
data RowChange : Type where
  ||| An insert-only base relation: rows only arrive.
  OnlyArrive : RowChange
  ||| A mutable base relation: rows arrive, leave, and have their paired columns updated.
  ArriveAndLeave : RowChange

export
Eq RowChange where
  OnlyArrive == OnlyArrive = True
  ArriveAndLeave == ArriveAndLeave = True
  _ == _ = False

||| An index a probe seeks by: its relation and the heading positions (columnNamesOf's order) its btree's leading
||| columns are, as a set (an equality seek reads them in any order), ascending. The physical planner covers it; an
||| uncovered demand is an internal compiler error.
public export
record IndexDemand where
  constructor MkIndexDemand
  relation : QualName
  leading : NonEmpty Bits32

export
Eq IndexDemand where
  a == b = andB (a.relation == b.relation) (neToList a.leading == neToList b.leading)

||| The lock a probe takes on each parent row it finds, where the parent may lose rows: one every write that moves the
||| row away from its paired values conflicts with.
public export
data ParentLock : Type where
  ||| FOR KEY SHARE: the paired columns lie within the parent's primary key.
  KeyShareLock : ParentLock
  ||| FOR SHARE: some paired column lies outside it, so an update of it takes only FOR NO KEY UPDATE.
  ShareLock : ParentLock

export
Eq ParentLock where
  KeyShareLock == KeyShareLock = True
  ShareLock == ShareLock = True
  _ == _ = False

||| A containment's commit-time probes, by what its parent's rows can do.
public export
data Containment : Type where
  ||| The parent only gains rows: each child row the transaction made arrive is sought in the parent, which locks
  ||| nothing (the row found never leaves).
  ProbeArrivals : (parent : IndexDemand) -> Containment
  ||| The parent may lose rows: each arriving child row is sought in the parent, the parent row found locked by `lock`;
  ||| and each parent row the transaction made leave is sought in the child (its old paired values), each child
  ||| row found sought in the parent again, locked the same way.
  ProbeBothWays : (parent : IndexDemand) -> (child : IndexDemand) -> (lock : ParentLock) -> Containment
  ||| The parent is a constant relation (`values`): each child row's paired values are one of these rows', a row-local
  ||| CHECK on the child (the child's selection, where it has one, guarding it), no probe at all.
  MemberOfConstant : (rows : List (NonEmpty ValueDesc)) -> Containment
  ||| Both sides are constant relations and every row the child names holds its paired values in a row the parent
  ||| names: decided here, nothing runs.
  HoldsByConstants : Containment

export
Eq Containment where
  ProbeArrivals p == ProbeArrivals q = p == q
  ProbeBothWays p c l == ProbeBothWays q d m = andB (p == q) (andB (c == d) (l == m))
  HoldsByConstants == HoldsByConstants = True
  MemberOfConstant a == MemberOfConstant b =
    andB (length a == length b) (all (\(x, y) => all (uncurry eqValue) (zip (neToList x) (neToList y))) (zip a b))
    where
      eqValue : ValueDesc -> ValueDesc -> Bool
      eqValue (ValueText s) (ValueText t) = s == t
      eqValue (ValueInteger s) (ValueInteger t) = s.text == t.text
      eqValue (ValueDecimal s) (ValueDecimal t) = s.text == t.text
      eqValue (ValueBoolean s) (ValueBoolean t) = s == t
      eqValue (ValueTyped _ s) (ValueTyped _ t) = s == t
      eqValue _ _ = False
  _ == _ = False

||| The index demands a containment's probes make, the parent's first (a constant parent's make none).
export
containmentDemands : Containment -> List IndexDemand
containmentDemands (ProbeArrivals p) = [p]
containmentDemands (ProbeBothWays p c _) = [p, c]
containmentDemands (MemberOfConstant _) = []
containmentDemands HoldsByConstants = []

||| Which rows of a side a containment names: every one, or those its selection picks, with the attributes the
||| selection reads (by name and heading position, each once): a write of one moves a row into or out of the side.
public export
data SideFilter : Type where
  EveryRowOf : SideFilter
  Filtered : (selection : Selection) -> (reads : NonEmpty (String, Bits32)) -> SideFilter

||| An admitted set-wise inclusion dependency: its constraint, its sides, each child attribute's heading position
||| paired with the parent attribute's it lands on (in the constraint's declared order, repeats kept), the same pairs by
||| attribute name, which rows of each side it names (every one, or a selection's, with the attributes it reads), what
||| the writes can do to each side's rows, and its probes. A probe of a selected side states its selection: an arriving
||| child row is one the child's selection picks (inserted, or moved into it by an update of a column it reads), and a
||| parent row holds a child only where the parent's selection picks it (a row an update moves out of it leaves).
public export
record SetWiseInclusion where
  constructor MkSetWiseInclusion
  path : DeclPath
  child : QualName
  parent : QualName
  pairs : NonEmpty (Bits32, Bits32)
  columns : NonEmpty (String, String)
  childRows : SideFilter
  parentRows : SideFilter
  childChange : RowChange
  parentChange : RowChange
  probes : Containment

||| The refusal of an inclusion whose side is a derived relation, until its typed definition is admitted.
export
derivedSideConstruct : String
derivedSideConstruct = "an inclusion dependency over a derived relation (a set-wise check)"

||| The refusal of an overlap term on a set-wise inclusion's side: a temporal containment is its own obligation.
export
overlapConstruct : String
overlapConstruct = "an overlap term of a set-wise inclusion"

-- The heading positions as a set, ascending, each once.
positionSet : NonEmpty Bits32 -> NonEmpty Bits32
positionSet (MkNonEmpty x xs) = case sort (nub (x :: xs)) of
  (y :: ys) => MkNonEmpty y ys
  [] => MkNonEmpty x []

||| An index demand over a relation's positions, as a set.
export
indexDemandOf : QualName -> NonEmpty Bits32 -> IndexDemand
indexDemandOf rel ps = MkIndexDemand rel (positionSet ps)

-- A side's demand: its columns lead an index, refused at the side where their btree entry cannot fit.
demandOf : List RefinementDesc -> JsonPath -> (child : QualName) -> (parent : QualName) -> ResolvedSide
        -> Verdict IndexDemand
demandOf refs at c p s =
  if probeIndexFits refs (map (.type) (neToList s.columns))
    then Accepted (indexDemandOf s.relation (neMap (.position) s.columns))
    else declinedAt at (InclusionDependencyUnindexed c p)

-- Two verdicts, both accepted or every refusal of either.
both : Verdict a -> Verdict b -> Verdict (a, b)
both (Accepted a) (Accepted b) = Accepted (a, b)
both (Declined rs) (Accepted _) = Declined rs
both (Accepted _) (Declined rs) = Declined rs
both (Declined (MkNonEmpty r rs)) (Declined (MkNonEmpty s ss)) = Declined (MkNonEmpty r (rs ++ s :: ss))

-- Pairs two sides of the same length (Check.Schema checks the arity first), the shorter's length otherwise.
zipNe : NonEmpty a -> NonEmpty b -> NonEmpty (a, b)
zipNe (MkNonEmpty a as) (MkNonEmpty b bs) = MkNonEmpty (a, b) (zip as bs)

||| The obligation of a containment into an insert-only parent at these positions: each arriving child row sought there
||| (a predecessor containment's, Check.Schema.Predecessor, whose both sides are insert-only by construction).
export
arrivalsInto : (parent : QualName) -> (positions : NonEmpty Bits32) -> Containment
arrivalsInto rel ps = ProbeArrivals (indexDemandOf rel ps)

||| A containment's probes, from what its parent's rows can do: an arriving child row is always sought in the parent
||| (by the parent's demand); a leaving parent row, only where the parent may lose rows, is sought in the child (by the
||| child's). The child's own rows never matter here: a child row leaving adds no violation.
export
containmentOf : RowChange -> ParentLock -> (parent : IndexDemand) -> (child : IndexDemand) -> Containment
containmentOf OnlyArrive _ p _ = ProbeArrivals p
containmentOf ArriveAndLeave l p c = ProbeBothWays p c l

||| The refusal of a side's selection that reads none of its row's attributes: it picks every row or none.
export
selectionReadsNothingConstruct : String
selectionReadsNothingConstruct = "a set-wise inclusion's side selection reading none of its attributes"

-- A base relation's attributes by name with their declared positions.
declaredPositions : RelationDesc -> List (String, Bits32)
declaredPositions r = case r.definition of
  DefinitionBase _ attrs => go 0 (neToList attrs)
  DefinitionDerived _ _ => []
  where
    go : Bits32 -> List BaseAttributeDesc -> List (String, Bits32)
    go _ [] = []
    go i (a :: as) = (a.name.text, i) :: go (i + 1) as

-- Which rows of a side the containment names (Side admitted its selection row-local), refused at the side's `where`
-- where the selection reads none of its attributes.
sideFilter : JsonPath -> ResolvedSide -> Verdict SideFilter
sideFilter at s = case s.rows of
  AllRows => Accepted EveryRowOf
  SelectedRows sel =>
    let names = selectionReads sel in
    case concatMap (\(n, p) => if elem n names then [(n, p)] else []) (declaredPositions s.desc) of
      (r :: rs) => Accepted (Filtered sel (MkNonEmpty r rs))
      [] => declinedAt (at ++ [AtKey "where"]) (NotImplemented selectionReadsNothingConstruct)

-- The lock a probe of the parent takes: KEY SHARE only where every write that can move a row away from the probe takes
-- FOR UPDATE: the paired columns within the primary key, and every row the side's (a selection's columns may be updated
-- under FOR NO KEY UPDATE).
parentLock : ResolvedSide -> ParentLock
parentLock p = case p.rows of
  SelectedRows _ => ShareLock
  AllRows =>
    if all (\col => elem col.attribute (map (.text) (neToList p.desc.key))) (neToList p.columns) then KeyShareLock
    else ShareLock

-- A side's relation as a containment reads it: a base relation and what writes do to its rows, a constant relation's
-- rows (each value by attribute name), or a derived relation of rules (its probes are its definition's delta).
data SideRelation = BaseRows RowChange | ConstantRows (List (List (String, ValueDesc))) | RuleRows

sideRelation : RelationDesc -> SideRelation
sideRelation r = case r.definition of
  DefinitionBase WriteInsertOnly _ => BaseRows OnlyArrive
  DefinitionBase (WriteMutable _) _ => BaseRows ArriveAndLeave
  DefinitionDerived _ (RelValues heading tuples) =>
    let names = map (\a => a.name.text) (neToList heading) in ConstantRows (map (zip names) tuples)
  DefinitionDerived _ _ => RuleRows

-- Two values one: the same kind and the same canonical text.
valueEq : ValueDesc -> ValueDesc -> Bool
valueEq (ValueText a) (ValueText b) = a == b
valueEq (ValueInteger a) (ValueInteger b) = a.text == b.text
valueEq (ValueDecimal a) (ValueDecimal b) = a.text == b.text
valueEq (ValueBoolean a) (ValueBoolean b) = a == b
valueEq (ValueTyped _ a) (ValueTyped _ b) = a == b
valueEq _ _ = False

-- A term of a selection over one constant row: a value, or Missing where this check cannot evaluate it.
termValue : List (String, ValueDesc) -> ExprDesc -> Lookup ValueDesc
termValue row (ExprField a) = lookupAssoc a.text row
termValue row (ExprRow a) = lookupAssoc a.text row
termValue _ (ExprLiteral v) = Found v
termValue _ _ = Missing

mutual
  -- A selection's predicate over one constant row: its truth, or Missing where this check cannot evaluate it (only
  -- equalities and inequalities of attributes and literals, under and, or and not).
  holdsOn : List (String, ValueDesc) -> ExprDesc -> Lookup Bool
  holdsOn row (ExprCompare CompareEq l r) = case (termValue row l, termValue row r) of
    (Found a, Found b) => Found (valueEq a b)
    _ => Missing
  holdsOn row (ExprCompare CompareNe l r) = case (termValue row l, termValue row r) of
    (Found a, Found b) => Found (not (valueEq a b))
    _ => Missing
  holdsOn row (ExprAnd (MkNonEmpty x xs)) = case (holdsOn row x, holdsAll row xs) of
    (Found a, Found b) => Found (andB a b)
    _ => Missing
  holdsOn row (ExprOr (MkNonEmpty x xs)) = case (holdsOn row x, holdsAny row xs) of
    (Found a, Found b) => Found (orB a b)
    _ => Missing
  holdsOn row (ExprNot x) = mapLookup not (holdsOn row x)
  holdsOn _ (ExprLiteral (ValueBoolean b)) = Found b
  holdsOn _ _ = Missing

  holdsAll : List (String, ValueDesc) -> List ExprDesc -> Lookup Bool
  holdsAll _ [] = Found True
  holdsAll row (x :: xs) = case (holdsOn row x, holdsAll row xs) of
    (Found a, Found b) => Found (andB a b)
    _ => Missing

  holdsAny : List (String, ValueDesc) -> List ExprDesc -> Lookup Bool
  holdsAny _ [] = Found False
  holdsAny row (x :: xs) = case (holdsOn row x, holdsAny row xs) of
    (Found a, Found b) => Found (orB a b)
    _ => Missing

||| The refusal of a selection over a constant relation that this check cannot evaluate.
export
constantSelectionConstruct : String
constantSelectionConstruct = "a selection over a constant relation beyond equalities of its attributes and literals"

-- A constant side's rows its selection picks, or refused at the side's `where`.
pickedRows : JsonPath -> ResolvedSide -> List (List (String, ValueDesc)) -> Verdict (List (List (String, ValueDesc)))
pickedRows at s rows = case s.rows of
  AllRows => Accepted rows
  SelectedRows sel =>
    let preds = map rowTerm (neToList sel.conjuncts)
        judged = map (\row => (row, holdsAll row preds)) rows
    in if any (\(_, j) => case j of { Missing => True; Found _ => False }) judged
         then declinedAt (at ++ [AtKey "where"]) (NotImplemented constantSelectionConstruct)
         else Accepted (map fst (filter (\(_, j) => case j of { Found True => True; _ => False }) judged))

-- A row's values at the side's paired attributes, in the pairs' order (Missing where the row lacks one: the checker
-- resolved every paired attribute against the heading, so never).
pairedValues : NonEmpty SideColumn -> List (String, ValueDesc) -> Lookup (NonEmpty ValueDesc)
pairedValues (MkNonEmpty c cs) row = case (lookupAssoc c.attribute row, allValues cs) of
  (Found v, Found vs) => Found (MkNonEmpty v vs)
  _ => Missing
  where
    allValues : List SideColumn -> Lookup (List ValueDesc)
    allValues [] = Found []
    allValues (x :: xs) = case (lookupAssoc x.attribute row, allValues xs) of
      (Found v, Found vs) => Found (v :: vs)
      _ => Missing

pairedAll : NonEmpty SideColumn -> List (List (String, ValueDesc)) -> Lookup (List (NonEmpty ValueDesc))
pairedAll _ [] = Found []
pairedAll cols (r :: rs) = case (pairedValues cols r, pairedAll cols rs) of
  (Found v, Found vs) => Found (v :: vs)
  _ => Missing

sameValues : NonEmpty ValueDesc -> NonEmpty ValueDesc -> Bool
sameValues a b = andB (length (neToList a) == length (neToList b)) (all (uncurry valueEq) (zip (neToList a) (neToList b)))

||| An inclusion dependency no native FOREIGN KEY checks unplanned, decided into its commit-time probes, or refused.
||| The child's demand is refused only where a probe makes it: where the parent may lose rows.
export
checkSetWise : (constraint : DeclPath) -> (refinements : List RefinementDesc) -> (rule : JsonPath) -> (from : ResolvedSide)
            -> (to : ResolvedSide) -> Verdict SetWiseInclusion
checkSetWise k refs rule c p =
  case (sideRelation c.desc, sideRelation p.desc) of
    (BaseRows cc, ConstantRows prows) => memberOf cc prows
    (ConstantRows crows, ConstantRows prows) => constants crows prows
    (BaseRows cc, BaseRows pc) => probed cc pc
    _ => declinedAt rule (NotImplemented derivedSideConstruct)
  where
   pairs : NonEmpty (Bits32, Bits32)
   pairs = zipNe (neMap (.position) c.columns) (neMap (.position) p.columns)

   names : NonEmpty (String, String)
   names = zipNe (neMap (.attribute) c.columns) (neMap (.attribute) p.columns)

   overlapFree : Verdict ()
   overlapFree = case (c.terms, p.terms) of
     (WithOverlap _, _) => declinedAt (rule ++ [AtKey "from", AtKey "terms"]) (NotImplemented overlapConstruct)
     (_, WithOverlap _) => declinedAt (rule ++ [AtKey "to", AtKey "terms"]) (NotImplemented overlapConstruct)
     (AttributesOnly, AttributesOnly) => Accepted ()

   -- a constant parent's rows it names, at its paired attributes
   parentValues : List (List (String, ValueDesc)) -> Verdict (List (NonEmpty ValueDesc))
   parentValues prows = case pickedRows (rule ++ [AtKey "to"]) p prows of
     Declined rs => Declined rs
     Accepted picked => case pairedAll p.columns picked of
       Found vs => Accepted vs
       Missing => declinedAt (rule ++ [AtKey "to"]) (NotImplemented constantSelectionConstruct)

   memberOf : RowChange -> List (List (String, ValueDesc)) -> Verdict SetWiseInclusion
   memberOf cc prows = case both overlapFree (both (sideFilter (rule ++ [AtKey "from"]) c) (parentValues prows)) of
     Declined rs => Declined rs
     Accepted ((), (cf, vs)) =>
       Accepted (MkSetWiseInclusion k c.relation p.relation pairs names cf EveryRowOf cc OnlyArrive (MemberOfConstant vs))

   constants : List (List (String, ValueDesc)) -> List (List (String, ValueDesc)) -> Verdict SetWiseInclusion
   constants crows prows =
     case both overlapFree (both (pickedRows (rule ++ [AtKey "from"]) c crows) (parentValues prows)) of
       Declined rs => Declined rs
       Accepted ((), (picked, vs)) => case pairedAll c.columns picked of
         Missing => declinedAt (rule ++ [AtKey "from"]) (NotImplemented constantSelectionConstruct)
         Found cvs => case filter (\x => not (any (sameValues x) vs)) cvs of
           [] => Accepted (MkSetWiseInclusion k c.relation p.relation pairs names EveryRowOf EveryRowOf OnlyArrive
                             OnlyArrive HoldsByConstants)
           (_ :: _) => declinedAt rule (InclusionDependencyViolated c.relation p.relation)

   probed : RowChange -> RowChange -> Verdict SetWiseInclusion
   probed cc pc = case (c.terms, p.terms) of
      (WithOverlap _, _) => declinedAt (rule ++ [AtKey "from", AtKey "terms"]) (NotImplemented overlapConstruct)
      (_, WithOverlap _) => declinedAt (rule ++ [AtKey "to", AtKey "terms"]) (NotImplemented overlapConstruct)
      (AttributesOnly, AttributesOnly) =>
        let parentDemand = demandOf refs (rule ++ [AtKey "to"]) c.relation p.relation p
            childDemand = case pc of
              OnlyArrive => Accepted (indexDemandOf c.relation (neMap (.position) c.columns))
              ArriveAndLeave => demandOf refs (rule ++ [AtKey "from"]) c.relation p.relation c
            filters = both (sideFilter (rule ++ [AtKey "from"]) c) (sideFilter (rule ++ [AtKey "to"]) p)
        in case both filters (both parentDemand childDemand) of
             Accepted ((cf, pf), (pd, cd)) =>
               Accepted (MkSetWiseInclusion k c.relation p.relation
                           (zipNe (neMap (.position) c.columns) (neMap (.position) p.columns))
                           (zipNe (neMap (.attribute) c.columns) (neMap (.attribute) p.columns))
                           cf pf cc pc (containmentOf pc (parentLock p) pd cd))
             Declined rs => Declined rs
