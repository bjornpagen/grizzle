||| The canonical writer of the compile input: the description's nodes are written from their specs
||| (Grizzle.Desc.Spec), `schemas` in its one admissible order, and the two sidecars beside it; `printJson` then writes
||| the one text. The description alone is hashed (`descDigest`); the sidecars are never hashed.
module Grizzle.Desc.Encode

import Data.List
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Base.Bytes

%default total

||| An object, its members sorted by name (the names of one node are distinct ASCII constants).
obj : List (String, Json) -> Json
obj ms = JObject (sortBy (\a, b => compareNames (fst a) (fst b)) ms)

str : String -> Json
str = JString

name : Name -> Json
name n = JString n.text

nat : Nat -> Json
nat n = JInt (natToInteger n)

||| A layer of the description, written from its spec.
export
schemaJson : SchemaDesc -> Json
schemaJson = encodeOut encodeKnot (SObj schemaObj)

||| A relation's canonical value, as the description writes it, from its spec (a publication's digest takes its
||| source's).
export
relationJson : RelationDesc -> Json
relationJson = encodeOut encodeKnot (SObj relationObj)

------------------------------------------------------------------------------------------------------------------------
-- 2.1 The description and its schema layers
------------------------------------------------------------------------------------------------------------------------

||| The description's canonical value: written from its spec, its layers in their one order (the stack's).
export
encodeDescJson : SemanticDesc -> Json
encodeDescJson d = encodeOut encodeKnot (SObj descriptionObj) (toRaw d)

||| The description's canonical text, the one text the digest is taken over.
export
encodeDesc : SemanticDesc -> String
encodeDesc d = printJson (encodeDescJson d)

||| A description as a committed file states it: beside its format and version
||| (`{"description":...,"format":"grizzle.desc","version":N}`, canonical), so every Desc bump's crossing finds it by
||| its version (scripts/dev/desc-embeds.ts).
export
encodeVersionedDesc : SemanticDesc -> String
encodeVersionedDesc d = printJson (JObject [("description", encodeDescJson d), ("format", JString formatName), ("version", JInt formatVersion)])

||| The domain of the digest: the format and its version (NUL-free, as a domain must be). The version it names is the
||| format's own: domainVersion proves formatVersion is 44, so a format change that does not move this domain does not
||| compile (format 4 had left it at v3, so the TypeScript writer's digest and this one disagreed).
export
descDigestDomain : DigestDomain
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< 6ab4023aae1396377facf1228a370c04d75dbddf
descDigestDomain = digestDomain "grizzle.desc.v43" Refl
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/core/src/Grizzle/Desc/Encode.idr
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/core/src/Grizzle/Desc/Encode.idr
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60:compiler/core/src/Grizzle/Desc/Encode.idr
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/core/src/Grizzle/Desc/Encode.idr
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/core/src/Grizzle/Desc/Encode.idr
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/core/src/Grizzle/Desc/Encode.idr

0 domainVersion : Grizzle.Desc.Ast.formatVersion = 44
domainVersion = Refl

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:compiler/src/Grizzle/Desc/Encode.idr
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:compiler/src/Grizzle/Desc/Encode.idr
||| The installation's identity: SHA-256 of `grizzle.desc.v43`, one 0x00 byte, and the
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl

0 domainVersion : Grizzle.Desc.Ast.formatVersion = 44
domainVersion = Refl

||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> b2509acc6c5c8681e147207074cbd648bada79c2
=======
||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/core/src/Grizzle/Desc/Encode.idr
=======
||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/core/src/Grizzle/Desc/Encode.idr
=======
||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60:compiler/core/src/Grizzle/Desc/Encode.idr
=======
||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/core/src/Grizzle/Desc/Encode.idr
=======
||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/core/src/Grizzle/Desc/Encode.idr
=======
||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/core/src/Grizzle/Desc/Encode.idr
||| description's canonical text. The sidecars are never hashed.
export
descDigest : SemanticDesc -> Digest
descDigest d = sha256Domain descDigestDomain (bytesFromUtf8 (encodeDesc d))

export
descDigestHex : SemanticDesc -> String
descDigestHex d = digestHex (descDigest d)

------------------------------------------------------------------------------------------------------------------------
-- 1. The compile input
------------------------------------------------------------------------------------------------------------------------

||| A span's node: its members in canonical order.
public export
nodeSpanJson : NodeSpan n f -> Json
nodeSpanJson s =
  JObject [ ("column", JInt s.column.value), ("file", JInt (natToInteger s.file.value)), ("line", JInt s.line.value)
          , ("node", JInt (natToInteger s.node.value)) ]

||| The span table: its files and spans, each already in its one order.
export
spanTable : SpanTable n -> Json
spanTable t = JObject [("files", JArray (fileNodes t.files)), ("spans", JArray (map nodeSpanJson t.spans))]


export
emitMap : EmitMap -> Json
emitMap = encodeOut encodeKnot (SObj emitMapObj)

mutual
  ||| The objects a value holds, itself included: the preorder indices it spans.
  export
  objectCount : Json -> Nat
  objectCount (JObject ms) = S (memberObjects ms)
  objectCount (JArray js) = elementObjects js
  objectCount _ = Z

  memberObjects : List (String, Json) -> Nat
  memberObjects [] = Z
  memberObjects ((_, j) :: ms) = objectCount j + memberObjects ms

  elementObjects : List Json -> Nat
  elementObjects [] = Z
  elementObjects (j :: js) = objectCount j + elementObjects js


||| A description's count of nodes: the objects its canonical value holds, in preorder (objectCount), which its span
||| table's node indices are below.
export
descNodes : SemanticDesc -> Nat
descNodes d = objectCount (encodeDescJson d)

||| One installation's compile input: the description, alone hashed, and its two sidecars, its span table's nodes those
||| of the description itself (descNodes): no table names a node the description does not hold.
public export
record CompileInput where
  constructor MkCompileInput
  description : SemanticDesc
  spans : SpanTable (descNodes description)
  emit : EmitMap

||| The compile input's member holding the description.
public export
descriptionMember : String
descriptionMember = "description"

||| The compile input's canonical value, its members in canonical order.
export
encodeInputJson : CompileInput -> Json
encodeInputJson i =
  JObject [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", JString formatName)
          , ("spans", spanTable i.spans), ("version", JInt formatVersion) ]

||| The compile input's canonical text, the wire form.
export
encodeInput : CompileInput -> String
encodeInput i = printJson (encodeInputJson i)

------------------------------------------------------------------------------------------------------------------------
-- Preorder indices
------------------------------------------------------------------------------------------------------------------------

Request : Type
Request = (Nat, JsonPath)

||| A request below the current node: its position, the segment it enters next, and the rest of its path.
Pending : Type
Pending = (Nat, JsonSegment, JsonPath)

-- Scalars and arrays inherit their enclosing object. At the root there is none.
data Position = Node Nat | Within Nat

missing : Pending -> (Nat, Lookup Position)
missing (n, _, _) = (n, Missing)

||| The requests ending here, and those going deeper.
split : List Request -> (List Nat, List Pending)
split [] = ([], [])
split ((n, []) :: rs) = let (e, p) = split rs in (n :: e, p)
split ((n, seg :: rest) :: rs) = let (e, p) = split rs in (e, (n, seg, rest) :: p)

keyOf : Pending -> String
keyOf (_, AtKey k, _) = k
keyOf (_, AtIndex _, _) = ""

indexOf : Pending -> Nat
indexOf (_, AtIndex i, _) = i
indexOf (_, AtKey _, _) = Z

isKey : Pending -> Bool
isKey (_, AtKey _, _) = True
isKey (_, AtIndex _, _) = False

rest' : Pending -> Request
rest' (n, _, p) = (n, p)

mutual
  ||| The answers to the requests (paths relative to `j`, whose preorder index is `here`), and `j`'s object count.
  ||| Each node is visited once: a subtree no request enters is counted by `objectCount`, one a request enters by
  ||| this walk. With the requests sorted per object and array, O(size + k * d * log k) for k requests d deep.
  walk : Lookup Position -> Nat -> Json -> List Request -> (Nat, List (Nat, Lookup Position))
  walk _ _ j [] = (objectCount j, [])
  walk _ here (JObject ms) rs =
    let (ends, pending) = split rs
        (keys, others) = partition isKey pending
        (n, as) = walkMembers (Found (Within here)) (S here) ms (sortBy (\x, y => compare (keyOf x) (keyOf y)) keys)
    in (S n, map (\e => (e, Found (Node here))) ends ++ map missing others ++ as)
  walk parent here (JArray js) rs =
    let (ends, pending) = split rs
        (keys, indexes) = partition isKey pending
        (n, as) = walkElements parent here 0 js (sortBy (\x, y => compare (indexOf x) (indexOf y)) indexes)
    in (n, map (\e => (e, parent)) ends ++ map missing keys ++ as)
  walk parent _ _ rs = (Z, map (\(n, path) => (n, if null path then parent else Missing)) rs)

  ||| Members in canonical order (by name) against requests sorted by the member they enter: one merge.
  walkMembers : Lookup Position -> Nat -> List (String, Json) -> List Pending -> (Nat, List (Nat, Lookup Position))
  walkMembers _ _ ms [] = (memberObjects ms, [])
  walkMembers _ _ [] qs = (Z, map missing qs)
  walkMembers parent at ((k, j) :: ms) qs =
    let (none, from) = span (\q => keyOf q < k) qs
        (mine, later) = span (\q => keyOf q == k) from
        (c, as) = walk parent at j (map rest' mine)
        (c', as') = walkMembers parent (at + c) ms later
    in (c + c', map missing none ++ as ++ as')

  ||| Elements in order against requests sorted by index: one merge.
  walkElements : Lookup Position -> Nat -> Nat -> List Json -> List Pending -> (Nat, List (Nat, Lookup Position))
  walkElements _ _ _ js [] = (elementObjects js, [])
  walkElements _ _ _ [] qs = (Z, map missing qs)
  walkElements parent at i (j :: js) qs =
    let (none, from) = span (\q => indexOf q < i) qs
        (mine, later) = span (\q => indexOf q == i) from
        (c, as) = walk parent at j (map rest' mine)
        (c', as') = walkElements parent (at + c) (S i) js later
    in (c + c', map missing none ++ as ++ as')

positions : Json -> List JsonPath -> List (Lookup Position)
positions _ [] = []
positions j paths =
  map snd (sortBy (\a, b => compare (fst a) (fst b)) (snd (walk Missing 0 j (zip [0 .. length paths] paths))))

||| Bind the path resolver to the original canonical description at decode time.
||| A refusal points to the closest enclosing object even when its path ends at an attribute.
export
sourceNodes : Json -> List JsonPath -> List (Lookup Nat)
sourceNodes j paths = map (mapLookup owner) (positions j paths)
  where
    owner : Position -> Nat
    owner (Node i) = i
    owner (Within i) = i

||| The preorder indices of the description's nodes at `paths` (each relative to the
||| description, which is node 0), in the paths' order: one walk of the description's canonical value. Missing where a
||| path names no object.
export
nodeIndexes : SemanticDesc -> List JsonPath -> List (Lookup Nat)
nodeIndexes _ [] = []
nodeIndexes d paths = map exact (positions (encodeDescJson d) paths)
  where
    exact : Lookup Position -> Lookup Nat
    exact (Found (Node i)) = Found i
    exact _ = Missing

||| The preorder index of one node: the walk to it alone.
export
nodeIndex : SemanticDesc -> JsonPath -> Lookup Nat
nodeIndex d path = case nodeIndexes d [path] of
  (i :: _) => i
  [] => Missing

------------------------------------------------------------------------------------------------------------------------
-- What the writer writes, as equations (its definitions stay unexported, so a proof never unfolds the specs)
------------------------------------------------------------------------------------------------------------------------
||| A description already in its layer order is written from its spec as it is.
||| A description is written from its spec as it is written (toRaw).
export
0 descAs : (d : SemanticDesc) -> encodeDescJson d = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.descriptionObj) (toRaw d)
descAs d = Refl

||| The emit map is written from its spec.
export
0 emitAs : (e : EmitMap) -> emitMap e = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.emitMapObj) e
emitAs e = Refl

||| The span table is its files and spans as they stand.
export
0 spanTableAs : (t : SpanTable n) -> spanTable t = JObject [("files", JArray (fileNodes t.files)), ("spans", JArray (map Grizzle.Desc.Encode.nodeSpanJson t.spans))]
spanTableAs t = Refl

||| The compile input is its members in canonical order.
export
0 inputAs : (i : CompileInput) -> encodeInputJson i
         = JObject [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", JString Grizzle.Desc.Ast.formatName)
                   , ("spans", spanTable i.spans), ("version", JInt Grizzle.Desc.Ast.formatVersion) ]
inputAs i = Refl

||| A compile input of no span (a description the Idris writer or a snapshot states): its span table indexed by the
||| description's count of nodes, erased, so never counted.
public export
unspanned : SemanticDesc -> EmitMap -> CompileInput
unspanned d e = MkCompileInput d noSpans e

||| A description's count of nodes is its canonical value's count of objects.
export
0 descNodesAs : (d : SemanticDesc) -> descNodes d = objectCount (encodeDescJson d)
descNodesAs d = Refl
