||| Check.Schema.Keys's decisions, each made once: which index enforces a key, what an inclusion's target is, and which
||| UNIQUE constraints a relation needs. Columns are positions, declarations names; the catalogue instantiates both.
||| Each check states the rule it holds; the negative controls state what must stay refused or unnamed.
module KeysTest

import Data.List
import Grizzle.Base.Prelude
import Decidable.Equality
import Grizzle.Check.Schema.Keys

%default total

-- Enforcers, by declaration name, for comparison.
data E = P | Own | ByPk | By String

Eq E where
  P == P = True
  Own == Own = True
  ByPk == ByPk = True
  By a == By b = a == b
  _ == _ = False

e : Enforcer String -> E
e PrimaryIndex = P
e OwnUnique = Own
e ImpliedByPrimary = ByPk
e (ImpliedBy d) = By d

key : String -> List Bits32 -> Keyed Bits32 String
key n (c :: cs) = MkKeyed n (MkNonEmpty c cs)
key n [] = MkKeyed n (MkNonEmpty 99 [])

pk : NonEmpty Bits32
pk = MkNonEmpty 0 []

-- k1 (1) its own; k2 (0, 2) holds the primary key; k3 (1, 3) holds k1; k4 (1) restates k1; k5 (4, 5) holds the later
-- k6 (5), which is its own.
declared : List (Keyed Bits32 String)
declared = [key "k1" [1], key "k2" [0, 2], key "k3" [1, 3], key "k4" [1], key "k5" [4, 5], key "k6" [5]]

enforced : List (Keyed Bits32 String, Enforcer String)
enforced = enforcersOf pk declared

enforcerChecks : List (String, Bool)
enforcerChecks =
  [ ("each declared key's enforcer is decided once: its own UNIQUE, the primary key's, or the first indexed key inside it",
      map (\(k, x) => (k.decl, e x)) enforced
        == [("k1", Own), ("k2", ByPk), ("k3", By "k1"), ("k4", By "k1"), ("k5", By "k6"), ("k6", Own)]) ]

-- Targets, by name.
data T = OP | OD String | HP | HD String | N

Eq T where
  OP == OP = True
  OD a == OD b = a == b
  HP == HP = True
  HD a == HD b = a == b
  N == N = True
  _ == _ = False

ne : List Bits32 -> NonEmpty Bits32
ne (c :: rest) = MkNonEmpty c rest
ne [] = MkNonEmpty 99 []

t : List Bits32 -> T
t cs = case targetKeyOf pk declared (ne cs) of
  OntoPrimary _ => OP
  OntoDeclared k _ _ => OD k.decl
  HoldsPrimary _ => HP
  HoldsDeclared k _ _ => HD k.decl
  NoKey => N

targetChecks : List (String, Bool)
targetChecks =
  [ ("a target exactly the primary key's columns is onto it", t [0] == OP)
  , ("a target exactly a declared key's columns is onto that key", t [1] == OD "k1")
  , ("a target of a two-column key's columns in another order is onto it (reordered columns)", t [5, 4] == OD "k5")
  , ("a target holding the primary key's columns and more holds it", t [9, 0] == HP)
  , ("a target holding a declared key's columns and more holds that key", t [1, 9] == HD "k1")
  , ("NEGATIVE CONTROL: a target holding no key's columns is no key's, so GZ0401 still fires where no index fits", t [9] == N)
  , ("NEGATIVE CONTROL: a target naming a key column twice is exactly no key (duplicates)", t [0, 0] /= OP) ]

-- UNIQUE constraints, by first-source name and column list.
uniques : List (String, List Bits32)
uniques = map (\u => (uniqueName u, neToList u.columns)) (uniquesOf pk enforced [("r1", MkNonEmpty 0 [9]), ("r2", MkNonEmpty 9 [0]), ("r3", MkNonEmpty 1 []), ("r4", MkNonEmpty 0 [])])

uniqueChecks : List (String, Bool)
uniqueChecks =
  [ ("each UNIQUE is decided once: the indexed declared keys, then each referenced target no constraint holds, merged by set",
      uniques == [("k1", [1]), ("k6", [5]), ("r1", [0, 9])])
  , ("NEGATIVE CONTROL: no UNIQUE restates the primary key, and an implied key that nothing references gets none",
      all (\(n, _) => not (elem n ["r4", "k2", "k3", "k4", "k5"])) uniques) ]

-- Native references: the enforcing index each one names, or none.
data N' = ViaPk | ViaU String | NoIndex

Eq N' where
  ViaPk == ViaPk = True
  ViaU a == ViaU b = a == b
  NoIndex == NoIndex = True
  _ == _ = False

native : List Bits32 -> N'
native cs = case nativeIndexOf pk (uniquesOf pk enforced [("r1", MkNonEmpty 0 [9])]) (ne cs) of
  Found (ViaPrimary _) => ViaPk
  Found (ViaUnique u _ _) => ViaU (uniqueName u)
  Missing => NoIndex

nativeChecks : List (String, Bool)
nativeChecks =
  [ ("a reference onto the primary key's columns names the primary key's index", native [0] == ViaPk)
  , ("a reference onto a superkey names the UNIQUE on exactly its columns, in either order", andB (native [9, 0] == ViaU "r1") (native [0, 9] == ViaU "r1"))
  , ("a reference onto a declared key names that key's UNIQUE", native [1] == ViaU "k1")
  , ("NEGATIVE CONTROL: a superkey with no UNIQUE on exactly its columns has no enforcing index (missing FK enforcer)", native [1, 9] == NoIndex)
  , ("NEGATIVE CONTROL: an index on (0) never proves a reference onto (0, 2) exact: k2 is implied and unreferenced", native [0, 2] == NoIndex)
  , ("NEGATIVE CONTROL: a reference naming a column twice has no enforcing index (duplicates)", native [0, 0] == NoIndex) ]

export
keysChecks : List (String, Bool)
keysChecks = enforcerChecks ++ targetChecks ++ uniqueChecks ++ nativeChecks
