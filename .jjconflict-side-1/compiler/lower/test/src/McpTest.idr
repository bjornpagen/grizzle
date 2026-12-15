||| Emit.Mcp's endpoint holds by type what its check refused at run time: a confirmation on a read, a field of no input
||| member, an empty message, an app tool's view past its endpoint's views, and a writing tool apps may call under
||| `apps: reads` do not type-check. Each block fails for its bug alone; its control, the same program without it,
||| elaborates beside it. Building this package is the check.
module McpTest

import Data.Fin
import Grizzle.Types
import Grizzle.Emit.Codecs
import Grizzle.Emit.Mcp
import Grizzle.Access.Endpoint

%default total

-- Control: a read asks no confirmation.
readUnconfirmed : Confirm k (ReadCase c ps kids)
readUnconfirmed = NoConfirm

-- bug B23 (control readUnconfirmed): a confirmation on a read's tool, refused at run time by checkMcp (ConfirmationField).
failing "Mismatch between: WriteCase"
  readElicits : Message -> Confirm k (ReadCase c ps kids)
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
readUnderReads : {0 ok : AppsRead e} -> AppLegal (AppsReadsOnly {e} ok) NoUi (ReadCase c ps kids)
readUnderReads = ReadsOnly Refl

-- bug B23 (control readUnderReads): under `apps: reads`, a write an app may call, refused at run time by checkMcp
-- (AppToolWritesUnderReads).
failing "Mismatch between: False and True"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  writeUnderReads : {0 ok : AppsRead e} -> AppLegal (AppsReadsOnly {e} ok) NoUi (WriteCase rs bs fp)
=======
  writeUnderReads : {0 ok : AppsRead e} -> AppLegal (AppsReadsOnly {e} ok) NoUi (WriteCase rs bs fp es)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  writeUnderReads : {0 ok : AppsRead e} -> AppLegal (AppsReadsOnly {e} ok) NoUi (WriteCase rs bs fp es)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  writeUnderReads : {0 ok : AppsRead e} -> AppLegal (AppsReadsOnly {e} ok) NoUi (WriteCase rs bs fp es)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  writeUnderReads = ReadsOnly Refl
