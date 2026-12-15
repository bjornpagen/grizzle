||| An author's name, the one naming rule: [A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*, at most 63 bytes. A UserName carries
||| its rule's proof at quantity 0, so a text that breaks the rule is no UserName: minted from data only by `userName`,
||| from a literal by `fromString` (the proof decided by the type checker on the literal).
module Grizzle.UserName

import Decidable.Equality
import Grizzle.Base.Prelude

%default total

||| Why a text is not an author's name under the one naming rule, [A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)* of at most 63
||| bytes.
public export
data NameFault : Type where
  NameEmpty : NameFault
  NameNotLetterFirst : Char -> NameFault
  ||| A character that is neither an ASCII letter, a digit nor `_`.
  NameBadChar : Char -> NameFault
  ||| An underscore last, or two in a row.
  NameUnderscoreMisplaced : NameFault
  ||| More bytes than PostgreSQL keeps of a name.
  NameTooManyBytes : Nat -> NameFault

public export
isAsciiLetter : Char -> Bool
isAsciiLetter c = orB (andB (c >= 'a') (c <= 'z')) (andB (c >= 'A') (c <= 'Z'))

public export
isAsciiDigit : Char -> Bool
isAsciiDigit c = andB (c >= '0') (c <= '9')

public export
isAlnum : Char -> Bool
isAlnum c = orB (isAsciiLetter c) (isAsciiDigit c)

||| The first character that is neither an ASCII letter, a digit nor `_`.
public export
badChar : List Char -> Lookup Char
badChar [] = Missing
badChar (c :: cs) = if orB (isAlnum c) (c == '_') then badChar cs else Found c

||| Whether an underscore ends the name or follows another.
public export
underscoreMisplaced : List Char -> Bool
underscoreMisplaced [] = False
underscoreMisplaced ['_'] = True
underscoreMisplaced ('_' :: '_' :: _) = True
underscoreMisplaced (_ :: cs) = underscoreMisplaced cs

||| The one naming rule's characters, [A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*, with no byte bound: what a declared name
||| PostgreSQL never holds (a query's, an update program's, spelled only content-addressed) must satisfy.
public export
data NameRuleCheck = FollowsNameRule | BreaksNameRule NameFault

||| The naming rule's characters, decided (reducible: shape proofs evaluate it by Refl).
public export
nameRule : String -> NameRuleCheck
nameRule s = case unpack s of
  [] => BreaksNameRule NameEmpty
  (c :: cs) =>
    if not (isAsciiLetter c) then BreaksNameRule (NameNotLetterFirst c)
    else case badChar cs of
      Found b => BreaksNameRule (NameBadChar b)
      Missing => if underscoreMisplaced (c :: cs) then BreaksNameRule NameUnderscoreMisplaced else FollowsNameRule

||| Why a text is no author's name PostgreSQL holds, or none.
public export
userNameFault : String -> Lookup NameFault
userNameFault s = case nameRule s of
  BreaksNameRule f => Found f
  FollowsNameRule => if length s > 63 then Found (NameTooManyBytes (length s)) else Missing

||| Whether a text is an author's name PostgreSQL holds: the naming rule's characters, at most 63 bytes (every such
||| name is ASCII, so its length is its bytes).
public export
isUserName : String -> Bool
isUserName s = isMissing (userNameFault s)

||| An author's name PostgreSQL holds: its text and, erased, the proof that the text follows the rule.
public export
record UserName where
  constructor MkUserName
  userNameText : String
  0 followsRule : isUserName userNameText = True

public export
data UserNameCheck = IsUserName UserName | NotUserName String NameFault

||| The one minter from data: a text that follows the rule, or the text and its fault.
export
userName : String -> UserNameCheck
userName s with (userNameFault s) proof p
  userName s | Found f = NotUserName s f
  userName s | Missing = IsUserName (MkUserName s (cong isMissing p))

||| Any two proofs that a Bool is True are one.
0 proofsAgree : (p, q : b = True) -> p = q
proofsAgree Refl Refl = Refl

||| An equation held at quantity 0, given back at quantity 1.
keep : (0 _ : a = b) -> a = b
keep Refl = Refl

export
DecEq UserName where
  decEq (MkUserName a p) (MkUserName b q) = case decEq a b of
    No c => No (\Refl => c Refl)
    Yes Refl => Yes (keep (rewrite proofsAgree p q in Refl))

public export
Eq UserName where
  a == b = a.userNameText == b.userNameText

||| Names in code point order (the order of their UTF-8 bytes).
public export
Ord UserName where
  compare a b = compare a.userNameText b.userNameText

||| A literal author's name, named: `userNameLit "created_at"`, its rule decided by the type checker on the literal.
||| (Grizzle.UserName.Literal reads a bare literal as one, where a module holds no other ambiguous literal.)
public export
userNameLit : (s : String) -> {auto 0 ok : isUserName s = True} -> UserName
userNameLit s = MkUserName s ok
