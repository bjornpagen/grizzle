||| A rule that aggregates reads each query it binds as a set (Logical.Rel's SetRel, bound by mkSetLet): its proof is
||| the bound relation's form, so a bag (a region keeping one row per binding, its duplicates counted apart) is no
||| SetRel and never reaches the aggregate.
module SetLetUnwritable

import Grizzle.UserName.Literal
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

hN : Heading r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
hN = MkHeading [MkAttribute (Authored (identLit (userNameLit "n"))) TyInt8] Refl

refN : RelRef {r} SetLetUnwritable.hN
refN = MkRelRef (MkQualName (MkSchemaName "S") (userNameLit "Days")) hN (MkNonEmpty (MkNonEmpty 0 []) []) []
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
hN = MkHeading [MkAttribute (Authored (userNameLit "n")) TyInt8] Refl

refN : RelRef {r} SetLetUnwritable.hN
refN = MkRelRef (MkQualName (MkSchemaName "S") "Days") hN (MkNonEmpty (MkNonEmpty 0 []) []) []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

nOf : Proj {r} [SetLetUnwritable.hN] (attributes SetLetUnwritable.hN)
nOf = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) ProjNil

-- The control: the region's rows as a set.
daysAsSet : SetRel {r} [] [] SetLetUnwritable.hN
daysAsSet = MkSetRel (mkJoin hN (AtomsSnoc AtomsNil (AtomRel refN)) [] nOf SetHead) Refl

-- The same region as a bag.
failing "Mismatch between: SetHead and BagHead."
  daysAsBag : SetRel {r} [] [] SetLetUnwritable.hN
  daysAsBag = MkSetRel (mkJoin hN (AtomsSnoc AtomsNil (AtomRel refN)) [] nOf BagHead) Refl
