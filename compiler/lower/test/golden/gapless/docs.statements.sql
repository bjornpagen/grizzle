SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Docs"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__etfmczri5rpymnaakojed5ihaimcdzc4wca2mh6wlhqiuw4wtzeq(text) AS SELECT g__0."number" AS "number" FROM "Docs"."Version" AS g__0 WHERE g__0."doc" = $1::text ORDER BY g__0."number";
<<<<<<< b2786255986217be40918c801099ad0c28f91159
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174
SET pg_plan_advice.advice = E''; PREPARE s__vbok6kjiqdsa5izvxrbdojlewoqr7xegr6lnyfkmbui2r4p3wzbq("__grizzle__Docs"."t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa"[]) AS SELECT * FROM "__grizzle__Docs".w__idlko6hraidoxfrslosc3xe6zwoctiamqjpas7ovug5hxsfo2s2a($1::"__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qyh7cp5me5hzgpv4wx3caaq7inxclxj24wpe2gtxqm3qo52kfyta("__grizzle__Docs"."t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na"[]) AS SELECT * FROM "__grizzle__Docs".w__7mv6zche7uxev6v4fv7mqj4yq3ovzg774mtvvo64du3fgsenchwa($1::"__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__nwlgq6vxzn3jz3pqdaz5nnnrmehxgawibi6ah7jsjc57zjl3fvuq(int8[], text[]) AS SELECT * FROM "__grizzle__Docs".w__can5msjc35kj5c345qisxnegmskhtav2uk5ykv2dvw3efjgr54mq($1::int8[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__aqr3pezseobbdo25te4k6hvdzt4oddpf5q3shzs7doozqyl5ebpa(text[], int8[]) AS SELECT * FROM "__grizzle__Docs".w__gjywmzyvanl25tfrmymn3zg53frxuk2g6bo5qzxrjqcab3zqpzpa($1::text[], $2::int8[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675
=======
SET pg_plan_advice.advice = E''; PREPARE s__hbiyxku72qiexxs25qiww3gytfwjroqwxvaaewomuaomvml3uxmq("__grizzle__Docs"."t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa"[]) AS SELECT * FROM "__grizzle__Docs".w__u2pzgjnp25hbmybec43k7lwyvbtoglvue2evqkdptpetvxha6kua($1::"__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__wt37rofwu3bscmczoi6r26zboifxfo3jpcitppwqavr5ktpjfila("__grizzle__Docs"."t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na"[]) AS SELECT * FROM "__grizzle__Docs".w__tb5vyck4yld4fmqzcorjfazkdhz2snyuw7f43hbpknzkt2ff6sgq($1::"__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) AS __c;
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86
