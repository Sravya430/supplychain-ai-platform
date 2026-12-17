from functools import partial

from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
)


EXTRA_TREES_PARAMS = {
    "n_estimators": 200,
    "max_depth": 12,
    "min_samples_leaf": 2,
    "max_features": 1.0,
    "random_state": 42,
    "n_jobs": -1,
}

GRADIENT_BOOSTING_PARAMS = {
    "n_estimators": 100,
    "learning_rate": 0.05,
    "max_depth": 2,
    "min_samples_leaf": 2,
    "loss": "squared_error",
    "random_state": 42,
}

HIST_GRADIENT_BOOSTING_PARAMS = {
    "max_iter": 100,
    "learning_rate": 0.05,
    "max_leaf_nodes": 15,
    "min_samples_leaf": 10,
    "l2_regularization": 1.0,
    "early_stopping": False,
    "random_state": 42,
}

EXPERIMENTAL_MODEL_CONFIGS = {
    "extra_trees": {
        "estimator": "ExtraTreesRegressor",
        "parameters": EXTRA_TREES_PARAMS,
        "random_seed": 42,
    },
    "gradient_boosting": {
        "estimator": "GradientBoostingRegressor",
        "parameters": GRADIENT_BOOSTING_PARAMS,
        "random_seed": 42,
    },
    "hist_gradient_boosting": {
        "estimator": "HistGradientBoostingRegressor",
        "parameters": HIST_GRADIENT_BOOSTING_PARAMS,
        "random_seed": 42,
    },
}


def build_extra_trees(random_seed=42, parameters=None):
    estimator_parameters = {
        **EXTRA_TREES_PARAMS,
        **(parameters or {}),
        "random_state": random_seed,
    }
    return ExtraTreesRegressor(**estimator_parameters)


def build_gradient_boosting(random_seed=42):
    parameters = {**GRADIENT_BOOSTING_PARAMS, "random_state": random_seed}
    return GradientBoostingRegressor(**parameters)


def build_hist_gradient_boosting(random_seed=42):
    parameters = {
        **HIST_GRADIENT_BOOSTING_PARAMS,
        "random_state": random_seed,
    }
    return HistGradientBoostingRegressor(**parameters)


EXPERIMENTAL_MODEL_FACTORIES = {
    "extra_trees": build_extra_trees,
    "gradient_boosting": build_gradient_boosting,
    "hist_gradient_boosting": build_hist_gradient_boosting,
}


def experimental_model_factories_for_seed(random_seed):
    return {
        "extra_trees": partial(build_extra_trees, random_seed=random_seed),
        "gradient_boosting": partial(
            build_gradient_boosting,
            random_seed=random_seed,
        ),
    }
