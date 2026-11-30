"""'판매자의 하루' 게임에 쓸 손님 기록을 원본에서 골라 90초 게임 시간으로 압축해 저장한다.

모델(v3)이 학습·보정에 쓰지 않은 test 기간(2015-08-01 ~ 09-18) 고객 중, 기록 전체가 한 번의
방문(행동 사이 30분 이내, 행동 4~25개, 첫 행동이 조회)인 고객을 유형별로 고정 시드 무작위로 고른다.

- buy: 장바구니에 담은 뒤 산 손님 (게임의 실제 주문)
- cart_leave: 담았지만 사지 않고 떠난 손님
- browse: 담지도 사지도 않고 둘러보기만 한 손님

서로 다른 날에 온 손님들을 90초 게임 안에 함께 넣는다(같은 시간에 왔다고 가정). 손님마다 행동 순서는
그대로 두고, 머문 시간의 상대적인 길이를 살려 짧게 줄인다. AI 예측은 API가 실제 시각으로 계산한다.

원본 기록(ml/data/raw/events.csv)과 시간 분할 사용자 표(ml/data/product_purchase_time/users.parquet)가
있어야 한다. 결과(backend/app/data/game.json)는 Git에 올린다.

    python backend/scripts/build_game.py
"""
import json
import math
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
COUNTS = {"buy": 14, "cart_leave": 8, "browse": 8}
SEED = 11
GAME_SECONDS = 90
# 손님이 가게에 머무는 게임 시간(초)과 들어오는 시각의 범위
STAY_SECONDS = (10.0, 18.0)
LAST_ARRIVAL = 66.0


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


def main():
    events, _ = load_events()
    users = pd.read_parquet(output_dir / "users.parquet")
    test_users = set(users.loc[users["split"] == "test", "visitorid"])

    by_type = {kind: [] for kind in COUNTS}
    for _, kind, visit in single_visits(events, test_users):
        by_type[kind].append(visit)

    rng = np.random.default_rng(SEED)
    chosen = []
    for kind, count in COUNTS.items():
        pool = by_type[kind]
        print(f"{kind}: 후보 {len(pool):,}명 중 {min(count, len(pool))}명")
        for index in rng.choice(len(pool), size=min(count, len(pool)), replace=False):
            chosen.append((kind, pool[index]))

    arrivals = np.sort(rng.uniform(0, LAST_ARRIVAL, size=len(chosen)))
    order = rng.permutation(len(chosen))  # 유형이 몰리지 않게 섞어서 들어오는 순서를 정한다
    customers = []
    for number, (index, arrive) in enumerate(zip(order, arrivals), start=1):
        kind, visit = chosen[index]
        start = int(visit["timestamp"].iloc[0])
        real = [(t - start) / 1000 for t in visit["timestamp"]]
        stay = min(rng.uniform(*STAY_SECONDS), GAME_SECONDS - 1 - arrive)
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

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(
            {
                "source": "RetailRocket test 기간 고객의 실제 기록. 서로 다른 날 온 손님을 90초에 모음. 고객 번호는 새로 매김",
                "game_seconds": GAME_SECONDS,
                "customers": customers,
            },
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )
    orders = sum(sum(1 for e in c["events"] if e[2] == "transaction") for c in customers)
    print(f"손님 {len(customers)}명, 주문 {orders}건, 행동 {sum(len(c['events']) for c in customers)}개 → {OUTPUT}")


if __name__ == "__main__":
    main()
