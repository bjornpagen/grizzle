ALTER TABLE "__grizzle__TimebackLists".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__TimebackLists".generation (folder);
