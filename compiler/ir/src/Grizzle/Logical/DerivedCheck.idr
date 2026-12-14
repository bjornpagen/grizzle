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

||| A derived relation whose declared key its body does not prove (Check.Schema.Derived's KeyedByProbe): a write that
||| makes rows arrive in it runs a probe of each arriving row some other row of the relation agrees with on the key and
||| differs from elsewhere, keyed through the definition's own relations.
export
record DerivedKeyCheck (s : CheckedSchema) where
  constructor MkDerivedKeyCheck
  relation : Decl (envOf s) KRelation

export
keyCheckRelation : DerivedKeyCheck s -> Decl (envOf s) KRelation
keyCheckRelation = (.relation)

||| Every derived relation whose key the checker admitted to be probed at commit, in declaration order.
export
derivedKeyChecks : (s : CheckedSchema) -> List (DerivedKeyCheck s)
derivedKeyChecks s = concatMap one (declarations (envOf s) KRelation)
  where
    one : Decl (envOf s) KRelation -> List (DerivedKeyCheck s)
    one r = case definition s r of
      DerivedBody dr => case dr.key of
        KeyedByProbe _ => [MkDerivedKeyCheck r]
        KeyedByHeading => []
        KeyedByBody _ _ => []
      _ => []
