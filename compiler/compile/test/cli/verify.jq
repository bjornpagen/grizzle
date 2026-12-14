# Each node below is its object's zero-based preorder position in the input description.
# The labels name expected outcomes independently of either compiler.
def expected:
   if .label == "valid" then
     # generate reaches the lowering (lane N-EMIT), which refuses what it does not lower yet, GZ0090 at nodes of its
     # own choosing as it grows: held as refused GZ0090 at some node of Web, never generated. migrateNew and plan are
     # refused at the description.
     (if .kind=="generate" then {code:"GZ0090",limit:true} else {code:"GZ0090",nodes:[0]} end)
   elif .label == "double-query" then {code:"GZ0104",nodes:[41],sources:["query \"Web.itemsByTag\""],first:"Web"}
   elif .label == "relation-query" then {code:"GZ0104",nodes:[19],sources:["query \"Web.Item\""],first:"Web"}
   elif .label == "later-layers" then {code:"GZ0104",nodes:[25,65],sources:["query \"B.itemsByTag\"","query \"Web.itemsByTag\""],first:"A"}
   elif .label == "login" then {code:"GZ0104",nodes:[9],sources:["login role \"Web.site\""],first:"Web"}
   elif .label == "unknown-key" then {code:"GZ0103",nodes:[45]}
   elif .label == "malformed" then {code:"GZ0001",path:(
     (if .kind=="generate" then "$.request.inputs[0]" else "$.request.installations[0].input" end)
     + ".description.schemas[0].queries[0].body.arms[0].atoms[0].source.name")}
   else error("unknown case") end;
def valid($want):
  .format=="grizzle.engine.answer" and .version==2 and
  (.answer |
   if $want.path then .kind=="unreadable" and .code==$want.code and .path==$want.path
   else .kind=="refused" and
      (if $want.limit then (.refusals|length) > 0 else ([.refusals[]?.at.node] == $want.nodes) end) and
      (all(.refusals[]?; .code==$want.code and .at.root=="Web" and .at.kind=="node")) and
      (if $want.first then .refusals as $rs | all(range(0; $want.nodes|length);
           . as $i | $rs[$i].message | gsub("\u0060";"\"")
              | startswith($want.sources[$i]) and contains("first in schema layer \"" + $want.first + "\""))
       else true end)
   end);
if length != ($cases|length) or length!=21 then error("expected 21 answers")
else . as $answers | [range(0;length) as $i |
  $cases[$i] as $case | ($case|expected) as $want | $answers[$i] as $got |
  select(($got|valid($want))|not) |
  {line:($i+1),kind:$case.kind,case:$case.label,want:$want,got:($got.answer.path // [$got.answer.refusals[]?|[.code,.at.node]])}]
end
