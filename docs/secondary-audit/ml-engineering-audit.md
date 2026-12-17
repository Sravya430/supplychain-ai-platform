# Nitisara ML Engineering Audit

## 1. Production implementation

The production model is a `RandomForestRegressor` in [demand_forecasting.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/demand_forecasting.py:14). It uses 200 estimators, maximum depth 12, minimum leaf size 2, and random seed 42. Training explicitly requires `SIMULATED` provenance.

Features are lag 1, lag 7, lag 14, rolling means 7/14, weekday, and month. They are ordered in [demand_features.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/demand_features.py:12).

## 2. Data and leakage review

The feature builder validates missing required values, dates, duplicate keys, negative and non-finite demand, then creates each feature per SKU/warehouse after sorting by date.

- Rolling means shift before aggregating, avoiding current-target inclusion.
- Lags use prior observations only.
- Recursive serving appends each rounded forecast before predicting the next day.
- Rolling-origin evaluation restricts training history to rows at or before each origin.

No direct target leakage was found in the reviewed implementation.

## 3. Evaluation methodology

The historical training pipeline reserves a final 30-day test period by date. The rolling-origin evaluator is stronger: it uses expanding weekly origins, 90-day minimum history, 7-day recursive horizons, and shared baselines.

Limitations:

- Synthetic data is deterministic and contains no real stockouts, censoring, promotions, holidays, or external demand drivers.
- The dataset has only four SKU/warehouse series and 12 origins.
- No confidence intervals or significance tests are reported.
- A single last-30-day split cannot establish generalization or model stability.
- MAPE excludes zero actuals; WAPE and MAE remain useful but do not solve the small-sample limitation.
- No forecast intervals or calibration/coverage metric are provided.

## 4. Model and experiment comparisons

[experimental_models.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/experimental_models.py:1) adds Extra Trees, Gradient Boosting, and HistGradientBoosting under common evaluation windows.

[robustness.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/robustness.py:1) provides population-seed summaries. [tune_extra_trees.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/scripts/tune_extra_trees.py:31) bounds the search to predefined configurations and preserves benchmark and serving artifact checks.

These experiments are fair screening studies, not evidence of production superiority. They do not remove the synthetic-data and sample-size limitations.

## 5. Serving and serialization

[forecast_service.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/forecast_service.py:28) validates the artifact dictionary, feature schema, estimator class, feature count, feature names, approved configuration, and exact runtime package versions.

Risks:

- The joblib/pickle format is executable serialized Python and must come from a trusted source.
- No checksum, signature, model registry, model-run ID, or immutable release manifest is present.
- Legacy artifacts have weaker provenance than metadata-bearing artifacts.
- The production artifact is absent on this machine and not tracked by Git.

## 6. ML improvement roadmap

1. Acquire governed, source-verified actual demand and missing/stockout policies.
2. Use purge gaps or rolling-origin backtests with a predeclared embargo period.
3. Add SKU/warehouse identity or hierarchical/grouped models.
4. Include external calendars, promotions, stockouts, lead time, and censored-demand evidence.
5. Add residual, calibration, coverage, and confidence interval metrics.
6. Predeclare approval thresholds and require an independent holdout.
7. Add model registry metadata, signed/checksummed artifacts, lineage, run IDs, and rollback.
