||| Check.Schema.Keys's decisions, each made once: which index enforces a key, what an inclusion's target is, and which
||| UNIQUE constraints a relation needs. Columns are positions, declarations names; the catalogue instantiates both.
||| Each check states the rule it holds; the negative controls state what must stay refused or unnamed.
module KeysTest

import Data.List
import Grizzle.Base.Prelude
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

t : List Bits32 -> T
t cs = case targetKeyOf pk declared (case cs of { (c :: rest) => MkNonEmpty c rest; [] => MkNonEmpty 99 [] }) of
  OntoPrimary => OP
  OntoDeclared d => OD d
  HoldsPrimary => HP
  HoldsDeclared d => HD d
  NoKey => N

targetChecks : List (String, Bool)
targetChecks =
  [ ("a target exactly the primary key's columns, in any order, is onto it", t [0] == OP)
  , ("a target exactly a declared key's columns is onto that key", t [1] == OD "k1")
  , ("a target holding the primary key's columns and more holds it (probed by its index, or its own UNIQUE)", t [9, 0] == HP)
  , ("a target holding a declared key's columns and more holds that key", t [1, 9] == HD "k1")
  , ("NEGATIVE CONTROL: a target holding no key's columns is no key's, so GZ0401 still fires where no index fits", t [9] == N)
  , ("NEGATIVE CONTROL: a target naming a column twice is no key's", t [0, 0] == N) ]

-- UNIQUE constraints, by first-source name and column list.
uniques : List (String, List Bits32)
uniques = map (\u => (uniqueName u, neToList u.columns)) (uniquesOf pk enforced [("r1", MkNonEmpty 0 [9]), ("r2", MkNonEmpty 9 [0]), ("r3", MkNonEmpty 1 []), ("r4", MkNonEmpty 0 [])])

uniqueChecks : List (String, Bool)
uniqueChecks =
  [ ("each UNIQUE is decided once: the indexed declared keys, then each referenced target no constraint holds, merged by set",
      uniques == [("k1", [1]), ("k6", [5]), ("r1", [0, 9])])
  , ("NEGATIVE CONTROL: no UNIQUE restates the primary key, and an implied key that nothing references gets none",
      all (\(n, _) => not (elem n ["r4", "k2", "k3", "k4", "k5"])) uniques) ]

export
keysChecks : List (String, Bool)
keysChecks = enforcerChecks ++ targetChecks ++ uniqueChecks
