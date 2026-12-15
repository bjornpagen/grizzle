||| A set-returning builtin (Logical.Rel's AtomsBuiltin) reads only the atoms written before it, at its function's
||| heading: its arguments are terms over their rows, and its row's heading is `builtinHeading` of its function.
module BuiltinUnwritable

import Grizzle.UserName.Literal
import Data.List
import Data.Nat
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- No user type: the empty roster.

hText : Heading EmptyRoster
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
hText = MkHeading [MkAttribute (Authored (identLit (userNameLit "t"))) TyText] Refl

refText : RelRef BuiltinUnwritable.hText
refText = MkRelRef (MkQualName (MkSchemaName "S") (userNameLit "Texts")) hText (MkNonEmpty (MkNonEmpty 0 []) []) []
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
hText = MkHeading [MkAttribute (Authored (userNameLit "t")) TyText] Refl

refText : RelRef BuiltinUnwritable.hText
refText = MkRelRef (MkQualName (MkSchemaName "S") "Texts") hText (MkNonEmpty (MkNonEmpty 0 []) []) []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The first atom's text, read over the rows after it.
textOfAtom : Expr {r = EmptyRoster} [BuiltinUnwritable.hText] TyText
textOfAtom = ECol (MkRowIx 0 Refl) (MkColIx 0 TyText Refl)

-- The control: a rest of the text of the atom before it, at rest's heading.
restAfterItsAtom : Atoms {r = EmptyRoster} [] [] [builtinHeading FRest, BuiltinUnwritable.hText]
restAfterItsAtom = AtomsBuiltin (AtomsSnoc AtomsNil (AtomRel refText)) (BRest textOfAtom (ELit TyText (LitText "a/"))) Refl

-- A rest before the atom whose text it reads: its arguments are terms over no row.
failing "Mismatch between: [hText] and []."
  restBeforeItsAtom : Atoms {r = EmptyRoster} [] [] [BuiltinUnwritable.hText, builtinHeading FRest]
  restBeforeItsAtom = AtomsSnoc (AtomsBuiltin AtomsNil (BRest textOfAtom (ELit TyText (LitText "a/"))) Refl) (AtomRel refText)

-- A rest read at the pieces' heading.
failing "Mismatch between: [] and [MkAttribute (Authored pieceName) TyText]."
  restAsPieces : Atoms {r = EmptyRoster} [] [] [builtinHeading FSplit, BuiltinUnwritable.hText]
  restAsPieces = AtomsBuiltin (AtomsSnoc AtomsNil (AtomRel refText)) (BRest textOfAtom (ELit TyText (LitText "a/"))) Refl
