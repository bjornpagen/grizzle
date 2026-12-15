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
authorsArm = ArmAuthored (userNameLit "bound") Refl

densArm : ArmTag ByDen
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
densArm = ArmInternal SeatTaken
=======
densArm = ArmInternal ResourceBusy
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
densArm = ArmInternal ResourceBusy
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
densArm = ArmInternal ResourceBusy
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- An author's arm taking `committed`, the tag of a call that states no arm.
failing "Mismatch between: False and True."
  authorsCommitted : ArmTag ByAuthor
  authorsCommitted = ArmAuthored (userNameLit "committed") Refl

-- Den's arm in an author's program.
failing "Mismatch between: ByDen and ByAuthor."
  densInAuthors : ArmTag ByAuthor
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  densInAuthors = ArmInternal SeatTaken
=======
  densInAuthors = ArmInternal ResourceBusy
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  densInAuthors = ArmInternal ResourceBusy
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  densInAuthors = ArmInternal ResourceBusy
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- An author's name in den's program.
failing "Mismatch between: ByAuthor and ByDen."
  authorsInDens : ArmTag ByDen
  authorsInDens = ArmAuthored (userNameLit "bound") Refl

hN : Heading r
hN = MkHeading [MkAttribute (Authored (userNameLit "n")) TyInt8] Refl

refN : RelRef {r} ArmUnwritable.hN
refN = MkRelRef (MkQualName (MkSchemaName "S") "Days") hN (MkNonEmpty (MkNonEmpty 0 []) []) []

nOf : Proj {r} [ArmUnwritable.hN] (attributes ArmUnwritable.hN)
nOf = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) ProjNil

-- The control: a last arm of one constant row (no atom, no condition).
constantArm : OutcomeArm r ByAuthor
constantArm = MkOutcomeArm (ArmAuthored (userNameLit "unknown") Refl) (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil SetHead)

totalAnswer : WriteAnswer r ByAuthor
totalAnswer = AnswersArms [] ArmUnwritable.constantArm OneConstantRow

-- A last arm reading a stored relation's rows, which may be none, stated total.
failing "Mismatch between: AtomsNil and AtomsSnoc AtomsNil (AtomRel refN)."
  partialLast : WriteAnswer r ByAuthor
  partialLast = AnswersArms [] (MkOutcomeArm (ArmAuthored (userNameLit "unknown") Refl) ArmUnwritable.hN (mkJoin ArmUnwritable.hN (AtomsSnoc AtomsNil (AtomRel ArmUnwritable.refN)) [] ArmUnwritable.nOf SetHead)) OneConstantRow
