import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ADDING, AP_MULTIPLE, CALIBRATION, EXCLUDED, HEADLINE, HORIZON, REMOVING, SPLIT } from "./modelResults";
import "./model.css";

// 모델 성능 화면: 처음 보는 관람객이 "이 AI가 무엇을 하고, 얼마나 잘 맞히고, 믿을 만한지"를 한 장에 한 이야기씩 넘겨 보게 한다.
// 매 장은 왼쪽 설명, 오른쪽 그림으로 반씩 나눈다. 숫자는 확정된 결과 문서의 값이다 (modelResults.js).
// 그래프는 라이브러리 없이 HTML·SVG로 그린다.

function pct(value, digits = 1) {
  return `${(value * 100).toFixed(digits)}%`;
}

const SLIDES = [
  { key: "what", title: "이 AI는 무엇을 하나요?", Text: WhatText, Visual: WhatVisual },
  { key: "test", title: "어떻게 시험했나요?", Text: TestText, Visual: TestVisual },
  { key: "top1", title: "얼마나 잘 맞히나요?", Text: Top1Text, Visual: Top1Visual },
  { key: "precision", title: "\"살 것 같아요\"는 얼마나 맞나요?", Text: PrecisionText, Visual: PrecisionVisual },
  { key: "multiple", title: "얼마나 좋아졌나요?", Text: MultipleText, Visual: MultipleVisual },
  { key: "features", title: "어떤 정보가 중요했나요?", Text: FeaturesText, Visual: FeaturesVisual },
  { key: "calibration", title: "AI가 말하는 확률을 믿어도 되나요?", Text: CalibrationText, Visual: CalibrationVisual },
  { key: "summary", title: "정리하면", Text: SummaryText, Visual: SummaryVisual },
];

export default function ModelPage() {
  const [index, setIndex] = useState(0);
  const last = SLIDES.length - 1;
  const go = useCallback((next) => setIndex(Math.max(0, Math.min(last, next))), [last]);

  // 키보드 ← → 로 넘기기
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, go]);

  const slide = SLIDES[index];
  const { Text, Visual } = slide;
  return (
    <div className="md-page">
      <header className="md-topbar">
        <Link to="/" className="md-back" aria-label="처음으로">
          ←
        </Link>
        <h1>AI 모델 성능</h1>
        <span className="md-count">
          {index + 1} / {SLIDES.length}
        </span>
      </header>

      <main className="md-slide" key={slide.key} aria-live="polite">
        <section className="md-text">
          <p className="md-step">{index + 1}</p>
          <h2>{slide.title}</h2>
          <Text />
        </section>
        <section className="md-visual">
          <Visual onGo={go} />
        </section>
      </main>

      <nav className="md-nav" aria-label="슬라이드 넘기기">
        <button className="md-arrow" onClick={() => go(index - 1)} disabled={index === 0} aria-label="이전">
          ◀
        </button>
        <ol className="md-dots">
          {SLIDES.map((s, i) => (
            <li key={s.key}>
              <button
                className={i === index ? "md-dot md-dot-on" : "md-dot"}
                onClick={() => go(i)}
                aria-label={`${i + 1}. ${s.title}`}
                aria-current={i === index ? "step" : undefined}
              />
            </li>
          ))}
        </ol>
        <button className="md-arrow md-arrow-next" onClick={() => go(index + 1)} disabled={index === last} aria-label="다음">
          {index === 0 ? "시작 ▶" : "▶"}
        </button>
      </nav>

      <p className="md-footnote">
        RetailRocket 실제 쇼핑몰 기록(2015년) · 여러 달에 걸쳐 온 단골(구매의 약 {pct(EXCLUDED.purchaseShare, 0)})은 공부·시험 모두에서
        빠져 있어요
      </p>
    </div>
  );
}

/* ---------- 1. 이 AI는 무엇을 하나요? ---------- */

function WhatText() {
  return (
    <>
      <p className="md-lead">
        쇼핑몰 손님이 <b>상품을 보고, 장바구니에 담는 행동</b>을 보고 <b>"이 손님이 이 상품을 살 확률"</b>을 계산해요.
      </p>
      <p className="md-plain">판매자는 이 확률로 곧 팔릴 상품을 미리 알고 준비할 수 있어요. 이 화면에서는 그 AI가 얼마나 잘 맞히는지 보여 드려요.</p>
    </>
  );
}

function WhatVisual() {
  return (
    <div className="md-flow">
      <div className="md-flow-steps">
        <div className="md-flow-step">
          <span>👀</span>
          <b>원피스를 봤어요</b>
          <small>3번 다시 봄</small>
        </div>
        <i aria-hidden="true">→</i>
        <div className="md-flow-step">
          <span>🛒</span>
          <b>장바구니에 담았어요</b>
        </div>
        <i aria-hidden="true">→</i>
        <div className="md-flow-step md-flow-ai">
          <span>🤖</span>
          <b>살 확률 34%</b>
          <small>AI 예측</small>
        </div>
      </div>
      <p className="md-visual-note">손님 행동이 쌓일 때마다 확률이 다시 계산돼요 (예시)</p>
    </div>
  );
}

/* ---------- 2. 어떻게 시험했나요? ---------- */

function TestText() {
  return (
    <>
      <p className="md-lead">
        과거 기록으로 공부하고, <b>공부할 때 한 번도 본 적 없는 손님</b>으로 시험을 봤어요.
      </p>
      <p className="md-plain">
        실제 가게에서 "내일 올 손님"을 예측하는 것과 같은 조건이에요. 시험 문제를 미리 보고 푼 게 아니라서 결과를 믿을 수 있어요.
      </p>
    </>
  );
}

function TestVisual() {
  const total = SPLIT.reduce((sum, s) => sum + s.days, 0);
  return (
    <div className="md-timeline-wrap">
      <div className="md-timeline">
        {SPLIT.map((s) => (
          <div key={s.key} className={`md-period md-period-${s.key}`} style={{ flexGrow: s.days / total }}>
            <b>{s.label}</b>
            <span>{s.period}</span>
          </div>
        ))}
      </div>
      <ul className="md-split-list">
        {SPLIT.map((s) => (
          <li key={s.key}>
            <i className={`md-swatch md-swatch-${s.key}`} />
            <b>{s.label}</b>
            <span>{s.detail}</span>
            <em>손님 {s.users.toLocaleString()}명</em>
          </li>
        ))}
      </ul>
      <p className="md-visual-note">2015년 실제 쇼핑몰 기록을 기간으로 나눴어요</p>
    </div>
  );
}

/* ---------- 3. 얼마나 잘 맞히나요? ---------- */

function Top1Text() {
  return (
    <>
      <p className="md-big">{pct(HEADLINE.top1.model)}</p>
      <p className="md-lead">
        손님이 무언가를 사기 직전, AI가 꼽은 <b>1순위 상품이 실제로 산 상품</b>이었던 비율이에요. <b>4번 중 3번</b> 맞혔어요.
      </p>
      <p className="md-plain">"가장 많이 본 상품을 찍기"보다도, 조회 기록만 쓰던 이전 모델보다도 잘 맞혀요.</p>
    </>
  );
}

function Top1Visual() {
  const { top1 } = HEADLINE;
  return (
    <Bars
      unit="%"
      rows={[
        { label: "지금 AI", value: top1.model * 100, chosen: true },
        { label: "가장 많이 본 상품 찍기", value: top1.mostViewed * 100 },
        { label: "이전 모델", detail: "조회 기록만", value: top1.previous * 100 },
      ]}
      max={100}
      note="8~9월 시험 손님 기준 · 사기 직전 1순위 정답률"
    />
  );
}

/* ---------- 4. "살 것 같아요"는 얼마나 맞나요? ---------- */

function PrecisionText() {
  const { precision, recall } = HEADLINE;
  return (
    <>
      <p className="md-lead">
        AI가 "살 것 같아요"라고 한 손님 <b>4명 중 1명</b>이 실제로 샀어요 ({pct(precision.model)}).
      </p>
      <p className="md-lead">
        실제로 일어난 구매의 <b>{pct(recall.model, 0)}</b>는 AI가 미리 알아챘어요.
      </p>
      <p className="md-plain">
        이전 모델은 각각 {pct(precision.previous)}, {pct(recall.previous)}였어요. 손님은 대부분 구경만 하고 떠나기 때문에, 4명 중 1명도
        아주 높은 편이에요.
      </p>
    </>
  );
}

function PrecisionVisual() {
  // 100명 중 "살 것 같다"고 한 손님: 24명이 실제로 삼
  const bought = Math.round(HEADLINE.precision.model * 100);
  return (
    <div className="md-people-wrap">
      <p className="md-visual-title">AI가 "살 것 같아요"라고 한 손님 100명 중</p>
      <div className="md-people" aria-label={`100명 중 ${bought}명이 실제로 샀어요`}>
        {Array.from({ length: 100 }, (_, i) => (
          <span key={i} className={i < bought ? "md-person md-person-bought" : "md-person"}>
            ●
          </span>
        ))}
      </div>
      <p className="md-legend">
        <span className="md-person md-person-bought">●</span> 실제로 산 손님 {bought}명
        <span className="md-person">●</span> 사지 않은 손님
      </p>
    </div>
  );
}

/* ---------- 5. 얼마나 좋아졌나요? ---------- */

function MultipleText() {
  return (
    <>
      <p className="md-big">14.6배</p>
      <p className="md-lead">
        아무 정보 없이 찍을 때보다 <b>14.6배</b> 정확해요. 조회 기록만 쓰던 이전 모델은 3.2배였어요.
      </p>
      <p className="md-plain">장바구니 정보와 상품 통계(평소 잘 팔리는 상품인지)를 함께 쓰면서 크게 좋아졌어요.</p>
    </>
  );
}

function MultipleVisual() {
  const max = Math.max(...AP_MULTIPLE.map((r) => r.value));
  return (
    <Bars
      unit="배"
      digits={1}
      rows={AP_MULTIPLE.map((r) => ({ label: r.label, detail: r.detail, value: r.value, chosen: r.chosen }))}
      max={max}
      note={`정확도 지표 AP를 "아무 정보 없이 찍기"와 비교한 배수 · 손님 구분력(ROC-AUC) ${HEADLINE.rocAuc.previous.toFixed(3)} → ${HEADLINE.rocAuc.model.toFixed(3)}`}
    />
  );
}

/* ---------- 6. 어떤 정보가 중요했나요? ---------- */

function FeaturesText() {
  const cart = REMOVING.rows.find((r) => r.label === "장바구니");
  return (
    <>
      <p className="md-lead">
        정보를 하나씩 더해 봤더니 <b>장바구니</b>가 가장 크게 도움이 됐어요.
      </p>
      <p className="md-plain">
        <b>상품 통계</b>(평소 잘 팔리는 상품인지)를 더하면 손님이 처음 보는 상품도 잘 구분해요. 시각·방문 횟수·과거 구매는 더해도 거의
        그대로라 쓰지 않았어요.
      </p>
      <p className="md-plain">반대로 모든 정보에서 장바구니만 빼면 정확도가 가장 크게 떨어졌어요 (−{cart.drop.toFixed(3)}).</p>
    </>
  );
}

function FeaturesVisual() {
  const max = Math.max(...ADDING.map((r) => r.ap));
  return (
    <Bars
      digits={3}
      rows={ADDING.map((r) => ({ label: r.label, value: r.ap, chosen: r.chosen, badge: r.chosen ? "채택" : null }))}
      max={max}
      note={`7월 기록으로 비교한 정확도(AP) · "조회만"에는 장바구니 정보가 일부 섞여 실제보다 높게 나왔어요(조회한 상품만 비교하면 0.027)`}
    />
  );
}

/* ---------- 7. AI가 말하는 확률을 믿어도 되나요? ---------- */

function CalibrationText() {
  return (
    <>
      <p className="md-lead">
        AI가 <b>"30% 확률로 살 거예요"</b>라고 한 손님들은 실제로 <b>약 30%</b>가 샀어요.
      </p>
      <p className="md-plain">
        확률이 부풀려지지 않아서, 판매자가 숫자 그대로 믿고 쓸 수 있어요. 그래서 확률을 더하면 "앞으로 10분 동안 몇 개 팔릴지"도 예상할 수
        있어요.
      </p>
      <div className="md-horizon">
        <span>10분 예상 판매 합계</span>
        <b>{Math.round(HORIZON.expected).toLocaleString()}건</b>
        <span>실제</span>
        <b>{HORIZON.actual.toLocaleString()}건</b>
      </div>
    </>
  );
}

function CalibrationVisual() {
  const W = 360;
  const H = 300;
  const pad = { l: 44, r: 14, t: 14, b: 44 };
  const top = 32;
  const x = (v) => pad.l + (v / top) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  return (
    <div className="md-calibration-wrap">
      <svg className="md-calibration" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="AI가 예측한 확률과 실제 구매 비율">
        {[0, 8, 16, 24, 32].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="md-gridline" />
            <text x={pad.l - 6} y={y(v) + 4} className="md-axis" textAnchor="end">
              {v}%
            </text>
            <text x={x(v)} y={H - pad.b + 18} className="md-axis" textAnchor="middle">
              {v}%
            </text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(top)} y2={y(top)} className="md-diagonal" />
        {CALIBRATION.map((c) => (
          <circle key={c.predicted} cx={x(c.predicted)} cy={y(c.actual)} r="6" className="md-point" />
        ))}
        <text x={(pad.l + W - pad.r) / 2} y={H - 6} className="md-axis md-axis-title" textAnchor="middle">
          AI가 예측한 확률
        </text>
        <text x={14} y={(pad.t + H - pad.b) / 2} className="md-axis md-axis-title" textAnchor="middle" transform={`rotate(-90 14 ${(pad.t + H - pad.b) / 2})`}>
          실제로 산 비율
        </text>
      </svg>
      <p className="md-visual-note">점이 점선(예측 = 실제) 위에 있을수록 정직한 확률이에요 · 8~9월 시험 손님 기준</p>
    </div>
  );
}

/* ---------- 8. 정리 ---------- */

function SummaryText() {
  return (
    <ul className="md-summary">
      <li>
        <b>1</b>
        <span>
          처음 보는 손님도 사기 직전 <strong>4번 중 3번</strong> 맞혀요
        </span>
      </li>
      <li>
        <b>2</b>
        <span>
          아무 정보 없이 찍을 때보다 <strong>14.6배</strong> 정확해요
        </span>
      </li>
      <li>
        <b>3</b>
        <span>
          <strong>장바구니</strong> 정보가 가장 중요했어요
        </span>
      </li>
      <li>
        <b>4</b>
        <span>
          AI가 말하는 확률은 <strong>숫자 그대로 믿을 수 있어요</strong>
        </span>
      </li>
    </ul>
  );
}

function SummaryVisual({ onGo }) {
  return (
    <div className="md-next">
      <p className="md-visual-title">이 AI를 판매자가 어떻게 쓰는지 볼까요?</p>
      <Link to="/simulation" className="md-next-card">
        <span>🛍️</span>
        <b>판매 시뮬레이션</b>
        <small>손님 화면과 판매자 대시보드를 나란히 보기</small>
      </Link>
      <Link to="/game" className="md-next-card md-next-game">
        <span>📦</span>
        <b>판매자의 하루</b>
        <small>AI 없이, AI와 함께 직접 포장해 보기</small>
      </Link>
      <button className="md-again" onClick={() => onGo(0)}>
        ↺ 처음부터 다시 보기
      </button>
    </div>
  );
}

/* ---------- 공통: 가로 막대 비교 ---------- */

function Bars({ rows, max, unit = "", digits = 1, note }) {
  return (
    <div className="md-bars-wrap">
      <ul className="md-bars">
        {rows.map((r) => (
          <li key={r.label} className={r.chosen ? "md-chosen" : undefined}>
            <span className="md-bar-label">
              {r.label}
              {r.badge && <em className="md-badge">{r.badge}</em>}
              {r.detail && <small>{r.detail}</small>}
            </span>
            <span className="md-bar-track">
              <i style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
            <strong>
              {r.value.toFixed(digits)}
              {unit}
            </strong>
          </li>
        ))}
      </ul>
      {note && <p className="md-visual-note">{note}</p>}
    </div>
  );
}
