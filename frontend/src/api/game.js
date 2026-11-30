// '판매자의 하루' 게임 API 호출.
// 응답 형식은 backend/README.md 의 "'판매자의 하루' 게임" 항목을 따름.

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

// 카테고리, 게임 규칙, 손님별 행동(게임 시각)과 행동 직후의 구매 확률
export async function fetchGame() {
  const res = await fetch(`${API_BASE}/game`);
  if (!res.ok) {
    throw new Error(`서버 응답 오류 (status ${res.status})`);
  }
  return res.json();
}
