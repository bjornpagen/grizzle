||| Direct tests of the Idris EDSL expression literal builders (`Grizzle.Edsl.Expr.decimalValue`), exercising every
||| branch: valid decimals, decimals at PostgreSQL 19's exact integer and fraction digit bounds, decimals one digit
||| past either bound (refused GZ0102 with `NumericDigitsPastLimit`), and malformed decimal text (refused GZ0102 with
||| `NotADecimal`). Exits 1 on any failure.
module EdslExprTest

import Data.List
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Expr
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Types

%default total

at : DeclPath
at = MkDeclPath DeclQuery (MkQualName (MkSchemaName "Test") (MkUserName "test" Refl))

isDoneDecimal : String -> Outcome ValueDesc -> Bool
isDoneDecimal expected (Done (ValueDecimal d)) = d.text == expected
isDoneDecimal _ _ = False

isPastIntLimit : Bits32 -> Outcome ValueDesc -> Bool
isPastIntLimit n (Refused (MkNonEmpty (MkRefusal _ (InvalidLiteral LiteralNumeric (NumericDigitsPastLimit NumericIntegerDigits actual _))) [])) =
  actual == n
isPastIntLimit _ _ = False

isPastFracLimit : Bits32 -> Outcome ValueDesc -> Bool
isPastFracLimit n (Refused (MkNonEmpty (MkRefusal _ (InvalidLiteral LiteralNumeric (NumericDigitsPastLimit NumericFractionDigits actual _))) [])) =
  actual == n
isPastFracLimit _ _ = False

isNotADecimal : String -> Outcome ValueDesc -> Bool
isNotADecimal s (Refused (MkNonEmpty (MkRefusal _ (InvalidLiteral LiteralNumeric (NotADecimal got))) [])) =
  got == s
isNotADecimal _ _ = False

checkCase : (String, Bool) -> IO Bool
checkCase (label, True) = do
  putStrLn ("ok   " ++ label)
  pure True
checkCase (label, False) = do
  putStrLn ("FAIL " ++ label)
  pure False

main : IO ()
main = do
  let atMaxInt = "1" ++ pack (replicate (cast (pgNumericMaxIntegerDigits - 1)) '0') ++ ".0"
      pastMaxInt = "1" ++ pack (replicate (cast pgNumericMaxIntegerDigits) '0') ++ ".0"
      atMaxFrac = "0." ++ pack (replicate (cast pgNumericMaxFractionDigits) '0')
      pastMaxFrac = "0." ++ pack (replicate (cast (pgNumericMaxFractionDigits + 1)) '0')
      cases : List (String, Bool)
      cases =
        [ ( "decimalValue accepts canonical decimal text"
          , isDoneDecimal "12.50" (literalDesc at (decimalValue "12.50")) )
        , ( "decimalValue accepts 131072 integer digits (at PG19 limit)"
          , isDoneDecimal atMaxInt (literalDesc at (decimalValue atMaxInt)) )
        , ( "decimalValue accepts 16383 fraction digits (at PG19 limit)"
          , isDoneDecimal atMaxFrac (literalDesc at (decimalValue atMaxFrac)) )
        , ( "decimalValue refuses 131073 integer digits with GZ0102 NumericDigitsPastLimit"
          , isPastIntLimit (pgNumericMaxIntegerDigits + 1) (literalDesc at (decimalValue pastMaxInt)) )
        , ( "decimalValue refuses 16384 fraction digits with GZ0102 NumericDigitsPastLimit"
          , isPastFracLimit (pgNumericMaxFractionDigits + 1) (literalDesc at (decimalValue pastMaxFrac)) )
        , ( "decimalValue refuses non-decimal text with GZ0102 NotADecimal"
          , isNotADecimal "1e5" (literalDesc at (decimalValue "1e5")) )
        ]
  results <- traverse checkCase cases
  if all id results then exitSuccess else exitFailure
