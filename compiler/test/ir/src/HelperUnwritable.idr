||| A helper a rendering calls is defined: Scalar.Helpers' helperDefinition answers a HelperDef for every arm of Name's
||| closed Helper, so the term the registry types is installed whole. The bug class it closes: a helper Scalar.Sql
||| called that no installation installed, found at run time (42883) or refused at admission (the deleted GZ0090
||| ComputedCallingHelper). Written out here, asserted not to type-check beside their controls.
module HelperUnwritable

import Grizzle.Name
import Grizzle.Scalar.Helpers

%default total

-- The control: every helper's definition, total.
defined : Helper -> HelperDef
defined = helperDefinition

-- A definition table that leaves a helper out is no total function.
failing "missing is not covering."
  missing : Helper -> HelperDef
  missing HelperUtf8Bytes = helperDefinition HelperUtf8Bytes

-- And a definition of "none" has no constructor to be written by.
failing "Undefined name Undefined."
  none : HelperDef
  none = Undefined
