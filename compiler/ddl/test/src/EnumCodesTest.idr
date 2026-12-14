module EnumCodesTest

-- Ddl.EnumCodes: a member's code is stable for the life of the installation, decided only by assignCodes.

import Grizzle.Base.Prelude
import Grizzle.Ddl.EnumCodes

%default total

codesOf : Either CodeRefusal EnumCodes -> List (String, Nat)
codesOf (Right e) = map (\c => (c.tag, c.code)) (neToList e.live)
codesOf (Left _)  = []

retiredOf : Either CodeRefusal EnumCodes -> List (String, Nat)
retiredOf (Right e) = map (\c => (c.tag, c.code)) e.retired
retiredOf (Left _)  = []

priorOf : Either CodeRefusal EnumCodes -> Prior
priorOf (Right e) = FromSnapshot e
priorOf (Left _)  = FreshInstall

refused : Either CodeRefusal EnumCodes -> Bool
refused (Left _) = True
refused (Right _) = False

v1 : Either CodeRefusal EnumCodes
v1 = assignCodes FreshInstall Unordered (MkNonEmpty "red" ["green", "blue"])

-- v2 reorders, inserts "amber" in the middle, and drops "green".
v2 : Either CodeRefusal EnumCodes
v2 = assignCodes (priorOf v1) Unordered (MkNonEmpty "blue" ["amber", "red"])

-- v3 brings "green" back and adds "violet".
v3 : Either CodeRefusal EnumCodes
v3 = assignCodes (priorOf v2) Unordered (MkNonEmpty "green" ["violet", "red", "blue", "amber"])

o1 : Either CodeRefusal EnumCodes
o1 = assignCodes FreshInstall Ordered (MkNonEmpty "low" ["high"])

export
enumCodesChecks : List (String, Bool)
enumCodesChecks =
  [ ("a fresh enumeration codes its members 0..n-1 in declared order", codesOf v1 == [("red", 0), ("green", 1), ("blue", 2)])
  , ("a reorder keeps every member's code; a new member takes one past every code ever assigned",
      codesOf v2 == [("blue", 2), ("amber", 3), ("red", 0)])
  , ("a dropped member is retired with its code", retiredOf v2 == [("green", 1)])
  , ("a returning member takes its old code; no code is reused", codesOf v3 == [("green", 1), ("violet", 4), ("red", 0), ("blue", 2), ("amber", 3)])
  , ("a returning member leaves the retired list", retiredOf v3 == [])
  , ("the members a change retires", map (\c => (c.tag, c.code)) (case v2 of { Right n => retiredBy (priorOf v1) n; Left _ => [] }) == [("green", 1)])
  , ("an ordered enumeration may add a member after every live member",
      codesOf (assignCodes (priorOf o1) Ordered (MkNonEmpty "low" ["high", "top"])) == [("low", 0), ("high", 1), ("top", 2)])
  , ("an ordered enumeration refuses a member inserted before a live one", refused (assignCodes (priorOf o1) Ordered (MkNonEmpty "low" ["mid", "high"])))
  , ("an ordered enumeration refuses a reorder", refused (assignCodes (priorOf o1) Ordered (MkNonEmpty "high" ["low"])))
  , ("a member named twice is refused", refused (assignCodes FreshInstall Unordered (MkNonEmpty "a" ["a"]))) ]
