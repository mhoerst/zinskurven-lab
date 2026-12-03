"""Gemeinsame Hilfsfunktionen für die Zinskurven-Lab-Notebooks (nur öffentliche EZB-Daten).

Alle Zinsen in % p.a. (stetige Verzinsung, wie in der EZB-Datenreihe), Laufzeiten in Jahren.
"""
from __future__ import annotations
import json, os
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.optimize import least_squares

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
TENORS = ["3M", "6M", "1Y", "2Y", "3Y", "5Y", "7Y", "10Y", "15Y", "20Y", "30Y"]
TENOR_YEARS = np.array([0.25, 0.5, 1, 2, 3, 5, 7, 10, 15, 20, 30], dtype=float)
PARAMS = ["BETA0", "BETA1", "BETA2", "BETA3", "TAU1", "TAU2"]
ECB_BASE = "https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM."


def load_monthly() -> pd.DataFrame:
    """Monatsend-Kurven (Notebook 1 erzeugt data/ecb_yc_monthly.csv)."""
    f = DATA / "ecb_yc_monthly.csv"
    if not f.exists():
        raise FileNotFoundError("Bitte zuerst Notebook 01 ausführen (erzeugt data/ecb_yc_monthly.csv).")
    return pd.read_csv(f, index_col=0, parse_dates=True)


# ---------- Kurvenmodelle ----------
def ns_loadings(t, tau):
    t = np.asarray(t, float); x = t / tau
    l1 = (1 - np.exp(-x)) / x
    return np.column_stack([np.ones_like(t), l1, l1 - np.exp(-x)])


def nelson_siegel(t, b0, b1, b2, tau):
    return ns_loadings(t, tau) @ np.array([b0, b1, b2])


def svensson(t, b0, b1, b2, b3, tau1, tau2):
    t = np.asarray(t, float); x1, x2 = t / tau1, t / tau2
    l1 = (1 - np.exp(-x1)) / x1
    return b0 + b1 * l1 + b2 * (l1 - np.exp(-x1)) + b3 * ((1 - np.exp(-x2)) / x2 - np.exp(-x2))


def fit_ns(t, y, tau_grid=np.linspace(0.3, 10, 98)):
    """NS-Fit: für jedes tau lineare KQ für (b0,b1,b2); bestes tau gewinnt."""
    best = None
    for tau in tau_grid:
        X = ns_loadings(t, tau)
        b, *_ = np.linalg.lstsq(X, y, rcond=None)
        sse = float(((X @ b - y) ** 2).sum())
        if best is None or sse < best[0]:
            best = (sse, tau, b)
    sse, tau, b = best
    return dict(b0=b[0], b1=b[1], b2=b[2], tau=tau, rmse=np.sqrt(sse / len(y)))


def fit_svensson(t, y, start=None):
    """Svensson-Fit mit nichtlinearer KQ (Mehrfachstart wegen vieler lokaler Minima)."""
    t = np.asarray(t, float); y = np.asarray(y, float)
    ns = fit_ns(t, y)
    starts = [[ns["b0"], ns["b1"], ns["b2"], 0.0, ns["tau"], 2 * ns["tau"]],
              [y[-1], y[0] - y[-1], 1.0, -1.0, 1.5, 8.0],
              [y[-1], y[0] - y[-1], -1.0, 1.0, 3.0, 12.0]]
    if start is not None:
        starts.insert(0, list(start))
    lo = [-5, -20, -30, -30, 0.2, 0.5]; hi = [20, 20, 30, 30, 15, 40]
    best = None
    for s0 in starts:
        s0 = np.clip(s0, np.array(lo) + 1e-6, np.array(hi) - 1e-6)
        r = least_squares(lambda p: svensson(t, *p) - y, s0, bounds=(lo, hi))
        if best is None or r.cost < best.cost:
            best = r
    p = best.x
    return dict(zip(["b0", "b1", "b2", "b3", "tau1", "tau2"], p), rmse=float(np.sqrt(2 * best.cost / len(y))))


# ---------- Zinsrisiko-Hilfen ----------
def zero_to_df(t, r_pct):
    """Diskontfaktor aus stetiger Spotrate in %."""
    return np.exp(-np.asarray(r_pct) / 100.0 * np.asarray(t))


# ---------- Prognosetests ----------
def dm_test(e1, e2, h=1, power=2):
    """Diebold-Mariano-Test (Harvey-Leybourne-Newbold-Korrektur). H0: gleiche Prognosegüte.
    e1, e2: Prognosefehler zweier Modelle. Rückgabe: (DM-Statistik, p-Wert zweiseitig).
    Negative Statistik => Modell 1 ist besser (kleinerer Verlust)."""
    from scipy import stats
    d = np.abs(np.asarray(e1)) ** power - np.abs(np.asarray(e2)) ** power
    T = len(d); dbar = d.mean()
    gamma0 = np.var(d, ddof=0)
    s = gamma0
    for k in range(1, h):
        gk = np.mean((d[k:] - dbar) * (d[:-k] - dbar))
        s += 2 * gk
    var = max(s, 1e-12) / T
    dm = dbar / np.sqrt(var)
    hln = np.sqrt((T + 1 - 2 * h + h * (h - 1) / T) / T)
    dm_c = dm * hln
    p = 2 * (1 - stats.t.cdf(abs(dm_c), df=T - 1))
    return float(dm_c), float(p)


# ---------- BCBS-IRRBB-Schocks ----------
BCBS_EUR = dict(parallel=200.0, short=250.0, long=100.0)  # bp, BCBS d368 Tabelle für EUR


def bcbs_shocks(t, p=BCBS_EUR):
    """Die sechs aufsichtlichen Zinsschocks (bp) als Funktion der Laufzeit t (Jahre)."""
    t = np.asarray(t, float)
    par = np.full_like(t, p["parallel"])
    short = p["short"] * np.exp(-t / 4.0)
    long_ = p["long"] * (1 - np.exp(-t / 4.0))
    return {
        "Parallel hoch": par,
        "Parallel runter": -par,
        "Steepener": -0.65 * short + 0.90 * long_,
        "Flattener": 0.80 * short - 0.60 * long_,
        "Short rates hoch": short,
        "Short rates runter": -short,
    }


def rate_floor(t, floor0=-1.5, slope=0.05):
    """Untergrenze für Zinsen nach Schock (%), -1,5 % bei t=0, +5 bp pro Jahr bis 0 % bei 30 J. (vereinfacht BCBS)."""
    return np.minimum(floor0 + slope * np.asarray(t, float), 0.0)
