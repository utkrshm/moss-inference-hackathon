---
name: fleet-add-migration
description: Use this skill when you change the supervisor database schema.
---

# Add a FLEET migration

1. From the repository root, run `just migration <name>`. Use a `snake_case` name.
2. Open the revision that the command prints. Put raw SQL in `op.execute` calls in `upgrade()`.
3. Never edit a merged revision. Create a new revision to correct it.
4. From `backend/`, run `uv run pytest tests/test_migrations.py`.
