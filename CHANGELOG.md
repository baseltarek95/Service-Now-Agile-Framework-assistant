# Changelog

Versions follow [Semantic Versioning](https://semver.org/): **MAJOR** breaking change · **MINOR** new tool, skill or reference · **PATCH** fixes and text.

## [1.1.0] - 2026-12-14

### Stories
- Stories are readable: new `tables` input (fields, approvals, SLA stages, notifications) and acceptance criteria are rendered as HTML tables in `acceptance_criteria`. Arabic renders right-to-left (CSS — ServiceNow strips `dir`). Fixes plain text losing its line breaks and showing `&#61;` in the HTML field.
- New tools: `update_story`, `delete_stories` (both preview first; delete is permanent), `check_connection`.
- `get_story` returns acceptance criteria as readable text instead of HTML.
- `extract_document_text`: .docx tables are kept one row per line (`| a | b | c |`), including tables nested inside cells (government change-request forms).
- Background-script generator renders the same tables.

### Skills and docs
- `doc-to-stories`: team split (Form / Workflow / SLA / Notifications), tables, open points, gaps and assumptions; references `story-format.md` and `hrsd-cr-form.md`.
- `story-to-atf`: production safety, coverage checklist; reference `atf-rules.md` adapted from servicenow-implementation-companion (MIT).
- New `connection-doctor` skill and `docs/SETUP.md` (password variable, basic-auth restriction / `snc_basic_auth_api_access`, MFA for integrations, inactive Agile menu, ATF runner).
- `hrsd-conventions`: story split, Arabic default, tables.
- README rewritten (was saved as UTF-16), install commands point to this repo.

## [1.0.0] - 2026-12-13

- MCP server: instances, reading, stories, ATF tools; background-script generators; prompts.
- Skills: `doc-to-stories`, `story-to-test-plan`, `story-to-atf`, `hrsd-conventions`.
