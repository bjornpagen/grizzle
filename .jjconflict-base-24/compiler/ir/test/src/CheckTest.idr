||| The checker's decisions that are compile-time facts, held by Refl: a change that breaks one fails this package's
||| build, so the Idris gate refuses it.
module CheckTest

import Grizzle.Desc.Ast
import Grizzle.Check.Schema

%default total

-- A float's `=` holds -0 equal to 0: no key and no equality fact over one (lead ruling, NEON-COMPARE b2).
float8NotIdentity : equalityIsIdentity [] (TypeScalar ScalarFloat8) = False
float8NotIdentity = Refl

float4NotIdentity : equalityIsIdentity [] (TypeScalar ScalarFloat4) = False
float4NotIdentity = Refl

int4Identity : equalityIsIdentity [] (TypeScalar ScalarInt4) = True
int4Identity = Refl

-- A refinement type's equality is its base's (NEON-COMPARE b3): one over a float is no identity.
ScoreFloat : RefinementDesc
ScoreFloat = MkRefinement (MkName "Score" Refl) (TypeScalar ScalarFloat8) CheckNone

refinementUnwrapped : equalityIsIdentity [ScoreFloat] (TypeRefinement (MkName "Score" Refl)) = False
refinementUnwrapped = Refl
