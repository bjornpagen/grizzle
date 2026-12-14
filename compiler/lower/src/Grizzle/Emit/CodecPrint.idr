||| The codec printers (lane T2-CODECS): every decoder, encoder, key, cursor and JSON codec a generated module holds,
||| printed from the wire layouts Grizzle.Emit.Contract states and the program view Grizzle.Emit.Codecs keeps (names,
||| types, scalar wires, input roots, claims).
|||
||| Every codec is straight-line: a decoder reads a row's cells into one object literal, an encoder checks (NFC, byte
||| bounds, the input's byte budget) and refuses with the member's path before any I/O. No codec checks a pattern or a
||| value domain (PostgreSQL's domain CHECK does), keeps state, or holds a DFA table.
module Grizzle.Emit.CodecPrint

import Data.List
import Data.List1
import Data.String
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Refusal
import Data.Vect
import Grizzle.Emit.Contract
import Grizzle.Json
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Emit.Codecs

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Decoders: a row's text cells to fixed-shape object literals

cellOf : TsExpr -> Nat -> TsExpr
cellOf row i = ERun KitAt [row, natExpr i]

mutual
  ||| The value of one text cell: `R.wire.<reader>(cell)`; a pattern refinement type's text narrowed once by
  ||| `R.kit.narrow` and the module's guard for it (sound: the column is the domain, whose CHECK held when the row was
  ||| written); a refinement type without a pattern is its base's value; a composite parsed once (`R.kit.composite`) and
  ||| read into its fields by position; an array element-wise; a sum by its tag (`R.kit.sum`: field 0 the tag, the
  ||| arm's fields after it).
  export
  readCell : Wire -> TsExpr -> TsExpr
  readCell (Domain d w) cell = case pattern d of
    Pattern _ => ERun KitNarrow [readCell w cell, EName (guardName d)]
    NoPattern => readCell w cell
  readCell (Scalar s)       cell = ERun (WireRead (Fixed (fixedOf s))) [cell]
  readCell (Text _)         cell = ERun (WireRead ReadText) [cell]
  readCell (Bytea _)        cell = ERun (WireRead ReadBytea) [cell]
  readCell (Record _ fs)    cell =
    ERun KitComposite [cell, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))]
  readCell (Array w)        cell =
    ECall (EProp (ERun WireArray [cell]) "map") [EArrow [param "e"] (readCell w (local "e"))]
  readCell (Sum (a ::: as)) cell = ERun KitSum [cell, EObject (armReader a :: armReaders as)]

  ||| The members of `fields`, member n read from cell n of `row` (an expression of `Cells`).
  export
  readFields : List (String, Wire) -> TsExpr -> List (String, TsExpr)
  readFields fs row = go 0 fs
    where
      go : Nat -> List (String, Wire) -> List (String, TsExpr)
      go _ [] = []
      go i ((k, w) :: rest) = (k, readCell w (cellOf row i)) :: go (S i) rest

  ||| An arm's reader: the arm's fields, the sum's fields after its tag.
  armReader : (String, List (String, Wire)) -> (String, TsExpr)
  armReader (tag, fs) = (tag, EArrow [paramFor fs "a"] (EObject (("tag", EString tag) :: readFields fs (local "a"))))

  armReaders : List (String, List (String, Wire)) -> List (String, TsExpr)
  armReaders [] = []
  armReaders (a :: as) = armReader a :: armReaders as

||| One row's decoder: `(r) => ({ ... })`, what `Page.decode` and `Watch.decode` are.
export
rowDecoder : RowSource -> List (String, Wire) -> TsExpr
rowDecoder Columns   fs = EArrow [paramFor fs "r"] (EObject (readFields fs (local "r")))
rowDecoder OneRecord fs =
  EArrow [param "r"]
    (ERun KitComposite [cellOf (local "r") 0, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))])

||| A read's decoder over every row: `R.kit.one(rows, f)` (exactly one row, else a defect) or `rows.map(f)` (the
||| rows in result-key order, which the statement's ORDER BY fixed).
export
rowsDecoder : Cardinality -> RowSource -> List (String, Wire) -> TsExpr
rowsDecoder One  src fs = EArrow [param "rows"] (ERun KitOne [local "rows", rowDecoder src fs])
rowsDecoder Many src fs = EArrow [param "rows"] (ECall (EProp (local "rows") "map") [rowDecoder src fs])

-- ---------------------------------------------------------------------------------------------------------------
-- Encoders: an input to its parameters, checked before any I/O

||| Where a written value goes: a statement's own parameter (bytes bound in binary), or a field or element of a
||| composite or array literal (bytes as their `\\x` hex text, since a literal is text).
public export
data ValueSite : Type where
  AsParam   : ValueSite
  InLiteral : ValueSite

||| A refused member's path: known when the encoder is printed, or under an element whose index only the runtime
||| knows (`c.rows` and `c.array` hand their element writer its path, `q`, the outer path and the index).
public export
data MemberPath : Type where
  Static : List String -> MemberPath
  Under  : TsName -> List String -> MemberPath

public export
pathExpr : MemberPath -> TsExpr
pathExpr (Static p)  = strings p
pathExpr (Under q p) = case p of
  [] => EName q
  _  => ECall (EProp (EName q) "concat") [strings p]

child : MemberPath -> String -> MemberPath
child (Static p)  k = Static (p ++ [k])
child (Under q p) k = Under q (p ++ [k])

||| A scalar's check on any kit: a text by its byte bound and, unless the compiler proved it NFC-closed, NFC
||| (`c.text`; `c.textNfc` checks the bound alone), bytes by their bound (`c.bytea`), or a fixed scalar by its tag.
public export
data ScalarCall : Kit -> Type where
  Bounded     : Method k 3 -> Bits64 -> ScalarCall k
  ||| A numeric of a declared typmod: `c.numeric(value, precision, scale, path)`.
  NumericCall : (precision : Bits32) -> (scale : Int32) -> ScalarCall k
  FixedCall   : FixedTag -> ScalarCall k

public export
scalarCall : ScalarWire -> ScalarCall k
scalarCall (TextOf (MkTextFacts bytes CheckNfc))  = Bounded MText bytes
scalarCall (TextOf (MkTextFacts bytes ProvedNfc)) = Bounded MTextNfc bytes
scalarCall (ByteaOf bytes) = Bounded MBytea bytes
scalarCall (ScalarOf (WNumeric (NumericFixed p sc))) = NumericCall p sc
scalarCall (ScalarOf s)    = FixedCall (fixedOf s)
scalarCall (DomainOf _ w)  = scalarCall w

||| A scalar's check and value on an encoder's or a JSON reader's kit, which check every fixed scalar
||| (`c.<tag>(value, path)`). Every byte counts toward the input's budget, which `R.kit.encode` and `R.json.decode` hold.
public export
writeScalar : (k : Kit) -> (0 _ : NotCopy k) -> ScalarWire -> TsExpr -> MemberPath -> TsExpr
writeScalar k nc w v p = case scalarCall {k} w of
  Bounded m bytes  => EKit m [v, bits64Expr bytes, pathExpr p]
  NumericCall pr sc => EKit {k} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p]
  FixedCall t      => EKit (MScalar t (EveryScalar nc)) [v, pathExpr p]

||| A COPY column's check and binary form (`c.<tag>(value, path)` on CopyCheck), under the budget `R.kit.copy` holds; a
||| fixed scalar the runtime writes in no binary form is an ICE naming it (inet, cidr, money).
public export
copyScalar : ScalarWire -> TsExpr -> MemberPath -> Outcome TsExpr
copyScalar w v p = case scalarCall {k = CopyKit} w of
  Bounded m bytes  => Done (EKit m [v, bits64Expr bytes, pathExpr p])
  NumericCall pr sc => Done (EKit {k = CopyKit} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p])
  FixedCall t      => case binaryWriter t of
    Writes b     => Done (EKit (MScalar t (Binary b)) [v, pathExpr p])
    NoBinaryOf n => Internal (MkIce ("Emit.Codecs: a COPY column of " ++ n ++ ", which the runtime writes in no binary form"))

mutual
  ||| One member's check and parameter text on an encoder's kit: a scalar's (`writeScalar`), but bytes and a digest
  ||| inside a literal are their `\\x` text (`c.byteaText`, `c.sha256Text`). A composite is the literal of its fields'
  ||| texts, an array of its elements' (`c.array` hands each element its path), a sum of its tag and its arm's fields
  ||| (`c.sumOf` dispatches on the value's tag). Every refusal carries the member's path.
  public export
  writeParam : ValueSite -> Wire -> TsExpr -> MemberPath -> TsExpr
  writeParam InLiteral (Bytea bytes)    v p = EKit MByteaText [v, bits64Expr bytes, pathExpr p]
  writeParam InLiteral (Scalar WSha256) v p = EKit MSha256Text [v, pathExpr p]
  writeParam _ (Text f)         v p = writeScalar EncodeKit EncodeNotCopy (TextOf f) v p
  writeParam AsParam (Bytea b)  v p = writeScalar EncodeKit EncodeNotCopy (ByteaOf b) v p
  writeParam _ (Scalar s)       v p = writeScalar EncodeKit EncodeNotCopy (ScalarOf s) v p
  writeParam pl (Domain _ w)    v p = writeParam pl w v p
  writeParam _ (Record _ fs)    v p = EKit MRecord [EArray (writeFields p fs v)]
  writeParam _ (Array w)        v p =
    EKit MArray
      [v, pathExpr p, EKitArrow [param "v"] UsesKit [param "q"] (writeParam InLiteral w (local "v") (Under (param "q") []))]
  writeParam _ (Sum (a ::: as)) v p = EKit MSumOf [v, EObject (armWriter p a :: armWriters p as)]

  ||| A composite's fields, each in a literal, its path the composite's and the field's name.
  public export
  writeFields : MemberPath -> List (String, Wire) -> TsExpr -> List TsExpr
  writeFields _ [] _ = []
  writeFields p ((k, w) :: fs) v = writeParam InLiteral w (EProp v k) (child p k) :: writeFields p fs v

  armWriter : MemberPath -> (String, List (String, Wire)) -> (String, TsExpr)
  armWriter p (tag, fs) = (tag, EKitArrow [paramFor fs "a"] (kitUseFor fs) [] (EArray (writeFields p fs (local "a"))))

  armWriters : MemberPath -> List (String, List (String, Wire)) -> List (String, TsExpr)
  armWriters _ [] = []
  armWriters p (a :: as) = armWriter p a :: armWriters p as

||| One `$n`'s writer (`c.rows`: the server resolves its type from the function's signature; `c.limit`, `c.after`,
||| `c.position`, `c.array` of the changed keys).
export
paramExpr : {root : InputRoot} -> RootParam root -> TsExpr
paramExpr (Member p w) = writeParam AsParam w (pathOf (rootExpr root) p) (Static p)
paramExpr (Rows p _ fs) =
  EKit MRows
    [ pathOf (rootExpr root) p, strings p
    , EKitArrow [paramFor fs "e"] (kitUseFor fs) [paramFor fs "q"] (EArray (writeFields (Under (param "q") []) fs (local "e"))) ]
paramExpr LimitPlusOne     = EKit MLimit [EProp (local "i") "size"]
paramExpr (CursorPart k)   = EKit MAfter [EProp (local "i") "from", natExpr k]
paramExpr (PositionFrom f) = EKit MPosition [EProp (local "i") "from", EBigint (cast f)]
paramExpr LiveKeys         = EKit MArray [EProp (local "i") "keys", strings ["keys"], EArrow [param "k"] (local "k")]

||| A prepared statement's encoder: `(i) => R.kit.encode(max, (c) => [$1, $2, ...])`, refusing with the member's
||| path, the input's byte budget held across every writer. A statement with no parameters takes `R.kit.noParams`
||| (an encoder that reads nothing names no parameter, which `noUnusedParameters` refuses).
export
preparedEncoder : {root : InputRoot} -> Bits64 -> List (RootParam root) -> TsExpr
preparedEncoder _        [] = ERunValue NoParams
preparedEncoder maxBytes ps =
  EArrow [param "i"] (ERun KitEncode [bits64Expr maxBytes, EKitArrow [] UsesKit [] (EArray (map paramExpr ps))])

||| A load's COPY encoder: the PGCOPY binary stream of the relation input at `p`, one tuple per row, its columns
||| (scalar wires by type: PostgreSQL reads binary composites and arrays, but the COPY checker writes scalars only, so
||| a staging table's columns are scalars) in the order of the COPY statement's, under the same budget.
export
copyEncoder : Bits64 -> List String -> List1 (String, ScalarWire) -> Outcome TsExpr
copyEncoder maxBytes p fs =
  mapOutcome
    (\cells => EArrow [param "i"]
       (ERun KitCopy
          [pathOf (local "i") p, bits64Expr maxBytes, EKitArrow [param "e"] UsesKit [] (EArray cells)]))
    (gatherAll (\(k, w) => copyScalar w (EProp (local "e") k) (Static (p ++ [k]))) (forget fs))

-- ---------------------------------------------------------------------------------------------------------------
-- Keys: page cursors, live keys and violating rows

||| A key member's parameter text, from its decoded value: `R.kit.keyPart.<tag>(v)` (cursors and live keys are
||| computed from rows, outside any encoder).
keyPart : ScalarWire -> TsExpr -> TsExpr
keyPart w v = ERun (KitKeyPart (readTagOf w)) [v]

||| What a key is printed as: a page's cursor (`R.kit.cursor`, opaque and URL-safe) or a live row's key
||| (`R.kit.keyText`, the composite literal a refresh binds).
public export
data KeyForm : Type where
  CursorForm : KeyForm
  LiveKeyForm : KeyForm

keyFormFn : KeyForm -> RMember 1
keyFormFn CursorForm  = KitCursor
keyFormFn LiveKeyForm = KitKeyText

||| A key's text from its members' decoded values, in key order: the one construction a cursor, a row's live key and
||| a change's live key share, so the two sides of a live key cannot drift.
keyOfValues : KeyForm -> List1 (ScalarWire, TsExpr) -> TsExpr
keyOfValues form ms = ERun (keyFormFn form) [EArray (map (\(w, v) => keyPart w v) (forget ms))]

||| `cursorOf` and `keyOf`: `(r) => R.kit.cursor([the key members' texts, in key order])`. A key is at least one
||| member, each named with its scalar wire (Check.Schema's `KeyFits`), so an empty or composite key cannot be stated.
export
keyEncoder : KeyForm -> List1 (String, ScalarWire) -> TsExpr
keyEncoder form key = EArrow [param "r"] (keyOfValues form (map (\(k, w) => (w, EProp (local "r") k)) key))

||| `live.keyOf`: `(t) => R.kit.keyText([...])` from a change's key columns' server texts, in key order, each read by
||| its wire's reader, then the same key text a row's `keyOf` gives (`keyOfValues`), so a delete or a key move matches
||| the row it names whatever the type's text form (a timestamptz's server text is not its decoded value's).
export
changeKeyOf : List1 LiveKeyPart -> TsExpr
changeKeyOf (k ::: ks) =
  EArrow [param "t"] (keyOfValues LiveKeyForm (part 0 k ::: parts 1 ks))
  where
    part : Nat -> LiveKeyPart -> (ScalarWire, TsExpr)
    part i p = (keyWire p, ERun (WireRead (readTagOf (keyWire p))) [cellOf (local "t") i])

    parts : Nat -> List LiveKeyPart -> List (ScalarWire, TsExpr)
    parts _ [] = []
    parts i (p :: ps) = part i p :: parts (S i) ps

||| A row's live key, `keyOf`: its key members by name.
export
rowKeyOf : List1 LiveKeyPart -> TsExpr
rowKeyOf key = keyEncoder LiveKeyForm (map (\p => (keyMember p, keyWire p)) key)

||| A positioned page's cursor: the position after the row's, `R.kit.nextPosition(r.position)` (the cursor names the
||| next position to read); the member is an int8 position by type.
export
positionCursor : (member : String) -> (w : ScalarWire) -> (0 _ : PositionWire w) -> TsExpr
positionCursor member _ _ = EArrow [param "r"] (ERun KitNextPosition [EProp (local "r") member])

||| Violating keys from DETAIL: the keys a checked constraint raised in its error's DETAIL (one array literal).
export
violatingDetail : TsExpr
violatingDetail = ERunValue DetailKeys

||| Violating keys from a read: one key, the composite literal of the violating row's key cells (already their
||| texts), one per key column, at least one by type.
export
violatingRow : List1 a -> TsExpr
violatingRow (_ ::: cols) = EArrow [param "r"] (ERun KitKeyText [EArray (go 0 (() :: map (const ()) cols))])
  where
    go : Nat -> List () -> List TsExpr
    go _ [] = []
    go i (_ :: rest) = cellOf (local "r") i :: go (S i) rest

||| Who supplied a JSON value: a caller's body (its refinement types and texts are checked by PostgreSQL when the call
||| binds them: the domain CHECK, DomainRefused), or a verified token's claims, which no statement binds as a domain
||| parameter, so every claim text is NFC-checked here whatever its refinement type proves.
public export
data JsonSource : Type where
  FromBody   : JsonSource
  FromClaims : JsonSource

mutual
  ||| The JSON reader of a wire type: `c.<tag>(json, path)`, refusing with the member's whole path (strict: a number
  ||| is read from its text, a text is checked as its parameter would be). Composites and sums read their members, an
  ||| array its elements. A pattern refinement type's text is narrowed by `R.kit.narrow` and the module's guard.
  export
  jsonRead : JsonSource -> Wire -> TsExpr -> List String -> TsExpr
  jsonRead FromClaims (Text (MkTextFacts bytes _)) v p = EKit {k = JsonKit} MText [v, bits64Expr bytes, strings p]
  jsonRead FromBody (Text f) v p = writeScalar JsonKit JsonNotCopy (TextOf f) v (Static p)
  jsonRead _ (Bytea bytes)  v p = writeScalar JsonKit JsonNotCopy (ByteaOf bytes) v (Static p)
  jsonRead src (Domain d w) v p = case pattern d of
    Pattern _ => ERun KitNarrow [jsonRead src w v p, EName (guardName d)]
    NoPattern => jsonRead src w v p
  jsonRead src (Record _ fs) v p =
    EKit JRecord [v, strings p, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers src p fs))]
  jsonRead src (Array w) v p = EKit JArray [v, strings p, EKitArrow [param "e"] UsesKit [] (jsonRead src w (local "e") p)]
  jsonRead src (Sum (a ::: as)) v p = EKit JSum [v, strings p, EObject (jsonArm src p a :: jsonArms src p as)]
  jsonRead _ (Scalar s) v p = writeScalar JsonKit JsonNotCopy (ScalarOf s) v (Static p)

  ||| The members of a JSON object `e` (the kit's element parameter) read as `fs`, each path under `p`.
  export
  jsonMembers : JsonSource -> List String -> List (String, Wire) -> List (String, TsExpr)
  jsonMembers _ _ [] = []
  jsonMembers src p ((k, w) :: fs) =
    (k, jsonRead src w (EKit JMember [local "e", EString k, strings p]) (p ++ [k])) :: jsonMembers src p fs

  jsonArm : JsonSource -> List String -> (String, List (String, Wire)) -> (String, TsExpr)
  jsonArm src p (tag, fs) =
    (tag, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (("tag", EString tag) :: jsonMembers src p fs)))

  jsonArms : JsonSource -> List String -> List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArms _ _ [] = []
  jsonArms src p (a :: as) = jsonArm src p a :: jsonArms src p as

mutual
  ||| The JSON writer of a wire type: `R.json.of.<tag>(v)`; composites and sums as objects with every member, arrays
  ||| element-wise. Exact integers and numerics are JSON numbers written from their exact text.
  export
  jsonWrite : Wire -> TsExpr -> TsExpr
  jsonWrite (Domain _ w)   v = jsonWrite w v
  jsonWrite (Record _ fs)  v = ERun JsonObject [EArray (jsonFields fs v)]
  jsonWrite (Array w)      v =
    ERun JsonList [ECall (EProp v "map") [EArrow [param "e"] (jsonWrite w (local "e"))]]
  jsonWrite (Sum (a ::: as)) v = ERun JsonSumOf [v, EObject (jsonArmWriter a :: jsonArmWriters as)]
  jsonWrite (Scalar s)     v = ERun (JsonOf (Fixed (fixedOf s))) [v]
  jsonWrite (Text _)       v = ERun (JsonOf ReadText) [v]
  jsonWrite (Bytea _)      v = ERun (JsonOf ReadBytea) [v]

  export
  jsonFields : List (String, Wire) -> TsExpr -> List TsExpr
  jsonFields [] _ = []
  jsonFields ((k, w) :: fs) v = EArray [EString k, jsonWrite w (EProp v k)] :: jsonFields fs v

  ||| An arm's object: its `tag` (a JSON string, which a JS string is) and its fields.
  jsonArmWriter : (String, List (String, Wire)) -> (String, TsExpr)
  jsonArmWriter (tag, fs) =
    (tag, EArrow [paramFor fs "a"] (ERun JsonObject [EArray (EArray [EString "tag", EString tag] :: jsonFields fs (local "a"))]))

  jsonArmWriters : List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArmWriters [] = []
  jsonArmWriters (a :: as) = jsonArmWriter a :: jsonArmWriters as

||| A record's JSON decoder, under the input's byte budget:
||| `(j) => R.json.decode(max, (c) => c.record(j, [], (e, c) => ({ member: c.<tag>(c.member(e, "member", path), path) })))`.
export
jsonRecordDecoder : Bits64 -> List (String, Wire) -> TsExpr
jsonRecordDecoder maxBytes fs =
  EArrow [param "j"]
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit [] (EKit JRecord [local "j", strings [], EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers FromBody [] fs))]) ])

||| A record's JSON encoder: `(o) => R.json.object([["member", ...], ...])`.
export
jsonRecordEncoder : List (String, Wire) -> TsExpr
jsonRecordEncoder fs = EArrow [paramFor fs "o"] (ERun JsonObject [EArray (jsonFields fs (local "o"))])

||| The most bytes a verified Clerk token holds: the edge refuses a longer one before verifying it (docs/edge.md,
||| packages/edge clerk.ts), so a payload's claims are within it.
export
clerkTokenBytes : Bits64
clerkTokenBytes = 4096

||| A role's claims decoder: the edge's principal payload (`JsonObject`, `{ token, attested }`) to the role's typed
||| claims, each claim read at its source's member and JSON path by its wire type's reader and refused with that path,
||| under the token's byte bound.
export
claimsDecoder : TotalMap String Claim -> TsExpr
claimsDecoder claims =
  let cs = mapToList claims in
  EArrow [paramFor cs "p"]
    (ERun JsonDecode [bits64Expr clerkTokenBytes, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))])
  where
    claimMember : (String, Claim) -> (String, TsExpr)
    claimMember (m, MkClaim src path w) =
      let at = sourceMember src :: forget path in
      (m, jsonRead FromClaims (scalarWire w) (EKit JAt [local "p", strings at]) at)

||| The claims' canonical JSON for the prologue (`grizzle_r.claims`): members in ascending order of their UTF-8 bytes
||| (the map's own order, code points ordering as UTF-8 bytes do), as docs/desc.md's canonical JSON
||| (`R.json.canonical` writes them without whitespace).
export
claimsJson : TotalMap String Claim -> TsExpr
claimsJson claims =
  let cs = mapToList claims in
  EArrow [paramFor cs "k"] (ERun JsonCanonical [EArray (map entry cs)])
  where
    entry : (String, Claim) -> TsExpr
    entry (m, MkClaim _ _ w) = EArray [EString m, jsonWrite (scalarWire w) (EProp (local "k") m)]

