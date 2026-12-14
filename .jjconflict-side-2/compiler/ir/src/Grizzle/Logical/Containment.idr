||| One checked containment: an inclusion dependency child[cs] ⊆ parent[ps] as the logical builder holds it, the one
||| value every later pass (the delta calculus, the catalogue, the planner's commit probes, the DDL) reads, never
||| rebuilt from the description.
|||
||| - One position space. Each paired column is a column of its relation's logical heading (`ColIx`), so every reader
|||   seeks, fixes and prints the same column.
||| - Arity and types agree by construction. The pairs are one non-empty list of `ColPair`, each a child column and a
|||   parent column of one type, so two sides naming different numbers of attributes, or attributes of different types,
|||   are no containment.
||| - A side is what the builder knows of its relation (`SideSource`): a stored base relation and how it is written, a
|||   constant relation's rows (a checked derived `values` relation), or a rule-defined relation's checked
|||   definition. Its rows are every row or those a typed row predicate picks (`SideRows`, a TupleCheck over the side's
|||   own heading). No constructor reads a description, so a side read off raw description data cannot be built.
||| - The obligation is decided once, from the sides, here (`decideContainment`): a constant parent is a row CHECK on
|||   the child; constants on both sides are decided at compile time; a stored parent is probed at commit, with a lock
|||   wherever its rows can leave; a rule-defined side is the violation query's delta over its definition. The
|||   `Containment` record's constructor is private, so no other module mints an obligation.
module Grizzle.Logical.Containment

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Tuple
import Grizzle.Check.Catalogue

%default total

||| A child column paired with the parent column it lands on: each a checked column of its own relation (a column of
||| another relation is no `Column s c`), of one type (`sameType`).
public export
data ColPair : (s : CheckedSchema) -> (child : Decl s DeclRelation) -> (parent : Decl s DeclRelation) -> Type where
  MkColPair : (cc : Column s c) -> (pc : Column s p) -> (0 sameType : columnType cc = columnType pc) -> ColPair s c p

export
childPos : ColPair s c p -> Nat
childPos (MkColPair cc _ _) = columnPos cc

export
parentPos : ColPair s c p -> Nat
parentPos (MkColPair _ pc _) = columnPos pc

||| What the logical builder knows of a containment's side: a stored base relation and how it is written (its checked
||| definition's write mode), a constant relation's rows (each a literal per heading attribute), or a rule-defined
||| relation's checked definition. Minted only from the checked catalogue and the logical IR (`sideOf`): its
||| constructors are private, so no side is built from description data.
export
data SideSource : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  StoredInsertOnly : SideSource s r
  StoredMutable : SideSource s r
  ||| Each row's literals by heading position (minted only from a constant atom whose heading is the relation's).
  ConstantRows : List (List Literal) -> SideSource s r
  RuleDefined : Rel [] [] (heading r) -> SideSource s r

||| A relation's side: a base relation by its checked definition; a derived one by its definition in the logical IR,
||| a constant relation where that definition is one region of one constant atom projected as it stands.
export
sideOf : (r : Decl s DeclRelation) -> (derivedIR : Rel [] [] (heading r)) -> SideSource s r
sideOf r ir = case definition r of
  BaseInsertOnly => StoredInsertOnly
  BaseMutable _ => StoredMutable
  DerivedBody => case ir of
    Join _ (AtomsSnoc AtomsNil (AtomValues hd rows)) [] _ _ _ =>
      if hd == heading r then ConstantRows (map litRowLiterals rows) else RuleDefined ir
    _ => RuleDefined ir

||| Which rows of its relation a side names: every one, or those a row predicate over the side's own heading picks.
public export
data SideRows : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  EveryRow : SideRows s r
  SelectedRows : TupleCheck (heading r) -> SideRows s r

||| The lock a probe of a parent whose rows can leave takes on the row it finds: FOR KEY SHARE where every write moving
||| the row away from its paired values takes FOR UPDATE (the paired columns within the primary key, no selection),
||| FOR SHARE otherwise (an update of another column takes only FOR NO KEY UPDATE, which KEY SHARE lets through).
public export
data ParentLock = KeyShareLock | ShareLock

||| A containment's obligation, decided once from its sides.
public export
data Obligation : Type where
  ||| The parent is constant: each child row's paired values are one of these (the parent's picked rows at its paired
  ||| columns, in the pairs' order): a row CHECK on the child, no probe.
  RowCheckIn : (rows : List (List Literal)) -> Obligation
  ||| Both sides constant, and every row the child names is a row the parent names at the paired columns.
  HeldByConstants : Obligation
  ||| A stored parent whose rows only arrive: each arriving child row is sought in the parent at commit, no lock.
  ProbeArrivals : Obligation
  ||| A stored parent whose rows can leave: arrivals sought in the parent under `lock`, each leaving parent value's
  ||| children sought, and each sought in the parent again, under `lock`.
  ProbeBothWays : (lock : ParentLock) -> Obligation
  ||| A rule-defined side: the probes are the terms of the violation query's delta, its definitions read inline.
  ProbeDelta : Obligation

||| One checked containment over one checked schema. Its constructor is private: `decideContainment` is the one way
||| to make one.
export
record Containment (s : CheckedSchema) where
  constructor MkContainment
  path : Decl s DeclConstraint
  child : Decl s DeclRelation
  childSource : SideSource s child
  childRows : SideRows s child
  parent : Decl s DeclRelation
  parentSource : SideSource s parent
  parentRows : SideRows s parent
  pairs : NonEmpty (ColPair s child parent)
  obligation : Obligation

export
containmentPath : Containment s -> Decl s DeclConstraint
containmentPath = (.path)

export
containmentChild : Containment s -> Decl s DeclRelation
containmentChild = (.child)

export
containmentParent : Containment s -> Decl s DeclRelation
containmentParent = (.parent)

export
containmentObligation : Containment s -> Obligation
containmentObligation = (.obligation)

export
containmentChildRows : (c : Containment s) -> SideRows s (containmentChild c)
containmentChildRows c = c.childRows

export
containmentParentRows : (c : Containment s) -> SideRows s (containmentParent c)
containmentParentRows c = c.parentRows

||| The child's and the parent's paired positions in their headings, in the pairs' order (each relation's index demand
||| is these as a set).
export
pairedPositions : Containment s -> NonEmpty (Nat, Nat)
pairedPositions c = neMap (\p => (childPos p, parentPos p)) c.pairs

||| The positions of its relation's heading a side's selection reads, without repeats: none where it names every row.
||| Every probe of the side states its selection, so it reads these beside its paired columns.
export
sideReads : SideRows s r -> List Nat
sideReads EveryRow = []
sideReads (SelectedRows t) = nub (map snd (exprCols (tupleCheckPred t)))

||| A relation's keys as heading positions, primary first: the one position space the probes and the delta read.
export
keyPositions : (r : Decl s DeclRelation) -> NonEmpty (NonEmpty Nat)
keyPositions r = neMap (\k => neMap columnPos (keyColumns k)) (keys r)

-- Constant rows ------------------------------------------------------------------------------------------------

-- A term of a row predicate over one constant row (its row 0): a literal, or Missing where it is not one.
termLiteral : List Literal -> Expr [h] tp -> Lookup Literal
termLiteral row (ECol r c) = if rowPos r == 0 then indexList (colPos c) row else Missing
termLiteral _ (ELit _ l) = Found l
termLiteral _ _ = Missing

-- The literals of a call's arguments over one constant row.
argLiterals : List Literal -> Args [h] ts -> List (Lookup Literal)
argLiterals _ ArgNil = []
argLiterals row (ArgCons a rest) = termLiteral row a :: argLiterals row rest

mutual
  -- A row predicate over one constant row, where it is equalities and inequalities of columns and literals under
  -- and, or and not; Missing where it is anything else (never guessed).
  holdsOn : List Literal -> Expr [h] tp -> Lookup Bool
  holdsOn row (EApply f as) = case (f, argLiterals row as) of
    (FnCompare CmpEq _, [Found x, Found y]) => Found (x == y)
    (FnCompare CmpNe _, [Found x, Found y]) => Found (not (x == y))
    _ => Missing
  holdsOn row (EAnd x xs) = case (holdsOn row x, holdsAll row xs) of
    (Found a, Found b) => Found (andB a b)
    _ => Missing
  holdsOn row (EOr x xs) = case (holdsOn row x, holdsAny row xs) of
    (Found a, Found b) => Found (orB a b)
    _ => Missing
  holdsOn row (ENot x) = mapLookup not (holdsOn row x)
  holdsOn _ (ELit _ (LitBool b)) = Found b
  holdsOn _ _ = Missing

  holdsAll : List Literal -> List (Expr [h] TyBool) -> Lookup Bool
  holdsAll _ [] = Found True
  holdsAll row (x :: xs) = case (holdsOn row x, holdsAll row xs) of
    (Found a, Found b) => Found (andB a b)
    _ => Missing

  holdsAny : List Literal -> List (Expr [h] TyBool) -> Lookup Bool
  holdsAny _ [] = Found False
  holdsAny row (x :: xs) = case (holdsOn row x, holdsAny row xs) of
    (Found a, Found b) => Found (orB a b)
    _ => Missing

-- The rows a side's selection picks.
picked : SideRows s r -> List (List Literal) -> Lookup (List (List Literal))
picked EveryRow rows = Found rows
picked (SelectedRows t) rows = go rows
  where
    go : List (List Literal) -> Lookup (List (List Literal))
    go [] = Found []
    go (x :: xs) = case (holdsOn x (tupleCheckPred t), go xs) of
      (Found True, Found more) => Found (x :: more)
      (Found False, Found more) => Found more
      _ => Missing

-- A row's literals at positions, in order.
atPositions : List Nat -> List Literal -> Lookup (List Literal)
atPositions [] _ = Found []
atPositions (p :: ps) row = case (indexList p row, atPositions ps row) of
  (Found l, Found ls) => Found (l :: ls)
  _ => Missing

allFound : List (Lookup a) -> Lookup (List a)
allFound [] = Found []
allFound (Found x :: rest) = mapLookup (x ::) (allFound rest)
allFound (Missing :: _) = Missing

-- Decisions ----------------------------------------------------------------------------------------------------

refuse : JsonPath -> RefusalKind -> Outcome a
refuse at k = Refused (MkNonEmpty (MkRefusal (InDescription at) k) [])

||| The refusal of a selection over a constant relation beyond equalities of columns and literals.
export
constantSelectionConstruct : String
constantSelectionConstruct = "a selection over a constant relation beyond equalities of its attributes and literals"

||| A checked containment, its obligation decided from its sides, refused at the constraint's node.
export
decideContainment : (path : Decl s DeclConstraint) -> (c : Decl s DeclRelation) -> SideSource s c -> SideRows s c
                 -> (p : Decl s DeclRelation) -> SideSource s p -> SideRows s p -> NonEmpty (ColPair s c p)
                 -> Outcome (Containment s)
decideContainment k c cs cr p ps pr pairs =
  let mk = MkContainment k c cs cr p ps pr pairs
      at = declAt k
      cpos = map childPos (neToList pairs)
      ppos = map parentPos (neToList pairs)
      MkNonEmpty primary _ = keys p
      pkey = map columnPos (neToList (keyColumns primary))
      lock = case pr of
        SelectedRows _ => ShareLock
        EveryRow => if all (\x => elem x pkey) ppos then KeyShareLock else ShareLock
  in case (cs, ps) of
       (_, RuleDefined _) => Done (mk ProbeDelta)
       (RuleDefined _, _) => Done (mk ProbeDelta)
       (ConstantRows crows, ConstantRows prows) => case (picked cr crows, picked pr prows) of
         (Found cpicked, Found ppicked) =>
           case (allFound (map (atPositions cpos) cpicked), allFound (map (atPositions ppos) ppicked)) of
             (Found cvs, Found pvs) =>
               if all (\v => elem v pvs) cvs then Done (mk HeldByConstants)
               else refuse at (InclusionDependencyViolated (declName c) (declName p))
             _ => Internal (MkIce ("a constant row shorter than its heading: " ++ (declName k).name))
         _ => refuse at (NotImplemented constantSelectionConstruct)
       (_, ConstantRows prows) => case picked pr prows of
         Missing => refuse at (NotImplemented constantSelectionConstruct)
         Found rows => case allFound (map (atPositions ppos) rows) of
           Found vs => Done (mk (RowCheckIn vs))
           Missing => Internal (MkIce ("a constant row shorter than its heading: " ++ (declName k).name))
       (_, StoredInsertOnly) => Done (mk ProbeArrivals)
       (_, StoredMutable) => Done (mk (ProbeBothWays lock))
