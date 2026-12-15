||| One law no FOREIGN KEY checks (a set-wise inclusion, or a native one enforced at commit), as a statement that writes
||| rows outside the programs reads it: Lower.LawCheck derives one per law (the one derivation), and the crossing's
||| verification and `grizzle migrate` read it, so every writer of rows outside the programs holds a law alike.
module Grizzle.Ddl.Law

import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print

%default total

||| A law: its name (the constraint its probe raises under), its child's and parent's tables, whether any row breaks it
||| (`exists`: one EXISTS), and the child rows that break it (`violations`, unlimited: the reader bounds it).
public export
record LawCheck where
  constructor MkLawCheck
  name : SqlIdent
  child : QualIdent
  parent : QualIdent
  exists : Sql
  violations : Sql
