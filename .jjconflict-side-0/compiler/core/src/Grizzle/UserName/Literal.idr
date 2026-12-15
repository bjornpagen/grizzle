<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| Author's names written as literals: a module that imports this one reads `"created_at"` at type IdentName, the
=======
||| Author's names written as literals: a module that imports this one reads `"created_at"` at type UserName, the
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| Author's names written as literals: a module that imports this one reads `"created_at"` at type UserName, the
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| naming rule decided by the type checker on the literal (a literal that breaks it does not type-check). Imported
||| where literals name attributes (tests, the few names the compiler itself declares), never re-exported, so a
||| literal elsewhere stays a String.
module Grizzle.UserName.Literal

import Grizzle.UserName

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| A literal identifier, decided by the type checker on the literal.
public export
fromString : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
fromString s with (identName s)
  fromString s | IsIdentName i = i
  fromString s | NotIdentName _ = void ok
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A literal author's name.
public export
fromString : (s : String) -> {auto 0 ok : isUserName s = True} -> UserName
fromString s = MkUserName s ok
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
