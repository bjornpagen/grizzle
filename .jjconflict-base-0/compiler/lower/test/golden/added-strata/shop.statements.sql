SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__ccri3xc4ojlkstsgrecvhe4icf5eukokprv4ildevbzewnulm4da(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__vh5n4ocainwranqb3lmhvcua42lgt3x6lqvmg2mfolvlgylmcdda($1::text[], $2::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__afzwan65qidqxwe5vd6yal42bfe7nhmnimejkwtbendab4knnkpq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__wvhyp5hqqou2apc5puk3rodflwgohvlzwpuz3kz6mzro5raukuha($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
