||| The bug classes Grizzle.Refusal closes, each written as the buggy program and asserted not to type-check.
module RefusalTest

import Grizzle.Base.Prelude
import Grizzle.Refusal

%default total

-- Two refusal kinds on one code: a code table giving NothingGiven NotImplemented's code fails codesDistinct's proof,
-- since the code reads back as its first owner.
failing "Mismatch between: TagNothingGiven and TagNotImplemented"
  sharedCode : RefusalTag -> CodeNumber
  sharedCode TagNothingGiven = MkBelow32 90 Refl
  sharedCode t = tagCode t

  0 sharedDistinct : (t : RefusalTag) -> codeOwner (value (sharedCode t)) = OwnedBy t
  sharedDistinct TagNothingGiven = Refl
  sharedDistinct _ = ?rest

-- A gather of refusals holding none: the refused arm takes a non-empty list.
failing "NonEmpty Refusal"
  noRefusal : Gathered
  noRefusal = GatheredRefusals []

-- A gather holding two internal errors, or an internal error beside refusals: no arm holds either.
failing "Mismatch between: Gathered and Ice -> Gathered"
  twoIces : Ice -> Ice -> Gathered
  twoIces i j = GatheredIce i j
