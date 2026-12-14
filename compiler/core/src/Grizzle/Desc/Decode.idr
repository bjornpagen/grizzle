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
  ||| A second layer of a name.
  LayerRepeated : Name -> DescFault
  ||| A base naming no earlier layer.
  BaseNotEarlier : Name -> DescFault
  ||| The root naming another layer than the last.
  RootNotLast : (last : Name) -> DescFault
  ||| A layer the root does not reach.
  LayerUnreached : Name -> DescFault
  ||| A span naming no node of the description, which has `nodes`.
  SpanNodeOutside : (nodes : Nat) -> DescFault
  ||| A span naming no file of `files`, which has `files`.
  SpanFileOutside : (files : Nat) -> DescFault
  ||| A span not after the span before it.
  SpansNotAscending : DescFault
  ||| Layers in another order than their one order (each after its bases, the least name first among those that may
  ||| come next).
  LayersOutOfOrder : DescFault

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
wireMessage EmptyNonEmpty = "is empty, a NonEmpty array"
wireMessage SetOutOfOrder = "is before the element before it, in a set"
wireMessage SetRepeats = "repeats the element before it, in a set"
wireMessage (TupleArity k n) = "holds " ++ show n ++ " values for a heading of " ++ show k

||| A fault's message, written once, here at the boundary.
faultMessage : DescFault -> String
faultMessage (InNode w) = wireMessage w
faultMessage (WrongFormat f) = "is not " ++ formatName ++ ": " ++ f
faultMessage (WrongVersion _) = "is not version " ++ show formatVersion
faultMessage (LayerRepeated n) = "names a second layer " ++ n.text
faultMessage (BaseNotEarlier n) = "names no earlier layer: " ++ n.text
faultMessage (RootNotLast n) = "is not the last layer, " ++ n.text
faultMessage (LayerUnreached n) = "is a layer the root does not reach: " ++ n.text
faultMessage (SpanNodeOutside n) = "names no node of the description, which has " ++ show n
faultMessage (SpanFileOutside n) = "names no file of files, which has " ++ show n
faultMessage SpansNotAscending = "is not after the span before it"
faultMessage LayersOutOfOrder = "is not in its one order: each layer after its bases, the least name first among those that may come next"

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
  recordObj (member "column" (SLeaf LPositive) $ member "file" (SLeaf LSafeNat) $ member "line" (SLeaf LPositive) $ member "node" (SLeaf LSafeNat) none)
    (\[c, f, l, n] => MkRawSpan c f l n) (\(MkRawSpan c f l n) => [c, f, l, n]) (\[_, _, _, _] => Refl)
    (\(MkRawSpan _ _ _ _) => Refl) Refl

||| A Fin found below a bound, one bound higher.
public export
succFound : Lookup (Fin b) -> Lookup (Fin (S b))
succFound (Found i) = Found (FS i)
succFound Missing = Missing

||| An index below a bound, as a Fin of it.
public export
finBelow : (bound : Nat) -> Nat -> Lookup (Fin bound)
finBelow Z _ = Missing
finBelow (S _) Z = Found FZ
finBelow (S b) (S k) = succFound (finBelow b k)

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
  spanList nodes files i previous (r :: rest) = spanAt nodes files i previous r (finBelow nodes r.node.value) (finBelow files r.file.value) rest

  ||| The `i`th span, its node and file bounded, then the spans after it.
  public export
  spanAt : (nodes, files : Nat) -> Nat -> Lookup Nat -> RawSpan -> Lookup (Fin nodes) -> Lookup (Fin files) -> List RawSpan
        -> Checked (List (NodeSpan nodes files))
  spanAt nodes _ i _ _ Missing _ _ = Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "node"] (SpanNodeOutside nodes)
  spanAt _ files i _ _ (Found _) Missing _ = Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "file"] (SpanFileOutside files)
  spanAt nodes files i previous (MkRawSpan c f l n) (Found node) (Found file) rest =
    if spanFollows previous n.value
      then bindC (spanList nodes files (S i) (Found n.value) rest) (\ss => Holds (MkNodeSpan node file l c :: ss))
      else Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "node"] SpansNotAscending

export
Uninhabited (Missing = Found x) where
  uninhabited Refl impossible

export
Uninhabited (Fails p e = Holds x) where
  uninhabited Refl impossible

||| A Fin found below a bound is the index it was found for.
public export
0 finBelowIs : (b, k : Nat) -> (x : Fin b) -> finBelow b k = Found x -> finToNat x = k
finBelowIs Z _ _ prf = absurd prf
finBelowIs (S _) Z FZ Refl = Refl
finBelowIs (S b) (S k) x prf with (finBelow b k) proof e
  finBelowIs (S b) (S k) (FS y) Refl | Found y = cong S (finBelowIs b k y e)
  finBelowIs (S b) (S k) x prf | Missing = absurd prf

0 ascFirst : (node : Fin m) -> (v : Nat) -> finToNat node = v -> (file : Fin f) -> (l, c : PositiveInt) -> (ss : List (NodeSpan m f))
          -> spansAscend (Found v) ss = True -> spansAscend Missing (MkNodeSpan node file l c :: ss) = True
ascFirst node _ Refl file l c ss rest = rest

0 ascNext : (p : Nat) -> (node : Fin m) -> (v : Nat) -> finToNat node = v -> (p < v) = True -> (file : Fin f) -> (l, c : PositiveInt)
         -> (ss : List (NodeSpan m f)) -> spansAscend (Found v) ss = True -> spansAscend (Found p) (MkNodeSpan node file l c :: ss) = True
ascNext p node _ Refl lt file l c ss rest = rewrite lt in rest

||| Spans the reader admitted ascend by node.
public export
0 spanListAscends : (nodes, files, i : Nat) -> (prev : Lookup Nat) -> (rs : List RawSpan) -> (ss : List (NodeSpan nodes files))
                 -> spanList nodes files i prev rs = Holds ss -> spansAscend prev ss = True
spanListAscends nodes files i prev [] [] Refl = Refl
spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf with (finBelow nodes n.value) proof en
  spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Missing = absurd prf
  spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node with (finBelow files f.value)
    spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node | Missing = absurd prf
    spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) ss prf | Found node | Found file with (spanList nodes files (S i) (Found n.value) rest) proof more
      spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) _ Refl | Found node | Found file | Holds ss' =
        ascFirst node n.value (finBelowIs nodes n.value node en) file l c ss' (spanListAscends nodes files (S i) (Found n.value) rest ss' more)
      spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) ss prf | Found node | Found file | Fails _ _ = absurd prf
    spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | Found node | Found file with (p < n.value) proof lt
      spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | Found node | Found file | True with (spanList nodes files (S i) (Found n.value) rest) proof more
        spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) _ Refl | Found node | Found file | True | Holds ss' =
          ascNext p node n.value (finBelowIs nodes n.value node en) lt file l c ss' (spanListAscends nodes files (S i) (Found n.value) rest ss' more)
        spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | Found node | Found file | True | Fails _ _ = absurd prf
      spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | Found node | Found file | False = absurd prf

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

||| The layers' structure: names distinct, each base an earlier layer, the root the last layer and reaching every
||| layer. Paths are relative to the compile input.
public export
layers : SemanticDesc -> Checked ()
layers d =
  let ss = neToList d.schemas in
  bindC (distinctLayers ss 0 []) (\() => bindC (lastIsRoot ss) (\() => reached ss))
  where
    at : Nat -> Here
    at i = [AtIndex i, AtKey "schemas", AtKey descriptionMember]

    basesEarlier : Nat -> Nat -> List String -> List Name -> Checked ()
    basesEarlier _ _ _ [] = Holds ()
    basesEarlier i b before (n :: ns) =
      if elem n.text before then basesEarlier i (S b) before ns
      else fails (AtIndex b :: AtKey "bases" :: at i) (BaseNotEarlier n)

    distinctLayers : List SchemaDesc -> Nat -> List String -> Checked ()
    distinctLayers [] _ _ = Holds ()
    distinctLayers (s :: rest) i before =
      if elem s.name.text before then fails (AtKey "name" :: at i) (LayerRepeated s.name)
      else bindC (basesEarlier i 0 before s.bases) (\() => distinctLayers rest (S i) (s.name.text :: before))

    lastIsRoot : List SchemaDesc -> Checked ()
    lastIsRoot ss = case reverse ss of
      (s :: _) => if s.name.text == d.root.text then Holds ()
                  else fails [AtKey "root", AtKey descriptionMember] (RootNotLast s.name)
      [] => Holds ()

    basesOf : List SchemaDesc -> String -> List String
    basesOf [] _ = []
    basesOf (s :: rest) n = if s.name.text == n then map (.text) s.bases else basesOf rest n

    ||| The layers the root reaches; fuel: each round adds a layer or ends, so the layers' count suffices.
    reach : Nat -> List SchemaDesc -> List String -> List String -> List String
    reach Z _ seen _ = seen
    reach (S k) ss seen [] = seen
    reach (S k) ss seen (n :: todo) =
      if elem n seen then reach k ss seen todo else reach k ss (n :: seen) (basesOf ss n ++ todo)

    unreached : List String -> Nat -> List SchemaDesc -> Checked ()
    unreached _ _ [] = Holds ()
    unreached seen i (s :: rest) =
      if elem s.name.text seen then unreached seen (S i) rest else fails (at i) (LayerUnreached s.name)

    reached : List SchemaDesc -> Checked ()
    reached ss = let n = length ss in unreached (reach (S (n * n)) ss [] [d.root.text]) 0 ss

------------------------------------------------------------------------------------------------------------------------
-- The reader
------------------------------------------------------------------------------------------------------------------------

||| The compile input's members after its envelope, in canonical order: `description`, `emit`, `format`, `spans`,
||| `version`.
public export
input : List (String, Json) -> Checked CompileInput
input [(k1, dj), (k2, ej), (k3, _), (k4, sj), (k5, _)] =
  if andB (k1 == "description") (andB (k2 == "emit") (andB (k3 == "format") (andB (k4 == "spans") (k5 == "version")))) then
  bindC (fromReading (decode KnotArms knotShape (SObj descriptionObj) [AtKey descriptionMember] dj)) (\d =>
  bindC (fromReading (decode KnotArms knotShape (SObj emitMapObj) [AtKey "emit"] ej)) (\e =>
  bindC (spanTable (objectCount dj) [AtKey "spans"] sj) (\t => Holds (MkCompileInput d (objectCount dj) t e))))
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

||| The layers in their one order.
public export
layerOrder : SemanticDesc -> Checked ()
layerOrder d = case inLayerOrder d.schemas of
  True => Holds ()
  False => fails [AtKey "schemas", AtKey descriptionMember] LayersOutOfOrder

||| The compile input after its envelope: every member read from its spec, then the facts across nodes.
public export
checkInput : List (String, Json) -> Checked CompileInput
checkInput ms =
  bindC (input ms) (\i =>
  bindC (layers i.description) (\() =>
  bindC (layerOrder i.description) (\() => Holds i)))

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
    readInput = case checkInput ms of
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
  case bindC (fromReading (decode KnotArms knotShape (SObj descriptionObj) [] j)) (\d =>
       bindC (layers d) (\_ => bindC (layerOrder d) (\_ => Holds d))) of
  Fails p e => Left (p, faultMessage e)
  Holds d => Right d
