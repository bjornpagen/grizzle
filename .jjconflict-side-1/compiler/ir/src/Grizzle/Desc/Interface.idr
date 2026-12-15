||| What one installation publishes to another: a checked projection offered to one recipient installation's
||| principal, and a reader's dependency on one. The one type both sides read (Check.Published on the reader's side,
||| Migrate.Installation and Migrate.Published on the publisher's and the plan's).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
module Grizzle.Desc.Interface

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Logical.Rel

%default total

||| A checked projection offered to one consumer principal. The digest identifies the definition and its policy.
||| RelRef carries the qualified heading and all ordered keys, primary key first.
public export
data PublishedRelation : Type where
  Publish : {0 h : Heading} -> (recipient : RootName) -> (principal : UserName) -> (definition : Digest)
         -> RelRef h -> PublishedRelation

||| A read may project away the primary key. Only an equality lookup relies on a particular unique key.
||| Positions are in the reader's canonical heading.
public export
record ReadProjection where
  constructor Requires
  recipient : RootName
  principal : UserName
  definition : Digest
  heading : Heading
  primary : Lookup (NonEmpty Nat)
  otherKeys : List (NonEmpty Nat)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A published column: its name and its type as the boundary spells it.
=======
||| A published column: its name, its type as its own installation spells it (for messages: a named type's spelling
||| names the layer that lists it there), and its type's pin.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A published column: its name, its type as its own installation spells it (for messages: a named type's spelling
||| names the layer that lists it there), and its type's pin.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A published column: its name, its type as its own installation spells it (for messages: a named type's spelling
||| names the layer that lists it there), and its type's pin.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record PublishedColumn where
  constructor MkPublishedColumn
  columnName : AttrName
  columnType : TypeSpelling
  ||| The type's pin (Check.Schema.Publication.domainPin): its definition's digest, so a type of one spelling and
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| another definition is another type.
  columnPin : Digest

public export
Eq PublishedColumn where
  a == b = a.columnName == b.columnName && a.columnType == b.columnType && a.columnPin == b.columnPin
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| another definition is another type. It is the type's whole identity across installations: a built-in type's pin
  ||| is its spelling, a declared domain's its definition, never the layer each installation lists it in.
  columnPin : Digest

||| Two published columns are one column across installations when their names and their types' pins agree: the
||| spelling is each installation's own (the publisher's refinement `Pub.DocumentTime` is the importer's
||| `Con.DocumentTime`), so it is no part of the column's identity.
public export
Eq PublishedColumn where
  a == b = a.columnName == b.columnName && a.columnPin == b.columnPin
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
record ReadDependency where
  constructor Reads
  publisher : RootName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  required : ReadProjection

||| A consumer of the entire published interface relies on its complete heading and keys.
export
readAll : RootName -> PublishedRelation -> ReadDependency
readAll p (Publish r who d (MkRelRef _ h (MkNonEmpty k ks))) =
  Reads p (Requires r who d h (Found k) ks)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  required : PublishedRelation

||| A position of a heading as a position of its published columns (one column per attribute, in order).
public export
columnAt : (sp : RosterSpell r) -> (pin : ScalarTy r -> Digest) -> (h : Heading r) -> Fin (length h.attributes)
        -> Fin (length (publishedColumns sp pin h))
columnAt sp pin h i = rewrite lengthMap {f = \a => MkPublishedColumn a.attributeName (spellIn sp a.attributeTy) (pin a.attributeTy)} h.attributes in i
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
