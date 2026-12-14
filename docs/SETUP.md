# Setup

## 1. Requirements

- Claude Desktop (Windows or macOS) with this plugin installed
- Node.js 20+ (if running from source)
- A ServiceNow instance you may write to: a **PDI** is the best place to start
- On that instance: **Agile Development 2.0** plugin (`com.snc.sdlc.agile.2.0`) for stories/epics; ATF is built in

## 2. Instance profiles

Copy `instances.example.json` from this repo to `%USERPROFILE%\.basel-agile-framework\instances.json` (macOS/Linux: `~/.basel-agile-framework/instances.json`) and edit it.

```json
{
  "defaultInstance": "pdi",
  "instances": [
    {
      "name": "pdi",
      "url": "https://devXXXXXX.service-now.com",
      "auth": "basic",
      "username": "admin",
      "passwordEnv": "BAF_PDI_PASSWORD",
      "allowWrite": true,
      "allowAtfRun": true
    }
  ]
}
```

- **Passwords never go in this file.** `passwordEnv` names an environment variable that holds the password.
- `allowWrite: false` → the plugin only reads; use the `generate_*_script` tools to get a background script instead.
- Production URLs are always blocked for writes and ATF runs, whatever the profile says.

## 3. Set the password variable (Windows)

1. Start → "Edit environment variables for your account" → **User variables** → New.
2. Name: `BAF_PDI_PASSWORD`, Value: the instance **password** (not the username).
3. OK on the small window **and** OK on the main window.
4. **Fully quit Claude Desktop** (tray icon → Quit; end leftover Claude processes in Task Manager) and reopen. The plugin only sees variables that existed when the app started.

Check in a **new** cmd window:

```
if defined BAF_PDI_PASSWORD (echo SET) else (echo NOT SET)
curl -s -o NUL -w "%{http_code}" -u admin:%BAF_PDI_PASSWORD% "https://devXXXXXX.service-now.com/api/now/table/sys_user?sysparm_limit=1"
```

`200` = ready. Note: cmd can garble passwords containing `& ^ % ! "`.

## 4. Instance settings that block API logins

Newer instances (Nov 2026 onward) block password-based API calls from normal login users. Symptom: `401` even with the right password, and this line in *System Logs → All*:

```
SNCRestrictBasicAuthUserAuthenticationGate: denied basic-auth API call for interactive-login user [admin] under enforce=true
```

Fix (pick one):

- **Recommended:** give the user the role `snc_basic_auth_api_access` (User Administration → Users → user → Roles → Edit).
- Add the user name to the property `glide.authenticate.basic_auth.allowed_users` (needs **security_admin**: profile menu → Elevate role).
- Best long-term: a dedicated API user with **Web service access only** ticked, plus the roles it needs (`admin` on a PDI, `sn_cicd.sys_ci_automation` to run ATF).

`glide.authenticate.basic_auth.restriction.enforce` is read-only — don't try to change it.

If the user has MFA and `glide.authenticate.multifactor.for_integrations` is `true`, password-only API calls also fail. Use a web-service-only user rather than turning MFA off.

## 5. Agile menu missing after installing the plugin

The tables are there, but the **Agile Development** application menu can be inactive. System Definition → Application Menus → Agile Development → tick **Active** → refresh. Direct lists: `/rm_story_list.do`, `/rm_epic_list.do`.

## 6. Running ATF

- Give the user `sn_cicd.sys_ci_automation` and set `allowAtfRun: true` on the profile.
- UI steps need a **Client Test Runner** tab open on that instance (Automated Test Framework → Run → Client Test Runner).
- Never on Production.

## 7. Troubleshooting

Ask Claude to **run `check_connection`**: it shows whether the password variable is set, the login result, Agile/ATF access, and what to do next.


| Error | Likely cause | Fix |
|---|---|---|
| 401 | Variable empty/wrong, app not restarted, basic-auth restriction, MFA | Sections 3–4 |
| 403 User Not Authorized | Missing role for that table | Add role or use another table |
| Invalid table rm_story | Agile plugin not installed | Install Agile Development 2.0 |
| Agile menu not visible | Application menu inactive | Section 5 |
| UI ATF steps hang | No Client Test Runner open | Section 6 |
