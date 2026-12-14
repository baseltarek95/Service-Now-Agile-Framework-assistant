---
name: hrsd-conventions
description: Conventions for ServiceNow work on the HRSD (Ministry of Human Resources and Social Development) platform — instances, safety rules, languages, modules and naming. Read before writing stories, test plans, ATF or scripts for HRSD.
---

# HRSD ServiceNow conventions

> Edit this file to match your team. The other skills follow it.

## Instances and safety
| Name | Use | Rule |
|---|---|---|
| PDI | Build and try anything | Live writes and ATF runs allowed |
| esmdev (DEV) | Development | Read via MCP; write only if allowWrite is on in instances.json |
| esmuat (UAT) | Testing | Background scripts only |
| esm.hrsd.gov.sa (Prod) | Production | **Never** touched by this tool. Blocked in code. |

- Every change goes in a named update set, in the right application scope.
- Background scripts always start with `DRY_RUN = true`.
- For HRSD DEV/UAT checks, give the user a background script to run instead of opening the instance in the browser.

## Language
- The platform is bilingual. Any story with UI includes an AC for the Arabic label and choice values.
- Platform name: Ma'ak (معك), formerly Khadamati (خدماتي).

## Modules in use
GRC (Risk, Policy & Compliance, Audit Management), BCM, ITSM (Incident, Major Incident), Release Management, Service Portal, Legal Affairs, custom workflows.

## Story format
- **Split per request:** Form (all fields) → Workflow (one per approval path) → SLA → Notifications. See `doc-to-stories`.
- **Arabic by default** when the requirement is in Arabic; ServiceNow terms stay in English.
- Fields, approvals, SLA stages and notifications go in **tables** (`tables` in `create_stories`), ACs as `AC1: …` lines. The server renders them as RTL HTML tables.
- Description: "As a / I want / so that", short context, open points, Source.
- Never invent SLA durations, email texts or approvers — they are open points for the business owner.
- Stories live in `rm_story` under an epic (`rm_epic`) and product.
- Change requests (نموذج طلب تغيير) hide fields, workflow and roles in nested tables — see `doc-to-stories/references/hrsd-cr-form.md`.

## Patterns to respect in stories and tests
- GRC records are segregated by functional domain; tests must impersonate a user in the right domain.
- Some GRC records use confidentiality inheritance (`u_confidential_users`); include a negative AC for a user not on the list.
- Approvals are often multi-level (approvers, then deputy / الوكيل); test each level and the rejection path.
