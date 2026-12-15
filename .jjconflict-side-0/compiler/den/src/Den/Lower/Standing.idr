||| Den.Lower.Standing: where a commanded or scheduled root stands, read by the flow's writer, never by den's tables'
||| names: for each root kind R,
|||   `<stem>Standing<R>(root)`  one row: (root, admission, finish), admission requested | admitted | skipped and finish
|||                               unfinished | done | failed (no root requested: no row)
|||   `<stem>Roots<R>()`         every requested root of the kind with the same two states (it reads the request relation
|||                               whole: its scan is stated)
||| Each state is a closed enumeration; no arm stands for "none".
module Den.Lower.Standing

import Data.List
import Data.List.Elem
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Request

%default total

public export
data StandingAdmission = SRequested | SAdmitted | SSkipped

public export
data StandingFinish = SUnfinished | SDone | SFailed

standingAdmissionName : StandingAdmission -> Name
standingAdmissionName SRequested = MkName "requested" Refl
standingAdmissionName SAdmitted = MkName "admitted" Refl
standingAdmissionName SSkipped = MkName "skipped" Refl

standingFinishName : StandingFinish -> Name
standingFinishName SUnfinished = MkName "unfinished" Refl
standingFinishName SDone = MkName "done" Refl
standingFinishName SFailed = MkName "failed" Refl

||| The two states' enumerations.
export
standingEnumerations : FlowNames -> List EnumerationDesc
standingEnumerations ns =
  [ MkEnumeration (ns.enumeration EStandingAdmission)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
      (ValuesUnordered [standingAdmissionName SRequested, standingAdmissionName SAdmitted, standingAdmissionName SSkipped])
  , MkEnumeration (ns.enumeration EStandingFinish)
      (ValuesUnordered [standingFinishName SUnfinished, standingFinishName SDone, standingFinishName SFailed]) ]
=======
      (ValuesUnordered (MkNonEmpty (standingAdmissionName SRequested) [standingAdmissionName SAdmitted, standingAdmissionName SSkipped]))
  , MkEnumeration (ns.enumeration EStandingFinish)
      (ValuesUnordered (MkNonEmpty (standingFinishName SUnfinished) [standingFinishName SDone, standingFinishName SFailed])) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

admissionTy : FlowNames -> TypeDesc
admissionTy ns = TypeEnum (ns.enumeration EStandingAdmission) SubsetEvery

finishTy : FlowNames -> TypeDesc
finishTy ns = TypeEnum (ns.enumeration EStandingFinish) SubsetEvery

||| What a flow's roots' standing reads are, a root kind each.
public export
record StandingReads where
  constructor MkStandingReads
  root     : Name
  standing : Name
  roots    : Name

-- The five arms over the request row (atom 0), its root `r`: requested and not admitted; skipped; admitted with its
-- finish not resulted; admitted with its finish done; admitted with its finish failed.
standingRules : FlowNames -> AtomDesc -> NonEmpty RuleDesc
standingRules ns req =
  let r = ExprAttribute (safeNat 0) (colName ColRoot)
      out = \a, f => MkNonEmpty (MkProjected (colName ColRoot) (HeadTerm r))
                       [ MkProjected (MkName "admission" Refl) (HeadTerm (ExprLiteral (ValueTyped (admissionTy ns) (standingAdmissionName a).text)))
                       , MkProjected (MkName "finish" Refl) (HeadTerm (ExprLiteral (ValueTyped (finishTy ns) (standingFinishName f).text))) ]
      admittedAs = \o => atom ns RAdmission [Bind ColRoot r, Bind ColOutcome (ExprLiteral (admissionValue ns o))]
      group = atom ns RGroup [Bind ColRoot r, Bind ColGroup r]
      finish = attrOf (Fixed RGroup) (safeNat 2) ColFinish
      resulted = \o => atom ns RResult [Bind ColRoot r, Bind ColTask finish, Bind ColOutcome (outcomeValue ns o)] in
  MkNonEmpty (MkRule [req] [absent ns RAdmission [Bind ColRoot r]] (out SRequested SUnfinished))
    [ MkRule [req, admittedAs Skipped] [] (out SSkipped SUnfinished)
    , MkRule [req, admittedAs Admitted, group] [absent ns RResult [Bind ColRoot r, Bind ColTask finish]] (out SAdmitted SUnfinished)
    , MkRule [req, admittedAs Admitted, group, resulted Done_] [] (out SAdmitted SDone)
    , MkRule [req, admittedAs Admitted, group, resulted Failed_] [] (out SAdmitted SFailed) ]

||| Each root kind's two standing reads.
export
standingOf : JsonPath -> FlowNames -> (f : Flow) -> List (Request f.sigs) -> Outcome (List StandingReads, List QueryDesc)
standingOf at ns f rs = gatherAll one rs `andThen` \xs => Done (map (\(s, _) => s) xs, concatMap (\(_, q) => q) xs)
  where
    one : Request f.sigs -> Outcome (StandingReads, List QueryDesc)
    one q = both (mintComposed at f.stem f.sigs (StandingQuery q.root)) (mintComposed at f.stem f.sigs (RootsQuery q.root)) `andThen` \(sn, rn) =>
      let rel = q.relation.name
          mine = MkAtom (SourceRelation rel) [MkBinding (colName ColRoot) (param PRoot)]
          every = MkAtom (SourceRelation rel) [] in
      Done (MkStandingReads q.rootKind.name sn rn,
            [ MkQuery sn Many [typed sha256 PRoot] (RelRules (standingRules ns mine)) [] [] PremiseNone
            , MkQuery rn Many [] (RelRules (standingRules ns every)) [] [rel] PremiseNone ])
