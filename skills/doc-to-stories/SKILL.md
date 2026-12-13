---
name: doc-to-stories
description: Turn a Word (.docx) or PDF requirements document (BRD, spec, meeting minutes, English or Arabic) into ServiceNow epics, user stories and acceptance criteria, then create them on the Agile board or as a background script.
---

# Word/PDF → ServiceNow stories

Use this when the user gives a requirements document and wants stories. Read `hrsd-conventions` first if the work is for HRSD.

## 1. Read the whole document
- Call `extract_document_text` with the file path. While `hasMore` is true, call again with `start` = previous `end`. Never write stories from a partial read.
- If the file is attached in chat instead of on disk, read it directly.
- Note the section numbers and pages as you read; every story must point back to them.

## 2. Break it down
- **Epic** = one business capability (e.g. "Delegation of approvals"). Usually 1–4 per document.
- **Story** = one piece a developer can finish in a sprint and a tester can test on its own. Split anything with "and" in the goal, or more than ~6 acceptance criteria.
- Separate stories for: data model/fields, form & UI, workflow/approvals, notifications, roles & access (ACLs), reports/dashboards, portal/workspace, integrations.

## 3. Write each story
```
Title: <verb + object>, max ~10 words
Description:
As a <specific role>, I want <goal>, so that <business benefit>.
<1–3 lines of context from the document>
Acceptance criteria:
AC1. Given <state>, when <action>, then <observable result>.
AC2. ...
ServiceNow notes: tables, fields, roles, workspace/portal, flow vs business rule vs config
Source: <section / page>
```
Rules for acceptance criteria:
- Each AC must be testable with a clear pass/fail. No "user-friendly", "fast", "properly".
- Include the negative case (who must NOT be able to do it) and the Arabic/English label check when there's UI.
- Numbers and limits exactly as the document states them. If the document doesn't state one, don't invent it: put it in the gaps list.

## 4. Gaps list (always)
After the stories, list separately:
- Missing information (approval levels, SLAs, who receives notifications, field values)
- Contradictions between sections (quote both section numbers)
- Assumptions you had to make
These go to the business owner. Do not hide them inside stories.

## 5. Show, then create
1. Show the stories as a table (title, ACs count, source) plus the full text. Wait for the user's approval or edits.
2. Find the product with `find_products` if a product is wanted.
3. On an instance that allows writes: `create_stories` with `confirm=false`, show the preview, then `confirm=true` after the user says yes.
4. Read-only instance (UAT, or DEV with allowWrite false): `generate_stories_script` and tell the user to run it with `DRY_RUN = true` first.
5. Never target production. The server blocks it anyway.

## Language
Write in the document's language unless the user asks otherwise. For "both", give the English text, then the Arabic under it, in the same field.
