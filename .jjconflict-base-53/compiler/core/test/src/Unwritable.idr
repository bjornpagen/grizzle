||| Bugs grizzle has had, each written as the program that caused it and asserted not to type-check (a `failing`
||| block holds only where its body is refused, with the error named), beside its control: the same program without
||| the bug, which type-checks. The representation leaves no way to write them again.
module Unwritable

import Grizzle.Types

%default total

-- Controls: PostgreSQL's widest numeric typmod and pgvector's widest vector.
widestNumeric : NumericPrecision
widestNumeric = NumericFixed 1000 (-1000) Refl

widestVector : ScalarTy
widestVector = TyVector 16000 Refl

-- bug B16 (control widestNumeric): numeric(0, 0) was a type (N-SWEEP s01 #5); numeric(4294967297, 0) was cast into
-- Bits32 and admitted as numeric(1, 0): a typmod is minted only with its proof of numeric_typmod_in's bounds.
failing "Mismatch between: True and False"
  zeroPrecision : NumericPrecision
  zeroPrecision = NumericFixed 0 0 Refl

-- bug B16 (control widestNumeric): a precision past 1000.
failing "Mismatch between: True and False"
  precisionBeyond : NumericPrecision
  precisionBeyond = NumericFixed 1001 0 Refl

-- bug B16 (control widestNumeric): a scale past 1000.
failing "Mismatch between: True and False"
  scaleBeyond : NumericPrecision
  scaleBeyond = NumericFixed 5 1001 Refl

-- bug B16 (control widestVector): vector(0) was a type (N-SWEEP s01 #5).
failing "Mismatch between: True and False"
  noDimensions : ScalarTy
  noDimensions = TyVector 0 Refl

-- bug B16 (control widestVector): dimensions past pgvector's 16000.
failing "Mismatch between: True and False"
  pastPgvector : ScalarTy
  pastPgvector = TyVector 16001 Refl
