import { useState } from "react";
import { Link } from "react-router-dom";
import { ADDING, AP_MULTIPLE, CALIBRATION, EXCLUDED, HEADLINE, HORIZON, REMOVING, SPLIT } from "./modelResults";
import "./model.css";

// 모델 성능 화면: 관람객이 "이 AI가 얼마나 잘 맞히고, 믿을 만한지"를 한 화면에서 보게 한다.
// 숫자는 확정된 결과 문서의 값이다 (modelResults.js). 그래프는 라이브러리 없이 SVG로 그린다.

function pct(value, digits = 1) {
  return `${(value * 100).toFixed(digits)}%`;
}

export default function ModelPage() {
  const [guide, setGuide] = useState(true);
  return (
    <div className="md-page">
      <div className="md-container">
        <header className="md-topbar">
          <Link to="/" className="md-back">
            ←
          </Link>
          <div className="md-title">
            <h1>AI 모델 성능</h1>
            <p>과거 기록으로 공부한 AI가, 처음 보는 손님들 앞에서 얼마나 잘 맞혔을까요?</p>
          </div>
          <button className="md-help" onClick={() => setGuide(true)}>
            ? 보는 법
          </button>
        </header>

        <div className="md-grid">
          <SplitCard />
          <HeadlineCard />
          <MultipleCard />
          <FeatureCard />
          <CalibrationCard />
        </div>

        <p className="md-footnote">
          RetailRocket 실제 쇼핑몰 기록(2015년) · 시험은 AI가 공부할 때 보지 않은 8~9월 손님으로 한 번만 봤어요 · 여러 달에 걸쳐 온
          단골(구매의 약 {pct(EXCLUDED.purchaseShare, 0)})은 공부·시험 모두에서 빠져 있어요 · 피처 비교는 7월 기록 기준
        </p>
      </div>
      {guide && <Guide onClose={() => setGuide(false)} />}
    </div>
  );
}

function Card({ number, title, note, className = "", children }) {
  return (
    <section className={`md-card ${className}`}>
      <h2>
        <b>{number}</b>
        {title}
        {note && <small>{note}</small>}
      </h2>
      {children}
    </section>
  );
}

// ① 기간을 나눠 공부·시험
function SplitCard() {
  const total = SPLIT.reduce((sum, s) => sum + s.days, 0);
  return (
    <Card number="1" title="이렇게 시험 봤어요" className="md-split">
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
            <i className={`md-dot md-dot-${s.key}`} />
            <b>{s.label}</b> {s.detail} · 손님 {s.users.toLocaleString()}명
          </li>
        ))}
      </ul>
      <p className="md-plain">
        과거(5~6월) 기록으로 공부하고, <b>공부할 때 본 적 없는 8~9월 손님</b>으로 시험을 봤어요. 실제 가게에서 내일 손님을 예측하는
        것과 같은 조건이에요.
      </p>
    </Card>
  );
}

// ② 핵심 지표 3개
function HeadlineCard() {
  const { top1, precision, recall } = HEADLINE;
  return (
    <Card number="2" title="얼마나 잘 맞혔나" note="8~9월 시험 결과" className="md-headline">
      <div className="md-stats">
        <div className="md-stat md-stat-main">
          <span>손님이 산 상품을 사기 직전에 1순위로 맞힌 비율</span>
          <strong>{pct(top1.model)}</strong>
          <Compare
            rows={[
              { label: "지금 모델", value: top1.model, chosen: true },
              { label: "가장 많이 본 상품 찍기", value: top1.mostViewed },
              { label: "이전 모델 (조회만)", value: top1.previous },
            ]}
          />
        </div>
        <div className="md-stat">
          <span>AI가 "살 것 같아요"라고 한 손님 중 실제로 산 비율</span>
          <strong>{pct(precision.model)}</strong>
          <em>약 4명 중 1명 · 이전 모델 {pct(precision.previous)}</em>
        </div>
        <div className="md-stat">
          <span>실제로 산 구매 중 AI가 미리 알아챈 비율</span>
          <strong>{pct(recall.model)}</strong>
          <em>이전 모델 {pct(recall.previous)}</em>
        </div>
      </div>
    </Card>
  );
}

function Compare({ rows }) {
  return (
    <ul className="md-compare">
      {rows.map((r) => (
        <li key={r.label} className={r.chosen ? "md-chosen" : undefined}>
          <span>{r.label}</span>
          <i>
            <b style={{ width: `${r.value * 100}%` }} />
          </i>
          <em>{pct(r.value)}</em>
        </li>
      ))}
    </ul>
  );
}

// ③ 단순 기준 대비 AP 배수
function MultipleCard() {
  const max = Math.max(...AP_MULTIPLE.map((r) => r.value));
  return (
    <Card number="3" title="이전 모델보다 얼마나 좋아졌나" note="AP, 단순 기준 대비 배수">
      <ul className="md-bars">
        {AP_MULTIPLE.map((r) => (
          <li key={r.label} className={r.chosen ? "md-chosen" : undefined}>
            <span>
              {r.label}
              <small>{r.detail}</small>
            </span>
            <i>
              <b style={{ width: `${(r.value / max) * 100}%` }} />
            </i>
            <em>{r.value.toFixed(1)}배</em>
          </li>
        ))}
      </ul>
      <p className="md-plain">
        아무 정보 없이 찍을 때보다 <b>14.6배</b> 정확해요. 손님을 구분하는 힘(ROC-AUC)도 {HEADLINE.rocAuc.previous.toFixed(3)}에서{" "}
        <b>{HEADLINE.rocAuc.model.toFixed(3)}</b>로 올랐어요.
      </p>
    </Card>
  );
}

// ④ 피처 묶음을 하나씩 더하거나 빼며 비교
function FeatureCard() {
  const [tab, setTab] = useState("adding");
  return (
    <Card number="4" title="어떤 정보가 중요했나" note="7월 기록으로 비교">
      <div className="md-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "adding"} className={tab === "adding" ? "md-tab md-tab-on" : "md-tab"} onClick={() => setTab("adding")}>
          하나씩 더하면
        </button>
        <button role="tab" aria-selected={tab === "removing"} className={tab === "removing" ? "md-tab md-tab-on" : "md-tab"} onClick={() => setTab("removing")}>
          하나씩 빼면
        </button>
      </div>
      {tab === "adding" ? <Adding /> : <Removing />}
    </Card>
  );
}

function Adding() {
  const max = Math.max(...ADDING.map((r) => r.ap));
  return (
    <>
      <table className="md-table">
        <thead>
          <tr>
            <th>쓴 정보</th>
            <th>정확도 (AP)</th>
            <th>처음 본 상품 구분력</th>
          </tr>
        </thead>
        <tbody>
          {ADDING.map((r) => (
            <tr key={r.label} className={r.chosen ? "md-chosen" : undefined}>
              <td>
                {r.label}
                {r.chosen && <em className="md-badge">채택</em>}
              </td>
              <td>
                <i className="md-mini">
                  <b style={{ width: `${(r.ap / max) * 100}%` }} />
                </i>
                {r.ap.toFixed(3)}
              </td>
              <td>{r.firstAuc.toFixed(3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="md-plain">
        <b>장바구니</b>를 더하면 정확도가, <b>상품 통계</b>(평소 잘 팔리는 상품인지)를 더하면 처음 본 상품을 구분하는 힘이 크게
        올라요. 시각·방문·과거 구매는 더해도 거의 그대로라 뺐어요.
      </p>
      <small className="md-caveat">"조회만" 정확도에는 장바구니 정보가 일부 섞여 실제보다 높게 나왔어요 (조회한 상품만 따로 비교하면 0.027).</small>
    </>
  );
}

function Removing() {
  const max = Math.max(...REMOVING.rows.map((r) => r.drop));
  return (
    <>
      <ul className="md-bars md-bars-drop">
        {REMOVING.rows.map((r, i) => (
          <li key={r.label} className={i === 0 ? "md-chosen" : undefined}>
            <span>{r.label} 빼기</span>
            <i>
              <b style={{ width: `${Math.max(2, (r.drop / max) * 100)}%` }} />
            </i>
            <em>−{r.drop.toFixed(3)}</em>
          </li>
        ))}
      </ul>
      <p className="md-plain">
        모든 정보를 쓴 모델(정확도 {REMOVING.full.toFixed(3)})에서 하나씩 빼 봤어요. <b>장바구니를 빼면 가장 크게</b> 떨어지고,
        시각·방문·과거 구매는 빼도 거의 차이가 없어요.
      </p>
    </>
  );
}

// ⑤ 확률을 믿을 수 있나 (보정)
function CalibrationCard() {
  const W = 260;
  const H = 180;
  const pad = { l: 30, r: 8, t: 8, b: 26 };
  const top = 32;
  const x = (v) => pad.l + (v / top) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  return (
    <Card number="5" title="확률을 믿을 수 있나" note="8~9월 시험 결과">
      <svg className="md-calibration" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="예측 확률과 실제 구매 비율">
        {[0, 8, 16, 24, 32].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="md-gridline" />
            <text x={pad.l - 4} y={y(v) + 3} className="md-axis" textAnchor="end">
              {v}%
            </text>
            <text x={x(v)} y={H - 12} className="md-axis" textAnchor="middle">
              {v}%
            </text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(top)} y2={y(top)} className="md-diagonal" />
        {CALIBRATION.map((c) => (
          <circle key={c.predicted} cx={x(c.predicted)} cy={y(c.actual)} r="4.5" className="md-point" />
        ))}
        <text x={x(16)} y={H - 1} className="md-axis md-axis-title" textAnchor="middle">
          AI가 예측한 확률
        </text>
      </svg>
      <p className="md-plain">
        점이 대각선 위에 있을수록 정직한 확률이에요. AI가 <b>30%라고 하면 실제로 약 30%</b>가 샀어요 (29.5% → 29.5%).
      </p>
      <div className="md-horizon">
        <span>앞으로 10분 예상 판매 합계</span>
        <b>{Math.round(HORIZON.expected).toLocaleString()}건</b>
        <span>실제</span>
        <b>{HORIZON.actual.toLocaleString()}건</b>
      </div>
    </Card>
  );
}

function Guide({ onClose }) {
  return (
    <div className="md-guide-backdrop" role="dialog" aria-modal="true" aria-labelledby="md-guide-title">
      <div className="md-guide">
        <h2 id="md-guide-title">이 화면은 이렇게 봐요</h2>
        <ol>
          <li>
            <b>1</b>
            <div>
              <strong>AI는 과거 기록으로 공부하고, 처음 보는 손님으로 시험을 봤어요</strong>
              <span>2015년 5~6월 기록으로 공부하고, 공부할 때 본 적 없는 8~9월 손님으로 시험을 봤어요.</span>
            </div>
          </li>
          <li>
            <b>2</b>
            <div>
              <strong>보라색이 지금 모델이에요</strong>
              <span>단순한 방법(가장 많이 본 상품 찍기)과 이전 모델(조회 기록만 사용)을 회색으로 함께 보여줘요.</span>
            </div>
          </li>
          <li>
            <b>3</b>
            <div>
              <strong>어떤 정보가 예측에 중요했는지도 볼 수 있어요</strong>
              <span>④번 칸에서 정보를 하나씩 더하거나 빼며 정확도가 어떻게 바뀌는지 비교해 보세요.</span>
            </div>
          </li>
        </ol>
        <button className="md-start" onClick={onClose}>
          확인했어요
        </button>
      </div>
    </div>
  );
}
