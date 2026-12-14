||| The canonical writer of the compile input: the description's nodes are written from their specs
||| (Grizzle.Desc.Spec), `schemas` in its one admissible order, and the two sidecars beside it; `printJson` then writes
||| the one text. The description alone is hashed (`descDigest`); the sidecars are never hashed.
module Grizzle.Desc.Encode

import Data.List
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
schema : SchemaDesc -> Json
schema = encodeOut encodeKnot (SObj schemaObj)

||| A relation's canonical value, as the description writes it, from its spec (a publication's digest takes its
||| source's).
export
relationJson : RelationDesc -> Json
relationJson = encodeOut encodeKnot (SObj relationObj)

------------------------------------------------------------------------------------------------------------------------
-- 2.1 The description and its schema layers
------------------------------------------------------------------------------------------------------------------------

||| A layer with its position as built, so two layers of one name stay two (the reader refuses the second).
Layer : Type
Layer = (Nat, SchemaDesc)

||| Whether a layer may come next: each of its bases is written, or names no layer of the description (the reader
||| refuses such a base; the writer still writes every layer).
ready : List String -> List String -> Layer -> Bool
ready all' written (_, s) = all (\b => orB (elem b.text written) (not (elem b.text all'))) s.bases

||| The least ready layer by (name, position as built), in one pass.
leastReady : List String -> List String -> List Layer -> Lookup Layer
leastReady all' written ls = least Missing ls
  where
    before : Layer -> Layer -> Bool
    before (i, a) (j, b) = case compare a.name.text b.name.text of
      LT => True
      EQ => i < j
      GT => False
    least : Lookup Layer -> List Layer -> Lookup Layer
    least best [] = best
    least best (l :: rest) =
      if ready all' written l
        then least (case best of { Found b => if before l b then Found l else Found b; Missing => Found l }) rest
        else least best rest

removeAt : Nat -> List Layer -> List Layer
removeAt _ [] = []
removeAt i (l :: ls) = if fst l == i then ls else l :: removeAt i ls

||| Kahn's order, the least name first among the layers that may come next; layers on a cycle follow in name order
||| (the reader refuses them). Fuel: one layer is written per round, so the layers' count suffices.
order : Nat -> List String -> List String -> List Layer -> List SchemaDesc
order Z _ _ ls = map snd ls
order (S k) all' written ls =
  case leastReady all' written ls of
    Found (i, s) => s :: order k all' (s.name.text :: written) (removeAt i ls)
    Missing => map snd (sortBy (\a, b => compare (snd a).name.text (snd b).name.text) ls)

||| The layers in their one admissible order: each after all its bases, the least name first among
||| the layers that may come next. O(n^2 (1 + b)) for n layers of at most b bases: a description has a few layers.
export
canonicalSchemas : NonEmpty SchemaDesc -> NonEmpty SchemaDesc
canonicalSchemas ss@(MkNonEmpty s rest) =
  let all' = map (\x => x.name.text) (s :: rest)
      layers = zip [0 .. length rest] (s :: rest)
  in case order (S (length rest)) all' [] layers of
       (x :: xs) => MkNonEmpty x xs
       [] => ss

||| Whether a description's layers are in their one order: the order canonicalSchemas gives, compared by name (the
||| reader holds the names distinct).
public export
inLayerOrder : NonEmpty SchemaDesc -> Bool
inLayerOrder ss = map (\s => s.name.text) (neToList (canonicalSchemas ss)) == map (\s => s.name.text) (neToList ss)

||| A description with its layers in their one order: as it is when already so.
public export
canonicalLayers : SemanticDesc -> SemanticDesc
canonicalLayers d = case inLayerOrder d.schemas of
  True => d
  False => MkSemanticDesc d.root (canonicalSchemas d.schemas)

||| The description's canonical value: written from its spec, its layers in their one order.
export
encodeDescJson : SemanticDesc -> Json
encodeDescJson d = encodeOut encodeKnot (SObj descriptionObj) (canonicalLayers d)

||| The description's canonical text, the one text the digest is taken over.
export
encodeDesc : SemanticDesc -> String
encodeDesc d = printJson (encodeDescJson d)

||| The domain of the digest: the format and its version (NUL-free, as a domain must be). The version it names is the
||| format's own: domainVersion proves formatVersion is 9, so a format change that does not move this domain does not
||| compile (format 4 had left it at v3, so the TypeScript writer's digest and this one disagreed).
export
descDigestDomain : DigestDomain
descDigestDomain = digestDomain "grizzle.desc.v10" Refl

0 domainVersion : Grizzle.Desc.Ast.formatVersion = 10
domainVersion = Refl

||| The installation's identity: SHA-256 of `grizzle.desc.v10`, one 0x00 byte, and the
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
nodeSpanJson : NodeSpan -> Json
nodeSpanJson n =
  JObject [ ("column", JInt (natToInteger n.column)), ("file", JInt (natToInteger n.file)), ("line", JInt (natToInteger n.line))
          , ("node", JInt (natToInteger n.node)) ]

||| Whether spans ascend strictly by node.
public export
nodesAscend : Lookup Nat -> List NodeSpan -> Bool
nodesAscend _ [] = True
nodesAscend Missing (s :: rest) = nodesAscend (Found s.node) rest
nodesAscend (Found p) (s :: rest) = if p < s.node then nodesAscend (Found s.node) rest else False

||| The files as their set writes them.
public export
fileTexts : List ProjectPath -> List Json
fileTexts = encodeOutList encodeKnot (SLeaf LProjectPath)

||| The span table, sorted: files ascending, each once, every span's file moved with it, spans ascending by node.
sortedTable : SpanTable -> Json
sortedTable t =
  let texts = map (\f => printJson (str f.text)) t.files
      unique = dedupe (sortBy (\x, y => compareNames (fst x) (fst y)) (zip texts (map (.text) t.files)))
      moved = map (\n => MkNodeSpan n.node (movedFile texts (map fst unique) n.file) n.line n.column n.lineFromOne n.columnFromOne) t.spans
  in obj [ ("files", JArray (map (\f => str (snd f)) unique))
         , ("spans", JArray (map nodeSpan (sortBy (\x, y => compare x.node y.node) moved))) ]
  where
    nodeSpan : NodeSpan -> Json
    nodeSpan = nodeSpanJson
    dedupe : List (String, String) -> List (String, String)
    dedupe [] = []
    dedupe [x] = [x]
    dedupe (x :: y :: rest) = if fst x == fst y then dedupe (y :: rest) else x :: dedupe (y :: rest)
    position : String -> Nat -> List String -> Lookup Nat
    position _ _ [] = Missing
    position x i (y :: ys) = if x == y then Found i else position x (S i) ys
    textAt : Nat -> List String -> Lookup String
    textAt _ [] = Missing
    textAt Z (x :: _) = Found x
    textAt (S n) (_ :: xs) = textAt n xs
    ||| The index of a span's file among the written files; an index naming no file stays as it is (refused).
    movedFile : List String -> List String -> Nat -> Nat
    movedFile ts us i = case textAt i ts of
      Found x => case position x 0 us of
        Found j => j
        Missing => i
      Missing => i

||| The span table: `files` a set (sorted by text, each once), every span's `file` moved with its file, and `spans`
||| in their one order, ascending by node (the reader refuses two spans of one node): as it is when already so.
||| Otherwise O(f log f + s f + s log s).
export
spanTable : SpanTable -> Json
spanTable t = case andB (ascendingFrom AtFirst (fileTexts t.files)) (nodesAscend Missing t.spans) of
  True => JObject [("files", JArray (fileTexts t.files)), ("spans", JArray (map nodeSpanJson t.spans))]
  False => sortedTable t


export
emitMap : EmitMap -> Json
emitMap = encodeOut encodeKnot (SObj emitMapObj)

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

||| A request for a node's preorder index: its position among the requests, and the rest of its path.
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
export
0 descKept : (d : SemanticDesc) -> inLayerOrder d.schemas = True -> encodeDescJson d = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.descriptionObj) d
descKept d prf = rewrite prf in Refl

||| The emit map is written from its spec.
export
0 emitAs : (e : EmitMap) -> emitMap e = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.emitMapObj) e
emitAs e = Refl

||| A span table already in its one order is written as it is.
export
0 spanTableFast : (t : SpanTable) -> andB (ascendingFrom AtFirst (fileTexts t.files)) (nodesAscend Missing t.spans) = True
               -> spanTable t = JObject [("files", JArray (fileTexts t.files)), ("spans", JArray (map Grizzle.Desc.Encode.nodeSpanJson t.spans))]
spanTableFast t prf = rewrite prf in Refl

||| The compile input is its members in canonical order.
export
0 inputAs : (i : CompileInput) -> encodeInputJson i
         = JObject [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", JString Grizzle.Desc.Ast.formatName)
                   , ("spans", spanTable i.spans), ("version", JInt Grizzle.Desc.Ast.formatVersion) ]
inputAs i = Refl
