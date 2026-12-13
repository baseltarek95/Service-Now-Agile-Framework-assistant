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

## Language
- The platform is bilingual. Any story with UI includes an AC for the Arabic label and choice values.
- Platform name: Ma'ak (معك), formerly Khadamati (خدماتي).

## Modules in use
GRC (Risk, Policy & Compliance, Audit Management), BCM, ITSM (Incident, Major Incident), Release Management, Service Portal, Legal Affairs, custom workflows.

## Story format
- Title, "As a / I want / so that", numbered ACs (AC1, AC2...), ServiceNow notes, Source.
- Stories live in `rm_story` under an epic (`rm_epic`) and product.

## Patterns to respect in stories and tests
- GRC records are segregated by functional domain; tests must impersonate a user in the right domain.
- Some GRC records use confidentiality inheritance (`u_confidential_users`); include a negative AC for a user not on the list.
- Approvals are often multi-level (approvers, then deputy / الوكيل); test each level and the rejection path.
