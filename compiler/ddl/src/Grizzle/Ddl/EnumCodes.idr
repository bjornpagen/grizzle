module Grizzle.Ddl.EnumCodes

-- An enumeration's codes: an enum is an int2 code domain, and a member's code is stable for the life of the
-- installation. The map is a stored fact (the snapshot's EnumCodes), never a member's position in source: a member
-- keeps its code, a returning member takes its old code back, a new member takes one past every code ever assigned,
-- and a dropped member's code is retired and never reused. An ordered enumeration compares by its codes (int2's <),
-- so its codes rise in declared order: a new member may only follow every live member, and a reorder is refused
-- (a declared data migration re-codes the rows). assignCodes is the one place a code is decided.

import Data.List
import Grizzle.Base.Prelude

%default total

||| A member's tag and its code.
public export
record Coded where
  constructor MkCoded
  tag  : String
  code : Nat

||| An enumeration's codes: the live members in declared order, and every member ever retired.
public export
record EnumCodes where
  constructor MkEnumCodes
  live    : NonEmpty Coded
  retired : List Coded

||| What an enumeration's codes are decided against: none yet (a fresh install, or a new enumeration), or the codes its
||| snapshot recorded.
public export
data Prior = FreshInstall | FromSnapshot EnumCodes

public export
data MemberOrder = Ordered | Unordered

||| Why a change of members cannot keep every stored row's meaning without a declared data migration: an ordered
||| enumeration's new member added before a live member (InsertedBefore member follower), its live members in another
||| order (Reordered member), or a member named twice (NamedTwice member).
public export
data CodeRefusal
  = InsertedBefore String String
  | Reordered String
  | NamedTwice String

lookupCode : String -> List Coded -> Lookup Nat
lookupCode t cs = case findFirst (\c => c.tag == t) cs of
  Found c => Found c.code
  Missing => Missing

nextCode : List Coded -> Nat
nextCode cs = foldl (\m, c => max m (S c.code)) 0 cs

-- The first member named twice.
repeated : List String -> Lookup String
repeated [] = Missing
repeated (t :: ts) = if elem t ts then Found t else repeated ts

-- Codes for the members in order: a known tag keeps its code, a new one takes the next unused.
assign : List Coded -> Nat -> List String -> List Coded
assign _ _ [] = []
assign known next (t :: ts) = case lookupCode t known of
  Found c => MkCoded t c :: assign known next ts
  Missing => MkCoded t next :: assign known (S next) ts

-- The first adjacent pair of an ordered enumeration whose codes fall: the later member's tag and whether it is new.
falls : List Coded -> List Coded -> Lookup CodeRefusal
falls _ [] = Missing
falls _ [_] = Missing
falls prior (a :: b :: rest) =
  if a.code < b.code then falls prior (b :: rest)
  else case lookupCode a.tag prior of
    Missing => Found (InsertedBefore a.tag b.tag)
    Found _ => case lookupCode b.tag prior of
      Missing => Found (InsertedBefore b.tag a.tag)
      Found _ => Found (Reordered b.tag)

||| The codes of an enumeration's members (in declared order) against its prior codes.
export
assignCodes : Prior -> MemberOrder -> NonEmpty String -> Either CodeRefusal EnumCodes
assignCodes prior ord ms =
  let tags = neToList ms
      (lv, rt) = case prior of
        FreshInstall => ([], [])
        FromSnapshot p => (neToList p.live, p.retired)
      known = lv ++ rt
      next = assign known (nextCode known) tags in
  case repeated tags of
    Found t => Left (NamedTwice t)
    Missing => case (ord, falls known next) of
      (Ordered, Found r) => Left r
      _ => case next of
        [] => Left (NamedTwice (neHead ms))
        (c :: cs) => Right (MkEnumCodes (MkNonEmpty c cs)
                       (filter (\o => not (elem o.tag tags)) (rt ++ lv)))

||| The members a change retires, with their codes: live before, absent now.
export
retiredBy : Prior -> EnumCodes -> List Coded
retiredBy FreshInstall _ = []
retiredBy (FromSnapshot p) n = filter (\o => not (any (\c => c.tag == o.tag) (neToList n.live))) (neToList p.live)
