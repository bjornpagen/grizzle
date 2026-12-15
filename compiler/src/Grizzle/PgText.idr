||| A text PostgreSQL can hold: no U+0000. The description's run-time texts (a constant relation's text value, a
||| function's body, a text resource) are PgTexts as read, so a statement that carries one as a literal needs no check.
module Grizzle.PgText

%default total

||| Whether a text holds U+0000, which no PostgreSQL text can.
public export
hasNul : String -> Bool
hasNul s = elem '\0' (unpack s)

||| A text PostgreSQL can hold: no U+0000 (a text column, a literal, a setting's value). Minted by `pgText` for a constant
||| (its proof by evaluation), by the description's reader, or by a check that refuses U+0000.
public export
record PgText where
  constructor MkPgText
  raw : String
  0 noNul : hasNul raw = False

||| A constant's text, its U+0000-freedom proved by evaluation.
public export
pgText : (s : String) -> {auto 0 ok : hasNul s = False} -> PgText
pgText s = MkPgText s ok

export
Eq PgText where
  a == b = a.raw == b.raw
