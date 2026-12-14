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
1. `create_atf_test` with `confirm=false`. It validates every step config and input name. Fix anything it reports.
2. Show the preview table to the user. After yes, call again with `confirm=true`.
3. `get_atf_test` to confirm each step's inputs are filled in.
4. Offer `run_atf_test` (it also asks for confirmation). UI steps need a Client Test Runner open in the user's browser.
5. If it fails: read each step's summary/output, fix the spec, and update or recreate the test.

## Read-only instances
For UAT, or DEV with allowWrite false: use `generate_atf_script` with the same spec. Tell the user to run it with `DRY_RUN = true` first: it validates all step configs and inputs before creating anything.

## Verify once per instance
Step inputs are written as `sys_variable_value` rows linked to `atf_input_variable`. Before relying on this on a new instance, create one small test, open it in the ATF form and check the inputs show. If they don't, tell the user and fall back to building that step by hand.
