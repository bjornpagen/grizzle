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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
authorsArm = ArmAuthored (identNameLit "bound") Refl
=======
authorsArm = ArmAuthored (userNameLit "bound") Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
authorsArm = ArmAuthored (userNameLit "bound") Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

densArm : ArmTag ByDen
densArm = ArmInternal ResourceBusy

-- An author's arm taking `committed`, the tag of a call that states no arm.
failing "Mismatch between: False and True."
  authorsCommitted : ArmTag ByAuthor
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  authorsCommitted = ArmAuthored (identNameLit "committed") Refl
=======
  authorsCommitted = ArmAuthored (userNameLit "committed") Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  authorsCommitted = ArmAuthored (userNameLit "committed") Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Den's arm in an author's program.
failing "Mismatch between: ByDen and ByAuthor."
  densInAuthors : ArmTag ByAuthor
  densInAuthors = ArmInternal ResourceBusy

-- An author's name in den's program.
failing "Mismatch between: ByAuthor and ByDen."
  authorsInDens : ArmTag ByDen
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  authorsInDens = ArmAuthored (identNameLit "bound") Refl

hN : Heading r
hN = MkHeading [MkAttribute (Authored (identNameLit "n")) TyInt8] Refl

refN : RelRef {r} ArmUnwritable.hN
refN = MkRelRef (MkQualName (MkSchemaName "S") (userNameLit "Days")) hN (MkNonEmpty (MkNonEmpty 0 []) []) []
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  authorsInDens = ArmAuthored (userNameLit "bound") Refl

hN : Heading r
hN = MkHeading [MkAttribute (Authored (userNameLit "n")) TyInt8] Refl

refN : RelRef {r} ArmUnwritable.hN
refN = MkRelRef (MkQualName (MkSchemaName "S") "Days") hN (MkNonEmpty (MkNonEmpty 0 []) []) []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

nOf : Proj {r} [ArmUnwritable.hN] (attributes ArmUnwritable.hN)
nOf = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) ProjNil

-- The control: a last arm of one constant row (no atom, no condition).
constantArm : OutcomeArm r ByAuthor
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
constantArm = MkOutcomeArm (ArmAuthored (identNameLit "unknown") Refl) (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil SetHead)
=======
constantArm = MkOutcomeArm (ArmAuthored (userNameLit "unknown") Refl) (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil SetHead)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
constantArm = MkOutcomeArm (ArmAuthored (userNameLit "unknown") Refl) (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil SetHead)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

totalAnswer : WriteAnswer r ByAuthor
totalAnswer = AnswersArms [] ArmUnwritable.constantArm OneConstantRow

-- A last arm reading a stored relation's rows, which may be none, stated total.
failing "Mismatch between: AtomsNil and AtomsSnoc AtomsNil (AtomRel refN)."
  partialLast : WriteAnswer r ByAuthor
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  partialLast = AnswersArms [] (MkOutcomeArm (ArmAuthored (identNameLit "unknown") Refl) ArmUnwritable.hN (mkJoin ArmUnwritable.hN (AtomsSnoc AtomsNil (AtomRel ArmUnwritable.refN)) [] ArmUnwritable.nOf SetHead)) OneConstantRow
=======
  partialLast = AnswersArms [] (MkOutcomeArm (ArmAuthored (userNameLit "unknown") Refl) ArmUnwritable.hN (mkJoin ArmUnwritable.hN (AtomsSnoc AtomsNil (AtomRel ArmUnwritable.refN)) [] ArmUnwritable.nOf SetHead)) OneConstantRow
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  partialLast = AnswersArms [] (MkOutcomeArm (ArmAuthored (userNameLit "unknown") Refl) ArmUnwritable.hN (mkJoin ArmUnwritable.hN (AtomsSnoc AtomsNil (AtomRel ArmUnwritable.refN)) [] ArmUnwritable.nOf SetHead)) OneConstantRow
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
