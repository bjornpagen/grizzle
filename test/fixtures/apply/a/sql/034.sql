ALTER TABLE "TimebackStored"."MediaContentName" ADD CONSTRAINT "TimebackStored_in_MediaContentName_110" FOREIGN KEY ("urlDigest") REFERENCES "TimebackStored"."MediaAddress" ("urlDigest");
