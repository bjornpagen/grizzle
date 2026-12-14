||| An installation's history, as a request carries it beside its compile input, decoded once at the boundary: a fresh
||| installation, or one already installed with its committed codebook. checkInstallation advances the codebook over
||| the checked schema and holds it in the checked installation; nothing after it reads the snapshot.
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

public export
data History : Type where
  ||| No installation yet: the empty codebook.
  Fresh : History
  ||| An installed installation: the committed snapshot's codebook.
  Installed : Codebook -> History
