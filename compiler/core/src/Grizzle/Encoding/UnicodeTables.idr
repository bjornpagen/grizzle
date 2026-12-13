module Grizzle.Encoding.UnicodeTables

import Data.Bits
import Data.Fin
import Grizzle.Base.Bytes

%default total

public export
unicodeVersion : String
unicodeVersion = "16.0.0"

public export
blobFormatVersion : Bits8
blobFormatVersion = 1

-- Two-tier trie geometry: 4352 blocks of 256 code points cover U+0000..U+10FFFF.
public export
blockShift : Fin 32
blockShift = 8

public export
blockSize : Bits32
blockSize = 256

public export
blockMask : Bits32
blockMask = 0xFF

public export
maxCodePoint : Bits32
maxCodePoint = 0x10FFFF

public export
asciiLimit : Bits32
asciiLimit = 0x80

public export
surrogateStart : Bits32
surrogateStart = 0xD800

public export
surrogateEnd : Bits32
surrogateEnd = 0xDFFF

-- Hangul syllable arithmetic constants per UAX #15.
public export
hangulSBase : Bits32
hangulSBase = 0xAC00

public export
hangulLBase : Bits32
hangulLBase = 0x1100

public export
hangulVBase : Bits32
hangulVBase = 0x1161

public export
hangulTBase : Bits32
hangulTBase = 0x11A7

public export
hangulLCount : Bits32
hangulLCount = 19

public export
hangulVCount : Bits32
hangulVCount = 21

public export
hangulTCount : Bits32
hangulTCount = 28

public export
hangulNCount : Bits32
hangulNCount = 588

public export
hangulSCount : Bits32
hangulSCount = 11172

public export
isAscii : Bits32 -> Bool
isAscii cp = cp < asciiLimit

public export
isScalarValue : Bits32 -> Bool
isScalarValue cp =
  cp <= maxCodePoint && (cp < surrogateStart || cp > surrogateEnd)

public export
isHangulSyllable : Bits32 -> Bool
isHangulSyllable cp =
  cp >= hangulSBase && cp < hangulSBase + hangulSCount

public export
isHangulL : Bits32 -> Bool
isHangulL cp =
  cp >= hangulLBase && cp < hangulLBase + hangulLCount

public export
isHangulV : Bits32 -> Bool
isHangulV cp =
  cp >= hangulVBase && cp < hangulVBase + hangulVCount

public export
isHangulT : Bits32 -> Bool
isHangulT cp =
  cp > hangulTBase && cp < hangulTBase + hangulTCount

public export
isHangulLV : Bits32 -> Bool
isHangulLV cp =
  isHangulSyllable cp && mod (cp - hangulSBase) hangulTCount == 0

public export
blockOf : Bits32 -> Bits32
blockOf cp = shiftR cp blockShift

public export
offsetInBlock : Bits32 -> Bits32
offsetInBlock cp = cp .&. blockMask

-- NFC quick-check state; QcCheck requires full canonical segment verification.
public export
data NfcQc : Type where
  QcYes   : NfcQc
  QcNo    : NfcQc
  QcCheck : NfcQc

export
Eq NfcQc where
  QcYes   == QcYes   = True
  QcNo    == QcNo    = True
  QcCheck == QcCheck = True
  _       == _       = False

public export
record CodePointProps where
  constructor MkCodePointProps
  cpCcc       : Bits8
  cpQc        : NfcQc
  cpHasDecomp : Bool

-- Full canonical decomposition of any Unicode scalar value has length at most 4.
public export
data DecompResult : Type where
  NoDecomp : DecompResult
  Decomp1  : (c0 : Bits32) -> DecompResult
  Decomp2  : (c0 : Bits32) -> (c1 : Bits32) -> DecompResult
  Decomp3  : (c0 : Bits32) -> (c1 : Bits32) -> (c2 : Bits32) -> DecompResult
  Decomp4  : (c0 : Bits32) -> (c1 : Bits32) -> (c2 : Bits32) -> (c3 : Bits32) -> DecompResult

public export
data ComposeResult : Type where
  NoCompose : ComposeResult
  Composed  : (composite : Bits32) -> ComposeResult

-- Compact string blobs keep Idris elaboration fast; unpacked into flat byte arrays once.
public export
record TableBlobs where
  constructor MkTableBlobs
  propsIndexBlob  : String
  propsLeafBlob   : String
  decompKeysBlob  : String
  decompMetaBlob  : String
  decompPoolBlob  : String
  composeKeysBlob : String
  composeValsBlob : String

public export
record TableStats where
  constructor MkTableStats
  propsBlockCount   : Bits32
  propsLeafEntries  : Bits32
  decompEntryCount  : Bits32
  decompPoolCount   : Bits32
  composeEntryCount : Bits32

export
record PackedU16 where
  constructor MkPackedU16
  u16Bytes : Bytes
  u16Count : Bits32

export
record PackedU32 where
  constructor MkPackedU32
  u32Bytes : Bytes
  u32Count : Bits32

export
record PackedU64 where
  constructor MkPackedU64
  u64Bytes : Bytes
  u64Count : Bits32

export
record NfcTables where
  constructor MkNfcTables
  propsIndex  : PackedU16
  propsLeaf   : PackedU16
  decompKeys  : PackedU32
  decompMeta  : PackedU32
  decompPool  : PackedU32
  composeKeys : PackedU64
  composeVals : PackedU32

public export
data UnpackResult : Type where
  UnpackOk      : (tables : NfcTables) -> UnpackResult
  UnpackCorrupt : (tableName : String) -> (offset : Bits32) -> UnpackResult

export
defaultBlobs : TableBlobs
-- HOLE defaultBlobs_unicodeData: compact RLE/base64 NFC blobs generated from UnicodeData, DerivedNormalizationProps, and CompositionExclusions for unicodeVersion
defaultBlobs = ?defaultBlobs_unicodeData

export
unpackBlobs : TableBlobs -> UnpackResult
-- HOLE unpackBlobs_decode: decode all seven compact blobs into little-endian PackedU16/PackedU32/PackedU64 arrays, verifying header version, lengths, and ascending key order
unpackBlobs = ?unpackBlobs_decode

export
loadNfcTables : NfcTables
-- HOLE loadNfcTables_init: unpack defaultBlobs into a frozen NfcTables value without global mutable state
loadNfcTables = ?loadNfcTables_init

export
tableStats : NfcTables -> TableStats
tableStats tbl = MkTableStats
  (u16Count (propsIndex tbl))
  (u16Count (propsLeaf tbl))
  (u32Count (decompKeys tbl))
  (u32Count (decompPool tbl))
  (u64Count (composeKeys tbl))

export
decomposeHangul : Bits32 -> DecompResult
decomposeHangul cp =
  if isHangulSyllable cp
    then
      let sIdx = cp - hangulSBase
          lIdx = div sIdx hangulNCount
          rem  = mod sIdx hangulNCount
          vIdx = div rem hangulTCount
          tIdx = mod rem hangulTCount
          l    = hangulLBase + lIdx
          v    = hangulVBase + vIdx
      in if tIdx == 0
           then Decomp2 l v
           else Decomp3 l v (hangulTBase + tIdx)
    else NoDecomp

export
composeHangul : Bits32 -> Bits32 -> ComposeResult
composeHangul starter comb =
  if isHangulL starter && isHangulV comb
    then
      let lIdx = starter - hangulLBase
          vIdx = comb - hangulVBase
      in Composed (hangulSBase + (lIdx * hangulVCount + vIdx) * hangulTCount)
    else if isHangulLV starter && isHangulT comb
      then Composed (starter + (comb - hangulTBase))
      else NoCompose

-- HOLE lookupPropsNonAscii_trie: O(1) two-tier lookup reading propsIndex[blockOf cp] and propsLeaf[(blk << 8) | offsetInBlock cp] into CodePointProps
lookupPropsNonAscii : NfcTables -> Bits32 -> CodePointProps
lookupPropsNonAscii = ?lookupPropsNonAscii_trie

-- HOLE lookupDecompTable_search: binary search decompKeys (O(log n), <= 12 probes), decode (offset, len) from decompMeta, and read 1..4 code points from decompPool
lookupDecompTable : NfcTables -> Bits32 -> DecompResult
lookupDecompTable = ?lookupDecompTable_search

-- HOLE lookupComposeTable_search: pack ((cast starter << 21) | cast comb) as Bits64, binary search composeKeys (O(log n), <= 10 probes), and read composite from composeVals
lookupComposeTable : NfcTables -> Bits32 -> Bits32 -> ComposeResult
lookupComposeTable = ?lookupComposeTable_search

export
lookupProps : NfcTables -> Bits32 -> CodePointProps
lookupProps tbl cp =
  if isAscii cp
    then MkCodePointProps 0 QcYes False
    else if isScalarValue cp
      then lookupPropsNonAscii tbl cp
      else MkCodePointProps 0 QcNo False

export
lookupCcc : NfcTables -> Bits32 -> Bits8
lookupCcc tbl cp = cpCcc (lookupProps tbl cp)

export
lookupNfcQc : NfcTables -> Bits32 -> NfcQc
lookupNfcQc tbl cp = cpQc (lookupProps tbl cp)

export
isStarter : NfcTables -> Bits32 -> Bool
isStarter tbl cp = cpCcc (lookupProps tbl cp) == 0

export
lookupDecomp : NfcTables -> Bits32 -> DecompResult
lookupDecomp tbl cp =
  if isAscii cp
    then NoDecomp
    else if isHangulSyllable cp
      then decomposeHangul cp
      else if isScalarValue cp
        then lookupDecompTable tbl cp
        else NoDecomp

export
lookupCompose : NfcTables -> Bits32 -> Bits32 -> ComposeResult
lookupCompose tbl starter comb =
  case composeHangul starter comb of
    Composed c => Composed c
    NoCompose =>
      if isScalarValue starter && isScalarValue comb
        then lookupComposeTable tbl starter comb
        else NoCompose
