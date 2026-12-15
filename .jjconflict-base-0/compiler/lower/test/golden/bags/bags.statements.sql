SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Bags"."Bag__pkey") NO_GATHER(g__0)'; PREPARE s__72xxjfzdyk2zk6jdlopwpgwzkmudvlpvdhxfgzyawfwrsthvkjta(int8) AS SELECT g__0."heaviest" AS "heaviest", g__0."n" AS "n", g__0."total" AS "total" FROM "Bags"."Bag" AS g__0 WHERE g__0."bag" = $1::int8;
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__ucvt5oxg4pezm2z6aidq6snim2qop5oijzpsosjrqu72clgsthja(int8[], int8[], int4[]) AS SELECT * FROM "__grizzle__Bags".w__jzc77lkderr2z247sd62yzsqq2wye4v55uxvs77l2tj4me6ylwkq($1::int8[], $2::int8[], $3::int4[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__6iwu6jrsuf5ehk6c3cvjna6bvc6fie3h6ayfnjxlcqplfupf24qq(int8[]) AS SELECT * FROM "__grizzle__Bags".w__skxz3lnk2uhttnmrue76ghfa2k4hjuulw62ph23tel7iokcdtv2a($1::int8[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__xdom6r7egf6bh2nsu2f4flp3akw3oydjgpd7mlp7byzbzmhrcs7q(int8[], int8[], int4[]) AS SELECT * FROM "__grizzle__Bags".w__ar5jpuzahvtz2d72cjyvf4l4magaunxdgn6pnwrujsvkgmrfl6ja($1::int8[], $2::int8[], $3::int4[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__gwjpbjp5caqpiv26jvdtwpgte6asi7ei7rxdlsi2xouuk746b6ja(int8[]) AS SELECT * FROM "__grizzle__Bags".w__gqn6d7czi45ojarfawv7r6medgejjb4tsdzqapgyn7bxymehh6da($1::int8[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
