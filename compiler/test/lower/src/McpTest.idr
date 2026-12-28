||| Emit.Mcp's endpoint holds by type what its check refused at run time: a confirmation on a read, a field of no input
||| member, an empty message, an app tool's view past its endpoint's views, and a writing tool apps may call under
||| `apps: reads` do not type-check. Each block fails for its bug alone; its control, the same program without it,
||| elaborates beside it. Building this package is the check.
module McpTest

import Data.Fin
import Data.List1
import Grizzle.Base.Collections
import Grizzle.UserName
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Emit.Runtime
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Emit.Http
import Grizzle.Emit.Mcp
import Grizzle.Access.Endpoint

%default total

-- Control: a read asks no confirmation.
readUnconfirmed : Confirm k (ReadCase c ps kids rs)
readUnconfirmed = NoConfirm

-- bug B23 (control readUnconfirmed): a confirmation on a read's tool, refused at run time by checkMcp (ConfirmationField).
failing "Mismatch between: WriteCase"
  readElicits : Message -> Confirm k (ReadCase c ps kids rs)
  readElicits m = Elicit m []

-- Control: a message that says something.
asked : Message
asked = MkMessage "Align this item?" Refl

-- bug B23 (control asked): an empty confirmation message, refused at run time by checkMcp (ConfirmationField).
failing "Mismatch between: False and True"
  unasked : Message
  unasked = MkMessage "" Refl

-- Control: a field of an input of one member asks that member.
firstOfOne : ConfirmField 1
firstOfOne = MkConfirmField FZ "Reason" "Why" AskText

-- bug B23 (control firstOfOne): a field of a program whose input holds no member, refused at run time by checkMcp
-- (ConfirmationField, a field name its input lacks).
failing "Mismatch between: S ?k and 0"
  fieldOfNone : ConfirmField 0
  fieldOfNone = MkConfirmField FZ "Reason" "Why" AskText

-- Control: an app tool rendered in an endpoint's one view.
inItsView : ToolUi 1
inItsView = AppUi FZ ModelAndApp

-- bug B23 (control inItsView): an app tool whose view is none of its endpoint's, refused at run time by checkMcp
-- (AppResourceMissing).
failing "Mismatch between: S ?k and 0"
  inNoView : ToolUi 0
  inNoView = AppUi FZ ModelAndApp

-- Control: under `apps: reads`, a read any app may call.
readUnderReads : {0 ok : AppsRead e} -> AppLegal (AppsReadsOnly {e} ok) NoUi (ReadCase c ps kids rs)
readUnderReads = ReadsOnly Refl

-- bug B23 (control readUnderReads): under `apps: reads`, a write an app may call, refused at run time by checkMcp
-- (AppToolWritesUnderReads).
failing "Mismatch between: False and True"
  writeUnderReads : {0 ok : AppsRead e} -> AppLegal (AppsReadsOnly {e} ok) NoUi (WriteCase rs bs fp es cs calls)
  writeUnderReads = ReadsOnly Refl

-- ---------------------------------------------------------------------------------------------------------------
-- Cross-module ESM imports for endpoints serving programs in other schema modules

public export
projectPathLit : (s : String) -> {auto 0 ok : isProjectPath s = True} -> ProjectPath
projectPathLit s {ok} = MkProjectPath s ok

-- Relative generated module specifier across sibling packages (`../door/src/principals.schema.ts` ->
-- `../blueprint/src/{programs,publish-programs,preview-programs}.schema.ts`).
0 crossPackageSpecifiers :
  let door = projectPathLit "../door/src/principals.schema.ts"
      progs = projectPathLit "../blueprint/src/programs.schema.ts"
      pub = projectPathLit "../blueprint/src/publish-programs.schema.ts"
      prev = projectPathLit "../blueprint/src/preview-programs.schema.ts" in
  ( relativeGeneratedJs door progs = RelativeSpec (the String "../../blueprint/src/programs.schema.g.js")
  , relativeGeneratedJs door pub = RelativeSpec (the String "../../blueprint/src/publish-programs.schema.g.js")
  , relativeGeneratedJs door prev = RelativeSpec (the String "../../blueprint/src/preview-programs.schema.g.js") )
crossPackageSpecifiers = (Refl, Refl, Refl)

-- Same-module reference produces SameModule (0 cross-module imports).
0 sameModuleNeedsNoImport :
  let door = projectPathLit "../door/src/principals.schema.ts"
      loc = projectPathLit "src/principals.schema.ts" in
  ( relativeGeneratedJs door door = SameModule
  , relativeGeneratedJs loc loc = SameModule )
sameModuleNeedsNoImport = (Refl, Refl)

-- Same-directory sibling, child subdirectory, parent directory, inside-to-sibling-package, and unreachable outside-to-inside.
0 relativeSpecifierCases :
  let door = projectPathLit "../door/src/principals.schema.ts"
      bp = projectPathLit "../blueprint/src/programs.schema.ts"
      locP = projectPathLit "src/principals.schema.ts"
      locQ = projectPathLit "src/programs.schema.ts"
      nestedQ = projectPathLit "src/nested/programs.schema.ts"
      parentP = projectPathLit "src/door/principals.schema.ts" in
  ( relativeGeneratedJs locP locQ = RelativeSpec (the String "./programs.schema.g.js")
  , relativeGeneratedJs locP nestedQ = RelativeSpec (the String "./nested/programs.schema.g.js")
  , relativeGeneratedJs parentP locQ = RelativeSpec (the String "../programs.schema.g.js")
  , relativeGeneratedJs locP bp = RelativeSpec (the String "../../blueprint/src/programs.schema.g.js")
  , relativeGeneratedJs door locQ = UnreachablePath )
relativeSpecifierCases = (Refl, Refl, Refl, Refl, Refl)

-- Named cross-module import bindings print bare when uncontested, aliased when colliding, and are omitted from `.g.d.ts`.
0 crossModuleBindingAndDts :
  let answer = tsNameLit (the String "answerQuestion")
      aliased = tsNameLit (the String "answerQuestion$Import")
      single = DImportValues "../../blueprint/src/programs.schema.g.js" (MkImportBinding answer answer ::: []) in
  ( printBinding (MkImportBinding answer answer) = "answerQuestion"
  , printBinding (MkImportBinding answer aliased) = "answerQuestion as answerQuestion$Import"
  , printDecl Dts single = NotInTarget )
crossModuleBindingAndDts = (Refl, Refl, Refl)

-- Single-module placement never attaches local collision names or emits cross-module imports.
0 singleModulePlacementUnchanged :
  withTaken [tsNameLit (the String "doorEndpoints")] SameModulePrograms = SameModulePrograms
singleModulePlacementUnchanged = Refl
