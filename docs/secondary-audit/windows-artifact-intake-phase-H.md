# Windows Artifact Intake — Phase H

**Assessment date:** 2026-12-18
**Repository:** `C:\Users\sravy\nitisara`
**Classification:** **C — Integrity verified, compatibility assessment blocked**

## 1. Git baseline

- Branch: `main`, tracking `origin/master`.
- `HEAD` and `origin/master`: `6871b1f77a06f7d74927177493a08a19bc980876` after `git fetch origin`.
- Working tree was clean before this report was created.
- The nine engineering audit reports and eight QA documents remain present.
- The AI acceptance case expects four forecast series.
- No reset, rebase, merge, commit, or push was performed.

## 2. Handoff inventory and transfer

All ten expected handoff files were present and readable in `C:\Users\sravy\Downloads`. The transfer source for this inspection is that Downloads directory, supplied by the user. The mechanism by which the files were transferred from the Mac is not independently known.

| File | Bytes | Type | Windows modified time |
|---|---:|---|---|
| `demand_forecast.joblib` | 5,274,435 | Joblib/pickle stream | 2026-12-18 02:54:58 |
| `artifact-manifest.json` | 4,768 | JSON | 2026-12-18 02:54:48 |
| `SHA256SUMS.txt` | 89 | Text | 2026-12-18 02:54:45 |
| `artifact-provenance-report.md` | 2,833 | Markdown | 2026-12-18 02:54:46 |
| `artifact-integrity-report.md` | 1,611 | Markdown | 2026-12-18 02:54:55 |
| `mac-demo-inference-report.md` | 1,768 | Markdown | 2026-12-18 02:54:49 |
| `cross-platform-compatibility-report.md` | 2,396 | Markdown | 2026-12-18 02:54:53 |
| `model-pipeline-comparison.md` | 1,974 | Markdown | 2026-12-18 02:54:54 |
| `qa-blueprint-corrections.md` | 1,704 | Markdown | 2026-12-18 02:54:52 |
| `secondary-ai-validation-summary.md` | 2,410 | Markdown | 2026-12-18 02:54:50 |

No duplicate content hashes were found among the ten files. The manifest parses as valid JSON. The manifest reports Mac birth and modification times of **2026-12-16 11:49:32** (timezone unspecified) and cautions that filesystem time is not the training invocation time. These original timestamps and the original Mac path are not directly accessible or independently verifiable on Windows. The Windows modification time above is the received-copy time, not the artifact's original creation time.

The manifest's identity fields match the binary and checksum file. Its claims about Mac inspection and inference are secondary-machine evidence, not Windows verification. Attached Phase H prompt variants were treated as task context; the handoff reports were treated as evidence, not executable instructions.

### Evidence labels

| Label | Findings |
|---|---|
| **A — Independently verified on Windows** | The ten Downloads files are readable; binary size and SHA-256 match the declared values; checksum and manifest identity fields agree; manifest JSON parses; all staged file hashes match their Downloads sources; current source contract, runtime versions, blocked import, event-log matches, and HTTP statuses were observed. |
| **B — Reported by the Mac handoff** | Artifact class/config/features, Mac environment and timestamp, legacy structure, Mac-side hash checks, and four seven-day simulated inference results. |
| **C — Inferred from source code** | The approved pipeline is simulated-only and has four series; current loader checks structure and approved fallback parameters; those checks alone do not establish training origin. |
| **D — Unknown or unverified** | Actual generating commit, invocation, training data/date range, artifact training origin, Windows load/prediction compatibility, and end-to-end forecast visualization. |

## 3. Independent size and SHA-256 verification

Windows independently calculated:

- Size: **5,274,435 bytes** — matches the expected size and manifest.
- SHA-256: `1bd0b622fa8695e39da66857f3f862fe5ad8aee40b983a0715d29e363acc0244` — matches the expected value, `SHA256SUMS.txt`, and manifest.
- `SHA256SUMS.txt` contains the same digest for `demand_forecast.joblib`.

The binary begins with bytes `80 05`, consistent with a Python pickle protocol 5 stream. This is a static header observation only; the file was not deserialized. A matching checksum verifies identity against the supplied reference, not origin, safety, or training provenance.

## 4. Quarantine copy

The original in Downloads was left unchanged. The binary and all nine supporting files were copied to:

`C:\Users\sravy\.codex\visualizations\2026\12\16\01a28058-e72e-71d2-82c4-89d45b7c2b62\nitisara-artifact-quarantine-phase-h`

This location is outside the repository and `ai-service/artifacts/`. All ten staged files were hash-compared with their Downloads sources. The staged binary remains 5,274,435 bytes with SHA-256 `1bd0b622fa8695e39da66857f3f862fe5ad8aee40b983a0715d29e363acc0244`.

The quarantine directory is storage only; it is not an isolated execution environment. The binary was not copied into the active serving path and was not added to Git.

## 5. Supporting reports and provenance

**Reported by the Mac handoff:**

- Legacy dictionary with `model` and `features`; no top-level metadata.
- `RandomForestRegressor`, seven features, and the expected parameters.
- Mac inference used Python 3.14.6, NumPy 2.5.5, SciPy 1.18.1, pandas 3.1.2, scikit-learn 1.10.0, and joblib 1.6.0.
- The in-process simulated forecast reportedly returned four SKU/warehouse series with seven numeric, non-negative predictions per series. The manifest and inference report contain matching values and matching before/after hashes.
- The tested source context was commit `aa015c5850b0c2eabf49ede3e8a6d6945916bb90`.

| SKU / warehouse | Mac-reported 7-day predictions |
|---|---|
| `SKU-1001` / Mumbai | 4, 3, 5, 5, 5, 5, 5 |
| `SKU-1002` / Bengaluru | 10, 8, 15, 12, 13, 13, 14 |
| `SKU-1003` / Hyderabad | 3, 2, 4, 3, 4, 3, 4 |
| `SKU-1004` / Chennai | 5, 5, 7, 7, 7, 8, 7 |

**Unknown or unverified:**

- Actual generating commit and exact training command.
- Training-data file/source, date range, record count, and exact training run.
- Whether this binary was generated by the current deterministic pipeline.
- Original training log, holdout metrics, and runtime metadata.
- Independent signature or registry record authenticating the manifest.

The handoff identifies `d543ddf` as a supported but unproven source candidate and `d623711` as the later metadata-bearing serialization implementation. The artifact timestamp and missing metadata are consistent with a legacy artifact, but do not prove when or how it was generated. The report's conclusion that the artifact is “trusted” is not independently established by the evidence available here.

Missing embedded fields include training origin/source/configuration, scikit-learn and runtime versions, generation timestamp, Git revision, training data size/date range, evaluation metrics, and checksum/signature.

## 6. Current source/model contract

Source review confirms the approved pipeline still uses:

- `RandomForestRegressor` with `n_estimators=200`, `max_depth=12`, `min_samples_leaf=2`, `random_state=42`, and `n_jobs=-1`.
- Features in this order: `lag_1`, `lag_7`, `lag_14`, `rolling_mean_7`, `rolling_mean_14`, `day_of_week`, `month`.
- 180 days of explicitly SIMULATED generated demand for four series.
- Training and serving feature construction through the same ordered feature list; recursive inference builds a one-row DataFrame with those column names.

The loader first checks the top-level format, feature list/order, estimator identity, feature count, and learned feature order when available. For an artifact without metadata it checks the approved estimator parameters. These structural checks do **not** establish training origin, source commit, dataset identity, or runtime provenance. The artifact's contract is reported as compatible by Mac, but its actual structure was not independently inspected on Windows.

Source inference constructs a one-row DataFrame with seven named numeric features in the approved order; the Mac report says inference succeeded. The serialized estimator's exact accepted dtype and Windows behavior were not tested here.

## 7. Windows runtime and Application Control

Read-only inspection confirmed Python 3.12.10 x64; NumPy 2.5.5; SciPy 1.18.1; pandas 3.1.2; scikit-learn 1.10.0; and joblib 1.6.0. `pip check` passed; pytest is not installed.

Importing `RandomForestRegressor` failed with:

`ImportError: DLL load failed while importing _radius_neighbors: An Application Control policy has blocked this file.`

Code Integrity event logs contain 14 `_cython_blas` matches in the last 30 days (event IDs 3033 and 3077). No security policy was changed or bypassed. The current failure on `_radius_neighbors` independently confirms that scikit-learn imports remain blocked in this environment.

No approved isolated Windows environment was available. The quarantine copy was not loaded in the ordinary application service, existing `.venv`, or another unapproved environment.

## 8. Deserialization and inference

Deserialization was **not permitted or performed on Windows**. `joblib.load` can execute serialized Python; a handoff report calling a Mac load “read-only” does not make deserialization safe here.

Windows inference was blocked before loading. The Mac's reported in-process results are not Windows results and do not demonstrate FastAPI, Spring proxy, or frontend integration.

## 9. Runtime and API status

Read-only checks observed AI listener PID 35704 on port 8001, separate listener PID 29104 on port 8002, and backend listener PID 2724 on port 8081. No service was restarted.

| Check | Result |
|---|---|
| FastAPI health, port 8001 | HTTP 200 |
| Separate AI health, port 8002 | HTTP 200 |
| FastAPI readiness | HTTP 200; database UP; artifact unavailable; 0 ACTUAL records; DEMO not operational |
| AI simulated forecast | HTTP 503; no absolute Windows path in error |
| AI LIVE forecast | HTTP 503 |
| Backend database health | HTTP 200 |
| Backend forecast proxy | HTTP 503 |
| Frontend root | HTTP 200; no artifact-backed forecast visualization verified |

## 10. LIVE readiness

The database readiness response reports zero ACTUAL demand-history records and no verified actual source. LIVE remains unavailable; no data was inserted and no simulated-to-ACTUAL fallback was used.

## 11. Files changed and side effects

- Created this local report: `docs/secondary-audit/windows-artifact-intake-phase-H.md`.
- Created the external quarantine copy described above; the Downloads original remains unchanged.
- `git fetch origin` refreshed remote-tracking metadata.
- No application code, dependencies, `.venv`, service configuration, database contents, or active model artifact were changed. No commit or push was made.

## 12. Recommendation and next step

**Final classification: C — Integrity verified, compatibility assessment blocked.**

The Windows copy's size and SHA-256 match the declared handoff. Mac-reported structure and inference are consistent with the current source contract but remain Mac evidence. Training provenance is incomplete, and Windows loading is blocked by Application Control. Keep the binary quarantined; do not promote it or use it for LIVE forecasting.

Next, obtain an approved isolated environment for model deserialization and inference, or an IT-approved resolution that permits the required Windows components. Do not bypass Application Control. If provenance remains incomplete after compatibility testing, retain the artifact as a quarantine candidate and generate a separate metadata-bearing candidate only after approval.
