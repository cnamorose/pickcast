import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { fetchGame } from "../api/game";
import {
  advance,
  attachLabel,
  clickBox,
  createRound,
  forecastCards,
  nextStep,
  ordersOf,
  pickCard,
  pickOrder,
  placeItem,
  score,
  stars,
} from "./gameEngine";
import "./game.css";

// '판매자의 하루': 1인 쇼핑몰 포장 게임, 두 라운드.
// 1라운드 "AI 없이": 주문이 들어와야 알 수 있다. 2라운드 "AI와 함께": AI가 "곧 들어올 주문"을 알려줘서 한가할 때 미리 포장한다.
// 물건과 송장은 끌어다(드래그) 박스에 넣고 붙인다. 끝 화면에서 두 라운드를 비교해 예측이 왜 필요한지 보여준다.
// 손님 행동과 AI 예측은 실제 기록과 v3 예측이다 (GET /game). 계산은 gameEngine.js.

const ICON = { TOP: "👕", BOTTOM: "👖", OUTER: "🧥", DRESS: "👗", SHOES: "👟", BAG: "👜" };
const FACES = ["🧑", "👩", "👨", "🧒", "👵", "👱‍♀️", "🧔", "👩‍🦰", "👨‍🦱", "👧", "🧑‍🦳", "👦"];
const CARD_ACTION = { view: "보는 중", addtocart: "🛒 장바구니에 담음" };
const COUNTDOWN = 3;
const FLASH_SECONDS = 1.6;
const SHOWN_CARDS = 4;
const DROP_MARGIN = 40; // 박스 둘레 이만큼(px) 안에 놓아도 넣은 것으로 본다

export default function GamePage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // intro → round-intro → countdown → play → round-result → (2라운드) round-intro … → round-result(끝 화면)
  const [phase, setPhase] = useState("intro");
  const [roundIndex, setRoundIndex] = useState(0);
  const [count, setCount] = useState(COUNTDOWN);
  const [game, setGame] = useState(null);
  const [results, setResults] = useState([]);
  const [drag, setDrag] = useState(null); // 끌고 있는 것: {kind: item | label, category, x, y}
  const [oops, setOops] = useState(null); // 다른 물건을 넣으려 함: {category, at}
  const startedAt = useRef(0);
  const gameRef = useRef(null);
  const boxRef = useRef(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    fetchGame().then(setData).catch((err) => setError(err.message));
  }, []);

  const round = data?.rounds[roundIndex];
  const orders = useMemo(() => (round ? ordersOf(round) : []), [round]);

  function openRound(index) {
    const fresh = createRound();
    gameRef.current = fresh;
    setGame(fresh);
    setDrag(null);
    setOops(null);
    setRoundIndex(index);
    setPhase("round-intro");
  }

  function restart() {
    setResults([]);
    openRound(0);
  }

  function startCountdown() {
    setCount(COUNTDOWN);
    setPhase("countdown");
  }

  // 3, 2, 1
  useEffect(() => {
    if (phase !== "countdown") return undefined;
    if (count === 0) {
      startedAt.current = performance.now();
      setPhase("play");
      return undefined;
    }
    const timer = setTimeout(() => setCount((c) => c - 1), 800);
    return () => clearTimeout(timer);
  }, [phase, count]);

  // 게임 진행: 실제 시간 1초 = 게임 1초
  useEffect(() => {
    if (phase !== "play") return undefined;
    let frame;
    const tick = (now) => {
      const t = Math.min(data.rules.round_seconds, (now - startedAt.current) / 1000);
      const next = advance(gameRef.current, orders, data.rules, t);
      gameRef.current = next;
      setGame(next);
      if (t >= data.rules.round_seconds) {
        setDrag(null);
        setResults((list) => [...list, { ai: round.ai, orders: orders.length, ...score(next, data.rules) }]);
        setPhase("round-result");
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, data, orders, round]);

  // 플레이 중 행동: 지금 상태에 적용하고 화면에 반영한다
  function act(change) {
    if (phaseRef.current !== "play") return;
    const next = change(gameRef.current);
    if (next !== gameRef.current) {
      gameRef.current = next;
      setGame(next);
    }
  }

  // 끌어 놓기: 박스 위(둘레 포함)에 놓으면 물건 넣기 / 송장 붙이기
  const dropRef = useRef(null);
  dropRef.current = (dragged, x, y) => {
    const rect = boxRef.current?.getBoundingClientRect();
    const onBox =
      rect &&
      x >= rect.left - DROP_MARGIN &&
      x <= rect.right + DROP_MARGIN &&
      y >= rect.top - DROP_MARGIN &&
      y <= rect.bottom + DROP_MARGIN;
    if (!onBox || phaseRef.current !== "play") return;
    if (dragged.kind === "item") {
      const { state, result } = placeItem(gameRef.current, dragged.category, data.rules);
      if (result === "wrong") setOops({ category: dragged.category, at: gameRef.current.t });
      act(() => state);
    } else {
      act((s) => attachLabel(s, data.rules));
    }
  };

  const dragRef = useRef(null);
  dragRef.current = drag;
  useEffect(() => {
    if (!drag) return undefined;
    const move = (e) => setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY } : d));
    const up = (e) => {
      const dragged = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (dragged) dropRef.current(dragged, e.clientX, e.clientY);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [drag !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  function startDrag(e, kind, category) {
    if (phaseRef.current !== "play") return;
    e.preventDefault();
    setDrag({ kind, category, x: e.clientX, y: e.clientY });
  }

  if (error) {
    return (
      <div className="gm-page gm-page-center">
        <p className="gm-message">게임을 불러오지 못했어요: {error}</p>
        <Link to="/" className="gm-home">
          ← 처음으로
        </Link>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="gm-page gm-page-center">
        <p className="gm-message">쇼핑몰 문을 여는 중이에요…</p>
      </div>
    );
  }

  const rules = data.rules;
  const state = game ?? createRound();
  const now = score(state, rules);
  const step = nextStep(state, rules);
  const cards = round.ai ? forecastCards(round, state, rules) : [];
  const shownOops = oops && state.t - oops.at < FLASH_SECONDS ? oops : null;
  const benchOrder = state.bench?.kind === "order" ? state.orders.find((o) => o.id === state.bench.orderId) : null;

  return (
    <div className={drag ? "gm-page gm-dragging" : "gm-page"}>
      <header className="gm-topbar">
        <Link to="/" className="gm-back" aria-label="처음으로">
          ←
        </Link>
        <h1>📦 판매자의 하루</h1>
        <span className={round.ai ? "gm-round gm-round-ai" : "gm-round"}>
          {roundIndex + 1}라운드 · {round.ai ? "🤖 AI와 함께" : "AI 없이"}
        </span>
        <div className="gm-timer" aria-label="남은 시간">
          <i style={{ width: `${(1 - state.t / rules.round_seconds) * 100}%` }} />
          <span>⏱ {Math.ceil(rules.round_seconds - state.t)}초</span>
        </div>
        <div className="gm-score">
          <span>발송 {state.shipped}</span>
          <span>취소 {state.canceled}</span>
          <b>{now.points.toLocaleString()}점</b>
        </div>
      </header>

      <div className="gm-board">
        <OrderPanel
          round={round}
          state={state}
          rules={rules}
          cards={cards}
          onPickOrder={(id) => act((s) => pickOrder(s, id, rules))}
          onPickCard={(card) => act((s) => pickCard(s, card))}
        />
        <Workbench
          data={data}
          ai={round.ai}
          state={state}
          step={step}
          order={benchOrder}
          oops={shownOops}
          drag={drag}
          boxRef={boxRef}
          onBox={() => act((s) => clickBox(s, rules))}
          onDragItem={(e, category) => startDrag(e, "item", category)}
          onDragLabel={(e) => startDrag(e, "label", state.bench.category)}
        />
      </div>

      <p className="gm-footnote">{data.note}</p>

      {drag && (
        <div className="gm-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {drag.kind === "item" ? <span className="gm-ghost-item">{ICON[drag.category]}</span> : <ShippingLabel order={benchOrder} data={data} />}
        </div>
      )}

      {phase === "intro" && <Intro rules={rules} onStart={() => openRound(0)} />}
      {phase === "round-intro" && <RoundIntro index={roundIndex} ai={round.ai} rules={rules} onStart={startCountdown} />}
      {phase === "countdown" && <div className="gm-countdown">{count || "시작!"}</div>}
      {phase === "round-result" && roundIndex + 1 < data.rounds.length && (
        <RoundResult index={roundIndex} result={results[roundIndex]} nextAi={data.rounds[roundIndex + 1].ai} onNext={() => openRound(roundIndex + 1)} />
      )}
      {phase === "round-result" && roundIndex + 1 === data.rounds.length && results.length === data.rounds.length && (
        <Final results={results} rules={rules} onRetry={restart} />
      )}
    </div>
  );
}

function labelOf(data, key) {
  return data.categories.find((c) => c.key === key)?.label ?? key;
}

// 왼쪽: AI 예측(곧 들어올 주문)과 들어온 주문
function OrderPanel({ round, state, rules, cards, onPickOrder, onPickCard }) {
  const open = state.orders.filter((o) => o.status === "waiting" || o.status === "packing");
  const canceled = state.log.filter((n) => n.kind === "canceled" && state.t - n.t < FLASH_SECONDS * 1.5);
  const fresh = new Set(state.log.filter((n) => n.kind === "order" && state.t - n.t < FLASH_SECONDS).map((n) => n.orderId));
  const busy = Boolean(state.bench);

  return (
    <section className="gm-panel" aria-label="주문">
      <div className={round.ai ? "gm-forecast" : "gm-forecast gm-forecast-off"}>
        <div className="gm-forecast-head">
          🔮 곧 들어올 주문 {round.ai && <small>AI 예측</small>}
        </div>
        {round.ai ? (
          <ul>
            {cards.slice(0, SHOWN_CARDS).map((card) => (
              <li key={card.customer}>
                <button className="gm-card" onClick={() => onPickCard(card)} disabled={busy}>
                  <span className="gm-card-face">{FACES[card.customer % FACES.length]}</span>
                  <span className="gm-card-text">
                    <b>
                      {ICON[card.category]} 살 확률 {Math.round(card.probability * 100)}%
                    </b>
                    <small>{CARD_ACTION[card.event] ?? ""}</small>
                  </span>
                  <span className="gm-card-go">미리 포장</span>
                </button>
              </li>
            ))}
            {cards.length === 0 && <li className="gm-empty">살 것 같은 손님을 찾는 중…</li>}
          </ul>
        ) : (
          <p className="gm-forecast-none">AI 예측이 없어요. 주문이 들어와야 알 수 있어요.</p>
        )}
      </div>

      <div className="gm-orders">
        <div className="gm-orders-head">
          🔔 들어온 주문 <em>{open.length}건</em>
        </div>
        {canceled.map((n) => (
          <p key={`c${n.orderId}`} className="gm-flash gm-flash-bad">
            😡 주문 #{n.orderId} 너무 늦어서 취소 <b>{rules.score_missed}</b>
          </p>
        ))}
        <ul>
          {open.map((o) => {
            const left = Math.max(0, o.deadline - state.t);
            const packing = o.status === "packing";
            const ready = !packing && state.boxes[o.category] > 0;
            return (
              <li key={o.id}>
                <button
                  className={`gm-order${packing ? " gm-order-packing" : ""}${fresh.has(o.id) ? " gm-order-new" : ""}${ready ? " gm-order-ready" : ""}${!packing && left < 7 ? " gm-order-hurry" : ""}`}
                  onClick={() => onPickOrder(o.id)}
                  disabled={packing || busy}
                >
                  <span className="gm-order-icon">{ICON[o.category]}</span>
                  <span className="gm-order-text">
                    <b>
                      주문 #{o.id}
                      {ready && <em className="gm-order-badge">📦 미리 포장 있음</em>}
                    </b>
                    {packing ? (
                      <small>포장 중</small>
                    ) : (
                      <span className="gm-order-wait">
                        <i style={{ width: `${(left / rules.order_wait_seconds) * 100}%` }} />
                      </span>
                    )}
                  </span>
                  {!packing && <span className="gm-order-left">{Math.ceil(left)}초</span>}
                </button>
              </li>
            );
          })}
          {open.length === 0 && <li className="gm-empty">새 주문을 기다리는 중…</li>}
        </ul>
      </div>
    </section>
  );
}

// 오른쪽: 작업대 (박스, 바로 옆 송장 프린터, 아래 선반)
function Workbench({ data, ai, state, step, order, oops, drag, boxRef, onBox, onDragItem, onDragLabel }) {
  const rules = data.rules;
  const b = state.bench;
  const pre = b?.kind === "pre";
  const shipped = state.log.filter((n) => n.kind === "shipped" && state.t - n.t < FLASH_SECONDS);
  const stored = state.log.filter((n) => n.kind === "prepacked" && state.t - n.t < FLASH_SECONDS);
  const name = b ? `${ICON[b.category]} ${labelOf(data, b.category)}` : "";
  let title = "🧾 작업대";
  if (pre) title = `🔮 미리 포장 · ${name}`;
  else if (b?.fromShelf) title = `주문 #${b.orderId} · ${name} · 미리 포장한 상자`;
  else if (b) title = `주문 #${b.orderId} · ${name}`;

  const steps = pre
    ? [["fold", "박스 접기"], ["place", "물건 넣기"], ["tape", "테이프 → 선반에 두기"]]
    : b?.fromShelf
      ? [["label", "송장 붙이기"]]
      : [["fold", "박스 접기"], ["place", "물건 넣기"], ["tape", "테이프"], ["label", "송장 붙이기"]];
  const at = steps.findIndex(([key]) => key === step);
  const hint = {
    pick: ai ? "주문이나 🔮 카드를 눌러 작업대에 올리세요" : "왼쪽에서 주문을 눌러 작업대에 올리세요",
    fold: `박스를 눌러 접으세요 (${b?.folds ?? 0}/${rules.fold_clicks})`,
    place: b ? `아래 선반에서 ${name}${particle(labelOf(data, b.category))} 끌어다 박스에 넣으세요` : "",
    tape: pre ? "박스를 눌러 테이프를 붙이면 미리 포장 끝!" : `박스를 눌러 테이프를 붙이세요 (${b?.tapes ?? 0}/${rules.tape_clicks})`,
    label: "프린터에서 송장을 끌어다 박스에 붙이세요",
  }[step];
  const dropping = drag && ((drag.kind === "item" && step === "place") || (drag.kind === "label" && step === "label"));

  return (
    <section className="gm-work" aria-label="작업대">
      <div className="gm-work-top">
        <span className="gm-work-title">{title}</span>
        {b && (
          <ol className="gm-steps">
            {steps.map(([key, label], i) => (
              <li key={key} className={at > i ? "gm-step-done" : at === i ? "gm-step-now" : undefined}>
                {at > i ? "✔" : i + 1} {label}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="gm-desk">
        <div className="gm-desk-box">
          {b ? (
            <button
              ref={boxRef}
              className={`gm-box${["fold", "tape"].includes(step) ? " gm-box-active" : ""}${dropping ? " gm-box-drop" : ""}${oops ? " gm-box-shake" : ""}`}
              onClick={onBox}
              aria-label="박스"
              style={{ "--fold": b.folds / rules.fold_clicks }}
            >
              <span className="gm-box-body">
                <span className="gm-box-print">
                  THIS SIDE UP <b>↑↑</b>
                </span>
                <span className="gm-box-care">🥂 취급주의</span>
                {b.folds >= rules.fold_clicks && b.tapes === 0 && <span className="gm-box-flaps" />}
                {b.placed && b.tapes === 0 && <span className="gm-box-item">{ICON[b.category]}</span>}
                {b.tapes > 0 && <span className="gm-box-lid" />}
                {b.tapes > 0 && <span className="gm-box-tape" style={{ width: `${(b.tapes / rules.tape_clicks) * 100}%` }} />}
              </span>
            </button>
          ) : (
            <div className="gm-box-empty">작업대가 비어 있어요</div>
          )}
          {oops && <span className="gm-oops">주문한 상품이 아니에요!</span>}
          {shipped.map((n) => (
            <span key={`s${n.orderId}`} className="gm-pop-text">
              📦💨 <b>+{rules.score_sold + (n.fromShelf ? rules.score_instant : 0)}</b>
              {n.fromShelf && <small>미리 포장 보너스</small>}
            </span>
          ))}
          {stored.map((n) => (
            <span key={`p${n.t}`} className="gm-pop-text gm-pop-store">
              📦 선반으로!
            </span>
          ))}
        </div>

        <div className={`gm-printer${step === "label" && !pre ? " gm-printer-ready" : ""}`}>
          <div className="gm-printer-body">
            <span>🖨️ 송장 프린터</span>
            <i className={b && !pre ? "gm-printer-led gm-printer-led-on" : "gm-printer-led"} />
          </div>
          <div className="gm-printer-slot" />
          <div className="gm-printer-out">
            {order && !(drag?.kind === "label") && (
              <div
                className={`gm-label-wrap${step === "label" ? " gm-label-ready" : " gm-label-printing"}`}
                onPointerDown={step === "label" ? onDragLabel : undefined}
                role="button"
                aria-label="송장 끌어다 붙이기"
              >
                <ShippingLabel order={order} data={data} />
              </div>
            )}
            {pre && <p className="gm-printer-note">송장은 주문이 들어오면 붙여요</p>}
            {!b && <p className="gm-printer-note">대기 중</p>}
          </div>
        </div>
      </div>

      <p className="gm-hint">{hint}</p>

      <div className="gm-shelf" aria-label="선반">
        <div className="gm-shelf-items">
          {data.categories.map(({ key, label }) => (
            <div
              key={key}
              className={`gm-shelf-item${step === "place" && b?.category === key ? " gm-shelf-wanted" : ""}${oops?.category === key ? " gm-shelf-oops" : ""}`}
              onPointerDown={(e) => onDragItem(e, key)}
              role="button"
              aria-label={`${label} 끌어다 넣기`}
            >
              <span className="gm-shelf-icon">{ICON[key]}</span>
              <span className="gm-shelf-name">{label}</span>
            </div>
          ))}
        </div>
        {ai && (
          <div className="gm-shelf-boxes">
            <span className="gm-shelf-title">미리 포장한 상자</span>
            <span className="gm-shelf-stack">
              {Object.entries(state.boxes).flatMap(([key, n]) =>
                Array.from({ length: n }, (_, i) => (
                  <i key={`${key}-${i}`} className="gm-mini-box">
                    <span>{ICON[key]}</span>
                  </i>
                ))
              )}
              {Object.values(state.boxes).every((n) => !n) && <small>한가할 때 🔮 카드로 미리 포장해 두세요</small>}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

// 받침이 있으면 "을", 없으면 "를"
function particle(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? "을" : "를";
}

// 택배 송장 (실제 택배사가 아닌 가상 송장. 받는 분·주소·번호는 가린 가상 값)
function ShippingLabel({ order, data }) {
  if (!order) return null;
  const number = `${6014 + ((order.id * 37) % 900)}-${String(2287 + order.id * 113).slice(-4)}-${String(3301 + order.customer * 71).slice(-4)}`;
  const phone = String(1000 + ((order.customer * 137) % 9000));
  const date = new Date();
  const today = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
  const bars = number.replace(/-/g, "").split("").flatMap((d, i) => [Number(d) % 3 + 1, ((Number(d) + i) % 2) + 1]);
  return (
    <div className="gm-ship-label">
      <div className="gm-ship-head">
        <b>PICKCAST 택배</b>
        <span>{today}</span>
      </div>
      <div className="gm-ship-code">
        <span className="gm-barcode" aria-hidden="true">
          {bars.map((w, i) => (
            <i key={i} style={{ width: `${w}px`, opacity: i % 2 ? 0 : 1 }} />
          ))}
        </span>
        <span className="gm-ship-number">{number}</span>
      </div>
      <dl>
        <dt>받는 분</dt>
        <dd>
          손님 {order.customer} (010-****-{phone})
        </dd>
        <dt>주소</dt>
        <dd>서울시 ○○구 ○○로 ***</dd>
        <dt>상품</dt>
        <dd>
          {ICON[order.category]} {labelOf(data, order.category)} 1개 · 주문 #{order.id}
        </dd>
        <dt>보내는 분</dt>
        <dd>PICKCAST SHOP</dd>
      </dl>
    </div>
  );
}

function Intro({ rules, onStart }) {
  return (
    <div className="gm-overlay" role="dialog" aria-modal="true" aria-labelledby="gm-intro-title">
      <div className="gm-modal">
        <h2 id="gm-intro-title">📦 판매자의 하루</h2>
        <p className="gm-modal-lead">혼자 운영하는 쇼핑몰이에요. 들어오는 주문을 포장해서 보내 주세요!</p>
        <ol>
          <li>
            <b>1</b>
            <span>
              <strong>주문</strong>을 눌러 작업대에 올리고, <strong>박스 접기</strong>(클릭) → 선반에서 <strong>물건 끌어 넣기</strong> →{" "}
              <strong>테이프</strong>(클릭) → 프린터에서 <strong>송장 끌어 붙이기</strong>로 발송해요 (+{rules.score_sold}).
            </span>
          </li>
          <li>
            <b>2</b>
            <span>
              주문은 <strong>{rules.order_wait_seconds}초</strong>까지 기다려 줘요. 늦으면 취소돼요 ({rules.score_missed}).
            </span>
          </li>
          <li>
            <b>3</b>
            <span>
              <strong>{rules.round_seconds}초씩 두 번</strong> 해요. 1라운드는 <strong>AI 없이</strong>, 2라운드는 <strong>AI와 함께</strong>
              예요. 끝나면 두 라운드를 비교해요.
            </span>
          </li>
        </ol>
        <p className="gm-modal-small">주문은 모두 실제 손님의 구매이고, 라운드마다 다른 손님이 와요.</p>
        <button className="gm-start" onClick={onStart}>
          ▶ 시작하기
        </button>
      </div>
    </div>
  );
}

function RoundIntro({ index, ai, rules, onStart }) {
  return (
    <div className="gm-overlay" role="dialog" aria-modal="true" aria-labelledby="gm-round-title">
      <div className="gm-modal">
        <p className="gm-modal-kicker">{index + 1}라운드</p>
        <h2 id="gm-round-title">{ai ? "🤖 AI와 함께" : "AI 없이"}</h2>
        {ai ? (
          <>
            <p className="gm-modal-lead">이번엔 AI가 접속 중인 손님의 행동을 보고 "곧 들어올 주문"을 알려줘요.</p>
            <div className="gm-demo-card">
              <span>👩</span>
              <span>
                <b>👗 살 확률 44%</b>
                <small>🛒 장바구니에 담음</small>
              </span>
              <span className="gm-card-go">미리 포장</span>
            </div>
            <p className="gm-modal-text">
              한가할 때 🔮 카드를 눌러 <strong>미리 포장</strong>해 두세요 (테이프까지). 상자는 선반에 놓여요. 그 상품 주문이 들어오면
              주문을 눌러 <strong>송장만 붙이면 발송</strong>이에요 (+{rules.score_sold + rules.score_instant}). 주문이 안 오면 상자가
              남아요 (개당 {rules.score_left_box}).
            </p>
          </>
        ) : (
          <p className="gm-modal-lead">
            주문이 들어와야 무엇을 포장할지 알 수 있어요. 주문이 몰리면 바빠져요!
            <br />
            주문을 눌러 포장해 보세요.
          </p>
        )}
        <button className="gm-start" onClick={onStart}>
          ▶ {index + 1}라운드 시작
        </button>
      </div>
    </div>
  );
}

function RoundResult({ index, result, nextAi, onNext }) {
  if (!result) return null;
  return (
    <div className="gm-overlay" role="dialog" aria-modal="true" aria-labelledby="gm-round-result-title">
      <div className="gm-modal gm-result">
        <p className="gm-modal-kicker">{index + 1}라운드 끝</p>
        <h2 id="gm-round-result-title">{result.points.toLocaleString()}점</h2>
        <ul className="gm-result-list">
          <li>
            <span>발송</span>
            <b>
              {result.shipped} / {result.orders}건
            </b>
          </li>
          <li>
            <span>늦어서 취소된 주문</span>
            <b>{result.canceled}건</b>
          </li>
          <li>
            <span>손님이 기다린 평균 시간</span>
            <b>{waitText(result.averageWait)}</b>
          </li>
        </ul>
        <button className="gm-start" onClick={onNext}>
          ▶ 다음: {index + 2}라운드 {nextAi ? "🤖 AI와 함께" : "AI 없이"}
        </button>
      </div>
    </div>
  );
}

function waitText(seconds) {
  return seconds == null ? "-" : `${seconds.toFixed(1)}초`;
}

// 끝 화면: 두 라운드 비교
function Final({ results, rules, onRetry }) {
  const [without, withAi] = results;
  const rows = [
    ["점수", `${without.points.toLocaleString()}점`, `${withAi.points.toLocaleString()}점`],
    ["발송", `${without.shipped} / ${without.orders}건`, `${withAi.shipped} / ${withAi.orders}건`],
    ["미리 포장한 상자로 발송", `${without.instant}건`, `${withAi.instant}건`],
    ["늦어서 취소", `${without.canceled}건`, `${withAi.canceled}건`],
    ["손님이 기다린 평균 시간", waitText(without.averageWait), waitText(withAi.averageWait)],
  ];
  const better = withAi.points / withAi.orders > without.points / without.orders;
  const count = stars(withAi.points, withAi.orders, rules);
  return (
    <div className="gm-overlay" role="dialog" aria-modal="true" aria-labelledby="gm-final-title">
      <div className="gm-modal gm-result gm-final">
        <h2 id="gm-final-title">영업 끝! 두 라운드 비교</h2>
        <table className="gm-compare">
          <thead>
            <tr>
              <th />
              <th>1라운드 AI 없이</th>
              <th>2라운드 🤖 AI와 함께</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, a, b]) => (
              <tr key={label}>
                <th>{label}</th>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="gm-stars" aria-label={`AI와 함께 라운드 별 ${count}개`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < count ? "gm-star-on" : undefined}>
              ★
            </span>
          ))}
        </div>
        <p className="gm-final-message">
          {better
            ? "AI가 알려준 주문을 미리 포장해 두니, 주문이 몰려도 덜 허둥댔죠?"
            : "이번엔 차이가 작았어요. 한가할 때 🔮 카드를 눌러 미리 포장해 보세요!"}
        </p>
        <p className="gm-result-note">
          판매자는 손님 한 명 한 명의 클릭을 다 지켜볼 수 없어요. AI는 손님이 보고 담는 행동으로 "곧 주문할 손님"을 미리 알려줘서,
          주문이 들어오기 전에 준비할 수 있게 해 줘요. 이게 구매 예측 모델이 필요한 이유예요.
        </p>
        <div className="gm-result-buttons">
          <button className="gm-start" onClick={onRetry}>
            ↻ 다시 하기
          </button>
          <Link to="/" className="gm-home">
            처음으로
          </Link>
        </div>
      </div>
    </div>
  );
}
