||| Lane C-EMIT: what Emit.Codecs prints for a parameter, proved at compile time over the expression AST (writeParam and
||| its helpers are public, so these reduce; a change to what they print fails the build).
module CodecsTest

import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Ast
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Ast
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Runtime
import Data.Vect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Program
import Grizzle.Base.Collections
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Program
import Grizzle.Base.Collections
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Program
import Grizzle.Base.Collections
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Program
import Grizzle.Base.Collections
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| A text the compiler did not prove NFC checks NFC and its byte bound (`c.text`).
0 textChecksNfcAndBound :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc)) (local "v") (Static ["x"])
    = EKit {k = EncodeKit} MText [local "v", EInteger 64, EArray [EString "x"]]
=======
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc PlainText)) (local PValue) (Static ["x"])
    = EKit {k = EncodeKit} MText [local PValue, EInteger 64, EArray [EString "x"]]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc PlainText)) (local PValue) (Static ["x"])
    = EKit {k = EncodeKit} MText [local PValue, EInteger 64, EArray [EString "x"]]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc PlainText)) (local PValue) (Static ["x"])
    = EKit {k = EncodeKit} MText [local PValue, EInteger 64, EArray [EString "x"]]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc PlainText)) (local PValue) (Static ["x"])
    = EKit {k = EncodeKit} MText [local PValue, EInteger 64, EArray [EString "x"]]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
textChecksNfcAndBound = Refl

||| Bytes as a parameter go binary (`c.bytea`), inside a literal as their `\x` text (`c.byteaText`).
0 byteaBySite :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ( writeParam AsParam (Bytea 32) (local "v") (Static ["b"]) = EKit {k = EncodeKit} MBytea [local "v", EInteger 32, EArray [EString "b"]]
  , writeParam InLiteral (Bytea 32) (local "v") (Static ["b"]) = EKit MByteaText [local "v", EInteger 32, EArray [EString "b"]] )
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ( writeParam AsParam (Bytea 32 ContentOpaque) (local PValue) (Static ["b"])
      = EKit {k = EncodeKit} MBytea [local PValue, EInteger 32, EString "opaque", EArray [EString "b"]]
  , writeParam InLiteral (Bytea 32 ContentUtf8) (local PValue) (Static ["b"])
      = EKit MByteaText [local PValue, EInteger 32, EString "utf8", EArray [EString "b"]] )
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
byteaBySite = (Refl, Refl)

||| A numeric(p,s) checks its column's typmod, precision and scale before the path (`c.numeric(v, 5, 2, path)`), so a
||| value past them is refused at the call rather than rounded by PostgreSQL's cast; inside a literal too.
0 numericChecksTypmod :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ( writeParam AsParam (Scalar (WNumeric (NumericFixed 5 2))) (local "v") (Static ["n"])
      = EKit {k = EncodeKit} MNumeric [local "v", EInteger 5, EInteger 2, EArray [EString "n"]]
  , writeParam InLiteral (Scalar (WNumeric (NumericFixed 5 2))) (local "v") (Static ["n"])
      = EKit {k = EncodeKit} MNumeric [local "v", EInteger 5, EInteger 2, EArray [EString "n"]] )
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ( writeParam AsParam (Scalar (WNumeric (NumericFixed 5 2 Refl))) (local PValue) (Static ["n"])
      = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger 2, EArray [EString "n"]]
  , writeParam InLiteral (Scalar (WNumeric (NumericFixed 5 2 Refl))) (local PValue) (Static ["n"])
      = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger 2, EArray [EString "n"]] )
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
numericChecksTypmod = (Refl, Refl)

||| A negative scale (PostgreSQL 19's numeric(5,-2), rounding to hundreds) is printed as itself.
0 numericNegativeScale :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  writeParam AsParam (Scalar (WNumeric (NumericFixed 5 (-2)))) (local "v") (Static ["n"])
    = EKit {k = EncodeKit} MNumeric [local "v", EInteger 5, EInteger (-2), EArray [EString "n"]]
=======
  writeParam AsParam (Scalar (WNumeric (NumericFixed 5 (-2) Refl))) (local PValue) (Static ["n"])
    = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger (-2), EArray [EString "n"]]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  writeParam AsParam (Scalar (WNumeric (NumericFixed 5 (-2) Refl))) (local PValue) (Static ["n"])
    = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger (-2), EArray [EString "n"]]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  writeParam AsParam (Scalar (WNumeric (NumericFixed 5 (-2) Refl))) (local PValue) (Static ["n"])
    = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger (-2), EArray [EString "n"]]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  writeParam AsParam (Scalar (WNumeric (NumericFixed 5 (-2) Refl))) (local PValue) (Static ["n"])
    = EKit {k = EncodeKit} MNumeric [local PValue, EInteger 5, EInteger (-2), EArray [EString "n"]]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
numericNegativeScale = Refl

||| A numeric of no typmod admits any finite decimal (`c.numericAny`).
0 numericAnyUnbounded :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  writeParam AsParam (Scalar (WNumeric NumericAny)) (local "v") (Static ["n"])
    = EKit (MScalar TagNumeric (EveryScalar EncodeNotCopy)) [local "v", EArray [EString "n"]]
numericAnyUnbounded = Refl
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  writeParam AsParam (Scalar (WNumeric NumericAny)) (local PValue) (Static ["n"])
    = EKit (MScalar TagNumeric (EveryScalar EncodeNotCopy)) [local PValue, EArray [EString "n"]]
numericAnyUnbounded = Refl

-- A login's claims are its roles', one per role in the roles' order (Emit.Codecs' LoginSpec), so claims are never looked
-- up by a role's name and silently missed: claims for a role the login lacks do not type-check.
failing "Can't solve constraint between: S (length (l .roles)) and length (l .roles)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  claimsForAnExtraRole : (l : Login) -> Vect (length l.roles) RoleClaimSet -> LoginSpec
  claimsForAnExtraRole l cs = MkLoginSpec l (ProductRole emptyMap :: cs)

-- Its control: claims for exactly the login's roles type-check.
claimsForEachRole : (l : Login) -> Vect (length l.roles) RoleClaimSet -> LoginSpec
claimsForEachRole l cs = MkLoginSpec l cs
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  claimsForAnExtraRole : (l : Login) -> Vect (length l.roles) RoleClaimSet -> Vect (length l.roles) RoleAdmission -> LoginSpec
  claimsForAnExtraRole l cs as = MkLoginSpec l (ProductRole emptyMap :: cs) as

-- Its control: claims for exactly the login's roles type-check.
claimsForEachRole : (l : Login) -> Vect (length l.roles) RoleClaimSet -> Vect (length l.roles) RoleAdmission -> LoginSpec
claimsForEachRole l cs as = MkLoginSpec l cs as
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Control: one role's claims type is one name.
oneClaims : derivedText (RoleClaims "a" "b_C") = derivedText (RoleClaims "a" "b_C")
oneClaims = Refl

-- bug B03 (control oneClaims): two (login, role) pairs printing one claims type, which `<Login>_<Role>Claims` did for
-- login a_B, role c and login a, role b_C (both A_B_CClaims); the derived spelling keeps every pair apart.
failing "Mismatch between: \"a$b_C$Claims\" and \"a_B$c$Claims\""
  pairsCollide : derivedText (RoleClaims "a_B" "c") = derivedText (RoleClaims "a" "b_C")
  pairsCollide = Refl

-- Control: one program's input type is one name.
oneInput : derivedText (ProgramType "foo" PartInput) = derivedText (ProgramType "foo" PartInput)
oneInput = Refl

-- bug B03 (control oneInput): two programs differing only in their first letter's case printing one input type, which
-- the capitalized spelling did (foo and Foo, both FooInput).
failing "Mismatch between: \"Foo$Input\" and \"foo$Input\""
  caseCollides : derivedText (ProgramType "foo" PartInput) = derivedText (ProgramType "Foo" PartInput)
  caseCollides = Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
