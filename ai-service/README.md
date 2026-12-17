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
names to `app/artifacts/demand_forecast.joblib`. Its holdout predicts one day
at a time using observed prior demand; the rolling-origin evaluation below is
the measure of recursive seven-day inference.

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

The frontend DEMO mode calls the simulated endpoint directly. LIVE mode calls
Spring Boot, which explicitly requests `source=actual`; a failed actual
forecast is surfaced to the user and is never replaced with a demo forecast.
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
