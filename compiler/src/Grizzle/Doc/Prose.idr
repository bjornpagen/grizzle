||| The engine's prose, as string literals: imported by the modules that build messages (Grizzle.Refusal.Format,
||| Grizzle.Ice), so a literal where a Doc is due is prose, proved while Idris type-checks, and a run-time text never
||| is. Kept apart from Grizzle.Doc, so a module that only renders a message sees one `fromString`.
module Grizzle.Doc.Prose

import Grizzle.Doc

%default total

||| A literal as prose: refused unless it is prose (Grizzle.Doc.isAsciiProse).
public export
fromString : (s : String) -> {auto 0 ok : isAsciiProse s = True} -> Doc
fromString s {ok} = Prose s ok
