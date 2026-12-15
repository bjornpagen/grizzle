<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E'INDEX_ONLY_SCAN(g__0 "Docs"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__yg3xejtg437cl4edqilzt7yqikjx65fd6th2cbazcaau444sztga(text) AS SELECT g__0."number" AS "number" FROM "Docs"."Version" AS g__0 WHERE g__0."doc" = $1::text ORDER BY g__0."number";
SET pg_plan_advice.advice = E''; PREPARE s__xj4uw4zecnznt2b3wz6xlikpkgkz7dsxtp2hailase6rnj7g5yoa(int8[], text[]) AS SELECT * FROM "__grizzle__Docs".w__vkqhuadvcx5ra7kgl5eotmqqapqe32kmjxhkwn7yz5yfk44nykpa($1::int8[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__bc6a7uzhnbgox5d3yaiu5tezymffrcry2ainr4ey2cud7xsujykq(text[], int8[]) AS SELECT * FROM "__grizzle__Docs".w__vpn7coalzid464cennwo2trjd5oasy33jepaageabxxkczinmtaq($1::text[], $2::int8[]) AS __c;
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Docs"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__etfmczri5rpymnaakojed5ihaimcdzc4wca2mh6wlhqiuw4wtzeq(text) AS SELECT g__0."number" AS "number" FROM "Docs"."Version" AS g__0 WHERE g__0."doc" = $1::text ORDER BY g__0."number";
SET pg_plan_advice.advice = E''; PREPARE s__getlhh3rbaxertlxed777vi3k346hoj2vhsv6r4qn6mh56tp6gqa(int8[], text[]) AS SELECT * FROM "__grizzle__Docs".w__gsdkh46oyozytky4v242u5bdslfudhbyvurisru3pr36u6prqksa($1::int8[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__67ggrrd6xzgrlr3qhhw22q6o5kk4p4frkp5b7lpcjpwfibny5jbq(text[], int8[]) AS SELECT * FROM "__grizzle__Docs".w__tudcwzj5bgyxr6j3ei2rqz5lsstdam3sj2qiohhyh6aap65xzdhq($1::text[], $2::int8[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Docs"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__etfmczri5rpymnaakojed5ihaimcdzc4wca2mh6wlhqiuw4wtzeq(text) AS SELECT g__0."number" AS "number" FROM "Docs"."Version" AS g__0 WHERE g__0."doc" = $1::text ORDER BY g__0."number";
SET pg_plan_advice.advice = E''; PREPARE s__vbok6kjiqdsa5izvxrbdojlewoqr7xegr6lnyfkmbui2r4p3wzbq("__grizzle__Docs"."t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa"[]) AS SELECT * FROM "__grizzle__Docs".w__idlko6hraidoxfrslosc3xe6zwoctiamqjpas7ovug5hxsfo2s2a($1::"__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qyh7cp5me5hzgpv4wx3caaq7inxclxj24wpe2gtxqm3qo52kfyta("__grizzle__Docs"."t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na"[]) AS SELECT * FROM "__grizzle__Docs".w__7mv6zche7uxev6v4fv7mqj4yq3ovzg774mtvvo64du3fgsenchwa($1::"__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Docs"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__etfmczri5rpymnaakojed5ihaimcdzc4wca2mh6wlhqiuw4wtzeq(text) AS SELECT g__0."number" AS "number" FROM "Docs"."Version" AS g__0 WHERE g__0."doc" = $1::text ORDER BY g__0."number";
SET pg_plan_advice.advice = E''; PREPARE s__vbok6kjiqdsa5izvxrbdojlewoqr7xegr6lnyfkmbui2r4p3wzbq("__grizzle__Docs"."t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa"[]) AS SELECT * FROM "__grizzle__Docs".w__idlko6hraidoxfrslosc3xe6zwoctiamqjpas7ovug5hxsfo2s2a($1::"__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qyh7cp5me5hzgpv4wx3caaq7inxclxj24wpe2gtxqm3qo52kfyta("__grizzle__Docs"."t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na"[]) AS SELECT * FROM "__grizzle__Docs".w__7mv6zche7uxev6v4fv7mqj4yq3ovzg774mtvvo64du3fgsenchwa($1::"__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
