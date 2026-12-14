||| Lane C-EMIT: what Emit.Codecs prints for a parameter, proved at compile time over the expression AST (writeParam and
||| its helpers are public, so these reduce; a change to what they print fails the build).
module CodecsTest

import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Runtime
import Data.Vect
import Grizzle.Program
import Grizzle.Base.Collections

%default total

||| A text the compiler did not prove NFC checks NFC and its byte bound (`c.text`).
0 textChecksNfcAndBound :
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc)) (local PValue) (Static ["x"])
    = EKit {k = EncodeKit} MText [local PValue, EInteger 64, EArray [EString "x"]]
textChecksNfcAndBound = Refl

||| Bytes as a parameter go binary (`c.bytea`), inside a literal as their `\x` text (`c.byteaText`).
0 byteaBySite :
  ( writeParam AsParam (Bytea 32 ContentOpaque) (local PValue) (Static ["b"])
      = EKit {k = EncodeKit} MBytea [local PValue, EInteger 32, EString "opaque", EArray [EString "b"]]
  , writeParam InLiteral (Bytea 32 ContentUtf8) (local PValue) (Static ["b"])
      = EKit MByteaText [local PValue, EInteger 32, EString "utf8", EArray [EString "b"]] )
byteaBySite = (Refl, Refl)

||| A numeric(p,s) checks its column's typmod, precision and scale before the path (`c.numeric(v, 5, 2, path)`), so a
||| value past them is refused at the call rather than rounded by PostgreSQL's cast; inside a literal too.
0 numericChecksTypmod :
  ( writeParam AsParam (Scalar (WNumeric (NumericFixed 5 2 Refl))) (local PValue) (Static ["n"])
      = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger 2, EArray [EString "n"]]
  , writeParam InLiteral (Scalar (WNumeric (NumericFixed 5 2 Refl))) (local PValue) (Static ["n"])
      = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger 2, EArray [EString "n"]] )
numericChecksTypmod = (Refl, Refl)

||| A negative scale (PostgreSQL 19's numeric(5,-2), rounding to hundreds) is printed as itself.
0 numericNegativeScale :
  writeParam AsParam (Scalar (WNumeric (NumericFixed 5 (-2) Refl))) (local PValue) (Static ["n"])
    = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger (-2), EArray [EString "n"]]
numericNegativeScale = Refl

||| A numeric of no typmod admits any finite decimal (`c.numericAny`).
0 numericAnyUnbounded :
  writeParam AsParam (Scalar (WNumeric NumericAny)) (local PValue) (Static ["n"])
    = EKit (MScalar TagNumeric (EveryScalar EncodeNotCopy)) [local PValue, EArray [EString "n"]]
numericAnyUnbounded = Refl

-- A login's claims are its roles', one per role in the roles' order (Emit.Codecs' LoginSpec), so claims are never looked
-- up by a role's name and silently missed: claims for a role the login lacks do not type-check.
failing "Can't solve constraint between: S (length (l .roles)) and length (l .roles)"
  claimsForAnExtraRole : (l : Login) -> Vect (length l.roles) (TotalMap PropKey Claim) -> LoginSpec
  claimsForAnExtraRole l cs = MkLoginSpec l (emptyMap :: cs)

-- Its control: claims for exactly the login's roles type-check.
claimsForEachRole : (l : Login) -> Vect (length l.roles) (TotalMap PropKey Claim) -> LoginSpec
claimsForEachRole l cs = MkLoginSpec l cs
