||| What the storage decision reads: each derived relation's definition, keys, readers and benefits, each write
||| program's effects, and the denial constraints left checked.
module Grizzle.Analysis.Storage.Input

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term

%default total

------------------------------------------------------------------------------------------------------------------------
-- What the decision reads
------------------------------------------------------------------------------------------------------------------------

||| Why storing a derived relation could pay. Each is decided from the readers' bounds (`Analysis.Bounds`): only a
||| reader whose worst case improves asymptotically names one.
public export
data Benefit : Type where
  ||| A reader seeks the relation by columns no index of its unfolded sources leads with.
  ReaderSeeks : (reader : DeclPath) -> Benefit
  ||| A reader would recompute an aggregate or a join over rows its bound does not cap.
  ReaderRecomputes : (reader : DeclPath) -> Benefit
  ||| A checked denial constraint's delta check reads it.
  ConstraintReads : (constraint : DeclPath) -> Benefit

||| Who reads a derived relation.
public export
data Readers : Type where
  ||| A query, a write or a checked denial constraint's violation query.
  ReadSomewhere : Readers
  ReadNowhere : Readers

||| Whether a derived relation is proved equal to another relation (same heading, same rows in every state).
||| The relation a derived relation is proved equal to: a base relation, read as its table through its keys, or another
||| derived relation, read however its own decision reads it.
public export
data EqualTarget : Type where
  EqualsBase : (rel : QualName) -> (keys : NonEmpty (NonEmpty Col)) -> EqualTarget
  EqualsDerived : (rel : QualName) -> EqualTarget

export
targetName : EqualTarget -> QualName
targetName (EqualsBase rel _) = rel
targetName (EqualsDerived rel) = rel

public export
data Identity : Type where
  ItsOwn : Identity
  SameAs : EqualTarget -> Identity

||| Whether a relation's whole row fits one btree entry (`KeyFits`), as a table keyed by its whole row (each row with
||| its multiplicity) must.
public export
data RowFit : Type where
  RowFits : RowFit
  RowTooWide : RowFit

||| A derived relation as the decision reads it. Its definition reads base and derived relations as `Leaf`s by name;
||| each derived one is read stored, or inlined computed, by what its own decision was. Its benefits are read off the
||| definition as resolved through those decisions (a reader's bound with the relation unfolded against stored).
public export
record DerivedInput where
  constructor MkDerivedInput
  name : QualName
  ||| Its node in the description, where maintenance of it is located.
  at : JsonPath
  definition : OpShape
  ||| Each output column's sources in the definition.
  outputs : Lineage
  keys : NonEmpty (NonEmpty Col)
  rowFit : RowFit
  readers : Readers
  identity : Identity
  benefits : OpShape -> List Benefit

||| A write program as the decision reads it: what it does to each base relation.
public export
record ProgramInput where
  constructor MkProgramInput
  path : DeclPath
  effects : Effects

||| A denial constraint `Analysis.Entails` left `Checked` (a `Proved` one has no action): its violation query.
public export
record ConstraintInput where
  constructor MkConstraintInput
  path : DeclPath
  ||| Its node in the description, where a refusal of its check is raised.
  at : JsonPath
  violation : OpShape

public export
record StorageInput where
  constructor MkStorageInput
  derived : List DerivedInput
  programs : List ProgramInput
  constraints : List ConstraintInput
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
  ||| The installation's imported relations: their rows are another installation's, written by no program here.
  imported : List QualName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The installation's imported relations: their rows are another installation's, written by no program here.
  imported : List QualName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Each equal relation pointed at the end of its chain of equalities (A = B = C reads as A = C, B = C), so every
||| elided relation names a relation that is not elided for equality; a chain that returns to its start (A = B,
||| B = A) is a cycle, and each member is its own (none is elided for the other).
export
canonicalIdentities : List DerivedInput -> List DerivedInput
canonicalIdentities ds = map canonical ds
  where
    identityOf : QualName -> Lookup Identity
    identityOf rel = mapLookup (.identity) (findFirst (\d => d.name == rel) ds)

    -- Walk the chain from `start`, remembering every relation passed. It ends at a relation that is its own (or a
    -- base relation); or it meets a relation it passed, a cycle: if the cycle holds `start`, `start` is its own,
    -- otherwise `start` is a tail into the cycle and names the first member it met. The relations' count bounds it.
    follow : Nat -> QualName -> List QualName -> EqualTarget -> Identity
    follow Z _ _ _ = ItsOwn
    follow (S _) _ _ t@(EqualsBase _ _) = SameAs t
    follow (S f) start seen t@(EqualsDerived rel) =
      if rel == start then ItsOwn
      else if elem rel seen then SameAs t
      else case identityOf rel of
        Found (SameAs next) => follow f start (rel :: seen) next
        _ => SameAs t

    canonical : DerivedInput -> DerivedInput
    canonical d = case d.identity of
      SameAs t => { identity := follow (S (length ds)) d.name [] t } d
      ItsOwn => d

readersJoin : Readers -> Readers -> Readers
readersJoin ReadSomewhere _ = ReadSomewhere
readersJoin _ ReadSomewhere = ReadSomewhere
readersJoin ReadNowhere ReadNowhere = ReadNowhere

equalTo : QualName -> DerivedInput -> Bool
equalTo rel d = case d.identity of
  SameAs t => targetName t == rel
  ItsOwn => False

||| A relation another one equals is read wherever that one is: it takes over the equal ones' readers and benefits,
||| since they are elided in its favour.
export
withEqualReaders : List DerivedInput -> List DerivedInput
withEqualReaders ds = map takeOver ds
  where
    takeOver : DerivedInput -> DerivedInput
    takeOver d =
      let equal = filter (equalTo d.name) ds in
      { readers := foldl (\r, e => readersJoin r e.readers) d.readers equal
      -- An equal relation's benefits are read off its own definition, whose node ids its benefits name.
      , benefits := \shape => d.benefits shape ++ concatMap (\e => e.benefits e.definition) equal
      } d
