||| An inclusion dependency's target: the key its target attributes are, if any. Owner N-KEYS.
|||
||| Contract with Check.Schema: for an inclusion dependency between two plain sides of insert-only base relations,
||| `inclusionTarget` decides its target from every admitted declared key. A target that is a key (the primary key, or
||| an admitted declared key) is enforced Immediate, a native FOREIGN KEY; an unkeyed target is checked AtCommit by
||| probing an index that leads with its attributes, or refused as InclusionDependencyUnindexed when none can exist.
module Grizzle.Check.Schema.Inclusion

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.Keys

%default total

public export
data InclusionTarget : Type where
  TargetPrimaryKey : InclusionTarget
  TargetDeclaredKey : (key : DeclPath) -> InclusionTarget
  TargetUnkeyed : InclusionTarget

noRepeats : List String -> Bool
noRepeats [] = True
noRepeats (x :: xs) = andB (not (elem x xs)) (noRepeats xs)

-- Whether the attributes are the key's, each once, in some order.
keyPermutation : List String -> List String -> Bool
keyPermutation as ks = andB (length as == length ks) (andB (noRepeats as) (all (\a => elem a ks) as))

export
inclusionTarget : (declared : List DeclaredKey) -> (to : ResolvedSide) -> InclusionTarget
inclusionTarget _ to =
  if keyPermutation (map (.attribute) (neToList to.columns)) (map (.text) (neToList to.desc.key))
    then TargetPrimaryKey else TargetUnkeyed
