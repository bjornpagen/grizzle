||| What one installation publishes to another: a checked projection offered to one recipient installation's
||| principal, and a reader's dependency on one. The one type both sides read (Check.Published on the reader's side,
||| Migrate.Installation and Migrate.Published on the publisher's and the plan's).
module Grizzle.Desc.Interface

import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Logical.Rel

%default total

||| A checked projection offered to one consumer principal. The digest identifies the definition and its policy.
||| RelRef carries the qualified heading and all ordered keys, primary key first.
public export
data PublishedRelation : (0 r : Roster) -> Type where
  Publish : {0 h : Heading r} -> (recipient : RootName) -> (principal : UserName) -> (definition : Digest)
         -> RelRef h -> PublishedRelation r

public export
record ReadDependency (0 r : Roster) where
  constructor Reads
  publisher : RootName
  required : PublishedRelation r
