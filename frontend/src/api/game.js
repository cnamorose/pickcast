// '판매자의 하루' 게임 API 호출.
// 응답 형식은 backend/README.md 의 "'판매자의 하루' 게임" 항목을 따름.

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

// 카테고리, 게임 규칙, 라운드별 손님 행동(게임 시각)과 행동 직후의 구매 확률
export async function fetchGame() {
  const res = await fetch(`${API_BASE}/game`);
  if (!res.ok) {
    throw new Error(`서버 응답 오류 (status ${res.status})`);
  }
  return res.json();
}

// 게임 랭킹 (기본 TOP 10, limit 최대 50): { scores: [{ id, rank, nickname, total, round1, round2, created_at }] }
export async function fetchScores(limit = 10) {
  const res = await fetch(`${API_BASE}/game/scores?limit=${limit}`);
  if (!res.ok) {
    throw new Error(`서버 응답 오류 (status ${res.status})`);
  }
  return res.json();
}

// 점수 등록: { id, rank, total, scores }
export async function postScore(nickname, round1, round2) {
  const res = await fetch(`${API_BASE}/game/scores`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, round1, round2 }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : `서버 응답 오류 (status ${res.status})`);
  }
  return res.json();
}
