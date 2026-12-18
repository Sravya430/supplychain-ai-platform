# AI Service

FastAPI service for demand forecasting and data exploration.

## Run

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m app.main
```

On Windows PowerShell, use `python -m venv .venv`,
`.\.venv\Scripts\Activate.ps1`, `pip install -r requirements.txt`, then
`python -m app.main`. The service listens on `127.0.0.1:8001` by default.
Set `APP_PORT` in this directory's `.env` to change it. The frontend and
Spring Boot default to the same port; if it changes, configure
`VITE_AI_API_BASE_URL` and `AI_SERVICE_BASE_URL` to the same origin.

Copy `.env.example` to `.env` to configure the service port and optional
database connection.
The root health endpoint and seven-day forecast do not require PostgreSQL or
`DATABASE_URL`. Database-backed `/api/data/*` and `/api/health/database`
endpoints return service-unavailable responses when the URL is not configured.

The forecast uses simulated demand history and a locally stored model
artifact. It is for demonstration only and does not establish real-world
forecast accuracy.

## Forecasting pipeline

`app.ml.demand_data.generate_demand_data` creates 180 daily records for each
of four fixed SKU/warehouse pairs (720 rows total). Demand is based on a
product-specific base, weekday multipliers, a small linear trend, and
deterministic uniform noise seeded by SKU and calendar date. The default end
date is today; evaluation passes a fixed end date for repeatable results.
Generated records are explicitly marked `SIMULATED`.

Before feature engineering or inference, the pipeline validates dates,
identifiers, numeric finite nonnegative demand, missing values, and duplicate
SKU/warehouse/date keys. Histories and lag/rolling calculations are isolated
by both SKU and warehouse. Features are lags 1, 7, and 14; shifted rolling
means of 7 and 14 observations; day of week; and month. Shifting the rolling
windows excludes the target day's demand. Feature order is checked against
the saved model artifact.

The existing pooled `RandomForestRegressor` uses 200 trees, maximum depth 12,
minimum leaf size 2, and random state 42. The training command retains its
chronological last-30-day holdout and saves the fitted estimator plus feature
names to `artifacts/demand_forecast.joblib` under `ai-service/`. Its holdout
predicts one day at a time using observed prior demand; the rolling-origin
evaluation below is the measure of recursive seven-day inference.

At inference, `forecast_product` calculates the same ordered features used in
training, predicts one day, rounds and clamps demand to nonnegative integers,
then feeds each prediction into the next day's history. The existing
`GET /api/forecast/demand` response contract is unchanged.

## Rolling-origin evaluation

Run the evaluation without PostgreSQL:

```bash
pip install -r requirements-dev.txt
python -m app.scripts.evaluate_demand_model
```

The evaluator creates a fresh Random Forest at each chronological origin,
training only on observations dated on or before that origin. It uses a
90-day minimum history, seven-day horizon, and seven-day origin step. At each
origin, the Random Forest uses the serving recursive forecast function. Naive
(repeat the latest value), seven-observation moving average (repeat the
historical mean), and seven-day seasonal naive (repeat the previous week's
weekday values) baselines use the same history, origins, and future targets.
The evaluation does not tune model parameters.

Results are written to
[`reports/demand_forecast_evaluation.json`](./reports/demand_forecast_evaluation.json).
The default evaluation is reproducible with a fixed 2025-12-31 data end date.
Override the dataset or output location with, for example:

```bash
python -m app.scripts.evaluate_demand_model \
  --end-date 2025-12-31 \
  --history-days 180 \
  --report reports/demand_forecast_evaluation.json
```

MAE and RMSE are demand-unit errors (lower is better). MAPE reports the mean
absolute percentage error for nonzero actuals only; zero actuals are excluded
and counted separately. WAPE divides total absolute error by total absolute
actual demand; it is `null` if total actual demand is zero. MAPE and WAPE are
percentages.

### Measured results

The report was generated from the simulated dataset ending 2025-12-31: 720
records, four SKU/warehouse series, and 12 common origins (2025-10-02 through
2025-12-18). The 336 predictions cover horizon days 1–7 and target dates
2025-10-03 through 2025-12-25. All 336 actuals were nonzero.

| Model | MAE | RMSE | MAPE (%) | WAPE (%) |
| --- | ---: | ---: | ---: | ---: |
| Random Forest | 0.9554 | 1.3898 | 14.7436 | 14.6175 |
| Naive | 1.4762 | 2.1903 | 26.1302 | 22.5865 |
| Moving average (7) | 1.2521 | 1.7889 | 20.2773 | 19.1582 |
| Seasonal naive (7) | 1.1399 | 1.7432 | 17.1171 | 17.4408 |

MAE by SKU/warehouse:

| SKU / warehouse | Random Forest | Naive | Moving average (7) | Seasonal naive (7) |
| --- | ---: | ---: | ---: | ---: |
| SKU-1001 / Mumbai | 0.500 | 0.845 | 0.658 | 0.536 |
| SKU-1002 / Bengaluru | 1.869 | 2.821 | 2.607 | 2.345 |
| SKU-1003 / Hyderabad | 0.500 | 0.726 | 0.554 | 0.500 |
| SKU-1004 / Chennai | 0.952 | 1.512 | 1.189 | 1.179 |

The report also contains all four metrics by SKU/warehouse and by forecast
horizon day. These results describe only this deterministic simulated
dataset. Four series with generated weekday patterns and no zero-demand
actuals are not representative evidence of production forecasting accuracy;
real demand data, stockouts, promotions, and broader seasonality remain
unevaluated.

Evaluation requires consecutive daily observations for every SKU/warehouse
series. Serving input validation currently checks required values and
duplicate SKU/warehouse/date keys, but does not guarantee calendar-day
continuity. With real data, missing dates must be distinguished from genuine
zero demand; stockout-censored sales may also understate customer demand.
Calendar alignment and explicit missing-data policies must be established
before production use.

## Training, evaluation, and tests

From `ai-service/`:

```bash
pip install -r requirements-dev.txt
python -m app.scripts.train_demand_model
python -m app.scripts.evaluate_demand_model
python -m pytest -q
uvicorn app.main:app --reload
```

Evaluation reports the Python, NumPy, pandas, and scikit-learn versions,
the Git revision, and whether the working tree is dirty alongside the fixed
Random Forest configuration. Git metadata is recorded as `null` when
unavailable. The model is not silently retrained when the API is called;
train it explicitly before serving if the artifact is missing. PostgreSQL
remains optional for both model evaluation and the simulated forecast
endpoint.

## Forecast inputs and model artifact

The approved model is a `RandomForestRegressor`. The serving feature order is
defined by `app/ml/demand_features.py`; artifact loading checks the serialized
feature list, estimator identity, and feature count before inference. The
seven-day recursive inference and its feature definitions are unchanged.

Generate the artifact only with the established training pipeline, from the AI
service directory and its project virtual environment:

```powershell
python -m app.scripts.train_demand_model
```

This pipeline uses deterministic **simulated** data from
`app/ml/demand_data.py` and writes `artifacts/demand_forecast.joblib`. The
`artifacts/` directory is intentionally excluded by the repository
`.gitignore`; provision the generated artifact separately in each runtime.
Training records the feature schema, Random Forest configuration, source, and
Python, scikit-learn, joblib, NumPy, and pandas versions in new artifacts.
Serving requires matching versions for metadata-bearing artifacts. Do not use
an artifact from an incompatible runtime; verify it with:

```powershell
python -m app.scripts.test_demand_forecast
```

The training and serving environments need compatible Python, scikit-learn,
joblib, NumPy, and pandas versions. The artifact is a Python pickle and must
come from this project's trusted training pipeline.

`GET /api/forecast/demand?source=simulated` is the explicit demonstration
path. It forecasts a local synthetic generator and labels results
`SIMULATED`. `GET /api/forecast/demand?source=actual` never falls back to
simulated data. It requires at least 14 consecutive nonnegative observations
per SKU/warehouse series, then remains unavailable until the demand source is
verified and an approved model is trained for actual operational data. The
current schema's `ACTUAL` label has no source provenance, and the current
training pipeline is simulated-only. Missing, invalid, discontinuous, or
insufficient history returns HTTP 503 with a reason.

The browser calls both modes through the authenticated Spring Boot BFF. DEMO
requests `source=simulated` at `/api/forecast/demo/demand`; LIVE calls the
actual-only `/api/forecast/demand` path. FastAPI binds to loopback and disables
browser-origin CORS, so the browser does not call port 8001 directly. A failed
actual forecast is surfaced to the user and is never replaced with a demo
forecast.
Seven daily predictions remain the only supported horizon. Simulated results
are for software demonstration and do not establish business accuracy.

Run the AI service unit suite from this directory with:

```powershell
python -m unittest discover -s tests -v
```

## Provisioning status

The expected artifact path is `ai-service/artifacts/demand_forecast.joblib`.
It is ignored by Git and must be produced with the established training script
in a trusted compatible environment. On this Windows environment, that script
was blocked when Windows Application Control prevented scikit-learn's
`_isfinite` DLL from loading. No security controls were changed and no
replacement model or binary was introduced. Regenerate and validate in an
approved compatible Python environment using the commands above, then provision
the ignored artifact at that exact path. Readiness is available from
`GET /api/health/readiness`, which reports artifact loadability, DEMO
forecast availability, actual record count, source verification, and LIVE
forecast availability separately.

## Phase C.1 experimental model comparison

Run the controlled candidate experiment without replacing or retraining the
serving artifact:

```bash
python -m app.scripts.evaluate_demand_experiments
```

The comparison writes
[`reports/demand_forecast_experiment_comparison.json`](./reports/demand_forecast_experiment_comparison.json)
and leaves the Phase B benchmark report untouched. Every estimator is fitted
at the same 12 rolling origins, on the same rows and ordered features, and
uses the serving recursive seven-day forecast function. The three baselines
retain their Phase B definitions. The JSON report includes overall,
per-series, per-horizon-day, and per-origin metrics, per-origin estimator
fit times, model configurations, random seeds, and reproducibility metadata.

The candidate configurations are fixed experiments, not tuned production
settings:

| Candidate | Configuration |
| --- | --- |
| Extra Trees | 200 trees, max depth 12, min leaf 2, max features 1.0, seed 42 |
| Gradient Boosting | 100 estimators, learning rate 0.05, max depth 2, min leaf 2, squared-error loss, seed 42 |
| HistGradientBoosting | 100 iterations, learning rate 0.05, max leaf nodes 15, min leaf 10, L2 1.0, early stopping disabled, seed 42 |

### Experimental results

These are measured on the same 720-row simulated dataset as Phase B. They
are not production accuracy claims.

| Model | MAE | RMSE | MAPE (%) | WAPE (%) |
| --- | ---: | ---: | ---: | ---: |
| Random Forest (serving benchmark) | 0.9554 | 1.3898 | 14.7436 | 14.6175 |
| Extra Trees (experimental) | 0.9018 | 1.2990 | 14.2666 | 13.7978 |
| Gradient Boosting (experimental) | 0.9167 | 1.3474 | 14.2653 | 14.0255 |
| HistGradientBoosting (experimental) | 0.9792 | 1.4547 | 14.6853 | 14.9818 |
| Naive | 1.4762 | 2.1903 | 26.1302 | 22.5865 |
| Moving average (7) | 1.2521 | 1.7889 | 20.2773 | 19.1582 |
| Seasonal naive (7) | 1.1399 | 1.7432 | 17.1171 | 17.4408 |

Per-series MAE:

| SKU / warehouse | Random Forest | Extra Trees | Gradient Boosting | HistGradientBoosting | Naive | Moving average (7) | Seasonal naive (7) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SKU-1001 / Mumbai | 0.5000 | 0.5238 | 0.5119 | 0.5238 | 0.8452 | 0.6582 | 0.5357 |
| SKU-1002 / Bengaluru | 1.8690 | 1.7381 | 1.7976 | 2.0119 | 2.8214 | 2.6071 | 2.3452 |
| SKU-1003 / Hyderabad | 0.5000 | 0.4524 | 0.4286 | 0.4286 | 0.7262 | 0.5544 | 0.5000 |
| SKU-1004 / Chennai | 0.9524 | 0.8929 | 0.9286 | 0.9524 | 1.5119 | 1.1888 | 1.1786 |

Estimator MAE by forecast horizon day:

| Horizon day | Random Forest | Extra Trees | Gradient Boosting | HistGradientBoosting |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1.0417 | 0.9583 | 1.0833 | 1.1042 |
| 2 | 0.9583 | 0.9583 | 0.9375 | 0.9583 |
| 3 | 0.5000 | 0.6667 | 0.5625 | 0.5625 |
| 4 | 1.2083 | 1.0417 | 1.1667 | 1.2083 |
| 5 | 0.8542 | 0.9375 | 0.8750 | 0.9167 |
| 6 | 0.9167 | 0.7917 | 0.8750 | 0.9375 |
| 7 | 1.2083 | 0.9583 | 0.9167 | 1.1667 |

Extra Trees and Gradient Boosting improve all four aggregate metrics in this
run, but neither dominates consistently: each has lower MAE than Random
Forest at 7 of 12 origins, while performance varies by series and horizon.
HistGradientBoosting is worse on overall MAE, RMSE, and WAPE. These findings
justify further controlled investigation of Extra Trees and Gradient
Boosting, not a production model change. The benchmark Random Forest,
`demand_forecast.joblib`, forecast service, and API response are unchanged.

Per-origin score variation, small simulated sample size, absent zero-demand
actuals, calendar continuity assumptions, and stockout-censored demand limit
the conclusions. Real demand history and explicit missing-demand policies
are required before production evaluation.

## Phase C.2 seed robustness

Run the seed-sensitivity experiment with the same rolling origins and recursive
forecast logic:

```bash
python -m app.scripts.evaluate_demand_robustness
```

The report is written to
[`reports/demand_forecast_robustness.json`](./reports/demand_forecast_robustness.json).
It compares Extra Trees and Gradient Boosting at seeds 7, 21, 42, 84, and 123
against the unchanged Random Forest reference. Each run uses the same 12
origins and 336 target records; only the candidate estimator's random seed
varies. Reported standard deviations are population standard deviations
across seeds.

| Candidate | MAE mean ± SD (range) | RMSE mean ± SD | WAPE mean ± SD |
| --- | ---: | ---: | ---: |
| Random Forest reference | 0.9554 (fixed) | 1.3898 (fixed) | 14.6175% (fixed) |
| Extra Trees | 0.9006 ± 0.0072 (0.8929–0.9137) | 1.3217 ± 0.0126 | 13.7796% ± 0.1100 |
| Gradient Boosting | 0.9167 ± 0.0000 (0.9167–0.9167) | 1.3474 ± 0.0000 | 14.0255% ± 0.0000 |

Extra Trees won 10, tied 0, and lost 2 origins by MAE; its mean origin-level
MAE difference versus Random Forest was -0.0548 (SD 0.0659). Gradient
Boosting won 7, tied 0, and lost 5; its mean difference was -0.0387
(SD 0.1511), showing greater origin-to-origin variability. Both candidates
consistently underperformed the Random Forest on SKU-1001 / Mumbai when
averaged across seeds, although both improved the other three series on
average. Horizon-day errors fluctuated rather than increasing monotonically.

Mean fit time per origin on the recorded machine was 0.0778 seconds for Extra
Trees, 0.0390 seconds for Gradient Boosting, and 0.1144 seconds for Random
Forest; total experiment time was 72.54 seconds. These timings are
environment-dependent, and model memory/artifact sizes were not measured.
Gradient Boosting produced identical predictions across these seeds on this
dataset, so the seed sweep does not demonstrate broader robustness. All
results are from simulated demand and are not production accuracy claims.
The production Random Forest configuration, serving artifact, endpoint, API
contract, Phase B report, and Phase C.1 comparison report remain unchanged.

## Phase C.3 controlled Extra Trees tuning

Run the bounded tuning experiment:

```bash
python -m app.scripts.tune_extra_trees
```

The generated results are in
[`reports/demand_forecast_tuning.json`](./reports/demand_forecast_tuning.json).
The experiment uses the same simulated 720-row dataset, 12 weekly origins,
seven-day recursive forecast, feature ordering, and five seeds (7, 21, 42,
84, 123). All ten configurations are fitted together at each origin so they
share training rows and target records. Seed 42 reproduces the Phase C.1
control, and all five control seeds reproduce Phase C.2. The runner validates
those reports and refuses to write to any of the prior report paths.

The predefined subset includes the 200-tree / depth-12 / leaf-2 / 1.0-feature
control, one-factor variations for tree count (100, 400), depth (8, unlimited),
leaf size (1, 4), feature fraction (0.8), and two limited interactions:
depth 8 with leaf size 4, and 400 trees with feature fraction 0.8. The JSON
records the rationale for each; this is not a Cartesian search.

Overall metrics are seed means; MAE includes population standard deviation
and range. Origin W/T/L counts compare each configuration with the existing
Extra Trees control by mean MAE over seeds at that origin.

| Configuration (trees / depth / leaf / features) | MAE mean ± SD (range) | RMSE mean | MAPE mean (%) | WAPE mean (%) | Origins W/T/L vs control |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control (200 / 12 / 2 / 1.0) | 0.9006 ± 0.0072 (0.8929–0.9137) | 1.3217 | 14.2162 | 13.7796 | 0 / 12 / 0 |
| 100 trees | 0.8988 ± 0.0073 (0.8869–0.9077) | 1.3269 | 14.2080 | 13.7523 | 7 / 1 / 4 |
| 400 trees | 0.8929 ± 0.0103 (0.8810–0.9077) | 1.3156 | 14.1153 | 13.6612 | 6 / 4 / 2 |
| Depth 8 | 0.9018 ± 0.0073 (0.8929–0.9137) | 1.3159 | 14.1292 | 13.7978 | 5 / 2 / 5 |
| Unlimited depth | 0.9048 ± 0.0116 (0.8899–0.9256) | 1.3260 | 14.2917 | 13.8434 | 7 / 1 / 4 |
| Leaf size 1 | 0.9232 ± 0.0035 (0.9167–0.9256) | 1.3392 | 14.6758 | 14.1257 | 3 / 1 / 8 |
| Leaf size 4 | 0.8905 ± 0.0069 (0.8780–0.8988) | 1.2905 | 13.9436 | 13.6248 | 5 / 1 / 6 |
| Feature fraction 0.8 | 0.9036 ± 0.0036 (0.8988–0.9077) | 1.3107 | 14.3124 | 13.8251 | 6 / 0 / 6 |
| Depth 8 / leaf 4 | 0.8935 ± 0.0105 (0.8810–0.9107) | 1.2981 | 14.0194 | 13.6703 | 5 / 0 / 7 |
| 400 trees / features 0.8 | 0.8982 ± 0.0039 (0.8929–0.9048) | 1.3063 | 14.2328 | 13.7432 | 6 / 0 / 6 |

Leaf size 4 had the best aggregate metrics, but its paired MAE improvement
over control was modest (0.0101), and it won only 5 of 12 origins, tied 1,
and lost 6. The 12-origin median paired change was a 0.0036 increase in MAE.
Across the five seeds it improved MAE in three runs and tied in two. Its
paired seed-average MAE was better on SKU-1001 / Mumbai (-0.0548) and
SKU-1002 / Bengaluru (-0.0286), but worse on SKU-1003 / Hyderabad (+0.0119)
and SKU-1004 / Chennai (+0.0310) versus control.

| Horizon day | Leaf-size-4 MAE change vs control |
| ---: | ---: |
| 1 | +0.0333 |
| 2 | -0.0542 |
| 3 | -0.1083 |
| 4 | +0.0875 |
| 5 | -0.0583 |
| 6 | +0.0333 |
| 7 | -0.0042 |

Negative differences favor leaf size 4. It does not improve every horizon.
The 400-tree configuration also lowered aggregate MAE, but doubled approximate
serialized size and increased mean fit time per origin from 0.0790 seconds
for control to 0.1429 seconds. Leaf size 4 averaged 0.0772 seconds per origin
and about 3.4 MiB of in-memory pickle size versus 6.8 MiB for control; no
candidate artifacts were written. These single-machine timings and pickle
sizes are environment-dependent.

**Recommendation:** retain the existing Extra Trees control for future
experiments. Leaf size 4 is a candidate for further validation, but its
mixed origin, product, and horizon results do not demonstrate a consistent
improvement on this small simulated dataset. This result does not change or
replace the production Random Forest. Real demand data and a larger set of
origins are required before drawing operational conclusions.
