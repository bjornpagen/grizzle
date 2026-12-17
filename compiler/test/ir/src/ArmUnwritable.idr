||| An update program's arms are named by who wrote it (Logical.Arm's ArmTag, indexed by its Writer): a den arm in an
||| author's program, or an author's name in den's, is no term; and its last arm carries the proof that it yields a
||| row in every state (Logical.Write's YieldsOne), so a last arm over a stored relation's rows is no answer.
module ArmUnwritable

import Grizzle.UserName.Literal
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write

%default total

-- The controls: an author's arm in an author's program, den's in den's.
authorsArm : ArmTag ByAuthor
authorsArm = ArmAuthored (identLit (userNameLit "bound")) Refl

densArm : ArmTag ByDen
densArm = ArmInternal ResourceBusy

-- An author's arm taking `committed`, the tag of a call that states no arm.
failing "Mismatch between: False and True."
  authorsCommitted : ArmTag ByAuthor
  authorsCommitted = ArmAuthored (identLit (userNameLit "committed")) Refl

-- Den's arm in an author's program.
failing "Mismatch between: ByDen and ByAuthor."
  densInAuthors : ArmTag ByAuthor
  densInAuthors = ArmInternal ResourceBusy

-- An author's name in den's program.
failing "Mismatch between: ByAuthor and ByDen."
  authorsInDens : ArmTag ByDen
  authorsInDens = ArmAuthored (identLit (userNameLit "bound")) Refl

hN : Heading r
hN = MkHeading [MkAttribute (Authored (identLit (userNameLit "n"))) TyInt8] Refl

refN : RelRef {r} ArmUnwritable.hN
refN = MkRelRef (MkQualName (MkSchemaName "S") (userNameLit "Days")) hN (MkNonEmpty (MkNonEmpty 0 []) []) []

nOf : Proj {r} [ArmUnwritable.hN] (attributes ArmUnwritable.hN)
nOf = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) ProjNil

-- The control: a last arm of one constant row (no atom, no condition).
constantArm : OutcomeArm r ByAuthor
constantArm = MkOutcomeArm (ArmAuthored (identLit (userNameLit "unknown")) Refl) (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil SetHead)

totalAnswer : WriteAnswer r ByAuthor
totalAnswer = AnswersArms [] ArmUnwritable.constantArm OneConstantRow

-- A last arm reading a stored relation's rows, which may be none, stated total.
failing "Mismatch between: AtomsNil and AtomsSnoc AtomsNil (AtomRel refN)."
  partialLast : WriteAnswer r ByAuthor
  partialLast = AnswersArms [] (MkOutcomeArm (ArmAuthored (identLit (userNameLit "unknown")) Refl) ArmUnwritable.hN (mkJoin ArmUnwritable.hN (AtomsSnoc AtomsNil (AtomRel ArmUnwritable.refN)) [] ArmUnwritable.nOf SetHead)) OneConstantRow
