module PsqlGateTest

import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Ddl.Reader

%default total

-- A psql entry over a gated relation is refused by name (GZ0714 GatedUnderPsql), a constant gate as well as a claim's:
-- a psql caller states its own claims, so no gate stands in a psql entry. An ungated relation's entry is admitted.
export
psqlGateChecks : List (String, Bool)
psqlGateChecks =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  let staff = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName "s") (userNameLit "Staff"))
      items = MkQualName (MkSchemaName "s") (userNameLit "StaffItems")
=======
  let staff = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName "s") "Staff")
      items = MkQualName (MkSchemaName "s") "StaffItems"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let staff = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName "s") "Staff")
      items = MkQualName (MkSchemaName "s") "StaffItems"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      gate : Expr {r = EmptyRoster} [] TyBool
      gate = ELit TyBool (LitBool True) in
  [ ("a psql entry over a gated relation is refused, naming its principal and relation",
     case ungatedEntry [AtKey "psqlLogins", AtIndex 0] staff items [gate] of
       Refused (MkNonEmpty (MkRefusal _ (ReleaseRefused p q (GatedUnderPsql []))) []) => p == staff && q == items
       _ => False)
  , ("a psql entry over an ungated relation is admitted",
     case ungatedEntry [AtKey "psqlLogins", AtIndex 0] staff items (the (List (Expr {r = EmptyRoster} [] TyBool)) []) of
       Done Refl => True
       _ => False) ]
