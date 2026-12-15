||| Author's names written as literals: a module that imports this one reads `"created_at"` at type IdentName, the
||| naming rule decided by the type checker on the literal (a literal that breaks it does not type-check). Imported
||| where literals name attributes (tests, the few names the compiler itself declares), never re-exported, so a
||| literal elsewhere stays a String.
module Grizzle.UserName.Literal

import Grizzle.UserName

%default total

||| A literal author's name.
public export
fromString : (s : String) -> {auto 0 ok : isIdentName s = True} -> IdentName
fromString s = MkIdentName s ok
