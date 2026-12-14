---
name: connection-doctor
description: Diagnose and fix basel-agile-framework connection problems to a ServiceNow instance — 401/403 errors, "Invalid table rm_story", Agile menu not visible. Use when a plugin tool fails to authenticate or reports a missing table, or when setting up a new instance.
---

# Connection doctor

1. **Run `check_connection`** for the instance. It reports whether the password variable is set (never its value), the login result, Agile/ATF table access, and next steps.
2. Follow its `next_steps`, in order. Details for each are in `docs/SETUP.md`.

## Quick reference

| Symptom | Cause | Fix |
|---|---|---|
| Password variable NOT set | Variable missing, or Claude Desktop started before it was set | Windows user variable, OK on both windows, then tray → Quit and reopen Claude Desktop |
| 401, variable set | Variable holds the username, wrong password, or app not restarted | Test with curl in a **new** cmd (command in the tool output) |
| 401, curl also 401, password works in browser | Basic-auth restriction (newer instances) | Instance log shows `SNCRestrictBasicAuthUserAuthenticationGate … denied basic-auth API call` → give the user role `snc_basic_auth_api_access` |
| 401 with MFA users | `glide.authenticate.multifactor.for_integrations = true` | Dedicated *Web service access only* user |
| 401, curl 200 | Plugin still has old environment | Fully quit and reopen Claude Desktop |
| 403 | Missing read role | Add roles (admin on a PDI) |
| Invalid table rm_story | Agile plugin not installed | Install Agile Development 2.0 (`com.snc.sdlc.agile.2.0`) |
| Agile menu not in navigator | Application menu inactive | System Definition → Application Menus → Agile Development → Active |

## Finding the real reason for a 401

The instance logs it. If the user can log in through the browser, ask them to open **System Logs → All** and filter on `Basic authentication failed` around the failure time — the line next to it gives the reason. On a PDI you may read it yourself through the browser if the user agrees. On HRSD instances, give the user a background script instead.

## Never

- Ask for a password in chat. If one shows in a screenshot, suggest changing it.
- Turn off security settings on shared or production instances. `glide.authenticate.basic_auth.restriction.enforce` is read-only by design — don't try.
