// '판매자의 하루' 게임 진행 계산. 화면(GamePage.jsx)과 나눠 둔다. 규칙 숫자는 GET /game의 rules를 쓴다.
//
// 1인 쇼핑몰 포장 게임, 두 라운드(AI 없이 / AI와 함께). 라운드마다 실제 손님의 결제가 주문으로 들어온다.
// 주문 포장: 주문 고르기 → 박스 접기(fold_clicks번) → 선반에서 물건 넣기 → 테이프(tape_clicks번) → 송장 붙이기(발송)
// 미리 포장(AI 라운드): "곧 들어올 주문" 카드 고르기 → 박스 접기 → 물건 넣기 → 테이프 → 미리 포장 선반에 둔다.
//   그 카테고리 주문을 고르면 선반의 상자를 작업대로 가져와 송장만 붙이면 발송된다 (보너스 score_instant).
// 주문은 order_wait_seconds 안에 작업대로 가져오지 않으면 취소된다 (작업대에 올린 주문은 기다려 준다).

// 한 라운드의 주문(실제 손님의 구매) 목록: 시각 순서, 번호는 1부터
export function ordersOf(round) {
  return round.customers
    .flatMap((c) =>
      c.steps.filter((s) => s.event === "transaction").map((s) => ({ t: s.t, customer: c.id, category: s.category }))
    )
    .sort((a, b) => a.t - b.t)
    .map((o, i) => ({ ...o, id: i + 1 }));
}

export function createRound() {
  return {
    t: 0,
    orders: [], // 들어온 주문: {id, t, customer, category, deadline, status: waiting | packing | shipped | canceled, shippedAt}
    nextOrder: 0,
    bench: null, // 작업대: {kind: order | pre, orderId | customer, category, folds, placed, tapes, fromShelf}
    boxes: {}, // 미리 포장한 상자: 카테고리별 개수
    usedCards: [], // 이미 미리 포장한 손님 (같은 손님 카드는 다시 띄우지 않는다)
    shipped: 0,
    instant: 0, // 미리 포장한 상자로 발송한 주문
    canceled: 0,
    prepacked: 0,
    log: [], // 화면 알림: {t, kind: order | shipped | canceled | prepacked, category, orderId, fromShelf}
  };
}

// state를 toT 시각까지 진행한다: 새 주문, 기다리다 취소된 주문
export function advance(state, orders, rules, toT) {
  let next = { ...state, t: toT };
  let index = next.nextOrder;
  if (index < orders.length && orders[index].t <= toT) {
    const added = [];
    const log = [...next.log];
    while (index < orders.length && orders[index].t <= toT) {
      const o = orders[index];
      added.push({ id: o.id, t: o.t, customer: o.customer, category: o.category, deadline: o.t + rules.order_wait_seconds, status: "waiting" });
      log.push({ t: o.t, kind: "order", category: o.category, orderId: o.id });
      index += 1;
    }
    next = { ...next, log, orders: [...next.orders, ...added], nextOrder: index };
  }
  const expired = next.orders.filter((o) => o.status === "waiting" && o.deadline <= toT);
  if (expired.length) {
    const ids = new Set(expired.map((o) => o.id));
    next = {
      ...next,
      orders: next.orders.map((o) => (ids.has(o.id) ? { ...o, status: "canceled" } : o)),
      canceled: next.canceled + expired.length,
      log: [...next.log, ...expired.map((o) => ({ t: o.deadline, kind: "canceled", category: o.category, orderId: o.id }))],
    };
  }
  return next;
}

// 손님 한 명의 t초 상태: 아직 안 옴 / 접속 중(지금 행동) / 나감
export function customerAt(customer, t) {
  if (t < customer.arrive) return { status: "waiting" };
  if (t > customer.leave) return { status: "left" };
  let index = 0;
  while (index + 1 < customer.steps.length && customer.steps[index + 1].t <= t) index += 1;
  return { status: "inside", step: customer.steps[index], index };
}

// AI "곧 들어올 주문" 카드: 접속 중 손님의 가장 유력한 후보 상품 구매 확률이 기준 이상이면 (확률 높은 순)
export function forecastCards(round, state, rules) {
  const cards = [];
  for (const customer of round.customers) {
    if (state.usedCards.includes(customer.id)) continue;
    const at = customerAt(customer, state.t);
    if (at.status !== "inside" || at.step.event === "transaction") continue;
    let best = null;
    for (const c of at.step.candidates) if (!best || c.probability > best.probability) best = c;
    if (best && best.probability >= rules.forecast_threshold) {
      cards.push({ customer: customer.id, category: best.category, probability: best.probability, event: at.step.event });
    }
  }
  return cards.sort((a, b) => b.probability - a.probability);
}

// 지금 작업대에서 할 일: pick(고르기) | fold | place | tape | label(송장 붙이기, 주문 포장일 때)
export function nextStep(state, rules) {
  const b = state.bench;
  if (!b) return "pick";
  if (b.folds < rules.fold_clicks) return "fold";
  if (!b.placed) return "place";
  if (b.tapes < rules.tape_clicks) return "tape";
  return "label";
}

// 주문을 작업대로 가져온다. 그 상품의 미리 포장 상자가 있으면 그 상자를 쓴다 (송장만 붙이면 된다).
export function pickOrder(state, orderId, rules) {
  const order = state.orders.find((o) => o.id === orderId);
  if (state.bench || !order || order.status !== "waiting") return state;
  const orders = state.orders.map((o) => (o.id === orderId ? { ...o, status: "packing" } : o));
  if (state.boxes[order.category] > 0) {
    return {
      ...state,
      orders,
      boxes: { ...state.boxes, [order.category]: state.boxes[order.category] - 1 },
      bench: { kind: "order", orderId, category: order.category, folds: rules.fold_clicks, placed: true, tapes: rules.tape_clicks, fromShelf: true },
    };
  }
  return { ...state, orders, bench: { kind: "order", orderId, category: order.category, folds: 0, placed: false, tapes: 0, fromShelf: false } };
}

// "곧 들어올 주문" 카드를 골라 미리 포장을 시작한다
export function pickCard(state, card) {
  if (state.bench || state.usedCards.includes(card.customer)) return state;
  return {
    ...state,
    usedCards: [...state.usedCards, card.customer],
    bench: { kind: "pre", customer: card.customer, category: card.category, folds: 0, placed: false, tapes: 0, fromShelf: false },
  };
}

// 박스를 누름: 접기 / 테이프 중 지금 단계를 한다. 미리 포장은 테이프까지 붙이면 선반으로 간다.
export function clickBox(state, rules) {
  const step = nextStep(state, rules);
  const b = state.bench;
  if (step === "fold") return { ...state, bench: { ...b, folds: b.folds + 1 } };
  if (step !== "tape") return state;
  const bench = { ...b, tapes: b.tapes + 1 };
  if (b.kind === "pre" && bench.tapes >= rules.tape_clicks) {
    return {
      ...state,
      bench: null,
      boxes: { ...state.boxes, [b.category]: (state.boxes[b.category] ?? 0) + 1 },
      prepacked: state.prepacked + 1,
      log: [...state.log, { t: state.t, kind: "prepacked", category: b.category }],
    };
  }
  return { ...state, bench };
}

// 선반의 물건을 박스에 넣는다. 결과: ok | not-now(넣을 단계가 아님) | wrong(주문한 상품이 아님)
export function placeItem(state, category, rules) {
  if (nextStep(state, rules) !== "place") return { state, result: "not-now" };
  if (state.bench.category !== category) return { state, result: "wrong" };
  return { state: { ...state, bench: { ...state.bench, placed: true } }, result: "ok" };
}

// 송장을 박스에 붙인다 (주문 포장의 마지막 단계): 발송
export function attachLabel(state, rules) {
  const b = state.bench;
  if (nextStep(state, rules) !== "label" || b.kind !== "order") return state;
  return {
    ...state,
    bench: null,
    shipped: state.shipped + 1,
    instant: state.instant + (b.fromShelf ? 1 : 0),
    orders: state.orders.map((o) => (o.id === b.orderId ? { ...o, status: "shipped", shippedAt: state.t } : o)),
    log: [...state.log, { t: state.t, kind: "shipped", category: b.category, orderId: b.orderId, fromShelf: b.fromShelf }],
  };
}

export function score(state, rules) {
  const leftBoxes = Object.values(state.boxes).reduce((a, b) => a + b, 0);
  const unfinished = state.orders.filter((o) => o.status === "waiting" || o.status === "packing").length;
  const waits = state.orders.filter((o) => o.status === "shipped").map((o) => o.shippedAt - o.t);
  return {
    shipped: state.shipped,
    instant: state.instant,
    canceled: state.canceled,
    unfinished,
    leftBoxes,
    prepacked: state.prepacked,
    averageWait: waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : null,
    points:
      state.shipped * rules.score_sold +
      state.instant * rules.score_instant +
      state.canceled * rules.score_missed +
      leftBoxes * rules.score_left_box,
  };
}

// 별점 0~3: 점수를 "모든 주문을 발송한 점수"로 나눈 비율로 정한다
export function stars(points, orderCount, rules) {
  const ratio = points / (orderCount * rules.score_sold);
  return rules.stars.filter((cut) => ratio >= cut).length;
}
