# Backend

FastAPI 기반 API 서버입니다. 체험 기록을 PostgreSQL에 저장하고, `ml/`의 구매 예측 모델로 예측한 결과를 화면에 내줍니다.

## 주요 기능

* 체험 세션 관리와 조회·결제 기록 저장
* 조회할 때마다 구매 확률 예측과 구매 의도 단계 판정 (사용자 맞춤 화면)
* 결제 후 결과 화면 예측 (결제하러 들어간 마지막 조회 1개는 빼고 계산)
* 판매자 대시보드: 쇼핑 중 고객의 단계별 인원, 상품별 예상 판매량, 확인해볼 점
* 피크타임 우선 처리 시뮬레이션 결과와 재생
* 구매 맞히기 게임(AI와 대결) 출제와 채점
* 판매자 대시보드 재생: 학습에 쓰지 않은 하루 기록의 1분별 대시보드 상태(v3 모델, 다음 10분 예상 판매)
* 시뮬레이션: 같은 시간대 실제 손님들의 쇼핑과 가게 전체 판매자 대시보드(v3 예측, 가정 재고와 알림)
* '판매자의 하루' 게임 데이터: 라운드 두 개(AI 없이, AI와 함께)용 실제 손님 기록과 v3 예측, 게임 규칙
* 모델 버전 자동 교체 (재시작 없음), 재학습용 체험 기록 내보내기

## 개발 원칙

* 결제(최종 선택) 정보가 모델 입력에 포함되지 않도록 합니다.
* 학습과 서비스에서 동일한 피처 계산 규칙을 사용합니다 (`ml/product_purchase`의 코드를 그대로 불러 씀).
* 모델 출력으로 하는 계산은 `ml/`에, 업무 규칙(재고, 인사이트 문구, 세션 만료, 게임 채점)과 데이터는 `backend/`에 둡니다.

## 개발 환경

* Python 3.14 (확인된 버전)
* FastAPI, Uvicorn, SQLModel
* PostgreSQL 17 (Docker)
* 모델 계산에 `ml/requirements.txt`의 패키지(LightGBM, pandas 등)도 필요합니다.

## 실행 방법

프로젝트 루트(`pickcast`)에서 실행합니다.

### 1. 환경변수 파일 만들기

처음 한 번만 합니다. `.env`는 커밋하지 않습니다.

```powershell
Copy-Item .env.example .env
```

`.env`를 열어 `POSTGRES_PASSWORD`를 채우고, `DATABASE_URL`의 `<POSTGRES_PASSWORD>` 자리에도 같은 값을 넣습니다.

### 2. DB 실행

Docker Desktop을 켠 뒤 실행합니다. 데이터는 Docker 볼륨에 남아서 컨테이너를 내렸다 올려도 유지됩니다.

```powershell
docker compose up -d
```

* DB: `127.0.0.1:15432` (5432는 Windows 예약 포트 범위와 겹쳐서 15432를 씁니다.)
* 테이블(`sessions`, `views`, `purchases`, `game_scores`)은 서버가 시작될 때 없는 것만 자동으로 만들어집니다.

### 3. 가상환경 활성화

백엔드는 `ml/product_purchase`의 모델 코드를 불러 쓰므로, ml과 같은 가상환경(`ml\.venv`)을 씁니다. 없으면 먼저 만듭니다(`python -m venv ml\.venv`).

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
ml\.venv\Scripts\Activate.ps1
```

### 4. 패키지 설치

```powershell
pip install -r ml\requirements.txt -r backend\requirements.txt
```

### 5. 서버 실행

```powershell
python -m uvicorn backend.app.main:app --reload
```

서버가 실행되면 다음 주소에서 확인할 수 있습니다.

* API 문서: `http://127.0.0.1:8000/docs`
* 상태 확인: `http://127.0.0.1:8000/health` → `"db": "connected"`가 나오면 DB 연결 정상

### 6. 테스트

DB나 서버 없이 실행됩니다.

```powershell
python -m unittest discover -s backend/tests -t . -v
```

## DB 확인

웹 화면(Adminer): `http://localhost:8080`

* 시스템: PostgreSQL
* 서버: `db`
* 사용자 / 비밀번호 / 데이터베이스: `.env`에 넣은 값

테스트 데이터를 모두 지우려면 볼륨째 삭제한 뒤 다시 실행합니다.

```powershell
docker compose down -v
docker compose up -d
```

## API

체험 한 번이 세션 하나입니다. 새로 시작하면 기록을 지우지 않고 새 세션을 만듭니다.

| API | 설명 |
|---|---|
| `POST /sessions` | 세션 생성. `previous_session_id`를 보내면 결제 없이 끝난 이전 세션을 `abandoned`로 닫음. `mode`는 `experience`(기본, 사람의 체험) 또는 `simulated`(가상 손님 스크립트) |
| `POST /sessions/{id}/views` | 조회 저장 후 이 세션의 조회만으로 예측한 확률과 구매 의도 단계 반환. 단계는 `views.stage`에도 저장 |
| `POST /sessions/{id}/purchases` | 결제 저장, 세션을 `purchased`로 닫음 |
| `GET /sessions/{id}/predictions` | 결과 화면용 예측과 확률 변화(`timeline`) |
| `GET /dashboard` | 판매자 대시보드. 지금 쇼핑 중인 세션의 상품별 예상 구매, 단계별 인원, 자주 비교되는 상품 쌍 |
| `GET /peak-simulation` | 피크타임 우선 처리 시뮬레이션 결과. 선착순·확률 우선·에이징의 test 비교와 valid·test α 곡선 |
| `GET /peak-simulation/windows` | 재생할 수 있는 시간대 목록 |
| `GET /peak-simulation/replay` | 시간대 하나를 한 방식으로 재생한 도착·처리·이탈 사건과 요약 |
| `GET /guess-game/start` | 구매 맞히기 게임(사람 vs AI) 시작. 난이도 1·2·3 문제 하나씩 (정답 제외) |
| `POST /guess-game/answer` | 고른 상품을 받아 정답과 AI 예측(후보별 확률 순위)을 돌려줌 |
| `GET /replay/days` | 판매자 대시보드 재생: 재생할 수 있는 날짜와 요약 |
| `GET /replay/days/{date}` | 하루치 재생 데이터: 1분별 대시보드 상태, 실제 기록, 다음 10분 실제 판매 |
| `GET /journeys` | 시뮬레이션: 시간 창과 화면 탭에 띄울 손님 목록·결과 요약 |
| `GET /journeys/store` | 시뮬레이션: 가게 전체 대시보드 (1분마다 예상 판매, 곧 팔릴 상품, 가정 재고·알림, 팔린 상품) |
| `GET /journeys/{id}` | 시뮬레이션: 손님 한 명의 행동별 기록과 그 순간 그 손님의 예측 |
| `GET /game` | '판매자의 하루' 게임: 카테고리, 규칙, 라운드별 손님 행동(게임 시각)과 행동 직후의 구매 확률 |
| `GET /game/scores` | 게임 랭킹 (합계 점수 높은 순, 기본 10개, `limit` 최대 50) |
| `POST /game/scores` | 게임 점수 등록 (닉네임, 라운드별 점수). 순위와 랭킹 반환 |

### 구매 의도 단계 (`stage`)

조회 API 응답의 `stage`는 사용자 맞춤 화면용입니다. 판단 규칙은 `ml/product_purchase/stage.py`에 있습니다.

```json
"stage": { "stage": "comparing", "items": ["A", "B"] }
```

| `stage` | 뜻 | `items` |
|---|---|---|
| `browsing` | 구경 중 | 빈 목록 |
| `comparing` | 고민 중 | 고민 중인 상품 2~3개 (비교 카드용) |
| `decided` | 살 마음 먹음 | 1위 상품 (구매 버튼 강조용) |
| `leaving` | 떠나려는 중 | 관심이 멀어지는 상품 (찜·가격 알림용) |

### 결과 화면 예측

구매하려면 상품 상세페이지를 거쳐야 해서, 구매 상품은 항상 마지막 조회가 됩니다. 이 조회까지 넣으면 "방금 본 상품"이라는 이유만으로 맞히게 되므로, 결과 API의 `prediction`은 결제하러 들어간 마지막 방문(마지막 구매 상품 조회 1개)을 빼고 계산합니다. 그 앞에서 같은 상품을 연달아 다시 본 조회는 결정 전부터의 관심이라 남깁니다.

* `excluded_views`: 뺀 조회 수
* `prediction`: 빼고 나서 남는 조회가 없으면 `null`
* `timeline`: 확률 변화는 결제 직전까지 전체를 보여줌

### 판매자 대시보드 (`/dashboard`)

마지막 조회가 최근 30분 안에 있는 `active` 세션을 "지금 쇼핑 중"으로 보고 모읍니다. 계산 함수는 `ml/product_purchase/dashboard.py`에 있습니다.

```json
{
  "generated_at": "2026-10-29T14:03:00+00:00",
  "active_sessions": 23,
  "active_window_minutes": 30,
  "products": [
    { "item_id": "DRESS-01", "viewers": 4, "expected": 0.05, "low": 0, "high": 0,
      "at_least_one": 0.049, "purchased": 1, "stock": 8 }
  ],
  "stages": { "browsing": 8, "comparing": 6, "decided": 5, "leaving": 4 },
  "compare_pairs": [ { "items": ["BOTTOM-03", "BOTTOM-04"], "sessions": 1 } ],
  "insights": []
}
```

| 필드 | 뜻 | 범위 |
|---|---|---|
| `products[].viewers` | 이 상품을 본 고객 수 | 쇼핑 중 세션 |
| `products[].expected`, `low`, `high` | 예상 구매 수와 90% 범위 | 쇼핑 중 세션 |
| `products[].at_least_one` | 1명 이상 살 확률 (정렬 기준) | 쇼핑 중 세션 |
| `products[].purchased` | 실제 결제 수 | 전체 누적 |
| `products[].stock` | 가상 재고 (`backend/app/inventory.py`) | 고정값 |
| `stages` | 단계별 세션 수 | 쇼핑 중 세션 |
| `compare_pairs` | 고민 중 세션이 비교한 상품 쌍 (상위 10개) | 쇼핑 중 세션 |
| `insights` | 규칙 기반 안내 문장 (아래 참고) | |

* 상품 48개가 모두 나오며, 아무도 안 본 상품은 0으로 채웁니다. 상품 이름·사진·가격은 프론트가 `item_id`로 `products.js`에서 찾습니다.
* 예상 구매 수는 기간 단위가 아니라 "지금 보는 고객 중 결국 몇 명이 살지"입니다. 확률이 작아 대부분 0.1개 미만이므로 화면에서는 `at_least_one`이 읽기 쉽습니다.

#### 인사이트 (`insights`)

대시보드 숫자 중 확인해볼 만한 것을 규칙으로 골라 문장으로 만듭니다 (`backend/app/insights.py`). 원인(가격, 사진 등)은 데이터에 없어서 추측하지 않고 "확인해볼 점"으로만 씁니다.

```json
{ "type": "comparing_pair", "items": ["DRESS-05", "DRESS-06"],
  "message": "DRESS-05과(와) DRESS-06을(를) 함께 고민 중인 고객이 3명입니다. ..." }
```

| 순서 | `type` | 조건 |
|---|---|---|
| 1 | `low_stock` | 보는 고객이 있는데 품절이거나 남은 재고(재고 − 결제 수)가 1개 이하 |
| 2 | `comparing_pair` | 같은 상품 쌍을 고민 중인 세션 2개 이상 |
| 3 | `weak_intent` | 본 고객 3명 이상인데 살 마음 먹은 고객 없음 |
| 4 | `leaving` | 같은 상품에서 멀어지는 세션 2개 이상 |

* 종류별 최대 2개, 전체 최대 5개입니다.
* 쇼핑 중 고객이 5명 미만이면 `too_few_sessions` 안내와 재고 안내만 나옵니다.
* 기준 숫자는 `INSIGHT_THRESHOLDS`에 모여 있습니다.
* 프론트는 `items`로 상품 이름을 찾아 카드에 쓸 수 있습니다.

### 대시보드 확인용 가상 손님

서버를 띄운 상태에서 실행하면 실제 API로 가상 손님의 쇼핑 기록을 만듭니다. 확률과 단계는 모두 실제 모델로 계산됩니다.

```powershell
python backend/scripts/seed_dashboard.py --shoppers 30
```

* `--purchase-rate`: 결제하고 떠나는 손님 비율 (기본 0.3). 나머지는 쇼핑 중으로 남습니다.
* `--seed`: 같은 손님 구성을 다시 만들 때 지정
* 30분이 지나면 쇼핑 중에서 빠지므로 다시 실행하면 됩니다. 데이터를 지우려면 `docker compose down -v`
* 가상 손님은 `mode = simulated`로 저장되어 대시보드에는 나오지만 재학습 데이터에는 쓰이지 않습니다.

### 피크타임 우선 처리 결과 (`/peak-simulation`)

시뮬레이션은 무거워 ml 쪽에서 미리 돌리고(`ml/product_purchase/peak_simulation.py`), 이 API는 저장된 요약 `ml/results/peak_simulation.json`을 그대로 돌려줍니다. 요청마다 파일을 읽어 결과가 바뀌어도 재시작할 필요가 없고, 파일이 없으면 404입니다. 방법과 해석은 `docs/ml/peak-simulation.md`에 있습니다.

```json
{
  "settings": { "chosen_alpha": 20.0, "overload": 1.5, "timeout_seconds": 10, ... },
  "test": {
    "fifo":     { "protected_buyer_rate": 0.571, "low_left_rate": 0.141, ... },
    "priority": { "protected_buyer_rate": 0.821, "low_left_rate": 0.455, ... },
    "aging":    { "protected_buyer_rate": 0.627, "low_left_rate": 0.174, ... }
  },
  "valid_alpha_curve": [ { "policy": "fifo", "alpha": 0.0, ... }, ... ]
}
```

| 필드 | 뜻 |
|---|---|
| `protected_buyer_rate` | 결국 산 고객 중 떠나지 않은 비율 (핵심 지표) |
| `low_left_rate` | 확률 낮은 고객(구경 수준) 중 떠난 비율 |
| `left_rate` | 전체 고객 중 떠난 비율 |
| `low_wait_mean` | 확률 낮은 고객 요청의 평균 대기(초) |
| `valid_alpha_curve`, `test_alpha_curve` | α별 결과. 구매 고객 보호와 확률 낮은 고객 이탈을 맞바꾸는 곡선 그래프용 (발표에는 test) |

### 피크타임 재생 (`/peak-simulation/windows`, `/peak-simulation/replay`)

몰리는 장면을 화면에서 재생하기 위한 API입니다. 저장된 시간대(`ml/results/peak_replay_windows.json`, test의 붐비는 1시간을 60초로 압축한 5개) 하나를 요청받은 방식으로 바로 재생합니다. 한 번에 5ms 안팎, 응답 50KB 정도입니다.

```
GET /peak-simulation/replay?window=3&policy=priority&alpha=0&overload=1.5
```

| 파라미터 | 뜻 | 기본 |
|---|---|---|
| `window` | 시간대 번호 (`/windows`) | 0 |
| `policy` | `fifo`(선착순) / `priority`(확률 우선) / `aging`(확률 우선 + 에이징) | `aging` |
| `alpha` | 에이징 계수. `aging`일 때만 쓰임 | 20 |
| `overload` | 과부하 배수 (1~5). 서버 처리량 = 평균 도착 ÷ 과부하 | 1.5 |

응답의 `events`는 시간 순서입니다.

| `event` | 필드 | 화면 |
|---|---|---|
| `arrive` | `t`, `user`, `score`(구매 확률 배수), `buyer`(결국 사는지) | 왼쪽 대기열에 손님 추가 |
| `served` | `t`, `user`, `wait` | 처리됨 |
| `left` | `t`, `user`, `buyer` | 10초 넘게 기다려 떠남 |
| `ignored` | `t`, `user` | 이미 떠난 손님의 요청 |
| `tick` | `t`, `queue`, `served`, `left` | 매초 현황 (대기열 길이, 누적 처리, 누적 이탈) 그래프 |

`summary`에는 고객 수, 구매 고객 수, 지킨 구매 고객 수, 떠난 고객 수, 처리 수가 있습니다.

* 선착순과 우선 처리를 나란히 보여줄 때는 `policy`만 바꿔 두 번 호출합니다. 같은 시간대는 같은 손님들입니다.
* **시간대 하나는 구매 고객이 7~8명뿐이라 결과가 크게 흔들립니다.** 선택한 α=20이 선착순보다 나쁜 시간대도 있습니다. 재생 화면은 처리되는 모습을 보여주는 용도로 쓰고, 효과는 `/peak-simulation`의 전체 결과로 보여주세요. `/windows` 응답의 `note`에 안내 문구가 있습니다.

### 구매 맞히기 게임 (`/guess-game`)

RetailRocket test 사용자의 실제 조회 기록을 보고 "이 사람이 산 상품"을 사람과 AI가 각자 맞히는 추가 체험입니다. test 사용자는 모델이 학습에서 보지 않은 사람들입니다. 문제는 ml 쪽에서 미리 만들고(`ml/product_purchase/guess_game.py`), 이 API는 `ml/results/guess_problems.json`을 요청마다 읽습니다. 파일이 없으면 404입니다.

`GET /guess-game/start`는 난이도 1·2·3 문제를 하나씩 무작위로 고릅니다. `seed`를 주면 같은 문제가 나옵니다.

```json
{
  "rounds": [
    {
      "problem_id": 12,
      "level": 1,
      "views": [{ "seconds": 0, "item_id": 437293 }, { "seconds": 95, "item_id": 309139 }],
      "items": [437293, 309139]
    }
  ],
  "seconds_per_round": 30,
  "ai_accuracy": { "1": { "problems": 84, "ai_hits": 81, "ai_rate": 0.9643 } },
  "settings": { "model_version": "product_purchase_v2" }
}
```

* `views`의 `seconds`는 첫 조회 후 경과 초, `items`는 본 상품을 처음 본 순서대로 중복 없이 담습니다. 정답은 보내지 않습니다.
* `ai_accuracy`는 난이도별 전체 문제에서 AI가 1순위로 맞힌 비율이고, `settings.model_version` 모델로 계산했습니다.

`POST /guess-game/answer`에 `{ "problem_id": 12, "pick": 437293 }`을 보내면 정답과 AI 결과를 돌려줍니다. 시간 안에 고르지 않았으면 `pick`을 빼고 보내고(오답 처리), 본 상품이 아닌 번호를 보내면 400입니다.

* `answer`, `correct`, `timed_out`: 정답과 사람의 결과
* `ai.pick`, `ai.correct`: AI 1순위와 정답 여부. AI는 지금 백엔드가 쓰는 모델로 계산합니다(`ai.model_version`).
* `ai.candidates`: 후보별 `rank`, `probability`, `lift`(한 번만 봤을 때 대비 배수), `facts`(조회 수, 재방문 수, 마지막 조회 후 경과 초), `reasons`(구매 쪽으로 가장 크게 기여한 요인 2개)
* 상품은 번호뿐이라, 화면에서는 쇼핑몰 상품 이미지를 임의로 붙여 보여주고 그렇다는 안내를 넣습니다.

### 판매자 대시보드 재생 (`/replay`)

시뮬레이션 화면용 API입니다. 학습에 쓰지 않은 test 기간(2015년 8월) 하루를 v3 모델로 1분 간격 계산한 재생 파일을 내줍니다. 파일은 ml 쪽에서 미리 만들고(`ml/product_purchase/build_replay.py`), 이 API는 `ml/results/replay/날짜.json`을 요청마다 읽습니다. 파일이 없으면 404, 날짜 형식이 틀리면 400입니다. 계산 방법과 정확도는 [10분 예상 판매량과 재생 파일](../docs/ml/horizon-replay.md)에 있습니다.

`GET /replay/days`는 날짜마다 `date`, `weekday`, `version`과 요약(`customers`, `events`, `purchases`, `expected_sales_10m_windows`, `known_before_purchase`, `top1_hits`)을 돌려줍니다. 지금은 2015-08-17(월, 구매가 많은 날)과 2015-08-07(금, 평범한 날)이 있습니다.

`GET /replay/days/2015-08-17`은 재생 파일 전체에 다음 10분 실제 판매를 붙여 돌려줍니다. 응답은 약 1MB이고 gzip으로 약 200KB입니다.

| 필드 | 내용 |
|---|---|
| `minutes`, `horizon_minutes`, `shopping_minutes` | 1,440분(하루), 예보 기간 10분, 쇼핑 중으로 볼 기간 30분 |
| `snapshots.shoppers`, `snapshots.carting` | 1분마다 최근 30분 안에 보거나 담은 고객 수, 담은 고객 수 |
| `snapshots.expected_next_10m` | 1분마다 다음 10분 예상 판매 합 (최근 24시간 안에 행동한 고객의 후보 상품) |
| `snapshots.top_items` | 1분마다 예상 판매 상위 10개 `[상품, 예상 판매, 1개 이상 팔릴 확률, 후보로 둔 고객 수]` |
| `events.rows` | 그날의 `[시작부터 초, 고객 번호, 종류(v 조회 / c 담기 / b 구매), 상품]` |
| `purchases.rows` | 구매마다 `[초, 고객, 상품, 확률, 순위, 후보 수, 예측 시점부터 분]`. 모델이 보지 못한 구매는 확률·순위가 `null` |
| `actual_next_10m` | 1분마다 그 뒤 10분 안에 실제로 팔린 수 (사용자·상품별 첫 구매) |
| `actual_known_next_10m` | 그중 산 직전에 모델이 후보로 보던 구매. `expected_next_10m`과 같은 대상이라 나란히 비교할 때 씁니다 |

* 시각은 UTC 자정부터의 초·분입니다. 고객 번호는 날짜마다 새로 매긴 번호입니다.
* 예측은 이미 들어와서 보거나 담은 고객 기준이라, 아직 들어오지 않은 고객의 판매(약 29%)는 예상에 없습니다. 화면에 "지금 쇼핑 중인 고객 기준"이라고 밝힙니다. `/days` 응답의 `note`에 안내 문구가 있습니다.
* test 사용자만 들어 있어 여러 기간에 걸친 고객(구매의 약 26%)은 빠져 있습니다.

### 시뮬레이션: 같은 시간대 손님들과 가게 전체 대시보드 (`/journeys`)

시뮬레이션 화면용 API입니다. test 기간의 붐비는 두 시간(2015-08-17 17:00~19:00 UTC, 동시에 쇼핑 중인 손님 최대 약 500명)을 같은 시계로 재생합니다. 화면 왼쪽은 손님 몇 명의 쇼핑 화면(탭으로 골라 봄), 오른쪽은 그 시간 가게 전체를 보는 판매자 대시보드입니다. 모델(v3)은 이 기간 기록을 학습·보정에 쓰지 않았습니다. 시각은 모두 시간 창 시작부터의 초(분)입니다.

* 탭에 띄울 손님은 `backend/scripts/build_journeys.py`가 원본(`ml/data/raw/events.csv`)에서 골라 `backend/app/data/journeys.json`에 저장합니다. 그 시간에 쇼핑한 test 고객 중 한 번의 방문(행동 사이 30분 이내, 행동 4~25개)이 시간 창 안에 다 들어 있는 고객을 유형별로 고정 시드 무작위 2명씩, 모두 6명 골랐습니다. AI가 맞혔는지 보고 고르지 않았습니다. 탭 번호는 들어온 순서입니다.
* 이전에 온 적 있는 손님이면 이전 기록(`history`)도 저장해 예측에 쓰고, 화면에는 이번 방문만 보여줍니다(`returning`).
* 예측은 서비스 버전(`current.json`)과 관계없이 조회·장바구니 입력 모델 **v3**로 합니다. 처음 요청할 때 계산해 두고, 파일이 바뀌면 다시 계산합니다.

| 유형 (`type`) | 기준 |
|---|---|
| `compare_buy` | 3개 이상 상품을 보고 담은 뒤 산 손님 |
| `cart_leave` | 담았지만 사지 않고 떠난 손님 |
| `quick_buy` | 3개 이하 상품만 보고 15분 안에 산 손님 |

`GET /journeys`는 `window`(`date`, `start`, `start_minute`, `minutes`)와 손님마다 `id`, `type`, `label`, `returning`, `steps`(행동 수), `enter_second`, `leave_second`, `bought`(산 상품), `ai_top1`(산 상품 중 구매 바로 전에 AI가 1순위로 꼽은 수)을 돌려줍니다.

`GET /journeys/store`는 가게 전체 대시보드입니다. 같은 날 재생 파일(`ml/results/replay/2015-08-17.json`, `GET /replay/days/{date}`와 같은 데이터)에서 시간 창만 잘라, 가정 재고와 알림을 붙입니다(`app/store_simulation.py`). 응답은 약 50KB입니다.

| 필드 | 내용 |
|---|---|
| `shoppers`, `carting` | 1분마다 최근 30분 안에 보거나 담은 손님 수, 담은 손님 수 |
| `expected_next_10m` | 1분마다 다음 10분 예상 판매 합 |
| `actual_known_next_10m` | 1분마다 그 뒤 10분 안에 실제로 팔린 수 (AI가 보던 손님의 구매) |
| `top_items` | 1분마다 곧 팔릴 상품 10개 `[상품, 예상 판매, 1개 이상 팔릴 확률, 보고 있는 손님 수, 남은 재고, 상태]` |
| `sales` | 시간 창 안에서 팔린 상품: `second`, `item_id`, `customer`(재생 파일의 고객 번호), `probability`, `rank`(산 직전 AI 순위, 못 봤으면 `null`) |
| `initial_stock`, `stock_rule` | 팔린 상품의 처음 재고, 재고 가정과 알림 규칙 문장 |

* **재고는 데이터에 없어 가정한 값입니다.** 상품 번호로 정한 1~5개에서 시작하고, 시간 창 안에서 실제로 팔리면 줄어듭니다. 시뮬레이션에서는 채우지 않습니다.
* 상태: `soldout`(남은 재고 0), `refill`(남은 재고 2개 이하이고 10분 안에 1개 이상 팔릴 확률 10% 이상), `ok`
* 예측은 이미 들어와서 보거나 담은 손님 기준이라 아직 들어오지 않은 손님의 구매는 예상에 없습니다. 응답의 `note`에 안내 문구가 있습니다.

`GET /journeys/2`의 `steps`는 그 손님의 이번 방문 행동 순서입니다.

| 필드 | 내용 |
|---|---|
| `second`, `event`, `item_id` | 시간 창 시작부터 초, `view` / `addtocart` / `transaction`, 상품 번호 |
| `dwell_seconds` | 다음 행동까지 걸린 시간(그 화면에 머문 시간). 마지막 행동은 `null` |
| `dashboard.candidates` | 그 행동 직후 이 손님의 후보 상품별 `probability`(이후 언젠가 살 확률), `rank`, `decision`(임계값 `threshold` 이상이면 구매 예상), `carted`, `within_10m`(앞으로 10분 안에 살 확률), `reasons` |
| `dashboard.purchased` | 지금까지 산 상품 (후보에서 빠짐) |

* `reasons`는 확률에 가장 크게 기여한 피처 3개입니다. `label`(한글 이름), `value`(피처 값, 시간 피처는 초, 값이 없으면 `null`), `contribution`(SHAP 기여도, 양수면 구매 쪽)입니다.
* `outcomes`는 산 상품마다 구매 바로 앞 행동 직후의 순위·확률(`rank_before`, `probability_before`), 결제하러 들어간 행동을 뺀 순위(`rank_excluding_checkout`), 구매 전 몇 초 동안 계속 1순위였는지(`top1_seconds_before`)입니다.
* 상품은 번호뿐이라 화면에서는 상품 이미지를 임의로 붙이고 그렇다는 안내를 넣습니다. `/journeys` 응답의 `note`에 안내 문구가 있습니다.

### '판매자의 하루' 게임 (`/game`)

1인 쇼핑몰 포장 타이쿤 게임용 API입니다. 실제 손님의 결제가 주문으로 들어오면 플레이어가 박스를 접고, 물건을 넣고, 테이프와 송장을 붙여 발송합니다. 게임은 두 라운드입니다.

* 1라운드 "AI 없이": 주문이 들어와야 알 수 있습니다.
* 2라운드 "AI와 함께": 접속 중 손님의 AI 구매 확률이 기준 이상이면 "곧 들어올 주문" 카드가 뜨고, 한가할 때 미리 포장해 둘 수 있습니다. 그 상품 주문이 들어오면 미리 포장한 상자로 바로 발송됩니다.
* 마지막 주문까지 처리하면 라운드가 일찍 끝나고, 남은 시간은 점수로 바꿉니다.
* 끝 화면에서 두 라운드를 비교해 "예측이 있으면 주문이 몰릴 때를 미리 대비할 수 있다"를 보여주고, 닉네임으로 랭킹에 등록합니다.

손님 기록

* `backend/scripts/build_game.py`가 원본(`ml/data/raw/events.csv`)에서 골라 `backend/app/data/game.json`에 저장합니다. 모델(v3)이 학습·보정에 쓰지 않은 test 기간 고객 중 기록 전체가 한 번의 방문(행동 4~25개, 첫 행동이 조회)인 고객을 유형별로 고정 시드 무작위로 골랐습니다.
* 라운드마다 다른 손님을 같은 구성으로 씁니다(앞 라운드에서 외운 것이 도움이 되지 않게): 담고 산 손님 13명(`buy`), 담고 안 산 손님 8명(`cart_leave`), 둘러보기만 한 손님 8명(`browse`). 주문은 1라운드 14건, 2라운드 15건입니다(한 손님이 여러 개를 산 경우 포함).
* 서로 다른 날 온 손님을 라운드마다 60초에 모았습니다(같은 시간에 왔다고 가정). 손님마다 행동 순서는 그대로 두고, 행동 사이 간격을 log로 눌러 짧게 줄였습니다.
* 실제 쇼핑몰처럼 "조용하다가 주문이 몰리는" 장면을 만들려고 들어오는 시각을 정했습니다. 사는 손님은 결제가 7초, 11초(결제까지 짧은 두 명)와 18~38초 구간에 오게 들어오고, 담은 뒤 결제까지 AI가 미리 알려줄 시간이 있게 26~34초 머뭅니다(이른 두 명은 10~16초). 사지 않는 손님은 0~35초에 들어와 10~16초 머뭅니다. 그래서 주문은 초반 2건 뒤 20초 무렵부터 몰리고, 마지막 주문은 50초 전에 들어옵니다. 라운드는 70초라 끝 10초는 밀린 주문을 정리하는 시간입니다.
* 카테고리는 실제 상품 정보가 없어 상품 번호로 정해 나눈 값입니다(상의·하의·아우터·원피스·신발·가방, 쇼핑몰 카테고리 키와 같음).
* 예측은 실제 시각(첫 행동부터 초)으로 v3가 계산합니다(시뮬레이션 API와 같은 계산). 처음 요청할 때 계산해(몇 초) 두고, 파일이 바뀌면 다시 계산합니다.

응답

| 필드 | 내용 |
|---|---|
| `categories` | 카테고리 키와 이름 |
| `rules` | 게임 규칙: 라운드 70초, 라운드별 AI 표시(`round_ai`), 주문 대기 25초, 포장 클릭 수(박스 접기 2번, 테이프 1번), "곧 들어올 주문" 카드 기준 확률 0.2, 점수(발송 +100, 미리 포장한 상자로 발송 +50, 취소 −50, 끝에 남은 미리 포장 상자 −20, 일찍 끝냈을 때 남은 1초 +10), 별점 기준 |
| `rounds` | 라운드마다 `ai`(AI 예측을 보여주는지), `customers`, `orders_by_category` |
| `customers` | 손님마다 `id`(라운드 안 번호), `type`, `arrive`, `leave`(게임 초), `steps` |
| `steps` | 행동마다 `t`(게임 초), `event`, `item_id`, `category`, `candidates`(그 행동 직후 이 손님의 후보 상품별 `item_id`, `category`, `probability`) |

* 규칙과 배치 숫자는 두 라운드 데이터로 가상 플레이(클릭 한 번에 0.5~0.9초, 끌어 놓기는 클릭 2배, AI 라운드에서는 한가할 때 확률 높은 카드부터 미리 포장)를 돌려 정했습니다. 클릭 0.5초 기준 1라운드(AI 없이) 14건 중 11건 발송 1,020점, 2라운드(AI와 함께) 15건 중 14건 발송 1,680점이었습니다. AI 없이 했을 때 2라운드 난이도는 1라운드와 비슷합니다(같은 손 빠르기에서 1,100점).
* 게임 규칙 숫자는 여기(`RULES`)에서 바꿉니다.

랭킹 (`/game/scores`)

* `POST /game/scores`에 `{ "nickname": "피크캐스트", "round1": 1020, "round2": 1680 }`을 보내면 `game_scores` 테이블에 저장하고 `{ id, rank, total, scores }`를 돌려줍니다. `scores`는 TOP 10입니다.
* 닉네임은 앞뒤·연속 공백을 정리한 뒤 1~10자여야 하고, 라운드 점수는 그 라운드에서 나올 수 있는 범위(모든 주문 취소 ~ 모든 주문을 미리 포장 상자로 발송하고 시간 보너스까지)여야 합니다. 아니면 400입니다.
* 순위는 합계 점수로 정합니다. 같은 점수는 같은 순위이고, 목록에서는 먼저 등록한 기록이 위에 옵니다.
* 점수는 화면이 계산해 보내므로 서버가 플레이를 다시 확인하지는 않습니다(전시용 랭킹).


## 재학습용 체험 기록 내보내기

DB의 조회·결제 기록을 세션 정보와 함께 CSV로 내보냅니다. 서버 없이 DB만 켜져 있으면 됩니다. ml 쪽에서 이 파일을 정제해 학습 데이터로 바꿉니다 (`ml/README.md`의 "체험 데이터로 학습 데이터 만들기").

```powershell
python backend/scripts/export_sessions.py                          # ml/data/experience/exports/sessions-<시각>.csv
python backend/scripts/export_sessions.py --output exports/a.csv   # 저장 위치 지정
```

| 칸 | 내용 |
|---|---|
| `session_id` | 세션 ID |
| `event` | `view` 또는 `purchase` |
| `item_id`, `timestamp` | 상품 ID, 시각(ms) |
| `status` | `purchased` / `abandoned` / `active` |
| `kind` | 결제 종류 (`virtual`: 체험의 가상 선택). 조회는 빈칸 |
| `mode` | `experience` / `simulated` |

* 모든 세션을 내보내고, 무엇을 학습에 쓸지는 ml 쪽 정제 기준이 정합니다.
* 결제 없이 탭을 닫은 세션은 DB에서 계속 `active`로 남습니다. 마지막 기록 후 60분(`EXPIRE_AFTER_MINUTES`)이 지난 `active` 세션은 내보낼 때 `abandoned`로 봅니다. DB 값은 바꾸지 않습니다.
* 기본 저장 위치(`ml/data/`)는 Git에 올라가지 않습니다.

## 재학습 한 번 실행

내보내기와 ml 재학습 파이프라인을 한 번에 실행합니다. 배포 후 서버의 주기 실행(cron 등)에는 이 명령 하나만 등록하면 됩니다.

```powershell
python backend/scripts/run_retrain.py              # 스위치(ml/pipeline_config.json)에 따라 실행
python backend/scripts/run_retrain.py --dry-run    # 스위치와 상관없이 평가까지만
```

* 재학습 여부(`retrain_enabled`)와 자동 반영(`auto_release`)은 파이프라인이 `ml/pipeline_config.json`을 보고 정합니다. 스위치가 꺼져 있으면 내보내기만 하고 멈춥니다.
* 종료 코드: 정상적으로 멈추면(스위치 꺼짐, 세션 부족, 등록 기준 미통과, 등록, 반영) 0, DB 연결 실패 등 오류면 1
* 처음 한 번 `python ml/product_purchase/pipeline.py --build-reference`로 참조 파일을 만들어야 합니다 (`ml/README.md` 참고).

## 모델 자동 교체

백엔드는 `ml/models/current.json`이 가리키는 모델 버전을 씁니다 (`backend/app/ml.py`).

* 5초(`CHECK_EVERY_SECONDS`)마다 `current.json`을 확인해, 버전이 바뀌었으면 **재시작 없이** 새 모델을 불러옵니다. `release.py use`로 바꾸거나 파이프라인이 자동 반영하면 몇 초 안에 적용됩니다.
* 새 버전을 불러오다 실패하면(폴더가 깨졌다든지) 이전 모델을 계속 쓰고, 이유를 `/health`의 `model_error`에 보여줍니다.
* 지금 쓰는 버전은 `/health`의 `model_version`에서 확인할 수 있고, 새 세션의 `model_version`에도 기록됩니다.
* 한 요청 안에서는 모델을 한 번만 꺼내 같은 버전으로 계산합니다.
