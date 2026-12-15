||| What one installation publishes to another: a checked projection offered to one recipient installation's
||| principal, and a reader's dependency on one. The one type both sides read (Check.Published on the reader's side,
||| Migrate.Installation and Migrate.Published on the publisher's and the plan's).
|||
||| Each installation types its columns by its own roster, so nothing roster-indexed crosses installations: a published
||| column is its name and its type as the boundary spells it (a user type by its qualified name), the one form two
||| installations' types are compared in.
module Grizzle.Desc.Interface

import Data.Fin
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Schema.Names

%default total

%hide Data.List.NonEmpty

public export
Eq RangeSpelling where
  RangeSpellBuiltin a == RangeSpellBuiltin b = a == b
  RangeSpellRefined q a == RangeSpellRefined p b = q == p && a == b
  _ == _ = False

public export
Eq TypeSpelling where
  SpellBool == SpellBool = True
  SpellInt2 == SpellInt2 = True
  SpellInt4 == SpellInt4 = True
  SpellInt8 == SpellInt8 = True
  SpellNatural == SpellNatural = True
  SpellFloat4 == SpellFloat4 = True
  SpellFloat8 == SpellFloat8 = True
  SpellMoney == SpellMoney = True
  SpellDate == SpellDate = True
  SpellTimestamp == SpellTimestamp = True
  SpellUuid == SpellUuid = True
  SpellBytea == SpellBytea = True
  SpellSha256 == SpellSha256 = True
  SpellInet == SpellInet = True
  SpellCidr == SpellCidr = True
  SpellNumeric a == SpellNumeric b = a == b
  SpellText == SpellText = True
  SpellRange a == SpellRange b = a == b
  SpellVector a _ == SpellVector b _ = a == b
  SpellSearch a == SpellSearch b = a == b
  SpellPattern a == SpellPattern b = a == b
  SpellRefinement a == SpellRefinement b = a == b
  SpellSum a == SpellSum b = a == b
  SpellEnum a o == SpellEnum b p = a == b && o == p
  SpellSet a == SpellSet b = a == b
  _ == _ = False

||| A published column: its name and its type as the boundary spells it.
public export
record PublishedColumn where
  constructor MkPublishedColumn
  columnName : AttrName
  columnType : TypeSpelling
  ||| The type's pin (Check.Schema.Publication.domainPin): its definition's digest, so a type of one spelling and
  ||| another definition is another type.
  columnPin : Digest

public export
Eq PublishedColumn where
  a == b = a.columnName == b.columnName && a.columnType == b.columnType && a.columnPin == b.columnPin

||| A heading's columns as published, in its order, each type spelled and pinned by its installation's.
public export
publishedColumns : RosterSpell r -> (ScalarTy r -> Digest) -> Heading r -> List PublishedColumn
publishedColumns sp pin h = map (\a => MkPublishedColumn a.attributeName (spellIn sp a.attributeTy) (pin a.attributeTy)) h.attributes

||| A published relation's shape: its qualified name, its columns in order, and its keys as column positions, the
||| primary key first.
public export
record PublishedRef where
  constructor MkPublishedRef
  refName : QualName
  refColumns : List PublishedColumn
  refKeys : NonEmpty (NonEmpty Nat)

||| A checked projection offered to one consumer principal. The digest identifies the definition and its policy.
public export
data PublishedRelation : Type where
  Publish : (recipient : RootName) -> (principal : UserName) -> (definition : Digest) -> PublishedRef -> PublishedRelation

public export
record ReadDependency where
  constructor Reads
  publisher : RootName
  required : PublishedRelation

||| A position of a heading as a position of its published columns (one column per attribute, in order).
public export
columnAt : (sp : RosterSpell r) -> (pin : ScalarTy r -> Digest) -> (h : Heading r) -> Fin (length h.attributes)
        -> Fin (length (publishedColumns sp pin h))
columnAt sp pin h i = rewrite lengthMap {f = \a => MkPublishedColumn a.attributeName (spellIn sp a.attributeTy) (pin a.attributeTy)} h.attributes in i
