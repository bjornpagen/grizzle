SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__uz7upl76knxacjblnldquwq2hhdnmwmyhrjdi5wsp2pjuenhyjxq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__2qqgio7vnjc2ajzxoaohr77fdsf4spn7xyhbzkvuf47imfjcsc6q($1::text[], $2::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__dnkbaep3agqhgvvwqp4simzlqw275jgbeudmkhotyzlfyydarfmq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__xvioyqzqmdlqvkftpaavmgjusrg4uulxylox2odxcuz2efmtpyma($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
