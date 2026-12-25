# M6 SQLite Local Authority — Application Integration Specification

**Status:** Specification (implementation not yet authorized per OWNER_DECISION_REGISTER §11)
**Prototype evidence:** `/tmp/m6-sqlite-prototype` — 7 tests pass, typecheck clean
**Decision basis:** D14 (OWNER_DIRECTION_SELECTED/VALIDATE), D49 (OWNER_DIRECTION_SELECTED/VALIDATE), D50 (APPROVED), D51 (APPROVED/VALIDATE)
**Companion:** M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md

## 1. Purpose

Move from the verified standalone SQLite migration prototype (`/tmp/m6-sqlite-prototype`) to application-level integration. Define the local authority, migration compatibility, recovery, backup, rollback, and data-integrity guarantees for real user projects.

## 2. Current persistence inventory

| Store | Path | Schema | Owner |
|---|---|---|---|
| Project manifest | `userData/Projects/<uuid>/project.json` | v1: projectId, name, timestamps | Electron main |
| Content | `userData/Projects/<uuid>/content.json` | v1: projectId, revision, composition, assets, linkGroups | Electron main |
| Journal | `userData/Projects/<uuid>/journal.json` | v1: operations, undo/redo, checkpointId | Electron main |
| Checkpoint | `userData/Projects/<uuid>/checkpoint.json` | v1: snapshot + undo/redo | Electron main |
| Media bindings | `userData/local-media/<projectId>.json` | v1: assetId → absolutePath | Electron main (host-private) |
| Proxies/cache | `userData/local-media-cache` | application-managed | Electron main |

## 3. Integration architecture

### 3.1 Database location
One SQLite database per local project: `userData/Projects/<uuid>/project.db`

### 3.2 Writer boundary
Only the local project service in Electron main writes the database. Renderer and cloud API are not writers (per M2 §3.1 and D47).

### 3.3 Durability settings
- WAL mode (`PRAGMA journal_mode = WAL`)
- `synchronous = FULL` (per D49 selected direction)
- `busy_timeout = 5000ms`
- `foreign_keys = ON`

### 3.4 Migration strategy (JSON → SQLite)
1. **Pre-migration backup:** Copy entire `userData/Projects/<uuid>/` to `userData/Projects/<uuid>.backup-<timestamp>/`
2. **Read JSON:** Load all 5 JSON stores (manifest, content, journal, checkpoint, bindings)
3. **Validate:** Check schema versions, required fields, UUID format, referential integrity
4. **Create SQLite DB:** In the project directory alongside JSON files
5. **Migrate:** Insert all records within a single transaction
6. **Verify:** Run integrity check, WAL mode check, record count reconciliation
7. **Mark complete:** Write `migration_status.json` with timestamp and schema version
8. **Retain JSON:** Keep JSON files as recoverable backup until owner accepts retirement

### 3.5 Recovery protocol
- **Interrupted migration:** Detect via missing `migration_status.json`; re-run from JSON source (idempotent via `INSERT OR REPLACE`)
- **Corrupt SQLite:** Fail closed; restore from JSON backup or validated backup
- **Missing media:** Offline placeholder; hash-verified relink (per M2 §8)
- **Staged operations:** Record intent in `staged_operations` table; recover to last committed state

### 3.6 Backup and restore
- Automatic backups separate from active store (D51)
- User-chosen alternate location
- Multiple recovery points
- Validate before trust
- Never silently overwrite healthy project

### 3.7 Rollback
- Keep JSON source recoverable until owner accepts retirement rule
- Migration is reversible: delete `project.db`, re-run from JSON
- Pre-migration backup directory preserved

## 4. Test strategy

| Test | Isolation | Coverage |
|---|---|---|
| Migration from fixture JSON | Temp dir | All 5 stores → SQLite |
| Idempotent re-migration | Temp dir | Duplicate idempotency keys ignored |
| Interrupted migration recovery | Temp dir | Re-run after partial commit |
| WAL mode + synchronous=FULL | Temp dir | PRAGMA verification |
| Integrity check | Temp dir | `PRAGMA integrity_check` |
| Missing media handling | Temp dir | Offline placeholder |
| Corrupt JSON fail-closed | Temp dir | Unsupported schemaVersion rejected |
| Host-private path preservation | Temp dir | Absolute paths in media_bindings |
| Rational time preservation | Temp dir | Numerator/denominator pairs |
| Backup creation | Temp dir | Pre-migration backup exists |
| JSON source retention | Temp dir | JSON files remain after migration |

## 5. Open decisions (not to be resolved by this spec)
- D14 numbered approval (TRACEABILITY REQUIRED)
- D49 validation (crash/power-loss tests)
- D51 cadence and retention numbers
- JSON retirement rule
- Whether interim JSON projects migrate in place, copied aside, or imported as new store
- SQLite file layout and catalogue-database choice
- Local installation identity format
- Account linking to cloud projects

## 6. Evidence baseline
- Prototype: `/tmp/m6-sqlite-prototype` (7 tests pass, typecheck clean)
- M2 spec: `docs/architecture/M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md`
- Decision register: D14, D49, D50, D51
- CHECKPOINT_M5.md: frozen contract surface
