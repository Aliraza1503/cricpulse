"""
Train a Win-Probability ML model (Logistic Regression + Decision Tree comparison)
on realistic synthetic T20 cricket ball-by-ball trajectories.
Saves the calibrated model pipeline and feature metadata to model.pkl.
"""

from __future__ import annotations

import os
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

FEATURE_COLUMNS = [
    "innings",
    "runs_scored",
    "wickets_lost",
    "balls_bowled",
    "target",
    "runs_last_12_balls",
    "wickets_last_12_balls",
    "crr",
    "rrr",
    "run_rate_diff",
]

MODEL_PATH = Path(__file__).parent / "model.pkl"


def _simulate_t20_innings(
    rng: np.random.Generator,
    innings: int,
    team_strength: float,
    target: int = 0,
) -> tuple[list[dict], int]:
    """Simulate a single 20-over T20 innings ball by ball."""
    runs = 0
    wickets = 0
    recent_runs: list[int] = []
    recent_wickets: list[int] = []
    states: list[dict] = []

    for ball in range(1, 121):
        over = (ball - 1) // 6
        if wickets >= 10:
            break

        # Phase-based scoring & wicket probabilities
        if over < 6:  # Powerplay
            base_probs = np.array([0.34, 0.32, 0.08, 0.01, 0.16, 0.05, 0.04])
        elif over < 15:  # Middle overs
            base_probs = np.array([0.36, 0.39, 0.08, 0.01, 0.08, 0.04, 0.04])
        else:  # Death overs
            base_probs = np.array([0.26, 0.30, 0.10, 0.01, 0.14, 0.11, 0.08])

        # Adjust for wickets lost & chase pressure
        wicket_factor = max(0.45, 1.0 - wickets * 0.07)
        aggression = team_strength * wicket_factor

        if innings == 2 and target > 0:
            balls_rem = 121 - ball
            runs_rem = max(0, target - runs)
            req_rr = (runs_rem * 6.0) / balls_rem
            if req_rr > 10.5:
                # Chasing team attacks more -> higher boundary & higher wicket risk
                base_probs[4] *= 1.25
                base_probs[5] *= 1.45
                base_probs[6] *= 1.45
                base_probs[0] *= 0.80
        else:
            base_probs[4] *= aggression
            base_probs[5] *= aggression

        probs = base_probs / base_probs.sum()
        outcomes = [0, 1, 2, 3, 4, 6, -1]  # -1 represents wicket
        outcome = int(rng.choice(outcomes, p=probs))

        is_wicket = 1 if outcome == -1 else 0
        ball_runs = 0 if is_wicket else outcome
        runs += ball_runs
        wickets += is_wicket

        recent_runs.append(ball_runs)
        recent_wickets.append(is_wicket)
        if len(recent_runs) > 12:
            recent_runs.pop(0)
            recent_wickets.pop(0)

        crr = (runs * 6.0) / ball
        if innings == 2 and target > 0:
            balls_rem = 120 - ball
            if balls_rem > 0:
                rrr = max(0.0, ((target - runs) * 6.0) / balls_rem)
            else:
                rrr = 36.0 if runs < target else 0.0
            run_rate_diff = crr - rrr
        else:
            # In 1st innings, compare against dynamic T20 par run rate (~8.25)
            rrr = 8.25
            run_rate_diff = crr - rrr

        states.append(
            {
                "innings": innings,
                "runs_scored": runs,
                "wickets_lost": wickets,
                "balls_bowled": ball,
                "target": target,
                "runs_last_12_balls": sum(recent_runs),
                "wickets_last_12_balls": sum(recent_wickets),
                "crr": round(crr, 3),
                "rrr": round(min(rrr, 36.0), 3),
                "run_rate_diff": round(max(-25.0, min(25.0, run_rate_diff)), 3),
            }
        )

        if innings == 2 and target > 0 and runs >= target:
            break

    return states, runs


def generate_synthetic_t20_dataset(
    n_matches: int = 1600, seed: int = 42
) -> pd.DataFrame:
    """Generate a balanced synthetic T20 ball-by-ball dataset."""
    rng = np.random.default_rng(seed)
    rows: list[dict] = []

    for _ in range(n_matches):
        strength_a = float(rng.uniform(0.85, 1.18))
        strength_b = float(rng.uniform(0.85, 1.18))

        inn1_states, score_a = _simulate_t20_innings(rng, innings=1, team_strength=strength_a)
        target = score_a + 1
        inn2_states, score_b = _simulate_t20_innings(
            rng, innings=2, team_strength=strength_b, target=target
        )

        if score_a > score_b:
            batting_won_1 = 1
            batting_won_2 = 0
        elif score_b >= target:
            batting_won_1 = 0
            batting_won_2 = 1
        else:
            # Tie resolved randomly (Super Over)
            winner = int(rng.integers(0, 2))
            batting_won_1 = winner
            batting_won_2 = 1 - winner

        # Sample balls to keep dataset fast & balanced
        for st in inn1_states[::2]:
            st["batting_team_win"] = batting_won_1
            rows.append(st)
        for st in inn2_states[::2]:
            st["batting_team_win"] = batting_won_2
            rows.append(st)

    return pd.DataFrame(rows)


def train_and_save_model(output_path: Path = MODEL_PATH) -> dict:
    """Train Logistic Regression (primary) and Decision Tree (benchmark), save model.pkl."""
    df = generate_synthetic_t20_dataset(n_matches=1600, seed=42)
    X = df[FEATURE_COLUMNS]
    y = df["batting_team_win"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    lr_pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(C=1.2, max_iter=500, random_state=42)),
        ]
    )
    lr_pipeline.fit(X_train, y_train)

    dt_clf = DecisionTreeClassifier(max_depth=7, min_samples_leaf=40, random_state=42)
    dt_clf.fit(X_train, y_train)

    lr_probs = lr_pipeline.predict_proba(X_test)[:, 1]
    dt_probs = dt_clf.predict_proba(X_test)[:, 1]

    lr_metrics = {
        "accuracy": round(float(accuracy_score(y_test, lr_probs >= 0.5)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, lr_probs)), 4),
        "brier": round(float(brier_score_loss(y_test, lr_probs)), 4),
    }
    dt_metrics = {
        "accuracy": round(float(accuracy_score(y_test, dt_probs >= 0.5)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, dt_probs)), 4),
        "brier": round(float(brier_score_loss(y_test, dt_probs)), 4),
    }

    artifact = {
        "pipeline": lr_pipeline,
        "tree_model": dt_clf,
        "feature_columns": FEATURE_COLUMNS,
        "metrics": {
            "logistic_regression": lr_metrics,
            "decision_tree": dt_metrics,
        },
        "training_rows": int(len(df)),
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, output_path)
    return artifact


if __name__ == "__main__":
    result = train_and_save_model()
    print(f"Saved model to {MODEL_PATH} ({result['training_rows']} rows)")
    print("Metrics:", result["metrics"])
