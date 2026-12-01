import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchPeakReplay, fetchPeakResults, fetchPeakWindows } from "../api/peak";
import { LineChart, TradeoffChart } from "./charts";
import { leaveTimeline, replayDuration, stateAt, ticksUntil, usePlayback } from "./playback";
import ReplayLane, { LEVEL_TEXT, Token } from "./ReplayLane";
import "./peak.css";

// 피크타임 우선 처리 (확장 기능 3). 쇼핑 체험과 별개라 세션을 만들지 않는다.
// 손님이 몰려 쇼핑몰 서버 앞에 줄이 생긴 장면을 "가게 입구 줄"처럼 보여준다.
// 같은 손님들을 왼쪽은 선착순, 오른쪽은 AI가 계산한 구매 확률이 높은 손님부터 들여보낸다.
// 화면은 두 개: 재생(두 줄을 나란히) / 결과(이 장면과 붐비는 시간대 100개 전체). 처음 들어오면 설명을 먼저 보여준다.
// 장면·몰림 정도·방식 같은 조절은 "자세히 조절"을 눌러야 펼쳐진다.

// 배려 세기(에이징 α) 단계. 0은 배려 없음(= 살 확률 순)이라 뺀다.
const ALPHAS = [0.5, 1, 2, 5, 10, 20, 50, 100];
const SPEEDS = [1, 2, 4];
// peak.css의 색 변수와 같은 값 (SVG 그래프에 직접 넣어야 해서 여기에도 둔다)
const COLORS = { fifo: "#6b9a4c", priority: "#6f62b8", aging: "#c27a2c" };
// 처음 보여줄 장면 (0부터 센 번호, 화면에는 4번). 다섯 장면 중 차이가 가장 잘 보인다.
// 장면 하나는 예시일 뿐이라 효과 판단은 전체 결과로 하게 안내한다.
const DEFAULT_WINDOW = 3;

function percent(value) {
  return `${(value * 100).toFixed(0)}%`;
}

// 비율 × 전체 구매 손님 수 = 지킨 사람 수 (비율이 사람 수로 계산된 값이라 반올림하면 정확히 돌아온다)
function buyersKept(row, buyers) {
  return Math.round(row.protected_buyer_rate * buyers);
}

// "5명 더 지켰어요" / "2명 덜 지켰어요" / "같은 수만큼 지켰어요"
function moreLess(diff, more, less, same) {
  if (diff > 0) return `${diff}명 ${more}`;
  if (diff < 0) return `${-diff}명 ${less}`;
  return same;
}

export default function PeakPage() {
  const [view, setView] = useState("play");
  const [guide, setGuide] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [windows, setWindows] = useState([]);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);

  const [windowIndex, setWindowIndex] = useState(DEFAULT_WINDOW);
  const [policy, setPolicy] = useState("priority");
  const [alphaIndex, setAlphaIndex] = useState(ALPHAS.indexOf(20));
  const [overload, setOverload] = useState(1.5);
  const [speed, setSpeed] = useState(2);
  const [lanes, setLanes] = useState({ fifo: null, priority: null });

  const alpha = ALPHAS[alphaIndex];

  useEffect(() => {
    Promise.all([fetchPeakWindows(), fetchPeakResults()])
      .then(([w, r]) => {
        setWindows(w.windows);
        setResults(r);
      })
      .catch((err) => setError(err.message));
  }, []);

  // 조절값이 바뀌면 같은 장면을 두 방식으로 다시 불러온다. 슬라이더를 움직이는 동안은 잠깐 기다린다.
  useEffect(() => {
    const timer = setTimeout(() => {
      Promise.all([
        fetchPeakReplay({ window: windowIndex, policy: "fifo", alpha: 0, overload }),
        fetchPeakReplay({ window: windowIndex, policy, alpha, overload }),
      ])
        .then(([fifo, priority]) => setLanes({ fifo, priority }))
        .catch((err) => setError(err.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [windowIndex, policy, alpha, overload]);

  const duration = Math.max(replayDuration(lanes.fifo), replayDuration(lanes.priority));
  const { time, playing, play, pause, reset } = usePlayback(duration, speed);

  // 장면이나 조절값이 바뀌면 처음부터
  useEffect(() => {
    reset();
  }, [lanes, reset]);

  const ready = Boolean(lanes.fifo && lanes.priority && results);
  const finished = duration > 0 && time >= duration;
  // 오른쪽 줄 이름: 줄 제목(길게), 결과 문장·막대에 쓰는 짧은 이름, 주어 조사를 붙인 이름
  const aiLaneTitle = policy === "aging" ? "살 확률 높은 손님 먼저 + 오래 기다린 손님 배려" : "살 확률 높은 손님 먼저";
  const aiTitle = policy === "aging" ? "살 확률 순 + 배려" : "살 확률 순";
  const aiSubject = policy === "aging" ? "살 확률 순 + 배려가" : "살 확률 순이";
  const aiSubtitle =
    policy === "aging"
      ? "AI가 계산한 구매 확률이 높은 순서로, 오래 기다린 손님은 앞으로 당겨요"
      : "AI가 계산한 구매 확률이 높은 순서로 들여보내요";

  if (error) {
    return (
      <div className="peak-page">
        <p className="peak-error">{error} — 백엔드 서버가 켜져 있는지 확인해주세요.</p>
        <Link to="/" className="peak-back">
          ← 처음으로
        </Link>
      </div>
    );
  }

  return (
    <div className={view === "play" ? "peak-page peak-page-play" : "peak-page"}>
      <header className="peak-topbar">
        <Link to="/" className="peak-back" aria-label="처음으로">
          ←
        </Link>
        <div className="peak-title">
          <h1>피크타임 우선 처리</h1>
          <p>손님이 몰려 줄이 생길 때, 살 것 같은 손님부터 들여보내면 어떻게 될까요?</p>
        </div>

        <nav className="peak-views" aria-label="화면 고르기">
          <button className={view === "play" ? "is-active" : ""} onClick={() => setView("play")}>
            🎬 재생
          </button>
          <button
            className={view === "result" ? "is-active" : ""}
            onClick={() => {
              pause();
              setView("result");
            }}
            disabled={!ready}
          >
            📊 결과
          </button>
        </nav>
        <button
          className="peak-help"
          onClick={() => {
            pause();
            setGuide(true);
          }}
        >
          ? 보는 법
        </button>
      </header>

      {view === "play" && (
        <>
          <div className="peak-controls">
            {playing ? (
              <button className="peak-play" onClick={pause}>
                ❚❚ 잠깐 멈춤
              </button>
            ) : (
              <button className="peak-play" onClick={play} disabled={!ready}>
                ▶ {finished ? "다시 보기" : time > 0 ? "이어서" : "재생"}
              </button>
            )}
            <button className="peak-chip" onClick={reset} disabled={time === 0}>
              처음부터
            </button>
            <div className="peak-speeds" role="group" aria-label="재생 속도">
              {SPEEDS.map((s) => (
                <button key={s} className={`peak-chip ${s === speed ? "is-active" : ""}`} onClick={() => setSpeed(s)}>
                  x{s}
                </button>
              ))}
            </div>
            <div className="peak-progress" aria-label="재생 진행">
              <span className="peak-progress-bar">
                <i style={{ width: `${duration ? (time / duration) * 100 : 0}%` }} />
              </span>
              <small>실제 1시간을 약 1분으로 줄여 재생해요</small>
            </div>
            <button
              className={`peak-chip peak-settings-toggle ${settingsOpen ? "is-active" : ""}`}
              onClick={() => setSettingsOpen((o) => !o)}
              aria-expanded={settingsOpen}
            >
              ⚙ 자세히 조절
            </button>
          </div>

          {settingsOpen && (
            <Settings
              windows={windows}
              windowIndex={windowIndex}
              onWindow={setWindowIndex}
              overload={overload}
              onOverload={setOverload}
              baseOverload={results?.settings.overload}
              policy={policy}
              onPolicy={setPolicy}
              alphaIndex={alphaIndex}
              onAlpha={setAlphaIndex}
            />
          )}

          <div className="peak-stage">
            <ReplayLane
              variant="fifo"
              icon="🚶"
              title="선착순"
              subtitle="먼저 온 손님부터 들여보내요"
              replay={lanes.fifo}
              time={time}
            />
            <ReplayLane
              variant="priority"
              icon="🛒"
              title={aiLaneTitle}
              subtitle={aiSubtitle}
              replay={lanes.priority}
              time={time}
            />
          </div>

          <footer className="peak-bottom">
            {finished && ready ? (
              <div className="peak-finish">
                <span>
                  🏁 끝! <b>{aiSubject}</b> 구매 손님을{" "}
                  <b>{moreLess(sceneDiff(lanes, duration).kept, "더 지켰어요", "덜 지켰어요", "같은 수만큼 지켰어요")}</b>
                </span>
                <button className="peak-play" onClick={() => setView("result")}>
                  결과 보기 →
                </button>
              </div>
            ) : (
              <Legend />
            )}
          </footer>
        </>
      )}

      {view === "result" && ready && (
        <Results
          lanes={lanes}
          duration={duration}
          results={results}
          windowIndex={windowIndex}
          overload={overload}
          aiTitle={aiTitle}
          aiSubject={aiSubject}
          onReplay={() => {
            reset();
            setView("play");
          }}
        />
      )}

      <p className="peak-footnote">
        2015년 실제 쇼핑몰 기록 중 AI가 학습하지 않은 붐비는 시간대 · 조회 기록만 쓰는 이전 모델(v2) 기준 · 데이터: Retailrocket
        recommender system dataset (CC BY-NC-SA 4.0)
      </p>

      {guide && (
        <Guide
          ready={ready}
          onStart={() => {
            setGuide(false);
            setView("play");
            play();
          }}
        />
      )}
    </div>
  );
}

// 끝까지 돌렸을 때 살 확률 순 쪽이 선착순보다 지킨 구매 손님, 떠난 손님, 떠난 구경 손님이 몇 명 다른지
function sceneDiff(lanes, duration) {
  const fifo = stateAt(lanes.fifo, duration);
  const ai = stateAt(lanes.priority, duration);
  return {
    fifo,
    ai,
    kept: ai.protectedBuyers - fifo.protectedBuyers,
    left: ai.left - fifo.left,
    lowLeft: ai.lowLeft - fifo.lowLeft,
  };
}

function Legend() {
  return (
    <div className="peak-legend-row">
      <span className="peak-legend-item">
        <Token level="high" /> {LEVEL_TEXT.high}
      </span>
      <span className="peak-legend-item">
        <Token level="mid" /> {LEVEL_TEXT.mid}
      </span>
      <span className="peak-legend-item">
        <Token level="low" /> {LEVEL_TEXT.low}
      </span>
      <span className="peak-legend-item">
        <Token level="high" buyer /> 실제로 산 손님
      </span>
      <span className="peak-legend-hint">살 손님이 기다리다 떠나면 그 줄이 빨갛게 깜빡여요</span>
    </div>
  );
}

// "자세히 조절"을 누르면 펼쳐지는 칸: 장면, 손님 몰림 정도, 오른쪽 줄 세우는 방식, 배려 세기
function Settings({ windows, windowIndex, onWindow, overload, onOverload, baseOverload, policy, onPolicy, alphaIndex, onAlpha }) {
  return (
    <div className="peak-settings">
      <div className="peak-setting">
        <span>장면</span>
        <div className="peak-chips">
          {windows.map((w) => (
            <button
              key={w.window}
              className={`peak-chip ${w.window === windowIndex ? "is-active" : ""}`}
              onClick={() => onWindow(w.window)}
              title={`구매 손님 ${w.buyers}명`}
            >
              {w.window + 1}번
            </button>
          ))}
        </div>
      </div>
      <label className="peak-setting">
        <span>
          손님 몰림 정도 <b>{overload.toFixed(1)}배</b>
        </span>
        <input type="range" min="1" max="3" step="0.1" value={overload} onChange={(e) => onOverload(Number(e.target.value))} />
        <small>서버가 감당할 수 있는 양의 몇 배가 몰리는지{baseOverload != null ? ` (기본 ${baseOverload}배)` : ""}</small>
      </label>
      <div className="peak-setting">
        <span>오른쪽 줄 세우는 방식</span>
        <div className="peak-chips">
          <button className={`peak-chip ${policy === "priority" ? "is-active" : ""}`} onClick={() => onPolicy("priority")}>
            살 확률 높은 손님 먼저
          </button>
          <button className={`peak-chip ${policy === "aging" ? "is-active" : ""}`} onClick={() => onPolicy("aging")}>
            + 오래 기다린 손님 배려
          </button>
        </div>
      </div>
      <label className={`peak-setting ${policy === "aging" ? "" : "is-disabled"}`}>
        <span>
          배려 세기 <b>{alphaIndex + 1}단계</b>
        </span>
        <input
          type="range"
          min="0"
          max={ALPHAS.length - 1}
          value={alphaIndex}
          disabled={policy !== "aging"}
          onChange={(e) => onAlpha(Number(e.target.value))}
        />
        <small>강할수록 선착순에 가까워져요 (에이징 α={ALPHAS[alphaIndex]})</small>
      </label>
    </div>
  );
}

// 결과: 왼쪽은 방금 본 장면, 오른쪽은 붐비는 시간대 100개 전체. 그래프와 실험 조건은 "자세히 보기"에 접어 둔다.
function Results({ lanes, duration, results, windowIndex, overload, aiTitle, aiSubject, onReplay }) {
  const scene = sceneDiff(lanes, duration);
  const { fifo, priority, aging } = results.test;
  const { settings } = results;
  const buyers = fifo.buyers;
  const chosen = settings.chosen_alpha;
  const overallRows = [
    { name: "선착순", row: fifo, color: COLORS.fifo },
    { name: "살 확률 순", row: priority, color: COLORS.priority },
    { name: "살 확률 순 + 배려", row: aging, color: COLORS.aging },
  ];

  return (
    <section className="peak-results">
      <div className="peak-result-grid">
        <article className="peak-result-card">
          <header>
            <span className="peak-badge">방금 본 장면</span>
            <small>
              {windowIndex + 1}번 장면 · 손님 몰림 {overload.toFixed(1)}배
            </small>
          </header>
          <h2>
            {aiSubject} 구매 손님을 <em>{moreLess(scene.kept, "더 지켰어요", "덜 지켰어요", "같은 수만큼 지켰어요")}</em>
          </h2>
          <p>
            {scene.left > 0
              ? `대신 기다리다 떠난 손님은 ${scene.left}명 더 많아요. 대부분 구경하던 손님이에요.`
              : scene.left < 0
                ? `떠난 손님도 ${-scene.left}명 더 적어요.`
                : "떠난 손님 수는 같아요."}
          </p>
          <Compare
            label="🛒 지킨 구매 손님"
            base={scene.fifo.buyers}
            rows={[
              { name: "선착순", value: scene.fifo.protectedBuyers, color: COLORS.fifo, text: `${scene.fifo.protectedBuyers} / ${scene.fifo.buyers}명` },
              { name: aiTitle, value: scene.ai.protectedBuyers, color: COLORS.priority, text: `${scene.ai.protectedBuyers} / ${scene.ai.buyers}명` },
            ]}
          />
          <Compare
            label="😣 기다리다 떠난 손님"
            tone="bad"
            base={Math.max(1, scene.fifo.left, scene.ai.left)}
            rows={[
              { name: "선착순", value: scene.fifo.left, color: COLORS.fifo, text: `${scene.fifo.left}명` },
              { name: aiTitle, value: scene.ai.left, color: COLORS.priority, text: `${scene.ai.left}명` },
            ]}
          />
          <p className="peak-note">장면 하나에는 살 손님이 7~8명뿐이라 결과가 들쭉날쭉해요. 효과는 오른쪽 전체 결과로 판단해 주세요.</p>
        </article>

        <article className="peak-result-card peak-result-main">
          <header>
            <span className="peak-badge peak-badge-dark">붐비는 시간대 100개 전체</span>
            <small>
              손님 {fifo.users.toLocaleString()}명 · 손님 몰림 {settings.overload}배
            </small>
          </header>
          <h2>
            살 손님 {buyers}명 중 선착순은 <em>{buyersKept(fifo, buyers)}명</em>, 살 확률 순은{" "}
            <em>{buyersKept(priority, buyers)}명</em>을 지켜요
          </h2>
          <p>
            대신 살 확률 순에서는 구경 손님이 밀려 {percent(fifo.low_left_rate)} → {percent(priority.low_left_rate)}가 떠나요. 오래 기다린
            손님을 배려하면 구경 손님 이탈은 {percent(aging.low_left_rate)}로 거의 그대로 두고 살 손님을{" "}
            {buyersKept(aging, buyers) - buyersKept(fifo, buyers)}명 더 지켜요.
          </p>
          <Compare
            label="🛒 지킨 구매 손님"
            base={buyers}
            rows={overallRows.map((r) => ({ name: r.name, value: buyersKept(r.row, buyers), color: r.color, text: `${buyersKept(r.row, buyers)}명` }))}
          />
          <Compare
            label="👀 기다리다 떠난 구경 손님 비율"
            tone="bad"
            base={1}
            rows={overallRows.map((r) => ({ name: r.name, value: r.row.low_left_rate, color: r.color, text: percent(r.row.low_left_rate) }))}
          />
          {overload !== settings.overload && (
            <p className="peak-note">전체 결과는 손님 몰림 {settings.overload}배 기준이에요. 지금 장면은 {overload.toFixed(1)}배로 바꿔 봤어요.</p>
          )}
        </article>
      </div>

      <details className="peak-details">
        <summary>자세히 보기 (그래프 · 실험 조건)</summary>
        <Details lanes={lanes} duration={duration} results={results} chosen={chosen} />
      </details>

      <div className="peak-result-actions">
        <button className="peak-play" onClick={onReplay}>
          ▶ 다시 보기
        </button>
        <Link to="/" className="peak-chip">
          처음 화면으로
        </Link>
      </div>
    </section>
  );
}

// 한 지표를 방식별 막대로 비교한다. rows: [{ name, value, color, text }], base: 막대 100%의 값
function Compare({ label, rows, base, tone }) {
  return (
    <div className={`peak-compare ${tone === "bad" ? "peak-compare-bad" : ""}`}>
      <span className="peak-compare-label">{label}</span>
      {rows.map((r) => (
        <div key={r.name} className="peak-compare-row">
          <span>{r.name}</span>
          <div className="peak-compare-bar">
            <i style={{ width: `${Math.min(100, (r.value / base) * 100)}%`, background: r.color }} />
          </div>
          <b>{r.text}</b>
        </div>
      ))}
    </div>
  );
}

// 접어 둔 자세한 내용: 이 장면의 시간에 따른 그래프, 배려 세기에 따른 맞바꿈, 실험 조건
function Details({ lanes, duration, results, chosen }) {
  const leaves = useMemo(() => ({ fifo: leaveTimeline(lanes.fifo), priority: leaveTimeline(lanes.priority) }), [lanes]);
  const { settings } = results;
  const series = (pick) => [
    { name: "선착순", color: COLORS.fifo, points: pick("fifo") },
    { name: "살 확률 순", color: COLORS.priority, points: pick("priority") },
  ];
  const curve = results.test_alpha_curve ?? results.valid_alpha_curve;
  const points = curve.map((r) => ({
    x: r.low_left_rate,
    y: r.protected_buyer_rate,
    fifo: r.policy === "fifo",
    highlight: r.policy !== "fifo" && r.alpha === chosen,
    label: r.policy === "fifo" ? "선착순" : r.alpha === chosen ? `선택 α=${chosen}` : `α=${r.alpha}`,
  }));
  const conditions = [
    `붐비는 시간대 ${settings.windows}개 (AI가 학습하지 않은 test 구간, 손님 ${results.test.fifo.users.toLocaleString()}명)`,
    `1시간을 ${settings.compressed_seconds_per_hour}초로 줄여 재생`,
    `손님 몰림 ${settings.overload}배 (서버 처리량 = 들어오는 양 ÷ ${settings.overload})`,
    `${settings.timeout_seconds}초 넘게 기다리면 떠남`,
    `구경 손님 = 살 가능성이 평소의 ${settings.low_score}배 미만`,
    `배려 세기(α=${chosen})는 valid 구간에서 "구경 손님 이탈이 ${settings.max_extra_low_leave * 100}%p 넘게 늘지 않는" 기준으로 미리 고름`,
    `구매 확률 모델 ${settings.model_version}`,
  ];
  return (
    <div className="peak-details-body">
      <div className="peak-details-charts">
        <LineChart
          title="이 장면: 줄에 선 요청 수"
          xMax={duration}
          xLabel="초"
          series={series((n) => ticksUntil(lanes[n], duration).map((t) => ({ x: t.t, y: t.queue })))}
        />
        <LineChart
          title="이 장면: 떠난 구매 손님 (누적)"
          xMax={duration}
          xLabel="초"
          yMax={Math.max(1, lanes.fifo.summary.buyers)}
          series={series((n) => leaves[n].map((p) => ({ x: p.t, y: p.buyerLeft })))}
        />
        <TradeoffChart title="전체: 배려 세기(α)에 따라 맞바꾸는 관계" points={points} />
      </div>
      <ul className="peak-conditions">
        {conditions.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <p className="peak-note">
        "들어가기만 하면 원래대로 샀을 것"이라는 가정 위의 시뮬레이션이에요. 실제 효과는 A/B 테스트로 확인해야 해요. 살 가능성은
        조회 행동만으로 계산하고 개인 정보는 쓰지 않아요.
      </p>
    </div>
  );
}

function Guide({ ready, onStart }) {
  return (
    <div className="peak-guide-backdrop" role="dialog" aria-modal="true" aria-labelledby="peak-guide-title">
      <div className="peak-guide">
        <h2 id="peak-guide-title">이 화면은 이렇게 봐요</h2>
        <ol>
          <li>
            <b>1</b>
            <div>
              <strong>세일 시간에는 손님이 한꺼번에 몰려요</strong>
              <span>
                쇼핑몰 서버가 한 번에 받을 수 있는 손님은 정해져 있어서, 넘치면 입구에 줄이 생겨요. 너무 오래 기다린 손님은 그냥 나가
                버려요. 그중엔 물건을 살 손님도 있어요.
              </span>
            </div>
          </li>
          <li>
            <b>2</b>
            <div>
              <strong>같은 손님들을 두 가지 방법으로 줄 세워요</strong>
              <span>
                왼쪽은 온 순서대로(선착순), 오른쪽은 살 확률이 높은 손님부터 들여보내요. 살 확률은 AI가 손님의 조회 기록으로 계산해요. 동그라미가 진한 보라일수록 살
                가능성이 높고, 🛒는 실제로 산 손님이에요.
              </span>
            </div>
          </li>
          <li>
            <b>3</b>
            <div>
              <strong>🛒 살 손님을 어느 쪽이 더 지키는지 보세요</strong>
              <span>대신 오른쪽 줄에서는 구경하던 손님이 더 오래 기다리다 떠나요. 다 보면 결과에서 두 방법을 비교해요.</span>
            </div>
          </li>
        </ol>
        <button className="peak-play peak-guide-start" onClick={onStart} disabled={!ready}>
          {ready ? "▶ 시작하기" : "불러오는 중…"}
        </button>
      </div>
    </div>
  );
}
