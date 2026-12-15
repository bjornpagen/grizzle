||| The bug classes Grizzle.Doc closes, each written as the buggy program and asserted not to type-check, beside its
||| control: a message's quoting is its token's type, a message is a Doc until it leaves the engine, and prose is the
||| engine's literals alone.
module DocTest

import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Doc.Prose

%default total

-- Control: an author's rejected text shown, and a name the boundary validated quoted, each by its own token.
shownText : String -> Doc
shownText t = Shown t

quotedName : String -> Doc
quotedName n = Quote (QName n)

-- bug B31 (control shownText): an author's rejected text quoted as a name (the caller chose `quoted` where `shown`
-- was due, so a text holding a control character or a non-NFC sequence printed raw between backticks): only a
-- Quotable is quoted, and shown text is a Doc, never a Quotable.
failing "Mismatch between: Doc and Quotable"
  quotedRejected : String -> Doc
  quotedRejected t = Quote (Shown t)

-- Control: a refusal's message rendered to text where it leaves the engine.
messageText : RefusalKind -> String
messageText k = renderDoc (refusalDoc k)

-- bug B31 (control messageText): a message carried as text inside the engine, where String helpers chose each
-- name's quoting: a message is a Doc until it is rendered at the boundary.
failing "Mismatch between: Doc and String"
  messageAsText : RefusalKind -> String
  messageAsText k = refusalDoc k

-- Control: the engine's own prose, a literal proved prose while Idris type-checks.
literalProse : Doc
literalProse = "is declared twice"

-- bug B31 (control literalProse): a run-time text passed off as the engine's prose, printed raw, neither quoted nor
-- shown: prose is a literal alone.
failing "Can't find an implementation for proseChars"
  proseOf : String -> Doc
  proseOf t = fromString t

-- bug B31 (control literalProse): a quote written into prose by hand, which only a token prints: a literal holding a
-- backtick is no prose.
failing "Can't find an implementation for False = True"
  handQuoted : Doc
  handQuoted = "declare apps `readsAndWrites`"
