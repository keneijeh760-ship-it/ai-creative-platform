# Source catalog

Provenance for the 21 December 2026 initial ingest. Hashes are SHA-256 of the working-tree files at ingest time. Repository sources were read in place and were not copied into the wiki.

The wiki must not edit these files.

| ID | Path | SHA-256 | Working-tree state at ingest | Role |
|---|---|---|---|---|
| SRC-KARPATHY | [karpathy-llm-wiki.md](karpathy-llm-wiki.md) | `59cc3679a809fa1c654e9b9cb5fda0b5453efe62f26a90317d353ebbc6fc7cfb` | preserved copy | Original pattern. Fetched from `https://gist.githubusercontent.com/karpathy/442a6bf555914893e9891c11519de94f/raw/ac46de1ad27f92b28ac95459c782c07f6b8c964a/llm-wiki.md`. |
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `6c75a7c76966abe951827f15a6203ef488c9e7b5e0f2d952bc970d2a45281fea` | untracked | Controlling decision record named by this integration. Header says Stage 1 candidate, pending owner review at Checkpoint B. |
| SRC-BLUEPRINT | `docs/architecture/TARGET_ARCHITECTURE_BLUEPRINT.md` | `f12d36683a18ed7bd12b21a96ef9626573fe31800b346a95a1d48ebf5fa2623a` | untracked | Stage 2 reconciled architectural expression. Cannot override the register. Header says pending owner review of the Stage 2 text. |
| SRC-AMENDMENT | `docs/architecture/ARCHITECTURE_PHASE_A_AMENDMENT.md` | `5f28cf215070a434389ecac2b45fbce5f8aff60ab55a46e50b5b1b27adca6e60` | untracked | Historical Phase A proposal evidence. Body labels are not current authority. |
| SRC-AUDIT | `docs/architecture/ARCHITECTURE_TRANSITION_AUDIT.md` | `c8b78f855231592a29cd3b6540c9c4d8fc739dd3b1a343d76a512e5f9a8b7570` | untracked | Stage 3 source-level current-state audit dated 21 December 2026, against HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. |
| SRC-ADR-INDEX | `docs/ARCHITECTURE_DECISIONS.md` | `893420c0b9501530a0c030c7696e2185f6ee3754dcc5ed6e5d3752ef1d625875` | modified, unstaged | Historical ADR index. Current header records document roles and says historical `Accepted` is not target approval. |
| SRC-ADR-028 | `docs/architecture/adrs/ADR-028-decision-governance.md` | `840e291aefdb9f2fc793e48103e1762181e1412742a84ff331222c241d1a021d` | untracked | Accepted Stage 5 Batch 1 ADR. |
| SRC-ADR-029 | `docs/architecture/adrs/ADR-029-project-authority.md` | `47e195f1529c9bb9ad66aba401f9943f15909e31e9efb984189777d494e86fb8` | untracked | Accepted Stage 5 Batch 1 ADR. |
| SRC-ADR-030 | `docs/architecture/adrs/ADR-030-editing-authority-and-collaboration-leases.md` | `3923c65923f63778309cb020dd9d4fb5951e38fb2f0f4879a2f759dbecb0ac5c` | untracked | Accepted Stage 5 Batch 1 ADR. |
| SRC-ADR-031 | `docs/architecture/adrs/ADR-031-local-media-and-project-authority.md` | `1d5875a319f68c3740e0a3ad0ed2541a1f0335278666750f7f86e2da38eba5f0` | untracked | Accepted Stage 5 Batch 1 ADR. |
| SRC-ADR-032 | `docs/architecture/adrs/ADR-032-desktop-host-and-client.md` | `6e5e8c5f2a0f067c8a8b68075acd30ffd25a5aff24ff713064891f3cc7b6524d` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-033 | `docs/architecture/adrs/ADR-033-contracts-and-domain-package.md` | `4939a8b12aff654d8630b2dcd7a9a0df89d81a38f95843f27b37dc9eb9698130` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-034 | `docs/architecture/adrs/ADR-034-identity-and-local-launch.md` | `07fea39b1d844353cbd1c18d464e17daa285d18e1b6dc8597024e1839a4b9dad` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-035 | `docs/architecture/adrs/ADR-035-project-ownership-qualification.md` | `06302ae54953e331b8ed7022af2f0fe49aef86e5e6b1cc7392d044ef3cd19b2e` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-036 | `docs/architecture/adrs/ADR-036-permissions-and-local-editing.md` | `16d293c4be79e89f0b74437ca59d9655265786979d5969a96121b9de08b035ff` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-037 | `docs/architecture/adrs/ADR-037-project-graph-qualification.md` | `4b003b2487619edaa490e7bc16d68657dd1e9e3f064f09e277e6e032e35b932c` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-038 | `docs/architecture/adrs/ADR-038-command-catalogue-and-adapters.md` | `9593ad50706a1e19e874062a98ae8874a9ef744dc5c6f66312e2ba87f08d6675` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-039 | `docs/architecture/adrs/ADR-039-product-surfaces.md` | `ecaeea37fe38a2a5dbf47ddf8468e7010a4bfc9b4ff5ae55868d28850bc4712c` | untracked | Proposed Stage 5 Batch 2 ADR. |
| SRC-ADR-040 | `docs/architecture/adrs/ADR-040-workspaces-engine-and-branding.md` | `7e0cb7fd9fddd14c46ba2db3ce146c48590497390e1c4334b7f855d0b5b36529` | untracked | Proposed Stage 5 Batch 2 ADR. |

## Hash updates after 21 December 2026 status-header reconciliation

The table above is the original ingest provenance. It is not silently rewritten.

On 21 December 2026 the owner authorised alignment of ADR-032 through ADR-040 status headers to the already-recorded register status `ACCEPTED`. Only those nine source files changed. Current hashes:

| ID | Path | Original SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-ADR-032 | `docs/architecture/adrs/ADR-032-desktop-host-and-client.md` | `6e5e8c5f2a0f067c8a8b68075acd30ffd25a5aff24ff713064891f3cc7b6524d` | `e245f51d8d426149efffd7b084ebf5ddbe2749bb710b5708ffafea0acc69a16b` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-033 | `docs/architecture/adrs/ADR-033-contracts-and-domain-package.md` | `4939a8b12aff654d8630b2dcd7a9a0df89d81a38f95843f27b37dc9eb9698130` | `dc296b8124209c57faf2037a895336c60fffecf43d97760581ca903d181a73c9` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-034 | `docs/architecture/adrs/ADR-034-identity-and-local-launch.md` | `07fea39b1d844353cbd1c18d464e17daa285d18e1b6dc8597024e1839a4b9dad` | `6dbe2abd5936ef07aa974dcc0b1c453cb5058d68b2d67cdbacd30c48bdeecd3a` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-035 | `docs/architecture/adrs/ADR-035-project-ownership-qualification.md` | `06302ae54953e331b8ed7022af2f0fe49aef86e5e6b1cc7392d044ef3cd19b2e` | `76a22c512e0429f1390b062c2048a086189e3a3ddf37696497655880f6e3248a` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-036 | `docs/architecture/adrs/ADR-036-permissions-and-local-editing.md` | `16d293c4be79e89f0b74437ca59d9655265786979d5969a96121b9de08b035ff` | `b2446d5366b124092b74ff75229991302461d796b24452424f84b3f57e3e1c42` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-037 | `docs/architecture/adrs/ADR-037-project-graph-qualification.md` | `4b003b2487619edaa490e7bc16d68657dd1e9e3f064f09e277e6e032e35b932c` | `01e5c22bc96c82a18942009a799c5326a989a92d3b187a677219101bd129ef36` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-038 | `docs/architecture/adrs/ADR-038-command-catalogue-and-adapters.md` | `9593ad50706a1e19e874062a98ae8874a9ef744dc5c6f66312e2ba87f08d6675` | `a33d0b1bd7192a20acc898a73c07d70d7c3ad361f4250e20ac7ea3c59c276651` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-039 | `docs/architecture/adrs/ADR-039-product-surfaces.md` | `ecaeea37fe38a2a5dbf47ddf8468e7010a4bfc9b4ff5ae55868d28850bc4712c` | `f12bc04fc187cba3d00f0299bcb8927cdaa1839b54fa2fad0e6a709a19bd6367` | 21 December 2026 | Status header aligned to `ACCEPTED`. |
| SRC-ADR-040 | `docs/architecture/adrs/ADR-040-workspaces-engine-and-branding.md` | `7e0cb7fd9fddd14c46ba2db3ce146c48590497390e1c4334b7f855d0b5b36529` | `2a2448b8091e06c4c38cf22e5bc39059b7f4a55bf6907f629a172b8b735336bf` | 21 December 2026 | Status header aligned to `ACCEPTED`. |

Current role for SRC-ADR-032 through SRC-ADR-040: Accepted Stage 5 Batch 2 ADR. Acceptance does not complete technical validation or authorise implementation. The original ingest role text above remains historical provenance.

Unchanged catalogued sources keep their original hashes.

## Hash updates after 21 December 2026 architecture-closure pass

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 a later authorised documentation-closure pass corrected stale present-tense wording and factual lag in the register, Stage 2 blueprint, Stage 3 audit, and ADR-032 through ADR-040 bodies. Decision statuses were not changed. Checkpoint B and Stage 2 text review remain pending. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `6c75a7c76966abe951827f15a6203ef488c9e7b5e0f2d952bc970d2a45281fea` | `3f2060ae6f331ca50810fb950f98415cc389af79c127b3c2743adb354f6aa1f9` | 21 December 2026 | Documentary lag notes corrected. Decision statuses unchanged. Checkpoint B remains pending. |
| SRC-BLUEPRINT | `docs/architecture/TARGET_ARCHITECTURE_BLUEPRINT.md` | `f12d36683a18ed7bd12b21a96ef9626573fe31800b346a95a1d48ebf5fa2623a` | `852619a7b0de012e5f7537c219344514bc795a853b069c62d05a1c4d6b21ea91` | 21 December 2026 | Stale Stage 3-not-started wording corrected. Stage 2 text remains pending owner review. |
| SRC-AUDIT | `docs/architecture/ARCHITECTURE_TRANSITION_AUDIT.md` | `c8b78f855231592a29cd3b6540c9c4d8fc739dd3b1a343d76a512e5f9a8b7570` | `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478` | 21 December 2026 | Historical §7.4 notice and Checkpoint B distinction added. Stage 3 status remains complete. |
| SRC-ADR-032 | `docs/architecture/adrs/ADR-032-desktop-host-and-client.md` | `e245f51d8d426149efffd7b084ebf5ddbe2749bb710b5708ffafea0acc69a16b` | `e435d58f7ba1ed9acc5ab3bb1f79df8ce80de34e1aed2a3cc1aeee32a5cbdff6` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-033 | `docs/architecture/adrs/ADR-033-contracts-and-domain-package.md` | `dc296b8124209c57faf2037a895336c60fffecf43d97760581ca903d181a73c9` | `07a6f771d54d690a127ad68d9fa85a0a70fc4f3bcd18cface2b06b9cc16d8f8e` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-034 | `docs/architecture/adrs/ADR-034-identity-and-local-launch.md` | `6dbe2abd5936ef07aa974dcc0b1c453cb5058d68b2d67cdbacd30c48bdeecd3a` | `bfb5fc4e4db16538399615b411103763ffd85306c91f58a575f4504fe8ae4c1b` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-035 | `docs/architecture/adrs/ADR-035-project-ownership-qualification.md` | `76a22c512e0429f1390b062c2048a086189e3a3ddf37696497655880f6e3248a` | `f158e8cd971f78bb34d8d15ee29c14f232a7ce8493aae18923f7895f7c54f778` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-036 | `docs/architecture/adrs/ADR-036-permissions-and-local-editing.md` | `b2446d5366b124092b74ff75229991302461d796b24452424f84b3f57e3e1c42` | `b26549ccf308e45281220d5979ef61b2eb1e375e41b40c813981b36cfa0eb3e5` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-037 | `docs/architecture/adrs/ADR-037-project-graph-qualification.md` | `01e5c22bc96c82a18942009a799c5326a989a92d3b187a677219101bd129ef36` | `676d54498eaa54b0fbb509fff703cb807e11ec9043d9feb137321fc84ed62a8c` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-038 | `docs/architecture/adrs/ADR-038-command-catalogue-and-adapters.md` | `a33d0b1bd7192a20acc898a73c07d70d7c3ad361f4250e20ac7ea3c59c276651` | `6d498ccd4da7f15ba1eefb12293a6288e5c2d38819494fcee4f9c321df59bd1c` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-039 | `docs/architecture/adrs/ADR-039-product-surfaces.md` | `f12bc04fc187cba3d00f0299bcb8927cdaa1839b54fa2fad0e6a709a19bd6367` | `5bd775b9cbd28c0314a80d396a63ffe59489317686edf3fc81a8a3ae35d6f1b5` | 21 December 2026 | Stale present-tense acceptance wording corrected. |
| SRC-ADR-040 | `docs/architecture/adrs/ADR-040-workspaces-engine-and-branding.md` | `2a2448b8091e06c4c38cf22e5bc39059b7f4a55bf6907f629a172b8b735336bf` | `f623321be1fa1c078ce9a7df7151b58d2b1c20164c321b1b04acdc48b74012a3` | 21 December 2026 | Stale present-tense acceptance wording corrected. |

Unchanged catalogued sources still match their original ingest hashes: SRC-KARPATHY, SRC-AMENDMENT, SRC-ADR-INDEX, and SRC-ADR-028 through SRC-ADR-031.

## Hash update after 21 December 2026 Checkpoint B acceptance

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner accepted Checkpoint B. Only the Owner Decision Register source changed among catalogued architecture documents. Stage 2 remains pending owner review. Current hash:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `3f2060ae6f331ca50810fb950f98415cc389af79c127b3c2743adb354f6aa1f9` | `ba20ab4c38d50be7b29d20aa14dd9f811a2b75652d280e576dfba924bee67765` | 21 December 2026 | Checkpoint B recorded as accepted with the owner's qualifications. Stage 2 remains pending. Implementation remains unauthorised. |

Unchanged catalogued sources keep their previously recorded current hashes, including SRC-BLUEPRINT `852619a7b0de012e5f7537c219344514bc795a853b069c62d05a1c4d6b21ea91` and SRC-AUDIT `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478`.

## Hash update after 21 December 2026 Stage 2 acceptance

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner accepted Stage 2 as architectural direction, subject to outstanding validation and specification gaps. The Owner Decision Register and Stage 2 blueprint sources changed. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `ba20ab4c38d50be7b29d20aa14dd9f811a2b75652d280e576dfba924bee67765` | `7b5232b4e23e355d9664c8807d256831efda05923f8584d6011d50a822619e60` | 21 December 2026 | Stage 2 recorded as accepted architectural direction with qualifications. Implementation remains unauthorised. |
| SRC-BLUEPRINT | `docs/architecture/TARGET_ARCHITECTURE_BLUEPRINT.md` | `852619a7b0de012e5f7537c219344514bc795a853b069c62d05a1c4d6b21ea91` | `f2bb18c6983cf9d88eb09d5d080169d654bad4e2b97cae8dbaa134413ee91d5a` | 21 December 2026 | Header and status wording updated to accepted Stage 2 architectural direction. Validation and specification gaps remain open. |

Unchanged catalogued sources keep their previously recorded current hashes, including SRC-AUDIT `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478`.

## Hash record after 21 December 2026 Stage 4 planning ingest

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner authorised Stage 4 planning and repository reconciliation only. Three new planning documents were created. Controlling register, blueprint, and audit hashes were rechecked and unchanged. Stage 4 planning does not authorise implementation.

| ID | Path | SHA-256 | Date | Role |
|---|---|---|---|---|
| SRC-STAGE4-INVENTORY | `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | `287c4c0a8ef1ac7a2ef9a346de420ea923b1ecc3bd0e60a8ff99a13793f72b09` | 21 December 2026 | Stage 4 planning inventory. Not implementation authorisation. |
| SRC-STAGE4-GAP | `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | `7b595d1ccbc5bef426f38777b13cb44690eb1be60c644c9fee90a6ff4824384e` | 21 December 2026 | Stage 4 reconciliation and validation register. Not a decision record. |
| SRC-STAGE4-ROADMAP | `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | `45400c11ca3936bf7a62c278f1f37a1417a8a1835881fe98da57dc8945240331` | 21 December 2026 | Stage 4 proposed milestones. Not implementation authorisation. |

## Hash update after 21 December 2026 Stage 4 planning-package acceptance

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner accepted the Stage 4 planning package. The Owner Decision Register and the three Stage 4 planning documents changed. Blueprint and audit hashes were rechecked and unchanged. Acceptance does not authorise M1 verification or implementation. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `7b5232b4e23e355d9664c8807d256831efda05923f8584d6011d50a822619e60` | `d8256a273f6c95c3c36ce818f62a1b880e4e5366b27024394cfb679f181cbd0b` | 21 December 2026 | Stage 4 planning recorded as authorized and completed. Stage 4 planning package recorded as accepted. M1 and Stage 5 remain unauthorized. |
| SRC-STAGE4-INVENTORY | `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | `287c4c0a8ef1ac7a2ef9a346de420ea923b1ecc3bd0e60a8ff99a13793f72b09` | `b71dfa3a1c1f938e6022c58434bdda482a064e54866d2bac3f77a5d27b7710df` | 21 December 2026 | Status header records owner acceptance of the Stage 4 planning inventory. |
| SRC-STAGE4-GAP | `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | `7b595d1ccbc5bef426f38777b13cb44690eb1be60c644c9fee90a6ff4824384e` | `93ac98bfd90100d85ed475b175e1b964212b9d6c90bd1d180e05db24c20e9f82` | 21 December 2026 | Status header records owner acceptance of the Stage 4 gap and validation register. |
| SRC-STAGE4-ROADMAP | `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | `45400c11ca3936bf7a62c278f1f37a1417a8a1835881fe98da57dc8945240331` | `f49200f29e152dbafeaa27e508bf6561da0f0622dd83159d528540897b6f3a3b` | 21 December 2026 | Status header and owner-decision notes record planning-package acceptance. M1 remains unauthorized. |

Unchanged catalogued sources keep their previously recorded current hashes, including SRC-BLUEPRINT `f2bb18c6983cf9d88eb09d5d080169d654bad4e2b97cae8dbaa134413ee91d5a` and SRC-AUDIT `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478`.

## Hash update after 21 December 2026 M1 acceptance and interim JSON retention

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner accepted M1 verification as completed with qualifications, and retained the existing JSON local-editing path as the interim implementation. The Owner Decision Register and the three Stage 4 planning documents changed. Blueprint and audit hashes were rechecked and unchanged. Acceptance does not authorise M2, Stage 5, or SQLite migration. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `d8256a273f6c95c3c36ce818f62a1b880e4e5366b27024394cfb679f181cbd0b` | `2191e3dd1a9c7f7dac15107d363cd6e435fc821100712b5773be921cb7ad04a6` | 21 December 2026 | M1 recorded as accepted and completed with qualifications. JSON local-editing path recorded as interim implementation. M2, Stage 5, and SQLite migration remain unauthorized. |
| SRC-STAGE4-INVENTORY | `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | `b71dfa3a1c1f938e6022c58434bdda482a064e54866d2bac3f77a5d27b7710df` | `54e251358178df216942b5b68f5c079831342578598534cf20c4999000a4176f` | 21 December 2026 | Status notice records later M1 acceptance. Stage 4 pass remains source-inspected. |
| SRC-STAGE4-GAP | `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | `93ac98bfd90100d85ed475b175e1b964212b9d6c90bd1d180e05db24c20e9f82` | `5d11f7626693bf49629d119dd2b7b2930b6abb4d3360d5beba1ee0e3afc085bd` | 21 December 2026 | Status and owner-decision notes record interim JSON retention and later M1 acceptance. |
| SRC-STAGE4-ROADMAP | `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | `f49200f29e152dbafeaa27e508bf6561da0f0622dd83159d528540897b6f3a3b` | `980773e847dc42353a990f8998c7fc5d0e9c628eaff08297b2e45317c26f45ba` | 21 December 2026 | Status and owner-decision notes record later M1 acceptance and interim JSON retention. M2 remains unauthorized. |

Unchanged catalogued sources keep their previously recorded current hashes, including SRC-BLUEPRINT `f2bb18c6983cf9d88eb09d5d080169d654bad4e2b97cae8dbaa134413ee91d5a` and SRC-AUDIT `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478`.

## Hash update after 21 December 2026 M2 specification/planning authorisation

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner authorised M2 specification/planning only. The Owner Decision Register and the three Stage 4 planning documents changed. A proposed M2 specification was written. Blueprint and audit hashes were rechecked and unchanged. Planning authorisation does not accept the M2 specification and does not authorise implementation. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `2191e3dd1a9c7f7dac15107d363cd6e435fc821100712b5773be921cb7ad04a6` | `98a032c4b5cff2c134e3b823edf3d1e72c14d60b17b707396172bbcc17fad298` | 21 December 2026 | M2 specification/planning recorded as authorized. Specification pending owner review. Implementation remains unauthorized. |
| SRC-STAGE4-INVENTORY | `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | `54e251358178df216942b5b68f5c079831342578598534cf20c4999000a4176f` | `e90341702cdb84f696452d303d4e0a5ebee8a1640c44afa7169c6efa543b3330` | 21 December 2026 | Status notice records later M2 planning authorisation. Inventory remains source-inspected planning evidence. |
| SRC-STAGE4-GAP | `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | `5d11f7626693bf49629d119dd2b7b2930b6abb4d3360d5beba1ee0e3afc085bd` | `d1c2441c48bcc14f6b90f6251138722aea85546b71bbab3cc02f769d1165a783` | 21 December 2026 | Status and owner-decision notes record later M2 planning authorisation. Specification remains pending owner review. |
| SRC-STAGE4-ROADMAP | `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | `980773e847dc42353a990f8998c7fc5d0e9c628eaff08297b2e45317c26f45ba` | `8479feb138dc4a454eedd919a1ec55c0e8559527b58e244f09a998cc6e22e07b` | 21 December 2026 | Status and owner-decision notes record later M2 planning authorisation. M2 implementation remains unauthorized. |
| SRC-M2-SPEC | `docs/architecture/M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md` | not previously catalogued | `36379b51a5ad232a74d71a2fb9d97eba2c3b17e8df1977aeae73796444795042` | 21 December 2026 | Proposed M2 specification written. Pending owner review. Not accepted. Not implementation authorisation. |

Unchanged catalogued sources keep their previously recorded current hashes, including SRC-BLUEPRINT `f2bb18c6983cf9d88eb09d5d080169d654bad4e2b97cae8dbaa134413ee91d5a` and SRC-AUDIT `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478`.

## Hash update after 21 December 2026 M2 specification acceptance

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner accepted the M2 specification as written. The Owner Decision Register, the three Stage 4 planning documents, and the M2 specification changed. Blueprint and audit hashes were rechecked and unchanged. Specification acceptance does not authorise implementation. Open M2 decisions remain open. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `98a032c4b5cff2c134e3b823edf3d1e72c14d60b17b707396172bbcc17fad298` | `cb4afc7346aeb7b922507f061356f953654242cc372a10ffbe4cff631279e7dd` | 21 December 2026 | M2 specification recorded as accepted as written. Open M2 decisions remain open. Implementation remains unauthorized. |
| SRC-STAGE4-INVENTORY | `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | `e90341702cdb84f696452d303d4e0a5ebee8a1640c44afa7169c6efa543b3330` | `e527491431c2f9cb6efbd5deaf990d35cc3c3ac9430a454edbacc1bbd5a52e3c` | 21 December 2026 | Status notice records later M2 specification acceptance. Inventory remains source-inspected planning evidence. |
| SRC-STAGE4-GAP | `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | `d1c2441c48bcc14f6b90f6251138722aea85546b71bbab3cc02f769d1165a783` | `989daac7c056c36452839c13a4087b23c56b9cc51a81dc540ef7d28311805452` | 21 December 2026 | Status and owner-decision notes record later M2 specification acceptance. Open M2 decisions remain open. |
| SRC-STAGE4-ROADMAP | `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | `8479feb138dc4a454eedd919a1ec55c0e8559527b58e244f09a998cc6e22e07b` | `169b8e6ab3f07eb8d9b6801ed83b47d82e1b0f5937c1c22effefa304e86198dc` | 21 December 2026 | Status and owner-decision notes record later M2 specification acceptance. M2 implementation remains unauthorized. |
| SRC-M2-SPEC | `docs/architecture/M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md` | `36379b51a5ad232a74d71a2fb9d97eba2c3b17e8df1977aeae73796444795042` | `944934ca364d4cdfde2cdb21efb3a8c17b63ea69b1178751a6052c2c30f52708` | 21 December 2026 | Specification status recorded as accepted as written. Open decisions remain open. Not implementation authorisation. |

Unchanged catalogued sources keep their previously recorded current hashes, including SRC-BLUEPRINT `f2bb18c6983cf9d88eb09d5d080169d654bad4e2b97cae8dbaa134413ee91d5a` and SRC-AUDIT `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478`.

## Hash update after 21 December 2026 M3 specification/planning authorisation

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner authorised M3 specification/planning only. The Owner Decision Register and the three Stage 4 planning documents changed. A proposed M3 specification was written. Blueprint, audit, and accepted M2 specification hashes were rechecked and unchanged. Planning authorisation does not accept the M3 specification and does not authorise implementation. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `cb4afc7346aeb7b922507f061356f953654242cc372a10ffbe4cff631279e7dd` | `98639abb6b3b258900e8bd46a3153a63dc9d9f0852f64099fdfece5dd6f147a5` | 21 December 2026 | M3 specification/planning recorded as authorized. Specification pending owner review. Implementation remains unauthorized. |
| SRC-STAGE4-INVENTORY | `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | `e527491431c2f9cb6efbd5deaf990d35cc3c3ac9430a454edbacc1bbd5a52e3c` | `9d8e67f23ae32a776dc4d0bbf6de5d1c94158563164ddff5f8f86f8ad9727e34` | 21 December 2026 | Status notice records later M3 planning authorisation. Inventory remains source-inspected planning evidence. |
| SRC-STAGE4-GAP | `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | `989daac7c056c36452839c13a4087b23c56b9cc51a81dc540ef7d28311805452` | `140a295a69c4c313dab2da7b5bae502109d1e0ac9ccd07315765754866011e50` | 21 December 2026 | Status and owner-decision notes record later M3 planning authorisation. Specification remains pending owner review. |
| SRC-STAGE4-ROADMAP | `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | `169b8e6ab3f07eb8d9b6801ed83b47d82e1b0f5937c1c22effefa304e86198dc` | `041d46ddd0d346a37e5eda444d890c46aa516e732a6e31df4d4c61c39399b47f` | 21 December 2026 | Status and owner-decision notes record later M3 planning authorisation. M3 implementation remains unauthorized. |
| SRC-M3-SPEC | `docs/architecture/M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md` | not previously catalogued | `9af2317902895815f64f46c5145da329ced1c1305471c13f1afa05e515563f4e` | 21 December 2026 | Proposed M3 specification written. Pending owner review. Not accepted. Not implementation authorisation. |

Unchanged catalogued sources keep their previously recorded current hashes, including SRC-BLUEPRINT `f2bb18c6983cf9d88eb09d5d080169d654bad4e2b97cae8dbaa134413ee91d5a`, SRC-AUDIT `a6a43d87a76bbd85d38c5d3d8f692eb4bf3a535e3770dc408c9bea829c932478`, and SRC-M2-SPEC `944934ca364d4cdfde2cdb21efb3a8c17b63ea69b1178751a6052c2c30f52708`.

## Hash update after 21 December 2026 M3 acceptance and bounded implementation

The tables above remain provenance. They are not silently rewritten.

On 21 December 2026 the owner accepted the M3 specification as written and authorised bounded M3 implementation. The Owner Decision Register, Stage 4 planning documents, and M3 specification status changed. Blueprint, audit, and accepted M2 specification hashes were not rewritten by this update. Current hashes:

| ID | Path | Previous current SHA-256 | Current SHA-256 | Date | Change |
|---|---|---|---|---|---|
| SRC-REGISTER | `docs/architecture/OWNER_DECISION_REGISTER.md` | `98639abb6b3b258900e8bd46a3153a63dc9d9f0852f64099fdfece5dd6f147a5` | `68eecf888ccb576ee3f1b25714cf09849c46c40de01f597f38013ecba7008397` | 21 December 2026 | M3 specification accepted; bounded M3 implementation authorised and recorded with verification results. |
| SRC-STAGE4-INVENTORY | `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | `9d8e67f23ae32a776dc4d0bbf6de5d1c94158563164ddff5f8f86f8ad9727e34` | `d1d1033dfb0bba14a65d545d0506b2d0d189972ec471133ff64144dd2610648c` | 21 December 2026 | Status notice records M3 acceptance and bounded implementation. |
| SRC-STAGE4-GAP | `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | `140a295a69c4c313dab2da7b5bae502109d1e0ac9ccd07315765754866011e50` | `5b2342f494e9342717da83fb112048aa565ad5ffd1ce76977d67e33b32c8f5cd` | 21 December 2026 | Status and owner-decision notes record M3 acceptance and bounded implementation. |
| SRC-STAGE4-ROADMAP | `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | `041d46ddd0d346a37e5eda444d890c46aa516e732a6e31df4d4c61c39399b47f` | `335ecc71bd2aea79611936ac59959301a1dd98c8bcb33e89507148ce97c7cc68` | 21 December 2026 | Status and owner-decision notes record M3 acceptance and bounded implementation. |
| SRC-M3-SPEC | `docs/architecture/M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md` | `9af2317902895815f64f46c5145da329ced1c1305471c13f1afa05e515563f4e` | `ab6bb112178fbee67554246d43686eaf45895d6a091a89616f66bb22a312d181` | 21 December 2026 | Specification marked accepted. Bounded implementation authorised separately and recorded in the register. |

## Not ingested

- Git history.
- `.env` and other credential files.
- `docs/IMPLEMENTATION_STATUS.md`, whose header says it was last updated 20 December 2026. Later architecture records supersede it for this wiki's starting set.
- Untracked local-editing source files. Their presence was first noted as a working-tree observation. Later M1 verification of that working tree is recorded in SRC-REGISTER Section 11 with qualifications. See [working tree](../investigations/working-tree-local-editing.md).
