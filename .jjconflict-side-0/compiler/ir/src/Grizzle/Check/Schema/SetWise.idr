||| An inclusion dependency PostgreSQL cannot check as a native FOREIGN KEY: a side over a mutable or derived
||| relation, or a side with a selection or overlap terms. Owner N-SETWISE.
|||
||| Contract with Check.Schema: `checkSetWise` is called for every inclusion dependency whose sides both resolved and
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| are not both plain sides of insert-only base relations, `rule` its rule's node; an Accepted SetWiseInclusion is
||| stored in the checked schema (Check.Schema.setWiseInclusions, by the constraint's path).
module Grizzle.Check.Schema.SetWise

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| are not both plain sides of insert-only base relations, `rule` its rule's node, the sides' arity and types already
||| checked (as for a native one); an Accepted SetWiseInclusion is stored in the checked schema
||| (Check.Schema.setWiseInclusions, by the constraint's path).
|||
||| Each is decided into the commit-time probes that enforce it (FK option 1). PostgreSQL checks a FOREIGN KEY's child
||| side unplanned (ri_FastPathCheck, a probe of the referenced key's index at each child insert or update), but its
||| parent side, a delete or key update of a referenced row, through a planned SPI query; and it references only a key
||| of every row. So a set-wise check this module admits is checked at commit, read as the denial "child ▷ parent is
||| empty" (its violation query), whose delta (Analysis.Delta) has exactly two kinds of term:
|||
||| - a child row arrives (inserted, or its paired or selected columns updated): some parent row must hold its paired
|||   values, a probe of the parent by the paired columns (every set-wise check);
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
||| A predecessor set-wise check (Check.Schema.Predecessor, an attribute of either side read as its value one less: a
||| gapless family, each member's predecessor present; a count reaching its last member; a chain of slots) pairs each
||| column by its reading (`PairedAttributes`): its obligation is its parent's like any other's (`ProbeArrivals` into an
||| insert-only parent, `arrivalsInto`), each arriving child row whose predecessor reads are above zero sought at the
||| values its reads give, one keyed seek of the parent's index per row. The probe runs at commit, after every statement
||| of the transaction, so it reads the transaction's own rows: a family written whole in one transaction holds whatever
||| order its rows were inserted in. A predecessor over a derived side is refused (PredecessorOverDerivedSide).
|||
||| An overlap term (Temporal) on either side is refused here: a temporal set-wise check is its own obligation.
|||
||| A side's selection (Side) restricts it: only an arriving child row the child's selection picks is sought, and only
||| parent rows the parent's selection picks hold one (a parent row leaving the selection by an update leaves).
|||
||| A side over a derived relation is its definition (Check.Schema.Derived admitted it; Logical.Build types it). Its rows
||| arrive and leave as the relations the definition reads change (`AsDefined`), so the check's obligation is
||| `ProbeDefinitions`: what each write does to either side is decided per write, over the definitions' logical IR
||| (Analysis.Catalogue.commitProbesOf), and each probe is the violation query restricted to what the write changed,
||| read through the definition by its relations' own keyed seeks (the planner's seek demands, covered by the
||| installation's index plan): no index is asked of the derived relation itself, which is a view. A write that changes
||| no relation either definition reads probes nothing.
module Grizzle.Check.Schema.SetWise

import Grizzle.PgAxiom
import Data.List
import Data.Vect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

||| An admitted set-wise inclusion dependency: its constraint and its two sides.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Schema.Predecessor
import Grizzle.Check.Schema.KeySize
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.TupleConstraint

%default total

||| What the writes the schema allows can do to a side's rows, as a set-wise check reads them.
public export
data RowChange : Type where
  ||| An insert-only base relation: rows only arrive.
  OnlyArrive : RowChange
  ||| A mutable base relation: rows arrive, leave, and have their paired columns updated.
  ArriveAndLeave : RowChange
  ||| An insert-only base relation whose side holds an accumulator (Check.Schema.Fold: a counted family's or a fold's,
  ||| written by the programs appending the family's members): rows only arrive, and an append moves the accumulator, so
  ||| the row's paired values move with it.
  AccumulatorMoves : RowChange
  ||| A derived relation: its rows arrive and leave as the relations its definition reads change, decided per write
  ||| over the definition's logical IR.
  AsDefined : RowChange

export
Eq RowChange where
  OnlyArrive == OnlyArrive = True
  ArriveAndLeave == ArriveAndLeave = True
  AccumulatorMoves == AccumulatorMoves = True
  AsDefined == AsDefined = True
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

||| A set-wise check's commit-time probes, by what its parent's rows can do.
public export
data Probes : Type where
  ||| The parent only gains rows: each child row the transaction made arrive is sought in the parent, which locks
  ||| nothing (the row found never leaves).
  ProbeArrivals : (parent : IndexDemand) -> Probes
  ||| The parent may lose rows: each arriving child row is sought in the parent, the parent row found locked by `lock`;
  ||| and each parent row the transaction made leave is sought in the child (its old paired values), each child
  ||| row found sought in the parent again, locked the same way.
  ProbeBothWays : (parent : IndexDemand) -> (child : IndexDemand) -> (lock : ParentLock) -> Probes
  ||| The parent is insert-only, but an append moves an accumulator among its paired columns (AccumulatorMoves): each
  ||| arriving child row is sought in the parent, and each child row of an owner the write's appends advanced is sought
  ||| in it again (the owner's old pair left). Both read the parent plainly: the catalogue's lock plan
  ||| (Analysis.Robust) serializes a probe against the append it races, as it does any two conflicting calls.
  ProbeAdvances : (parent : IndexDemand) -> (child : IndexDemand) -> Probes
  ||| A side is derived: each write's probes are the violation query's delta over the sides' definitions, restricted to
  ||| what the write changed and read by the definitions' relations' own keyed seeks; no index of either side is asked
  ||| here (a derived relation is a view; a base side's index is the planner's demand like any other).
  ProbeDefinitions : Probes

export
Eq Probes where
  ProbeArrivals p == ProbeArrivals q = p == q
  ProbeBothWays p c l == ProbeBothWays q d m = andB (p == q) (andB (c == d) (l == m))
  ProbeAdvances p c == ProbeAdvances q d = andB (p == q) (c == d)
  ProbeDefinitions == ProbeDefinitions = True
  _ == _ = False

||| Which rows of a side a set-wise check names: every one, or those its selection picks, with the attributes the
||| selection reads (by name and heading position, each once): a write of one moves a row into or out of the side.
public export
data SideFilter : Type where
  EveryRowOf : SideFilter
  Filtered : (selection : Selection) -> (reads : NonEmpty (String, Bits32)) -> SideFilter

||| A set-wise inclusion's pairs of heading positions as an equality of the sides reads them: every pair reads both
||| sides' values, so each child column equals its parent column (`EqualPairs`, the positions in the declared order, repeats
||| kept); or some pair reads a predecessor, so no column of the child equals the parent's (`ShiftedPairs`): no reader
||| (a join elimination, a cardinality hop) may take it for an equality inclusion. Its pairs with their readings are
||| `columns`.
public export
data InclusionPairs : Type where
  EqualPairs : NonEmpty (Bits32, Bits32) -> InclusionPairs
  ShiftedPairs : InclusionPairs

||| One pair of a set-wise inclusion by attribute name: a child attribute and the parent attribute it lands on, each read
||| as its value or as its predecessor (Check.Schema.Predecessor): the child row holds the parent row where the one's
||| reading equals the other's.
public export
record PairedAttributes where
  constructor MkPairedAttributes
  childAttribute : String
  childRead : SideRead
  parentAttribute : String
  parentRead : SideRead

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| An admitted set-wise inclusion dependency: its constraint, its sides, its pairs of heading positions as an equality
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Which of its constraint's set-wise laws a set-wise inclusion is: the constraint's sole one (an inclusion dependency's, a
||| dense sequence's), or one of a hierarchy's two (each member's parent present; each position above 0 held by its
||| predecessor sibling). A constraint's laws are told apart by it, never by their sides.
public export
data SetWiseLaw = SoleLaw | HierarchyParentLaw | HierarchyGaplessLaw

lawRank : SetWiseLaw -> Nat
lawRank SoleLaw = 0
lawRank HierarchyParentLaw = 1
lawRank HierarchyGaplessLaw = 2

export
Eq SetWiseLaw where
  a == b = lawRank a == lawRank b

export
Ord SetWiseLaw where
  compare a b = compare (lawRank a) (lawRank b)

||| An admitted set-wise inclusion dependency: its constraint and which of its laws it is, its sides, its pairs of heading positions as an equality
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (InclusionPairs), the pairs by attribute name with how each side reads them, which rows of each side it names (every one, or a selection's, with the attributes it reads), what
||| the writes can do to each side's rows, and its probes. A probe of a selected side states its selection: an arriving
||| child row is one the child's selection picks (inserted, or moved into it by an update of a column it reads), and a
||| parent row holds a child only where the parent's selection picks it (a row an update moves out of it leaves).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record SetWiseInclusion where
  constructor MkSetWiseInclusion
  path : DeclPath
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  from : ResolvedSide
  to : ResolvedSide

export
checkSetWise : (constraint : DeclPath) -> (refinements : List RefinementDesc) -> (rule : JsonPath) -> (from : ResolvedSide)
            -> (to : ResolvedSide) -> Verdict SetWiseInclusion
checkSetWise _ _ rule _ _ =
  declinedAt rule (NotImplemented "an inclusion dependency over a mutable or derived relation (a set-wise check)")
=======
=======
  law : SetWiseLaw
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  law : SetWiseLaw
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  law : SetWiseLaw
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  child : QualName
  parent : QualName
  pairs : InclusionPairs
  columns : NonEmpty PairedAttributes
  childRows : SideFilter
  parentRows : SideFilter
  childChange : RowChange
  parentChange : RowChange
  probes : Probes

||| Whether a side's columns hold an accumulator (Check.Schema.Fold): a base relation's attribute written as accumulated,
||| which the programs appending its family's members move. An inclusion onto one is set-wise (Check.Schema routes it
||| here, never to a native FOREIGN KEY, which PostgreSQL checks at the insert, before the write's appends move it).
export
holdsAccumulator : ResolvedSide -> Bool
holdsAccumulator s = case s.desc.definition of
  DefinitionBase _ _ attrs => any (\c => any (\a => andB (a.name.text == c.attribute) (accumulated a.writing)) (neToList attrs)) (neToList s.columns)
  DefinitionDerived _ _ _ _ => False
  DefinitionImported _ _ _ => False
  where
    accumulated : WritingDesc -> Bool
    accumulated (WritingAccumulated _) = True
    accumulated _ = False

-- What the writes the schema allows can do to a side's rows; a derived side's, as its definition's relations change. An
-- insert-only side holding an accumulator among its columns moves with each append (AccumulatorMoves).
rowChange : JsonPath -> ResolvedSide -> Verdict RowChange
rowChange rule s = case s.desc.definition of
  DefinitionBase _ (WriteInsertOnly _) _ => Accepted (if holdsAccumulator s then AccumulatorMoves else OnlyArrive)
  DefinitionBase _ (WriteMutable _) _ => Accepted ArriveAndLeave
  DefinitionDerived _ _ _ _ => Accepted AsDefined
  DefinitionImported _ _ _ => declinedAt rule (NotImplemented ConstraintSideOverImported)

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
demandOf : (0 kl : KeyLimits) -> List RefinementDesc -> JsonPath -> (child : QualName) -> (parent : QualName) -> ResolvedSide
=======
demandOf : (0 kl : KeyLimits) -> KeyTypes -> JsonPath -> (child : QualName) -> (parent : QualName) -> ResolvedSide
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
demandOf : (0 kl : KeyLimits) -> KeyTypes -> JsonPath -> (child : QualName) -> (parent : QualName) -> ResolvedSide
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
demandOf : (0 kl : KeyLimits) -> KeyTypes -> JsonPath -> (child : QualName) -> (parent : QualName) -> ResolvedSide
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        -> Verdict IndexDemand
demandOf kl refs at c p s =
  if probeIndexFits kl refs (map (.type) (neToList s.columns))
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

||| The obligation of a set-wise check into an insert-only parent at these positions: each arriving child row sought
||| there (a predecessor set-wise check's, Check.Schema.Predecessor, whose both sides are insert-only by construction).
export
arrivalsInto : (parent : QualName) -> (positions : NonEmpty Bits32) -> Probes
arrivalsInto rel ps = ProbeArrivals (indexDemandOf rel ps)

||| A set-wise check's probes, from what its parent's rows can do: an arriving child row is always sought in the parent
||| (by the parent's demand); a leaving parent row, only where the parent may lose rows, is sought in the child (by the
||| child's). The child's own rows never matter here: a child row leaving adds no violation.
export
probesOfChange : RowChange -> ParentLock -> (parent : IndexDemand) -> (child : IndexDemand) -> Probes
probesOfChange OnlyArrive _ p _ = ProbeArrivals p
probesOfChange ArriveAndLeave l p c = ProbeBothWays p c l
probesOfChange AccumulatorMoves _ p c = ProbeAdvances p c
probesOfChange AsDefined _ _ _ = ProbeDefinitions

-- A relation's attributes by name with their heading positions (a base relation's declared attributes, a derived
-- one's heading).
declaredPositions : RelationDesc -> List (String, Bits32)
declaredPositions r = case r.definition of
  DefinitionBase _ _ attrs => go 0 (map (\a => a.name.text) (neToList attrs))
  DefinitionDerived _ hd _ _ => go 0 (map (\a => a.name.text) (neToList hd))
  DefinitionImported _ _ _ => []
  where
    go : Bits32 -> List String -> List (String, Bits32)
    go _ [] = []
    go i (a :: as) = (a, i) :: go (i + 1) as

-- Which rows of a side the set-wise check names (Side admitted its selection row-local), refused at the side's `where`
-- where the selection reads none of its attributes.
sideFilter : JsonPath -> ResolvedSide -> Verdict SideFilter
sideFilter at s = case s.rows of
  AllRows => Accepted EveryRowOf
  SelectedRows sel =>
    let names = selectionReads sel in
    case filter (\(n, _) => elem n names) (declaredPositions s.desc) of
      (r :: rs) => Accepted (Filtered sel (MkNonEmpty r rs))
      [] => declinedAt (at ++ [AtKey "where"]) (NotImplemented SetWiseSelectionReadsNothing)

-- The lock a probe of the parent takes: KEY SHARE only where every write that can move a row away from the probe takes
-- FOR UPDATE: the paired columns within the primary key, and every row the side's (a selection's columns may be updated
-- under FOR NO KEY UPDATE).
parentLock : ResolvedSide -> ParentLock
parentLock p = case p.rows of
  SelectedRows _ => ShareLock
  AllRows =>
    if all (\col => elem col.attribute (map (.text) (neToList (definedKey p.desc)))) (neToList p.columns) then KeyShareLock
    else ShareLock

||| How a side reads each of its columns, in the side's order: every one as its value, or as its admitted predecessor
||| side states (Predecessor.columnRead); an overlap side has no reading here (checkSetWise refuses it first).
data SideReads = ReadsOf (NonEmpty SideRead) | OverlapSide

sideReads : ResolvedSide -> SideReads
sideReads s = case s.terms of
  AttributesOnly => ReadsOf (neMap (const AsValue) s.columns)
  WithPredecessor t => ReadsOf (neMap columnRead t.columns)
  WithOverlap _ => OverlapSide

-- Whether a side reads a predecessor.
readsAPredecessor : NonEmpty SideRead -> Bool
readsAPredecessor rs = any (\r => case r of { AsPredecessor => True; AsValue => False }) (neToList rs)

||| An inclusion dependency no native FOREIGN KEY checks unplanned, decided into its commit-time probes, or refused.
||| The child's demand is refused only where a probe makes it: where the parent may lose rows. A side reading a
||| predecessor pairs its column with the other side's by that reading (each probe seeks the other side's column at the
||| value the reading gives, a key equality like any other); a predecessor over a derived side is refused, its probes
||| being its definition's deltas.
||| A parent side holding an accumulator its family's appends move (AccumulatorMoves) is probed both ways (ProbeAdvances);
||| a child side holding one is refused (AccumulatorOnChildSide).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
checkSetWise : (0 kl : KeyLimits) -> (constraint : DeclPath) -> (refinements : List RefinementDesc) -> (rule : JsonPath) -> (from : ResolvedSide)
            -> (to : ResolvedSide) -> Verdict SetWiseInclusion
checkSetWise kl k refs rule c p =
=======
checkSetWise : (0 kl : KeyLimits) -> (constraint : DeclPath) -> SetWiseLaw -> (keyTypes : KeyTypes) -> (rule : JsonPath) -> (from : ResolvedSide)
            -> (to : ResolvedSide) -> Verdict SetWiseInclusion
checkSetWise kl k law refs rule c p =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
checkSetWise : (0 kl : KeyLimits) -> (constraint : DeclPath) -> SetWiseLaw -> (keyTypes : KeyTypes) -> (rule : JsonPath) -> (from : ResolvedSide)
            -> (to : ResolvedSide) -> Verdict SetWiseInclusion
checkSetWise kl k law refs rule c p =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checkSetWise : (0 kl : KeyLimits) -> (constraint : DeclPath) -> SetWiseLaw -> (keyTypes : KeyTypes) -> (rule : JsonPath) -> (from : ResolvedSide)
            -> (to : ResolvedSide) -> Verdict SetWiseInclusion
checkSetWise kl k law refs rule c p =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case both (rowChange rule c) (rowChange rule p) of
    Declined (MkNonEmpty r _) => Declined (MkNonEmpty r [])
    Accepted (cc, pc) => case (sideReads c, sideReads p) of
      -- an overlap term first (the child's, then the parent's)
      (OverlapSide, _) => overlapAt "from"
      (_, OverlapSide) => overlapAt "to"
      (ReadsOf cr, ReadsOf pr) =>
        let derived = orB (cc == AsDefined) (pc == AsDefined)
            predecessorRefusals : List Refusal
            predecessorRefusals = if derived
              then (if readsAPredecessor cr then [predecessorAt "from"] else []) ++ (if readsAPredecessor pr then [predecessorAt "to"] else [])
              else []
            ownDemand = indexDemandOf p.relation (neMap (.position) p.columns)
            parentDemand = if derived then Accepted ownDemand else demandOf kl refs (rule ++ [AtKey "to"]) c.relation p.relation p
            childDemand = case pc of
              OnlyArrive => Accepted (indexDemandOf c.relation (neMap (.position) c.columns))
              ArriveAndLeave => demandOf kl refs (rule ++ [AtKey "from"]) c.relation p.relation c
              AccumulatorMoves => demandOf kl refs (rule ++ [AtKey "from"]) c.relation p.relation c
              AsDefined => Accepted (indexDemandOf c.relation (neMap (.position) c.columns))
            filters = both (sideFilter (rule ++ [AtKey "from"]) c) (sideFilter (rule ++ [AtKey "to"]) p)
            paired = zipNe (zipNe (neMap (.attribute) c.columns) cr) (zipNe (neMap (.attribute) p.columns) pr)
            -- a child side whose accumulator moves arrives anew at each append: no probe of it is planned yet
            childMoves : List Refusal
            childMoves = if cc == AccumulatorMoves then [refuseAt (rule ++ [AtKey "from"]) (NotImplemented AccumulatorOnChildSide)] else []
        in case predecessorRefusals ++ childMoves of
             (x :: xs) => Declined (MkNonEmpty x xs)
             [] => case both filters (both parentDemand childDemand) of
               Accepted ((cf, pf), (pd, cd)) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                 Accepted (MkSetWiseInclusion k c.relation p.relation
=======
                 Accepted (MkSetWiseInclusion k law c.relation p.relation
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 Accepted (MkSetWiseInclusion k law c.relation p.relation
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 Accepted (MkSetWiseInclusion k law c.relation p.relation
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                             (if orB (readsAPredecessor cr) (readsAPredecessor pr) then ShiftedPairs
                                else EqualPairs (zipNe (neMap (.position) c.columns) (neMap (.position) p.columns)))
                             (neMap (\((ca, car), (pa, par)) => MkPairedAttributes ca car pa par) paired)
                             cf pf cc pc (if derived then ProbeDefinitions else probesOfChange pc (parentLock p) pd cd))
               Declined rs => Declined rs
  where
    overlapAt : String -> Verdict SetWiseInclusion
    overlapAt side = declinedAt (rule ++ [AtKey side, AtKey "terms"]) (NotImplemented SetWiseOverlapTerm)
    predecessorAt : String -> Refusal
    predecessorAt side = refuseAt (rule ++ [AtKey side, AtKey "terms"]) (NotImplemented PredecessorOverDerivedSide)

-- One conjunct, or the conjunction of several (a conjunction of one is its operand).
conjunction : NonEmpty ExprDesc -> ExprDesc
conjunction (MkNonEmpty x []) = x
conjunction xs = ExprAnd xs

-- One disjunct, or the disjunction of several; none is false.
disjunction : List ExprDesc -> ExprDesc
disjunction [] = ExprLiteral (ValueBoolean False)
disjunction [x] = x
disjunction (x :: xs) = ExprOr (MkNonEmpty x xs)

||| An inclusion into a constant parent (a derived relation whose definition is a VALUES list, every row named) out of
||| a base child, as the child's row predicate: its paired attributes equal those of one of the parent's rows, under the
||| child's selection where it has one (a row it does not pick holds). Its members are known at compile time, so the
||| check is the child's own CHECK, enforced by PostgreSQL at each row written, and no probe runs. Missing where the
||| sides are of another kind (a selected parent, an overlap or predecessor term, a derived or imported child).
export
memberOfConstant : (from : ResolvedSide) -> (to : ResolvedSide) -> Lookup ExprDesc
memberOfConstant c p =
  if not (plainSide p) then Missing
  else case c.terms of
    WithOverlap _ => Missing
    WithPredecessor _ => Missing
    AttributesOnly => case c.desc.definition of
      DefinitionBase _ _ attrs => case p.desc.definition of
        DefinitionDerived _ _ (RelValues hd _ tuples) _ => valuesRows attrs hd (map toList tuples)
        _ => Missing
      _ => Missing
  where
    allFound : (x -> Lookup y) -> List x -> Lookup (List y)
    allFound _ [] = Found []
    allFound f (x :: xs) = case (f x, allFound f xs) of
      (Found v, Found vs) => Found (v :: vs)
      _ => Missing
    -- one parent row as `a1 = v1 and .. and an = vn` over the child's paired attributes
    rowOf : List Name -> List Nat -> List ValueDesc -> Lookup ExprDesc
    rowOf names ixs tuple = case allFound (\(n, i) => mapLookup (\v => ExprCompare CompareEq (ExprField n) (ExprLiteral v)) (indexList i tuple)) (zip names ixs) of
      Found (e :: es) => Found (conjunction (MkNonEmpty e es))
      _ => Missing
    guarded : ExprDesc -> ExprDesc
    guarded member = case c.rows of
      AllRows => member
      SelectedRows sel => ExprOr (MkNonEmpty (ExprNot (conjunction (neMap rowTerm sel.conjuncts))) [member])
    valuesRows : NonEmpty BaseAttributeDesc -> NonEmpty AttributeDesc -> List (List ValueDesc) -> Lookup ExprDesc
    valuesRows attrs hd tuples =
      let columns = zip (neToList c.columns) (neToList p.columns)
          names = allFound (\(cc, _) => mapLookup (.name) (findFirst (\a => a.name.text == cc.attribute) (neToList attrs))) columns
          ixs = allFound (\(_, pc) => indexWhere (\a => a.name.text == pc.attribute) (neToList hd)) columns
      in case names of
           Found ns@(_ :: _) => case ixs of
             Found is => mapLookup (\rows => guarded (disjunction rows)) (allFound (rowOf ns is) tuples)
             Missing => Missing
           _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
