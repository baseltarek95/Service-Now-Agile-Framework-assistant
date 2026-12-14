# ATF rules

> Adapted from the ATF reference in [servicenow-implementation-companion](https://github.com/amrfahmy5/servicenow-implementation-companion) by Amr Fahmy (MIT License). For general ServiceNow best practice (OOB-first, performance, update sets), install that skill alongside this plugin.

## Production safety (mandatory)

- ⛔ **Never run ATF on Production.** `sn_atf.runner.enabled` is off by default there — keep it off. Allowed: PDI, Dev, UAT, Pre-Prod.
- If the environment is unclear, **treat it as Production and ask**.
- ATF rolls back the records it creates, but **not side effects**: emails sent, outbound REST calls, events consumed elsewhere. Before running, disable/redirect outbound email and point integrations to test endpoints or mocks.
- After a **clone** from Production: confirm endpoints, credentials and email are not production before any run.
- Run big suites outside business hours on shared instances.

## Coverage checklist

For each story, cover what applies:

| Area | Test |
|---|---|
| Form | Each mandatory field blocks submit; conditional fields show/hide per option; auto-filled fields are filled |
| Workflow | Each approval level in order; approval moves to next level; rejection at a level stops the flow; the right approver gets each approval |
| Roles | User without the role cannot see/approve |
| SLA | SLA starts/stops at the right state (if built) |
| Notifications | Event/email generated at each step (check `sys_email` / event log, don't send real mail) |

## Data rules

- Create users, groups and records inside the test; don't use or change existing ones.
- Don't impersonate real users; don't disable Business Rules or properties in a test.
- Avoid system tables and tables extending `sys_metadata`.
- In domain-separated instances, set the domain explicitly.

## Structure and naming

```
[MASTER] <Project> Regression
├── [SUITE] <Module / service>
│   ├── <App>: form validation
│   ├── <App>: approval path A
│   └── <App>: approval path B
```

Fast server-side tests first, UI tests after. Tests independent so they can run in parallel.

## When to run

| Moment | What |
|---|---|
| After a change in Dev | The service's suite |
| Before promoting update sets | Master suite on Dev |
| After commit to UAT | Master suite |
| After an upgrade (non-prod first) | Master suite + review skipped records |

## Failure triage

Open the result → failing step → screenshot/log → classify: **defect** (raise it against the story), **test data** (fix the test), or **expected change** (update the test).
