# Basel-agile-framework

An MCP server and set of Claude skills for ServiceNow teams:

- **Word/PDF → stories**: reads a requirements document (English or Arabic) and turns it into epics, user stories and testable acceptance criteria.
- **Story → test plan**: a step-by-step manual test plan that maps every step to an AC.
- **Story → ATF**: builds an ATF test with exact step configs and inputs, creates it, and runs it.
- **Safe by design**: production is blocked in code, writes need `allowWrite` plus a table allowlist, and every write asks for confirmation first. Read-only instances get **background scripts** (with `DRY_RUN`) instead.

Works in **Claude Desktop** and **Claude Code**.

---

## Tools

| Tool | What it does | Writes? |
|---|---|---|
| `list_instances` | Shows configured instances and what each one allows | – |
| `sn_query` | Reads any table with an encoded query | – |
| `get_table_schema` | Fields of a table, including inherited ones | – |
| `extract_document_text` | Reads .docx / .pdf / .txt / .md in parts | – |
| `find_products`, `get_story`, `list_stories` | Agile board lookups | – |
| `create_stories` | Creates an epic + stories (preview first) | ✔ |
| `generate_stories_script` | Background script for the same thing | – |
| `list_atf_step_configs`, `describe_atf_step_config` | ATF step types and their exact input names | – |
| `get_atf_test` | Reads a test with its steps and inputs | – |
| `create_atf_test` | Validates, then creates the test, steps and inputs (preview first) | ✔ |
| `run_atf_test` | Runs a test through the CI/CD API and returns step results | runs |
| `generate_atf_script` | Background script that validates and creates the test | – |

Prompts: `doc_to_stories`, `story_to_atf`.
Skills (Claude Code): `doc-to-stories`, `story-to-test-plan`, `story-to-atf`, `hrsd-conventions`.

---

## 1. Configure your instances

Create `~/.basel-agile-framework/instances.json` (Windows: `C:\Users\<you>\.basel-agile-framework\instances.json`), starting from `instances.example.json`.

- Passwords are **never** in this file. `passwordEnv` / `clientSecretEnv` are the *names* of environment variables.
- `allowWrite: false` (the default) makes an instance read-only.
- `writeTables` limits which tables can be written. The default covers stories and ATF only.
- `allowAtfRun` enables `run_atf_test`. That needs the **CI/CD REST API** plugin and the `sn_cicd.sys_ci_automation` role.
- `esm.hrsd.gov.sa` is refused even if you add it.

**HRSD DEV with SSO:** basic auth won't work for SSO users. Ask the platform team for a local integration user with *Web service access only*, plus an OAuth application registry entry. Keep `allowWrite: false` until that's agreed.

## 2. Build

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/Basel-agile-framework.git
cd Basel-agile-framework
npm install
npm run build        # creates bundle/server.mjs (single file, no node_modules needed)
```
Requires Node.js 20+.

## 3a. Claude Desktop

Settings → Developer → Edit Config, then add:

```json
{
  "mcpServers": {
    "basel-agile-framework": {
      "command": "node",
      "args": ["C:\\path\\to\\Basel-agile-framework\\bundle\\server.mjs"],
      "env": {
        "BAF_PDI_PASSWORD": "your-pdi-password"
      }
    }
  }
}
```
Restart Claude Desktop. The tools appear under the connectors (🔌) menu, and the prompts under **+ → Add from basel-agile-framework**.
Note: the `env` block is stored in plain text. That's fine for a PDI. For DEV credentials, set them as real OS environment variables instead.

## 3b. Claude Code

```bash
/plugin install basel-agile-framework --marketplace YOUR_GITHUB_USERNAME/Basel-agile-framework
```
On older Claude Code versions, use two steps instead:
```bash
/plugin marketplace add YOUR_GITHUB_USERNAME/Basel-agile-framework
/plugin install basel-agile-framework
```
Set the password variables in your shell before starting `claude`. `bundle/server.mjs` must be committed to the repo for this to work (it is not gitignored).

## 4. Use it

- "Read `C:\docs\BRD-delegation.docx` and create the stories for the Delegation product on my PDI."
- "Write a test plan for STRY0010333."
- "Build an ATF test for STRY0010333 on pdi and run it."
- "Give me the background script to create that ATF test on UAT."

## First-time check on each instance

ATF step inputs are written as `sys_variable_value` rows linked to `atf_input_variable`. On a new instance, create one small test first and open it in the ATF form to confirm the inputs show.

## Development

```bash
npm run build       # tsc type-check + bundle
node bundle/server.mjs   # starts on stdio (for MCP clients)
```

MIT © Basel
