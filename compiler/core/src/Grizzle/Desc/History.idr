||| An installation's history and its codebook. checkInstallation advances the history's codebook over the checked
||| schema and holds it in the checked installation; nothing after it reads the snapshot's codes.
|||
||| Codes are installation history, not description facts: a label keeps its code across every later version, a removed
||| label's code is retired (never reused, so no stored value ever moves), and a new label takes the next code.
module Grizzle.Desc.History

import Grizzle.Base.Prelude
import Grizzle.Types

%default total

||| One code of an enumeration's codes: a live label, or a retired code (its label removed; the code is never reused).
public export
data Slot = Live String | Retired

export
Eq Slot where
  Live a == Live b = a == b
  Retired == Retired = True
  _ == _ = False

||| An enumeration's codes: its declaration's name, whether its order is meaningful, and its codes, code i at index i.
public export
record EnumCodes where
  constructor MkEnumCodes
  name : QualName
  order : OrderState
  slots : List Slot

||| Every enumeration's codes of an installation, by its enumeration's qualified name.
public export
record Codebook where
  constructor MkCodebook
  enumerations : List EnumCodes

||| An installation's history: no installation yet, or an installed one with what its committed snapshot holds. One
||| type throughout: a request carries `History Json` (the committed snapshot's text, as read), the pipeline reads
||| it once into `History Snapshot`, and the checker takes `History Codebook`, the snapshot's codebook.
public export
data History : Type -> Type where
  ||| No installation yet: no folder `migrations/<root>/`, so nothing installed (no objects, contracts or codes).
  Fresh : History a
  ||| An installed installation: what its committed snapshot holds.
  Installed : a -> History a

export
Functor History where
  map _ Fresh = Fresh
  map f (Installed x) = Installed (f x)
