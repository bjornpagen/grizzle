||| A constraint side as Check.Schema resolves it: its relation, its columns, and what its selection and overlap terms
||| admitted (Side, Temporal). Keys, Inclusion and SetWise read it.
module Grizzle.Check.Schema.Resolved

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Temporal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Check.Schema.Predecessor
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Check.Schema.Predecessor
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Check.Schema.Predecessor
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Check.Schema.Predecessor
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| Which rows of its relation a side names: every one, or those its admitted selection picks.
public export
data SideRows = AllRows | SelectedRows Selection

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A side's terms: attributes only, or attributes with admitted overlap terms.
public export
data SideTerms = AttributesOnly | WithOverlap TemporalSide
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A side's terms: attributes only, attributes with admitted overlap terms, or attributes with admitted predecessor
||| terms.
public export
data SideTerms = AttributesOnly | WithOverlap TemporalSide | WithPredecessor PredecessorSide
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
record ResolvedSide where
  constructor MkResolvedSide
  relation : QualName
  desc : RelationDesc
  ||| The side's columns, in the side's order.
  columns : NonEmpty SideColumn
  rows : SideRows
  terms : SideTerms

||| A side that names every row of its relation by attributes alone: what a native FOREIGN KEY's side can be.
export
plainSide : ResolvedSide -> Bool
plainSide s = case (s.rows, s.terms) of
  (AllRows, AttributesOnly) => True
  _ => False
