SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__fx2cd2simpwwdbbrudz4hwhwd3b3yhvyph5cvjekl4glwlhm5coa(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__elzmku5bvzvu2vrj3nlxcxc6og5c6ewzqhido67dopdf3camlrcq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__kaiozhtfejwrozz3zhndp2rlbsc5kymwtqqqwzpgtdxqjx4cpk2a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__xzhtthlgxfroxywoejv7khthtomxelt7kflglgco2ba7unlg3n2a($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__dtdu67b4elhap76dgvwgamchqf5jbzoa5edgdiutpyx2xg4z4f7a(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__x5wutgtzahi7kfhchztjzvzvecyxqxf37pksrdoutwgykhepy6yq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__dsadnjvboopck2n5dpxrvzdulyk3i5ddrffoggv6c7ctd62amzwq($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
