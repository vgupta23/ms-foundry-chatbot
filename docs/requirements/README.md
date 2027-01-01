# Chatbot requirements

Baseline of what the application does today, plus the backlog of known gaps. Written 2026-12-31 from the code on branch `multi-provider-app-mode`.

| File | Contents |
|---|---|
| [ui-requirements.md](ui-requirements.md) | UI requirements |
| [api-requirements.md](api-requirements.md) | API and platform requirements (includes docker compose and deployment items) |
| [jira-import.csv](jira-import.csv) | The same requirements as 2 epics and 62 stories |

## Core requirement

Load PDF documents of any subject and use them as a reference in later questions: **API-032**. It works today for PDFs with a text layer, and has not been verified end to end. Sprint 2 covers the gaps.

## Decision: Azure only

Decided 2026-12-31: the application will be deployed to Azure and uses Azure for both chat (API-039) and embeddings, with **text-embedding-3-large** (API-036). The local and Gemini modes will be removed. Not built yet. Documents already indexed with another embedding model must be uploaded again.

## Status

- **Implemented, not verified:** the behaviour was found by reading the code. It has not been tested against the acceptance criteria.
- **Implemented, verified by automated test:** covered by a test that was run and passed (only API-012).
- **Planned:** not built.

## Effort

Story points are estimates. Rough guide for one developer: 1 = under half a day, 2 = about a day, 3 = about two days, 5 = three to four days, 8 = about a week.
Points on baseline items are retrospective relative sizes, not recorded time. Do not use them as audit evidence of effort spent or as sprint velocity.

## Sprint plan

Assumes two-week sprints and roughly 20 points of capacity. Adjust to your team.

| Group | Stories | UI points | API points | Total |
|---|---|---|---|---|
| Baseline (already built) | 33 | 37 | 43 | 80 |
| Sprint 1: Defects and API tests | 6 | 6 | 11 | 17 |
| Sprint 2: Any PDF as a reference | 6 | 1 | 22 | 23 |
| Sprint 3: UI tests and verification | 4 | 8 | 12 | 20 |
| Sprint 4: Hardening | 5 | 0 | 18 | 18 |
| Sprint 5: Users and access | 4 | 5 | 19 | 24 |
| Sprint 6: Exposure readiness | 4 | 0 | 19 | 19 |

Because the app will be deployed to Azure, Sprints 5 and 6 are required. Finish sign-in and data ownership (Sprint 5) before the deployment is reachable by others. Sign-in uses Microsoft Entra ID (API-040).
Finding numbers (F1 to F11) refer to [../security-and-assumptions.md](../security-and-assumptions.md).

## Importing into Jira

1. Create the project, or use a test project for a first trial. Check that it has Epic and Story work types and a Story points field.
2. Use Jira's CSV import and select `jira-import.csv` (UTF-8, comma separated).
3. Map `Work item ID`, `Work Type` and `Parent` together so stories attach to their epics.
4. Map `Story Points` to your story points field, and all three `Labels` columns to Labels.
5. Map the status values: `In Review` = built but unverified, `Done` = verified, `To Do` = planned. Use your workflow's equivalents.
6. There is no Sprint column. Create the sprints, then filter by label (`sprint-1` to `sprint-6`) and move the items in.

The requirement ID (for example `UI-004`) is in each summary and label, so tests and commits can reference it.
