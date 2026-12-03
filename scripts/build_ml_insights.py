"""
Build advanced analytics, AI/ML and data engineering JSON for the web dashboard.

Reads data/raw CSVs plus pipeline artifacts (dbt manifest/run results, pipeline log,
validation report), so it runs without PostgreSQL. KPI definitions mirror the dbt
models and are reconciled against web/public/data/dashboard.json.

Usage:
    python scripts/build_ml_insights.py
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.ensemble import RandomForestClassifier
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    roc_auc_score,
    roc_curve,
    silhouette_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from xgboost import XGBClassifier

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "web" / "public" / "data"
SEED = 42


# --------------------------------------------------------------------------- utils
def clean(obj):
    """Make numpy / pandas values JSON safe and round floats."""
    if isinstance(obj, dict):
        return {str(k): clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    if isinstance(obj, (np.integer, int)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        return None if not np.isfinite(obj) else round(float(obj), 4)
    if isinstance(obj, pd.Timestamp):
        return obj.isoformat()
    return obj


def records(df: pd.DataFrame) -> list[dict]:
    return clean(df.to_dict(orient="records"))


def write(name: str, data: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.json"
    path.write_text(json.dumps(clean(data), separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(f"  wrote {path.relative_to(ROOT)} ({path.stat().st_size / 1024:.0f} KB)")


# --------------------------------------------------------------------------- load
def load() -> dict[str, pd.DataFrame]:
    dates = {
        "orders": ["order_date"],
        "returns": ["return_date"],
        "payments": ["payment_date"],
        "shipments": ["shipment_date", "delivery_date", "promised_delivery_date"],
    }
    names = [
        "locations", "categories", "sellers", "customers", "products",
        "orders", "order_items", "payments", "shipments", "returns",
    ]
    return {n: pd.read_csv(RAW / f"{n}.csv", parse_dates=dates.get(n, False)) for n in names}


def build_order_fact(d: dict[str, pd.DataFrame]) -> tuple[pd.DataFrame, pd.DataFrame]:
    items = d["order_items"].copy()
    items["gross"] = items["quantity"] * items["unit_price"]
    items["net_line"] = items["gross"] - items["discount_amount"]
    prod = d["products"][["product_id", "category_id", "cost_price"]].merge(
        d["categories"][["category_id", "category_name"]], on="category_id"
    )
    items = items.merge(prod, on="product_id", how="left")
    refunds = d["returns"].groupby("order_item_id")["refund_amount"].sum()
    items["refund"] = items["order_item_id"].map(refunds).fillna(0)
    items["cogs"] = items["quantity"] * items["cost_price"]

    agg = items.groupby("order_id").agg(
        gross_revenue=("gross", "sum"),
        net_item=("net_line", "sum"),
        item_discount=("discount_amount", "sum"),
        refund_amount=("refund", "sum"),
        item_count=("order_item_id", "size"),
        units=("quantity", "sum"),
    )
    o = d["orders"].drop(columns=["discount_amount"]).merge(agg, on="order_id", how="left")
    o["net_revenue"] = o["net_item"] - o["refund_amount"]
    returned_ids = set(d["returns"]["order_id"])
    o["is_cancelled"] = (o["order_status"] == "Cancelled").astype(int)
    o["is_returned"] = ((o["order_status"] == "Returned") | o["order_id"].isin(returned_ids)).astype(int)
    o["year"] = o["order_date"].dt.year
    o["month"] = o["order_date"].dt.to_period("M").astype(str)

    pay = d["payments"][["order_id", "payment_method", "payment_status"]]
    o = o.merge(pay, on="order_id", how="left")
    o = o.merge(d["locations"][["location_id", "city", "province", "latitude", "longitude"]], on="location_id", how="left")

    s = d["shipments"][["order_id", "carrier", "shipment_date", "delivery_date", "promised_delivery_date"]]
    o = o.merge(s, on="order_id", how="left")
    delivered = o["delivery_date"].notna()
    o["delivery_days"] = (o["delivery_date"] - o["order_date"]).dt.total_seconds() / 86400
    o["on_time"] = np.where(
        delivered, (o["delivery_date"].dt.normalize() <= o["promised_delivery_date"]).astype(float), np.nan
    )
    return o, items


# --------------------------------------------------------------------------- analytics
def slice_metrics(o: pd.DataFrame, items: pd.DataFrame) -> dict:
    kpis = {
        "total_orders": len(o),
        "total_customers": o["customer_id"].nunique(),
        "gross_revenue": o["gross_revenue"].sum(),
        "net_revenue": o["net_revenue"].sum(),
        "aov": o["total_amount"].mean(),
        "cancellation_rate": o["is_cancelled"].mean(),
        "return_rate": o["is_returned"].mean(),
        "on_time_rate": o["on_time"].mean(),
        "refund_amount": o["refund_amount"].sum(),
        "units": o["units"].sum(),
    }

    it = items[items["order_id"].isin(o["order_id"])]
    cat = it.groupby("category_name").agg(
        revenue=("gross", "sum"), net=("net_line", "sum"), cogs=("cogs", "sum"),
        refund=("refund", "sum"), units=("quantity", "sum"),
    )
    cat["margin"] = cat["net"] - cat["refund"] - cat["cogs"]
    cat["margin_pct"] = cat["margin"] / (cat["net"] - cat["refund"])
    cat = cat.sort_values("revenue", ascending=False).reset_index()

    prov = o.groupby("province").agg(revenue=("net_revenue", "sum"), orders=("order_id", "size")).reset_index()
    cities = o.groupby(["city", "province", "latitude", "longitude"]).agg(
        revenue=("net_revenue", "sum"), orders=("order_id", "size"), return_rate=("is_returned", "mean"),
        on_time_rate=("on_time", "mean"), delivery_days=("delivery_days", "mean"),
    ).reset_index()
    status = o["order_status"].value_counts().rename_axis("status").reset_index(name="orders")
    pay = o.groupby("payment_method").agg(
        transactions=("order_id", "size"),
        success_rate=("payment_status", lambda x: (x == "Paid").mean()),
        amount=("total_amount", "sum"),
    ).sort_values("transactions", ascending=False).reset_index()

    return {
        "kpis": kpis,
        "categories": records(cat[["category_name", "revenue", "units", "margin", "margin_pct"]]),
        "provinces": records(prov.sort_values("revenue", ascending=False)),
        "cities": records(cities.sort_values("revenue", ascending=False)),
        "status": records(status),
        "payments": records(pay),
    }


def build_analytics(d, o, items) -> dict:
    slices = {"all": slice_metrics(o, items)}
    for y in sorted(o["year"].unique()):
        slices[str(y)] = slice_metrics(o[o["year"] == y], items)

    monthly = o.groupby("month").agg(
        gross=("gross_revenue", "sum"), net=("net_revenue", "sum"), refunds=("refund_amount", "sum"),
        orders=("order_id", "size"), customers=("customer_id", "nunique"), aov=("total_amount", "mean"),
        cancel_rate=("is_cancelled", "mean"), return_rate=("is_returned", "mean"), on_time_rate=("on_time", "mean"),
    ).reset_index()

    pay_trend = o.pivot_table(index="month", columns="payment_method", values="order_id", aggfunc="size").fillna(0)

    # Category x province heatmap
    it = items.merge(o[["order_id", "province"]], on="order_id")
    heat = it.pivot_table(index="category_name", columns="province", values="net_line", aggfunc="sum").fillna(0)
    heat = heat.loc[heat.sum(axis=1).sort_values(ascending=False).index]
    heat = heat[heat.sum(axis=0).sort_values(ascending=False).index]

    # Quarterly acquisition cohorts (first order quarter)
    q = o["order_date"].dt.year * 4 + (o["order_date"].dt.quarter - 1)
    c = pd.DataFrame({"customer_id": o["customer_id"], "q": q})
    c["cohort"] = c.groupby("customer_id")["q"].transform("min")
    c["offset"] = c["q"] - c["cohort"]
    counts = c.drop_duplicates(["customer_id", "offset"]).groupby(["cohort", "offset"]).size()
    cohorts = []
    for cohort in sorted(c["cohort"].unique()):
        row = counts.loc[cohort]
        size = int(row.loc[0])
        horizon = int(q.max() - cohort)
        cohorts.append({
            "cohort": f"{cohort // 4} Q{cohort % 4 + 1}",
            "size": size,
            "retention": [float(row.get(k, 0)) / size for k in range(horizon + 1)],
        })

    delivered = o[o["delivery_date"].notna()]
    carriers = delivered.groupby("carrier").agg(
        shipments=("order_id", "size"), on_time_rate=("on_time", "mean"), delivery_days=("delivery_days", "mean")
    ).sort_values("on_time_rate", ascending=False).reset_index()
    days = delivered["delivery_days"].round().astype(int).value_counts().sort_index()

    bins = [0, 10e3, 25e3, 50e3, 100e3, 250e3, 500e3, 1e6, 2e6, np.inf]
    labels = ["<10K", "10–25K", "25–50K", "50–100K", "100–250K", "250–500K", "500K–1M", "1–2M", "2M+"]
    values = pd.cut(o["total_amount"], bins=bins, labels=labels).value_counts().reindex(labels)

    spend = o.groupby("customer_id")["net_revenue"].sum().sort_values(ascending=False)
    decile = np.ceil(np.arange(1, len(spend) + 1) / len(spend) * 10).astype(int)
    pareto = pd.Series(spend.to_numpy()).groupby(decile).sum() / spend.sum()
    pareto_rows = [{"decile": f"D{i}", "share": v, "cumulative": c_} for i, v, c_ in zip(pareto.index, pareto, pareto.cumsum())]

    basket = o["item_count"].value_counts().sort_index()

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "slices": slices,
        "monthly": records(monthly),
        "payment_trend": {"methods": list(pay_trend.columns), "rows": records(pay_trend.reset_index())},
        "heatmap": {"rows": list(heat.index), "cols": list(heat.columns), "values": heat.to_numpy().tolist()},
        "cohorts": cohorts,
        "carriers": records(carriers),
        "delivery_hist": [{"days": int(k), "shipments": int(v)} for k, v in days.items()],
        "order_value_hist": [{"band": k, "orders": int(v)} for k, v in values.items()],
        "pareto": pareto_rows,
        "basket": [{"items": int(k), "orders": int(v)} for k, v in basket.items()],
    }


# --------------------------------------------------------------------------- extra visuals
def build_extra(d, o, items) -> dict:
    month_no = o["order_date"].dt.month
    names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

    # Year-over-year and running total
    yoy = o.pivot_table(index=month_no, columns="year", values="net_revenue", aggfunc="sum")
    cumulative = yoy.cumsum()
    as_rows = lambda t: [{"month": names[m - 1], **{str(y): t.loc[m, y] for y in t.columns}} for m in t.index]

    # Revenue bridge
    gross = items["gross"].sum()
    discounts = items["discount_amount"].sum()
    refunds = items["refund"].sum()
    cogs = items["cogs"].sum()
    net = gross - discounts - refunds
    bridge = [
        {"step": "Gross", "low": 0, "value": gross, "kind": "total"},
        {"step": "Discounts", "low": gross - discounts, "value": discounts, "kind": "minus"},
        {"step": "Refunds", "low": net, "value": refunds, "kind": "minus"},
        {"step": "Net", "low": 0, "value": net, "kind": "total"},
        {"step": "Cost of goods", "low": net - cogs, "value": cogs, "kind": "minus"},
        {"step": "Margin", "low": 0, "value": net - cogs, "kind": "total"},
    ]

    # Quarterly revenue: four largest categories plus Other
    it = items.merge(o[["order_id", "order_date"]], on="order_id")
    top = it.groupby("category_name")["gross"].sum().nlargest(4).index.tolist()
    it["group"] = it["category_name"].where(it["category_name"].isin(top), "Other")
    it["quarter"] = it["order_date"].dt.year.astype(str) + " Q" + it["order_date"].dt.quarter.astype(str)
    quarterly = it.pivot_table(index="quarter", columns="group", values="gross", aggfunc="sum").fillna(0)
    quarterly = quarterly[top + ["Other"]].reset_index()

    weekday_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    wd = o.groupby(o["order_date"].dt.weekday)["order_id"].size()
    weekday = [{"day": weekday_names[i], "orders": int(v)} for i, v in wd.items()]

    # New vs returning customers per month
    first = o.groupby("customer_id")["order_date"].transform("min").dt.to_period("M").astype(str)
    c = o[["month", "customer_id"]].assign(kind=np.where(o["month"] == first, "New", "Returning"))
    mix = c.drop_duplicates(["month", "customer_id"]).pivot_table(
        index="month", columns="kind", values="customer_id", aggfunc="size").fillna(0).reset_index()

    # Demographics of ordering customers
    buyers = d["customers"].copy()
    spend = o.groupby("customer_id").agg(orders=("order_id", "size"), spend=("net_revenue", "sum"))
    buyers = buyers.join(spend, on="customer_id").dropna(subset=["orders"])
    age = (o["order_date"].max() - pd.to_datetime(buyers["birth_date"])).dt.days // 365
    buyers["age_band"] = pd.cut(age, [0, 24, 34, 44, 54, 200], labels=["Under 25", "25–34", "35–44", "45–54", "55+"])
    gender = buyers.groupby("gender").agg(customers=("customer_id", "size"), spend=("spend", "sum")).reset_index()
    ages = buyers.groupby("age_band", observed=False).agg(
        customers=("customer_id", "size"), average_spend=("spend", "mean")).reset_index()
    ages["age_band"] = ages["age_band"].astype(str)
    freq = pd.cut(buyers["orders"], [0, 1, 2, 3, 5, 10, 20, 50, np.inf],
                  labels=["1", "2", "3", "4–5", "6–10", "11–20", "21–50", "51+"]).value_counts(sort=False)
    frequency = [{"orders": str(k), "customers": int(v)} for k, v in freq.items()]

    # Products and brands
    it = it.merge(d["products"][["product_id", "brand"]], on="product_id")
    brands = it.groupby("brand").agg(revenue=("gross", "sum"), units=("quantity", "sum")).sort_values(
        "revenue", ascending=False).reset_index()
    cat = it.groupby("category_name").agg(
        units=("quantity", "sum"), revenue=("gross", "sum"), lines=("order_item_id", "size"))
    returned = it["order_item_id"].isin(d["returns"]["order_item_id"])
    cat["return_rate"] = returned.groupby(it["category_name"]).mean()
    cat["average_price"] = cat["revenue"] / cat["units"]
    category_stats = cat.sort_values("return_rate", ascending=False).reset_index()
    prod_rev = it.groupby("product_id")["gross"].sum().sort_values(ascending=False)
    share = prod_rev.cumsum() / prod_rev.sum()
    n = len(share)
    product_pareto = [{"products": f"{q}%", "revenue_share": share.iloc[int(n * q / 100) - 1]} for q in range(5, 101, 5)]
    sellers = d["sellers"]
    business = it.merge(sellers[["seller_id", "business_type"]], on="seller_id").groupby("business_type").agg(
        revenue=("gross", "sum")).sort_values("revenue", ascending=False).reset_index()

    # Logistics
    delivered = o[o["delivery_date"].notna()]
    cp = delivered.pivot_table(index="carrier", columns="province", values="on_time", aggfunc="mean")
    cp = cp[delivered["province"].value_counts().index]
    carrier_volume = delivered.groupby("carrier")["order_id"].size().sort_values(ascending=False).reset_index(name="shipments")

    # Returns and payments
    r = d["returns"].merge(items[["order_item_id", "category_name"]], on="order_item_id")
    rc = r.pivot_table(index="category_name", columns="return_reason", values="return_id", aggfunc="size").fillna(0)
    rc = rc.loc[rc.sum(axis=1).sort_values(ascending=False).index]
    r = r.merge(d["shipments"][["order_id", "delivery_date"]], on="order_id")
    lag = (r["return_date"] - r["delivery_date"]).dt.days.dropna().astype(int)
    lag = lag.clip(lower=0).value_counts().sort_index()
    return_status = r["return_status"].value_counts().rename_axis("status").reset_index(name="returns")
    ps = o.pivot_table(index="payment_method", columns="payment_status", values="order_id", aggfunc="size").fillna(0)
    ps = ps.div(ps.sum(axis=1), axis=0)
    ps = ps[[c for c in ["Paid", "Pending", "Refunded", "Failed"] if c in ps.columns]].reset_index()

    matrix = lambda t: {"rows": list(t.index), "cols": list(t.columns), "values": t.to_numpy().tolist()}
    return {
        "years": [str(y) for y in yoy.columns],
        "yoy": as_rows(yoy), "cumulative": as_rows(cumulative), "bridge": bridge,
        "quarterly": {"groups": top + ["Other"], "rows": records(quarterly)}, "weekday": weekday,
        "customer_mix": records(mix), "gender": records(gender), "ages": records(ages), "frequency": frequency,
        "brands": records(brands), "category_stats": records(category_stats), "product_pareto": product_pareto,
        "business_types": records(business),
        "carrier_province": matrix(cp), "carrier_volume": records(carrier_volume),
        "return_matrix": matrix(rc), "return_lag": [{"days": int(k), "returns": int(v)} for k, v in lag.items()],
        "return_status": records(return_status),
        "payment_status": {"statuses": [c for c in ps.columns if c != "payment_method"], "rows": records(ps)},
    }


# --------------------------------------------------------------------------- ML: forecast
def _trend_season(train: np.ndarray, horizon: int) -> np.ndarray:
    t = np.arange(len(train))
    x = np.column_stack([t, t**2])
    model = LinearRegression().fit(x, train)
    tf = np.arange(len(train), len(train) + horizon)
    return model.predict(np.column_stack([tf, tf**2]))


def _holt(train: np.ndarray, horizon: int) -> np.ndarray:
    fit = ExponentialSmoothing(train, trend="add", damped_trend=True, initialization_method="estimated").fit()
    return fit.forecast(horizon)


def _holt_log(train: np.ndarray, horizon: int) -> np.ndarray:
    return np.expm1(_holt(np.log1p(train), horizon))


def _naive(train: np.ndarray, horizon: int) -> np.ndarray:
    return np.repeat(train[-1], horizon)


def _moving_avg(train: np.ndarray, horizon: int) -> np.ndarray:
    return np.repeat(train[-3:].mean(), horizon)


def build_forecast(o: pd.DataFrame) -> dict:
    series = o.groupby("month")["net_revenue"].sum()
    y = series.to_numpy()
    models = {
        "Quadratic trend": _trend_season,
        "Holt damped trend": _holt,
        "Holt damped trend (log)": _holt_log,
        "3-month average": _moving_avg,
        "Naive (last value)": _naive,
    }
    horizon = 3
    origins = range(len(y) - 12, len(y) - horizon + 1)
    scores, residuals = [], {}
    for name, fn in models.items():
        errs, apes, by_h = [], [], [[] for _ in range(horizon)]
        for origin in origins:
            pred = np.maximum(fn(y[:origin], horizon), 0)
            actual = y[origin : origin + horizon]
            errs.extend(actual - pred)
            apes.extend(np.abs(actual - pred) / actual)
            for h in range(horizon):
                by_h[h].append(actual[h] - pred[h])
        scores.append({"model": name, "mape": float(np.mean(apes)), "rmse": float(np.sqrt(np.mean(np.square(errs))))})
        residuals[name] = by_h
    scores.sort(key=lambda s: s["mape"])
    best = scores[0]["model"]

    ahead = horizon  # never forecast further than was backtested
    future = np.maximum(models[best](y, ahead), 0)
    sigma1 = float(np.sqrt(np.mean(np.square(residuals[best][0]))))
    months = pd.period_range(pd.Period(series.index[-1], "M") + 1, periods=ahead, freq="M").astype(str)

    # one-step-ahead backtest line for the last 12 months
    fitted = {series.index[i]: max(float(models[best](y[:i], 1)[0]), 0) for i in range(len(y) - 12, len(y))}
    history = [{"month": m, "actual": v, "backtest": fitted.get(m)} for m, v in series.items()]
    forecast = []
    for h, (m, value) in enumerate(zip(months, future), start=1):
        band = 1.2816 * sigma1 * np.sqrt(h)  # ~80% interval
        forecast.append({"month": m, "forecast": value, "lower": max(value - band, 0), "upper": value + band})
    return {"best_model": best, "leaderboard": scores, "history": history, "forecast": forecast,
            "backtest": "Rolling origin over the last 12 months, 3-month horizon",
            "caveat": ("Revenue tapers in late 2025 because the synthetic generator samples order dates from a "
                       "Beta(2.2, 1.4) distribution. The forecast follows that taper; it is not a market signal.")}


# --------------------------------------------------------------------------- ML: churn
FEATURES = {
    "recency_days": "Days since last order",
    "frequency": "Lifetime orders",
    "monetary": "Lifetime spend",
    "avg_order_value": "Average order value",
    "tenure_days": "Days since first order",
    "orders_90d": "Orders in last 90 days",
    "orders_180d": "Orders in last 180 days",
    "cancel_rate": "Cancellation rate",
    "cod_share": "Cash-on-delivery share",
    "avg_items": "Items per order",
}


def customer_features(o: pd.DataFrame, cutoff: pd.Timestamp) -> pd.DataFrame:
    h = o[o["order_date"] < cutoff].copy()
    age = (cutoff - h["order_date"]).dt.total_seconds() / 86400
    h["age"] = age
    h["in90"] = (age <= 90).astype(int)
    h["in180"] = (age <= 180).astype(int)
    h["cod"] = (h["payment_method"] == "Cash on Delivery").astype(int)
    f = h.groupby("customer_id").agg(
        recency_days=("age", "min"), tenure_days=("age", "max"), frequency=("order_id", "size"),
        monetary=("total_amount", "sum"), avg_order_value=("total_amount", "mean"),
        orders_90d=("in90", "sum"), orders_180d=("in180", "sum"), cancel_rate=("is_cancelled", "mean"),
        cod_share=("cod", "mean"), avg_items=("item_count", "mean"),
    )
    return f[list(FEATURES)]


def labelled_snapshot(o, cutoff: str, days: int = 180):
    cut = pd.Timestamp(cutoff)
    x = customer_features(o, cut)
    future = o[(o["order_date"] >= cut) & (o["order_date"] < cut + pd.Timedelta(days=days))]
    y = (~x.index.isin(future["customer_id"])).astype(int)
    return x, y


def classifiers() -> dict:
    return {
        "Logistic regression": make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000)),
        "Random forest": RandomForestClassifier(
            n_estimators=200, max_depth=9, min_samples_leaf=40, n_jobs=-1, random_state=SEED
        ),
        "XGBoost": XGBClassifier(
            n_estimators=250, max_depth=3, learning_rate=0.04, subsample=0.8, colsample_bytree=0.8,
            eval_metric="logloss", random_state=SEED, n_jobs=4,
        ),
    }


def roc_points(y, p, n: int = 41) -> list[dict]:
    fpr, tpr, _ = roc_curve(y, p)
    grid = np.linspace(0, 1, n)
    interp = np.interp(grid, fpr, tpr)
    interp[0] = 0
    return [{"fpr": a, "tpr": b} for a, b in zip(grid, interp)]


def build_churn(o: pd.DataFrame) -> dict:
    # Out-of-time design: learn on the Dec-2024 snapshot, evaluate on the Jun-2025 snapshot.
    x_train, y_train = labelled_snapshot(o, "2024-12-31")
    x_test, y_test = labelled_snapshot(o, "2025-07-01")
    xa, xv, ya, yv = train_test_split(x_train, y_train, test_size=0.25, random_state=SEED, stratify=y_train)

    board, fitted = [], {}
    for name, model in classifiers().items():
        model.fit(xa, ya)
        val_auc = roc_auc_score(yv, model.predict_proba(xv)[:, 1])
        model.fit(x_train, y_train)
        p = model.predict_proba(x_test)[:, 1]
        board.append({
            "model": name, "validation_auc": val_auc, "test_auc": roc_auc_score(y_test, p),
            "pr_auc": average_precision_score(y_test, p), "brier": brier_score_loss(y_test, p),
        })
        fitted[name] = (model, p)
    board.sort(key=lambda r: r["validation_auc"], reverse=True)  # choose on validation, never on test
    best = board[0]["model"]
    model, p = fitted[best]

    thresholds = []
    for t in np.arange(0.05, 0.96, 0.05):
        pred = p >= t
        tp = int((pred & (y_test == 1)).sum())
        fp = int((pred & (y_test == 0)).sum())
        fn = int((~pred & (y_test == 1)).sum())
        tn = int((~pred & (y_test == 0)).sum())
        thresholds.append({
            "threshold": round(float(t), 2), "tp": tp, "fp": fp, "fn": fn, "tn": tn,
            "precision": tp / (tp + fp) if tp + fp else None, "recall": tp / (tp + fn) if tp + fn else None,
        })

    sample = x_test.sample(min(6000, len(x_test)), random_state=SEED)
    imp = permutation_importance(
        model, sample, pd.Series(y_test, index=x_test.index).loc[sample.index],
        scoring="roc_auc", n_repeats=5, random_state=SEED,
    )
    importance = sorted(
        ({"feature": FEATURES[f], "importance": max(float(v), 0)} for f, v in zip(x_test.columns, imp.importances_mean)),
        key=lambda r: r["importance"], reverse=True,
    )

    order = np.argsort(-p)
    chunks = np.array_split(y_test[order], 10)
    base = y_test.mean()
    lift = [{"decile": f"D{i + 1}", "churn_rate": c.mean(), "lift": c.mean() / base} for i, c in enumerate(chunks)]
    prob_chunks = np.array_split(np.argsort(p), 10)
    calibration = [{"predicted": p[i].mean(), "observed": y_test[i].mean()} for i in prob_chunks]

    # Score today's customers
    now = o["order_date"].max().normalize() + pd.Timedelta(days=1)
    current = customer_features(o, now)
    current["risk"] = model.predict_proba(current)[:, 1]
    current["band"] = pd.cut(current["risk"], [-0.01, 0.4, 0.7, 1.01], labels=["Low", "Medium", "High"])
    bands = current.groupby("band", observed=False).agg(customers=("risk", "size"), spend=("monetary", "sum")).reset_index()
    bands["band"] = bands["band"].astype(str)
    hist = np.histogram(current["risk"], bins=20, range=(0, 1))[0]
    watch = (
        current[current["band"] == "High"].sort_values("monetary", ascending=False).head(15)
        .reset_index()[["customer_id", "risk", "monetary", "frequency", "recency_days"]]
    )

    return {
        "definition": "Churn = no order in the 180 days after the snapshot date",
        "train": {"snapshot": "2024-12-31", "customers": len(x_train), "churn_rate": y_train.mean()},
        "test": {"snapshot": "2025-07-01", "customers": len(x_test), "churn_rate": base},
        "best_model": best,
        "leaderboard": board,
        "roc": roc_points(y_test, p),
        "thresholds": thresholds,
        "importance": importance,
        "lift": lift,
        "calibration": calibration,
        "risk_hist": [{"risk": f"{i * 5}%", "customers": int(v)} for i, v in enumerate(hist)],
        "risk_bands": records(bands),
        "watchlist": records(watch),
        "scored_at": str(now.date()),
    }


# --------------------------------------------------------------------------- ML: segmentation
def build_segments(o: pd.DataFrame) -> dict:
    now = o["order_date"].max().normalize() + pd.Timedelta(days=1)
    f = customer_features(o, now)[["recency_days", "frequency", "monetary"]]
    z = StandardScaler().fit_transform(np.log1p(f))

    rng = np.random.default_rng(SEED)
    idx = rng.choice(len(z), size=min(5000, len(z)), replace=False)
    search = []
    for k in range(2, 8):
        km = KMeans(n_clusters=k, n_init=10, random_state=SEED).fit(z)
        search.append({"k": k, "silhouette": silhouette_score(z[idx], km.labels_[idx]), "inertia": km.inertia_})
    # Best silhouette among k >= 3: two clusters are too coarse to act on
    k = max((s for s in search if s["k"] >= 3), key=lambda s: s["silhouette"])["k"]
    km = KMeans(n_clusters=k, n_init=10, random_state=SEED).fit(z)
    f["cluster"] = km.labels_

    prof = f.groupby("cluster").agg(
        customers=("monetary", "size"), recency_days=("recency_days", "median"),
        frequency=("frequency", "mean"), monetary=("monetary", "median"), total_spend=("monetary", "sum"),
    )
    prof = prof.sort_values("total_spend", ascending=False)
    med_r = f["recency_days"].median()
    med_f = f["frequency"].median()
    names, used = {}, {}
    for cid, r in prof.iterrows():
        recent = r["recency_days"] <= med_r
        loyal = r["frequency"] > med_f
        name = {(True, True): "Champions", (False, True): "Lapsing loyalists",
                (True, False): "Recent light buyers", (False, False): "Dormant"}[(recent, loyal)]
        used[name] = used.get(name, 0) + 1
        names[cid] = name if used[name] == 1 else f"{name} {used[name]}"
    prof["segment"] = [names[c] for c in prof.index]
    prof["customer_share"] = prof["customers"] / prof["customers"].sum()
    prof["spend_share"] = prof["total_spend"] / prof["total_spend"].sum()

    pca = PCA(n_components=2, random_state=SEED)
    pts = pca.fit_transform(z)
    pick = rng.choice(len(z), size=min(700, len(z)), replace=False)
    order = list(prof.index)
    scatter = [{"x": pts[i, 0], "y": pts[i, 1], "c": order.index(f["cluster"].iloc[i])} for i in pick]

    return {
        "k": k, "search": search, "profiles": records(prof.reset_index(drop=True)),
        "scatter": scatter, "explained_variance": pca.explained_variance_ratio_.sum(),
    }


# --------------------------------------------------------------------------- ML: anomalies
def build_anomalies(o: pd.DataFrame) -> dict:
    daily = o.set_index("order_date")["net_revenue"].resample("D").sum()
    baseline = daily.rolling(29, center=True, min_periods=15).median()
    rel = (daily - baseline) / baseline
    # Rolling scale: low-volume periods are naturally noisier, so judge each day against its neighbourhood
    mad = rel.abs().rolling(91, center=True, min_periods=45).median()
    score = 0.6745 * rel / mad
    threshold = 3.5
    df = pd.DataFrame({"date": daily.index.strftime("%Y-%m-%d"), "revenue": daily.values,
                       "baseline": baseline.values, "score": score.values})
    df["anomaly"] = df["score"].abs() > threshold
    found = df[df["anomaly"]].sort_values("score", key=np.abs, ascending=False)
    return {"threshold": threshold, "count": len(found), "days": len(df),
            "series": records(df), "top": records(found.head(10))}


# --------------------------------------------------------------------------- ML: delivery + returns
def build_delivery_risk(o: pd.DataFrame) -> dict:
    s = o[o["delivery_date"].notna()].copy()
    s["late"] = 1 - s["on_time"].astype(int)
    s["promise_days"] = (s["promised_delivery_date"] - s["order_date"].dt.normalize()).dt.days
    s["weekday"] = s["order_date"].dt.weekday
    s["order_month"] = s["order_date"].dt.month
    x = pd.get_dummies(
        s[["promise_days", "weekday", "order_month", "item_count", "total_amount", "carrier", "province"]],
        columns=["carrier", "province"], dtype=int,
    )
    train = s["order_date"] < pd.Timestamp("2025-07-01")
    model = XGBClassifier(n_estimators=150, max_depth=3, learning_rate=0.05, eval_metric="logloss",
                          random_state=SEED, n_jobs=4).fit(x[train], s.loc[train, "late"])
    p = model.predict_proba(x[~train])[:, 1]
    y = s.loc[~train, "late"]

    sample = x[~train].sample(min(6000, int((~train).sum())), random_state=SEED)
    imp = permutation_importance(model, sample, y.loc[sample.index], scoring="roc_auc", n_repeats=3, random_state=SEED)
    grouped: dict[str, float] = {}
    labels = {"promise_days": "Promised window", "weekday": "Order weekday", "order_month": "Order month",
              "item_count": "Items in order", "total_amount": "Order value"}
    for col, v in zip(x.columns, imp.importances_mean):
        key = "Carrier" if col.startswith("carrier_") else "Province" if col.startswith("province_") else labels[col]
        grouped[key] = grouped.get(key, 0) + max(float(v), 0)

    # What-if: share of historical deliveries that would meet an N-day promise
    actual = (s["delivery_date"].dt.normalize() - s["order_date"].dt.normalize()).dt.days
    simulator = [{"window": w, "on_time_rate": (actual <= w).mean()} for w in range(2, 15)]
    by_window = s.groupby("promise_days").agg(shipments=("late", "size"), late_rate=("late", "mean")).reset_index()

    return {
        "auc": roc_auc_score(y, p), "base_late_rate": y.mean(), "train_rows": int(train.sum()),
        "test_rows": int((~train).sum()), "roc": roc_points(y, p),
        "importance": sorted(({"feature": k, "importance": v} for k, v in grouped.items()),
                             key=lambda r: r["importance"], reverse=True),
        "by_window": records(by_window), "simulator": simulator,
        "current_on_time_rate": s["on_time"].mean(),
    }


def build_return_risk(o: pd.DataFrame) -> dict:
    s = o[o["order_status"].isin(["Delivered", "Returned"])]
    x = pd.get_dummies(
        s[["total_amount", "item_count", "units", "item_discount", "shipping_fee", "payment_method", "province"]],
        columns=["payment_method", "province"], dtype=int,
    )
    train = s["order_date"] < pd.Timestamp("2025-07-01")
    model = XGBClassifier(n_estimators=120, max_depth=3, learning_rate=0.05, eval_metric="logloss",
                          random_state=SEED, n_jobs=4).fit(x[train], s.loc[train, "is_returned"])
    p = model.predict_proba(x[~train])[:, 1]
    y = s.loc[~train, "is_returned"]
    return {"auc": roc_auc_score(y, p), "base_rate": y.mean(), "test_rows": len(y)}


def build_ml(o: pd.DataFrame) -> dict:
    print("  forecasting ...")
    forecast = build_forecast(o)
    print("  churn models ...")
    churn = build_churn(o)
    print("  segmentation ...")
    segments = build_segments(o)
    anomalies = build_anomalies(o)
    print("  delivery / return risk ...")
    delivery = build_delivery_risk(o)
    returns = build_return_risk(o)

    def status(auc: float) -> str:
        return "Ready" if auc >= 0.75 else "Monitor" if auc >= 0.6 else "Rejected"

    best = churn["leaderboard"][0]
    registry = [
        {"name": "Customer churn", "algorithm": churn["best_model"], "metric": "ROC AUC",
         "value": best["test_auc"], "status": status(best["test_auc"])},
        {"name": "Late delivery risk", "algorithm": "XGBoost", "metric": "ROC AUC",
         "value": delivery["auc"], "status": status(delivery["auc"])},
        {"name": "Return risk", "algorithm": "XGBoost", "metric": "ROC AUC",
         "value": returns["auc"], "status": status(returns["auc"])},
        {"name": "Revenue forecast", "algorithm": forecast["best_model"], "metric": "MAPE",
         "value": forecast["leaderboard"][0]["mape"],
         "status": "Ready" if forecast["leaderboard"][0]["mape"] <= 0.1 else "Monitor"},
        {"name": "Customer segments", "algorithm": f"K-Means (k={segments['k']})", "metric": "Silhouette",
         "value": next(s["silhouette"] for s in segments["search"] if s["k"] == segments["k"]), "status": "Monitor"},
    ]
    return {"generated_at": datetime.now(timezone.utc).isoformat(), "registry": registry, "forecast": forecast,
            "churn": churn, "segments": segments, "anomalies": anomalies, "delivery": delivery, "returns": returns}


# --------------------------------------------------------------------------- data engineering
def parse_stage_runs() -> list[dict]:
    """First complete run of each stage in logs/pipeline.log (later entries come from tests)."""
    log = ROOT / "logs" / "pipeline.log"
    if not log.exists():
        return []
    stages = {"synthetic data generation": "Generate", "raw data validation": "Validate", "ingestion ETL": "Load"}
    starts, done = {}, {}
    for line in log.read_text(encoding="utf-8", errors="replace").splitlines():
        m = re.match(r"(\S+ \S+) \|.*Pipeline (started|completed) — (.+)$", line)
        if not m:
            continue
        ts = datetime.strptime(m[1], "%Y-%m-%d %H:%M:%S")
        for key, label in stages.items():
            verb_match = m[3].startswith(key) if m[2] == "started" else (
                m[3].startswith(key) or (label == "Validate" and m[3].startswith("validation"))
                or (label == "Generate" and m[3].startswith("data generation"))
            )
            if not verb_match or label in done:
                continue
            if m[2] == "started":
                starts[label] = ts
            elif label in starts:
                done[label] = {"stage": label, "seconds": (ts - starts[label]).total_seconds(),
                               "finished_at": ts.isoformat()}
    return [done[k] for k in stages.values() if k in done]


def parse_dbt() -> dict:
    target = ROOT / "dbt" / "target"
    manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
    results = json.loads((target / "run_results.json").read_text(encoding="utf-8"))
    outcome = {r["unique_id"]: r["status"] for r in results["results"]}

    nodes = {}
    for uid, n in manifest["sources"].items():
        nodes[uid] = {"id": uid, "name": n["name"], "layer": "source", "depends_on": [], "tests": 0, "passed": 0}
    for uid, n in manifest["nodes"].items():
        if n["resource_type"] != "model":
            continue
        path = n["path"].replace("\\", "/")
        layer = "staging" if path.startswith("staging") else "intermediate" if path.startswith("intermediate") else "mart"
        nodes[uid] = {"id": uid, "name": n["name"], "layer": layer,
                      "depends_on": n["depends_on"]["nodes"], "tests": 0, "passed": 0}
    total = passed = 0
    for uid, n in manifest["nodes"].items():
        if n["resource_type"] != "test":
            continue
        total += 1
        ok = outcome.get(uid) == "pass"
        passed += ok
        owner = n.get("attached_node") or (n["depends_on"]["nodes"] or [None])[0]
        if owner in nodes:
            nodes[owner]["tests"] += 1
            nodes[owner]["passed"] += int(ok)

    short = {uid: f"{n['layer']}.{n['name']}" for uid, n in nodes.items()}
    lineage = [
        {"id": short[u], "name": n["name"], "layer": n["layer"], "tests": n["tests"], "passed": n["passed"],
         "depends_on": [short[x] for x in n["depends_on"] if x in short]}
        for u, n in nodes.items()
    ]
    return {"lineage": lineage, "tests_total": total, "tests_passed": passed,
            "test_seconds": results["elapsed_time"], "tested_at": results["metadata"]["generated_at"],
            "models": sum(n["layer"] != "source" for n in nodes.values())}


def quality_checks(d: dict[str, pd.DataFrame]) -> list[dict]:
    checks = []

    def add(dimension, name, table, failed, total):
        checks.append({"dimension": dimension, "check": name, "table": table,
                       "failed": int(failed), "total": int(total)})

    keys = {"customers": "customer_id", "products": "product_id", "sellers": "seller_id", "orders": "order_id",
            "order_items": "order_item_id", "payments": "payment_id", "shipments": "shipment_id", "returns": "return_id"}
    for t, k in keys.items():
        add("Uniqueness", f"{k} is unique", t, d[t][k].duplicated().sum(), len(d[t]))

    fks = [("orders", "customer_id", "customers"), ("orders", "location_id", "locations"),
           ("order_items", "order_id", "orders"), ("order_items", "product_id", "products"),
           ("products", "seller_id", "sellers"), ("payments", "order_id", "orders"),
           ("shipments", "order_id", "orders"), ("returns", "order_item_id", "order_items")]
    for child, key, parent in fks:
        add("Integrity", f"{key} exists in {parent}", child, (~d[child][key].isin(d[parent][key])).sum(), len(d[child]))

    items, o, s = d["order_items"], d["orders"], d["shipments"]
    add("Validity", "quantity > 0", "order_items", (items["quantity"] <= 0).sum(), len(items))
    add("Validity", "total_amount >= 0", "orders", (o["total_amount"] < 0).sum(), len(o))
    both = s.dropna(subset=["delivery_date", "shipment_date"])
    add("Validity", "delivery after shipment", "shipments", (both["delivery_date"] < both["shipment_date"]).sum(), len(both))

    lines = items.groupby("order_id")["line_total"].sum()
    expected = o["order_id"].map(lines).fillna(0) + o["shipping_fee"]
    add("Consistency", "order total = items + shipping", "orders", ((expected - o["total_amount"]).abs() > 0.05).sum(), len(o))
    paid = d["payments"].merge(o[["order_id", "total_amount"]], on="order_id")
    add("Consistency", "payment amount = order total", "payments",
        ((paid["payment_amount"] - paid["total_amount"]).abs() > 0.05).sum(), len(paid))
    ret = d["returns"].merge(items[["order_item_id", "line_total"]], on="order_item_id")
    add("Consistency", "refund <= line total", "returns", (ret["refund_amount"] > ret["line_total"] + 0.05).sum(), len(ret))
    return checks


def build_engineering(d: dict[str, pd.DataFrame]) -> dict:
    meta = json.loads((RAW / "generation_metadata.json").read_text(encoding="utf-8"))
    report = json.loads((ROOT / "data" / "processed" / "validation_report.json").read_text(encoding="utf-8"))
    tables = []
    for name, df in d.items():
        v = report["tables"].get(name, {})
        nulls = df.isna().sum()
        tables.append({
            "table": name, "rows": len(df), "columns": df.shape[1],
            "size_mb": (RAW / f"{name}.csv").stat().st_size / 1024**2,
            "completeness": 1 - nulls.sum() / df.size, "rejected": v.get("rows_rejected", 0),
            "nullable_columns": [{"column": c, "null_rate": n / len(df)} for c, n in nulls.items() if n],
        })
    tables.sort(key=lambda t: t["rows"], reverse=True)
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "data_generated_at": meta["generated_at"],
        "date_range": meta["date_range"],
        "seed": meta["random_seed"],
        "tables": tables,
        "stages": parse_stage_runs(),
        "dbt": parse_dbt(),
        "checks": quality_checks(d),
    }


# --------------------------------------------------------------------------- main
def reconcile(analytics: dict) -> None:
    """Fail loudly if pandas KPIs drift from the warehouse export."""
    path = OUT / "dashboard.json"
    if not path.exists():
        return
    warehouse = json.loads(path.read_text(encoding="utf-8"))["kpis"]
    mine = analytics["slices"]["all"]["kpis"]
    for key, expected in warehouse.items():
        got = float(mine[key])
        if abs(got - expected) > max(abs(expected) * 1e-4, 1e-6):
            raise ValueError(f"KPI mismatch for {key}: pandas={got} warehouse={expected}")
    print("  KPIs reconcile with warehouse export")


def main() -> None:
    print("Loading raw data ...")
    d = load()
    o, items = build_order_fact(d)
    print("Building analytics ...")
    analytics = build_analytics(d, o, items)
    reconcile(analytics)
    analytics["extra"] = build_extra(d, o, items)
    write("analytics", analytics)
    print("Building data engineering metadata ...")
    write("engineering", build_engineering(d))
    print("Training models ...")
    write("ml", build_ml(o))


if __name__ == "__main__":
    main()
