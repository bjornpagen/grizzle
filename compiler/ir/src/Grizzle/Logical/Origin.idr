||| Where a read comes from (Logical.Program's ReadIR `readOrigin`), its own module so the emitters that answer a read by
||| it (Emit.Codecs' CaseSpec, Emit.Http's routes) name it without importing the read IR.
module Grizzle.Logical.Origin

%default total

||| A read an author declared, or a relation's CRUD get (Logical.Crud): its key's row by its primary key's parameters,
||| which an endpoint answers as the row itself, or as no row (404, the edge's NoRow) where the key finds none. A
||| declared read answers what it reads, its rows however many, none included.
public export
data ReadOrigin = Declared | CrudGet
