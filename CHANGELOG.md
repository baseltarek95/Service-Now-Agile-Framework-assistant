# Changelog

Versions follow [Semantic Versioning](https://semver.org/): **MAJOR** breaking change · **MINOR** new tool, skill or reference · **PATCH** fixes and text.

## [1.2.3] - 2026-12-14

- `setup.cmd` no longer needs Node.js installed: if it's missing, it downloads a **portable Node.js** (v24.11.1, x64 or ARM64) into `%LOCALAPPDATA%\baf-node`, verifies it against the official SHA-256 checksum, and uses it. No installer, no admin rights. Falls back to clear instructions if nodejs.org is blocked.
- README: Node.js no longer a prerequisite; note that "could not reach" on HRSD DEV/UAT is expected (use script mode).

## [1.2.2] - 2026-12-14

Found by testing setup as a new colleague:
- **Security:** the password prompt echoed the password in Windows cmd. It is now hidden in cmd, PowerShell and terminals.
- Setup asks the URL first and suggests the short name from it (`devNNNN` → pdi, `esmuat` → uat, `esmdev` → dev), so a UAT URL can't silently overwrite the `pdi` profile. Replacing an existing profile with a different URL now asks first.
- HRSD DEV/UAT (`esmdev`, `esmuat`) are always **read-only**: setup doesn't offer writes, and the plugin forces `allowWrite`/`allowAtfRun` off even if the file says otherwise.
- Clearer login-test messages (SSO accounts, `snc_basic_auth_api_access`, proxy/VPN).
- Prompt reads "Connect a ServiceNow instance (PDI, DEV, UAT)?".

## [1.2.1] - 2026-12-14

Found by an end-to-end ATF test on a PDI (test created, run through CI/CD, all steps passed):
- `create_atf_test` no longer writes over REST: ServiceNow's ACLs block writing ATF step inputs (`sys_variable_value`) through the Table API, even for admin. It now validates the spec against the instance and returns a ready background script.
- ATF background script: fills in the input rows ServiceNow creates automatically on step insert (update, insert only if missing) instead of creating duplicates.
- `story-to-atf` skill: script-based creation, `sn_atf.runner.enabled`, referencing earlier records via Run Server Side Script.

## [1.2.0] - 2026-12-14

- **Script mode by default:** with no instance connected, Claude reads documents, writes stories/ATF and gives background scripts with `DRY_RUN` — no configuration or password. Friendly messages in `list_instances`, `check_connection` and other tools explain it.
- **One-click setup:** `setup.cmd` (Windows) / `setup.sh` (Mac) registers the plugin in Claude Desktop (with a backup of the config) and can optionally connect a PDI: saves the profile, stores the password in a Windows user variable, and tests the login.
- New tool `update_epic`.
- README starts with a no-MCP-knowledge quick start; skills explain script mode.
- README converted to UTF-8.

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
