---
name: story-to-test-plan
description: Write a step-by-step manual test plan from a ServiceNow story's acceptance criteria, mapping every step to the AC it proves, with expected results, a checker script and evidence notes.
---

# Story → test plan

## Input
A story number (read it with `get_story`) or pasted story text with acceptance criteria.

## Output format
```
Story: <number> – <title>
Preconditions: users/roles needed, test data, instance, update set

Step 0: starting point (ACx)
- Action: ...
- Expected: ...
- Proves: ACx, because ...

Step 1: ... (ACy)
...

Final step: put the data back

AC coverage
| AC | Proved by step(s) |

Checker script (background script that prints the actual values to compare with Expected)
```

## Rules
- One step at a time. After each step: wait, refresh the related records, compare with Expected, take a screenshot as evidence.
- Every AC must appear in the coverage table. If an AC can't be tested as written, say why and suggest a rewrite.
- Include negative tests: a user without the role, a wrong state, a missing mandatory field.
- Include an Arabic check when the story has labels or choices: switch the user's language and confirm the Arabic label and values.
- Calculations (percentages, roll-ups): show the arithmetic, e.g. (2+1+0) / 6 = 50%.
- Checker scripts are read-only: GlideRecord queries and gs.info only. No updates.
- After the plan, offer to turn it into an ATF test with the `story-to-atf` skill.
