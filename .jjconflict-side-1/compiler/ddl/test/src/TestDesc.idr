||| The description a test's snapshot or migration target was compiled from, where the test drafts from objects it
||| states itself: one empty layer, so two of a test's targets differ only in what the test varies.
module TestDesc

import Grizzle.Base.Prelude
import Grizzle.Desc.Ast

%default total

export
testDesc : SemanticDesc
testDesc =
  let layer = MkName "Test" Refl in
  MkSemanticDesc layer (MkNonEmpty (MkSchema layer [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []) [])
