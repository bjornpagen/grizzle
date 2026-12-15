||| A mark's output (Logical.Rel's MarkOut) is a projection over the mark's own row, its one boolean (markRow, row 0),
||| above the left row: its type names that row. Written unqualified in a constructor's type, a global's lowercase name
||| is bound as an implicit variable instead, and MarkOut then took a projection over any row as the mark's (the
||| R4-WIDTH scaffold of DMark did): a mark read from another row typed.
module MarkUnwritable

import Grizzle.UserName.Literal
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- The left row: one int8.
hL : Heading r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
hL = MkHeading [MkAttribute (Authored (identLit (userNameLit "n"))) TyInt8] Refl

-- A row of one boolean that is no mark's.
hX : Heading r
hX = MkHeading [MkAttribute (Authored (identLit (userNameLit "flag"))) TyBool] Refl

-- The marked row: the left row's column and the mark.
hB : Heading r
hB = MkHeading [MkAttribute (Authored (identLit (userNameLit "n"))) TyInt8, MkAttribute (Positional 1 0) TyBool] Refl
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
hL = MkHeading [MkAttribute (Authored (userNameLit "n")) TyInt8] Refl

-- A row of one boolean that is no mark's.
hX : Heading r
hX = MkHeading [MkAttribute (Authored (userNameLit "flag")) TyBool] Refl

-- The marked row: the left row's column and the mark.
hB : Heading r
hB = MkHeading [MkAttribute (Authored (userNameLit "n")) TyInt8, MkAttribute (Positional 1 0) TyBool] Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The control: the marked row read over the mark's own row (row 0) above the left row.
fromMark : Proj {r} [Rel.markRow, MarkUnwritable.hL] (attributes MarkUnwritable.hB) -> DOut {r} DMark [] MarkUnwritable.hL MarkUnwritable.hL MarkUnwritable.hB
fromMark p = MarkOut hB p

-- bug B08 (control fromMark): a mark's output read over a boolean row that is no mark's (the name markRow bound as a variable)
failing "Positional 0 0"
  fromFlag : Proj {r} [MarkUnwritable.hX, MarkUnwritable.hL] (attributes MarkUnwritable.hB) -> DOut {r} DMark [] MarkUnwritable.hL MarkUnwritable.hL MarkUnwritable.hB
  fromFlag p = MarkOut hB p
