module Grizzle.Ddl.Roster

-- An enumeration's roster: each handle's code, a smallint, stable for the life of the installation. Codes are
-- installation history, not description facts: a handle keeps its code across every later version, a removed handle's
-- code is retired (never reused, so no stored value ever moves), and a new handle takes the next code. The Codebook
-- holds every roster; it is minted from the description on a first install (`nextCodebook emptyCodebook`: an ordered
-- enumeration's handles in declaration order, an unordered one's in canonical order) and carried in the snapshot for
-- every later version (Migrate's to store), so the lowering and the DDL take it as an input value and never recompute
-- a code from a description.
--
-- An ordered enumeration's codes are its order: a later version may append handles after every kept one and retire
-- any, but a handle declared before a kept one would need a code below it, which no stable code can be, so that
-- version is refused at the enumeration. An unordered enumeration's new handles append in canonical order.
--
-- Each roster is a NOT NULL domain `"<layer>"."<Enum>" AS smallint` whose CHECK admits exactly its live codes
-- (`VALUE = ANY (ARRAY[…]::int2[])`), so a retired code is refused on every write; the codec maps code <-> handle.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
import Grizzle.Ddl.Object
import Grizzle.Ddl.ConstraintName

%default total

||| One code of a roster: a live handle, or a retired code (its handle removed; the code is never reused).
public export
data Slot = Live String | Retired

export
Eq Slot where
  Live a == Live b = a == b
  Retired == Retired = True
  _ == _ = False

||| An enumeration's roster: its declaration's name, whether its order is meaningful, and its codes, code i at index i.
public export
record Roster where
  constructor MkRoster
  name : QualName
  order : OrderState
  slots : List Slot

||| Every roster of an installation, by its enumeration's qualified name.
public export
record Codebook where
  constructor MkCodebook
  rosters : List Roster

||| The codebook before any install.
export
emptyCodebook : Codebook
emptyCodebook = MkCodebook []

||| A roster's live handles and their codes, in code order.
export
liveHandles : Roster -> List (Nat, String)
liveHandles r = go 0 r.slots
  where
    go : Nat -> List Slot -> List (Nat, String)
    go _ [] = []
    go k (Live h :: rest) = (k, h) :: go (S k) rest
    go k (Retired :: rest) = go (S k) rest

||| A handle's code in a roster.
export
codeOf : Roster -> String -> Lookup Nat
codeOf r h = mapLookup fst (findFirst (\(_, x) => x == h) (liveHandles r))

||| The roster of an enumeration.
export
rosterOf : Codebook -> QualName -> Lookup Roster
rosterOf cb q = findFirst (\r => r.name.schema.schemaText == q.schema.schemaText && r.name.name == q.name) cb.rosters

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (neSingleton (MkRefusal (InDescription p) k))

-- An enumeration's declared handles and whether their order is meaningful.
declared : EnumerationDesc -> (OrderState, List String)
declared e = case e.values of
  ValuesOrdered hs => (Ordered, map (.text) (neToList hs))
  ValuesUnordered hs => (Unordered, sort (map (.text) (neToList hs)))

||| The roster of one enumeration at this version, carried from its previous roster: every previous code kept, a handle
||| no longer declared retired, each new handle appended in the enumeration's order. An ordered enumeration that
||| declares a new handle before a kept one, reorders kept ones, or changes its order state, is refused at its node.
nextRoster : JsonPath -> QualName -> Lookup Roster -> EnumerationDesc -> Outcome Roster
nextRoster at q prev e =
  let (st, hs) = declared e in
  case prev of
    Missing => Done (MkRoster q st (map Live hs))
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
            then refuseAt at (NotImplemented ("reordering the kept handles of the ordered enumeration " ++ q.name))
            else if not (suffixOfDeclared hs new)
              then refuseAt at (NotImplemented ("a handle of the ordered enumeration " ++ q.name ++ " declared before a kept one"))
              else Done (MkRoster q st (slots ++ map Live new))
        (Unordered, Unordered) => Done (MkRoster q st (slots ++ map Live new))
        _ => refuseAt at (NotImplemented ("changing whether the enumeration " ++ q.name ++ " is ordered"))
  where
    -- Every new handle stands after every kept one in the declared order: the new ones are a suffix of it.
    suffixOfDeclared : List String -> List String -> Bool
    suffixOfDeclared hs new = drop (minus (length hs) (length new)) hs == new

||| The codebook of a checked description, carried from the codebook of the version before it (`emptyCodebook` for a
||| first install). A roster whose enumeration the description no longer declares is dropped with it.
export
nextCodebook : Codebook -> CheckedSchema -> Outcome Codebook
nextCodebook prev cs =
  let layers = zip (natsTo (length (neToList (checkedDesc cs).schemas))) (neToList (checkedDesc cs).schemas) in
  mapOutcome MkCodebook (gatherAll id (concatMap rosters layers))
  where
    natsTo : Nat -> List Nat
    natsTo Z = []
    natsTo (S k) = natsTo k ++ [k]
    rosters : (Nat, SchemaDesc) -> List (Outcome Roster)
    rosters (i, s) =
      zipWith (\j, e => let q = MkQualName (MkSchemaName s.name.text) e.name.text in
                        nextRoster [AtKey "schemas", AtIndex i, AtKey "enumerations", AtIndex j] q (rosterOf prev q) e)
        (natsTo (length s.enumerations)) s.enumerations

||| A roster's domain: `"<layer>"."<Enum>" AS smallint NOT NULL`, its CHECK `live` admitting exactly its live codes.
export
rosterDomain : Roster -> Outcome DomainObj
rosterDomain r = case (userName r.name.schema.schemaText, userName r.name.name, userName "live") of
  (IsUserName l, IsUserName n, IsUserName tag) =>
    let codes = map (\(c, _) => ELit (LitInt (natToInteger c))) (liveHandles r)
        live = PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) codes)) in
    Done (MkDomainObj (spellIn (UserSchema l) (UserRelation n)) (TyBuiltin TInt2) [MkNamedCheck (domainCheckIdent n tag) live])
  _ => Internal (MkIce ("Ddl.Roster: the enumeration " ++ r.name.name ++ " reached DDL under a name the checker refuses"))

||| Every roster's domain, in the codebook's order.
export
rosterDomains : Codebook -> Outcome (List DomainObj)
rosterDomains cb = gatherAll rosterDomain cb.rosters
