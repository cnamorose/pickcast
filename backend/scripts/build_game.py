"""'판매자의 하루' 게임에 쓸 손님 기록을 원본에서 골라 라운드별 게임 시간으로 압축해 저장한다.

게임은 두 라운드("AI 없이", "AI와 함께")이고, 라운드마다 다른 손님을 쓴다(앞 라운드에서 외운 것이
도움이 되지 않게). 두 라운드는 같은 유형 구성으로 고른다.

모델(v3)이 학습·보정에 쓰지 않은 test 기간(2015-08-01 ~ 09-18) 고객 중, 기록 전체가 한 번의
방문(행동 사이 30분 이내, 행동 4~25개, 첫 행동이 조회)인 고객을 유형별로 고정 시드 무작위로 고른다.

- buy: 장바구니에 담은 뒤 산 손님 (게임의 실제 주문)
- cart_leave: 담았지만 사지 않고 떠난 손님
- browse: 담지도 사지도 않고 둘러보기만 한 손님

서로 다른 날에 온 손님들을 한 라운드 안에 함께 넣는다(같은 시간에 왔다고 가정). 실제 쇼핑몰처럼 조용하다가
주문이 몰리는 장면이 되게, 사는 손님은 결제 시각이 정해 둔 시각(EARLY_ORDERS, RUSH)에 오게 들어오는 시각을 정한다.
손님마다 행동 순서는 그대로 두고, 머문 시간의 상대적인 길이를 살려 짧게 줄인다. AI 예측은 API가 실제 시각으로 계산한다.

원본 기록(ml/data/raw/events.csv)과 시간 분할 사용자 표(ml/data/product_purchase_time/users.parquet)가
있어야 한다. 결과(backend/app/data/game.json)는 Git에 올린다.

    python backend/scripts/build_game.py
"""
import json
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("PRODUCT_PURCHASE_DIR", "product_purchase_time")
sys.path.insert(0, str(PROJECT_ROOT / "ml" / "product_purchase"))

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from events import load_events, output_dir  # noqa: E402

OUTPUT = PROJECT_ROOT / "backend" / "app" / "data" / "game.json"
VISIT_GAP_MS = 30 * 60_000
MIN_EVENTS, MAX_EVENTS = 4, 25
MAX_MINUTES = 60
ROUNDS = 2
# 라운드 하나에 넣는 유형별 손님 수
COUNTS = {"buy": 13, "cart_leave": 8, "browse": 8}
SEED = 11
# 손님이 들어와 머무는 시간(초). 라운드 길이(RULES의 round_seconds)는 이보다 길어서 끝에 밀린 주문을 정리할 시간이 있다
CUSTOMER_SECONDS = 60
# 실제 쇼핑몰처럼 "조용하다가 주문이 몰리는" 장면을 만든다: 사는 손님은 결제 시각이 아래처럼 오게 들어오는 시각을 정한다.
# 처음 몇 건(EARLY_ORDERS초)은 일찍, 나머지는 RUSH 구간에 무작위로. 손님의 행동 순서와 상대적인 간격은 그대로다.
EARLY_ORDERS = (7.0, 11.0)
RUSH = (18.0, 38.0)
# 머무는 게임 시간(초): 사는 손님은 담은 뒤 결제까지 AI가 미리 알려줄 시간이 있게 조금 길게
BUY_STAY_SECONDS = (26.0, 34.0)
STAY_SECONDS = (10.0, 16.0)
# 사지 않는 손님이 들어오는 시각의 범위
LAST_ARRIVAL = 35.0


def visit_type(visit):
    """한 번의 방문 기록(시간순 DataFrame)의 유형. 어느 유형도 아니면 None."""
    kinds = visit["event"].astype(str).to_numpy()
    if kinds[0] != "view":
        return None
    bought = "transaction" in kinds
    carted = "addtocart" in kinds
    if bought and carted:
        first_cart = list(kinds).index("addtocart")
        first_buy = list(kinds).index("transaction")
        return "buy" if first_cart < first_buy else None
    if carted:
        return "cart_leave"
    if not bought:
        return "browse"
    return None


def single_visits(events, users):
    """기록 전체가 한 번의 방문이고 길이가 적당한 test 고객의 (고객, 유형, 기록)."""
    mine = events[events["visitorid"].isin(users)].sort_values(["visitorid", "timestamp"], kind="stable")
    for uid, visit in mine.groupby("visitorid", sort=True):
        times = visit["timestamp"].to_numpy()
        if not MIN_EVENTS <= len(visit) <= MAX_EVENTS:
            continue
        if (np.diff(times) > VISIT_GAP_MS).any() or times[-1] - times[0] > MAX_MINUTES * 60_000:
            continue
        kind = visit_type(visit)
        if kind:
            yield uid, kind, visit


def compress(real_seconds, arrive, stay):
    """실제 행동 시각(첫 행동부터 초)을 게임 시각으로 줄인다.

    행동 사이 간격을 log로 눌러 아주 긴 간격과 아주 짧은 간격의 차이를 줄인 뒤, 합이 stay가 되게 맞춘다.
    첫 행동은 arrive, 마지막 행동은 arrive + stay다.
    """
    gaps = np.diff(np.asarray(real_seconds, dtype=float))
    if len(gaps) == 0:
        return [round(arrive, 2)]
    weights = np.log1p(np.clip(gaps, 0, None) / 10) + 0.3
    steps = stay * weights / weights.sum()
    return [round(float(t), 2) for t in arrive + np.r_[0.0, np.cumsum(steps)]]


def real_seconds(visit):
    start = int(visit["timestamp"].iloc[0])
    return [(t - start) / 1000 for t in visit["timestamp"]]


def first_buy_offset(visit, stay):
    """머무는 시간이 stay일 때, 들어온 뒤 첫 결제까지의 게임 시간(초)."""
    game = compress(real_seconds(visit), 0.0, stay)
    return game[list(visit["event"].astype(str)).index("transaction")]


def round_customers(chosen, rng):
    """한 라운드의 손님들: 들어오는 시각과 머무는 시간을 정하고 기록을 게임 시각으로 줄인다. 번호는 들어온 순서로 1부터.

    사는 손님은 결제가 EARLY_ORDERS, RUSH 시각에 오게 들어오는 시각을 정한다(결제까지 짧은 손님이 이른 주문).
    """
    plans = []  # (들어오는 시각, 머무는 시간, 유형, 기록)
    buyers = [(kind, visit) for kind, visit in chosen if kind == "buy"]
    others = [(kind, visit) for kind, visit in chosen if kind != "buy"]

    stays = rng.uniform(*BUY_STAY_SECONDS, size=len(buyers))
    offsets = [first_buy_offset(visit, stay) for (_, visit), stay in zip(buyers, stays)]
    early = sorted(range(len(buyers)), key=lambda i: offsets[i])[: len(EARLY_ORDERS)]
    # 이른 주문 손님은 짧게 머물러 결제가 EARLY_ORDERS 시각에 올 수 있게 한다
    for i in early:
        stays[i] = rng.uniform(*STAY_SECONDS)
        offsets[i] = first_buy_offset(buyers[i][1], stays[i])
    rest = [i for i in rng.permutation(len(buyers)) if i not in early]
    targets = list(EARLY_ORDERS) + sorted(rng.uniform(*RUSH, size=len(rest)))
    for i, target in zip(early + rest, targets):
        arrive = max(0.0, target - offsets[i])
        plans.append((arrive, min(stays[i], CUSTOMER_SECONDS - 1 - arrive), *buyers[i]))

    for kind, visit in others:
        arrive = rng.uniform(0, LAST_ARRIVAL)
        plans.append((arrive, min(rng.uniform(*STAY_SECONDS), CUSTOMER_SECONDS - 1 - arrive), kind, visit))

    customers = []
    for number, (arrive, stay, kind, visit) in enumerate(sorted(plans, key=lambda p: p[0]), start=1):
        real = real_seconds(visit)
        game = compress(real, float(arrive), float(stay))
        customers.append({
            "id": number,
            "type": kind,
            # [게임 시각(초), 실제 시각(첫 행동부터 초), 종류, 상품]
            "events": [
                [g, round(r, 1), str(e), int(i)]
                for g, r, (e, i) in zip(game, real, visit[["event", "itemid"]].itertuples(index=False))
            ],
        })
    return customers


def main():
    events, _ = load_events()
    users = pd.read_parquet(output_dir / "users.parquet")
    test_users = set(users.loc[users["split"] == "test", "visitorid"])

    by_type = {kind: [] for kind in COUNTS}
    for _, kind, visit in single_visits(events, test_users):
        by_type[kind].append(visit)

    rng = np.random.default_rng(SEED)
    chosen = [[] for _ in range(ROUNDS)]
    for kind, count in COUNTS.items():
        pool = by_type[kind]
        need = count * ROUNDS
        if len(pool) < need:
            raise SystemExit(f"{kind} 후보가 {len(pool)}명이라 {need}명을 고를 수 없습니다.")
        print(f"{kind}: 후보 {len(pool):,}명 중 {need}명 (라운드마다 {count}명)")
        picked = rng.choice(len(pool), size=need, replace=False)
        for r in range(ROUNDS):
            chosen[r] += [(kind, pool[i]) for i in picked[r * count:(r + 1) * count]]

    rounds = [{"customers": round_customers(c, rng)} for c in chosen]

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(
            {
                "source": "RetailRocket test 기간 고객의 실제 기록. 서로 다른 날 온 손님을 라운드마다 60초에 모음. "
                "고객 번호는 라운드마다 새로 매김",
                "customer_seconds": CUSTOMER_SECONDS,
                "rounds": rounds,
            },
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )
    for number, r in enumerate(rounds, start=1):
        customers = r["customers"]
        orders = sorted(e[0] for c in customers for e in c["events"] if e[2] == "transaction")
        print(f"라운드 {number}: 손님 {len(customers)}명, 주문 {len(orders)}건 (첫 {orders[0]}초, 마지막 {orders[-1]}초)")
    print(f"→ {OUTPUT}")


if __name__ == "__main__":
    main()
