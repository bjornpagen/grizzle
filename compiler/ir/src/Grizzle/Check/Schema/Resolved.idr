||| A constraint side as Check.Schema resolves it: its relation, its columns, and what its selection and overlap terms
||| admitted (Side, Temporal). Keys, Inclusion and SetWise read it.
module Grizzle.Check.Schema.Resolved

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Temporal
import Grizzle.Check.Schema.Predecessor

%default total

||| Which rows of its relation a side names: every one, or those its admitted selection picks.
public export
data SideRows = AllRows | SelectedRows Selection

||| A side's terms: attributes only, attributes with admitted overlap terms, or attributes with admitted predecessor
||| terms.
public export
data SideTerms = AttributesOnly | WithOverlap TemporalSide | WithPredecessor PredecessorSide

public export
record ResolvedSide where
  constructor MkResolvedSide
  relation : QualName
  desc : RelationDesc
  ||| The relation's place.
  relAt : At desc
  ||| The side as its constraint states it, and its place.
  side : SideDesc
  at : At side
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
