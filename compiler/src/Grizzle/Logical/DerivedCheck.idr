||| A tuple constraint over a derived relation, or a derived relation's key, its body does not prove, as one checked
||| value every later pass reads:
||| the concurrency catalogue's facts and a write's commit probes (Analysis.Catalogue) and the planner's probe terms
||| (Plan.Catalogue). No table holds a derived relation's rows, so no CHECK holds the predicate: a write that makes rows
||| arrive in the relation (Logical.Definitions.arrivalsThrough) runs a probe of those rows the predicate rejects, keyed
||| through the definition's own relations. The record's constructor is private: `derivedTupleChecks` reads each off
||| the checker's admission (Check.Catalogue's ProbedTupleOf), never off the description.
module Grizzle.Logical.DerivedCheck

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Schema.Env
import Grizzle.Logical.Tuple
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.Derived

%default total

||| One probed tuple constraint over a derived relation: its constraint, its relation and its predicate typed over the
||| relation's heading.
export
record DerivedTupleCheck (s : CheckedSchema) where
  constructor MkDerivedTupleCheck
  path : Decl (envOf s) KConstraint
  relation : Decl (envOf s) KRelation
  check : TupleCheck (heading (envOf s) relation)

export
tupleCheckPath : DerivedTupleCheck s -> Decl (envOf s) KConstraint
tupleCheckPath = (.path)

export
tupleCheckRelation : DerivedTupleCheck s -> Decl (envOf s) KRelation
tupleCheckRelation = (.relation)

export
tupleCheckOf : (c : DerivedTupleCheck s) -> TupleCheck (heading (envOf s) (tupleCheckRelation c))
tupleCheckOf c = c.check

||| Every tuple constraint over a derived relation the checker admitted to be probed at commit, in declaration order.
export
derivedTupleChecks : (s : CheckedSchema) -> List (DerivedTupleCheck s)
derivedTupleChecks s = concatMap one (declarations (envOf s) KConstraint)
  where
    one : Decl (envOf s) KConstraint -> List (DerivedTupleCheck s)
    one k = case constraintRole s k of
      ProbedTupleOf r t => [MkDerivedTupleCheck k r t]
      _ => []

||| One commit-time tuple constraint over a base relation reading at least one accumulated column (directly or through
||| a computed column): its constraint, its relation, and its predicate typed over the relation's heading. No PostgreSQL
||| table CHECK or pre-INSERT check holds it (an insert initializes accumulators to their monoid identity before the
||| write's family appends advance them); instead, every write that inserts, updates a depended-on column, or advances
||| a depended-on accumulator runs a PK-keyed probe at commit after all writes and appends complete.
export
record AccumulatedTupleCheck (s : CheckedSchema) where
  constructor MkAccumulatedTupleCheck
  path : Decl (envOf s) KConstraint
  relation : Decl (envOf s) KRelation
  check : TupleCheck (heading (envOf s) relation)

export
accTuplePath : AccumulatedTupleCheck s -> Decl (envOf s) KConstraint
accTuplePath = (.path)

export
accTupleRelation : AccumulatedTupleCheck s -> Decl (envOf s) KRelation
accTupleRelation = (.relation)

export
accTupleCheckOf : (c : AccumulatedTupleCheck s) -> TupleCheck (heading (envOf s) (accTupleRelation c))
accTupleCheckOf c = c.check

||| Every base-table tuple constraint reading an accumulated column, read off the checker's admission
||| (Check.Catalogue's AccumulatedTupleOf), in declaration order.
export
accumulatedTupleChecks : (s : CheckedSchema) -> List (AccumulatedTupleCheck s)
accumulatedTupleChecks s = concatMap one (declarations (envOf s) KConstraint)
  where
    one : Decl (envOf s) KConstraint -> List (AccumulatedTupleCheck s)
    one k = case constraintRole s k of
      AccumulatedTupleOf r t => [MkAccumulatedTupleCheck k r t]
      _ => []

||| Which key of a derived relation a probe holds: its own key (Check.Schema.Derived's KeyedByProbe), or a key declared
||| over it (Check.Catalogue's ProbedKeyOf, the declaration and its entry).
public export
data ProbedKey : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  OwnKey : ProbedKey s r
  DeclaredKey : (k : Decl (envOf s) KConstraint) -> KeyEntry s r -> ProbedKey s r

||| A key of a derived relation its body does not prove: a write that makes rows arrive in the relation runs a probe of
||| each arriving row some other row of the relation agrees with on the key and differs from elsewhere, keyed through
||| the definition's own relations.
export
record DerivedKeyCheck (s : CheckedSchema) where
  constructor MkDerivedKeyCheck
  relation : Decl (envOf s) KRelation
  key : ProbedKey s relation

export
keyCheckRelation : DerivedKeyCheck s -> Decl (envOf s) KRelation
keyCheckRelation = (.relation)

export
keyCheckKey : (c : DerivedKeyCheck s) -> ProbedKey s (keyCheckRelation c)
keyCheckKey c = c.key

||| The probed key's columns as heading positions, in the key's order.
export
keyCheckPositions : {s : CheckedSchema} -> DerivedKeyCheck s -> NonEmpty Nat
keyCheckPositions c = case c.key of
  OwnKey => (keyPositions s c.relation).neHead
  DeclaredKey _ e => neMap columnPos (keyColumns e)

||| Every derived relation's key the checker admitted to be probed at commit: each relation's own key, in declaration
||| order, then each declared key, in declaration order.
export
derivedKeyChecks : (s : CheckedSchema) -> List (DerivedKeyCheck s)
derivedKeyChecks s = concatMap own (declarations (envOf s) KRelation) ++ concatMap declared (declarations (envOf s) KConstraint)
  where
    own : Decl (envOf s) KRelation -> List (DerivedKeyCheck s)
    own r = case definition s r of
      DerivedBody dr => case dr.key of
        KeyedByProbe _ => [MkDerivedKeyCheck r OwnKey]
        KeyedByHeading => []
        KeyedByBody _ _ => []
      _ => []
    declared : Decl (envOf s) KConstraint -> List (DerivedKeyCheck s)
    declared k = case constraintRole s k of
      ProbedKeyOf r e => [MkDerivedKeyCheck r (DeclaredKey k e)]
      _ => []
