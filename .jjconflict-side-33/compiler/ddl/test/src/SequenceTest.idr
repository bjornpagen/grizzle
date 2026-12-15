||| Migrate.Sequence's specification on concrete catalogs: plans in order step to their next catalog by Refl, and each
||| misordered plan (bug class B26) is refused where it stands, its control the same plan in order.
module SequenceTest

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Migrate.Sequence

%default total

||| The objects of the fixtures: a schema, a table, a table another one references, a view reading the first, and an
||| index and a foreign key attached to the first.
public export
data K = Sch | Tbl | Ref | Vw | Ix | Fk

public export
rank : K -> Nat
rank Sch = 0
rank Tbl = 1
rank Ref = 2
rank Vw  = 3
rank Ix  = 4
rank Fk  = 5

public export
Eq K where
  a == b = rank a == rank b

public export
Ord K where
  compare a b = compare (rank a) (rank b)

||| The installation: the view reads the table, the index is the table's, the foreign key the table's, referencing Ref.
public export
installed : List (Described K)
installed =
  [ MkDescribed Sch Freestanding []
  , MkDescribed Tbl Freestanding [Sch]
  , MkDescribed Ref Freestanding [Sch]
  , MkDescribed Vw Freestanding [Sch, Tbl]
  , MkDescribed Ix (AttachedTo Tbl) [Tbl]
  , MkDescribed Fk (AttachedTo Tbl) [Tbl, Ref]
  ]

||| What stays when the table and its view go: the schema and the referenced table.
public export
kept : List (Described K)
kept = [MkDescribed Sch Freestanding [], MkDescribed Ref Freestanding [Sch]]

||| The view, then the table (its index and foreign key with it).
export
dropsInOrder : Sequenced (catalogOf SequenceTest.installed) [Drops Vw, Drops Tbl] (catalogOf SequenceTest.kept)
dropsInOrder = Applies Refl (Applies Refl Settled)

-- bug B26 (control dropsInOrder): a table dropped while a view still reads it (DDL in the wrong dependency order; PostgreSQL refuses the DROP TABLE, 2BP01)
failing "DroppedWhileUsed Tbl"
  tableFirst : Sequenced (catalogOf SequenceTest.installed) [Drops Tbl, Drops Vw] (catalogOf SequenceTest.kept)
  tableFirst = Applies Refl (Applies Refl Settled)

-- bug B26 (control dropsInOrder): an index dropped after the table its DROP TABLE already removed
failing "DroppedAbsent Ix"
  indexAfter : Sequenced (catalogOf SequenceTest.installed) [Drops Vw, Drops Tbl, Drops Ix] (catalogOf SequenceTest.kept)
  indexAfter = Applies Refl (Applies Refl (Applies Refl Settled))

||| The table and its view dropped, then the referenced table, which nothing references any more.
export
referencedLast : Sequenced (catalogOf SequenceTest.installed) [Drops Vw, Drops Tbl, Drops Ref] (catalogOf [MkDescribed Sch Freestanding []])
referencedLast = Applies Refl (Applies Refl (Applies Refl Settled))

-- bug B26 (control referencedLast): a referenced table dropped while another table's foreign key references it
failing "DroppedWhileUsed Ref"
  referencedFirst : Sequenced (catalogOf SequenceTest.installed) [Drops Ref, Drops Vw, Drops Tbl] (catalogOf [MkDescribed Sch Freestanding []])
  referencedFirst = Applies Refl (Applies Refl (Applies Refl Settled))

||| A schema alone.
public export
bare : List (Described K)
bare = [MkDescribed Sch Freestanding []]

||| A table, then the view reading it.
public export
built : List (Described K)
built = [MkDescribed Sch Freestanding [], MkDescribed Tbl Freestanding [Sch], MkDescribed Vw Freestanding [Sch, Tbl]]

export
createsInOrder : Sequenced (catalogOf SequenceTest.bare) [Creates Tbl Freestanding [Sch], Creates Vw Freestanding [Sch, Tbl]] (catalogOf SequenceTest.built)
createsInOrder = Applies Refl (Applies Refl Settled)

-- bug B26 (control createsInOrder): a view created before the table it reads (42P01 at CREATE VIEW)
failing "DependencyAbsent Vw"
  viewFirst : Sequenced (catalogOf SequenceTest.bare) [Creates Vw Freestanding [Sch, Tbl], Creates Tbl Freestanding [Sch]] (catalogOf SequenceTest.built)
  viewFirst = Applies Refl (Applies Refl Settled)

-- bug B26 (control dropsInOrder): a plan that stops short of its next catalog (a drop forgotten: the folder's end differs from the next snapshot)
failing "Mismatch between: [] and (Ref"
  forgotten : Sequenced (catalogOf SequenceTest.installed) [Drops Vw] (catalogOf SequenceTest.kept)
  forgotten = Applies Refl Settled
