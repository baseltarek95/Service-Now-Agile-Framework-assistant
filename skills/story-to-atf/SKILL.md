---
name: story-to-atf
description: Build ServiceNow ATF tests from a story's acceptance criteria, using exact step configs and input names from the instance, then create and run them on the PDI/DEV or output a background script.
---

# Story → ATF test

## 0. Safety first
- `list_instances`: create and run only where `allowWrite` / `allowAtfRun` are on (PDI, DEV, UAT). **Never Production** — if the environment is unclear, treat it as Production and ask.
- ATF rolls back records but **not side effects**: emails, outbound REST calls. Check outbound email and integrations before running.
- Create the test's own users and data; don't impersonate real people or change existing records.
- Full rules, coverage checklist and failure triage: `references/atf-rules.md`.

## 1. Understand the story
- `get_story` for the ACs. If there's a test plan already, follow its steps.
- `get_table_schema` for each table involved, so field names are exact.

## 2. Design the test
- Cover every AC, plus: each conditional branch (e.g. each request type), mandatory-field validation, each approval level **and** a rejection, a user without the role.
- One test per story, named `<STORY> - <short title>`. Split into several tests only if the story has clearly separate scenarios.
- Prefer **server-side steps** where they prove the AC: Record Insert, Record Update, Record Query, Record Validation, Run Server Side Script, Impersonate. They're faster and don't need a browser.
- Use **form steps** (Open a New Form, Set Field Values, Field Values Validation, Field State Validation, UI Action visibility, Submit a Form) only when the AC is about the UI: visibility, read-only, mandatory, labels.
- For role/negative ACs: Impersonate the user without the role, then validate they can't see/do it.
- Calculated values (roll-ups, scores): set the inputs with Record Update, then Record Validation on the parent.
- Always end with clean-up only if the test leaves data that breaks a rerun. ATF rolls back most data by itself.

## 3. Get exact names. Never guess.
- `list_atf_step_configs` with a search word to find the step config name.
- `describe_atf_step_config` for its input names (`table`, `field_values`, `conditions`, `user`, `record`...).
- Field values and conditions are encoded queries: `state=2^priority=1`.
- To use a record from an earlier step, the value is the step output reference. If you can't express it, use a Run Server Side Script step instead and say so.

## 4. Create
ServiceNow blocks writing ATF step inputs through the REST API (even as admin), so tests are always created by a background script:
1. Connected instance: `create_atf_test` with `confirm=false` validates every step config and input name against the instance. Fix anything it reports. With `confirm=true` it returns the **validated script** and steps to run it.
2. Not connected / read-only: `generate_atf_script` with the same spec (the script validates itself in its dry run).
3. The user runs it in **System Definition → Scripts - Background**: `DRY_RUN = true` first, then `false`. A "Table name cannot be null" stack trace during step insert is harmless.
4. `get_atf_test` to confirm each step's inputs are filled in.
5. Offer `run_atf_test` (it also asks for confirmation). Needs `sn_atf.runner.enabled = true` on the instance (off by default — never on Production) and the `sn_cicd.sys_ci_automation` role. UI steps also need a Client Test Runner open in the user's browser.
6. If it fails: read each step's summary/output, fix the spec, and generate a new script.

### Referencing a record from an earlier step
Steps like *Record Validation* need the sys_id of a record created earlier in the same test. That reference can't be written in a script spec, so prove such ACs with a **Run Server Side Script** step that queries the record (by a unique value you set in the insert) and uses `assertEqual`.

## Read-only instances and script mode
For UAT, DEV with allowWrite false, or when `list_instances` shows script mode (no instance connected). Without a connection you can't look up step configs, so use the standard OOB step names (e.g. "Impersonate", "Open a New Form", "Set Field Values", "Submit a Form", "Record Query", "Run Server Side Script") — the script validates them on the instance in its dry run.
Then: use `generate_atf_script` with the same spec. Tell the user to run it with `DRY_RUN = true` first: it validates all step configs and inputs before creating anything.

## Verify once per instance
Step inputs are `sys_variable_value` rows linked to `atf_input_variable`. ServiceNow creates them (empty) when a step is inserted; the script fills them in. On a new instance, create one small test first and check the inputs with `get_atf_test`.
