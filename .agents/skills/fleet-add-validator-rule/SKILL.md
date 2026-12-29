---
name: fleet-add-validator-rule
description: Use this skill when you add a rule that accepts or rejects a FLEET recovery proposal.
---

# Add a FLEET validator rule

1. Read the requirements in `docs/PRD.md` and the validation design in `docs/ARCHITECTURE.md`.
2. Add the rule to `backend/src/fleet/validation/`. Create the package with the first rule.
3. Keep the decision in code. The model only proposes. The model never changes state directly.
4. Never import `fleet.agent` from `fleet.validation`. When both packages exist, add a forbidden import-linter contract to `backend/pyproject.toml`.
5. Add a test in `backend/tests/` that proves the rule rejects a bad proposal.
6. Run `just check-backend` from the repository root.
