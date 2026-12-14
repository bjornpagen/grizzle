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
  ||| A node the specs accept that differs from its canonical value, which is this.
  NotCanonicalValue : Json -> DescFault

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

cut : String -> String
cut s = if length s <= 200 then s else substr 0 200 s ++ "..."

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
faultMessage (NotCanonicalValue j) = "is not canonical; its canonical value is " ++ cut (printJson j)

------------------------------------------------------------------------------------------------------------------------
-- The reading result
------------------------------------------------------------------------------------------------------------------------

||| A compile input read, or why its text is none (Grizzle.Json's Unreadable: its code, the JSON path of the first
||| offending node, relative to the compile input, and a message).
public export
data DescRead = Decoded CompileInput | NotDecoded Unreadable

refused : JsonPath -> DescFault -> DescRead
refused p f = NotDecoded (MkUnreadable (faultCode f) p (faultMessage f))

||| A reading of the compile input: a value, or a path and a fault.
data Checked : Type -> Type where
  Holds : a -> Checked a
  Fails : JsonPath -> DescFault -> Checked a

bindC : Checked a -> (a -> Checked b) -> Checked b
bindC (Holds x) f = f x
bindC (Fails p e) _ = Fails p e

fromReading : Reading a -> Checked a
fromReading (Got x) = Holds x
fromReading (Bad p e) = Fails p (InNode e)

fails : Here -> DescFault -> Checked a
fails h e = Fails (reverse h) e

------------------------------------------------------------------------------------------------------------------------
-- The sidecars
------------------------------------------------------------------------------------------------------------------------

||| A span's members, before its line and column are checked positive.
spanShape : Shape Outer (Nat, Nat, Nat, Nat) [[Nat, Nat, Nat, Nat]]
spanShape = Record (member "column" (SLeaf LNat) $ member "file" (SLeaf LNat) $ member "line" (SLeaf LNat) $
                    member "node" (SLeaf LNat) none) (\[c, f, l, n] => (c, f, l, n))

nodeSpan : Here -> Json -> Checked NodeSpan
nodeSpan h (JObject ms) = bindC (fromReading (decodeShape KnotArms knotShape spanShape h ms)) (\(c, f, l, n) =>
  case (checkBool (1 <= l), checkBool (1 <= c)) of
    (IsTrue lp, IsTrue cp) => Holds (MkNodeSpan n f l c lp cp)
    (IsFalse _, _) => fails (AtKey "line" :: h) (InNode NotPositive)
    (_, IsFalse _) => fails (AtKey "column" :: h) (InNode NotPositive))
nodeSpan h _ = fails h (InNode NotObject)

spanList : Here -> Nat -> List Json -> Checked (List NodeSpan)
spanList _ _ [] = Holds []
spanList h i (j :: js) = bindC (nodeSpan (AtIndex i :: h) j) (\s => bindC (spanList h (S i) js) (\ss => Holds (s :: ss)))

||| The span table: `files` a set of paths, `spans` a sequence of spans.
spanTable : Here -> Json -> Checked SpanTable
spanTable h (JObject [("files", fs), ("spans", JArray ss)]) =
  bindC (fromReading (decode KnotArms knotShape {v = Outer} (setOf (SLeaf LProjectPath)) (AtKey "files" :: h) fs)) (\files =>
  bindC (spanList (AtKey "spans" :: h) 0 ss) (\spans => Holds (MkSpanTable files spans)))
spanTable h (JObject [("files", _), ("spans", _)]) = fails (AtKey "spans" :: h) (InNode NotArray)
spanTable h (JObject _) = fails h (InNode (MissingMember "files"))
spanTable h _ = fails h (InNode NotObject)

------------------------------------------------------------------------------------------------------------------------
-- What the specs do not state
------------------------------------------------------------------------------------------------------------------------

orElse : Lookup a -> Lookup a -> Lookup a
orElse (Found x) _ = Found x
orElse Missing y = y

-- The first node at which the input differs from its canonical value, and that node's canonical value: the path of
-- the first offending node in the input's order.
mutual
  firstDifference : Here -> Json -> Json -> Lookup (JsonPath, Json)
  firstDifference h (JObject as) (JObject bs) = members h as bs
    where
      members : Here -> List (String, Json) -> List (String, Json) -> Lookup (JsonPath, Json)
      members _ [] [] = Missing
      members h' ((k, a) :: as') ((k', b) :: bs') =
        if k /= k' then Found (reverse h', JObject bs)
        else orElse (firstDifference (AtKey k :: h') a b) (members h' as' bs')
      members h' _ _ = Found (reverse h', JObject bs)
  firstDifference h (JArray as) (JArray bs) = elems 0 as bs
    where
      elems : Nat -> List Json -> List Json -> Lookup (JsonPath, Json)
      elems _ [] [] = Missing
      elems i (a :: as') (b :: bs') = orElse (firstDifference (AtIndex i :: h) a b) (elems (S i) as' bs')
      elems _ _ _ = Found (reverse h, JArray bs)
  firstDifference h (JString a) (JString b) = if a == b then Missing else Found (reverse h, JString b)
  firstDifference h (JInt a) (JInt b) = if a == b then Missing else Found (reverse h, JInt b)
  firstDifference h (JBool a) (JBool b) = if a == b then Missing else Found (reverse h, JBool b)
  firstDifference h _ b = Found (reverse h, b)

||| The layers' structure: names distinct, each base an earlier layer, the root the last layer and reaching every
||| layer. Paths are relative to the compile input.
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

||| Every span names a node of the description and a file of `files`, ascending by node, each node once.
spansValid : Nat -> SpanTable -> Checked ()
spansValid nodes t = go 0 Missing t.spans
  where
    files : Nat
    files = length t.files
    at : Nat -> Here
    at i = [AtIndex i, AtKey "spans", AtKey "spans"]
    go : Nat -> Lookup Nat -> List NodeSpan -> Checked ()
    go _ _ [] = Holds ()
    go i previous (s :: rest) =
      if s.node >= nodes then fails (AtKey "node" :: at i) (SpanNodeOutside nodes)
      else if s.file >= files then fails (AtKey "file" :: at i) (SpanFileOutside files)
      else case previous of
        Found p => if s.node <= p then fails (AtKey "node" :: at i) SpansNotAscending else go (S i) (Found s.node) rest
        Missing => go (S i) (Found s.node) rest

------------------------------------------------------------------------------------------------------------------------
-- The reader
------------------------------------------------------------------------------------------------------------------------

||| The compile input's members after its envelope, in canonical order: `description`, `emit`, `format`, `spans`,
||| `version`.
input : List (String, Json) -> Checked (CompileInput, Json)
input [("description", dj), ("emit", ej), ("format", _), ("spans", sj), ("version", _)] =
  bindC (fromReading (decode KnotArms knotShape (SObj descriptionObj) [AtKey descriptionMember] dj)) (\d =>
  bindC (fromReading (decode KnotArms knotShape (SObj emitMapObj) [AtKey "emit"] ej)) (\e =>
  bindC (spanTable [AtKey "spans"] sj) (\t => Holds (MkCompileInput d t e, dj))))
input ms = Fails [] (InNode (MissingMember (missingOf ["description", "emit", "format", "spans", "version"] (map fst ms))))
  where
    missingOf : List String -> List String -> String
    missingOf (k :: ks) (m :: rest) = if k == m then missingOf ks rest else k
    missingOf (k :: _) [] = k
    missingOf [] _ = "version"

||| Reads a compile input from its parsed value: `GZ0002` for another format or version, `GZ0001` for anything else
||| that is not the canonical value of a compile input of this version.
export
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
      Holds (i, source) =>
        case firstDifference [] j (encodeInputJson i) of
          Found (p, canonical) => refused p (NotCanonicalValue canonical)
          Missing => case layers i.description of
            Fails p e => refused p e
            Holds () => case spansValid (objectCount source) i.spans of
              Fails p e => refused p e
              Holds () => Decoded i
decodeDesc _ = refused [] (InNode NotObject)

||| Reads a compile input from its bytes: one canonical JSON text (Grizzle.Json.readCanonical refuses whitespace,
||| escapes, member order, strings not NFC and integers outside the safe range at their path), then the compile input.
export
decodeInputBytes : Bytes -> DescRead
decodeInputBytes bs = case readCanonical bs of
  NotCanonical p f => NotDecoded (MkUnreadable NonCanonical p (jsonFaultText f))
  Canonical j => decodeDesc j

||| A description read alone (a committed snapshot holds its installation's): its value when the JSON is its canonical
||| value (Encode.encodeDescJson), else the first node that is not and why.
export
decodeDescription : Json -> Either (JsonPath, String) SemanticDesc
decodeDescription j =
  case bindC (fromReading (decode KnotArms knotShape (SObj descriptionObj) [] j)) (\d => bindC (layers d) (\_ => Holds d)) of
  Fails p e => Left (p, faultMessage e)
  Holds d => case firstDifference [] j (encodeDescJson d) of
    Found (p, _) => Left (p, "is not canonical")
    Missing => Right d
