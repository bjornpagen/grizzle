||| Grizzle.Scalar.Send: a value's binary form, the one function every digest and every lock key of a value reads
||| (Scalar.Sql's framedSha256 and shard, Lower.Locks' key terms). A form is the type's binary send output, which
||| depends on no session setting and is injective on values (equal values, equal bytes), so a digest over it is truly
||| IMMUTABLE: text is its UTF-8 bytes (through the installed IMMUTABLE utf8_bytes helper: `textsend` follows the
||| session's client_encoding and `convert_to` is STABLE), an integer its big-endian two's complement, a timestamp its
||| microseconds since 2000-01-01 UTC, a date its days since then, numeric through trim_scale (so 1.0 and 1.00, which
||| `=` equates, frame alike), an enumeration its stable code, bytes and a sha256 themselves. Only these types are
||| SendTy's members: float4 and float8 are not (`float8send` tells -0 from +0, which `=` equates), nor are money,
||| inet, cidr, ranges, vectors, searches, sums, sets and refinements (a refinement is framed at its base). A digest's
||| argument types are SendTys, so a digest over any other type cannot be written: `sendTyOf` is the one admission.
module Grizzle.Scalar.Send

import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Sql.Ast

%default total

||| A type with a binary form: the types a digest or a lock key frames.
public export
data SendTy : (0 r : Roster) -> Type where
  SendBool, SendInt2, SendInt4, SendInt8, SendNatural, SendText, SendBytea, SendSha256, SendUuid, SendDate, SendTimestamp : SendTy r
  SendNumeric : NumericPrecision -> SendTy r
  SendEnum : Slot r KEnum -> SendTy r

||| A send type as the scalar type it is.
export
sendScalar : SendTy r -> ScalarTy r
sendScalar SendBool = TyBool
sendScalar SendInt2 = TyInt2
sendScalar SendInt4 = TyInt4
sendScalar SendInt8 = TyInt8
sendScalar SendNatural = TyNatural
sendScalar (SendNumeric p) = TyNumeric p
sendScalar SendText = TyText
sendScalar SendBytea = TyBytea
sendScalar SendSha256 = TySha256
sendScalar SendUuid = TyUuid
sendScalar SendDate = TyDate
sendScalar SendTimestamp = TyTimestamp
sendScalar (SendEnum d) = TyEnum d

||| A scalar type's binary form's type, or none: the one admission of a type to a digest or a lock key.
export
sendTyOf : ScalarTy r -> Lookup (SendTy r)
sendTyOf ty = case ty of
  TyBool => Found SendBool
  TyInt2 => Found SendInt2
  TyInt4 => Found SendInt4
  TyInt8 => Found SendInt8
  TyNatural => Found SendNatural
  TyNumeric p => Found (SendNumeric p)
  TyText => Found SendText
  TyBytea => Found SendBytea
  TySha256 => Found SendSha256
  TyUuid => Found SendUuid
  TyDate => Found SendDate
  TyTimestamp => Found SendTimestamp
  TyEnum d => Found (SendEnum d)
  TyFloat4 => Missing
  TyFloat8 => Missing
  TyMoney => Missing
  TyInet => Missing
  TyCidr => Missing
  TyRange _ => Missing
  TyVector _ _ => Missing
  TySearch _ => Missing
  TyRefinement _ => Missing
  TySum _ => Missing
  TySet _ => Missing

||| Every type of a non-empty list as its send type, or none where one has no binary form.
export
sendTys : List (ScalarTy r) -> Lookup (List1 (SendTy r))
sendTys [] = Missing
sendTys (t :: ts) = case (sendTyOf t, rest ts) of
  (Found s, Found ss) => Found (s ::: ss)
  _ => Missing
  where
    rest : List (ScalarTy r) -> Lookup (List (SendTy r))
    rest [] = Found []
    rest (x :: xs) = case (sendTyOf x, rest xs) of
      (Found s, Found ss) => Found (s :: ss)
      _ => Missing

||| A form's bytes: an expression of them, or a text's UTF-8 bytes, which its caller renders through the installed
||| utf8_bytes helper (the internals schema's name is the caller's).
public export
data SendBytes : (ar : Nat) -> Type where
  Plain : SqlExpr ar NotNull -> SendBytes ar
  Utf8Of : SqlExpr ar NotNull -> SendBytes ar

cat : {0 ar : Nat} -> CatalogFn -> SqlExpr ar NotNull -> SqlExpr ar NotNull
cat f e = EFnCall (Catalog f) [e]

||| A value's binary form at its send type.
export
sendForm : {0 ar : Nat} -> SendTy r -> SqlExpr ar NotNull -> SendBytes ar
sendForm SendBool e = Plain (cat FnBoolSend e)
sendForm SendInt2 e = Plain (cat FnInt2Send e)
sendForm SendInt4 e = Plain (cat FnInt4Send e)
sendForm SendInt8 e = Plain (cat FnInt8Send e)
sendForm SendNatural e = Plain (cat FnInt8Send e)
sendForm (SendNumeric _) e = Plain (cat FnNumericSend (cat FnTrimScale e))
sendForm SendText e = Utf8Of e
sendForm SendBytea e = Plain e
sendForm SendSha256 e = Plain e
sendForm SendUuid e = Plain (cat FnUuidSend e)
sendForm SendDate e = Plain (cat FnDateSend e)
sendForm SendTimestamp e = Plain (cat FnTimestamptzSend e)
sendForm (SendEnum _) e = Plain (cat FnInt2Send (ECast e (TyBuiltin TInt2)))
