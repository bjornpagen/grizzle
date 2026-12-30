||| Grizzle.Scalar.Send: a value's binary form, the one function every digest and every lock key of a value reads
||| (Scalar.Sql's framedSha256 and shard, Lower.Locks' key terms). A form is the type's binary send output, which
||| depends on no session setting and is injective on values (equal values, equal bytes), so a digest over it is truly
||| IMMUTABLE: text is its UTF-8 bytes (through the installed IMMUTABLE utf8_bytes helper: `textsend` follows the
||| session's client_encoding and `convert_to` is STABLE), an integer its big-endian two's complement, a timestamp its
||| microseconds since 2000-01-01 UTC, a date its days since then, a fixed-endpoint range (`int4`, `int8`, `date`,
||| `timestamp`, bare or refined) its two bound-inclusivity bytes (`boolsend(lower_inc(x)) || boolsend(upper_inc(x))`)
||| followed by its lower and upper endpoints' fixed-width send forms (every call IMMUTABLE, unlike polymorphic
||| `range_send` which PostgreSQL marks STABLE), numeric through trim_scale (so 1.0 and 1.00, which
||| `=` equates, frame alike), an enumeration its stable code, bytes and a sha256 themselves, inet and cidr their
||| `network_send` bytes (`[family, bits, is_cidr, nb, addr]`, IMMUTABLE and injective on equality), and a sum
||| (Logical.SumCell's cell) its tag's code, then each field of its one present arm framed at its base: its arms' fields
||| must all have forms. Only these types are SendTy's members: float4 and float8 are not (`float8send` tells -0 from +0,
||| which `=` equates), nor are money, numrange, vectors, searches, sets and refinements (a refinement is framed at its
||| base). A digest's
||| argument types are SendTys, so a digest over any other type cannot be written: `sendTyOf` is the one admission.
module Grizzle.Scalar.Send

import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Name

%default total

||| A type with a binary form: the types a digest or a lock key frames.
public export
data SendTy : (0 r : Roster) -> Type where
  SendBool, SendInt2, SendInt4, SendInt8, SendNatural, SendText, SendBytea, SendSha256, SendUuid, SendDate, SendTimestamp, SendInet, SendCidr : SendTy r
  SendNumeric : NumericPrecision -> SendTy r
  SendRange : RangeTy r -> SendTy r
  SendEnum : Slot r KEnum -> SendTy r
  SendSet : Slot r KEnum -> SendTy r
  ||| A sum: its arms with fields in its cell's order (each arm's handle and its fields' forms, field i at
  ||| `c_<i>` of its element), the fields at their base types as the arm's composite stores them.
  SendSum : Slot r KSum -> List (Name, List1 (SendTy r)) -> SendTy r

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
sendScalar SendInet = TyInet
sendScalar SendCidr = TyCidr
sendScalar (SendRange rt) = TyRange rt
sendScalar (SendEnum d) = TyEnum d
sendScalar (SendSet d) = TySet d
sendScalar (SendSum d _) = TySum d

||| A sum as its cell stores it (Logical.SumCell): its tags enumeration, and every arm in that enumeration's order, its
||| handle (a value of the tags enumeration) and its fields' types at their bases, as the arm's composite stores them.
public export
record SumShape (0 r : Roster) where
  constructor MkSumShape
  tags : Slot r KEnum
  arms : NonEmpty (Name, List (ScalarTy r))

||| The arms of a shape that hold fields, in the cell's order: each its handle and its fields' types.
export
fieldedArms : SumShape r -> List (Name, List1 (ScalarTy r))
fieldedArms s = concatMap one (neToList s.arms)
  where
    one : (Name, List (ScalarTy r)) -> List (Name, List1 (ScalarTy r))
    one (_, []) = []
    one (h, f :: fs) = [(h, f ::: fs)]

||| How each sum's cell lays its arms out (`shape`), each enumeration's handles (`handles`, its declared values), and
||| the number of sums, the longest chain of sums one nests in another's arm (the checker refuses a sum reaching
||| itself), which bounds the walk below.
public export
record SumLayout (0 r : Roster) where
  constructor MkSumLayout
  sums : Nat
  shape : Slot r KSum -> Lookup (SumShape r)
  handles : Slot r KEnum -> Lookup (NonEmpty Name)

||| A layout of no sum: what a typer over no catalogue reads (every sum unframed).
export
noSums : SumLayout r
noSums = MkSumLayout 0 (\_ => Missing) (\_ => Missing)

||| A scalar type's binary form's type, or none: the one admission of a type to a digest or a lock key. A sum has one
||| exactly where every field of every arm has one.
export
sendTyOf : SumLayout r -> ScalarTy r -> Lookup (SendTy r)
sendTyOf l = go l.sums
  where
    mutual
      go : Nat -> ScalarTy r -> Lookup (SendTy r)
      go depth ty = case ty of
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
        TySet d => Found (SendSet d)
        TySum d => case depth of
          Z => Missing
          S k => case l.shape d of
            Found s => mapLookup (SendSum d) (arms k (fieldedArms s))
            Missing => Missing
        TyFloat4 => Missing
        TyFloat8 => Missing
        TyMoney => Missing
        TyInet => Found SendInet
        TyCidr => Found SendCidr
        TyRange rt => case rangeBase rt of
          RangeInt4      => Found (SendRange rt)
          RangeInt8      => Found (SendRange rt)
          RangeDate      => Found (SendRange rt)
          RangeTimestamp => Found (SendRange rt)
          RangeNumeric   => Missing
        TyVector _ _ => Missing
        TySearch _ => Missing
        TyRefinement _ => Missing
        TyPattern _ => Missing

      arms : Nat -> List (Name, List1 (ScalarTy r)) -> Lookup (List (Name, List1 (SendTy r)))
      arms _ [] = Found []
      arms k ((h, f ::: fs) :: rest) = case (go k f, fields k fs, arms k rest) of
        (Found s, Found ss, Found as) => Found ((h, s ::: ss) :: as)
        _ => Missing

      fields : Nat -> List (ScalarTy r) -> Lookup (List (SendTy r))
      fields _ [] = Found []
      fields k (x :: xs) = case (go k x, fields k xs) of
        (Found s, Found ss) => Found (s :: ss)
        _ => Missing

||| Every type of a non-empty list as its send type, or none where one has no binary form.
export
sendTys : SumLayout r -> List (ScalarTy r) -> Lookup (List1 (SendTy r))
sendTys _ [] = Missing
sendTys l (t :: ts) = case (sendTyOf l t, rest ts) of
  (Found s, Found ss) => Found (s ::: ss)
  _ => Missing
  where
    rest : List (ScalarTy r) -> Lookup (List (SendTy r))
    rest [] = Found []
    rest (x :: xs) = case (sendTyOf l x, rest xs) of
      (Found s, Found ss) => Found (s :: ss)
      _ => Missing

||| A form's bytes: an expression of them, a text's UTF-8 bytes, which its caller renders through the installed
||| utf8_bytes helper (the internals schema's name is the caller's), or a sum's: its tag's code, then for each arm with
||| fields its fields' frames where its array holds its element, nothing where it is empty (the cell's domain holds
||| exactly the tag's arm present, so the bytes are the tag's code and that arm's fields: equal cells, equal bytes).
public export
data SendBytes : (0 r : Roster) -> (ar : Nat) -> Type where
  Plain : SqlExpr ar NotNull -> SendBytes r ar
  Utf8Of : SqlExpr ar NotNull -> SendBytes r ar
  SetOf : SqlExpr ar NotNull -> SendBytes r ar
  SumOf : (tag : SqlExpr ar NotNull) -> (arms : List (SqlExpr ar NotNull, List1 (SendBytes r ar))) -> SendBytes r ar

cat : {0 ar : Nat} -> CatalogFn -> SqlExpr ar NotNull -> SqlExpr ar NotNull
cat f e = EFnCall (Catalog f) [e]

-- An attribute of a sum's cell or arm composite by its position: `c_<n>` (Logical.SumCell's cellColumn).
cellAt : Nat -> SqlIdent
cellAt n = spell (FenceColumn (cast n))

mutual
  ||| A value's binary form at its send type, resolving each sum arm's physical cell slot via `slotOf` and deduplicating
  ||| shared physical slots so each slot of a sum cell is framed once.
  export
  sendFormWith : {0 ar : Nat} -> (Slot r KSum -> Name -> Nat -> SqlIdent) -> SendTy r -> SqlExpr ar NotNull -> SendBytes r ar
  sendFormWith _ SendBool e = Plain (cat FnBoolSend e)
  sendFormWith _ SendInt2 e = Plain (cat FnInt2Send e)
  sendFormWith _ SendInt4 e = Plain (cat FnInt4Send e)
  sendFormWith _ SendInt8 e = Plain (cat FnInt8Send e)
  sendFormWith _ SendNatural e = Plain (cat FnInt8Send e)
  sendFormWith _ (SendNumeric _) e = Plain (cat FnNumericSend (cat FnTrimScale e))
  sendFormWith _ SendText e = Utf8Of e
  sendFormWith _ SendBytea e = Plain e
  sendFormWith _ SendSha256 e = Plain e
  sendFormWith _ SendUuid e = Plain (cat FnUuidSend e)
  sendFormWith _ SendDate e = Plain (cat FnDateSend e)
  sendFormWith _ SendTimestamp e = Plain (cat FnTimestamptzSend e)
  sendFormWith _ SendInet e = Plain (cat FnInetSend e)
  sendFormWith _ SendCidr e = Plain (cat FnCidrSend e)
  sendFormWith _ (SendRange rt) e =
    let loInc = cat FnBoolSend (cat FnLowerInc e)
        hiInc = cat FnBoolSend (cat FnUpperInc e)
        loVal = boundSend (rangeBase rt) (cat FnLowerBound e)
        hiVal = boundSend (rangeBase rt) (cat FnUpperBound e) in
    Plain (EBinOp OpConcat (EBinOp OpConcat (EBinOp OpConcat loInc hiInc) loVal) hiVal)
    where
      boundSend : RangeBase -> SqlExpr ar NotNull -> SqlExpr ar NotNull
      boundSend RangeInt4 x      = cat FnInt4Send x
      boundSend RangeInt8 x      = cat FnInt8Send x
      boundSend RangeDate x      = cat FnDateSend x
      boundSend RangeTimestamp x = cat FnTimestamptzSend x
      boundSend RangeNumeric x   = cat FnNumericSend (cat FnTrimScale x)
  sendFormWith _ (SendEnum _) e = Plain (cat FnInt2Send (ECast e (TyBuiltin TInt2)))
  sendFormWith _ (SendSet _) e = SetOf (ECast e (TyArray (TyBuiltin TInt2)))
  sendFormWith slotOf (SendSum d as) e =
    SumOf (cat FnInt2Send (ECast (EFieldAccess e (cellAt 0)) (TyBuiltin TInt2))) (sumArms slotOf d e 1 [] as)

  -- A sum's arms with fields from slot k on: each distinct physical slot's array and its fields' forms, field i read
  -- from its element.
  sumArms : {0 ar : Nat} -> (Slot r KSum -> Name -> Nat -> SqlIdent) -> Slot r KSum -> SqlExpr ar NotNull -> Nat
         -> List SqlIdent -> List (Name, List1 (SendTy r)) -> List (SqlExpr ar NotNull, List1 (SendBytes r ar))
  sumArms _ _ _ _ _ [] = []
  sumArms slotOf d e k seen ((h, t ::: ts) :: rest) =
    let s = slotOf d h k in
    if any (== s) seen
      then sumArms slotOf d e (S k) seen rest
      else (EFieldAccess e s, sendFormWith slotOf t (EFieldAccess (ESumArm e s) (cellAt 0)) ::: armFields slotOf e s 1 ts)
             :: sumArms slotOf d e (S k) (s :: seen) rest

  -- An arm's fields from position i on, each its form.
  armFields : {0 ar : Nat} -> (Slot r KSum -> Name -> Nat -> SqlIdent) -> SqlExpr ar NotNull -> SqlIdent -> Nat
           -> List (SendTy r) -> List (SendBytes r ar)
  armFields _ _ _ _ [] = []
  armFields slotOf e s i (t :: ts) = sendFormWith slotOf t (EFieldAccess (ESumArm e s) (cellAt i)) :: armFields slotOf e s (S i) ts

||| A value's binary form at its send type, using sequential slot numbering (`c_1`, `c_2`, ...).
export
sendForm : {0 ar : Nat} -> SendTy r -> SqlExpr ar NotNull -> SendBytes r ar
sendForm = sendFormWith (\_, _, k => cellAt k)
