import { Routes, Route, Link, useLocation } from "react-router-dom";
// 지금 시작 화면 메뉴에 있는 화면
import StartPage from "./pages/StartPage";
import ModelPage from "./model/ModelPage";
import SimulationPage from "./simulation/SimulationPage";
import GamePage from "./game/GamePage";
import PeakPage from "./peak/PeakPage";
// 예전 화면 (legacy/README.md). 시작 화면 메뉴에는 없고 주소로만 들어간다.
import { ShoppingProvider } from "./legacy/shop/ShoppingContext";
import HomePage from "./legacy/shop/HomePage";
import ProductDetailPage from "./legacy/shop/ProductDetailPage";
import CheckoutPage from "./legacy/shop/CheckoutPage";
import WaitingPage from "./legacy/shop/WaitingPage";
import ResultPage from "./legacy/shop/ResultPage";
import StageModal from "./legacy/shop/StageModal";
import DashboardPage from "./legacy/admin/DashboardPage";
import GuessPage from "./legacy/guess/GuessPage";
import "./styles.css";

function Layout() {
  const location = useLocation();
  const { pathname } = location;
  // 체험시작 화면, 피크타임 시뮬레이션 화면, 판매자 대시보드, 구매 맞히기 게임, 판매 시뮬레이션, 모델 성능에는 쇼핑몰 상단바를 안 보여줌
  const hideNavbar = ["/", "/peak", "/admin", "/guess", "/simulation", "/model", "/game"].includes(pathname);
  // 상품 목록 버튼은 쇼핑 중(상세·결제)에만 보여준다.
  // 결제 후에는 결과 화면의 "처음으로"로만 나가야 새 세션으로 시작된다.
  const showListButton = pathname.startsWith("/products/") || pathname.startsWith("/checkout/");
  // 단계별 모달은 쇼핑 중(목록·상세)에만 띄운다. 결제·결과 화면에서는 띄우지 않는다.
  const showStageModal = pathname === "/main" || pathname.startsWith("/products/");

  return (
    <>
      {!hideNavbar && (
        <nav className="navbar">
          {/* 로고는 링크가 아님: 결제 후 로고로 쇼핑에 돌아가면 끝난 세션에 조회가 쌓이지 않음 */}
          <span className="brand">PickCast</span>
          {showListButton && (
            <Link to="/main" className="nav-link">
              상품 목록
            </Link>
          )}
        </nav>
      )}
      <Routes>
        <Route path="/" element={<StartPage />} />
        <Route path="/main" element={<HomePage />} />
        <Route path="/products/:id" element={<ProductDetailPage />} />
        <Route path="/checkout/:id" element={<CheckoutPage />} />
        <Route path="/waiting" element={<WaitingPage />} />
        <Route path="/result" element={<ResultPage />} />
        <Route path="/peak" element={<PeakPage />} />
        <Route path="/admin" element={<DashboardPage />} />
        <Route path="/guess" element={<GuessPage />} />
        <Route path="/simulation" element={<SimulationPage />} />
        <Route path="/model" element={<ModelPage />} />
        <Route path="/game" element={<GamePage />} />
      </Routes>
      {showStageModal && <StageModal />}
    </>
  );
}

export default function App() {
  return (
    <ShoppingProvider>
      <Layout />
    </ShoppingProvider>
  );
}
