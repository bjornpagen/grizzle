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
import Grizzle.Refusal
import Grizzle.Base.Collections

%default total

||| A text the compiler did not prove NFC checks NFC and its byte bound (`c.text`).
0 textChecksNfcAndBound :
  writeParam AsParam (Text (MkTextFacts 64 CheckNfc PlainText)) (local PValue) (Static ["x"])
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

||| Digests emit the branded runtime type `R.Sha256` (docs/generated-module.md), distinct from raw `bytea` (`Uint8Array`).
0 sha256TypeDistinctFromBytea :
  ( wireType (Scalar WSha256) = TRun TySha256 []
  , wireType (Bytea 32 ContentOpaque) = TBytes )
sha256TypeDistinctFromBytea = (Refl, Refl)

||| A pgvector `vector(dimensions)` emits `R.VectorInput` and checks dimensions on every kit (`c.vector`), upgrading to
||| `c.vectorNonZero` where `NonZeroVectors` holds (`cosineDistance` operands).
0 vectorTypeAndTag :
  ( wireType (Vector 1536 Refl AnyVector) = TRun TyVectorInput []
  , outputWireType (Vector 1536 Refl AnyVector) = TArray TNumber
  , readTagOf (VectorOf 1536 Refl AnyVector) = ReadVector )
vectorTypeAndTag = (Refl, Refl, Refl)

0 vectorWriteParam :
  ( writeParam AsParam (Vector 1536 Refl AnyVector) (local PValue) (Static ["e"])
      = EKit {k = EncodeKit} MVector [local PValue, EInteger 1536, EArray [EString "e"]]
  , writeParam InLiteral (Vector 1536 Refl AnyVector) (local PValue) (Static ["e"])
      = EKit {k = EncodeKit} MVector [local PValue, EInteger 1536, EArray [EString "e"]] )
vectorWriteParam = (Refl, Refl)

0 vectorNonZeroParam :
  writeParam AsParam (Vector 1536 Refl NonZeroVector) (local PValue) (Static ["q"])
    = EKit {k = EncodeKit} MVectorNonZero [local PValue, EInteger 1536, EArray [EString "q"]]
vectorNonZeroParam = Refl

0 vectorCopyScalar :
  ( copyScalar (VectorOf 1536 Refl AnyVector) (local PValue) (Static ["e"])
      = Done (EKit {k = CopyKit} MVector [local PValue, EInteger 1536, EArray [EString "e"]])
  , copyScalar (VectorOf 1536 Refl NonZeroVector) (local PValue) (Static ["e"])
      = Done (EKit {k = CopyKit} MVectorNonZero [local PValue, EInteger 1536, EArray [EString "e"]]) )
vectorCopyScalar = (Refl, Refl)

0 vectorCopyScalarAtArm :
  (dom : DomainRef) ->
  ( copyScalarAt InArmArray (VectorOf 1536 Refl AnyVector) (local PValue) (Static ["e"])
      = Done (EKit MVectorText [local PValue, EInteger 1536, EArray [EString "e"]])
  , copyScalarAt InArmArray (VectorOf 1536 Refl NonZeroVector) (local PValue) (Static ["e"])
      = Done (EKit MVectorNonZeroText [local PValue, EInteger 1536, EArray [EString "e"]])
  , copyScalarAt InArmArray (DomainOf dom (VectorOf 4 Refl NonZeroVector)) (local PValue) (Static ["e"])
      = Done (EKit MVectorNonZeroText [local PValue, EInteger 4, EArray [EString "e"]]) )
vectorCopyScalarAtArm _ = (Refl, Refl, Refl)

0 vectorJsonCheck :
  ( writeScalar JsonKit JsonNotCopy (VectorOf 1536 Refl AnyVector) (local PValue) (Static ["e"])
      = EKit {k = JsonKit} MVector [local PValue, EInteger 1536, EArray [EString "e"]]
  , writeScalar JsonKit JsonNotCopy (VectorOf 1536 Refl NonZeroVector) (local PValue) (Static ["q"])
      = EKit {k = JsonKit} MVectorNonZero [local PValue, EInteger 1536, EArray [EString "q"]] )
vectorJsonCheck = (Refl, Refl)

-- A login's claims are its roles', one per role in the roles' order (Emit.Codecs' LoginSpec), so claims are never looked
-- up by a role's name and silently missed: claims for a role the login lacks do not type-check.
failing "Can't solve constraint between: S (length (l .roles)) and length (l .roles)"
  claimsForAnExtraRole : (l : Login) -> Vect (length l.roles) RoleClaimSet -> Vect (length l.roles) RoleAdmission -> LoginSpec
  claimsForAnExtraRole l cs as = MkLoginSpec l (ProductRole emptyMap :: cs) as

-- Its control: claims for exactly the login's roles type-check.
claimsForEachRole : (l : Login) -> Vect (length l.roles) RoleClaimSet -> Vect (length l.roles) RoleAdmission -> LoginSpec
claimsForEachRole l cs as = MkLoginSpec l cs as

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
