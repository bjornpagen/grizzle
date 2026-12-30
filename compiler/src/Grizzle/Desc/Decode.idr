||| The reader of the compile input: the envelope's format and version first (`GZ0002` for another), then every node of
||| the description and its sidecars read from their specs by the one decoder (Grizzle.Desc.Wire.Read), each refusal a
||| closed fault at the JSON path of its node (`GZ0001`). What the specs do not state is checked here: the layers'
||| structure (names distinct, each base an earlier layer, the root the last layer and reaching every layer) and every
||| span naming a node of the description and a file of `files`, ascending by node.
|||
||| The text's own canonicity (no whitespace, member order, string escapes, NFC, safe integers) is Grizzle.Json's
||| `readCanonical`, which `decodeInputBytes` reads through. A value the specs accept is written back by the canonical
||| writer and compared with its input, so the layer order (which no spec states) is held too.
module Grizzle.Desc.Decode

import Data.List
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Read
import Grizzle.Desc.Wire.Spec
import Grizzle.Refusal
import Grizzle.Refusal.Format

%default total

------------------------------------------------------------------------------------------------------------------------
-- Faults
------------------------------------------------------------------------------------------------------------------------

||| Why a compile input is none: a node no node of its spec, or a fact across nodes the specs cannot state.
public export
data DescFault : Type where
  ||| A node of the description or a sidecar, refused by its spec.
  InNode : WireFault -> DescFault
  ||| Another format than `grizzle.desc` (GZ0002).
  WrongFormat : (found : String) -> DescFault
  ||| Another version than this reader's (GZ0002).
  WrongVersion : (found : Integer) -> DescFault
  ||| Layers that make no stack (Grizzle.Desc.Ast.LayerFault): a repeated name, a base naming no earlier layer, a layer
  ||| the root does not reach, layers out of their one order.
  InLayers : LayerFault -> DescFault
  ||| The root naming another layer than the last.
  RootNotLast : (last : Name) -> DescFault
  ||| A span naming no node of the description, which has `nodes`.
  SpanNodeOutside : (nodes : Nat) -> DescFault
  ||| A span naming no file of `files`, which has `files`.
  SpanFileOutside : (files : Nat) -> DescFault
  ||| A span not after the span before it.
  SpansNotAscending : DescFault

faultCode : DescFault -> ReadCode
faultCode (WrongFormat _) = UnknownFormat
faultCode (WrongVersion _) = UnknownFormat
faultCode _ = NonCanonical

quoted : List String -> String
quoted ts = fastConcat (intersperse ", " (map quoteJson ts))

refinedText : RefinedText -> String
refinedText IntegerDigits = "an integer's digits"
refinedText DecimalDigits = "a decimal's digits"
refinedText ProjectPathText = "a path from the project root"
refinedText DigestHexText = "a digest's 64 lowercase hexadecimal digits"
refinedText SeparatorText = "one Unicode scalar value but U+0000"
refinedText NulFreeText = "a text without U+0000"
refinedText WordingText = "wording: a text, not empty, without U+0000"
refinedText DocumentBase64 = "a document's bytes in their one padded base64 spelling"
refinedText DocumentUtf8 = "a document of well-formed UTF-8 bytes"

wireMessage : WireFault -> String
wireMessage NotObject = "is not an object"
wireMessage NotArray = "is not an array"
wireMessage NotText = "is not a string"
wireMessage NotInteger = "is not an integer"
wireMessage NotBoolean = "is not a boolean"
wireMessage (MissingMember m) = "has no member " ++ m
wireMessage (ExtraMember m) = "is a member the node does not have: " ++ m
wireMessage (UnknownKind k arms) = "is not a kind of this node: " ++ quoteJson k ++ " (its kinds: " ++ quoted arms ++ ")"
wireMessage (UnknownWord w ws) = "is not one of its words: " ++ quoteJson w ++ " (its words: " ++ quoted ws ++ ")"
wireMessage EmptyName = "is an empty name"
wireMessage OutsideSafeRange = "is outside the safe integer range"
wireMessage NotPositive = "is not at least 1"
wireMessage Negative = "is negative"
wireMessage (Malformed r) = "is not " ++ refinedText r
wireMessage InvalidPatternFlags = "is not [\"u\"] or [\"s\",\"u\"]"
wireMessage (NotPatternSource (MkPatternFault off _ reason)) =
  "is not a pattern of grizzle's grammar: at code point " ++ show off ++ ", " ++ renderDoc (patternReasonDoc reason)
wireMessage EmptyNonEmpty = "is empty, a NonEmpty array"
wireMessage SetOutOfOrder = "is before the element before it, in a set"
wireMessage SetRepeats = "repeats the element before it, in a set"
wireMessage (TupleArity k n) = "holds " ++ show n ++ " values for a heading of " ++ show k
wireMessage NameRepeated = "names an attribute the attribute before it names"

||| A fault's message, written once, here at the boundary.
faultMessage : DescFault -> String
faultMessage (InNode w) = wireMessage w
faultMessage (WrongFormat f) = "is not " ++ formatName ++ ": " ++ f
faultMessage (WrongVersion _) = "is not version " ++ show formatVersion
faultMessage (InLayers (LayerRepeated _ n)) = "names a second layer " ++ n.text
faultMessage (InLayers (BaseNotEarlier _ _ n)) = "names no earlier layer: " ++ n.text
faultMessage (RootNotLast n) = "is not the last layer, " ++ n.text
faultMessage (InLayers (LayerUnreached _ n)) = "is a layer the root does not reach: " ++ n.text
faultMessage (SpanNodeOutside n) = "names no node of the description, which has " ++ show n
faultMessage (SpanFileOutside n) = "names no file of files, which has " ++ show n
faultMessage SpansNotAscending = "is not after the span before it"
faultMessage (InLayers LayersOutOfOrder) = "is not in its one order: each layer after its bases, the least name first among those that may come next"
faultMessage (InLayers BasesMisnamed) = "names bases other than the layers their names name"
faultMessage (InLayers (PgSchemaUnknownLayer _ n)) = "names no layer of this installation: " ++ n.text
faultMessage (InLayers (PgSchemaDuplicateLayer _ n)) = "maps a layer twice: " ++ n.text
faultMessage (InLayers (PgSchemaSameAsLayer _ n)) = "maps layer " ++ n.text ++ " to its own name (omit identity pgSchema bindings)"
faultMessage (InLayers PgSchemasOutOfOrder) = "is not in canonical order"

------------------------------------------------------------------------------------------------------------------------
-- The reading result
------------------------------------------------------------------------------------------------------------------------

||| A compile input read, or why its text is none (Grizzle.Json's Unreadable: its code, the JSON path of the first
||| offending node, relative to the compile input, and a message).
public export
data DescRead = Decoded CompileInput | NotDecoded Unreadable

refused : JsonPath -> DescFault -> DescRead
refused p f = NotDecoded (MkUnreadable (faultCode f) p (faultMessage f))

||| A refusal is no reading.
export
0 refusedIsNot : {0 i : CompileInput} -> refused p f = Decoded i -> Void
refusedIsNot Refl impossible

||| A reading of the compile input: a value, or a path and a fault.
public export
data Checked : Type -> Type where
  Holds : a -> Checked a
  Fails : JsonPath -> DescFault -> Checked a

public export
bindC : Checked a -> (a -> Checked b) -> Checked b
bindC (Holds x) f = f x
bindC (Fails p e) _ = Fails p e

public export
mapC : (a -> b) -> Checked a -> Checked b
mapC f (Holds x) = Holds (f x)
mapC _ (Fails p e) = Fails p e

public export
fromReading : Reading a -> Checked a
fromReading (Got x) = Holds x
fromReading (Bad p e) = Fails p (InNode e)

public export
fails : Here -> DescFault -> Checked a
fails h e = Fails (reverse h) e

------------------------------------------------------------------------------------------------------------------------
-- The sidecars
------------------------------------------------------------------------------------------------------------------------

||| A span as written: its line and column positive, its node and file not yet bounded.
public export
record RawSpan where
  constructor MkRawSpan
  column : PositiveInt
  file : SafeNat
  line : PositiveInt
  node : SafeNat

public export
rawSpanObj : Obj RawSpan
rawSpanObj =
  recordObj (descTs "NodeSpan" ["Where one node was built: its preorder index, its file's index in `files`, and a 1-based line and column."])
    (member "column" (SLeaf LPositive) $ member "file" (SLeaf LSafeNat) $ member "line" (SLeaf LPositive) $ member "node" (SLeaf LSafeNat) none)
    (\[c, f, l, n] => MkRawSpan c f l n) (\(MkRawSpan c f l n) => [c, f, l, n]) (\[_, _, _, _] => Refl)
    (\(MkRawSpan _ _ _ _) => Refl) Refl

||| Whether a span of node `n` follows the span of node `previous`.
public export
spanFollows : Lookup Nat -> Nat -> Bool
spanFollows (Found p) n = p < n
spanFollows Missing _ = True

mutual
  ||| The `i`th span on, after the span of node `previous`: each naming a node of the description's `nodes` and a file
  ||| of `files`, ascending by node.
  public export
  spanList : (nodes, files : Nat) -> Nat -> Lookup Nat -> List RawSpan -> Checked (List (NodeSpan nodes files))
  spanList _ _ _ _ [] = Holds []
  spanList nodes files i previous (r :: rest) =
    spanAt nodes files i previous r (checkBool (r.node.value < nodes)) (checkBool (r.file.value < files)) rest

  ||| The `i`th span, its node and file bounded, then the spans after it.
  public export
  spanAt : (nodes, files : Nat) -> Nat -> Lookup Nat -> (r : RawSpan) -> BoolCheck (r.node.value < nodes)
        -> BoolCheck (r.file.value < files) -> List RawSpan -> Checked (List (NodeSpan nodes files))
  spanAt nodes _ i _ _ (IsFalse _) _ _ = Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "node"] (SpanNodeOutside nodes)
  spanAt _ files i _ _ (IsTrue _) (IsFalse _) _ = Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "file"] (SpanFileOutside files)
  spanAt nodes files i previous (MkRawSpan c f l n) (IsTrue nb) (IsTrue fb) rest =
    if spanFollows previous n.value
      then bindC (spanList nodes files (S i) (Found n.value) rest) (\ss => Holds (MkNodeSpan n nb f fb l c :: ss))
      else Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "node"] SpansNotAscending

export
Uninhabited (Fails p e = Holds x) where
  uninhabited Refl impossible

||| Spans the reader admitted ascend by node.
public export
0 spanListAscends : (nodes, files, i : Nat) -> (prev : Lookup Nat) -> (rs : List RawSpan) -> (ss : List (NodeSpan nodes files))
                 -> spanList nodes files i prev rs = Holds ss -> spansAscend prev ss = True
spanListAscends nodes files i prev [] [] Refl = Refl
spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf with (checkBool (n.value < nodes))
  spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsFalse _ = absurd prf
  spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb with (checkBool (f.value < files))
    spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsFalse _ = absurd prf
    spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb with (spanList nodes files (S i) (Found n.value) rest) proof more
      spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) _ Refl | IsTrue nb | IsTrue fb | Holds ss' =
        spanListAscends nodes files (S i) (Found n.value) rest ss' more
      spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | Fails _ _ = absurd prf
    spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb with (p < n.value) proof lt
      spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | True with (spanList nodes files (S i) (Found n.value) rest) proof more
        spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) _ Refl | IsTrue nb | IsTrue fb | True | Holds ss' =
          rewrite lt in spanListAscends nodes files (S i) (Found n.value) rest ss' more
        spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | True | Fails _ _ = absurd prf
      spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | False = absurd prf

||| The span table from its files and its spans as written: each span bounded and the spans ascending (spanList), the
||| files' order the one their set's reading held.
public export
spansOf : (nodes : Nat) -> Here -> (files : List ProjectPath) -> (raws : List RawSpan) -> Checked (SpanTable nodes)
spansOf nodes h files raws with (spanList nodes (length files) 0 Missing raws) proof e
  spansOf nodes h files raws | Fails p f = Fails p f
  spansOf nodes h files raws | Holds spans = case checkBool (ascendingFrom AtFirst (fileNodes files)) of
    IsTrue ordered => Holds (MkSpanTable files spans ordered (spanListAscends nodes (length files) 0 Missing raws spans e))
    -- the set's reading held its order already: this is its proof, never a refusal
    IsFalse _ => fails (AtKey "files" :: h) (InNode SetOutOfOrder)

||| The span table of a description of `nodes` nodes: `files` a set of paths, `spans` a sequence of spans, ascending by
||| node, each naming a node of the description and a file of `files`.
public export
spanTable : (nodes : Nat) -> Here -> Json -> Checked (SpanTable nodes)
spanTable nodes h (JObject [(k1, fs), (k2, ss)]) =
  if k1 == "files" then
    (if k2 == "spans" then
       bindC (fromReading (decode KnotArms knotShape {v = Outer} (SList Set (SLeaf LProjectPath)) (AtKey "files" :: h) fs)) (\files =>
       bindC (fromReading (decode KnotArms knotShape (SList Sequence (SObj rawSpanObj)) (AtKey "spans" :: h) ss)) (\raws =>
       spansOf nodes h files raws))
     else fails h (InNode (MissingMember "spans")))
  else fails h (InNode (MissingMember "files"))
spanTable _ h (JObject _) = fails h (InNode (MissingMember "files"))
spanTable _ h _ = fails h (InNode NotObject)

------------------------------------------------------------------------------------------------------------------------
-- What the specs do not state
------------------------------------------------------------------------------------------------------------------------

||| A layer fault at its node: the layer, its name, its base, or its pgSchema binding (paths relative to the compile input).
public export
layerFails : LayerFault -> Checked a
layerFails f = fails (pathOf f) (InLayers f)
  where
    at : Nat -> Here
    at i = [AtIndex i, AtKey "schemas", AtKey descriptionMember]
    atPg : Nat -> Here
    atPg i = [AtIndex i, AtKey "pgSchemas", AtKey descriptionMember]
    pathOf : LayerFault -> Here
    pathOf (LayerRepeated i _) = AtKey "name" :: at i
    pathOf (BaseNotEarlier i b _) = AtIndex b :: AtKey "bases" :: at i
    pathOf (LayerUnreached i _) = at i
    pathOf LayersOutOfOrder = [AtKey "schemas", AtKey descriptionMember]
    pathOf BasesMisnamed = [AtKey "schemas", AtKey descriptionMember]
    pathOf (PgSchemaUnknownLayer i _) = AtKey "layer" :: atPg i
    pathOf (PgSchemaDuplicateLayer i _) = AtKey "layer" :: atPg i
    pathOf (PgSchemaSameAsLayer i _) = AtKey "pgSchema" :: atPg i
    pathOf PgSchemasOutOfOrder = [AtKey "pgSchemas", AtKey descriptionMember]

||| The top layer's name.
public export
topName : Stack (S n) -> Name
topName (_ :< top) = top.schema.name

||| A stack sealed as a description with its pgSchema layout, its first fault refused.
public export
sealOfWith : {n : Nat} -> (st : Stack (S n)) -> (pg : PgSchemaLayout)
          -> (r : Lookup LayerFault) -> firstLayerFault st = r
          -> (rp : Lookup LayerFault) -> pgSchemaFault st pg = rp
          -> (0 restacks : stackInOrder (itemsOf st) = Right (n ** st)) -> Checked SemanticDesc
sealOfWith st pg Missing p Missing qp rs = Holds (MkSemanticDesc st pg rs p qp)
sealOfWith _ _ (Found f) _ _ _ _ = layerFails f
sealOfWith _ _ Missing _ (Found f) _ _ = layerFails f

||| A stack sealed as a description, its first fault refused.
public export
sealOf : {n : Nat} -> (st : Stack (S n)) -> (r : Lookup LayerFault) -> firstLayerFault st = r
     -> (0 restacks : stackInOrder (itemsOf st) = Right (n ** st)) -> Checked SemanticDesc
sealOf st r p rs = sealOfWith st OwnPgSchemas r p Missing Refl rs

||| The description as written, stacked: its layers in the order written, each base naming an earlier layer, the root
||| the last layer and reaching every layer, the layers in their one order.
public export
stackDesc : RawDesc -> Checked SemanticDesc
stackDesc (MkRawDesc root ss) with (stackInOrder ss) proof e
  stackDesc (MkRawDesc root ss) | Left f = layerFails f
  stackDesc (MkRawDesc root ss) | Right (n ** st) =
    if (topName st).text == root.text then sealOf st (firstLayerFault st) Refl (restackOf ss n st e)
    else fails [AtKey "root", AtKey descriptionMember] (RootNotLast (topName st))

||| A description with explicit pgSchema bindings, stacked and checked.
public export
stackDescMapped : MappedRawDesc -> Checked SemanticDesc
stackDescMapped (MkMappedRawDesc bs root ss) with (stackInOrder ss) proof e
  stackDescMapped (MkMappedRawDesc bs root ss) | Left f = layerFails f
  stackDescMapped (MkMappedRawDesc bs root ss) | Right (n ** st) =
    if (topName st).text == root.text
      then sealOfWith st (MappedPgSchemas bs) (firstLayerFault st) Refl (pgSchemaFault st (MappedPgSchemas bs)) Refl (restackOf ss n st e)
      else fails [AtKey "root", AtKey descriptionMember] (RootNotLast (topName st))

||| Either wire form of the description, stacked and checked.
public export
stackDescForm : RawDescForm -> Checked SemanticDesc
stackDescForm (RawOwn raw) = stackDesc raw
stackDescForm (RawMapped raw) = stackDescMapped raw

------------------------------------------------------------------------------------------------------------------------
-- The reader
------------------------------------------------------------------------------------------------------------------------

||| An object of the compile input read at its path, as a reading.
public export
readOf : Obj a -> Here -> Json -> Reading a
readOf o h j = decode KnotArms knotShape (SObj o) h j

||| An object of the compile input read at its path. Opaque, so a proof over a whole compile input never unfolds an
||| object's reader (readObjIs states it).
export
readObj : Obj a -> Here -> Json -> Checked a
readObj o h j = fromReading (readOf o h j)

export
0 readObjIs : (o : Obj a) -> (h : Here) -> (j : Json) -> readObj o h j = fromReading (readOf o h j)
readObjIs o h j = Refl

||| Reads the description object in either wire form: with `pgSchemas` when its first member is `"pgSchemas"`, else plain.
public export
readDescForm : Here -> Json -> Checked RawDescForm
readDescForm h j@(JObject ((k, _) :: _)) =
  if k == "pgSchemas" then mapC RawMapped (readObj mappedDescriptionObj h j)
  else mapC RawOwn (readObj descriptionObj h j)
readDescForm h j = mapC RawOwn (readObj descriptionObj h j)

||| The compile input's members after its envelope, in canonical order: `description`, `emit`, `format`, `spans`,
||| `version`.
public export
input : List (String, Json) -> Checked CompileInput
input [(k1, dj), (k2, ej), (k3, _), (k4, sj), (k5, _)] =
  if andB (k1 == "description") (andB (k2 == "emit") (andB (k3 == "format") (andB (k4 == "spans") (k5 == "version")))) then
  bindC (readDescForm [AtKey descriptionMember] dj) (\raw => bindC (readObj emitMapObj [AtKey "emit"] ej) (\e =>
  bindC (stackDescForm raw) (\d => bindC (spanTable (descNodes d) [AtKey "spans"] sj) (\t => Holds (MkCompileInput d t e)))))
  else Fails [] (InNode (MissingMember (missingOf ["description", "emit", "format", "spans", "version"] [k1, k2, k3, k4, k5])))
  where
    missingOf : List String -> List String -> String
    missingOf (k :: ks) (m :: rest) = if k == m then missingOf ks rest else k
    missingOf (k :: _) [] = k
    missingOf [] _ = "version"
input ms = Fails [] (InNode (MissingMember (missingOf ["description", "emit", "format", "spans", "version"] (map fst ms))))
  where
    missingOf : List String -> List String -> String
    missingOf (k :: ks) (m :: rest) = if k == m then missingOf ks rest else k
    missingOf (k :: _) [] = k
    missingOf [] _ = "version"


||| Reads a compile input from its parsed value: `GZ0002` for another format or version, `GZ0001` for anything else
||| that is not the canonical value of a compile input of this version.
public export
decodeDesc : Json -> DescRead
decodeDesc j@(JObject ms) = case (memberNamed "format" ms, memberNamed "version" ms) of
  (Missing, _) => refused [] (InNode (MissingMember "format"))
  (Found (JString f), v) =>
    if f /= formatName then refused [AtKey "format"] (WrongFormat f)
    else case v of
      Missing => refused [] (InNode (MissingMember "version"))
      Found (JInt n) =>
        if not (isSafeInteger n) then refused [AtKey "version"] (InNode OutsideSafeRange)
        else if n /= formatVersion then refused [AtKey "version"] (WrongVersion n)
        else readInput
      Found _ => refused [AtKey "version"] (InNode NotInteger)
  (Found _, _) => refused [AtKey "format"] (InNode NotText)
  where
    readInput : DescRead
    readInput = case input ms of
      Fails p e => refused p e
      Holds i => Decoded i
decodeDesc _ = refused [] (InNode NotObject)

||| Reads a compile input from its bytes: one canonical JSON text (Grizzle.Json.readCanonical refuses whitespace,
||| escapes, member order, strings not NFC and integers outside the safe range at their path), then the compile input.
export
decodeInputBytes : Bytes -> DescRead
decodeInputBytes bs = case readCanonical bs of
  NotCanonical p f => NotDecoded (MkUnreadable NonCanonical p (jsonFaultText f))
  Canonical j => decodeDesc j

||| A description read alone (a committed snapshot holds its installation's): its value, which is canonical
||| (Grizzle.Desc.Canonical: what the spec reads and the layer order admits, Encode.encodeDescJson writes back), else
||| the first node that is not and why.
export
decodeDescription : Json -> Either (JsonPath, String) SemanticDesc
decodeDescription j =
  case bindC (readDescForm [] j) stackDescForm of
  Fails p e => Left (p, faultMessage e)
  Holds d => Right d
