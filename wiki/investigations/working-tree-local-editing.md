# Working-tree local editing

Page status: `secondary-note`.

## Observation

`UNVERIFIED`: at wiki ingest on 21 December 2026, `git status` showed branch `architecture/transition-dec-2026` at HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`, with modified application files and untracked local-project files, including:

- `apps/desktop/src/main/local-projects.ts`
- `apps/desktop/src/main/local-project-content.ts`
- `apps/desktop/src/main/local-timeline-ops.ts`
- `packages/ui/src/screens/LocalProjectsScreen.tsx`
- `packages/ui/src/screens/LocalEditorScreen.tsx`
- `packages/ui/src/screens/LocalTimelinePanel.tsx`

This observation records that the files were present. It does not verify behaviour, test results, or architecture compliance.

## Why HEAD and working-tree evidence stay distinct

The Stage 3 audit describes the product at the same HEAD and records that signed-out local project creation was absent and that ordinary timeline mutation went to the API command bus. The register's D58 implementation note says signed-out users see `AuthScreen` only. Those HEAD findings remain in force.

`UNVERIFIED` at wiki ingest: a later inspection of the dirty working tree found that `packages/ui/src/App.tsx` now contains `signedOutView`, `LocalProjectsScreen`, and `LocalEditorScreen`. That ingest-time source observation was not itself a verified implementation of D16 or D58.

Sources: SRC-AUDIT section 3.10; SRC-REGISTER D58.

Those documents and the later working tree are not the same evidence.

Stage 4 planning later inventoried the working-tree source. The owner accepted that inventory as planning evidence. Tests were not executed in that Stage 4 pass. Later M1 verification executed existing tests against the working tree. The owner accepted M1 as completed with qualifications. Verification applies to the current working tree, not necessarily the checked-out Git commit. M1 qualifications remain open, including the migrate-deploy deviation, overwritten generated artifacts, the Python formatting failure, incomplete root Turbo checks, and untested areas recorded in the register. The owner retained the JSON local-editing path as the interim implementation, not as the permanent architecture. This page does not treat M1 acceptance as SQLite authorisation or as D58 export completion. Later M2 specification acceptance likewise does not treat this working tree as SQLite evidence. See [`STAGE_4_REPOSITORY_INVENTORY.md`](../../docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md) and SRC-REGISTER Section 11.

## Constraint

Existing dirty and untracked work is outside this wiki's authority. The wiki does not modify it.

Related: [current editing path](../systems/current-editing-path.md), [open questions](open-questions.md).
