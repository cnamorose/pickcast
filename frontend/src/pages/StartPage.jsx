import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { fetchScores } from "../api/game";
import { getProduct } from "../data/products";
import "./start.css";

// 사이트 진입 시 처음 보여주는 시작 화면.
// 왼쪽: "이 손님, 살까요?" 질문과 실제 손님 한 명의 기록을 되풀이 재생하는 예시, 큰 숫자 3개
// 오른쪽: 메뉴 카드 4개. 카드마다 그 화면을 줄인 작은 움직임, 궁금증 한 줄, 걸리는 시간, 보는 순서(①~④)를 둔다.

// 예시 손님: 판매 시뮬레이션의 손님 3 (2015년 8월 실제 기록, AI가 학습하지 않은 기간).
// 상품을 보고(3.1%) 담자 44.9%로 올라 "살 것 같아요"가 되었고, 다른 상품을 둘러보는 동안에도 1순위(21.0%)였다가
// 처음 1순위로 꼽은 때부터 약 14분 뒤에 샀다. 상품 그림은 시뮬레이션처럼 임의로 붙인다.
const EXAMPLE = [
  { icon: "👀", text: "상품을 봐요", chance: 0.031 },
  { icon: "🛒", text: "장바구니에 담아요", chance: 0.449, ai: "🔮 AI: 살 것 같아요!" },
  { icon: "👀", text: "다른 상품도 둘러봐요", chance: 0.21, ai: "그래도 이 상품이 1순위" },
  { icon: "💳", text: "14분 뒤, 이 상품을 샀어요", chance: null, ai: "✓ AI가 14분 먼저 알았어요" },
];
const EXAMPLE_PRODUCT = getProduct("TOP-01");
const STEP_MS = 1900;
// 마지막 장면을 보여준 뒤 처음으로 돌아가기 전까지 쉬는 칸 수
const REST_STEPS = 2;

const NUMBERS = [
  { value: 14.6, digits: 1, unit: "배", label: "아무 정보 없이 찍을 때보다 잘 맞혀요" },
  { value: 75.4, digits: 1, unit: "%", label: "살 상품을 구매 직전 1순위로 맞혀요" },
  { value: 0, digits: 0, unit: "개", label: "쓰는 개인 정보" },
];

const CARDS = [
  {
    key: "model",
    tone: "ink",
    title: "모델 성능",
    question: "AI는 처음 보는 손님을 얼마나 맞힐까?",
    time: "약 2분",
    cta: "보기",
    path: "/model",
    first: true,
  },
  {
    key: "simulation",
    tone: "accent",
    title: "판매 시뮬레이션",
    question: "손님이 장바구니에 담는 순간, 판매자는 무엇을 미리 알까?",
    time: "약 3분",
    cta: "보기",
    path: "/simulation",
  },
  {
    key: "game",
    tone: "green",
    title: "판매자의 하루",
    question: "주문 포장 게임: AI 없이 할 때와 AI와 함께할 때, 점수는 얼마나 다를까?",
    time: "약 3분",
    cta: "플레이",
    path: "/game",
  },
  {
    key: "peak",
    tone: "warn",
    title: "피크타임 우선 처리",
    question: "손님이 한꺼번에 몰리면, 누구부터 들여보내야 할까?",
    note: "이전 모델(v2) 기준",
    time: "약 2분",
    cta: "보기",
    path: "/peak",
  },
];

export default function StartPage() {
  const navigate = useNavigate();
  const [top, setTop] = useState(null);

  // 게임 카드에 보여줄 현재 1위. 서버가 꺼져 있으면 그 줄만 숨긴다.
  useEffect(() => {
    fetchScores(1)
      .then((r) => setTop(r.scores[0] ?? null))
      .catch(() => setTop(null));
  }, []);

  return (
    <div className="start-page">
      <section className="start-intro">
        <div className="start-intro-top">
          <span className="start-eyebrow">PickCast · 판매자를 위한 AI 구매 예측</span>
          <h1>이 손님, 살까요?</h1>
          <p className="start-lead">손님이 보고 담는 기록만으로, 무엇을 살지 판매자에게 미리 알려줘요.</p>
        </div>
        <Example />
        <div className="start-intro-bottom">
          <ul className="start-numbers">
            {NUMBERS.map((n) => (
              <li key={n.label}>
                <b>
                  <CountUp value={n.value} digits={n.digits} />
                  <small>{n.unit}</small>
                </b>
                <span>{n.label}</span>
              </li>
            ))}
          </ul>
          <p className="start-source">
            학습에 쓰지 않은 미래 기간에서 잰 값 · 데이터: Retailrocket recommender system dataset (CC BY-NC-SA 4.0)
          </p>
        </div>
      </section>

      <section className="start-menu" aria-label="메뉴 선택">
        {CARDS.map((card, i) => (
          <button key={card.key} className={`start-card start-card-${card.tone}`} onClick={() => navigate(card.path)}>
            <div className={`start-show start-show-${card.key}`} aria-hidden="true">
              <Preview kind={card.key} />
            </div>
            <div className="start-card-head">
              <span className="start-card-num">{i + 1}</span>
              <h2>{card.title}</h2>
              {card.first && <em className="start-card-first">처음이라면 여기부터</em>}
            </div>
            <p>{card.question}</p>
            {card.key === "game" && top && (
              <span className="start-card-top">
                👑 지금 1위 <b>{top.nickname}</b> {top.total.toLocaleString()}점
              </span>
            )}
            <div className="start-card-foot">
              <small>
                ⏱ {card.time}
                {card.note ? ` · ${card.note}` : ""}
              </small>
              <span className="start-card-cta">{card.cta} →</span>
            </div>
          </button>
        ))}
      </section>
    </div>
  );
}

// 예시 손님의 행동이 한 줄씩 나타나고, 아래 막대가 살 확률을 따라 움직인다. 끝나면 잠깐 쉬고 처음부터.
function Example() {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [step, setStep] = useState(reduced ? EXAMPLE.length - 1 : 0);

  useEffect(() => {
    if (reduced) return undefined;
    const timer = setInterval(() => setStep((s) => (s + 1) % (EXAMPLE.length + REST_STEPS)), STEP_MS);
    return () => clearInterval(timer);
  }, [reduced]);

  const shown = Math.min(step, EXAMPLE.length - 1);
  // 막대는 가장 최근 확률 (산 뒤에는 산 직전 값을 그대로 둔다)
  const chance = EXAMPLE.slice(0, shown + 1).findLast((s) => s.chance != null).chance;
  const bought = shown === EXAMPLE.length - 1;

  return (
    <div className="start-example">
      <div className="start-example-head">
        <img src={EXAMPLE_PRODUCT.image} alt="" />
        <div>
          <small>예시 · 실제 쇼핑몰 손님 한 명의 기록</small>
          <strong>
            {EXAMPLE_PRODUCT.type}({EXAMPLE_PRODUCT.color})
          </strong>
        </div>
      </div>
      <ol className="start-example-steps">
        {EXAMPLE.map((s, i) => (
          <li key={s.text} className={i <= shown ? "is-on" : ""}>
            <span className="start-example-icon">{s.icon}</span>
            <span className="start-example-text">{s.text}</span>
            {s.ai && <em className={i === EXAMPLE.length - 1 ? "is-hit" : ""}>{s.ai}</em>}
          </li>
        ))}
      </ol>
      <div className={`start-example-meter ${bought ? "is-bought" : ""}`}>
        <span>AI가 본 살 확률</span>
        <div className="start-example-bar">
          <i style={{ width: `${Math.min(100, (chance / 0.5) * 100)}%` }} />
        </div>
        <b>{(chance * 100).toFixed(0)}%</b>
      </div>
    </div>
  );
}

// 0에서 목표 숫자까지 1초 동안 올라간다
function CountUp({ value, digits }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / 1000);
      setShown(value * (1 - (1 - p) ** 3));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown.toFixed(digits);
}

// 카드 위 작은 움직임 (CSS 애니메이션). 화면 내용을 줄여 흉내만 낸다.
function Preview({ kind }) {
  if (kind === "model") {
    return (
      <div className="start-mini-bars">
        {[38, 62, 90, 54].map((h, i) => (
          <i key={i} style={{ "--h": `${h}%`, animationDelay: `${i * 0.15}s` }} />
        ))}
      </div>
    );
  }
  if (kind === "simulation") {
    return (
      <div className="start-mini-monitor">
        <div className="start-mini-screen">
          {Array.from({ length: 8 }, (_, i) => (
            <i key={i} className={i === 5 ? "is-pick" : ""} />
          ))}
          <span className="start-mini-cursor">➤</span>
        </div>
        <span className="start-mini-tag">🔮 47%</span>
      </div>
    );
  }
  if (kind === "game") {
    return (
      <div className="start-mini-game">
        <span className="start-mini-box">📦</span>
        <span className="start-mini-slip">🧾</span>
        <span className="start-mini-slip start-mini-slip-2">🧾</span>
      </div>
    );
  }
  return (
    <div className="start-mini-queue">
      <span className="start-mini-door">🚪</span>
      {["low", "high", "low", "mid", "low", "high"].map((level, i) => (
        <i key={i} className={`is-${level}`} style={{ animationDelay: `${i * 0.12}s` }} />
      ))}
    </div>
  );
}
