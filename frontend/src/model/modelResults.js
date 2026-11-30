// 모델 성능 화면에 쓰는 결과 숫자. 다시 계산하지 않고 확정된 결과 문서의 값을 옮겨 둔다.
// 출처
// - docs/ml/time-split-results.md : 기간 분할, 피처 실험(valid), v3 test 평가, 확률 보정
// - docs/ml/horizon-replay.md      : 10분 예상 판매 (test)
// 결과 문서가 바뀌면 이 파일도 같이 고친다.

// 기간 분할 (2015년, UTC). 기록이 한 기간 안에만 있는 사용자만 썼다.
export const SPLIT = [
  { key: "train", label: "공부", period: "5~6월", detail: "모델 학습 · 상품 통계", users: 571684, days: 59 },
  { key: "valid", label: "보정", period: "7월", detail: "확률 보정 · 피처 선택", users: 341122, days: 31 },
  { key: "test", label: "시험", period: "8~9월", detail: "AI가 처음 보는 손님", users: 443653, days: 49 },
];
export const EXCLUDED = { users: 47720, share: 0.034, purchaseShare: 0.26 };

// test(8~9월) 핵심 지표. 이전 모델 = 조회 피처만 쓴 모델을 같은 기간 분할로 학습한 것.
export const HEADLINE = {
  top1: { model: 0.7543, mostViewed: 0.6864, previous: 0.6026 },
  precision: { model: 0.241, previous: 0.0468 },
  recall: { model: 0.4001, previous: 0.1654 },
  rocAuc: { model: 0.815, previous: 0.693 },
};

// AP를 단순 기준(평가 데이터의 구매 비율)으로 나눈 배수 (test)
export const AP_MULTIPLE = [
  { label: "단순 기준", detail: "아무 정보 없이 찍기", value: 1.0 },
  { label: "이전 모델", detail: "조회 기록만", value: 3.2 },
  { label: "지금 모델 (v3)", detail: "조회 + 장바구니 + 상품 통계", value: 14.6, chosen: true },
];

// 피처 묶음을 하나씩 더했을 때 (valid 7월).
// ap: 시점 가중 AP, firstAuc: 처음 본 상품을 구분하는 힘(첫 조회 시점 ROC-AUC)
// "조회만"의 AP는 담기만 한 상품이 후보에 들어가 장바구니 정보가 일부 섞인 값이라 실제보다 높다
// (조회 시점의 조회한 상품만 비교하면 0.027).
export const ADDING = [
  { label: "조회만", ap: 0.141, firstAuc: 0.693 },
  { label: "+ 장바구니", ap: 0.176, firstAuc: 0.701 },
  { label: "+ 상품 통계", ap: 0.193, firstAuc: 0.832, chosen: true },
  { label: "+ 시각·방문·과거 구매", ap: 0.194, firstAuc: 0.836 },
];

// 전체(모든 묶음)에서 하나씩 뺐을 때 AP가 줄어든 양 (valid 7월, 전체 AP 0.194)
export const REMOVING = {
  full: 0.194,
  rows: [
    { label: "장바구니", drop: 0.044 },
    { label: "상품 통계", drop: 0.014 },
    { label: "과거 구매", drop: 0.002 },
    { label: "시각·방문", drop: 0.001 },
  ],
};

// 확률 보정: 예측 확률 구간별 평균 예측과 실제 구매 비율 (test, %)
export const CALIBRATION = [
  { predicted: 0.26, actual: 0.39 },
  { predicted: 0.72, actual: 0.74 },
  { predicted: 1.32, actual: 1.26 },
  { predicted: 2.44, actual: 2.21 },
  { predicted: 3.94, actual: 3.41 },
  { predicted: 7.31, actual: 6.84 },
  { predicted: 16.48, actual: 16.31 },
  { predicted: 29.48, actual: 29.5 },
];

// 10분 예상 판매 (test, 10분 구간 6,929개 합계)
export const HORIZON = { expected: 3761.7, actual: 3427 };
