import { LOW_SCORE, stateAt } from "./playback";

// 점수(구매 확률이 평소의 몇 배인지)에 따라 손님 동그라미 색을 나눈다. 1.5배 미만은 구경 손님.
export function scoreLevel(score) {
  if (score >= 3) return "high";
  if (score >= LOW_SCORE) return "mid";
  return "low";
}

export const LEVEL_TEXT = { high: "살 가능성 높음", mid: "관심 있음", low: "구경 중" };

// 이 방식에서 다음에 들어갈 순서대로 대기열을 정렬한다 (서버의 처리 순서와 같은 기준).
// 대기열은 요청 단위라 한 손님이 여러 번 있을 수 있어, 화면에는 손님마다 맨 앞 자리 하나만 보여준다.
function queueOrder(waiting, policy, alpha) {
  const key = policy === "fifo" ? (e) => e.t : (e) => -(e.score - (policy === "aging" ? alpha : 0) * e.t);
  const seen = new Set();
  return [...waiting]
    .sort((a, b) => key(a) - key(b))
    .filter((e) => {
      if (seen.has(e.user)) return false;
      seen.add(e.user);
      return true;
    });
}

const MAX_QUEUE = 48;
const MAX_GONE = 90;
// 구매 손님이 떠난 뒤 알림을 보여주는 시간 (재생 시간 기준 초)
const ALERT_SECONDS = 4;

// 한 방식의 줄: 지킨 구매 손님과 떠난 손님 숫자, 입구 앞 줄, 떠난 손님
export default function ReplayLane({ icon, title, subtitle, replay, time, variant }) {
  const state = stateAt(replay, time);
  if (!state) return <section className="peak-lane peak-lane-empty">불러오는 중...</section>;

  const queue = queueOrder(state.waiting, replay.policy, replay.alpha);
  // 알림 시간 안에 떠난 구매 손님을 모두 모은다 (연달아 떠나도 한 줄에 다 보이게)
  const lost = state.buyerLeaves.filter((e) => time - e.t < ALERT_SECONDS);
  const latest = lost.at(-1);
  const gone = state.gone.slice(-MAX_GONE);

  return (
    <section className={`peak-lane peak-lane-${variant} ${latest ? "peak-lane-alert" : ""}`}>
      {/* key를 가장 최근 사건으로 바꿔서 새로 떠날 때마다 깜빡임이 다시 시작되게 한다 */}
      {latest && <div key={latest.request} className="peak-lane-flash" />}
      <header className="peak-lane-head">
        <span className="peak-lane-icon">{icon}</span>
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
      </header>

      <div className="peak-score">
        <div className="peak-score-main">
          <span>🛒 지킨 구매 손님</span>
          <b>
            {state.protectedBuyers}
            <small> / {state.buyers}명</small>
          </b>
        </div>
        <div className="peak-score-side">
          <span>😣 기다리다 떠난 손님</span>
          <b>
            {state.left}
            <small>명</small>
          </b>
        </div>
      </div>

      <div className="peak-alert-slot">
        {latest && (
          <div key={latest.request} className="peak-alert">
            🛒 살 손님이 기다리다 떠났어요{lost.length > 1 ? ` (${lost.length}명)` : ""}
          </div>
        )}
      </div>

      <div className="peak-line" aria-label="입구 앞 줄 (왼쪽이 다음 차례)">
        <div className="peak-line-head">
          <span>🚪 입구 앞 줄</span>
          <small>{queue.length > 0 ? `${queue.length}명 기다리는 중 · 왼쪽부터 들어가요` : "기다리는 손님 없음"}</small>
        </div>
        <div className="peak-tokens">
          {queue.slice(0, MAX_QUEUE).map((e, i) => (
            <Token key={e.user} level={scoreLevel(e.score)} buyer={e.buyer} next={i === 0} />
          ))}
          {queue.length > MAX_QUEUE && <span className="peak-more">+{queue.length - MAX_QUEUE}</span>}
        </div>
      </div>

      <div className="peak-gone" aria-label="기다리다 떠난 손님">
        <div className="peak-line-head">
          <span>👋 기다리다 떠난 손님</span>
          {state.gone.length > MAX_GONE && <small>최근 {MAX_GONE}명</small>}
        </div>
        <div className="peak-tokens peak-tokens-small">
          {gone.map((g) => (
            <Token key={g.user} level={scoreLevel(g.score)} buyer={g.buyer} />
          ))}
        </div>
      </div>
    </section>
  );
}

// 손님 한 명. 색은 AI가 본 살 가능성, 🛒는 실제로 산 손님
export function Token({ level, buyer, next }) {
  return (
    <span
      className={`peak-token peak-token-${level} ${buyer ? "is-buyer" : ""} ${next ? "is-next" : ""}`}
      title={`${LEVEL_TEXT[level]}${buyer ? " · 실제로 산 손님" : ""}`}
    >
      {buyer ? "🛒" : ""}
    </span>
  );
}
