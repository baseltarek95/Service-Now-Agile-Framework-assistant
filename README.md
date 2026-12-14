# ServiceNow Agile Framework Assistant

A Claude plugin (MCP server + skills) for ServiceNow teams that turns **requirement documents into Agile stories** and **stories into ATF tests** — directly on your instance.

Give Claude a BRD or change request (Word/PDF, Arabic or English). It reads every field, workflow and role, writes stories the way delivery teams split them — **form, workflow, SLA, notifications** — with readable tables, shows you a preview, creates them in `rm_story`, then builds and runs ATF tests from their acceptance criteria.

Works in **Claude Desktop** and **Claude Code**. Current version: see `CHANGELOG.md`.

---

## Quick start (no MCP knowledge needed)

**You need:** Claude Desktop. That's all: if Node.js isn't installed, `setup.cmd` downloads a portable copy for you (no installer, no admin rights, checksum-verified).

1. **Download** this repo: green **Code** button → **Download ZIP** → extract it somewhere permanent, e.g. `C:\Users\<you>\Service-Now-Agile-Framework-assistant`.
2. **Double-click `setup.cmd`** (Mac: run `./setup.sh`). It registers the plugin in Claude Desktop. When it asks *"Connect a ServiceNow instance (PDI, DEV, UAT)?"* press **Enter** to skip (script mode).
3. **Quit Claude Desktop completely** (tray icon → Quit) and open it again.

That's it. Now in a new chat:

> *"Turn C:\docs\CR-10.docx into stories and give me the background script for UAT."*

Claude reads the document, shows you the stories with tables, and gives you a script. Then:

1. Open UAT → **System Definition → Scripts - Background**.
2. Paste the script, pick the right application scope, click **Run script** with `DRY_RUN = true`, and check the output.
3. Change it to `DRY_RUN = false` and run again. Your epic and stories are created.

The same works for ATF: *"Build an ATF test for STRY0012345 and give me the background script."*

### Two ways to work

| | Script mode (default) | Connected mode |
|---|---|---|
| Setup | Steps 1–3 above | Run `setup.cmd` again and answer **y** |
| Passwords | None | Stored in a Windows user variable, never in files |
| Creates stories / ATF | You run a background script | Claude creates them after your yes |
| Best for | UAT, client and shared instances | Your own PDI or a dev instance you're allowed to write to |

Production (`esm.hrsd.gov.sa`) is blocked in both modes. HRSD DEV and UAT (`esmdev`, `esmuat`) are always read-only: Claude can read them, but creates things only through scripts you run.

**Notes**
- If your network blocks nodejs.org, setup tells you so: install Node.js LTS from [nodejs.org](https://nodejs.org) (or ask IT) and run `setup.cmd` again.
- On HRSD DEV/UAT, "could not reach the instance" during setup is normal from many laptops (the network only lets browsers through). Use script mode there.
- Mac: run `./setup.sh` (needs Node.js from [nodejs.org](https://nodejs.org)).

---

## What it does

| You say | It does |
|---|---|
| "Turn `C:\docs\CR-10.docx` into stories on my PDI" | Reads the whole document (incl. tables nested in cells), splits into Form / Workflow / SLA / Notifications, lists gaps and assumptions, previews, creates the epic + stories |
| "Write a test plan for STRY0010006" | Step-by-step manual plan, every step mapped to an AC |
| "Build an ATF test for STRY0010006 and run it" | Reads the ACs, checks the real schema and step configs, previews, creates the test, runs it, reports each step |
| "Give me the background script for UAT" | Same result as a script with `DRY_RUN = true`, for instances the plugin must not write to |
| "Why do I get 401?" | `check_connection` explains it: password variable, basic-auth restriction, MFA, missing plugin |

### Readable stories

Fields, approvals, SLA stages and notifications are stored as **tables** inside the story, followed by a numbered acceptance-criteria table. Arabic stories render right-to-left.

| المستوى | الدور | المعتمد | عند الموافقة | عند الرفض |
|---|---|---|---|---|
| 1 | إدارة التصاريح | … | ينتقل للمستوى 2 | يُغلق الطلب |
| 2 | مدير وحدة الأمن | … | ينتقل للمستوى 3 | يُغلق الطلب |

### Principles

- **Preview before every write.** Nothing is created, changed or deleted until you say yes.
- **Never invent.** Missing SLA durations, email texts or approvers become open points, not guesses.
- **Production is blocked in code.** Writes need `allowWrite` plus a table allow-list. Read-only instances get background scripts instead.
- **No passwords in files.** Profiles name an environment variable.

---

## Tools

| Tool | What it does | Writes? |
|---|---|---|
| `list_instances` | Configured instances and what each allows | |
| `check_connection` | Tests login and Agile/ATF access, explains failures | |
| `sn_query`, `get_table_schema` | Read any table / its fields (incl. inherited) | |
| `extract_document_text` | Reads .docx / .pdf / .txt / .md in parts; tables kept row by row | |
| `find_products`, `get_story`, `list_stories` | Agile board lookups | |
| `create_stories` | Epic + stories, with tables (preview first) | ✅ |
| `update_story` | Change an existing story (preview first) | ✅ |
| `update_epic` | Change an epic's title or description (preview first) | ✅ |
| `delete_stories` | Remove stories, e.g. a replaced draft (preview first, permanent) | ✅ |
| `generate_stories_script` | Background script for the same thing | |
| `list_atf_step_configs`, `describe_atf_step_config` | ATF step types and exact input names | |
| `get_atf_test` | A test with its steps and inputs | |
| `create_atf_test` | Validates the test against the instance, returns a ready background script (ServiceNow blocks ATF inputs over REST) | |
| `run_atf_test` | Runs a test through the CI/CD API, returns step results | runs |
| `generate_atf_script` | Background script that validates and creates the test | |

**Skills:** `doc-to-stories`, `story-to-test-plan`, `story-to-atf`, `connection-doctor`, `hrsd-conventions` (edit this one for your team).
**Prompts:** `doc_to_stories`, `story_to_atf`.

---

## Manual install (advanced)

### Claude Code

```bash
/plugin install basel-agile-framework --marketplace baseltarek95/Service-Now-Agile-Framework-assistant
```
Older versions:
```bash
/plugin marketplace add baseltarek95/Service-Now-Agile-Framework-assistant
/plugin install basel-agile-framework
```

### Claude Desktop by hand

Settings → Developer → Edit Config (this is what `setup.cmd` does for you):

```json
{
  "mcpServers": {
    "basel-agile-framework": {
      "command": "node",
      "args": ["C:\\path\\to\\Service-Now-Agile-Framework-assistant\\bundle\\server.mjs"]
    }
  }
}
```

### Instance profiles

`setup.cmd` writes `~/.basel-agile-framework/instances.json` for you. To edit it by hand, start from `instances.example.json`:

- `passwordEnv` / `clientSecretEnv` are the *names* of environment variables, never the secrets.
- `allowWrite: false` (default) makes an instance read-only.
- `writeTables` limits which tables can be written (default: stories and ATF only).
- `allowAtfRun` enables `run_atf_test` (needs the CI/CD REST API plugin and the `sn_cicd.sys_ci_automation` role).
- `esm.hrsd.gov.sa` is refused even if you add it.

**Newer instances (Nov 2026+) block password logins over the API.** Give the API user the role `snc_basic_auth_api_access`, or use a *Web service access only* user. Full steps, MFA notes and troubleshooting: **[`docs/SETUP.md`](docs/SETUP.md)**.

**SSO instances:** basic auth won't work for SSO users. Use script mode, or ask the platform team for a local integration user with *Web service access only*.

## Examples

- "Read `C:\docs\BRD-delegation.docx` and create the stories for the Delegation product on my PDI."
- "Write a test plan for STRY0010333."
- "Build an ATF test for STRY0010333 on pdi and run it."
- "Give me the background script to create that ATF test on UAT."

### First-time check on each instance

Run `check_connection` (in script mode it just tells you so). To run ATF tests there, set `sn_atf.runner.enabled = true` (off by default; keep it off on Production). Tests are created by a validated background script, because ServiceNow blocks writing ATF step inputs over REST.

---

## Works well with

[**servicenow-implementation-companion**](https://github.com/amrfahmy5/servicenow-implementation-companion) by Amr Fahmy — a knowledge skill for OOB-first, upgrade-safe ServiceNow implementation. That skill tells Claude *how to think*; this plugin gives Claude *hands on the instance*. Install both. The ATF rules in `skills/story-to-atf/references/atf-rules.md` are adapted from it (MIT License).

## Development

```bash
npm install
npm run build            # tsc type-check + bundle → bundle/server.mjs (commit it: the plugin runs from it)
node bundle/server.mjs   # starts on stdio
```

## Contributing

Issues and pull requests welcome — story formats from other teams, more document types, ATF step patterns.

## Disclaimer

Independent community project, not affiliated with or endorsed by ServiceNow, Inc. "ServiceNow" is a trademark of ServiceNow, Inc. Try it on a PDI or non-production instance first.

MIT © Basel Tarek
