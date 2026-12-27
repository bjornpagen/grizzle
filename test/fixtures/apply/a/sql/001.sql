CREATE SCHEMA IF NOT EXISTS __grizzle__shared__extensions;
GRANT USAGE ON SCHEMA __grizzle__shared__extensions TO PUBLIC;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA __grizzle__shared__extensions;
