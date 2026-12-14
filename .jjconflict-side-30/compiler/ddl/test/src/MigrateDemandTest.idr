module MigrateDemandTest

-- Migrate.Demand's footprints, held at compile time: a statement's lock-table objects counted for TOAST, a body's
-- reach and a long catalog datum, for any table name. The proofs reduce `footprint`, so a footprint that drops one of
-- these objects fails to build here.

import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms
import Grizzle.Migrate.Demand
import Grizzle.Ddl.Key

%default total

||| A write to a table with a TOAST table and two indexes keeps the table, its TOAST table and index, and both indexes.
export
0 toastedWrite : (q : QualIdent) -> length (footprint (MkStatementFacts UpdateRows [(Target, MkTableFacts q Toasted 2 0)] [])) = 5
toastedWrite q = Refl

||| The same write to a table with no TOAST table keeps the table and its indexes.
export
0 untoastedWrite : (q : QualIdent) -> length (footprint (MkStatementFacts UpdateRows [(Target, MkTableFacts q Untoasted 2 0)] [])) = 3
untoastedWrite q = Refl

||| A heap rewrite keeps the transient heap, its row type and, for a TOAST-bearing table, its TOAST table and index, and
||| every constraint and index of the table (dropped and re-added around the type change); pg_constraint's, pg_attrdef's
||| and pg_statistic's TOAST relations make up the rest.
export
0 toastedRewrite : (q : QualIdent)
                -> length (footprint (MkStatementFacts (AlterColumnType Rewritten) [(Target, MkTableFacts q Toasted 1 3)] [])) = 17
toastedRewrite q = Refl

||| A function's creation locks every object its body reaches, and pg_proc's TOAST table and index for its body.
export
0 bodyReach : (a, b : ObjKey) -> length (footprint (MkStatementFacts CreateFunction [] [a, b])) = 4
bodyReach a b = Refl

||| A replaced function reaches its prior definition too (the caller passes its key), and pg_proc's TOAST.
export
0 replacedBody : (prior, a : ObjKey) -> length (footprint (MkStatementFacts ReplaceFunction [] [prior, a])) = 4
replacedBody prior a = Refl

||| Dropping a domain's check deletes its expression's row from pg_constraint, which may keep pg_constraint's TOAST.
export
0 domainDrop : length (footprint (MkStatementFacts DropDomainCheck [] [])) = 2
domainDrop = Refl

||| A validation reads a table's rows under SHARE UPDATE EXCLUSIVE and keeps only the table.
export
0 validation : (q : QualIdent) -> length (footprint (MkStatementFacts ValidateCheck [(Target, MkTableFacts q Toasted 3 4)] [])) = 1
validation q = Refl
