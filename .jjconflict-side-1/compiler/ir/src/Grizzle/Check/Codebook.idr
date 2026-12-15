||| An installation's codebook (Desc.History's Codebook) advanced over its checked catalogue, and the snapshot's form
||| of it. Codes are installation history: a label keeps its code across every later version, a removed label's code
||| is retired (never reused, so no stored value ever moves), and a new label takes the next code. checkInstallation
||| advances the previous installation's codebook (emptyCodebook for a fresh one) by nextCodebook and holds it; the
||| lowering, the DDL and the wire codecs read it as a value and never recompute a code.
|||
||| An ordered enumeration's codes are its order: a later version may append labels after every kept one and retire
||| any, but a label declared before a kept one would need a code below it, which no stable code can be, so that
||| version is refused at the enumeration. An unordered enumeration's new labels append in canonical order. Its domain
||| (Ddl.EnumCodes) admits exactly its live codes.
module Grizzle.Check.Codebook

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.History
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue

%default total



export
Eq EnumCodes where
  a == b = a.name.schema.schemaText == b.name.schema.schemaText && a.name.name == b.name.name
           && orderText a.order == orderText b.order && a.slots == b.slots
    where
      orderText : OrderState -> String
      orderText Ordered = "ordered"
      orderText Unordered = "unordered"

export
Eq Codebook where
  a == b = a.enumerations == b.enumerations

||| Its enumerated types, in its order.
export
codebookEnums : Codebook -> List EnumCodes
codebookEnums = (.enumerations)

||| The codebook before any install.
export
emptyCodebook : Codebook
emptyCodebook = MkCodebook []

||| An enumerated type's live handles and their codes, in code order.
export
liveHandles : EnumCodes -> List (Nat, String)
liveHandles r = go 0 r.slots
  where
    go : Nat -> List Slot -> List (Nat, String)
    go _ [] = []
    go k (Live h :: rest) = (k, h) :: go (S k) rest
    go k (Retired :: rest) = go (S k) rest

||| A handle's code in an enumerated type.
export
codeOf : EnumCodes -> String -> Lookup Nat
codeOf r h = mapLookup fst (findFirst (\(_, x) => x == h) (liveHandles r))

||| The enumerated type of an enumeration.
export
enumCodesOf : Codebook -> QualName -> Lookup EnumCodes
enumCodesOf cb q = findFirst (\r => r.name.schema.schemaText == q.schema.schemaText && r.name.name == q.name) cb.enumerations

||| The codes of the enumeration declared under `n` (declaration names are unique across a checked installation's
||| layers; a wire names the enumeration by its declared name).
export
enumCodesNamed : Codebook -> String -> Lookup EnumCodes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
enumCodesNamed cb n = findFirst (\r => r.name.name.userNameText == n) cb.enumerations
=======
enumCodesNamed cb n = findFirst (\r => r.name.name == n) cb.enumerations
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
enumCodesNamed cb n = findFirst (\r => r.name.name == n) cb.enumerations
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A handle's live code in the enumeration `q`: a retired code never supplies a literal.
export
enumCodeOf : Codebook -> QualName -> String -> Lookup Nat
enumCodeOf cb q h = case enumCodesOf cb q of
  Found r => codeOf r h
  Missing => Missing

||| How many codes an enumeration may ever hold: its domain is a smallint, codes from 0.
maxSlots : Nat
maxSlots = 32768

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (neSingleton (MkRefusal (InDescription p) k))

-- An enumeration's declared labels and whether their order is meaningful: an ordered one's in declaration order, an
-- unordered one's in canonical order.
declared : (e : SchemaEnv) -> Decl e KEnum -> (OrderState, List String)
declared e d = case enumOrder e d of
  Ordered => (Ordered, neToList (enumLabels e d))
  Unordered => (Unordered, sort (neToList (enumLabels e d)))

||| The enumerated type of one enumeration at this version, carried from its previous enumerated type: every previous code kept, a handle
||| no longer declared retired, each new handle appended in the enumeration's order. An ordered enumeration that
||| declares a new handle before a kept one, reorders kept ones, or changes its order state, is refused at its node.
nextEnumCodes : (e : SchemaEnv) -> JsonPath -> QualName -> Lookup EnumCodes -> Decl e KEnum -> Outcome EnumCodes
nextEnumCodes env at q prev e =
  let (st, hs) = declared env e in
  case prev of
    Missing => fits (MkEnumCodes q st (map Live hs))
    Found r =>
      let kept = map snd (liveHandles r)
          retire = \s => case s of
                           Live h => if elem h hs then Live h else Retired
                           Retired => Retired
          slots = map retire r.slots
          keptNow = filter (\h => elem h kept) hs
          new = filter (\h => not (elem h kept)) hs in
      case (st, r.order) of
        (Ordered, Ordered) =>
          if keptNow /= filter (\h => elem h hs) kept
            then refuseAt at (NotImplemented (ReorderingKeptHandles q))
            else if not (suffixOfDeclared hs new)
              then refuseAt at (NotImplemented (HandleBeforeKept q))
              else fits (MkEnumCodes q st (slots ++ map Live new))
        (Unordered, Unordered) => fits (MkEnumCodes q st (slots ++ map Live new))
        _ => refuseAt at (NotImplemented (ChangingOrderedness q))
  where
    -- A code is a smallint, never reused: an enumeration's slots, retired ones included, number at most 32768.
    fits : EnumCodes -> Outcome EnumCodes
    fits r = if length r.slots <= maxSlots then Done r
               else refuseAt at (NotImplemented (EnumerationPastCodes q))
    -- Every new handle stands after every kept one in the declared order: the new ones are a suffix of it.
    suffixOfDeclared : List String -> List String -> Bool
    suffixOfDeclared hs new = drop (minus (length hs) (length new)) hs == new

||| The codebook of a checked catalogue, carried from the codebook of the version before it (`emptyCodebook` for a
||| first install): every enumeration the catalogue declares, at its declaration's node. An enumeration's codes whose
||| enumeration the catalogue no longer declares are dropped with it.
export
nextCodebook : Codebook -> (s : CheckedSchema) -> Outcome Codebook
nextCodebook prev s =
  mapOutcome MkCodebook (gatherAll (\d => nextEnumCodes (envOf s) (declAt (envOf s) d) (declName (envOf s) d)
                                                      (enumCodesOf prev (declName (envOf s) d)) d)
                                   (declarations (envOf s) KEnum))

-- The snapshot's form ---------------------------------------------------------------------------------------------

orderWord : OrderState -> String
orderWord Ordered = "ordered"
orderWord Unordered = "unordered"

slotJson : Slot -> Json
slotJson (Live h) = JObject [("handle", JString h), ("kind", JString "live")]
slotJson Retired = JObject [("kind", JString "retired")]

||| A codebook as the snapshot holds it: each enumeration's layer, name, order and codes in code order, a code a live
||| handle `{"kind": "live", "handle": h}` or `{"kind": "retired"}`. Migrate's snapshot stores it; readCodebook is its
||| one reader.
export
codebookJson : Codebook -> Json
codebookJson cb = JArray (map one cb.enumerations)
  where
    one : EnumCodes -> Json
    one r = JObject [ ("codes", JArray (map slotJson r.slots)), ("layer", JString r.name.schema.schemaText)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
                    , ("name", JString r.name.name.userNameText), ("order", JString (orderWord r.order)) ]
=======
                    , ("name", JString r.name.name), ("order", JString (orderWord r.order)) ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                    , ("name", JString r.name.name), ("order", JString (orderWord r.order)) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Why a codebook's JSON is not one: the first node that is not (its path) and what it should be.
public export
record CodebookUnreadable where
  constructor MkCodebookUnreadable
  path : JsonPath
  expected : String

||| A snapshot's codebook read back strictly: each node exactly its members, each kind and order one of its own.
export
readCodebook : Json -> Either CodebookUnreadable Codebook
readCodebook v = do
  rs <- elements one [] v
  unique rs 0 []
  Right (MkCodebook rs)
  where
    refuse : List JsonSegment -> String -> Either CodebookUnreadable a
    refuse rp what = Left (MkCodebookUnreadable (reverse rp) what)
    exactly : List JsonSegment -> List String -> Json -> Either CodebookUnreadable (List (String, Json))
    exactly rp names (JObject ms) =
      if length ms == length names && all (\n => isFound (member n ms)) names then Right ms
        else refuse rp ("an object of exactly the members " ++ joinBy ", " names)
    exactly rp _ _ = refuse rp "an object"
    text : List JsonSegment -> Json -> Either CodebookUnreadable String
    text rp (JString s) = if s == "" || any (== '\0') (unpack s) then refuse rp "a non-empty string without U+0000" else Right s
    text rp _ = refuse rp "a string"
    -- Declaration names are unique across a checked installation's layers, so no two enumerations share a name.
    unique : List EnumCodes -> Nat -> List String -> Either CodebookUnreadable ()
    unique [] _ _ = Right ()
    unique (r :: rest) i seen =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      if elem r.name.name.userNameText seen then refuse [AtKey "name", AtIndex i] "a unique enumeration name"
        else unique rest (S i) (r.name.name.userNameText :: seen)
=======
      if elem r.name.name seen then refuse [AtKey "name", AtIndex i] "a unique enumeration name"
        else unique rest (S i) (r.name.name :: seen)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      if elem r.name.name seen then refuse [AtKey "name", AtIndex i] "a unique enumeration name"
        else unique rest (S i) (r.name.name :: seen)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- Each live handle once, at least one live, at most maxSlots codes: what nextCodebook mints.
    slotsOk : List JsonSegment -> List Slot -> Either CodebookUnreadable ()
    slotsOk rp cs =
      let live = concatMap (\c => case c of { Live h => [h]; Retired => [] }) cs in
      if length cs > maxSlots then refuse (AtKey "codes" :: rp) "at most 32768 codes"
        else if null live then refuse (AtKey "codes" :: rp) "at least one live handle"
        else if length (nub live) /= length live then refuse (AtKey "codes" :: rp) "each live handle once"
        else Right ()
    field : List JsonSegment -> List (String, Json) -> String -> (List JsonSegment -> Json -> Either CodebookUnreadable a) -> Either CodebookUnreadable a
    field rp ms n read = case member n ms of
      Found x => read (AtKey n :: rp) x
      Missing => refuse (AtKey n :: rp) "a member"
    elements : (List JsonSegment -> Json -> Either CodebookUnreadable a) -> List JsonSegment -> Json -> Either CodebookUnreadable (List a)
    elements read rp (JArray xs) = go 0 xs
      where
        go : Nat -> List Json -> Either CodebookUnreadable (List a)
        go _ [] = Right []
        go i (x :: rest) = [| read (AtIndex i :: rp) x :: go (S i) rest |]
    elements _ rp _ = refuse rp "an array"
    order : List JsonSegment -> Json -> Either CodebookUnreadable OrderState
    order rp (JString "ordered") = Right Ordered
    order rp (JString "unordered") = Right Unordered
    order rp _ = refuse rp "ordered or unordered"
    slot : List JsonSegment -> Json -> Either CodebookUnreadable Slot
    slot rp j@(JObject ms) = case member "kind" ms of
      Found (JString "live") => do m <- exactly rp ["handle", "kind"] j; h <- field rp m "handle" text; Right (Live h)
      Found (JString "retired") => do _ <- exactly rp ["kind"] j; Right Retired
      _ => refuse (AtKey "kind" :: rp) "live or retired"
    slot rp _ = refuse rp "an object"
    one : List JsonSegment -> Json -> Either CodebookUnreadable EnumCodes
    one rp j = do
      m <- exactly rp ["codes", "layer", "name", "order"] j
      l <- field rp m "layer" text
      n <- field rp m "name" text
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      u <- case textUserName n of { Found u => Right u; Missing => refuse (AtKey "name" :: rp) "an author's name" }
      o <- field rp m "order" order
      cs <- field rp m "codes" (elements slot)
      slotsOk rp cs
      Right (MkEnumCodes (MkQualName (MkSchemaName l) u) o cs)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      o <- field rp m "order" order
      cs <- field rp m "codes" (elements slot)
      slotsOk rp cs
      Right (MkEnumCodes (MkQualName (MkSchemaName l) n) o cs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
