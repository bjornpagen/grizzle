||| Grizzle.Scalar.Image: a sum value's identity image, what `g.sumDigest(cell)` hashes (Scalar.Registry's FnSumDigest).
||| The SHA-256 of its arm's handle's SHA-256, then each of its arm's fields' images in declared order, each of the one
||| width its field's type fixes:
|||
||| | field | image |
||| | --- | --- |
||| | bool | one byte, 1 or 0, boolsend's |
||| | int2, int4, int8, natural | its 2, 4 or 8 bytes, most significant first, intNsend's |
||| | float4, float8 | its IEEE 754 binary64 bits (a float4 widened, exactly), float8send's 8 bytes; every NaN 0x7ff8000000000000 |
||| | numeric | the SHA-256 of trim_scale(value)'s text: its one canonical form, an integer's sign and digits |
||| | text | the SHA-256 of its UTF-8 |
||| | sha256 | its 32 bytes |
||| | an enumeration's handle | the SHA-256 of the handle's UTF-8 |
||| | uuid | its 16 bytes, uuid_send's |
||| | date | its 4 bytes, date_send's: its days from 2000-01-01 |
||| | inet, cidr | the SHA-256 of its text, network_show's, which states every mask |
||| | set of an enumeration's handles | the SHA-256 of its members' handles' SHA-256s, in code point order of the handles |
|||
||| The handle's digest names the arm and every image after it is of the one width its type fixes, so the bytes part
||| into the arm and its fields one way: two values have one image exactly where they are of one arm and each field is
||| one value under its image (two floats where their bits are, -0 apart from 0, every NaN one). The image reads
||| handles, never an installation's codes, so it is the image grizzle v1's Variant.digest computed, byte for byte, and
||| a digest a v1 installation stored stays valid across the crossing. A field of any other type (a timestamp, bytes,
||| money, a range, a vector, a nested sum) has no image here (a range may be empty or unbounded, which v1's image of
||| its two endpoints cannot state): `imagePartOf` is the one admission,
||| so a sum holding one has no sumDigest and the checker refuses the call at its node.
module Grizzle.Scalar.Image

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Scalar.Send

%default total

||| How a field of an arm is imaged (the module's table), by its base type.
public export
data ImagePart : (0 r : Roster) -> Type where
  ImageBool, ImageInt2, ImageInt4, ImageInt8, ImageFloat4, ImageFloat8, ImageNumeric, ImageText, ImageSha256 : ImagePart r
  ImageUuid, ImageDate, ImageInet, ImageCidr : ImagePart r
  ||| A value of an enumeration, imaged by its handle's digest: the enumeration's every declared handle.
  ImageHandle : (enumeration : Slot r KEnum) -> (handles : NonEmpty Name) -> ImagePart r
  ||| A set of an enumeration's handles, imaged by its members' handles' digests.
  ImageMembers : (enumeration : Slot r KEnum) -> (handles : NonEmpty Name) -> ImagePart r

||| One arm's image: its handle, a value of the sum's tags enumeration, and its fields' images in declared order.
public export
record ArmImage (0 r : Roster) where
  constructor MkArmImage
  handle : Name
  fields : List (ImagePart r)

||| A sum's image: the sum, its tags enumeration (whose codes its cell's tag holds) and every arm's image, in the
||| enumeration's order.
public export
record SumImage (0 r : Roster) where
  constructor MkSumImage
  sum : Slot r KSum
  tags : Slot r KEnum
  arms : NonEmpty (ArmImage r)

||| A field's image at its base type (the module's table), or none for a type the table leaves out.
export
imagePartOf : SumLayout r -> ScalarTy r -> Lookup (ImagePart r)
imagePartOf l ty = case ty of
  TyBool => Found ImageBool
  TyInt2 => Found ImageInt2
  TyInt4 => Found ImageInt4
  TyInt8 => Found ImageInt8
  TyNatural => Found ImageInt8
  TyFloat4 => Found ImageFloat4
  TyFloat8 => Found ImageFloat8
  TyNumeric _ => Found ImageNumeric
  TyText => Found ImageText
  TySha256 => Found ImageSha256
  TyUuid => Found ImageUuid
  TyDate => Found ImageDate
  TyInet => Found ImageInet
  TyCidr => Found ImageCidr
  TyEnum d => mapLookup (ImageHandle d) (l.handles d)
  TySet d => mapLookup (ImageMembers d) (l.handles d)
  TyRange _ => Missing
  TyTimestamp => Missing
  TyBytea => Missing
  TyMoney => Missing
  TyVector _ _ => Missing
  TySearch _ => Missing
  TyRefinement _ => Missing
  TySum _ => Missing
  TyPattern _ => Missing

||| A sum's image, where every field of every arm has one.
export
sumImageOf : SumLayout r -> Slot r KSum -> Lookup (SumImage r)
sumImageOf l d = case l.shape d of
  Found s => case (arm (neHead s.arms), arms (neTail s.arms)) of
    (Found a, Found as) => Found (MkSumImage d s.tags (MkNonEmpty a as))
    _ => Missing
  Missing => Missing
  where
    fields : List (ScalarTy r) -> Lookup (List (ImagePart r))
    fields [] = Found []
    fields (t :: ts) = case (imagePartOf l t, fields ts) of
      (Found p, Found ps) => Found (p :: ps)
      _ => Missing
    arm : (Name, List (ScalarTy r)) -> Lookup (ArmImage r)
    arm (h, ts) = mapLookup (MkArmImage h) (fields ts)
    arms : List (Name, List (ScalarTy r)) -> Lookup (List (ArmImage r))
    arms [] = Found []
    arms (a :: as) = case (arm a, arms as) of
      (Found x, Found xs) => Found (x :: xs)
      _ => Missing

||| A handle's digest: the SHA-256 of its UTF-8, an arm's image's first bytes and an enumeration value's image.
export
handleDigest : Name -> Bytes
handleDigest n = digestBytes (sha256Utf8 n.text)

||| An enumeration's handles in code point order of their text, the order a set's image reads its members in.
export
codePointOrder : NonEmpty Name -> List Name
codePointOrder hs = sortBy (\a, b => compare a.text b.text) (neToList hs)
