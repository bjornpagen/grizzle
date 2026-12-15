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

||| Two spellings are one type exactly when their canonical texts are one: spellingText is injective (TypeSpelling's
||| spellingRoundTrip and spellingCanonical), so this equality covers every constructor, a new one included.
public export
Eq TypeSpelling where
  a == b = spellingText a == spellingText b

||| A published column: its name, its type as its own installation spells it (for messages: a named type's spelling
||| names the layer that lists it there), and its type's pin.
public export
record PublishedColumn where
  constructor MkPublishedColumn
  columnName : AttrName
  columnType : TypeSpelling
  ||| The type's pin (Check.Schema.Publication.domainPin): its definition's digest, so a type of one spelling and
  ||| another definition is another type. It is the type's whole identity across installations: a built-in type's pin
  ||| is its spelling, a declared domain's its definition, never the layer each installation lists it in.
  columnPin : Digest

||| Two published columns are one column across installations when their names and their types' pins agree: the
||| spelling is each installation's own (the publisher's refinement `Pub.DocumentTime` is the importer's
||| `Con.DocumentTime`), so it is no part of the column's identity.
public export
Eq PublishedColumn where
  a == b = a.columnName == b.columnName && a.columnPin == b.columnPin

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
  Publish : (recipient : RootName) -> (principal : IdentName) -> (definition : Digest) -> PublishedRef -> PublishedRelation

||| What one consumer principal reads of a publication: the projection it reads (the publication's name, the columns it
||| reads at their pins, the keys it binds) and nothing else. The publication's definition digest is no part of it: a
||| publisher change that leaves this projection as it was changes no read, so the reader's views, grants and
||| statements stand (a pinned import still states the whole definition it was released against, Check.Published).
public export
data PublishedRead : Type where
  ReadOf : (recipient : RootName) -> (principal : IdentName) -> PublishedRef -> PublishedRead

public export
record ReadDependency where
  constructor Reads
  publisher : RootName
  required : PublishedRead

||| The read of everything an offer offers: its recipient's principal reading its whole projection.
public export
wholeRead : PublishedRelation -> PublishedRead
wholeRead (Publish r u _ ref) = ReadOf r u ref

||| A position of a heading as a position of its published columns (one column per attribute, in order).
public export
columnAt : (sp : RosterSpell r) -> (pin : ScalarTy r -> Digest) -> (h : Heading r) -> Fin (length h.attributes)
        -> Fin (length (publishedColumns sp pin h))
columnAt sp pin h i = rewrite lengthMap {f = \a => MkPublishedColumn a.attributeName (spellIn sp a.attributeTy) (pin a.attributeTy)} h.attributes in i
