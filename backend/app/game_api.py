"""'판매자의 하루' 게임 API.

게임 손님 기록(backend/app/data/game.json, scripts/build_game.py)에 카테고리와 v3 예측을 붙여 돌려준다.
서로 다른 날 온 test 기간 손님 30명을 90초에 모았고, 손님마다 행동 순서와 AI 예측은 실제다.
예측은 실제 시각(첫 행동부터 초)으로 계산하고, 화면은 게임 시각으로 재생한다.

게임 규칙(재고, 트럭, 주문 대기, 포장, 점수)도 여기서 정해 돌려준다. 화면은 이 값을 읽어 게임을 진행한다.

- /game: 카테고리, 규칙, 손님별 행동(게임 시각)과 행동 직후 그 손님의 후보 상품별 구매 확률
"""
import json
from functools import lru_cache

from fastapi import APIRouter, HTTPException

from .journey_api import dashboard_at, model
from .ml import PROJECT_ROOT

router = APIRouter(prefix="/game", tags=["game"])

GAME_PATH = PROJECT_ROOT / "backend" / "app" / "data" / "game.json"
MISSING = "게임 손님 기록이 없습니다. backend/scripts/build_game.py를 먼저 실행하세요."

# 실제 상품에는 카테고리 정보가 없어(상품 속성 파일을 쓰지 않음) 상품 번호로 정해 나눈다.
# 화면의 쇼핑몰 카테고리와 같은 키다.
CATEGORIES = [
    {"key": "TOP", "label": "상의"},
    {"key": "BOTTOM", "label": "하의"},
    {"key": "OUTER", "label": "아우터"},
    {"key": "DRESS", "label": "원피스"},
    {"key": "SHOES", "label": "신발"},
    {"key": "BAG", "label": "가방"},
]

RULES = {
    "game_seconds": 90,
    "start_stock": 1,
    # 재고 채우기: 누르면 truck_seconds 뒤 truck_amount개가 들어온다 (카테고리마다 한 번에 한 대)
    "truck_seconds": 6,
    "truck_amount": 3,
    # 주문은 들어온 뒤 이 시간 안에 발송하지 않으면 취소된다
    "order_wait_seconds": 30,
    # 포장: 박스 접기 클릭 수, 테이프 붙이기 클릭 수 (그다음 물건 넣기, 송장 떼어 붙이기)
    "fold_clicks": 3,
    "tape_clicks": 2,
    "score_sold": 100,
    "score_missed": -50,
    "score_left_stock": -10,
    # AI 대시보드의 "곧 품절" 알림: 접속 중 손님들의 구매 확률 합이 (남은 재고 + 오는 중인 재고 − 이 값)보다 크면 띄운다
    "ai_margin": 1.0,
    # 별점 기준: 점수 / (주문 수 × 판매 점수)
    "stars": [0.4, 0.6, 0.8],
}


def category_of(item):
    """상품 번호로 정한 카테고리 키 (같은 상품은 늘 같은 카테고리)."""
    mixed = (int(item) * 2654435761) % 2**32
    return CATEGORIES[(mixed >> 8) % len(CATEGORIES)]["key"]


@lru_cache(maxsize=2)
def build_game(path=GAME_PATH, modified=None):
    """손님 기록에 카테고리와 행동마다의 v3 예측을 붙인다. 파일이 바뀌면(modified) 다시 계산한다."""
    data = json.loads(path.read_text(encoding="utf-8"))
    predictor, rates = model()
    customers = []
    for customer in data["customers"]:
        real_events = [[real, kind, item] for _, real, kind, item in customer["events"]]
        steps = []
        for game_second, real, kind, item in customer["events"]:
            board = dashboard_at(real_events, real, predictor, rates)
            steps.append({
                "t": game_second,
                "event": kind,
                "item_id": item,
                "category": category_of(item),
                "candidates": [
                    {"item_id": c["item_id"], "category": category_of(c["item_id"]), "probability": c["probability"]}
                    for c in board["candidates"]
                ],
            })
        customers.append({
            "id": customer["id"],
            "type": customer["type"],
            "arrive": steps[0]["t"],
            "leave": steps[-1]["t"],
            "steps": steps,
        })
    orders = {c["key"]: 0 for c in CATEGORIES}
    for customer in customers:
        for step in customer["steps"]:
            if step["event"] == "transaction":
                orders[step["category"]] += 1
    return {
        "source": data["source"],
        "version": predictor.version,
        "categories": CATEGORIES,
        "rules": RULES,
        "orders_by_category": orders,
        "customers": customers,
    }


def game(path=GAME_PATH):
    if not path.exists():
        raise HTTPException(status_code=404, detail=MISSING)
    return build_game(path, path.stat().st_mtime)


@router.get("")
def get_game():
    """카테고리, 규칙, 손님별 행동(게임 시각)과 행동 직후 그 손님의 후보 상품별 구매 확률."""
    return {
        **game(),
        "note": "학습에 쓰지 않은 2015년 8~9월 실제 손님 30명을 90초에 모았어요(같은 시간에 왔다고 가정). "
        "손님의 행동과 AI 예측은 실제이고, 카테고리와 재고는 게임을 위해 정한 값이에요.",
    }
