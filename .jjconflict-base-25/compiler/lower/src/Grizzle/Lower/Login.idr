||| An installation's logins lowered to the generated module's login values (Emit.Codecs' LoginSpec): each declared login
||| role's Program Login, made by Program's mkLogin from its declaration and the installation's own facts, never written
||| by hand. What a login holds beside its declaration:
|||
||| - its contract id, the content address of what it serves: SHA-256 (domain "grizzle.contract.v1") of its programs'
|||   printed module (Emit.Js, the code its runtime executes) and its members but the contract id and fingerprint
|||   themselves; its fingerprint is that digest's hex (one binding is one contract). N-MIGRATE's apply records exactly
|||   this id for each login it serves.
||| - its domains: every CHECK of every domain the installation creates (each refinement type's and each roster's), with
|||   the domain's name, the pair the runtime answers DomainRefused by (a 23514's DATATYPE and CONSTRAINT).
||| - its load connections: none unless a principal it serves runs a load, whose count the declaration does not state yet
|||   (refused at the login until it does).
||| - its verifier's lock key: the first eight bytes of the installation root's SHA-256 (domain "grizzle.verifier.v1"),
|||   one key an installation, so one verifier is elected per installation.
||| - its verifier's cases: none yet (each read's expected plan is the planner's to state; until then the verifier checks
|||   nothing, and the login says so by its empty list).
module Grizzle.Lower.Login

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js

%default total

notYet : JsonPath -> String -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : String -> Outcome a
ice m = Internal (MkIce ("Lower.Login: " ++ m))

traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ [] = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

author : JsonPath -> String -> Outcome UserName
author p s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => ice ("a declared name the checker admitted is no author's name: " ++ s ++ " at " ++ printJsonPath p)

||| How long a binding's lease lives unrenewed, in milliseconds: the runtime renews it when a quarter has passed, and
||| admission (N-MIGRATE's Live check) counts a binding live while its lease is younger.
leaseTtlMillis : Bits32
leaseTtlMillis = 30000

||| The installation's verifier lock key: the first eight bytes of its root's SHA-256, big-endian, as a signed int8.
verifierLockKeyOf : RootName -> Int64
verifierLockKeyOf root =
  let bytes = take 8 (bytesToList (digestBytes (sha256Domain (digestDomain "grizzle.verifier.v1" Refl) (bytesFromUtf8 (userNameText root)))))
      unsigned = foldl (\acc, b => acc * 256 + cast {to = Integer} b) 0 bytes in
  cast (if unsigned >= 9223372036854775808 then unsigned - 18446744073709551616 else unsigned)

||| Every CHECK of every domain the installation creates, with its domain's name.
domainChecksOf : List DomainObj -> List DomainCheck
domainChecksOf = concatMap (\d => map (\c => MkDomainCheck c.name d.name.name) d.checks)

||| A login's contract id: the SHA-256 (domain "grizzle.contract.v1") of its programs' printed module and its whole served
||| JSON (its name, members, verifier and roles) but the contract id and fingerprint themselves (Neon, login finding 1).
contractIdOf : List TsDecl -> Login -> Digest
contractIdOf decls l =
  let members = case loginJson l of
        JObject ms => filter (\(k, _) => k /= "contractId" && k /= "fingerprint") ms
        other => [("login", other)]
      text = printTs Js (MkTsModule decls) ++ "\n" ++ printJson (JObject members) in
  sha256Domain (digestDomain "grizzle.contract.v1" Refl) (bytesFromUtf8 text)

||| The programs a login serves: each whose roles include one of its principals.
servedBy : List String -> List ProgramSpec -> List ProgramSpec
servedBy principals = filter (\p => any (\r => elem r principals) (mapKeys p.roles))

-- Whether a program is a load (its staging tables stream on the login's load connections).
isLoad : ProgramSpec -> Bool
isLoad p = case p.shape of
  LoadCase _ _ => True
  _ => False

||| Each declared login of an installation as the module states it: its Login (mkLogin, its contract id the content
||| address of what it serves), its principals' claims (none yet: a principal reading claims is refused at the login),
||| and its verifier's cases (none yet).
export
loginSpecsOf : RootName -> SemanticDesc -> List DomainObj -> List ProgramSpec -> Outcome (List LoginSpec)
loginSpecsOf root d domains programs =
  traverseO login (concatMap (\(i, s) => map (\(j, l) => (s, [AtKey "schemas", AtIndex i, AtKey "loginRoles", AtIndex j], l))
                                            (indexed s.loginRoles))
                              (indexed (neToList d.schemas)))
  where
    indexed : List a -> List (Nat, a)
    indexed = go 0
      where
        go : Nat -> List a -> List (Nat, a)
        go _ [] = []
        go k (x :: xs) = (k, x) :: go (S k) xs

    principalOf : SchemaDesc -> Name -> Lookup PrincipalDesc
    principalOf s n = findFirst (\p => p.name.text == n.text) s.principals

    login : (SchemaDesc, JsonPath, LoginRoleDesc) -> Outcome LoginSpec
    login (s, at, l) =
      let names = map (.text) (neToList l.principals)
          served = servedBy names programs in
      andThen (traverseO principal (neToList l.principals)) (\pds =>
      if any (\pd => not (null pd.claims)) pds then notYet at "a login serving a principal that reads claims"
      else if any isLoad served then notYet at "a login serving a load, whose load connections its declaration does not state"
      else
        andThen (author at l.name.text) (\u =>
        andThen (traverseO (author at) names) (\roles =>
        andThen (moduleValues served []) (\decls =>
          let decl = MkLoginDecl u "" (sha256 emptyBytes) (cast l.connections.value) 0 (cast l.slaMillis.value) leaseTtlMillis
                       (verifierLockKeyOf root) (domainChecksOf domains) [] roles
              cid = contractIdOf decls (mkLogin root decl)
              final = mkLogin root ({ fingerprint := digestHex cid, contractId := cid } decl) in
          Done (MkLoginSpec final emptyMap)))))
      where
        -- A login's principal is declared in its layer (the checker resolved it); one not found is an internal error.
        principal : Name -> Outcome PrincipalDesc
        principal p = case principalOf s p of
          Found pd => Done pd
          Missing => ice ("the login " ++ l.name.text ++ "'s principal " ++ p.text ++ " is not declared in its layer")
