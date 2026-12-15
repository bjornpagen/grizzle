<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E'INDEX_ONLY_SCAN(g__0 "Lets"."Holding__pkey") NO_GATHER(g__0)'; PREPARE s__kzuej6uzxjowps3mo355iu4fei4y4p2kq5zkvkgvevmzxylaudiq(int8) AS SELECT g__0."item" AS "item" FROM "Lets"."Holding" AS g__0 WHERE g__0."holder" = $1::int8 ORDER BY g__0."item";
SET pg_plan_advice.advice = E''; PREPARE s__5t2x3z2hx7ocyaqt7zap3xvdxiaki4phzd4yeq4awr6pclo27wnq(int8, int8[], int8[]) AS SELECT * FROM "__grizzle__Lets".w__tirbfcsd3m5gmmtvoijt2idfrokductaulwf4xgqo6lpmwhtlf3a($1::int8, $2::int8[], $3::int8[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__cwp4z3algl4biain7rbtd3uk6hyrlx74l2zd4wlbklgngv6eeuha(int8) AS SELECT * FROM "__grizzle__Lets".w__hodrg5iralef3cc7umtubeg4q33eskc3psn7yv7tb7cq3w52c6ia($1::int8) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__lfr4juo7npkol3kqmkmpbcdtokubgxrmoh43yrc7bgcqp7nzacba(int8[], int8[], int8[], int8[]) AS SELECT * FROM "__grizzle__Lets".w__ola7u4i3zgztfkxeoslwtu47vreg4y4ycmvvwxeab3pmd33srqvq($1::int8[], $2::int8[], $3::int8[], $4::int8[]) AS __c;
=======
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Lets"."Holding__pkey") NO_GATHER(g__0)'; PREPARE s__n5kcp5roihvz5cxssmhongbb5lvjsfxk52uynwt7zyx6unndurna(int8) AS SELECT g__0."item" AS "item" FROM "Lets"."Holding" AS g__0 WHERE g__0."holder" = $1::int8 ORDER BY g__0."item";
SET pg_plan_advice.advice = E''; PREPARE s__y55ituhriq5dfauzfbg6p2rr73odlgv626kc7vk2udyl42ahesda(int8, int8[], int8[]) AS SELECT * FROM "__grizzle__Lets".w__ehe7knvb2d2thgxprfx4wvirrgs6wo67t4bvbuerdj67l55k34uq($1::int8, $2::int8[], $3::int8[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__ugsq3zxqb7buymbju5h7ybqsovzvfdcd2kreslxfq4jdhzubee6q(int8) AS SELECT * FROM "__grizzle__Lets".w__k6xzoabiu6zvvsxobgfozm3uafjt7hrjcw3bmzea2hp3ittxv7ma($1::int8) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__6g64whmql3ckyk4xy3tukbogcgxqx65jw3awrnyr6sj5mfcaxkzq(int8[], int8[], int8[], int8[]) AS SELECT * FROM "__grizzle__Lets".w__3snfjabzisp5icdi3uxishxheclxh4nonea4gwmiwfchc3egwdna($1::int8[], $2::int8[], $3::int8[], $4::int8[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
