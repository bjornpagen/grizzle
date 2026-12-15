<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| An author's name, the one naming rule [A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)* (UserName, every declaration's), and
||| an identifier PostgreSQL holds, an author's name within 63 bytes (IdentName, a UserName and its erased bound). Each
||| carries its proof at quantity 0, so a text that breaks it is none: minted from data only by `textUserName` and
||| `identName` (`userIdent` from a UserName), from a literal by `userNameLit` and `identLit` (Grizzle.UserName.Literal's
||| `fromString` for an identifier), the proof decided on the literal.
=======
||| An author's name, the one naming rule: [A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*, at most 63 bytes. A UserName carries
||| its rule's proof at quantity 0, so a text that breaks the rule is no UserName: minted from data only by `userName`,
||| from a literal by `fromString` (the proof decided by the type checker on the literal).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| An author's name, the one naming rule: [A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*, at most 63 bytes. A UserName carries
||| its rule's proof at quantity 0, so a text that breaks the rule is no UserName: minted from data only by `userName`,
||| from a literal by `fromString` (the proof decided by the type checker on the literal).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| Whether a rule check passed.
public export
followsNameRule : NameRuleCheck -> Bool
followsNameRule FollowsNameRule = True
followsNameRule (BreaksNameRule _) = False

||| An author's name: its text and, erased, the proof that it follows the naming rule's characters. It names every
||| declaration of every kind; it has no byte bound, since a query's or an update program's name is no PostgreSQL
||| identifier (each is spelled content-addressed). A name PostgreSQL holds is an IdentName.
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record UserName where
  constructor MkUserName
  userNameText : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  0 followsRule : followsNameRule (nameRule userNameText) = True

||| Why a rule check's name is no identifier PostgreSQL holds, or none (`bytes`: the name's length, its bytes when it
||| follows the rule, which admits only ASCII).
public export
ruleFault : NameRuleCheck -> (bytes : Nat) -> Lookup NameFault
ruleFault (BreaksNameRule f) _ = Found f
ruleFault FollowsNameRule n = if n > 63 then Found (NameTooManyBytes n) else Missing

||| Whether an author's name fits PostgreSQL's identifiers: at most 63 bytes (an author's name is ASCII, so its length
||| is its bytes).
public export
fits : UserName -> Bool
fits u = not (length u.userNameText > 63)

||| An author's name PostgreSQL holds as an identifier (a schema, a type, a table, a column, a constraint, a function, a
||| role, a publication): the author's name itself and, erased, the proof that it fits within PostgreSQL's 63 bytes.
public export
record IdentName where
  constructor MkIdentName
  identUser : UserName
  0 fitsBytes : fits identUser = True

||| An identifier's text: its author's name's.
public export
identNameText, (.identNameText) : IdentName -> String
identNameText i = i.identUser.userNameText
(.identNameText) i = i.identUser.userNameText

public export
data IdentNameCheck = IsIdentName IdentName | NotIdentName NameFault

||| A text within the bound follows the rule.
0 ruleBounded : (c : NameRuleCheck) -> (n : Nat) -> isMissing (ruleFault c n) = True -> followsNameRule c = True
ruleBounded FollowsNameRule _ _ = Refl
ruleBounded (BreaksNameRule _) _ p = absurd p

||| A text within the bound fits.
0 boundFits : (c : NameRuleCheck) -> (n : Nat) -> isMissing (ruleFault c n) = True -> not (n > 63) = True
boundFits (BreaksNameRule _) _ p = absurd p
boundFits FollowsNameRule n p with (n > 63)
  boundFits FollowsNameRule n p | True = absurd p
  boundFits FollowsNameRule n p | False = Refl

||| The one minter of an identifier from data: a text that follows the rule within 63 bytes, or its fault. Reducing,
||| so a literal's identifier is decided by the type checker (Grizzle.UserName.Literal).
public export
identName : String -> IdentNameCheck
identName s with (ruleFault (nameRule s) (length s)) proof p
  identName s | Found f = NotIdentName f
  identName s | Missing =
    IsIdentName (MkIdentName (MkUserName s (ruleBounded (nameRule s) (length s) (cong isMissing p)))
                             (boundFits (nameRule s) (length s) (cong isMissing p)))

||| An author's name as an identifier, where it fits PostgreSQL's 63 bytes.
public export
userIdent : UserName -> IdentNameCheck
userIdent u with (fits u) proof p
  userIdent u | True = IsIdentName (MkIdentName u p)
  userIdent u | False = NotIdentName (NameTooManyBytes (length u.userNameText))

||| Whether a check found an identifier: the type a literal's proof inhabits (Grizzle.UserName.Literal).
public export
IsIdent : IdentNameCheck -> Type
IsIdent (IsIdentName _) = ()
IsIdent (NotIdentName _) = Void
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  0 followsRule : isUserName userNameText = True

public export
data UserNameCheck = IsUserName UserName | NotUserName String NameFault

||| The one minter from data: a text that follows the rule, or the text and its fault.
export
userName : String -> UserNameCheck
userName s with (userNameFault s) proof p
  userName s | Found f = NotUserName s f
  userName s | Missing = IsUserName (MkUserName s (cong isMissing p))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
export
DecEq IdentName where
  decEq (MkIdentName a p) (MkIdentName b q) = case decEq a b of
    No c => No (\Refl => c Refl)
    Yes Refl => Yes (keep (rewrite proofsAgree p q in Refl))

public export
Eq IdentName where
  a == b = a.identUser == b.identUser

||| Names in code point order (the order of their UTF-8 bytes).
public export
Ord IdentName where
  compare a b = compare a.identUser b.identUser

||| A literal author's name, named: `userNameLit "itemsByTitle"`, its rule decided by the type checker on the literal.
public export
userNameLit : (s : String) -> {auto 0 ok : followsNameRule (nameRule s) = True} -> UserName
userNameLit s = MkUserName s ok

||| A literal identifier, named: `identLit (userNameLit "created_at")`, its bound decided by the type checker on the
||| literal. (Grizzle.UserName.Literal reads a bare literal as one, where a module holds no other ambiguous literal.)
public export
identLit : (u : UserName) -> {auto 0 ok : fits u = True} -> IdentName
identLit u = MkIdentName u ok

||| A text's author's name, decided by its rule's Bool (reducing, so a codec's left-inverse proof computes through it).
public export
foundUserName : (s : String) -> (b : Bool) -> (0 _ : followsNameRule (nameRule s) = b) -> Lookup UserName
foundUserName s True p = Found (MkUserName s p)
foundUserName _ False _ = Missing

||| A text as an author's name, where it is one: the one minter from data (the checker refuses any other at its node).
public export
textUserName : String -> Lookup UserName
textUserName s = foundUserName s (followsNameRule (nameRule s)) Refl

||| An author's name's text reads back as the name.
export
0 textUserNameOk : (u : UserName) -> textUserName u.userNameText = Found u
textUserNameOk (MkUserName t p) = go (followsNameRule (nameRule t)) Refl p
  where
    go : (b : Bool) -> (0 q : followsNameRule (nameRule t) = b) -> (0 p : followsNameRule (nameRule t) = True) -> foundUserName t b q = Found (MkUserName t p)
    go True q p = rewrite proofsAgree q p in Refl
    go False q p = absurd (trans (sym q) p)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A literal author's name, named: `userNameLit "created_at"`, its rule decided by the type checker on the literal.
||| (Grizzle.UserName.Literal reads a bare literal as one, where a module holds no other ambiguous literal.)
public export
userNameLit : (s : String) -> {auto 0 ok : isUserName s = True} -> UserName
userNameLit s = MkUserName s ok
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
