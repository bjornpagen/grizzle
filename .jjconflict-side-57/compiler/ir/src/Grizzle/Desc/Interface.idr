||| What one installation publishes to another: a checked projection offered to one recipient installation's
||| principal, and a reader's dependency on one. The one type both sides read (Check.Published on the reader's side,
||| Migrate.Installation and Migrate.Published on the publisher's and the plan's).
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

public export
record ReadDependency where
  constructor Reads
  publisher : RootName
  required : ReadProjection

||| A consumer of the entire published interface relies on its complete heading and keys.
export
readAll : RootName -> PublishedRelation -> ReadDependency
readAll p (Publish r who d (MkRelRef _ h (MkNonEmpty k ks))) =
  Reads p (Requires r who d h (Found k) ks)
