||| The bug classes Grizzle.Refusal and Grizzle.Ice close, each written as the buggy program and asserted not to
||| type-check, beside its control: the same program without the bug, which type-checks.
module RefusalTest

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal

%default total

-- Control: the code table's own code for NothingGiven reads back as NothingGiven.
0 ownCode : codeOwner (value (tagCode TagNothingGiven)) = OwnedBy TagNothingGiven
ownCode = Refl

-- bug B31 (control ownCode): two refusal kinds on one code. A table giving NothingGiven NotImplemented's code fails
-- codesDistinct's proof, since the code reads back as its first owner.
failing "Mismatch between: TagNothingGiven and TagNotImplemented"
  sharedCode : RefusalTag -> CodeNumber
  sharedCode TagNothingGiven = MkBelow32 90 Refl
  sharedCode t = tagCode t

  0 sharedDistinct : codeOwner (value (sharedCode TagNothingGiven)) = OwnedBy TagNothingGiven
  sharedDistinct = Refl

-- Control: a gather of one refusal.
oneRefusal : Refusal -> Gathered
oneRefusal r = GatheredRefusals (MkNonEmpty r [])

-- bug B23 (control oneRefusal): a refused gather of no refusal, which closed to neither a refusal nor its continuation.
failing "NonEmpty Refusal"
  noRefusal : Gathered
  noRefusal = GatheredRefusals []

-- Control: a gather of one internal error.
oneIce : Ice -> Gathered
oneIce i = GatheredIce i

-- bug B23 (control oneIce): a gather holding two internal errors, the second dropped at close: no arm holds two.
failing "Mismatch between: Gathered and Ice -> Gathered"
  twoIces : Ice -> Ice -> Gathered
  twoIces i j = GatheredIce i j

-- Control: an internal error of a pass and a closed fault.
typedIce : Ice
typedIce = MkIce InCheckCatalogue (Missed (LookupKind DeclRelation))

-- bug B31 (control typedIce): an internal error told in prose: an Ice holds no text.
failing "Can't find an implementation for FromString Fault"
  prose : Ice
  prose = MkIce InCheckCatalogue "a relation the catalogue lacks"

-- Control: a code outside the command line's band.
0 engineBand : outsideCli 1101 = True
engineBand = Refl

-- bug B31 (control engineBand): an engine refusal on a command-line code (GZ0901 meant both a missing configuration
-- file and a read of another installation's private relation): the band check refuses it.
failing "Mismatch between: True and False"
  0 cliBand : outsideCli 901 = True
  cliBand = Refl
