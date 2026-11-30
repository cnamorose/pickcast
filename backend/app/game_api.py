"""'판매자의 하루' 게임 API.

게임 손님 기록(backend/app/data/game.json, scripts/build_game.py)에 카테고리와 v3 예측을 붙여 돌려준다.
게임은 두 라운드("AI 없이", "AI와 함께")이고, 라운드마다 서로 다른 test 기간 손님 29명을 60초에 모았다(라운드는 70초).
손님마다 행동 순서와 AI 예측은 실제다. 예측은 실제 시각(첫 행동부터 초)으로 계산하고, 화면은 게임 시각으로 재생한다.

게임 규칙(라운드, 주문 대기, 포장, 미리 포장, 점수)도 여기서 정해 돌려준다. 화면은 이 값을 읽어 게임을 진행한다.
랭킹(닉네임과 두 라운드 점수)은 DB의 game_scores 테이블에 저장한다.

- GET /game: 카테고리, 규칙, 라운드별 손님 행동(게임 시각)과 행동 직후 그 손님의 후보 상품별 구매 확률
- GET /game/scores: 랭킹 (합계 점수 높은 순)
- POST /game/scores: 점수 등록. 등록한 점수의 순위와 랭킹을 돌려준다
"""
import json
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlmodel import Session, func, select

from .db import get_db
from .journey_api import dashboard_at, model
from .ml import PROJECT_ROOT
from .models import GameScore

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
    # 라운드 길이(초). 손님은 처음 60초 동안 오고(build_game.py), 나머지는 밀린 주문을 정리하는 시간이다
    "round_seconds": 70,
    # 라운드마다 AI 예측(곧 들어올 주문 카드)을 보여주는지: 1라운드 AI 없이, 2라운드 AI와 함께
    "round_ai": [False, True],
    # 주문은 들어온 뒤 이 시간 안에 작업대로 가져오지 않으면 취소된다
    "order_wait_seconds": 25,
    # 포장: 박스 접기 클릭 수, 테이프 붙이기 클릭 수 (그 사이 물건 넣기, 끝에 송장 붙이기)
    "fold_clicks": 2,
    "tape_clicks": 1,
    # "곧 들어올 주문" 카드: 접속 중 손님의 가장 유력한 후보 상품 구매 확률이 이 값 이상이면 띄운다
    "forecast_threshold": 0.2,
    # 점수: 발송, 미리 포장해 둔 상자로 발송한 보너스, 취소된 주문, 끝에 남은 미리 포장 상자,
    # 마지막 주문까지 처리해 라운드가 일찍 끝났을 때 남은 1초마다
    "score_sold": 100,
    "score_instant": 50,
    "score_missed": -50,
    "score_left_box": -20,
    "score_time_left": 10,
    # 별점 기준: 점수 / (주문 수 × 발송 점수)
    "stars": [0.4, 0.6, 0.8],
}


def category_of(item):
    """상품 번호로 정한 카테고리 키 (같은 상품은 늘 같은 카테고리)."""
    mixed = (int(item) * 2654435761) % 2**32
    return CATEGORIES[(mixed >> 8) % len(CATEGORIES)]["key"]


def with_predictions(customers, predictor, rates):
    """한 라운드 손님 기록에 카테고리와 행동마다의 v3 예측을 붙인다."""
    result = []
    for customer in customers:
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
        result.append({
            "id": customer["id"],
            "type": customer["type"],
            "arrive": steps[0]["t"],
            "leave": steps[-1]["t"],
            "steps": steps,
        })
    return result


def orders_by_category(customers):
    orders = {c["key"]: 0 for c in CATEGORIES}
    for customer in customers:
        for step in customer["steps"]:
            if step["event"] == "transaction":
                orders[step["category"]] += 1
    return orders


@lru_cache(maxsize=2)
def build_game(path=GAME_PATH, modified=None):
    """라운드별 손님 기록에 예측을 붙인다. 파일이 바뀌면(modified) 다시 계산한다."""
    data = json.loads(path.read_text(encoding="utf-8"))
    predictor, rates = model()
    rounds = []
    for number, r in enumerate(data["rounds"]):
        customers = with_predictions(r["customers"], predictor, rates)
        rounds.append({
            "ai": RULES["round_ai"][number],
            "customers": customers,
            "orders_by_category": orders_by_category(customers),
        })
    return {
        "source": data["source"],
        "version": predictor.version,
        "categories": CATEGORIES,
        "rules": RULES,
        "rounds": rounds,
    }


def game(path=GAME_PATH):
    if not path.exists():
        raise HTTPException(status_code=404, detail=MISSING)
    return build_game(path, path.stat().st_mtime)


@router.get("")
def get_game():
    """카테고리, 규칙, 라운드별 손님 행동(게임 시각)과 행동 직후 그 손님의 후보 상품별 구매 확률."""
    return {
        **game(),
        "note": "학습에 쓰지 않은 2015년 8~9월 실제 손님을 라운드마다 29명씩 60초에 모았어요(같은 시간에 왔다고 가정하고, "
        "주문이 몰리는 장면이 되게 들어오는 시각을 정했어요). 손님의 행동과 AI 예측은 실제이고, 카테고리는 게임을 위해 정한 값이에요.",
    }


# ---- 랭킹 ----

SHOWN_SCORES = 10
NICKNAME_LENGTH = 10


class ScoreRequest(BaseModel):
    # 공백을 정리한 뒤 1~NICKNAME_LENGTH자인지 본다 (clean_nickname)
    nickname: str = Field(min_length=1, max_length=50)
    # 라운드별 점수 (1라운드 AI 없이, 2라운드 AI와 함께)
    round1: int
    round2: int


def round_orders(path=GAME_PATH):
    """라운드별 주문 수 (손님 기록 파일에서 바로 센다)."""
    data = json.loads(path.read_text(encoding="utf-8"))
    return [sum(1 for c in r["customers"] for e in c["events"] if e[2] == "transaction") for r in data["rounds"]]


def point_range(orders):
    """한 라운드에서 나올 수 있는 점수 범위. 이 밖의 점수는 화면이 계산한 값이 아니므로 받지 않는다."""
    best = orders * (RULES["score_sold"] + RULES["score_instant"]) + RULES["round_seconds"] * RULES["score_time_left"]
    # 모든 주문 취소 + 미리 포장 상자를 넉넉히 남긴 경우
    worst = orders * RULES["score_missed"] + 30 * RULES["score_left_box"]
    return worst, best


def clean_nickname(nickname):
    name = " ".join(nickname.split())
    if not name or len(name) > NICKNAME_LENGTH or any(not ch.isprintable() for ch in name):
        raise HTTPException(status_code=400, detail="닉네임을 확인해 주세요.")
    return name


def rank_of(db: Session, total: int):
    """total 점수의 순위 (더 높은 점수 수 + 1)."""
    higher = db.exec(select(func.count()).select_from(GameScore).where(GameScore.total > total)).one()
    return higher + 1


def top_scores(db: Session, limit=SHOWN_SCORES):
    rows = db.exec(select(GameScore).order_by(GameScore.total.desc(), GameScore.created_at, GameScore.id).limit(limit)).all()
    result = []
    for row in rows:
        result.append({
            "id": row.id,
            "rank": rank_of(db, row.total),
            "nickname": row.nickname,
            "total": row.total,
            "round1": row.round1,
            "round2": row.round2,
            "created_at": row.created_at.isoformat(),
        })
    return result


def add_score(db: Session, request: ScoreRequest, orders):
    nickname = clean_nickname(request.nickname)
    for points, count in zip((request.round1, request.round2), orders):
        low, high = point_range(count)
        if not low <= points <= high:
            raise HTTPException(status_code=400, detail="점수가 올바르지 않습니다.")
    row = GameScore(nickname=nickname, round1=request.round1, round2=request.round2, total=request.round1 + request.round2)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "rank": rank_of(db, row.total), "total": row.total, "scores": top_scores(db)}


@router.get("/scores")
def get_scores(limit: int = Query(SHOWN_SCORES, ge=1, le=50), db: Session = Depends(get_db)):
    """랭킹: 합계 점수 높은 순 (같은 점수는 먼저 등록한 순). 같은 점수는 같은 순위다."""
    return {"scores": top_scores(db, limit)}


@router.post("/scores")
def post_score(request: ScoreRequest, db: Session = Depends(get_db)):
    """점수 등록. 닉네임은 1~10자, 라운드 점수는 게임에서 나올 수 있는 범위여야 한다."""
    if not GAME_PATH.exists():
        raise HTTPException(status_code=404, detail=MISSING)
    return add_score(db, request, round_orders())
