# Phase I-A — Windows AI Validation Plan

**Date:** 2026-12-18
**Repository:** `C:\Users\sravy\nitisara`
**Classification:** **C — No suitable approved environment currently identified**

## 1. Git baseline

- Branch: `main`, tracking `origin/master`.
- Fetched `origin`; `HEAD` and `origin/master` both resolve to `6871b1f77a06f7d74927177493a08a19bc980876`.
- Before this report, the working tree contained the untracked Phase H intake report `docs/secondary-audit/windows-artifact-intake-phase-H.md`. It was preserved unchanged.
- No reset, clean, merge, rebase, commit, or push was performed.

## 2. Current Windows runtime

- Windows 11 x64.
- Only Python installation discovered: Python 3.12.10 x64.
- Existing AI `.venv`: NumPy 2.5.5, SciPy 1.18.1, pandas 3.1.2, scikit-learn 1.10.0, joblib 1.6.0; pytest is not installed.
- Prior `pip check` reported no broken requirements.
- No dependency installation or `.venv` modification was performed.

## 3. Application Control status

The most recent recorded scikit-learn import failed because Windows Application Control blocked `_radius_neighbors`; the preceding Phase H investigation also recorded the `_cython_blas` failure. A read-only Code Integrity query found 14 `_cython_blas` message matches in the last 30 days. Current logs included Code Integrity events 3033, 3077, and 3089. No security setting or policy was changed. I did not repeat the import during this planning phase, to avoid creating another blocked-load event.

## 4. Isolation environments investigated

| Option | Availability observed | Approval and isolation assessment |
|---|---|---|
| Windows VM / Hyper-V | No `vmconnect`, `Get-VM`, or VM manager executable was found. Read-only Windows feature queries failed with COM access errors. | No VM identified; feature installation state and organizational approval remain unknown. Do not provision or start one without IT/security approval. |
| Windows Sandbox | `WindowsSandbox.exe` was not found. Windows optional-feature query was inaccessible. | Not established as installed or approved. Its network and folder-sharing settings would also need explicit review. |
| WSL / Linux | `wsl.exe` exists, but `wsl --list --quiet` returns `E_ACCESSDENIED` while enumerating distributions. | No accessible approved distribution identified. Do not attempt to bypass the access restriction. |
| Docker / container | Docker Desktop is installed. The cached images are only `pgvector/pgvector:pg16` and `hello-world:latest`; there is no Python/ML image. Docker image listing required elevated read access. | Docker availability alone does not establish approval or containment. A compatible base image and dependencies would require approved sourcing and provisioning; do not pull images or start a container for this task. |
| Secondary Mac | Handoff reports show Mac-side inference at Python 3.14.6. This session cannot access or manage that Mac environment. | No evidence here establishes a disposable, network-disabled, secret-free environment. Mac inference is secondary evidence and cannot establish Windows compatibility. |

**Conclusion:** No currently accessible environment is confirmed both approved and suitably isolated for deserializing this artifact. The quarantined copy is storage, not a sandbox.

## 5. Recommended environment and approvals

The safest practical route is a security-approved, disposable VM or runner provisioned by the organization for model-file inspection. It should use a non-privileged account, have network access disabled during loading/inference, contain no credentials or `.env` files, mount the quarantined artifact read-only, and have no write access to project source. Use dependencies from an approved package source, verify their hashes, and capture the exact environment manifest. Snapshot before execution and discard the environment afterward.

For **Windows compatibility**, the environment must be a Windows test VM with an explicitly approved Application Control policy and the intended Python/scikit-learn runtime. An approved Linux/macOS sandbox can validate inference in that environment, but cannot prove Windows compatibility. Any Windows policy exception must be an IT/security-approved environment or managed decision; bypassing the current policy is not acceptable.

Required before deserialization:

1. IT/security approval and access to the chosen isolated environment, including confirmation of network, secrets, identity, and filesystem boundaries.
2. Explicit user authorization to deserialize and run simulated inference once that environment exists.
3. If the approved environment differs from the serving target, a separate compatibility plan for the target runtime.

## 6. Proposed validation protocol

Do not load the artifact until the approvals above are satisfied.

1. Keep the original and quarantined copy unchanged. Recalculate SHA-256 before transferring into the disposable environment; require `1bd0b622fa8695e39da66857f3f862fe5ad8aee40b983a0715d29e363acc0244` and 5,274,435 bytes.
2. Record the VM/runner image, OS/architecture, Python and package versions, package-source provenance, isolation settings, reviewer, date, and source commit. Keep credentials and project write access absent.
3. Load only in the approved disposable environment. Inspect top-level keys, estimator module/class, all parameters, feature count, learned feature names/order, and model input shape/dtype. Record that metadata is absent; do not infer source or training-data origin from structural compatibility.
4. Use the existing source checkout read-only and the existing simulated inference path. Verify exactly four SKU/warehouse series and seven predictions per series; values must be numeric and non-negative, identifiers preserved, and origin/source `SIMULATED` / `SIMULATED_GENERATOR`.
5. Recompute the artifact hash after inference. Preserve sanitized output and environment manifests outside Git. Destroy the disposable environment after review.
6. Keep Windows compatibility marked unverified unless a Windows environment with approved policy successfully loads and predicts. Do not copy the artifact into `ai-service/artifacts/` or restart services as part of this plan.

Approved model contract:

- `RandomForestRegressor`: 200 estimators, max depth 12, min leaf 2, seed 42, `n_jobs=-1`.
- Ordered features: `lag_1`, `lag_7`, `lag_14`, `rolling_mean_7`, `rolling_mean_14`, `day_of_week`, `month`.

The Mac's four-series forecast is reported secondary evidence, not a Windows result or training-provenance record.

## 7. AI integration blocker analysis

1. **Artifact discovery:** `MODEL_PATH` resolves to `ai-service/artifacts/demand_forecast.joblib`. The application copy is absent; the verified binary remains quarantined outside the repository.
2. **Model loader:** simulated mode calls `load_model()` before generating simulated history. A missing path raises `FileNotFoundError`. If a file exists, it is deserialized by `joblib.load`; the loader then validates structure/features/model/config. The legacy metadata-free path does not establish training provenance or enforce runtime-version metadata.
3. **Forecast service:** after loading, it generates 180 days of SIMULATED data for four series and recursively predicts seven days. Actual mode queries ACTUAL history and refuses forecasting for empty, invalid, gapped, or unverified-source data; the approved training pipeline is simulated-only.
4. **FastAPI:** `/api/forecast/demand?source=simulated` maps the missing artifact exception to HTTP 503. The actual path also returns HTTP 503 because there are zero ACTUAL records and no verified actual-data model path.
5. **Spring proxy:** `GET /api/forecast/demand` always calls FastAPI with `source=actual` and forwards the upstream error status/body. It does not call the simulated path.
6. **Frontend:** DEMO mode calls the AI endpoint directly with `source=simulated`; LIVE mode calls the Spring proxy. The UI shows an error/unavailable state rather than a model-backed chart when these requests fail.

Current read-only checks: AI listener PIDs are 35704 (port 8001) and 29104 (port 8002); backend listener PID is 2724 (port 8081). Ports 8001 and 8002 health returned HTTP 200; FastAPI readiness returned HTTP 200 with database UP, artifact missing, `modelArtifactLoadable=false`, zero ACTUAL records, and DEMO not operational. Simulated and actual AI forecasts returned HTTP 503; Spring forecast proxy returned HTTP 503; backend database health returned HTTP 200. No service was restarted, and no forecast was inferred or visualized.

## 8. LIVE restrictions

LIVE remains unavailable. It requires source-verified actual demand ingestion, sufficient continuous history per SKU/warehouse, a governed actual-data training and evaluation process, an approved model, and end-to-end verification. No ACTUAL data was fabricated and no fallback was used.

## 9. Risks and safeguards

- `joblib` uses executable Python serialization; a valid checksum establishes file identity, not trust or safe behavior.
- The artifact lacks embedded origin, dataset, generating commit, runtime versions, and training manifest.
- Mac Python 3.14.6 differs from Windows Python 3.12.10. Matching scikit-learn/NumPy versions alone do not prove cross-minor or cross-platform compatibility.
- Importing scikit-learn is blocked by Application Control. Do not try alternate DLLs, unapproved wheels, or policy changes.
- Docker/WSL/VM tools are not automatically approved isolation boundaries.
- Keep the artifact quarantined and outside Git. Do not restart services, modify the database, update dependencies, or change the application artifact path in this phase.

## 10. Exact next actions

1. Ask IT/security to designate an approved disposable environment and confirm its network, secret, identity, and filesystem boundaries; separately request a Windows test environment if Windows compatibility is required.
2. After the environment is provisioned, obtain explicit user authorization to deserialize and run only the simulated validation protocol above.
3. Record results and reassess controlled DEMO readiness. Keep LIVE disabled until actual-data governance and validation are complete.

## Side effects

This plan added no application, database, dependency, model, `.venv`, security, or service changes. The previous untracked Phase H intake report was preserved. `git fetch origin` only refreshed remote-tracking metadata. No commit or push was made.
