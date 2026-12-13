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
  ||| A live watch reads its delta from the replication stream.
  Watched : (watch : DeclPath) -> Benefit

||| Who reads a derived relation.
public export
data Readers : Type where
  ||| A query, a write, a checked denial constraint's violation query or a live watch.
  ReadSomewhere : Readers
  ||| Only the violation queries of constraints proved to hold (implied constraints): nothing runs that reads it.
  OnlyByImplied : Readers
  ReadNowhere : Readers

||| Whether a derived relation is proved equal to another relation (same heading, same rows in every state).
public export
data Identity : Type where
  ItsOwn : Identity
  SameAs : (rel : QualName) -> (keys : NonEmpty (NonEmpty Col)) -> Identity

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
  violation : OpShape

public export
record StorageInput where
  constructor MkStorageInput
  derived : List DerivedInput
  programs : List ProgramInput
  constraints : List ConstraintInput

