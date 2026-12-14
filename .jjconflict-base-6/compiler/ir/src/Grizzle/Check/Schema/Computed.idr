||| A computed attribute (a function of its tuple's own attributes). Owner N-COMPUTED.
|||
||| Contract with Check.Schema: `checkComputed` is called for every base attribute written as computed, `at` its
||| `writing` node, with its relation's attributes; an Accepted ComputedAttribute is stored in the checked schema
||| (Check.Schema.computedAttributes, by relation and attribute), and Check.Schema answers `computedInputs` and
||| `digestSources` for it by `inputsOf` and `digestOf` here.
module Grizzle.Check.Schema.Computed

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| Whether a computed attribute is SHA-256 over injectively framed columns.
public export
data DigestSources : Type where
  Sha256Of : (cols : List String) -> DigestSources
  NotDigest : DigestSources

||| An admitted computed attribute: the attributes it reads and its expression.
public export
record ComputedAttribute where
  constructor MkComputedAttribute
  inputs : List String
  expr : ExprDesc

||| The attributes a computed attribute reads.
export
inputsOf : ComputedAttribute -> List String
inputsOf = (.inputs)

||| Whether the computed attribute is a framed SHA-256 digest of columns.
export
digestOf : ComputedAttribute -> DigestSources
digestOf _ = NotDigest

export
checkComputed : (relation : QualName) -> (attribute : BaseAttributeDesc) -> (attributes : NonEmpty BaseAttributeDesc)
             -> (at : JsonPath) -> ExprDesc -> Verdict ComputedAttribute
checkComputed _ _ _ at _ = declinedAt at (NotImplemented "a computed attribute")
