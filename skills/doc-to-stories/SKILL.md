---
name: doc-to-stories
description: Turn a Word (.docx) or PDF requirements document (BRD, change request form, spec, meeting minutes, English or Arabic) into ServiceNow epics and user stories split into form, workflow, SLA and notifications, with readable tables, then create them on the Agile board or as a background script.
---

# Word/PDF → ServiceNow stories

Use this when the user gives a requirements document and wants stories. Read `hrsd-conventions` first if the work is for HRSD. The output must be something a developer can build from and a tester can test from without opening the original document.

## 1. Read the whole document
- Call `extract_document_text` with the file path. While `hasMore` is true, call again with `start` = previous `end`. Never write stories from a partial read.
- Tables come back one row per line: `| field | mandatory | type | notes |`, between `[table]` and `[/table]`. Tables nested in cells (common in government change-request forms) are included.
- If the file is attached in chat instead of on disk, read it directly, and walk nested tables yourself.
- If a section heading (حقول الخدمة، الأدوار، fields, roles) seems empty, look again for a table under it before calling it a gap.
- Note section names and pages as you read; every story points back to them.
- HRSD change-request forms: see `references/hrsd-cr-form.md` for what each section holds.

## 2. Split the stories (team convention)

One epic per document / request. Then these stories, in this order:

| Story | Contains |
|---|---|
| **Form / النموذج** | Service card, **every field** (name, mandatory, type, shown when, notes / business rule), auto-filled fields, conditional fields, declaration/undertaking texts in full, attachments and their notes |
| **Workflow / سير العمل** | One story per distinct approval path (e.g. specific vs general). Approvals table: level, role, named approver from the roles table, on approve, on reject |
| **SLA** | SLA per stage, start/stop, schedule, breach handling. Durations not in the document → open point |
| **Notifications / الإشعارات** | Event, recipient, content, link/action. Texts not in the document → open point |

Add other stories only when the document clearly asks for them: reports/dashboards, portal/workspace pages, roles & access (ACLs), integrations, data migration.

## 3. Write each story

Pass each story to `create_stories` like this (full examples: `references/story-format.md`):

- `short_description`: `<area> — <what>`, e.g. `نموذج طلب تصريح عمل — بطاقة الخدمة والحقول`
- `description` (plain text, no tables): `As a <role>, I want <goal>, so that <benefit>.` + 1–3 lines of context + **open points**.
- `tables`: the readable part — fields table for the form story, approvals table for each workflow story, stage table for SLA, notifications table. The server renders them as HTML tables (right-to-left for Arabic).
- `acceptance_criteria`: `AC1: …` one per line. The server renders them as a numbered table under the tables.
- `source_ref`: document + section, e.g. `CR No.10 — حقول الخدمة`.

Rules for acceptance criteria:
- Testable with a clear pass/fail. No "user-friendly", "fast", "properly".
- Include the negative case (who must NOT be able to do it, what blocks submit).
- Numbers and limits exactly as the document states them. If the document doesn't state one, don't invent it: it goes in the open points and the gaps list.
- Don't repeat the tables in the ACs — refer to them ("in the order shown in the approvals table").

## 4. Gaps list (always)
After the stories, list separately for the business owner:
- Missing information (SLA durations, notification texts, rejection behaviour, field values)
- Contradictions between sections (quote both)
- Assumptions you made — e.g. "rejection at any level closes the request", "التبريح read as التاريخ because its type is date"

## 5. Show, then create

First call `list_instances`. If it says **script mode** (no instance connected), skip `create_stories` and `find_products`: after approval give the `generate_stories_script` output and these steps:
> 1. Open the instance (e.g. UAT) → **System Definition → Scripts - Background**. 2. Paste the script, choose the right scope, run it with `DRY_RUN = true` and read the output. 3. Change to `DRY_RUN = false` and run again.

1. Show a short table: story, number of ACs, tables, what it covers — plus the gaps list. Wait for approval or edits.
2. `find_products` if a product is wanted.
3. Instance that allows writes: `create_stories` with `confirm=false`, show the preview, then `confirm=true` after the user says yes.
4. Read one story back with `get_story` to check text and tables came through.
5. Read-only instance (UAT, or DEV with allowWrite false): `generate_stories_script`; tell the user to run it with `DRY_RUN = true` first.
6. Never target production. The server blocks it anyway.

## 6. Changes after creation
- Edits to a story: `update_story` (preview, then confirm). Only the fields you pass change.
- A replaced draft set: offer `delete_stories` with the old numbers. Deletion is permanent — always show the list and get an explicit yes.

## Language
Write in the document's language unless the user asks otherwise. Keep ServiceNow terms (SLA, ATF, table and field names) in English inside Arabic text. For "both", English first, Arabic under it, in the same field.
