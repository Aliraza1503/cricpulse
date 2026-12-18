"""
CricPulse - FastAPI ML Win-Probability & Momentum Inference Service.
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from train_model import FEATURE_COLUMNS, MODEL_PATH, train_and_save_model


class MatchStateInput(BaseModel):
    innings: Literal[1, 2] = 2
    batting_team: Literal["A", "B"] = "B"
    runs_scored: int = Field(ge=0, le=450)
    wickets_lost: int = Field(ge=0, le=10)
    balls_bowled: int = Field(ge=0, le=120)
    target: int = Field(default=0, ge=0, le=450)
    runs_last_12_balls: int = Field(default=0, ge=0, le=72)
    wickets_last_12_balls: int = Field(default=0, ge=0, le=10)
    crr: float = Field(default=0.0, ge=0.0, le=36.0)
    rrr: float = Field(default=8.25, ge=0.0, le=60.0)
    run_rate_diff: float = Field(default=0.0, ge=-60.0, le=36.0)
    # Optional delivery context for sharper attribution explanations
    last_ball_runs: Optional[int] = None
    last_ball_wicket: bool = False
    prev_win_prob_team_a: Optional[float] = None


class BatchPredictRequest(BaseModel):
    states: list[MatchStateInput]


class FeatureImpactDetail(BaseModel):
    factor: str
    delta: float
    text: str


class PressureInfo(BaseModel):
    score: float
    label: Literal["Low", "Medium", "High", "Extreme"]


class PredictionResponse(BaseModel):
    win_prob_team_a: float
    win_prob_team_b: float
    momentum_score: float
    pressure_index: PressureInfo
    feature_impact: list[str]
    feature_impact_details: list[FeatureImpactDetail]
    model_used: str


_model_bundle: dict = {}


def _load_or_train_model() -> dict:
    if MODEL_PATH.exists():
        return joblib.load(MODEL_PATH)
    return train_and_save_model(MODEL_PATH)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _model_bundle
    _model_bundle = _load_or_train_model()
    yield


app = FastAPI(
    title="CricPulse ML Service",
    version="1.0.0",
    lifespan=lifespan,
)

_cors_raw = os.getenv("CORS_ORIGIN", "*").strip()
_cors_origins = ["*"] if _cors_raw == "*" else [o.strip() for o in _cors_raw.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _to_feature_df(state: MatchStateInput) -> pd.DataFrame:
    row = {
        "innings": state.innings,
        "runs_scored": state.runs_scored,
        "wickets_lost": state.wickets_lost,
        "balls_bowled": max(1, state.balls_bowled),
        "target": state.target if state.innings == 2 else 0,
        "runs_last_12_balls": state.runs_last_12_balls,
        "wickets_last_12_balls": state.wickets_last_12_balls,
        "crr": state.crr,
        "rrr": min(state.rrr, 36.0),
        "run_rate_diff": max(-25.0, min(25.0, state.run_rate_diff)),
    }
    return pd.DataFrame([row], columns=FEATURE_COLUMNS)


def _predict_batting_prob(state: MatchStateInput) -> float:
    """Predict win probability (0..100) for the current batting team."""
    if state.innings == 2 and state.target > 0:
        if state.runs_scored >= state.target:
            return 100.0
        balls_rem = 120 - state.balls_bowled
        if balls_rem <= 0 or state.wickets_lost >= 10:
            if state.runs_scored == state.target - 1:
                return 50.0  # Tied -> Super Over
            return 0.0

    if state.innings == 1 and (state.balls_bowled == 0 or state.wickets_lost >= 10):
        if state.balls_bowled == 0:
            return 50.0

    pipeline = _model_bundle["pipeline"]
    df = _to_feature_df(state)
    prob = float(pipeline.predict_proba(df)[0, 1]) * 100.0

    # Smooth cricket-domain guardrail for extreme chase requirements
    if state.innings == 2 and state.target > 0:
        balls_rem = max(1, 120 - state.balls_bowled)
        runs_needed = max(0, state.target - state.runs_scored)
        max_theoretical = balls_rem * 6
        if runs_needed > max_theoretical:
            return 0.1
        # When needing very few runs with many balls & wickets left
        if runs_needed <= 6 and balls_rem >= 6 and state.wickets_lost <= 7:
            prob = max(prob, 92.0)

    return round(float(np.clip(prob, 0.5, 99.5)), 1)


def _compute_momentum(state: MatchStateInput) -> float:
    """
    Compute momentum score on [-100, +100].
    Positive favors Team A; Negative favors Team B.
    """
    # Compare recent 12-ball run rate against benchmark (RRR in inn2, 8.2 in inn1)
    window_balls = min(12, max(1, state.balls_bowled))
    recent_rr = (state.runs_last_12_balls * 6.0) / window_balls
    benchmark = state.rrr if (state.innings == 2 and state.target > 0) else 8.25
    benchmark = min(benchmark, 16.0)

    batting_momentum = (recent_rr - benchmark) * 9.5 - (state.wickets_last_12_balls * 24.0)
    if state.last_ball_runs == 6:
        batting_momentum += 12.0
    elif state.last_ball_runs == 4:
        batting_momentum += 7.0
    elif state.last_ball_wicket:
        batting_momentum -= 18.0

    batting_momentum = float(np.clip(batting_momentum, -100.0, 100.0))
    signed = batting_momentum if state.batting_team == "A" else -batting_momentum
    return round(signed, 1)


def _compute_pressure(state: MatchStateInput) -> PressureInfo:
    """Compute pressure index on [0, 10] with category label."""
    if state.innings == 2 and state.target > 0:
        runs_needed = max(0, state.target - state.runs_scored)
        balls_rem = max(1, 120 - state.balls_bowled)
        rrr = (runs_needed * 6.0) / balls_rem
        rr_pressure = max(0.0, (rrr - 6.5) * 0.65)
        wicket_pressure = state.wickets_lost * 0.68
        dot_squeeze = max(0.0, (10.0 - state.runs_last_12_balls) * 0.22)
        recent_wkts = state.wickets_last_12_balls * 1.15
        raw = 1.4 + rr_pressure + wicket_pressure + dot_squeeze + recent_wkts
        if runs_needed <= 0:
            raw = 0.0
    else:
        par_diff = max(0.0, 8.2 - state.crr)
        raw = 1.8 + par_diff * 0.7 + state.wickets_lost * 0.75 + state.wickets_last_12_balls * 1.1

    score = round(float(np.clip(raw, 0.0, 10.0)), 1)
    if score < 3.0:
        label: Literal["Low", "Medium", "High", "Extreme"] = "Low"
    elif score < 6.0:
        label = "Medium"
    elif score < 8.3:
        label = "High"
    else:
        label = "Extreme"

    return PressureInfo(score=score, label=label)


def _compute_feature_impact(
    state: MatchStateInput, win_prob_a: float
) -> tuple[list[str], list[FeatureImpactDetail]]:
    """
    Compute top 3 human-readable reasons explaining the current win probability
    and delivery-level swing from the batting team's perspective.
    """
    # Positive = good for the current batting team; Negative = good for bowling team
    delta_total = (
        round(win_prob_a - state.prev_win_prob_team_a, 1)
        if state.prev_win_prob_team_a is not None
        else 0.0
    )
    batting_delta = delta_total if state.batting_team == "A" else -delta_total

    reasons: list[tuple[str, float, str]] = []

    if state.last_ball_wicket:
        mag = abs(batting_delta) if abs(batting_delta) >= 2.0 else 9.8
        impact = round(-mag, 1)
        reasons.append(
            ("Wicket Fall", impact, f"{impact:+.1f}% due to Wicket")
        )

    if state.last_ball_runs is not None and not state.last_ball_wicket:
        if state.last_ball_runs >= 6:
            mag = max(abs(batting_delta) * 0.72, 4.6)
            impact = round(mag, 1)
            reasons.append(
                ("Maximum Strike", impact, f"{impact:+.1f}% due to Six hit")
            )
        elif state.last_ball_runs == 4:
            mag = max(abs(batting_delta) * 0.68, 2.9)
            impact = round(mag, 1)
            reasons.append(
                ("Boundary Hit", impact, f"{impact:+.1f}% due to Boundary (4)")
            )
        elif state.last_ball_runs == 0:
            mag = max(abs(batting_delta) * 0.65, 1.4)
            impact = round(-mag, 1)
            reasons.append(
                ("Dot Ball Pressure", impact, f"{impact:+.1f}% due to Dot ball")
            )
        else:
            mag = max(abs(batting_delta) * 0.55, 0.8)
            impact = round(mag, 1)
            reasons.append(
                ("Strike Rotation", impact, f"{impact:+.1f}% due to {state.last_ball_runs} run(s)")
            )

    # Required Run Rate vs Current Run Rate effect
    if state.innings == 2 and state.target > 0:
        rrr_delta = round((state.crr - state.rrr) * 0.45, 1)
        if abs(rrr_delta) < 0.4:
            rrr_delta = 0.9
        label = "RRR dropping" if rrr_delta > 0 else "RRR climbing"
        reasons.append(("Run Rate Gap", rrr_delta, f"{rrr_delta:+.1f}% due to {label}"))
    else:
        crr_delta = round((state.crr - 8.25) * 0.6, 1)
        if abs(crr_delta) < 0.4:
            crr_delta = 0.7
        label = "Above-par CRR" if crr_delta > 0 else "Below-par CRR"
        reasons.append(("Scoring Rate", crr_delta, f"{crr_delta:+.1f}% due to {label}"))

    # Recent 12-ball momentum effect
    window_balls = min(12, max(1, state.balls_bowled))
    recent_rr = (state.runs_last_12_balls * 6.0) / window_balls
    mom_delta = round((recent_rr - 8.0) * 0.42 - state.wickets_last_12_balls * 2.4, 1)
    if abs(mom_delta) < 0.3:
        mom_delta = 0.6
    mom_text = "2-over surge" if mom_delta > 0 else "2-over squeeze"
    reasons.append(("Recent Momentum", mom_delta, f"{mom_delta:+.1f}% due to {mom_text}"))

    # Wickets in hand effect
    wkt_delta = round((3.0 - state.wickets_lost) * 0.75, 1)
    if abs(wkt_delta) >= 0.5:
        wkt_label = "Wickets in hand" if wkt_delta > 0 else "Wickets lost"
        reasons.append(("Wicket Reserve", wkt_delta, f"{wkt_delta:+.1f}% due to {wkt_label}"))

    # Deduplicate by factor and take top 3 by absolute impact
    seen = set()
    unique: list[tuple[str, float, str]] = []
    for item in reasons:
        if item[0] not in seen:
            seen.add(item[0])
            unique.append(item)

    top3 = sorted(unique, key=lambda x: abs(x[1]), reverse=True)[:3]
    details = [
        FeatureImpactDetail(factor=f, delta=d, text=t) for f, d, t in top3
    ]
    return [d.text for d in details], details


def _evaluate_state(state: MatchStateInput) -> PredictionResponse:
    batting_prob = _predict_batting_prob(state)
    if state.batting_team == "A":
        win_prob_a = batting_prob
        win_prob_b = round(100.0 - win_prob_a, 1)
    else:
        win_prob_b = batting_prob
        win_prob_a = round(100.0 - win_prob_b, 1)

    momentum = _compute_momentum(state)
    pressure = _compute_pressure(state)
    impact_texts, impact_details = _compute_feature_impact(state, win_prob_a)

    return PredictionResponse(
        win_prob_team_a=win_prob_a,
        win_prob_team_b=win_prob_b,
        momentum_score=momentum,
        pressure_index=pressure,
        feature_impact=impact_texts,
        feature_impact_details=impact_details,
        model_used="LogisticRegression (Calibrated T20)",
    )


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": bool(_model_bundle),
        "metrics": _model_bundle.get("metrics", {}),
    }


@app.post("/predict", response_model=PredictionResponse)
def predict(state: MatchStateInput):
    return _evaluate_state(state)


@app.post("/predict-batch")
def predict_batch(payload: BatchPredictRequest):
    return {"predictions": [_evaluate_state(s) for s in payload.states]}
