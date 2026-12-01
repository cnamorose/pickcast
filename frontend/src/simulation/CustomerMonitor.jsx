import { formatPrice } from "../utils/format";
import {
  CATALOG_SIZE,
  cartCount,
  catalogFor,
  categoryName,
  clockText,
  customerState,
  customerSubject,
  customerTopic,
  durationText,
  outcomeLines,
  productFor,
  productName,
} from "./simData";

// 왼쪽: 손님이 보는 컴퓨터 화면. 위 탭으로 손님을 고르고, 모니터 안 쇼핑몰에서
// 마우스 커서가 메인(상품 목록)에서 상품을 눌러 상세 페이지로 들어가고, 담고, 결제하는 모습을 보여준다.
// 모니터 아래에는 지금 행동을 설명하는 자막(caption)이 붙는다.

const STATUS = {
  waiting: { label: "아직 안 옴", className: "sim-dot-wait" },
  shopping: { label: "쇼핑 중", className: "sim-dot-live" },
  left: { label: "나감", className: "sim-dot-left" },
};
const CATALOG_COLUMNS = 4;

export default function CustomerMonitor({ journeys, selected, onSelect, auto, onToggleAuto, t, window, threshold, caption }) {
  const journey = journeys.find((j) => j.id === selected);
  const state = customerState(journey, t);

  return (
    <section className="sim-customer" aria-label="손님이 보는 화면">
      <div className="sim-customer-head">
        <span className="sim-section-badge">👤 손님이 보는 화면</span>
        <button className={auto ? "sim-toggle sim-toggle-on" : "sim-toggle"} onClick={onToggleAuto}>
          {auto ? "● 움직이는 손님 자동으로 따라가는 중" : "○ 자동으로 따라가기"}
        </button>
      </div>

      <div className="sim-tabs" role="tablist" aria-label="손님 고르기">
        {journeys.map((j) => {
          const s = customerState(j, t);
          return (
            <button
              key={j.id}
              role="tab"
              aria-selected={j.id === selected}
              className={j.id === selected ? "sim-tab sim-tab-on" : "sim-tab"}
              onClick={() => onSelect(j.id)}
            >
              <span className={`sim-dot ${STATUS[s.status].className}`} />
              손님 {j.id}
              <small>{STATUS[s.status].label}</small>
            </button>
          );
        })}
      </div>

      <div className="sim-monitor">
        <div className="sim-screen">
          {state.status === "waiting" && <Waiting journey={journey} state={state} t={t} window={window} />}
          {state.status === "shopping" && <ShopPage journey={journey} index={state.index} />}
          {state.status === "left" && <Left journey={journey} threshold={threshold} />}
        </div>
        <div className="sim-monitor-chin" />
        <div className="sim-monitor-neck" />
        <div className="sim-monitor-foot" />
      </div>

      {caption}
    </section>
  );
}

// 브라우저 주소창. 메인에서 상세로 넘어갈 때는 주소가 바뀌는 모습도 보여준다.
function BrowserBar({ path, from }) {
  return (
    <div className="sim-browser">
      <span className="sim-browser-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="sim-browser-url">
        🔒 pickcast.shop
        {from != null ? (
          <span className="sim-url-swap">
            <span className="sim-url-from">{from}</span>
            <span className="sim-url-to">{path}</span>
          </span>
        ) : (
          <span>{path}</span>
        )}
      </span>
    </div>
  );
}

function ShopHeader({ count }) {
  return (
    <div className="sim-shop-head">
      <span className="sim-shop-logo">🛍 Pickcast Shop</span>
      <span className="sim-shop-search">찾고 싶은 옷을 검색해 보세요</span>
      <span className="sim-shop-cart" aria-label={`장바구니 ${count}개`}>
        🛒{count > 0 && <b>{count}</b>}
      </span>
    </div>
  );
}

function ShopPage({ journey, index }) {
  const step = journey.steps[index];
  const product = productFor(step.item_id);
  const paid = step.event === "transaction";
  // 새 상품으로 갈 때(첫 행동이거나 앞 행동과 다른 상품)는 메인 목록에서 그 상품을 눌러 들어가는 모습을 보여준다.
  const navigate = !paid && (index === 0 || journey.steps[index - 1].item_id !== step.item_id);
  const path = paid ? "/order/complete" : `/products/${product.id}`;
  const catalog = navigate ? catalogFor(step.item_id, index) : null;
  const tile = catalog && {
    "--tx": `${12.5 + (catalog.target % CATALOG_COLUMNS) * 25}%`,
    "--ty": `${catalog.target < CATALOG_COLUMNS ? 34 : 76}%`,
  };

  return (
    <div className="sim-shop">
      <BrowserBar key={`bar-${index}`} path={path} from={navigate ? "/" : null} />
      <ShopHeader count={cartCount(journey, index)} />
      <div key={index} className={navigate ? "sim-shop-body sim-shop-nav" : "sim-shop-body"} style={tile ?? undefined}>
        {navigate && <Catalog tiles={catalog.tiles} target={catalog.target} />}
        {paid ? (
          <div className="sim-paid">
            <img src={product.image} alt="" />
            <strong>🎉 결제 완료!</strong>
            <span>{productName(step.item_id)}</span>
          </div>
        ) : (
          <div className="sim-product">
            <div className="sim-product-photo">
              <img src={product.image} alt="" />
            </div>
            <div className="sim-product-info">
              <span className="sim-product-cat">{categoryName(step.item_id)}</span>
              <h3>{productName(step.item_id)}</h3>
              <p className="sim-product-price">{formatPrice(product.price)}</p>
              <span className={step.event === "addtocart" ? "sim-btn sim-btn-cart sim-btn-pressed" : "sim-btn sim-btn-cart"}>
                {step.event === "addtocart" ? "✓ 담았어요" : "장바구니 담기"}
              </span>
              <span className="sim-btn sim-btn-buy">바로 구매</span>
            </div>
          </div>
        )}
        {navigate && <Cursor className="sim-cursor-nav" />}
        <Cursor className={`sim-cursor-${step.event}`} />
      </div>
    </div>
  );
}

// 메인(상품 목록) 화면: 상세로 들어가기 전에 잠깐 보였다가 사라진다
function Catalog({ tiles, target }) {
  return (
    <div className="sim-catalog" aria-hidden="true">
      <p className="sim-catalog-title">오늘의 추천 상품</p>
      <div className="sim-catalog-grid">
        {tiles.slice(0, CATALOG_SIZE).map((p, i) => (
          <div key={`${p.id}-${i}`} className={i === target ? "sim-tile sim-tile-target" : "sim-tile"}>
            <img src={p.image} alt="" />
            <span>{formatPrice(p.price)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Cursor({ className }) {
  return (
    <span className={`sim-cursor ${className}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="26" height="26">
        <path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.5 L12 14 L19 14 Z" fill="#fff" stroke="#15191e" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <i className="sim-click" />
    </span>
  );
}

function Waiting({ journey, state, t, window }) {
  return (
    <div className="sim-shop">
      <BrowserBar path="/" />
      <ShopHeader count={0} />
      <div className="sim-empty-screen">
        <span className="sim-empty-emoji">💤</span>
        <strong>{customerTopic(journey.id)} 아직 들어오지 않았어요</strong>
        <span>
          {clockText(window, t + state.enterIn)}에 들어와요 ({durationText(state.enterIn)} 뒤)
        </span>
      </div>
    </div>
  );
}

function Left({ journey, threshold }) {
  return (
    <div className="sim-shop">
      <BrowserBar path="/" />
      <ShopHeader count={0} />
      <div className="sim-empty-screen sim-left-screen">
        <span className="sim-empty-emoji">👋</span>
        <strong>{customerSubject(journey.id)} 쇼핑을 마치고 나갔어요</strong>
        <span className="sim-left-type">{journey.label}</span>
        {outcomeLines(journey, threshold).map((o, i) => (
          <div key={i} className={`sim-outcome sim-outcome-${o.tone}`}>
            <b>{o.title}</b>
            <span>{o.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
