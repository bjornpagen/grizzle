||| Lane C-EMIT: what Emit.Codecs prints for a parameter, proved at compile time over the expression AST (writeParam and
||| its helpers are public, so these reduce; a change to what they print fails the build).
module CodecsTest

import Grizzle.Types
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs

%default total

||| `c.<method>(args)`, as the kit's calls print.
kitCallOf : String -> List TsExpr -> TsExpr
kitCallOf m = ECall (EProp (EName (Local (tsIdent "c"))) m)

||| A text the compiler did not prove NFC checks NFC and its byte bound (`c.text`).
0 textChecksNfcAndBound :
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc)) (local "v") (Static ["x"])
    = kitCallOf "text" [local "v", EInteger 64, EArray [EString "x"]]
textChecksNfcAndBound = Refl

||| Bytes as a parameter go binary (`c.bytea`), inside a literal as their `\x` text (`c.byteaText`).
0 byteaBySite :
  ( writeParam AsParam (Bytea 32) (local "v") (Static ["b"]) = kitCallOf "bytea" [local "v", EInteger 32, EArray [EString "b"]]
  , writeParam InLiteral (Bytea 32) (local "v") (Static ["b"]) = kitCallOf "byteaText" [local "v", EInteger 32, EArray [EString "b"]] )
byteaBySite = (Refl, Refl)

||| A numeric(p,s) checks its column's typmod, precision and scale before the path (`c.numeric(v, 5, 2, path)`), so a
||| value past them is refused at the call rather than rounded by PostgreSQL's cast; inside a literal too.
0 numericChecksTypmod :
  ( writeParam AsParam (Scalar (WNumeric (NumericFixed 5 2))) (local "v") (Static ["n"])
      = kitCallOf "numeric" [local "v", EInteger 5, EInteger 2, EArray [EString "n"]]
  , writeParam InLiteral (Scalar (WNumeric (NumericFixed 5 2))) (local "v") (Static ["n"])
      = kitCallOf "numeric" [local "v", EInteger 5, EInteger 2, EArray [EString "n"]] )
numericChecksTypmod = (Refl, Refl)

||| A negative scale (PostgreSQL 19's numeric(5,-2), rounding to hundreds) is printed as itself.
0 numericNegativeScale :
  writeParam AsParam (Scalar (WNumeric (NumericFixed 5 (-2)))) (local "v") (Static ["n"])
    = kitCallOf "numeric" [local "v", EInteger 5, EInteger (-2), EArray [EString "n"]]
numericNegativeScale = Refl

||| A numeric of no typmod admits any finite decimal (`c.numericAny`).
0 numericAnyUnbounded :
  writeParam AsParam (Scalar (WNumeric NumericAny)) (local "v") (Static ["n"])
    = kitCallOf "numericAny" [local "v", EArray [EString "n"]]
numericAnyUnbounded = Refl
