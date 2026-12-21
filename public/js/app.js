/**
 * app.js - Woodpecker 통합 관리자 & 현장 실측 앱 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  // 전역 상태
  let settings = {};
  let doorCatalog = [];
  let serverInfo = { localIp: window.location.hostname, port: window.location.port || 3000 };
  let engine = null;
  let plan2dEngine = null;

  const FURNITURE_CATEGORIES = [
    { id: 'sink', name: '맞춤 씽크대 (주방)', icon: '', defaultW: 2700, defaultH: 860, defaultD: 600, hasCountertop: true, hasUpper: true },
    { id: 'wardrobe', name: '붙박이장', icon: '', defaultW: 3000, defaultH: 2350, defaultD: 650, hasCountertop: false, hasUpper: false },
    { id: 'shoe_cabinet', name: '신발장', icon: '', defaultW: 1200, defaultH: 2300, defaultD: 380, hasCountertop: false, hasUpper: false },
    { id: 'storage', name: '수납장(팬트리)', icon: '', defaultW: 900, defaultH: 2100, defaultD: 450, hasCountertop: false, hasUpper: false },
    { id: 'drawers', name: '서랍장', icon: '', defaultW: 900, defaultH: 950, defaultD: 500, hasCountertop: false, hasUpper: false },
    { id: 'island', name: '아일랜드 식탁', icon: '', defaultW: 1800, defaultH: 860, defaultD: 850, hasCountertop: true, hasUpper: false },
    { id: 'display_glass', name: '장식장(유리문)', icon: '', defaultW: 900, defaultH: 2100, defaultD: 400, hasCountertop: false, hasUpper: false },
    { id: 'prep_counter', name: '조리대', icon: '', defaultW: 1000, defaultH: 860, defaultD: 600, hasCountertop: true, hasUpper: false },
    { id: 'tall_cabinet', name: '키큰장(가전)', icon: '', defaultW: 600, defaultH: 2350, defaultD: 600, hasCountertop: false, hasUpper: false },
    { id: 'tv_console', name: '티비다이', icon: '', defaultW: 2000, defaultH: 450, defaultD: 420, hasCountertop: false, hasUpper: false },
    { id: 'hood_cabinet', name: '후드장', icon: '', defaultW: 800, defaultH: 700, defaultD: 350, hasCountertop: false, hasUpper: false },
    { id: 'upper_cabinet', name: '상부장 (벽걸이·ㄱ자)', icon: '', defaultW: 1800, defaultH: 700, defaultD: 350, hasCountertop: false, hasUpper: false },
    { id: 'laundry_cabinet', name: '세탁기장', icon: '', defaultW: 1500, defaultH: 2300, defaultD: 700, hasCountertop: false, hasUpper: false }
  ];

  const state = {
    items: [],
    activeItemIndex: 0,
    spec: {
      category: 'sink',
      layoutType: 'straight',
      sideLength: 1800,
      wingHasUpper: false,
      totalWidth: 2700,
      ceilingHeight: 2350,
      lowerHeight: 860,
      lowerDepth: 600,
      sinkBayWidth: 1000,
      prepBayWidth: 800,
      cooktopBayWidth: 900,
      tallCabinet: 'none',
      tallCabinetWidth: 600,
      tallCabinetType: 'appliance',
      upperHeight: 700,
      upperDepth: 350,
      midwayHeight: 650,
      hasUpperCabinets: true,
      doorColor: '#fcfcfc',
      doorStyle: 'flat',
      countertopType: 'white_marble',
      countertopLabel: '',
      handleType: 'j_channel',
      handleColor: 'matte_black',
      wallDesign: 'warm_greige',
      tileDesign: 'white_subway',
      floorDesign: 'natural_oak',
      underlightTemp: 'warm',
      hoodType: 'hidden',
      demolition: true,
      cooktopType: 'black_ind',
      faucetType: 'gooseneck',
      sinkFaucetCombo: 'square_gooseneck',
      hardwareCombo: 'damper_3ball',
      showDimensions: true
    },
    selectedDoor: null,
    pricing: {
      woodBodyCost: 0,
      doorVendorCost: 0,
      countertopCost: 0,
      fixedItemsCost: 0,
      installCost: 0,
      totalPrice: 0,
      depositPrice: 0,
      balancePrice: 0
    },
    orderGrandTotal: 0,
    orderGrandDeposit: 0,
    orderGrandBalance: 0
  };

  // 토스트 알림 헬퍼
  function showToast(msg) {
    const el = document.getElementById('toast-box');
    el.innerText = msg;
    el.style.display = 'block';
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => {
      el.style.display = 'none';
    }, 2600);
  }

  // 1. 서버 초기 데이터 로드 (설정, 도어목록, 서버IP)
  async function loadInitialData() {
    // 서버 응답을 받아 JSON으로 (잠깐 끊기거나 서버가 깨어나는 중이면 두 번 더 시도)
    async function getJson(url) {
      let last;
      for (let i = 0; i < 3; i++) {
        try {
          const r = await fetch(url, { cache: 'no-store' });
          if (r.status === 401) { location.href = '/admin'; throw new Error('로그인 필요'); }
          if (!r.ok) throw new Error(url + ' 응답 ' + r.status);
          return await r.json();
        } catch (e) { last = e; await new Promise(ok => setTimeout(ok, 1500)); }
      }
      throw last;
    }
    const errs = [];
    const step = (name, fn) => { try { fn(); } catch (e) { console.error(name, e); errs.push(name + ': ' + (e && e.message || e)); } };
    let setRes = {}, doorRes = {}, infoRes = {};
    try {
      [setRes, doorRes, infoRes] = await Promise.all([getJson('/api/settings'), getJson('/api/doors'), getJson('/api/server-info')]);
    } catch (e) {
      errs.push('불러오기: ' + (e && e.message || e));
    }

    step('설정', () => {
      if (setRes.success) {
        settings = setRes.settings;
        updateAppBrandHeaders(settings.companyName);
      }
      if (doorRes.success) doorCatalog = doorRes.doors;
      if (infoRes.success) serverInfo = infoRes;
    });
    step('도어', () => {
      if (doorCatalog.length > 0) {
        state.selectedDoor = doorCatalog[0];
        state.spec.doorColor = state.selectedDoor.colorHex;
        state.spec.doorStyle = state.selectedDoor.style === 'shaker' ? 'shaker' : 'flat';
        updateSelectedDoorCard();
      }
    });
    step('접속주소', () => {
      const ipDisplay = document.getElementById('sidebar-mobile-url');
      if (ipDisplay && serverInfo && serverInfo.localIp) ipDisplay.innerText = `http://${serverInfo.localIp}:${serverInfo.port}`;
    });
    // 설정 및 사업자 정보 폼 채우기
    step('사업자정보', populateCompanyForm);
    step('설정폼', populateSettingsForm);
    step('도어표', renderDoorAdminTable);
    // 3D 엔진 초기화
    step('3D', init3DEngine);
    step('품목창', initCategoryModalEvents);
    step('견적계산', calculateQuote);
    // 영업사원 실측 워크벤치 바인딩 및 동기화
    step('실측폼', bindFieldFormEvents);
    step('실측동기화', syncFieldFormFromState);
    step('주택뷰', setupHouseAuthorityControls);
    window.woodpeckerApp.ready = true;

    if (errs.length) {
      console.error('Initial load errors:', errs);
      showToast('화면 일부 준비 중 오류: ' + errs[0]);
      // 원인 확인용으로 서버 기록에 남김 (개인정보 없음)
      fetch('/api/client-log', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ where: 'loadInitialData', errs, w: window.innerWidth, ua: navigator.userAgent }) }).catch(() => {});
    }
  }

  function initCategoryModalEvents() {
    const btnAddModal = document.getElementById('btn-add-item-modal');
    if (btnAddModal) {
      btnAddModal.addEventListener('click', () => openCategoryModal('add'));
    }

    const btnChangeCat = document.getElementById('btn-change-category');
    if (btnChangeCat) {
      btnChangeCat.addEventListener('click', () => openCategoryModal('change'));
    }

    const btnCloseCat = document.getElementById('btn-close-cat-modal');
    const catModal = document.getElementById('modal-add-category');
    if (btnCloseCat && catModal) {
      btnCloseCat.addEventListener('click', () => {
        catModal.style.display = 'none';
      });
      catModal.addEventListener('click', (e) => {
        if (e.target === catModal) catModal.style.display = 'none';
      });
    }
  }

  // 2. 3D + 2D 통합 도면 엔진 초기화
  function init3DEngine() {
    const container = document.getElementById('canvas-container');
    engine = new Furniture3DEngine(container, state.spec);

    const planContainer = document.getElementById('plan2d-container');
    if (planContainer && typeof KitchenPlan2DEngine !== 'undefined') {
      plan2dEngine = new KitchenPlan2DEngine(planContainer, state.spec, {
        onSpecChange: handlePlan2DSync
      });
    }

    // 모바일 터치 슬라이드 & 마우스 휠 가로 스크롤 최적화
    const toolbar = container ? container.querySelector('.viewer-toolbar') : null;
    if (toolbar) {
      ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove'].forEach(ev => {
        toolbar.addEventListener(ev, e => e.stopPropagation(), { passive: true });
      });
      toolbar.addEventListener('wheel', e => {
        if (e.deltaY !== 0) {
          e.preventDefault();
          toolbar.scrollLeft += e.deltaY;
        }
      }, { passive: false });
    }

    const pillsBar = document.getElementById('order-items-pills');
    if (pillsBar) {
      pillsBar.addEventListener('wheel', e => {
        if (e.deltaY !== 0) {
          e.preventDefault();
          pillsBar.scrollLeft += e.deltaY;
        }
      }, { passive: false });
    }
  }

  function syncVisualEngines() {
    if (engine) engine.updateSpec(state.spec);
    if (plan2dEngine) plan2dEngine.updateSpec(state.spec);
  }

  function handlePlan2DSync(updatedSpec) {
    Object.assign(state.spec, updatedSpec);
    document.getElementById('slider-total-w').value = state.spec.totalWidth;
    document.getElementById('input-total-w').value = state.spec.totalWidth;
    document.getElementById('val-total-w').innerText = `${state.spec.totalWidth.toLocaleString()} mm`;
    document.getElementById('input-sink-w').value = state.spec.sinkBayWidth;
    document.getElementById('input-prep-w').value = state.spec.prepBayWidth;
    document.getElementById('input-cook-w').value = state.spec.cooktopBayWidth;
    document.getElementById('input-lower-h').value = state.spec.lowerHeight;
    document.getElementById('input-lower-d').value = state.spec.lowerDepth;
    document.getElementById('input-upper-h').value = state.spec.upperHeight;
    const sideInp = document.getElementById('input-side-len');
    if (sideInp) sideInp.value = state.spec.sideLength;

    if (engine) engine.updateSpec(state.spec);
    calculateQuote();
  }

  function hiddenHoodPrice() {
    const it = (settings.fixedItems || []).find(fi => fi.id === 'item-hood');
    return it ? (parseInt(it.price, 10) || 0) : 150000;
  }
  function demolitionPrice() {
    return Number(settings.demolitionPrice) >= 0 && settings.demolitionPrice !== undefined && settings.demolitionPrice !== '' ? Number(settings.demolitionPrice) : 200000;
  }

  // 3. 다중 맞춤 가구 품목별 정밀 견적 산출 (카테고리별 공장 원가 + 기성 도어 + 부자재 + 시공비 + 마진)
  function roundThousand(val) {
    return Math.round((Number(val) || 0) / 1000) * 1000;
  }

  function calculateSingleItemPricing(item) {
    if (!settings) return;
    if (item.category === 'bathroom' || item.category === 'partition') {
      item.pricing = { woodBodyCost: 0, doorVendorCost: 0, countertopCost: 0, fixedItemsCost: 0, installCost: 0, totalPrice: 0, depositPrice: 0, balancePrice: 0 };
      return;
    }
    const s = item.spec || state.spec;
    const door = item.selectedDoor || state.selectedDoor || { sqmPrice: 42000 };
    const cat = item.category || 'sink';
    const doorPrice = Number(door.sqmPrice) || 42000;
    const woodRate = Number(settings.woodBodyPerMeter) || 230000;
    const topRate = Number(settings.countertopPerMeter) || 180000;

    let bodyCost = 0;
    let doorCost = 0;
    let topCost = 0;
    let hardwareCost = 0;
    let installCost = 0;

    const W_m = (Number(s.totalWidth) || 2700) / 1000;
    const H_m = (Number(s.lowerHeight || s.ceilingHeight) || 860) / 1000;
    const CH_m = (Number(s.ceilingHeight) || 2350) / 1000;

    if (cat === 'wardrobe') {
      bodyCost = roundThousand(W_m * (CH_m / 2.3) * woodRate * 1.35);
      doorCost = roundThousand(W_m * (CH_m - 0.12) * doorPrice);
      hardwareCost = 150000;
      installCost = roundThousand((settings.installBase || 250000) * 0.7 + W_m * 45000);
    } else if (cat === 'shoe_cabinet') {
      bodyCost = roundThousand(W_m * (CH_m / 2.3) * woodRate * 1.1);
      doorCost = roundThousand(W_m * (CH_m - 0.55) * doorPrice);
      hardwareCost = 140000;
      installCost = roundThousand(160000 + W_m * 35000);
    } else if (cat === 'island') {
      const islandD_m = (Number(s.islandDepth) || 850) / 1000;
      bodyCost = roundThousand(W_m * (islandD_m / 0.8) * woodRate * 1.2);
      doorCost = roundThousand(W_m * 0.75 * doorPrice);
      topCost = roundThousand(W_m * (islandD_m / 0.6) * topRate + 90000);
      hardwareCost = 180000;
      installCost = roundThousand(180000 + W_m * 30000);
    } else if (cat === 'display_glass') {
      bodyCost = roundThousand(W_m * (CH_m / 2.1) * woodRate * 1.15);
      doorCost = roundThousand(W_m * CH_m * (doorPrice * 1.8 + 65000));
      hardwareCost = 180000;
      installCost = roundThousand(170000 + W_m * 30000);
    } else if (cat === 'drawers') {
      bodyCost = roundThousand(W_m * woodRate * 0.95);
      doorCost = roundThousand(W_m * H_m * doorPrice);
      hardwareCost = 130000;
      installCost = roundThousand(90000 + W_m * 25000);
    } else if (cat === 'tv_console') {
      bodyCost = roundThousand(W_m * woodRate * 0.85);
      doorCost = roundThousand(W_m * H_m * doorPrice);
      hardwareCost = 80000;
      installCost = roundThousand(100000 + W_m * 20000);
    } else if (cat === 'storage') {
      bodyCost = roundThousand(W_m * (CH_m / 2.1) * woodRate * 1.05);
      doorCost = roundThousand(W_m * (CH_m - 0.1) * doorPrice);
      hardwareCost = 110000;
      installCost = roundThousand(140000 + W_m * 30000);
    } else if (cat === 'prep_counter') {
      bodyCost = roundThousand(W_m * woodRate * 0.85);
      doorCost = roundThousand(W_m * 0.74 * doorPrice);
      topCost = roundThousand(W_m * topRate);
      hardwareCost = 90000;
      installCost = roundThousand(110000 + W_m * 25000);
    } else if (cat === 'tall_cabinet') {
      bodyCost = roundThousand(W_m * 1.65 * woodRate);
      doorCost = roundThousand(W_m * 2.2 * doorPrice);
      hardwareCost = 140000;
      installCost = roundThousand(130000 + W_m * 30000);
    } else if (cat === 'upper_cabinet') {
      // 벽걸이 상부장: 일자 또는 ㄱ자(꺾인 쪽 길이는 코너 포함, 겹치는 깊이만큼 뺌)
      const isL = s.layoutType === 'l_left' || s.layoutType === 'l_right';
      const dMm = Number(s.cabDepth) || 350;
      const runM = (Number(s.totalWidth) || 1800) / 1000 + (isL ? Math.max(0, (Number(s.sideLength) || 1500) - dMm) / 1000 : 0);
      const UH = (Number(s.upperHeight) || 700) / 1000;
      bodyCost = roundThousand(runM * (UH / 0.7) * woodRate * 0.55);
      doorCost = roundThousand(runM * UH * doorPrice);
      hardwareCost = 40000 + (isL ? 60000 : 0);
      installCost = roundThousand(70000 + runM * 20000);
    } else if (cat === 'laundry_cabinet') {
      // 세탁기장: 아래 세탁기 자리는 문 없음, 위만 문
      const niche = Math.min(CH_m - 0.3, (Number(s.laundryNicheHeight) || 1150) / 1000);
      bodyCost = roundThousand(W_m * (CH_m / 2.1) * woodRate * 0.8);
      doorCost = roundThousand(W_m * Math.max(0.3, CH_m - niche - 0.05) * doorPrice);
      hardwareCost = 90000;
      installCost = roundThousand(140000 + W_m * 30000);
    } else if (cat === 'hood_cabinet') {
      bodyCost = roundThousand(W_m * woodRate * 0.55);
      doorCost = roundThousand(W_m * 0.7 * doorPrice);
      hardwareCost = 150000;
      installCost = roundThousand(70000);
    } else {
      // 씽크대 (주방 가구)
      const isL = s.layoutType === 'l_left' || s.layoutType === 'l_right';
      const isU = s.layoutType === 'u_shape';
      const isP = s.layoutType === 'u_peninsula';
      const wingMult = (isU || isP) ? 2 : (isL ? 1 : 0);
      const wingNet = wingMult * Math.max(0, (Number(s.sideLength) || 1800) - (Number(s.lowerDepth) || 600));
      const totalM = (Number(s.totalWidth) + wingNet) / 1000;
      const upperWingNet = isP ? (Math.max(0, (Number(s.sideLength) || 1800) - (Number(s.lowerDepth) || 600)) * (s.wingHasUpper ? 1 : 0)) : (s.wingHasUpper ? wingNet : 0);
      const upperM = (Number(s.totalWidth) + upperWingNet) / 1000;

      const hasTall = Boolean(s.tallCabinet && s.tallCabinet !== 'none');
      const tallW = hasTall ? (Number(s.tallCabinetWidth) || 600) / 1000 : 0;
      const tallBodyExtra = hasTall ? roundThousand(tallW * woodRate * 1.5) : 0;
      const tallDoorExtra = hasTall ? roundThousand(tallW * 2.2 * doorPrice) : 0;

      // ㄱ자/ㄴ자/ㄷ자 일체형 코너장 연결 가공 및 코너 대리석 접합 보강비
      const cornerCount = (isU || isP) ? 2 : (isL ? 1 : 0);
      const cornerExtra = cornerCount * 120000;

      bodyCost = roundThousand(totalM * woodRate) + tallBodyExtra + cornerExtra;

      const lowerDoorArea = totalM * 0.74;
      const upperDoorArea = s.hasUpperCabinets ? (upperM * ((Number(s.upperHeight) || 700) / 1000)) : 0;
      doorCost = roundThousand((lowerDoorArea + upperDoorArea) * doorPrice) + tallDoorExtra;

      topCost = roundThousand(
        totalM * topRate + (Number(settings.countertopHoleCut) || 60000)
      );

      // 사용자가 품목에서 직접 조정한 싱크볼 & 수전 조합 단가
      const sfCombo = s.sinkFaucetCombo || 'square_gooseneck';
      let sfPrice = 210000;
      const fixedSink = (settings.fixedItems || []).find(fi => fi.id === 'item-sink');
      const baseSinkPrice = fixedSink ? (parseInt(fixedSink.price) || 210000) : 210000;
      if (sfCombo === 'square_gooseneck') sfPrice = baseSinkPrice;
      else if (sfCombo === 'round_standard') sfPrice = 120000;
      else if (sfCombo === 'emboss_waterfall') sfPrice = 320000;
      else if (sfCombo === 'none') sfPrice = 0;

      // 사용자가 품목에서 직접 조정한 경첩 & 볼레일 하드웨어 조합 단가
      const hwCombo = s.hardwareCombo || 'damper_3ball';
      let hwPrice = 130000;
      const fixedHinge = (settings.fixedItems || []).find(fi => fi.id === 'item-hinge');
      const baseHingePrice = fixedHinge ? (parseInt(fixedHinge.price) || 130000) : 130000;
      if (hwCombo === 'damper_3ball') hwPrice = baseHingePrice;
      else if (hwCombo === 'standard_2ball') hwPrice = 70000;
      else if (hwCombo === 'hafele_under') hwPrice = 210000;
      else if (hwCombo === 'blum_tandem') hwPrice = 350000;

      // T5 LED 간접조명 (설정에서 활성 시)
      const fixedLed = (settings.fixedItems || []).find(fi => fi.id === 'item-led');
      const ledPrice = (fixedLed && fixedLed.enabled) ? (parseInt(fixedLed.price) || 60000) : 0;

      // 히든 후드: 상부장 안에 넣는 후드 (설정의 '히든 후드' 단가)
      const hoodPrice = s.hoodType === 'hidden' ? hiddenHoodPrice() : 0;

      hardwareCost = sfPrice + hwPrice + ledPrice + hoodPrice;

      installCost = roundThousand(
        (settings.installBase || 250000) + totalM * (settings.installPerMeter || 40000)
      );
      // 기존 가구 철거·폐기: 기본 포함 (체크를 끄면 빠짐)
      if (s.demolition !== false) installCost += demolitionPrice();
    }

    const marginMultiplier = 1 + ((settings.marginPercent || 25) / 100);
    const rawTotal = bodyCost + doorCost + topCost + hardwareCost + installCost;
    const totalPrice = Math.max(10000, Math.round((rawTotal * marginMultiplier) / 10000) * 10000);
    const depositPrice = Math.round((totalPrice * ((settings.depositPercent || 50) / 100)) / 10000) * 10000;
    const balancePrice = Math.max(0, totalPrice - depositPrice);

    item.pricing = {
      woodBodyCost: bodyCost,
      doorVendorCost: doorCost,
      countertopCost: topCost,
      fixedItemsCost: hardwareCost,
      installCost: installCost,
      totalPrice,
      depositPrice,
      balancePrice
    };
  }

  // --- 다중 품목 일괄 발주 관리 시스템 ---

  // 새 고객을 열 때 쓰는 기본 치수 (처음 화면 값)
  let defaultSpecSnapshot = null;

  function initOrderItems() {
    if (!defaultSpecSnapshot) defaultSpecSnapshot = JSON.parse(JSON.stringify(state.spec));
    if (!state.items || state.items.length === 0) {
      const catMeta = FURNITURE_CATEGORIES.find(c => c.id === (state.spec.category || 'sink')) || FURNITURE_CATEGORIES[0];
      state.items = [{
        id: 'item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        name: `${catMeta.name} 1`,
        category: catMeta.id,
        spec: JSON.parse(JSON.stringify(state.spec)),
        selectedDoor: state.selectedDoor,
        pricing: { ...state.pricing }
      }];
      state.activeItemIndex = 0;
    }
  }

  function renderOrderItemsBar() {
    const pillsContainer = document.getElementById('order-items-pills');
    if (!pillsContainer) return;
    pillsContainer.innerHTML = '';

    state.items.forEach((item, idx) => {
      const catMeta = FURNITURE_CATEGORIES.find(c => c.id === item.category) || FURNITURE_CATEGORIES[0];
      const isActive = idx === state.activeItemIndex;
      const chip = document.createElement('div');
      chip.className = `order-item-chip ${isActive ? 'active' : ''}`;

      const priceText = item.pricing ? `${(item.pricing.totalPrice || 0).toLocaleString()}원` : '-';
      const widthVal = item.spec ? (item.spec.totalWidth || 2700) : 2700;

      chip.innerHTML = `
        <span class="chip-cat-icon">${catMeta.icon}</span>
        <div class="chip-meta">
          <div class="chip-name">${idx + 1}. ${item.name}</div>
          <div class="chip-sub">W${Number(widthVal).toLocaleString()} · ${priceText}</div>
        </div>
        ${state.items.length > 1 ? `<button type="button" class="chip-delete-btn" title="품목 삭제" data-idx="${idx}">&times;</button>` : ''}
      `;

      chip.addEventListener('click', (e) => {
        if (e.target.closest('.chip-delete-btn')) return;
        switchActiveItem(idx);
      });

      const delBtn = chip.querySelector('.chip-delete-btn');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteOrderItem(idx);
        });
      }

      pillsContainer.appendChild(chip);
    });

    // 상단 요약 뱃지 갱신
    const grandCountEl = document.getElementById('order-grand-count');
    if (grandCountEl) grandCountEl.innerText = state.items.length;
    const grandTotalEl = document.getElementById('order-grand-total');
    if (grandTotalEl) grandTotalEl.innerText = (state.orderGrandTotal || 0).toLocaleString() + '원';

    // 현재 활성 카테고리 뱃지 표시
    const activeItem = state.items[state.activeItemIndex] || state.items[0];
    if (activeItem) {
      const curCat = FURNITURE_CATEGORIES.find(c => c.id === activeItem.category) || FURNITURE_CATEGORIES[0];
      const badgeEl = document.getElementById('badge-current-cat');
      if (badgeEl) badgeEl.innerText = `${curCat.icon} ${activeItem.name}`;
      const titleEl = document.getElementById('label-active-cat-title');
      if (titleEl) titleEl.innerText = activeItem.name;
    }
  }

  function switchActiveItem(index) {
    if (index < 0 || index >= state.items.length) return;

    // 현재 작업 중이던 아이템 상태 저장
    if (state.items[state.activeItemIndex]) {
      state.items[state.activeItemIndex].spec = JSON.parse(JSON.stringify(state.spec));
      state.items[state.activeItemIndex].selectedDoor = state.selectedDoor;
    }

    state.activeItemIndex = index;
    const nextItem = state.items[index];
    state.spec = JSON.parse(JSON.stringify(nextItem.spec));
    if (nextItem.selectedDoor) state.selectedDoor = nextItem.selectedDoor;

    syncFormInputsFromSpec();
    syncVisualEngines();
    calculateQuote();
  }

  function syncFormInputsFromSpec() {
    const s = state.spec;
    const cat = s.category || 'sink';
    const catMeta = FURNITURE_CATEGORIES.find(c => c.id === cat) || FURNITURE_CATEGORIES[0];

    // 가로 폭
    if (sliderTotalW) sliderTotalW.value = s.totalWidth;
    if (inputTotalW) inputTotalW.value = s.totalWidth;
    const valTotalW = document.getElementById('val-total-w');
    if (valTotalW) valTotalW.innerText = `${Number(s.totalWidth).toLocaleString()} mm`;

    // 하부 분할
    if (inputSinkW) inputSinkW.value = s.sinkBayWidth || 1000;
    if (inputPrepW) inputPrepW.value = s.prepBayWidth || 800;
    if (inputCookW) inputCookW.value = s.cooktopBayWidth || 900;
    if (inputLowerH) inputLowerH.value = s.lowerHeight || 860;
    if (inputLowerD) inputLowerD.value = cat !== 'sink' && Number(s.cabDepth) > 0 ? s.cabDepth : (s.lowerDepth || 600);
    const depthLabel = document.getElementById('label-lower-d');
    if (depthLabel) depthLabel.textContent = cat === 'sink' ? '하부장 깊이' : '깊이';
    const laundryBox = document.getElementById('laundry-config-box');
    if (laundryBox) laundryBox.style.display = cat === 'laundry_cabinet' ? 'block' : 'none';
    const nicheInp = document.getElementById('input-laundry-niche');
    if (nicheInp) nicheInp.value = s.laundryNicheHeight || 1150;
    const wallSel = document.getElementById('select-wall-group');
    if (wallSel) wallSel.value = s.wallGroup || '';
    if (inputUpperH) inputUpperH.value = s.upperHeight || 700;

    // 날개 길이
    const sideInp = document.getElementById('input-side-len');
    if (sideInp) sideInp.value = s.sideLength || 1800;

    // 레이아웃 버튼 활성화
    const activeLayout = s.layoutType || 'straight';
    document.querySelectorAll('#studio-layout-group .layout-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.layout === activeLayout);
    });
    const wingBox = document.getElementById('wing-config-box');
    if (wingBox) {
      wingBox.style.display = (activeLayout === 'straight') ? 'none' : 'block';
    }

    const chkUpperEl = document.getElementById('check-upper-cabinets');
    if (chkUpperEl) chkUpperEl.checked = s.hasUpperCabinets !== false;
    const hoodSelEl = document.getElementById('select-hood-type');
    if (hoodSelEl && s.hoodType) hoodSelEl.value = s.hoodType;

    // 도어 카드 갱신
    updateSelectedDoorCard();

    // 붙박이장 전용 도어 방식 동기화
    const wardrobeBox = document.getElementById('wardrobe-config-box');
    if (wardrobeBox) {
      wardrobeBox.style.display = (cat === 'wardrobe') ? 'block' : 'none';
      const doorType = s.wardrobeDoorType || 'sliding';
      wardrobeBox.querySelectorAll('[data-wardrobe-door]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.wardrobeDoor === doorType);
      });
    }
  }

  function addNewOrderItem(categoryId) {
    const catMeta = FURNITURE_CATEGORIES.find(c => c.id === categoryId) || FURNITURE_CATEGORIES[0];
    const sameCount = state.items.filter(i => i.category === categoryId).length;
    const itemName = `${catMeta.name} ${sameCount + 1}`;

    const newSpec = {
      ...state.spec,
      category: categoryId,
      layoutType: 'straight',
      totalWidth: catMeta.defaultW || 1800,
      lowerHeight: catMeta.defaultH || 860,
      lowerDepth: catMeta.defaultD || 600,
      sinkBayWidth: Math.round((catMeta.defaultW || 1800) * 0.37),
      cooktopBayWidth: Math.round((catMeta.defaultW || 1800) * 0.33),
      prepBayWidth: (catMeta.defaultW || 1800) - Math.round((catMeta.defaultW || 1800) * 0.37) - Math.round((catMeta.defaultW || 1800) * 0.33),
      hasUpperCabinets: catMeta.hasUpper !== false,
      segments: null,
      upperSegments: null,
      wingDepth: null,
      cornerWidth: null,
      wingSegments: null,
      wingUpperSegments: null,
      backShelf: null,
      moldHeight: null,
      bayOrder: null
    };

    if (categoryId !== 'sink') newSpec.cabDepth = catMeta.defaultD || 600;
    if (categoryId === 'upper_cabinet') {
      newSpec.upperHeight = catMeta.defaultH || 700;
      newSpec.sideLength = 1500;
    } else if (categoryId === 'laundry_cabinet') {
      newSpec.laundryNicheHeight = 1150;
    }
    if (categoryId === 'wardrobe') {
      newSpec.wardrobeDepth = catMeta.defaultD || 650;
      newSpec.ceilingHeight = 2350;
      newSpec.wardrobeDoorType = 'sliding'; // 기본값: 프리미엄 슬라이딩 미닫이 도어
    } else if (categoryId === 'island') {
      newSpec.islandDepth = catMeta.defaultD || 850;
    }

    const newItem = {
      id: 'item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      name: itemName,
      category: categoryId,
      spec: newSpec,
      selectedDoor: state.selectedDoor,
      pricing: {}
    };

    calculateSingleItemPricing(newItem);
    state.items.push(newItem);
    switchActiveItem(state.items.length - 1);

    const modal = document.getElementById('modal-add-category');
    if (modal) modal.style.display = 'none';
    showToast(`${itemName} 추가됨`);
  }

  function changeCurrentItemCategory(categoryId) {
    const curItem = state.items[state.activeItemIndex];
    if (!curItem) return;
    const catMeta = FURNITURE_CATEGORIES.find(c => c.id === categoryId) || FURNITURE_CATEGORIES[0];
    curItem.category = categoryId;
    curItem.name = `${catMeta.name} ${state.activeItemIndex + 1}`;

    state.spec.category = categoryId;
    state.spec.totalWidth = catMeta.defaultW || state.spec.totalWidth;
    state.spec.lowerHeight = catMeta.defaultH || state.spec.lowerHeight;
    state.spec.lowerDepth = catMeta.defaultD || state.spec.lowerDepth;
    state.spec.hasUpperCabinets = catMeta.hasUpper !== false;
    state.spec.cabDepth = categoryId !== 'sink' ? (catMeta.defaultD || null) : null;
    if (categoryId === 'upper_cabinet') state.spec.upperHeight = catMeta.defaultH || 700;
    if (categoryId !== 'sink' && categoryId !== 'prep_counter' && categoryId !== 'base_corner' && categoryId !== 'upper_cabinet') {
      state.spec.layoutType = 'straight';
    }

    curItem.spec = JSON.parse(JSON.stringify(state.spec));

    syncFormInputsFromSpec();
    syncVisualEngines();
    calculateQuote();

    const modal = document.getElementById('modal-add-category');
    if (modal) modal.style.display = 'none';
    showToast(`${catMeta.name}(으)로 변경됨`);
  }

  function deleteOrderItem(index) {
    if (state.items.length <= 1) {
      alert('발주 목록에는 최소 1개 이상의 맞춤 가구 품목이 필요합니다.');
      return;
    }
    const target = state.items[index];
    if (!confirm(`[${target.name}] 품목을 발주 목록에서 삭제하시겠습니까?`)) return;

    state.items.splice(index, 1);
    if (state.activeItemIndex >= state.items.length) {
      state.activeItemIndex = state.items.length - 1;
    }

    const cur = state.items[state.activeItemIndex];
    state.spec = JSON.parse(JSON.stringify(cur.spec));
    if (cur.selectedDoor) state.selectedDoor = cur.selectedDoor;

    syncFormInputsFromSpec();
    syncVisualEngines();
    calculateQuote();
    showToast(`[${target.name}] 품목이 발주 목록에서 삭제되었습니다.`);
  }

  let currentCategoryModalMode = 'add'; // 'add' or 'change'

  function openCategoryModal(mode = 'add') {
    currentCategoryModalMode = mode;
    const modal = document.getElementById('modal-add-category');
    const grid = document.getElementById('category-picker-grid');
    if (!modal || !grid) return;

    const modalTitle = modal.querySelector('.modal-title');
    if (modalTitle) {
      modalTitle.innerText = mode === 'add' ? '품목 추가' : '종류 변경';
    }

    grid.innerHTML = '';
    FURNITURE_CATEGORIES.forEach(cat => {
      const card = document.createElement('div');
      card.className = 'category-card';
      const isSelected = (mode === 'change' && state.spec.category === cat.id);
      if (isSelected) card.style.borderColor = 'var(--brand)';

      card.innerHTML = `
        <div class="cat-card-icon">${cat.icon}</div>
        <div class="cat-card-title">${cat.name}</div>
        <div class="cat-card-spec">기본: W${cat.defaultW} × D${cat.defaultD} × H${cat.defaultH}mm</div>
      `;

      card.addEventListener('click', () => {
        if (currentCategoryModalMode === 'add') {
          addNewOrderItem(cat.id);
        } else {
          changeCurrentItemCategory(cat.id);
        }
      });

      grid.appendChild(card);
    });

    modal.style.display = 'flex';
  }

  function calculateQuote() {
    if (!settings) return;

    if (!state.items || state.items.length === 0) {
      initOrderItems();
    }

    const curItem = state.items[state.activeItemIndex] || state.items[0];
    if (curItem) {
      curItem.spec = { ...state.spec };
      curItem.selectedDoor = state.selectedDoor;
    }

    let grandTotal = 0;
    let grandDeposit = 0;
    let grandBalance = 0;

    state.items.forEach(item => {
      calculateSingleItemPricing(item);
      grandTotal += item.pricing.totalPrice;
      grandDeposit += item.pricing.depositPrice;
      grandBalance += item.pricing.balancePrice;
    });

    if (curItem && curItem.pricing) {
      state.pricing = curItem.pricing;
    }
    state.orderGrandTotal = grandTotal;
    state.orderGrandDeposit = grandDeposit;
    state.orderGrandBalance = grandBalance;

    updateQuoteUI();
    renderOrderItemsBar();
    if (window.sketchPull) window.sketchPull();
  }

  function updateQuoteUI() {
    if (!state.pricing) return;
    document.getElementById('cost-wood-body').innerText = (state.pricing.woodBodyCost || 0).toLocaleString() + '원';
    document.getElementById('cost-door-vendor').innerText = (state.pricing.doorVendorCost || 0).toLocaleString() + '원';
    document.getElementById('cost-countertop').innerText = (state.pricing.countertopCost || 0).toLocaleString() + '원';
    document.getElementById('cost-fixed-items').innerText = (state.pricing.fixedItemsCost || 0).toLocaleString() + '원';
    document.getElementById('cost-install').innerText = (state.pricing.installCost || 0).toLocaleString() + '원';

    document.getElementById('quote-margin-label').innerText = `마진 ${settings.marginPercent || 25}%`;
    document.getElementById('quote-total-price').innerText = (state.pricing.totalPrice || 0).toLocaleString() + '원';
    document.getElementById('quote-deposit-label').innerText = `계약금 ${settings.depositPercent || 50}%`;
    const fDepLbl = document.getElementById('field-deposit-label');
    if (fDepLbl) fDepLbl.innerText = `계약금 ${settings.depositPercent || 50}%`;
    document.getElementById('quote-deposit-price').innerText = (state.pricing.depositPrice || 0).toLocaleString() + '원';

    const grandCountEl = document.getElementById('order-grand-count');
    if (grandCountEl) grandCountEl.innerText = state.items.length;
    const grandTotalEl = document.getElementById('order-grand-total');
    if (grandTotalEl) grandTotalEl.innerText = state.orderGrandTotal.toLocaleString() + '원';

    // 영업사원 실측 워크벤치 요약도 함께 실시간 갱신
    const fWood = document.getElementById('field-cost-wood');
    if (fWood) fWood.innerText = (state.pricing.woodBodyCost || 0).toLocaleString() + '원';
    const fDoor = document.getElementById('field-cost-door');
    if (fDoor) fDoor.innerText = (state.pricing.doorVendorCost || 0).toLocaleString() + '원';
    const fTop = document.getElementById('field-cost-top');
    if (fTop) fTop.innerText = state.pricing.countertopCost.toLocaleString() + '원';
    const fHw = document.getElementById('field-cost-hw');
    if (fHw) fHw.innerText = state.pricing.fixedItemsCost.toLocaleString() + '원';
    const fInst = document.getElementById('field-cost-install');
    if (fInst) fInst.innerText = state.pricing.installCost.toLocaleString() + '원';
    const fTot = document.getElementById('field-total-price');
    if (fTot) fTot.innerText = state.pricing.totalPrice.toLocaleString() + '원';
    const fDep = document.getElementById('field-deposit-price');
    if (fDep) fDep.innerText = state.pricing.depositPrice.toLocaleString() + '원';

    // 고정 항목 체크리스트도 실측 패널에 요약 표시
    renderActiveFixedSummary();
  }

  function renderActiveFixedSummary() {
    const box = document.getElementById('active-fixed-summary');
    if (!box || !settings.fixedItems) return;
    box.innerHTML = '';
    settings.fixedItems.forEach((item, idx) => {
      const label = document.createElement('label');
      label.style.cssText = 'display:flex; justify-content:space-between; align-items:center; font-size:12px; padding:6px 8px; background:var(--bg-subtle); border-radius:6px; cursor:pointer; margin-bottom:4px;';
      label.innerHTML = `
        <span style="display:flex; align-items:center; gap:6px; color:var(--text-primary);">
          <input type="checkbox" ${item.enabled ? 'checked' : ''} data-idx="${idx}">
          <span>${item.name}</span>
        </span>
        <span style="font-weight:600; color:var(--text-secondary);">${parseInt(item.price).toLocaleString()}원</span>
      `;
      label.querySelector('input').addEventListener('change', (e) => {
        settings.fixedItems[idx].enabled = e.target.checked;
        calculateQuote();
      });
      box.appendChild(label);
    });
  }

  // 4. 네비게이션: 로그인한 역할(대표·W·F)에 따라 메뉴가 다름
  //   W = 고객응대 > 가견적 > 계약 > 일정조율 > 리뷰
  //   F = 실측 > 실견적·일정 > 제작 > 시공 > 사후관리
  //   대표 = W 화면 / F 화면을 바꿔 보며 전부 + 설정
  const WORK_VIEWS = ['sketch', 'formula', 'cost', 'studio', 'field'];
  let currentView = 'orders';
  let linkedQuote = null;
  const FLOW_VIEWS = ['flow-measure', 'flow-requote', 'flow-make', 'flow-install', 'flow-after', 'flow-contract', 'flow-review'];
  const navViews = ['studio', 'sketch', 'formula', 'cost', 'field', 'orders', 'handoff', 'schedule', 'company', 'settings', 'doors', ...FLOW_VIEWS];
  const ROLE = (document.querySelector('meta[name="wp-role"]') || {}).content || 'admin';
  const ICONS = {
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8" y2="11"/><line x1="12" y1="11" x2="12" y2="11"/><line x1="16" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="8" y2="15"/><line x1="12" y1="15" x2="12" y2="15"/><line x1="16" y1="15" x2="16" y2="18"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    ruler: '<path d="M21.3 8.7 8.7 21.3a1 1 0 0 1-1.4 0l-4.6-4.6a1 1 0 0 1 0-1.4L15.3 2.7a1 1 0 0 1 1.4 0l4.6 4.6a1 1 0 0 1 0 1.4z"/><line x1="7.5" y1="10.5" x2="9.5" y2="12.5"/><line x1="10.5" y1="7.5" x2="12.5" y2="9.5"/><line x1="13.5" y1="4.5" x2="15.5" y2="6.5"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>',
    tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M1 12h3M20 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12"/>'
  };
  const ROLE_NAV = {
    w: [
      { key: 'w-cx', label: '고객응대', icon: 'users', views: ['orders', 'handoff'] },
      { key: 'w-rough', label: '가견적', icon: 'calc', views: ['formula', 'studio', 'sketch'] },
      { key: 'w-contract', label: '계약', icon: 'doc', views: ['flow-contract'] },
      { key: 'w-sched', label: '일정조율', icon: 'cal', views: ['schedule'] },
      { key: 'w-review', label: '리뷰', icon: 'star', views: ['flow-review'] }
    ],
    f: [
      { key: 'f-measure', label: '실측', icon: 'ruler', views: ['flow-measure', 'field', 'studio'] },
      { key: 'f-requote', label: '실견적·일정', icon: 'calc', views: ['flow-requote', 'formula', 'cost'] },
      { key: 'f-make', label: '제작', icon: 'box', views: ['flow-make'] },
      { key: 'f-install', label: '시공', icon: 'tool', views: ['flow-install', 'schedule'] },
      { key: 'f-after', label: '사후관리', icon: 'heart', views: ['flow-after'] }
    ]
  };
  const SETTINGS_GROUP = { key: 'company', label: '설정', icon: 'gear', views: ['company', 'settings', 'doors'] };
  const SIDE_KEY = 'woodpecker.side';
  let side = ROLE === 'admin' ? (localStorage.getItem(SIDE_KEY) === 'f' ? 'f' : 'w') : ROLE;
  const navGroupList = () => [...ROLE_NAV[side], ...(ROLE === 'admin' ? [SETTINGS_GROUP] : [])];
  const subTabLabels = {
    orders: '고객 목록', handoff: '캡처 넘기기', schedule: '시공 일정', sketch: '사진 판독', formula: '산출표', cost: '원가', studio: '도면',
    field: '현장 실측', company: '사업자 정보', settings: '자재 단가', doors: '도어',
    'flow-measure': '발주 받은 건', 'flow-requote': '확정서 보내기', 'flow-make': '제작', 'flow-install': '시공',
    'flow-after': '사후관리', 'flow-contract': '계약', 'flow-review': '리뷰'
  };
  let currentGroup = null;
  const groupOf = view => {
    const list = navGroupList();
    if (currentGroup && currentGroup.views.includes(view)) return currentGroup;
    return list.find(g => g.views.includes(view)) || null;
  };

  function renderNav() {
    const svg = name => `<svg class="icon" viewBox="0 0 24 24">${ICONS[name] || ''}</svg>`;
    const list = navGroupList();
    const pc = document.querySelector('.sidebar .nav-menu');
    const mob = document.querySelector('.mobile-bottom-nav');
    const switcher = ROLE === 'admin'
      ? `<div class="side-switch" role="group" aria-label="화면 고르기"><button type="button" data-side="w" class="${side === 'w' ? 'on' : ''}">Woodpecker</button><button type="button" data-side="f" class="${side === 'f' ? 'on' : ''}">FIANCE 가구</button></div>`
      : `<div class="side-badge">${ROLE === 'w' ? 'Woodpecker' : 'FIANCE 가구'}</div>`;
    if (pc) pc.innerHTML = switcher + list.map(g => `<button class="nav-item" data-nav="${g.key}">${svg(g.icon)}${g.label}</button>`).join('');
    if (mob) mob.innerHTML = list.map(g => `<button class="mobile-nav-btn" data-nav="${g.key}">${svg(g.icon)}<span>${g.label}</span></button>`).join('');
    const mh = document.querySelector('.mobile-header');
    if (mh) {
      let ms = mh.querySelector('.side-switch, .side-badge');
      if (ms) ms.remove();
      mh.insertAdjacentHTML('beforeend', switcher);
    }
    document.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => {
      const g = list.find(x => x.key === btn.dataset.nav);
      if (!g) return;
      currentGroup = g;
      switchView(g.views[0]);
    }));
    document.querySelectorAll('[data-side]').forEach(btn => btn.addEventListener('click', () => {
      if (btn.dataset.side === side) return;
      side = btn.dataset.side;
      localStorage.setItem(SIDE_KEY, side);
      currentGroup = null;
      renderNav();
      switchView(navGroupList()[0].views[0]);
    }));
  }

  function renderSubTabs(viewName) {
    const box = document.getElementById('sub-tabs');
    if (!box) return;
    const g = groupOf(viewName);
    const views = g ? g.views : [];
    if (views.length < 2) {
      box.innerHTML = '';
      box.style.display = 'none';
      return;
    }
    box.style.display = 'flex';
    box.innerHTML = views.map(v => `<button type="button" class="sub-tab${v === viewName ? ' active' : ''}" data-subview="${v}">${subTabLabels[v]}</button>`).join('');
    box.querySelectorAll('[data-subview]').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.subview)));
  }

  function switchView(viewName) {
    // 메뉴 묶음 이름으로 불러도 그 묶음의 첫 화면으로
    const asGroup = navGroupList().find(g => g.key === viewName);
    if (asGroup) { currentGroup = asGroup; viewName = asGroup.views[0]; }
    // 예전 메뉴 이름(가견적=sketch 등)으로 불린 경우, 이 역할에 없는 화면이면 첫 메뉴로
    if (!navGroupList().some(g => g.views.includes(viewName))) {
      if (ROLE === 'admin' && ['company', 'settings', 'doors'].includes(viewName)) {
        currentGroup = SETTINGS_GROUP;
      } else {
        const other = ROLE === 'admin' && ROLE_NAV[side === 'w' ? 'f' : 'w'].some(g => g.views.includes(viewName));
        if (other) {
          side = side === 'w' ? 'f' : 'w';
          localStorage.setItem(SIDE_KEY, side);
          currentGroup = null;
          renderNav();
        } else {
          currentGroup = navGroupList()[0];
          viewName = currentGroup.views[0];
        }
      }
    }
    currentView = viewName;
    navViews.forEach(v => {
      const el = document.getElementById(`view-${v}`);
      if (el) el.style.display = (v === viewName) ? 'block' : 'none';
    });

    const group = groupOf(viewName);
    currentGroup = group;
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.classList.toggle('active', !!group && btn.dataset.nav === group.key);
    });
    const titleEl = document.getElementById('pc-page-title');
    if (titleEl) titleEl.innerText = group ? group.label : '';
    renderSubTabs(viewName);
    const linkedBar = document.getElementById('linked-order-bar');
    if (linkedBar) linkedBar.classList.toggle('off-here', !WORK_VIEWS.includes(viewName));
    window.scrollTo(0, 0);

    if (viewName === 'sketch' && typeof window.initSketchConverter === 'function') window.initSketchConverter();
    if (viewName === 'formula' && typeof initFormulaEngine === 'function') initFormulaEngine();
    if (viewName === 'cost' && typeof initCostView === 'function') initCostView();
    if (viewName === 'field') syncFieldFormFromState();
    if (viewName === 'orders') loadOrdersTable();
    if (viewName === 'handoff' && window.WHandoff) window.WHandoff.render();
    if (viewName === 'schedule' && window.CustomerHub) window.CustomerHub.renderCalendar();
    if (viewName === 'studio') requestAnimationFrame(() => { if (engine) engine.resize(); });
    if (viewName === 'company') populateCompanyForm();
    if (viewName === 'doors') renderDoorAdminTable();
    if (FLOW_VIEWS.includes(viewName) && window.WFlow) window.WFlow.render(viewName);
    if (window.placeViewer) window.placeViewer(viewName);
  }
  document.querySelectorAll('[data-role-only]').forEach(el => {
    if (!el.dataset.roleOnly.split(',').includes(ROLE)) el.style.display = 'none';
  });
  window.getCurrentView = () => currentView;
  window.WP_ROLE = ROLE;
  renderNav();

  // 수주·스케치 화면과 공유하는 기능
  window.woodpeckerApp = {
    state,
    getSettings: () => settings,
    getLayoutLabel,
    openLinkResultModal,
    refresh() {
      syncFormInputsFromSpec();
      syncVisualEngines();
      calculateQuote();
    },
    resizeViewer() {
      if (engine) engine.resize();
      if (plan2dEngine) plan2dEngine.render();
    },
    redrawHouse() {
      const mode = document.querySelector('[data-viewmode].active');
      if (engine && mode && mode.dataset.viewmode === 'full_house') engine.setFullHouseMode(state.items, true);
    },
    restoreItems(items, index) {
      state.items = items.map(it => ({
        ...it,
        selectedDoor: doorCatalog.find(d => it.selectedDoor && d.id === it.selectedDoor.id) || it.selectedDoor || state.selectedDoor
      }));
      state.activeItemIndex = Math.min(index || 0, items.length - 1);
      const cur = state.items[state.activeItemIndex];
      state.spec = JSON.parse(JSON.stringify(cur.spec));
      state.selectedDoor = cur.selectedDoor;
      updateSelectedDoorCard();
      this.refresh();
      syncFieldFormFromState();
    },
    // 화면 위 고객 선택 줄 (가견적·본견적 모든 화면 공통)
    showLinked(q) {
      if (q !== undefined) linkedQuote = q || null;
      let bar = document.getElementById('linked-order-bar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'linked-order-bar';
        bar.className = 'linked-order-bar';
        bar.innerHTML = `<span class="cust-pick-label">고객</span>
          <select id="cust-picker" class="cust-picker"></select>
          <button type="button" class="btn-outline btn-sm" id="cust-pick-card">고객 카드</button>
          <button type="button" class="btn-outline btn-sm" id="cust-pick-new">+ 새 고객</button>`;
        const tabs = document.getElementById('sub-tabs');
        tabs.parentNode.insertBefore(bar, tabs.nextSibling);
        bar.querySelector('#cust-picker').addEventListener('change', (e) => {
          const id = e.target.value;
          if (window.formulaDraft && window.formulaDraft.isDirty() && !confirm('산출표에 저장 안 한 변경이 있어요. 저장하지 않고 고객을 바꿀까요?')) {
            e.target.value = linkedQuote ? linkedQuote.id : '';
            return;
          }
          if (!id) return window.woodpeckerApp.unlink();
          if (window.CustomerHub) window.CustomerHub.linkTo(id, currentView);
        });
        bar.querySelector('#cust-pick-card').onclick = () => linkedQuote && window.CustomerHub && window.CustomerHub.open(linkedQuote.id);
        bar.querySelector('#cust-pick-new').onclick = () => {
          if (linkedQuote && window.formulaDraft && window.formulaDraft.isDirty() && !confirm('산출표에 저장 안 한 변경이 있어요. 저장하지 않고 새 고객으로 넘어갈까요?')) return;
          if (window.CustomerHub) window.CustomerHub.openNew(made => window.CustomerHub.linkTo(made.id, currentView));
        };
        bar.classList.toggle('off-here', !WORK_VIEWS.includes(currentView));
      }
      bar.style.display = 'flex';
      this.renderCustomerPicker();
    },
    renderCustomerPicker() {
      const sel = document.getElementById('cust-picker');
      if (!sel) return;
      const list = (window.CustomerHub && window.CustomerHub.list()) || [];
      const esc = v => String(v || '').replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
      const cur = linkedQuote ? linkedQuote.id : '';
      const items = list.filter(q => q.stage !== 'drop' || q.id === cur);
      if (linkedQuote && !items.some(q => q.id === cur)) items.unshift(linkedQuote);
      sel.innerHTML = '<option value="">고객 선택 안 함</option>' + items.map(q =>
        `<option value="${esc(q.id)}">${esc(q.customer.name)}${q.customer.phone ? ' · ' + esc(q.customer.phone) : ''}</option>`).join('');
      sel.value = cur;
      sel.classList.toggle('empty', !cur);
      const card = document.getElementById('cust-pick-card');
      if (card) card.style.display = cur ? '' : 'none';
    },
    // 산출표 치수(모양·가로·날개·도어) → 설계 화면 2D·3D 도면
    drawFromDims(d) {
      // 가견적 치수 → 품목별 도면 (씽크대·붙박이장·신발장 중 치수가 있는 것만)
      const ensure = cat => {
        const idx = (state.items || []).findIndex(it => (it.category || (it.spec && it.spec.category) || 'sink') === cat);
        if (idx < 0) addNewOrderItem(cat);
        else if (idx !== state.activeItemIndex) switchActiveItem(idx);
        return state.activeItemIndex;
      };
      const made = [];
      let showIdx = -1;
      if (d.width > 0) {
        const i = ensure('sink');
        state.spec.category = 'sink';
        state.spec.layoutType = d.shape === 'U' ? 'u_shape' : (d.shape === 'L' ? 'l_left' : 'straight');
        if (d.wing) state.spec.sideLength = Math.max(1000, Number(d.wing) || 1800);
        state.spec.hasUpperCabinets = !!d.hasUpper;
        state.spec.hoodType = d.hiddenHood ? 'hidden' : 'chimney';
        state.spec.demolition = !!d.demolition;
        if (d.door) {
          state.selectedDoor = doorCatalog.find(x => x.id === d.door.id) || d.door;
          state.spec.doorColor = state.selectedDoor.colorHex;
          state.spec.doorStyle = state.selectedDoor.style === 'shaker' ? 'shaker' : 'flat';
          state.spec.selectedDoorName = state.selectedDoor.name;
          updateSelectedDoorCard();
        }
        syncWidths(Math.max(600, Number(d.width) || 2700));
        syncFormInputsFromSpec();
        syncFieldFormFromState();
        made.push('씽크대'); showIdx = i;
      }
      const simple = (cat, w, label, extra) => {
        const i = ensure(cat);
        state.spec.category = cat;
        state.spec.layoutType = 'straight';
        state.spec.totalWidth = Math.max(300, Number(w));
        if (extra) extra(state.spec);
        state.items[i].spec = JSON.parse(JSON.stringify(state.spec));
        syncFormInputsFromSpec();
        syncVisualEngines();
        calculateQuote();
        made.push(label);
        return i;
      };
      let wIdx = -1, sIdx = -1;
      if (d.closetW > 0) wIdx = simple('wardrobe', d.closetW, '붙박이장', sp => {
        sp.wardrobeDoorType = d.closetSliding ? 'sliding' : 'swing';
        sp.ceilingHeight = sp.ceilingHeight || 2350;
        sp.hasUpperCabinets = false;
      });
      if (d.shoeW > 0) sIdx = simple('shoe_cabinet', d.shoeW, '신발장', sp => { sp.ceilingHeight = sp.ceilingHeight || 2300; sp.hasUpperCabinets = false; });
      if (!made.length) { showToast('치수를 먼저 넣어주세요.'); return; }
      // 붙박이장·신발장만 넣었으면 그걸, 같이 넣었으면 씽크대를 먼저 보여줌
      const target = showIdx >= 0 ? showIdx : (wIdx >= 0 ? wIdx : sIdx);
      if (target !== state.activeItemIndex) switchActiveItem(target);
      if (made.length > 1) showToast(`${made.join('·')} 도면을 만들었어요. 위 품목에서 골라 보세요.`);
      switchView('studio');
      requestAnimationFrame(() => { if (engine) engine.resize(); if (plan2dEngine) plan2dEngine.render(); });
    },
    linkedCustomer: () => linkedQuote,
    rememberQuote(q) {
      if (q && linkedQuote && q.id === linkedQuote.id) linkedQuote = q;
    },
    unlink() {
      state.editingQuoteId = null;
      state.sketchPlan = null;
      ['cust-name', 'cust-phone', 'cust-address', 'field-site-name', 'field-client-name', 'field-client-phone'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      if (window.formulaDraft) window.formulaDraft.load(null, null);
      this.showLinked(null);
    },
    linkOrder(q, view) {
      const wasUnlinked = !state.editingQuoteId;
      state.editingQuoteId = q.id;
      state.sketchPlan = q.sketch || null;
      const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val || '';
      };
      set('cust-name', q.customer.name);
      set('cust-phone', q.customer.phone);
      set('cust-address', q.customer.address);
      set('field-client-name', q.customer.name);
      set('field-client-phone', q.customer.phone);
      set('field-site-name', q.siteName || q.customer.address);
      set('field-rep-name', q.repName);
      set('field-measure-date', q.measureDate);
      if (Array.isArray(q.items) && q.items.length > 0) {
        state.items = q.items.map(it => ({
          ...it,
          spec: JSON.parse(JSON.stringify(it.spec)),
          selectedDoor: doorCatalog.find(d => d.name === it.spec.selectedDoorName) || state.selectedDoor,
          pricing: { ...it.pricing }
        }));
        state.activeItemIndex = 0;
        state.spec = JSON.parse(JSON.stringify(state.items[0].spec));
        state.selectedDoor = state.items[0].selectedDoor;
        updateSelectedDoorCard();
        this.refresh();
      } else {
        // 아직 견적이 없는 고객: 이전 고객의 품목이 남지 않도록 기본값으로 새로 시작
        if (defaultSpecSnapshot) state.spec = JSON.parse(JSON.stringify(defaultSpecSnapshot));
        state.items = [];
        initOrderItems();
        this.refresh();
      }
      if (state.sketchPlan && window.restoreSketch) window.restoreSketch(state.sketchPlan);
      if (window.formulaDraft) window.formulaDraft.load(q.rough && q.rough.formula, q.id, wasUnlinked);
      this.showLinked(q);
      switchView(view || 'studio');
    },
    async captureHouse() {
      if (!engine) return '';
      engine.resize();
      engine.setFullHouseMode(state.items, true);
      await new Promise(r => setTimeout(r, 1500));
      const image = engine.captureImage(1);
      engine.setFullHouseMode(state.items, false);
      const btn3d = document.querySelector('[data-viewmode="3d"]');
      if (btn3d) btn3d.click();
      return image;
    },
    async sendSms(to, text) {
      const res = await fetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, text })
      });
      return res.json();
    }
  };
  window.woodpeckerApp.showLinked(null);

  window.state = state;
  window.switchView = switchView;
  window.showToast = showToast;
  window.renderOrderItemsBar = renderOrderItemsBar;
  window.syncFormInputsFromSpec = syncFormInputsFromSpec;
  window.calculateQuote = calculateQuote;


  // 5. 실측 치수 컨트롤 바인딩
  const sliderTotalW = document.getElementById('slider-total-w');
  const inputTotalW = document.getElementById('input-total-w');
  const inputSinkW = document.getElementById('input-sink-w');
  const inputPrepW = document.getElementById('input-prep-w');
  const inputCookW = document.getElementById('input-cook-w');
  const inputLowerH = document.getElementById('input-lower-h');
  const inputLowerD = document.getElementById('input-lower-d');
  const inputUpperH = document.getElementById('input-upper-h');

  function syncWidths(newTotal) {
    state.spec.totalWidth = parseInt(newTotal) || 2700;
    state.spec.sinkBayWidth = Math.round(state.spec.totalWidth * 0.37 / 50) * 50;
    state.spec.cooktopBayWidth = Math.round(state.spec.totalWidth * 0.33 / 50) * 50;
    state.spec.prepBayWidth = state.spec.totalWidth - (state.spec.sinkBayWidth + state.spec.cooktopBayWidth);

    sliderTotalW.value = state.spec.totalWidth;
    inputTotalW.value = state.spec.totalWidth;
    inputSinkW.value = state.spec.sinkBayWidth;
    inputPrepW.value = state.spec.prepBayWidth;
    inputCookW.value = state.spec.cooktopBayWidth;
    document.getElementById('val-total-w').innerText = `${state.spec.totalWidth.toLocaleString()} mm`;

    syncVisualEngines();
    calculateQuote();
  }

  sliderTotalW.addEventListener('input', e => syncWidths(e.target.value));
  inputTotalW.addEventListener('change', e => syncWidths(e.target.value));

  function onModuleChanged() {
    state.spec.sinkBayWidth = parseInt(inputSinkW.value) || 900;
    state.spec.prepBayWidth = parseInt(inputPrepW.value) || 800;
    state.spec.cooktopBayWidth = parseInt(inputCookW.value) || 900;
    state.spec.totalWidth = state.spec.sinkBayWidth + state.spec.prepBayWidth + state.spec.cooktopBayWidth;

    sliderTotalW.value = state.spec.totalWidth;
    inputTotalW.value = state.spec.totalWidth;
    document.getElementById('val-total-w').innerText = `${state.spec.totalWidth.toLocaleString()} mm`;

    syncVisualEngines();
    calculateQuote();
  }

  [inputSinkW, inputPrepW, inputCookW].forEach(el => el.addEventListener('change', onModuleChanged));

  inputLowerH.addEventListener('change', e => {
    state.spec.lowerHeight = parseInt(e.target.value) || 860;
    syncVisualEngines();
  });
  inputLowerD.addEventListener('change', e => {
    state.spec.lowerDepth = parseInt(e.target.value) || 600;
    if ((state.spec.category || 'sink') !== 'sink') {
      // 싱크대 외 품목: 입력한 깊이를 3D·2D에 그대로
      state.spec.cabDepth = state.spec.lowerDepth;
      state.spec.wardrobeDepth = state.spec.lowerDepth;
      state.spec.islandDepth = state.spec.lowerDepth;
    }
    syncVisualEngines();
    calculateQuote();
  });
  const nicheInput = document.getElementById('input-laundry-niche');
  if (nicheInput) nicheInput.addEventListener('change', e => {
    state.spec.laundryNicheHeight = Math.max(600, Math.min(2000, parseInt(e.target.value, 10) || 1150));
    syncVisualEngines();
    calculateQuote();
  });
  const wallGroupSel = document.getElementById('select-wall-group');
  if (wallGroupSel) wallGroupSel.addEventListener('change', e => {
    state.spec.wallGroup = e.target.value || null;
    calculateQuote();
    if (window.woodpeckerApp && window.woodpeckerApp.redrawHouse) window.woodpeckerApp.redrawHouse();
  });
  inputUpperH.addEventListener('change', e => {
    state.spec.upperHeight = parseInt(e.target.value) || 700;
    syncVisualEngines();
    calculateQuote();
  });

  document.querySelectorAll('.preset-pill[data-w]').forEach(btn => {
    btn.addEventListener('click', () => syncWidths(btn.dataset.w));
  });

  document.getElementById('check-upper-cabinets').addEventListener('change', e => {
    state.spec.hasUpperCabinets = e.target.checked;
    syncVisualEngines();
    calculateQuote();
  });

  // 5-0. 주방 구조 레이아웃 (일자형 / ㄱ자 좌·우 코너)
  const wingBox = document.getElementById('wing-config-box');
  const inputSideLen = document.getElementById('input-side-len');
  document.querySelectorAll('[data-layout]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-layout]').forEach(b => b.classList.toggle('active', b === btn));
      state.spec.layoutType = btn.dataset.layout;
      if (wingBox) {
        wingBox.style.display = (state.spec.layoutType === 'straight') ? 'none' : 'block';
      }
      syncVisualEngines();
      calculateQuote();
    });
  });

  if (inputSideLen) {
    inputSideLen.addEventListener('change', e => {
      state.spec.sideLength = Math.max(1000, parseInt(e.target.value, 10) || 1800);
      inputSideLen.value = state.spec.sideLength;
      syncVisualEngines();
      calculateQuote();
    });
  }

  document.querySelectorAll('.side-preset-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      state.spec.sideLength = parseInt(btn.dataset.side, 10) || 1800;
      if (inputSideLen) inputSideLen.value = state.spec.sideLength;
      syncVisualEngines();
      calculateQuote();
    });
  });

  const checkWingUpper = document.getElementById('check-wing-upper');
  if (checkWingUpper) {
    checkWingUpper.addEventListener('change', e => {
      state.spec.wingHasUpper = e.target.checked;
      syncVisualEngines();
      calculateQuote();
    });
  }

  // 5-0-B. 키큰장 / 가전수납장 스튜디오 컨트롤 바인딩
  const selTallPos = document.getElementById('select-tall-pos');
  const inpTallW = document.getElementById('input-tall-w');
  const selTallType = document.getElementById('select-tall-type');

  if (selTallPos) {
    selTallPos.addEventListener('change', e => {
      state.spec.tallCabinet = e.target.value;
      const fTall = document.getElementById('field-tall-pos');
      if (fTall) fTall.value = state.spec.tallCabinet;
      syncVisualEngines();
      calculateQuote();
    });
  }
  if (inpTallW) {
    inpTallW.addEventListener('change', e => {
      state.spec.tallCabinetWidth = Math.max(400, Math.min(1200, parseInt(e.target.value, 10) || 600));
      inpTallW.value = state.spec.tallCabinetWidth;
      const fTallW = document.getElementById('field-tall-w');
      if (fTallW) fTallW.value = state.spec.tallCabinetWidth;
      syncVisualEngines();
      calculateQuote();
    });
  }
  if (selTallType) {
    selTallType.addEventListener('change', e => {
      state.spec.tallCabinetType = e.target.value;
      const fTallT = document.getElementById('field-tall-type');
      if (fTallT) fTallT.value = state.spec.tallCabinetType;
      syncVisualEngines();
      calculateQuote();
    });
  }

  // 5-1. 3D 모델뷰 <-> 집안 전체 3D <-> 2D 평면/입면도 전환
  const canvasBoxEl = document.getElementById('canvas-container');
  const planBoxEl = document.getElementById('plan2d-container');
  const houseCamBtnIds = ['btn-cam-house', 'btn-cam-kitchen', 'btn-cam-bedroom', 'btn-cam-living'];

  document.querySelectorAll('[data-viewmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.viewmode;
      document.querySelectorAll('[data-viewmode]').forEach(b => b.classList.toggle('active', b.dataset.viewmode === mode));

      const stdCamBtns = document.querySelectorAll('.viewer-toolbar [data-cam="iso"], .viewer-toolbar [data-cam="cad_iso"], .viewer-toolbar [data-cam="front"], .viewer-toolbar [data-cam="top"]');

      if (mode === '2d') {
        if (canvasBoxEl) canvasBoxEl.style.display = 'none';
        if (planBoxEl) planBoxEl.style.display = 'block';
        if (plan2dEngine) plan2dEngine.updateSpec(state.spec);
      } else if (mode === 'full_house') {
        if (planBoxEl) planBoxEl.style.display = 'none';
        if (canvasBoxEl) canvasBoxEl.style.display = 'block';
        if (engine) {
          engine.resize();
          engine.setFullHouseMode(state.items, true);
        }
        houseCamBtnIds.forEach(id => {
          const el = document.getElementById(id);
          if (el) el.style.display = 'inline-flex';
        });
        stdCamBtns.forEach(b => b.style.display = 'none');
        showToast('발주된 모든 가구를 가상 실내 하우스에 통합 배치했습니다!');
      } else {
        if (planBoxEl) planBoxEl.style.display = 'none';
        if (canvasBoxEl) canvasBoxEl.style.display = 'block';
        if (engine) {
          engine.resize();
          engine.setFullHouseMode(state.items, false);
        }
        houseCamBtnIds.forEach(id => {
          const el = document.getElementById(id);
          if (el) el.style.display = 'none';
        });
        stdCamBtns.forEach(b => b.style.display = 'inline-flex');
      }
    });
  });

  // 상단 헤더 빠른 집안 전체 3D 바로가기 버튼
  const btnQuickHouse = document.getElementById('btn-quick-fullhouse');
  if (btnQuickHouse) {
    btnQuickHouse.addEventListener('click', () => {
      const fullHouseBtn = document.getElementById('btn-viewmode-fullhouse');
      if (fullHouseBtn) fullHouseBtn.click();
    });
  }

  // 5-1-B. 붙박이장 도어 방식 선택 (슬라이딩 미닫이 레일 vs 여닫이 스윙)
  document.querySelectorAll('[data-wardrobe-door]').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.wardrobeDoor;
      document.querySelectorAll('[data-wardrobe-door]').forEach(b => b.classList.toggle('active', b === btn));
      state.spec.wardrobeDoorType = type;
      if (state.items && state.items[state.activeItemIndex]) {
        state.items[state.activeItemIndex].spec.wardrobeDoorType = type;
      }
      syncVisualEngines();
      showToast(type === 'sliding' ? '슬라이딩 도어' : '여닫이 도어');
    });
  });

  // 5-2. 우측 스튜디오 탭 전환 (실측·자재·견적 vs 벽면·바닥·공간 디자인)
  const panelSpecEl = document.getElementById('tab-panel-spec');
  const panelSpaceEl = document.getElementById('tab-panel-space');
  document.querySelectorAll('[data-studiotab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.studiotab;
      document.querySelectorAll('[data-studiotab]').forEach(b => b.classList.toggle('active', b.dataset.studiotab === tab));
      if (panelSpecEl) panelSpecEl.style.display = (tab === 'spec') ? 'block' : 'none';
      if (panelSpaceEl) panelSpaceEl.style.display = (tab === 'space') ? 'block' : 'none';
    });
  });

  // 5-3. 벽면/타일/상판/바닥/손잡이/조명 디자인 컨트롤
  function bindSwatchGroup(attrName, specKey, labelKey = null) {
    document.querySelectorAll(`[data-${attrName}]`).forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll(`[data-${attrName}]`).forEach(b => b.classList.toggle('active', b === btn));
        state.spec[specKey] = btn.dataset[attrName];
        if (labelKey && btn.dataset.label) state.spec[labelKey] = btn.dataset.label;
        syncVisualEngines();
      });
    });
  }
  bindSwatchGroup('wall', 'wallDesign');
  bindSwatchGroup('tile', 'tileDesign');
  bindSwatchGroup('countertop', 'countertopType', 'countertopLabel');
  bindSwatchGroup('floor', 'floorDesign');

  const handleSel = document.getElementById('select-handle-type');
  if (handleSel) {
    handleSel.addEventListener('change', e => {
      state.spec.handleType = e.target.value;
      syncVisualEngines();
    });
  }
  const lightSel = document.getElementById('select-underlight-temp');
  if (lightSel) {
    lightSel.addEventListener('change', e => {
      state.spec.underlightTemp = e.target.value;
      syncVisualEngines();
    });
  }
  const ceilInp = document.getElementById('input-ceiling-h');
  if (ceilInp) {
    ceilInp.addEventListener('change', e => {
      state.spec.ceilingHeight = Math.max(2150, Math.min(3200, parseInt(e.target.value, 10) || 2350));
      ceilInp.value = state.spec.ceilingHeight;
      syncVisualEngines();
    });
  }

  // 주방 기기 및 수전 모델 선택 (카탈로그 모델 실시간 3D/2D 반영)
  const selSinkFaucet = document.getElementById('select-sink-faucet-combo');
  if (selSinkFaucet) {
    selSinkFaucet.addEventListener('change', e => {
      state.spec.sinkFaucetCombo = e.target.value;
      const fS = document.getElementById('field-select-sink-faucet');
      if (fS) fS.value = state.spec.sinkFaucetCombo;
      calculateQuote();
      syncVisualEngines();
    });
  }
  const selHw = document.getElementById('select-hardware-combo');
  if (selHw) {
    selHw.addEventListener('change', e => {
      state.spec.hardwareCombo = e.target.value;
      const fH = document.getElementById('field-select-hardware');
      if (fH) fH.value = state.spec.hardwareCombo;
      calculateQuote();
    });
  }

  document.getElementById('select-hood-type').addEventListener('change', e => {
    state.spec.hoodType = e.target.value;
    const fH = document.getElementById('field-select-hood');
    if (fH) fH.value = state.spec.hoodType;
    syncVisualEngines();
    calculateQuote();
  });
  document.getElementById('select-cooktop-type').addEventListener('change', e => {
    state.spec.cooktopType = e.target.value;
    syncVisualEngines();
  });
  document.getElementById('select-faucet-type').addEventListener('change', e => {
    state.spec.faucetType = e.target.value;
    syncVisualEngines();
  });

  // 카메라 뷰 프리셋 (투시도 / 정면 / 항공)
  document.querySelectorAll('[data-cam]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('active', b === btn));
      if (engine) engine.setCameraPreset(btn.dataset.cam);
    });
  });

  // 3D 뷰어 툴바
  const btnDoorToggle = document.getElementById('btn-door-toggle');
  btnDoorToggle.addEventListener('click', () => {
    if (!engine) return;
    const isOpen = engine.toggleDoors();
    btnDoorToggle.classList.toggle('active', isOpen);
    btnDoorToggle.querySelector('span').innerText = isOpen ? '도어 닫기' : '도어 열기';
  });

  const btnDimToggle = document.getElementById('btn-dim-toggle');
  btnDimToggle.addEventListener('click', () => {
    if (!engine) return;
    const isShow = engine.toggleDimensions();
    btnDimToggle.classList.toggle('active', isShow);
  });

  const btnCadToggle = document.getElementById('btn-cad-toggle');
  if (btnCadToggle) {
    btnCadToggle.addEventListener('click', () => {
      if (!engine) return;
      const isShow = engine.toggleCadEdges();
      btnCadToggle.classList.toggle('active', isShow);
    });
  }

  const btnCalloutToggle = document.getElementById('btn-callout-toggle');
  if (btnCalloutToggle) {
    btnCalloutToggle.addEventListener('click', () => {
      if (!engine) return;
      const isShow = engine.toggleCallouts();
      btnCalloutToggle.classList.toggle('active', isShow);
    });
  }

  document.getElementById('btn-capture-3d').addEventListener('click', () => {
    if (!engine) return;
    const url = engine.captureImage(2, true);
    WPSaveImage.save(url, 'jpg').then(r => {
      if (r === 'download') showToast('이미지가 저장되었습니다.');
    });
  });

  // -------------------------------------------------------------
  // [신규] 집안 전체 공간 수정 권한 컨트롤러 (Full House Authority)
  // -------------------------------------------------------------
  function setupHouseAuthorityControls() {
    // 1. 구역별 가구 표시 토글
    document.querySelectorAll('.zone-vis-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const zone = e.target.dataset.zone;
        if (engine) engine.setZoneVisibility(zone, e.target.checked);
      });
    });

    // 2. 골조 투시 모드 (X-Ray)
    const btnXRay = document.getElementById('btn-toggle-xray');
    let isXRay = false;
    if (btnXRay) {
      btnXRay.addEventListener('click', () => {
        isXRay = !isXRay;
        btnXRay.classList.toggle('active', isXRay);
        btnXRay.style.background = isXRay ? 'var(--brand)' : '';
        btnXRay.style.color = isXRay ? '#fff' : '';
        if (engine) engine.toggleXRayMode(isXRay);
        showToast(isXRay ? '골조 투시 모드(X-Ray)가 활성화되었습니다.' : '골조 투시 모드가 해제되었습니다.');
      });
    }

    // 3. 전체 조명 색온도
    const selKelvin = document.getElementById('select-house-kelvin');
    if (selKelvin) {
      selKelvin.addEventListener('change', (e) => {
        const k = parseInt(e.target.value) || 4000;
        if (engine) engine.setLightTemperature(k);
        showToast(`전체 조명 색온도가 ${k}K로 설정되었습니다.`);
      });
    }
  }

  // -------------------------------------------------------------
  // [신규] 평면 도면 직접 드로잉 스튜디오 엔진 초기화 및 이벤트
  // -------------------------------------------------------------
  function syncFieldFormFromState() {
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val !== undefined ? val : '';
    };

    setVal('field-total-w', state.spec.totalWidth);
    setVal('field-side-len', state.spec.sideLength);
    setVal('field-ceiling-h', state.spec.ceilingHeight || 2350);
    setVal('field-lower-d', state.spec.lowerDepth);
    setVal('field-plinth-h', state.spec.plinthHeight || 120);
    setVal('field-top-t', state.spec.topThickness || 40);

    setVal('field-tall-pos', state.spec.tallCabinet || 'none');
    setVal('field-tall-w', state.spec.tallCabinetWidth || 600);
    setVal('field-tall-type', state.spec.tallCabinetType || 'appliance');

    setVal('field-sink-w', state.spec.sinkBayWidth);
    setVal('field-prep-w', state.spec.prepBayWidth);
    setVal('field-cook-w', state.spec.cooktopBayWidth);

    const chkUpper = document.getElementById('field-check-upper');
    if (chkUpper) chkUpper.checked = Boolean(state.spec.hasUpperCabinets);
    setVal('field-upper-h', state.spec.upperHeight);
    setVal('field-upper-d', state.spec.upperDepth);
    setVal('field-midway-h', state.spec.midwayHeight);

    setVal('field-select-hood', state.spec.hoodType);
    const chkDemoEl = document.getElementById('chk-field-demo');
    if (chkDemoEl) chkDemoEl.checked = state.spec.demolition !== false;
    setVal('field-select-cooktop', state.spec.cooktopType);
    setVal('field-select-faucet', state.spec.faucetType);
    setVal('field-select-sink-faucet', state.spec.sinkFaucetCombo || 'square_gooseneck');
    setVal('field-select-hardware', state.spec.hardwareCombo || 'damper_3ball');

    const dateEl = document.getElementById('field-measure-date');
    if (dateEl && !dateEl.value) {
      dateEl.value = new Date().toISOString().slice(0, 10);
    }

    document.querySelectorAll('[data-field-layout]').forEach(b => {
      b.classList.toggle('active', b.dataset.fieldLayout === state.spec.layoutType);
    });
    const wingWrap = document.getElementById('field-wing-len-wrap');
    if (wingWrap) {
      wingWrap.style.display = (state.spec.layoutType === 'straight') ? 'none' : 'block';
    }

    updateQuoteUI();
  }

  function bindFieldFormEvents() {
    // 레이아웃 알약 버튼
    document.querySelectorAll('[data-field-layout]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-field-layout]').forEach(b => b.classList.toggle('active', b === btn));
        state.spec.layoutType = btn.dataset.fieldLayout;
        const studioBtn = document.querySelector(`[data-layout="${state.spec.layoutType}"]`);
        if (studioBtn) studioBtn.click();
        const wingWrap = document.getElementById('field-wing-len-wrap');
        if (wingWrap) wingWrap.style.display = (state.spec.layoutType === 'straight') ? 'none' : 'block';
        syncVisualEngines();
        calculateQuote();
      });
    });

    // 주벽 전체 길이
    const fTotalW = document.getElementById('field-total-w');
    if (fTotalW) {
      fTotalW.addEventListener('change', e => {
        syncWidths(e.target.value);
      });
    }

    // 날개벽 길이
    const fSideLen = document.getElementById('field-side-len');
    if (fSideLen) {
      fSideLen.addEventListener('change', e => {
        state.spec.sideLength = Math.max(1000, parseInt(e.target.value, 10) || 1800);
        if (inputSideLen) inputSideLen.value = state.spec.sideLength;
        syncVisualEngines();
        calculateQuote();
      });
    }

    // 천장고
    const fCeilH = document.getElementById('field-ceiling-h');
    if (fCeilH) {
      fCeilH.addEventListener('change', e => {
        state.spec.ceilingHeight = Math.max(2000, Math.min(3200, parseInt(e.target.value, 10) || 2350));
        const sCeil = document.getElementById('input-ceiling-h');
        if (sCeil) sCeil.value = state.spec.ceilingHeight;
        syncVisualEngines();
      });
    }

    // 하부 깊이 / 걸레받이 / 상판 두께
    const fLowerD = document.getElementById('field-lower-d');
    if (fLowerD) {
      fLowerD.addEventListener('change', e => {
        state.spec.lowerDepth = parseInt(e.target.value, 10) || 600;
        inputLowerD.value = state.spec.lowerDepth;
        syncVisualEngines();
        calculateQuote();
      });
    }
    const fPlinthH = document.getElementById('field-plinth-h');
    if (fPlinthH) {
      fPlinthH.addEventListener('change', e => {
        state.spec.plinthHeight = parseInt(e.target.value, 10) || 120;
        syncVisualEngines();
      });
    }
    const fTopT = document.getElementById('field-top-t');
    if (fTopT) {
      fTopT.addEventListener('change', e => {
        state.spec.topThickness = parseInt(e.target.value, 10) || 40;
        syncVisualEngines();
      });
    }

    // 키큰장
    const fTallPos = document.getElementById('field-tall-pos');
    if (fTallPos) {
      fTallPos.addEventListener('change', e => {
        state.spec.tallCabinet = e.target.value;
        if (selTallPos) selTallPos.value = state.spec.tallCabinet;
        syncVisualEngines();
        calculateQuote();
      });
    }
    const fTallW = document.getElementById('field-tall-w');
    if (fTallW) {
      fTallW.addEventListener('change', e => {
        state.spec.tallCabinetWidth = Math.max(400, Math.min(1200, parseInt(e.target.value, 10) || 600));
        if (inpTallW) inpTallW.value = state.spec.tallCabinetWidth;
        syncVisualEngines();
        calculateQuote();
      });
    }
    const fTallT = document.getElementById('field-tall-type');
    if (fTallT) {
      fTallT.addEventListener('change', e => {
        state.spec.tallCabinetType = e.target.value;
        if (selTallType) selTallType.value = state.spec.tallCabinetType;
        syncVisualEngines();
        calculateQuote();
      });
    }

    // 하부장 모듈 (개수대 / 조리대 / 가열대)
    const fSinkW = document.getElementById('field-sink-w');
    const fPrepW = document.getElementById('field-prep-w');
    const fCookW = document.getElementById('field-cook-w');
    [fSinkW, fPrepW, fCookW].forEach(el => {
      if (!el) return;
      el.addEventListener('change', () => {
        state.spec.sinkBayWidth = parseInt(fSinkW.value, 10) || 1000;
        state.spec.prepBayWidth = parseInt(fPrepW.value, 10) || 800;
        state.spec.cooktopBayWidth = parseInt(fCookW.value, 10) || 900;
        state.spec.totalWidth = state.spec.sinkBayWidth + state.spec.prepBayWidth + state.spec.cooktopBayWidth;
        sliderTotalW.value = state.spec.totalWidth;
        inputTotalW.value = state.spec.totalWidth;
        inputSinkW.value = state.spec.sinkBayWidth;
        inputPrepW.value = state.spec.prepBayWidth;
        inputCookW.value = state.spec.cooktopBayWidth;
        document.getElementById('val-total-w').innerText = `${state.spec.totalWidth.toLocaleString()} mm`;
        if (fTotalW) fTotalW.value = state.spec.totalWidth;
        syncVisualEngines();
        calculateQuote();
      });
    });

    // 상부장 토글 및 치수
    const fChkUpper = document.getElementById('field-check-upper');
    if (fChkUpper) {
      fChkUpper.addEventListener('change', e => {
        state.spec.hasUpperCabinets = e.target.checked;
        const chkBox = document.getElementById('check-upper-cabinets');
        if (chkBox) chkBox.checked = state.spec.hasUpperCabinets;
        const uBox = document.getElementById('field-upper-config-box');
        if (uBox) uBox.style.display = state.spec.hasUpperCabinets ? 'grid' : 'none';
        syncVisualEngines();
        calculateQuote();
      });
    }
    const fUpperH = document.getElementById('field-upper-h');
    if (fUpperH) {
      fUpperH.addEventListener('change', e => {
        state.spec.upperHeight = parseInt(e.target.value, 10) || 700;
        inputUpperH.value = state.spec.upperHeight;
        syncVisualEngines();
        calculateQuote();
      });
    }
    const fUpperD = document.getElementById('field-upper-d');
    if (fUpperD) {
      fUpperD.addEventListener('change', e => {
        state.spec.upperDepth = parseInt(e.target.value, 10) || 350;
        syncVisualEngines();
      });
    }
    const fMidH = document.getElementById('field-midway-h');
    if (fMidH) {
      fMidH.addEventListener('change', e => {
        state.spec.midwayHeight = parseInt(e.target.value, 10) || 650;
        syncVisualEngines();
      });
    }

    // 기기 선택
    const fHood = document.getElementById('field-select-hood');
    if (fHood) {
      fHood.addEventListener('change', e => {
        state.spec.hoodType = e.target.value;
        const sH = document.getElementById('select-hood-type');
        if (sH) sH.value = state.spec.hoodType;
        syncVisualEngines();
        calculateQuote();
      });
    }
    const fDemo = document.getElementById('chk-field-demo');
    if (fDemo) {
      fDemo.addEventListener('change', e => {
        state.spec.demolition = e.target.checked;
        calculateQuote();
      });
    }
    const fCook = document.getElementById('field-select-cooktop');
    if (fCook) {
      fCook.addEventListener('change', e => {
        state.spec.cooktopType = e.target.value;
        const sC = document.getElementById('select-cooktop-type');
        if (sC) sC.value = state.spec.cooktopType;
        syncVisualEngines();
      });
    }
    const fFaucet = document.getElementById('field-select-faucet');
    if (fFaucet) {
      fFaucet.addEventListener('change', e => {
        state.spec.faucetType = e.target.value;
        const sF = document.getElementById('select-faucet-type');
        if (sF) sF.value = state.spec.faucetType;
        syncVisualEngines();
      });
    }
    const fSinkFaucet = document.getElementById('field-select-sink-faucet');
    if (fSinkFaucet) {
      fSinkFaucet.addEventListener('change', e => {
        state.spec.sinkFaucetCombo = e.target.value;
        const sS = document.getElementById('select-sink-faucet-combo');
        if (sS) sS.value = state.spec.sinkFaucetCombo;
        calculateQuote();
        syncVisualEngines();
      });
    }
    const fHw = document.getElementById('field-select-hardware');
    if (fHw) {
      fHw.addEventListener('change', e => {
        state.spec.hardwareCombo = e.target.value;
        const sH = document.getElementById('select-hardware-combo');
        if (sH) sH.value = state.spec.hardwareCombo;
        calculateQuote();
      });
    }

    // 우측 액션 버튼들
    const btnGoto3D = document.getElementById('btn-field-goto-3d');
    if (btnGoto3D) {
      btnGoto3D.addEventListener('click', () => {
        switchView('studio');
        setTimeout(() => {
          if (engine) engine.setCameraPreset('cad_iso');
          document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('active', b.dataset.cam === 'cad_iso'));
          showToast('3D 도면 뷰(아이소메트릭)로 이동했습니다.');
        }, 100);
      });
    }

    const btnPrintSheet = document.getElementById('btn-field-print-sheet');
    if (btnPrintSheet) {
      btnPrintSheet.addEventListener('click', openFieldPrintSheet);
    }
    const btnCloseSheet = document.getElementById('btn-close-field-sheet');
    if (btnCloseSheet) {
      btnCloseSheet.addEventListener('click', () => {
        document.getElementById('modal-field-sheet').style.display = 'none';
      });
    }
    const btnDoPrint = document.getElementById('btn-do-print-sheet');
    if (btnDoPrint) {
      btnDoPrint.addEventListener('click', () => {
        window.print();
      });
    }

    const btnOpenQuote = document.getElementById('btn-field-open-quote');
    if (btnOpenQuote) {
      btnOpenQuote.addEventListener('click', () => {
        const cName = document.getElementById('field-client-name').value;
        const cPhone = document.getElementById('field-client-phone').value;
        const sName = document.getElementById('field-site-name').value;
        if (cName) document.getElementById('cust-name').value = cName;
        if (cPhone) document.getElementById('cust-phone').value = cPhone;
        if (sName) document.getElementById('cust-address').value = sName;
        document.getElementById('btn-open-submit').click();
      });
    }
  }

  function openFieldPrintSheet() {
    const siteName = document.getElementById('field-site-name')?.value || '현장 정보 미입력';
    const clientName = document.getElementById('field-client-name')?.value || '고객님';
    const clientPhone = document.getElementById('field-client-phone')?.value || '-';
    const repName = document.getElementById('field-rep-name')?.value || '영업담당';
    const measureDate = document.getElementById('field-measure-date')?.value || new Date().toISOString().slice(0, 10);
    const drainPos = document.getElementById('field-drain-pos')?.value || '500';
    const gasPos = document.getElementById('field-gas-pos')?.value || '2250';
    const notes = document.getElementById('field-notes')?.value || '특이사항 없음';

    const chkManifold = document.getElementById('chk-field-manifold')?.checked;
    const chkGas = document.getElementById('chk-field-gas')?.checked;
    const chkElevator = document.getElementById('chk-field-elevator')?.checked;
    const chkDemo = document.getElementById('chk-field-demo')?.checked;

    const isL = state.spec.layoutType === 'l_left' || state.spec.layoutType === 'l_right';
    const isU = state.spec.layoutType === 'u_shape';
    const isP = state.spec.layoutType === 'u_peninsula';
    let layoutLabel = '일자형 (I-Type)';
    if (isP) layoutLabel = 'ㄷ자형 (반도형 식탁 일체형)';
    else if (isU) layoutLabel = 'ㄷ자형 (양측 코너)';
    else if (isL) layoutLabel = state.spec.layoutType === 'l_left' ? 'ㄱ자형 (좌측 코너)' : 'ㄴ자형 (우측 코너)';

    const hasTall = state.spec.tallCabinet && state.spec.tallCabinet !== 'none';
    const tallLabel = hasTall ? `W:${state.spec.tallCabinetWidth} (${state.spec.tallCabinet === 'left' ? '좌' : '우'}측)` : '설치 안함';

    const modal = document.getElementById('modal-field-sheet');
    const container = document.getElementById('field-print-content');
    if (!modal || !container) return;

    container.innerHTML = `
      <div style="border:2px solid #222222; padding:22px 24px; background:#fff; color:#1A1A1A;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #222222; padding-bottom:12px; margin-bottom:14px;">
          <div>
            <div style="font-size:19px; font-weight:800; color:#222222;">${settings.companyName || 'Woodpecker'} 현장 실측 체크시트 및 시공 지시서</div>
            <div style="font-size:11px; color:#626262; margin-top:3px;">주방 맞춤 가구 제작 공장 전용 실측 도면 연동 시트</div>
          </div>
          <div style="text-align:right; font-size:11.5px; color:#3E3E3E;">
            <div><strong>실측일자:</strong> ${measureDate}</div>
            <div><strong>실측담당:</strong> ${repName}</div>
          </div>
        </div>

        <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11.5px;">
          <tr>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; width:20%; text-align:left;">현장명(단지/동호수)</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px; width:30%; font-weight:700;">${siteName}</td>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; width:20%; text-align:left;">고객 성함</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px; width:30%;">${clientName}</td>
          </tr>
          <tr>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; text-align:left;">고객 연락처</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px;">${clientPhone}</td>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; text-align:left;">구조 형태</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px; font-weight:700; color:#18181B;">${layoutLabel}</td>
          </tr>
        </table>

        <div style="font-size:12.5px; font-weight:800; color:#222222; margin-bottom:6px;">■ 부위별 정밀 실측 치수 (단위: mm)</div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11.5px; text-align:center;">
          <thead>
            <tr style="background:#E8E8E8; color:#222222;">
              <th style="border:1px solid #BEBEBE; padding:6px;">전체 폭(W1)</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">날개벽(W2)</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">천장고(CH)</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">키큰장 폭</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">개수대장</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">조리대장</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">가열대장</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">하부고</th>
              <th style="border:1px solid #BEBEBE; padding:6px;">상부고</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="border:1px solid #BEBEBE; padding:6px; font-weight:700;">${state.spec.totalWidth}</td>
              <td style="border:1px solid #BEBEBE; padding:6px;">${isL ? state.spec.sideLength : '-'}</td>
              <td style="border:1px solid #BEBEBE; padding:6px;">${state.spec.ceilingHeight}</td>
              <td style="border:1px solid #BEBEBE; padding:6px; font-weight:700; color:#18181B;">${tallLabel}</td>
              <td style="border:1px solid #BEBEBE; padding:6px;">${state.spec.sinkBayWidth}</td>
              <td style="border:1px solid #BEBEBE; padding:6px;">${state.spec.prepBayWidth}</td>
              <td style="border:1px solid #BEBEBE; padding:6px;">${state.spec.cooktopBayWidth}</td>
              <td style="border:1px solid #BEBEBE; padding:6px;">${state.spec.lowerHeight}</td>
              <td style="border:1px solid #BEBEBE; padding:6px;">${state.spec.hasUpperCabinets ? state.spec.upperHeight : '무상부'}</td>
            </tr>
            <tr style="background:#F6F6F6; font-size:11px;">
              <td colspan="9" style="border:1px solid #BEBEBE; padding:6px; text-align:left;">
                <strong>상세 규격:</strong> 하부 깊이 ${state.spec.lowerDepth}mm | 상부 깊이 ${state.spec.upperDepth}mm | 걸레받이 ${state.spec.plinthHeight}mm | 상판 두께 ${state.spec.topThickness}mm | 미드웨이 ${state.spec.midwayHeight}mm | 배수구 위치: 벽면 기준 ${drainPos}mm | 가스관/콘센트: ${gasPos}mm
              </td>
            </tr>
          </tbody>
        </table>

        <div style="font-size:12.5px; font-weight:800; color:#222222; margin-bottom:6px;">■ 자재 및 기기 확정 스펙</div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11.5px;">
          <tr>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; width:18%; text-align:left;">몸통 구조</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px; width:32%;">공장 직영 친환경 원목 합판</td>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; width:18%; text-align:left;">기성 도어</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px; width:32%; font-weight:700;">${state.selectedDoor ? state.selectedDoor.name : '영림 프리미엄 매트화이트 PET'}</td>
          </tr>
          <tr>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; text-align:left;">인조대리석 상판</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px;">${settings.countertopName || 'LG 하이막스 오로라 화이트 (T40)'}</td>
            <th style="background:#F6F6F6; border:1px solid #BEBEBE; padding:6px 10px; text-align:left;">하드웨어</th>
            <td style="border:1px solid #BEBEBE; padding:6px 10px;">문앤문 110° 댐핑 경첩 + 3단 볼레일 서랍</td>
          </tr>
        </table>

        <div style="font-size:12.5px; font-weight:800; color:#222222; margin-bottom:6px;">■ 발주 맞춤 가구 품목 일괄 명세 (총 ${state.items.length}건)</div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11.5px; text-align:center;">
          <thead>
            <tr style="background:#E8E8E8; color:#222222;">
              <th style="border:1px solid #BEBEBE; padding:6px; width:8%;">No.</th>
              <th style="border:1px solid #BEBEBE; padding:6px; width:22%;">품목명</th>
              <th style="border:1px solid #BEBEBE; padding:6px; width:34%;">규격(W×D×H mm) 및 레이아웃</th>
              <th style="border:1px solid #BEBEBE; padding:6px; width:20%;">도어 / 마감</th>
              <th style="border:1px solid #BEBEBE; padding:6px; width:16%;">공급가액</th>
            </tr>
          </thead>
          <tbody>
            ${state.items.map((it, idx) => `
              <tr>
                <td style="border:1px solid #BEBEBE; padding:6px; font-weight:700;">${idx + 1}</td>
                <td style="border:1px solid #BEBEBE; padding:6px; font-weight:700; text-align:left;">${it.name}</td>
                <td style="border:1px solid #BEBEBE; padding:6px; font-size:11px; text-align:left;">${getLayoutLabel(it.spec)}</td>
                <td style="border:1px solid #BEBEBE; padding:6px; font-size:11px;">${it.selectedDoor?.name || state.selectedDoor?.name || '기성 도어'}</td>
                <td style="border:1px solid #BEBEBE; padding:6px; font-weight:700; color:#18181B; text-align:right;">${(it.pricing?.totalPrice || 0).toLocaleString()}원</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="font-size:12.5px; font-weight:800; color:#222222; margin-bottom:6px;">■ 현장 시공 체크리스트 및 특이사항</div>
        <div style="background:#F6F6F6; border:1px solid #BEBEBE; padding:8px 12px; font-size:11px; line-height:1.6; margin-bottom:14px;">
          <div>• <strong>온수 분배기:</strong> ${chkManifold ? '확인 완료 (간섭 없음 / 바닥판 따내기 사전 조율)' : '미확인 (재확인 요망)'}</div>
          <div>• <strong>가스/전기 배선:</strong> ${chkGas ? '인덕션 전용선 확인 완료' : '확인 요망'}</div>
          <div>• <strong>엘리베이터 양중:</strong> ${chkElevator ? '엘리베이터 사용 가능' : '사다리차 이용 필수 협의'}</div>
          <div>• <strong>철거 및 폐기:</strong> ${chkDemo ? '기존 싱크대 철거 및 폐기 반출 포함 (+200,000원)' : '고객 직접 철거 또는 신축'}</div>
          <div>• <strong>현장 특이사항:</strong> ${notes}</div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; background:#EDEDED; border:1.5px solid #18181B; padding:10px 16px; border-radius:6px; margin-bottom:14px;">
          <div>
            <div style="font-size:11px; color:#3E3E3E;">총 발주 합계 금액 (부가세/마진/시공비 일체 포함 · 총 ${state.items.length}개 품목)</div>
            <div style="font-size:17px; font-weight:800; color:#18181B;">${state.orderGrandTotal.toLocaleString()}원</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:11.5px; color:#626262;">발주 계약금 (${settings.depositPercent || 50}%): <strong>${state.orderGrandDeposit.toLocaleString()}원</strong></div>
            <div style="font-size:10.5px; color:#626262;">입금계좌: ${settings.bankName || '국민은행'} ${settings.bankAccount || '123402-04-567890'} (${settings.bankHolder || ''})</div>
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:flex-end; font-size:11.5px; padding-top:6px;">
          <div>실측 담당자: <strong>${repName}</strong> (서명)</div>
          <div>고객 확인: <strong>${clientName}</strong> (서명 또는 날인)</div>
        </div>
      </div>
    `;

    modal.style.display = 'flex';
  }

  // 6. 기성 도어 선택 모달
  const doorModal = document.getElementById('door-modal');
  function updateSelectedDoorCard() {
    if (!state.selectedDoor) return;
    document.getElementById('cur-door-swatch').style.background = state.selectedDoor.colorHex;
    document.getElementById('cur-door-name').innerText = state.selectedDoor.name;
    document.getElementById('cur-door-meta').innerText = `${state.selectedDoor.vendor} · ${state.selectedDoor.finish} · 헤베당 ${parseInt(state.selectedDoor.sqmPrice).toLocaleString()}원`;
  }

  function renderDoorPicker(filter = '전체') {
    const grid = document.getElementById('door-picker-grid');
    grid.innerHTML = '';
    const list = filter === '전체' ? doorCatalog : doorCatalog.filter(d => d.vendor === filter);

    list.forEach(d => {
      const card = document.createElement('div');
      card.className = `door-card ${state.selectedDoor?.id === d.id ? 'selected' : ''}`;
      card.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
          <div class="swatch-box" style="width:26px; height:26px; background:${d.colorHex};"></div>
          <div style="overflow:hidden;">
            <div style="font-size:10px; color:var(--brand); font-weight:700;">${d.vendor}</div>
            <div style="font-size:12px; font-weight:700; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${d.name}</div>
          </div>
        </div>
        <div style="font-size:11px; color:var(--text-secondary); margin-bottom:4px;">${d.finish}</div>
        <div style="font-size:12px; font-weight:700; color:var(--brand-dark);">헤베당 ${parseInt(d.sqmPrice).toLocaleString()}원</div>
      `;
      card.onclick = () => {
        state.selectedDoor = d;
        state.spec.doorColor = d.colorHex;
        state.spec.doorStyle = d.style === 'shaker' ? 'shaker' : 'flat';
        syncVisualEngines();
        updateSelectedDoorCard();
        calculateQuote();
        doorModal.style.display = 'none';
      };
      grid.appendChild(card);
    });
  }

  document.getElementById('door-selected-trigger').addEventListener('click', () => {
    renderDoorPicker('전체');
    doorModal.style.display = 'flex';
  });
  document.getElementById('btn-close-door-modal').addEventListener('click', () => {
    doorModal.style.display = 'none';
  });
  document.querySelectorAll('.door-vendor-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.door-vendor-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderDoorPicker(btn.dataset.vendor);
    });
  });

  // 7. 견적 저장 & 고객 전송 모달 (모바일 접속 IP 자동 매핑 & QR코드)
  const submitModal = document.getElementById('submit-modal');
  const resultModal = document.getElementById('link-result-modal');

  function getLayoutLabel(specObj = state.spec) {
    const cat = specObj.category || 'sink';
    const catMeta = FURNITURE_CATEGORIES.find(c => c.id === cat) || FURNITURE_CATEGORIES[0];
    if (specObj.layoutType === 'u_peninsula') {
      return `ㄷ자(아일랜드식탁형) ${Number(specObj.totalWidth).toLocaleString()} × ${Number(specObj.sideLength || 1800).toLocaleString()}mm`;
    }
    if (specObj.layoutType === 'u_shape') {
      return `ㄷ자(양측코너) ${Number(specObj.totalWidth).toLocaleString()} × ${Number(specObj.sideLength || 1800).toLocaleString()}mm`;
    }
    if (specObj.layoutType === 'l_left' || specObj.layoutType === 'l_right') {
      const dir = specObj.layoutType === 'l_left' ? '좌코너' : '우코너';
      return `ㄱ자(${dir}) ${Number(specObj.totalWidth).toLocaleString()} × ${Number(specObj.sideLength || 1800).toLocaleString()}mm`;
    }
    if (cat === 'sink' || cat === 'prep_counter') {
      return `일자형 전체 폭 ${Number(specObj.totalWidth).toLocaleString()}mm`;
    }
    return `${catMeta.name} W${Number(specObj.totalWidth).toLocaleString()} × D${Number(specObj.lowerDepth || catMeta.defaultD).toLocaleString()} × H${Number(specObj.lowerHeight || catMeta.defaultH).toLocaleString()}mm`;
  }

  document.getElementById('btn-open-submit').addEventListener('click', () => {
    const thumb = engine ? engine.captureImage(1.5) : '';
    document.getElementById('submit-thumb').src = thumb;

    const count = (state.items && state.items.length) || 1;
    let specSummary = '';
    if (count > 1) {
      specSummary = `[총 ${count}개 맞춤 가구 일괄 발주] ` + state.items.map((it, idx) => `${idx + 1}. ${it.name}(${getLayoutLabel(it.spec)})`).join(' / ');
    } else {
      const cur = state.items ? (state.items[0] || state) : state;
      specSummary = `${cur.name || '주방 씽크대'} — ${getLayoutLabel(cur.spec || state.spec)}`;
    }

    document.getElementById('submit-spec-summary').innerText = specSummary;
    document.getElementById('submit-door-summary').innerText = state.selectedDoor?.name || '기성 도어';
    document.getElementById('submit-total-summary').innerText = `${state.orderGrandTotal.toLocaleString()}원 (계약금 ${state.orderGrandDeposit.toLocaleString()}원 · 총 ${count}개 품목)`;
    submitModal.style.display = 'flex';
  });

  document.getElementById('btn-close-submit').addEventListener('click', () => submitModal.style.display = 'none');

  document.getElementById('btn-confirm-save-quote').addEventListener('click', async () => {
    const name = document.getElementById('cust-name').value.trim() || '고객님';
    const phone = document.getElementById('cust-phone').value.trim();
    const address = document.getElementById('cust-address').value.trim();
    const thumb = engine ? engine.captureImage(1.5) : null;

    const btn = document.getElementById('btn-confirm-save-quote');
    btn.disabled = true;
    btn.innerText = '저장 중...';

    const hoodSel = document.getElementById('select-hood-type');
    const cookSel = document.getElementById('select-cooktop-type');
    const faucetSel = document.getElementById('select-faucet-type');
    const getSelectedText = sel => (sel && sel.options[sel.selectedIndex]) ? sel.options[sel.selectedIndex].text : '';
    const includedItems = (settings.fixedItems || [])
      .filter(item => item.enabled)
      .map(item => item.name);

    // 현재 활성 아이템 스펙 저장 동기화
    if (state.items && state.items[state.activeItemIndex]) {
      state.items[state.activeItemIndex].spec = { ...state.spec };
      state.items[state.activeItemIndex].selectedDoor = state.selectedDoor;
    }

    const payloadItems = (state.items && state.items.length > 0)
      ? state.items.map(it => ({
          id: it.id,
          name: it.name,
          category: it.category,
          spec: {
            ...it.spec,
            layoutLabel: getLayoutLabel(it.spec),
            selectedDoorName: it.selectedDoor?.name || state.selectedDoor?.name,
            selectedDoorFinish: it.selectedDoor?.finish || state.selectedDoor?.finish,
            countertopName: it.spec?.countertopLabel || settings.countertopName,
            hoodLabel: getSelectedText(hoodSel),
            cooktopLabel: getSelectedText(cookSel),
            faucetLabel: getSelectedText(faucetSel),
            includedItems
          },
          pricing: it.pricing
        }))
      : [];

    try {
      const editingId = state.editingQuoteId;
      const fieldVal = id => document.getElementById(id)?.value.trim() || '';
      const res = await fetch(editingId ? `/api/quotes/${editingId}` : '/api/quotes', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: name,
          customerPhone: phone,
          customerAddress: address,
          siteName: fieldVal('field-site-name'),
          repName: fieldVal('field-rep-name'),
          measureDate: fieldVal('field-measure-date'),
          sketch: state.sketchPlan || undefined,
          items: payloadItems,
          orderGrandTotal: state.orderGrandTotal,
          orderGrandDeposit: state.orderGrandDeposit,
          spec: {
            ...state.spec,
            layoutLabel: getLayoutLabel(),
            selectedDoorName: state.selectedDoor?.name,
            selectedDoorFinish: state.selectedDoor?.finish,
            woodBodyName: settings.woodBodyName,
            countertopName: state.spec.countertopLabel || settings.countertopName,
            hoodLabel: getSelectedText(hoodSel),
            cooktopLabel: getSelectedText(cookSel),
            faucetLabel: getSelectedText(faucetSel),
            includedItems
          },
          pricing: {
            ...state.pricing,
            totalPrice: state.orderGrandTotal,
            depositPrice: state.orderGrandDeposit,
            balancePrice: state.orderGrandBalance
          },
          capturedImage: thumb
        })
      });
      const data = await res.json();
      if (data.success) {
        submitModal.style.display = 'none';
        state.editingQuoteId = data.quote.id;
        window.woodpeckerApp.showLinked(data.quote);
        openLinkResultModal(data.quote, data.localIp, data.port);
      } else {
        alert('저장 실패: ' + data.message);
      }
    } catch (err) {
      alert('저장 오류: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.innerText = '견적 확정 및 고객 링크 생성';
    }
  });

  function openLinkResultModal(quote, localIp, port) {
    // PC에서 localhost로 열었을 때도 스마트폰 접속 가능하도록 LAN IP URL 생성!
    const hostOrigin = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? `http://${localIp}:${port}`
      : window.location.origin;

    const mobileViewerUrl = `${hostOrigin}/viewer.html?id=${quote.id}`;
    const localViewerUrl = `${window.location.origin}/viewer.html?id=${quote.id}`;

    document.getElementById('result-mobile-url').value = mobileViewerUrl;

    // QR 코드 생성 (스마트폰 카메라로 바로 스캔 테스트!)
    const qrBox = document.getElementById('result-qr-code');
    qrBox.innerHTML = '';
    if (typeof QRCode !== 'undefined') {
      new QRCode(qrBox, {
        text: mobileViewerUrl,
        width: 130,
        height: 130,
        colorDark: '#222222',
        colorLight: '#FFFFFF'
      });
    }

    // 발송될 문자 내용 미리보기
    const smsCompany = settings.companyName || 'Woodpecker';
    const smsBank = `${settings.bankName || '국민은행'} ${settings.bankAccount || '123402-04-567890'} (예금주: ${settings.bankHolder || smsCompany})`;

    let itemsText = '';
    if (quote.items && quote.items.length > 0) {
      itemsText = quote.items.map((it, idx) => `  ${idx + 1}. ${it.name} (${(it.pricing?.totalPrice || 0).toLocaleString()}원)`).join('\n');
    } else {
      itemsText = `  1. ${quote.spec.layoutLabel || getLayoutLabel(quote.spec)}`;
    }

    const grandTot = (quote.orderGrandTotal || quote.pricing.totalPrice || 0).toLocaleString();
    const grandDep = (quote.orderGrandDeposit || quote.pricing.depositPrice || 0).toLocaleString();

    const smsText =
      `[${smsCompany} 맞춤 가구 일괄 공급계약]\n` +
      `${quote.customer.name}님, 실측 3D · 2D 평면 도면 및 정식 공급계약서가 도착했습니다.\n\n` +
      `• 발주 품목 (총 ${quote.items?.length || 1}건):\n${itemsText}\n\n` +
      `• 총 계약 공급가액: ${grandTot}원\n` +
      `• 발주 계약금(${settings.depositPercent || 50}%): ${grandDep}원\n` +
      `• 입금 계좌: ${smsBank}\n` +
      (settings.companyPhone ? `• 문의/상담: ${settings.companyPhone}\n\n` : '\n') +
      `스마트폰으로 3D/평면 도면 확인 및 전자서명:\n${mobileViewerUrl}`;

    document.getElementById('sms-preview-text').innerText = smsText;

    // 버튼 동작
    document.getElementById('btn-copy-sms').onclick = () => {
      navigator.clipboard.writeText(smsText);
      showToast('문자 안내 문구와 링크가 복사되었습니다.');
    };

    const smsBtn = document.getElementById('btn-trigger-sms');
    smsBtn.href = `sms:${quote.customer.phone || ''}?body=${encodeURIComponent(smsText)}`;
    smsBtn.onclick = (e) => {
      if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        e.preventDefault();
        navigator.clipboard.writeText(smsText);
        showToast('PC에는 문자 앱이 없어 문구를 복사했습니다.');
      }
    };
    const sendBtn = document.getElementById('btn-send-sms');
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.onclick = async () => {
        const to = quote.customer.phone || '';
        if (!to) return alert('고객 휴대전화 번호를 먼저 입력하세요.');
        if (!confirm(`${quote.customer.name} (${to})님께 문자를 발송할까요?`)) return;
        sendBtn.disabled = true;
        try {
          const data = await window.woodpeckerApp.sendSms(to, smsText);
          if (data.success) showToast('문자 발송이 접수되었습니다.');
          else if (data.needConfig) alert('사업자 정보 화면에서 문자 발송 설정을 먼저 저장하세요.');
          else alert(data.message);
        } catch (err) {
          alert('발송 오류: ' + err.message);
        } finally {
          sendBtn.disabled = false;
        }
      };
    }

    document.getElementById('btn-open-customer-view').onclick = () => {
      window.open(localViewerUrl, '_blank');
    };

    resultModal.style.display = 'flex';
  }

  document.getElementById('btn-close-result').onclick = () => resultModal.style.display = 'none';

  // 8. 관리자 - 수주 및 고객 관리 테이블 로드
  function loadOrdersTable() {
    if (window.renderOrders) window.renderOrders();
  }

  // 9-1. 전체 앱 상단 / 사이드바 브랜드 헤더 업데이트
  // 앱 이름은 Woodpecker로 고정 (상호는 계약서·견적서에만 쓴다)
  function updateAppBrandHeaders() {
    const brand = 'Woodpecker';
    const mark = 'W';
    const pName = document.getElementById('portal-brand-name');
    const pMark = document.getElementById('portal-brand-mark');
    const mName = document.getElementById('mobile-brand-name');
    const mMark = document.getElementById('mobile-brand-mark');
    const htmlTitle = document.getElementById('html-page-title');

    if (pName) pName.innerText = brand;
    if (pMark) pMark.innerText = mark;
    if (mName) mName.innerText = brand;
    if (mMark) mMark.innerText = mark;
    if (htmlTitle) htmlTitle.innerText = brand;
    document.title = brand;
  }

  // 9-2. 사업자 정보 관리 폼 채우기 및 실시간 미리보기 연동
  function populateCompanyForm() {
    if (!settings) return;
    const nameEl = document.getElementById('biz-company-name');
    const ownerEl = document.getElementById('biz-company-owner');
    const biznoEl = document.getElementById('biz-company-bizno');
    const phoneEl = document.getElementById('biz-company-phone');
    const addrEl = document.getElementById('biz-company-address');
    const bankEl = document.getElementById('biz-bank-name');
    const acctEl = document.getElementById('biz-bank-account');
    const holderEl = document.getElementById('biz-bank-holder');
    const sealTopEl = document.getElementById('biz-seal-top');
    const sealBotEl = document.getElementById('biz-seal-bot');

    if (nameEl) nameEl.value = settings.companyName || 'Woodpecker';
    if (ownerEl) ownerEl.value = settings.companyOwner || '';
    if (biznoEl) biznoEl.value = settings.companyBizNo || '';
    if (phoneEl) phoneEl.value = settings.companyPhone || '';
    if (addrEl) addrEl.value = settings.companyAddress || '';
    if (bankEl) bankEl.value = settings.bankName || '';
    if (acctEl) acctEl.value = settings.bankAccount || '';
    if (holderEl) holderEl.value = settings.bankHolder || '';
    if (sealTopEl) sealTopEl.value = settings.sealTextTop || '우드';
    if (sealBotEl) sealBotEl.value = settings.sealTextBot || '팩커';

    updateCompanyLivePreview();
  }

  function updateCompanyLivePreview() {
    const name = (document.getElementById('biz-company-name')?.value || settings.companyName || 'Woodpecker').trim();
    const owner = (document.getElementById('biz-company-owner')?.value || settings.companyOwner || '대표 홍길동').trim();
    const bizno = (document.getElementById('biz-company-bizno')?.value || settings.companyBizNo || '123-45-67890').trim();
    const phone = (document.getElementById('biz-company-phone')?.value || settings.companyPhone || '010-0000-0000').trim();
    const addr = (document.getElementById('biz-company-address')?.value || settings.companyAddress || '경기도 남양주시 가구공단로 123').trim();
    const bank = (document.getElementById('biz-bank-name')?.value || settings.bankName || '국민은행').trim();
    const acct = (document.getElementById('biz-bank-account')?.value || settings.bankAccount || '123402-04-567890').trim();
    const holder = (document.getElementById('biz-bank-holder')?.value || settings.bankHolder || '').trim();
    const sealTop = (document.getElementById('biz-seal-top')?.value || settings.sealTextTop || '우드').trim();
    const sealBot = (document.getElementById('biz-seal-bot')?.value || settings.sealTextBot || '팩커').trim();

    // 계약서 공급자 날인 박스 미리보기
    const pvName = document.getElementById('pv-biz-name');
    const pvOwner = document.getElementById('pv-biz-owner');
    const pvNo = document.getElementById('pv-biz-no');
    const pvAddr = document.getElementById('pv-biz-addr');
    const pvBank = document.getElementById('pv-biz-bank');

    if (pvName) pvName.innerText = name;
    if (pvOwner) pvOwner.innerText = owner;
    if (pvNo) pvNo.innerText = bizno;
    if (pvAddr) pvAddr.innerText = addr;
    if (pvBank) pvBank.innerText = `${bank} ${acct} (${holder})`;

    // 문자(SMS) 미리보기
    const smsHeader = document.getElementById('pv-sms-header');
    const smsBank = document.getElementById('pv-sms-bank');
    const smsPhone = document.getElementById('pv-sms-phone');
    if (smsHeader) smsHeader.innerText = `[${name}] 맞춤 씽크대 공급계약`;
    if (smsBank) smsBank.innerText = `${bank} ${acct} (${holder})`;
    if (smsPhone) smsPhone.innerText = phone;

    // 직인 도장 미리보기
    const sTop = document.getElementById('biz-seal-preview-top');
    const sBot = document.getElementById('biz-seal-preview-bot');
    if (sTop) sTop.textContent = sealTop;
    if (sBot) sBot.textContent = sealBot;
  }

  // 실시간 입력 이벤트 리스너 등록
  [
    'biz-company-name', 'biz-company-owner', 'biz-company-bizno', 'biz-company-phone',
    'biz-company-address', 'biz-bank-name', 'biz-bank-account', 'biz-bank-holder',
    'biz-seal-top', 'biz-seal-bot'
  ].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', updateCompanyLivePreview);
    }
  });

  // 사업자 정보 저장 버튼
  const btnSaveBiz = document.getElementById('btn-save-biz-info');
  if (btnSaveBiz) {
    btnSaveBiz.addEventListener('click', async () => {
      // 사업자 정보 칸만 보냄 (다른 화면의 단가 값을 옛 값으로 덮어쓰지 않도록)
      const updated = {
        companyName: document.getElementById('biz-company-name').value.trim() || 'Woodpecker',
        companyOwner: document.getElementById('biz-company-owner').value.trim(),
        companyBizNo: document.getElementById('biz-company-bizno').value.trim(),
        companyPhone: document.getElementById('biz-company-phone').value.trim(),
        companyAddress: document.getElementById('biz-company-address').value.trim(),
        bankName: document.getElementById('biz-bank-name').value.trim(),
        bankAccount: document.getElementById('biz-bank-account').value.trim(),
        bankHolder: document.getElementById('biz-bank-holder').value.trim(),
        sealTextTop: document.getElementById('biz-seal-top').value.trim() || '우드',
        sealTextBot: document.getElementById('biz-seal-bot').value.trim() || '팩커'
      };

      try {
        const res = await fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated)
        });
        const data = await res.json();
        if (data.success) {
          settings = data.settings;
          updateAppBrandHeaders(settings.companyName);
          updateCompanyLivePreview();
          calculateQuote();
          showToast('저장했습니다.');
        }
      } catch (err) {
        alert('사업자 정보 저장 실패: ' + err.message);
      }
    });
  }

  // 9-3. 관리자 - 고정 단가표 및 마진 설정 관리
  function populateSettingsForm() {
    if (!settings) return;
    document.getElementById('set-wood-name').value = settings.woodBodyName || '';
    document.getElementById('set-wood-price').value = settings.woodBodyPerMeter || 230000;
    document.getElementById('set-top-name').value = settings.countertopName || '';
    document.getElementById('set-top-price').value = settings.countertopPerMeter || 180000;
    document.getElementById('set-top-hole').value = settings.countertopHoleCut || 60000;
    document.getElementById('set-install-base').value = settings.installBase || 250000;
    document.getElementById('set-install-meter').value = settings.installPerMeter || 40000;
    document.getElementById('set-margin').value = settings.marginPercent || 25;
    document.getElementById('set-deposit').value = settings.depositPercent || 50;

    renderFixedItemsEditor();
  }

  function renderFixedItemsEditor() {
    const container = document.getElementById('fixed-items-editor-list');
    container.innerHTML = '';

    (settings.fixedItems || []).forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'fixed-item-row';
      row.innerHTML = `
        <input type="checkbox" class="f-enabled" ${item.enabled ? 'checked' : ''} title="기본 포함 여부">
        <input type="text" class="input-control f-name" value="${item.name}" placeholder="항목명">
        <input type="number" class="input-control f-price" value="${item.price}" placeholder="금액">
        <button class="btn-outline btn-sm f-del" style="color:#B91C1C;">삭제</button>
      `;

      row.querySelector('.f-enabled').onchange = e => settings.fixedItems[idx].enabled = e.target.checked;
      row.querySelector('.f-name').onchange = e => settings.fixedItems[idx].name = e.target.value;
      row.querySelector('.f-price').onchange = e => settings.fixedItems[idx].price = parseInt(e.target.value) || 0;
      row.querySelector('.f-del').onclick = () => {
        settings.fixedItems.splice(idx, 1);
        renderFixedItemsEditor();
      };

      container.appendChild(row);
    });
  }

  // 고정 부자재 항목 추가 버튼
  document.getElementById('btn-add-fixed-item').addEventListener('click', () => {
    if (!settings.fixedItems) settings.fixedItems = [];
    settings.fixedItems.push({
      id: 'item-' + Date.now().toString(36),
      name: '신규 고정 부자재 / 옵션',
      price: 50000,
      enabled: true
    });
    renderFixedItemsEditor();
  });

  // 설정 전체 저장 버튼
  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    // 단가 칸과 부자재 목록만 보냄 (사업자 정보를 옛 값으로 덮어쓰지 않도록)
    const updated = {
      fixedItems: settings.fixedItems,
      woodBodyName: document.getElementById('set-wood-name').value.trim(),
      woodBodyPerMeter: parseInt(document.getElementById('set-wood-price').value) || 230000,
      countertopName: document.getElementById('set-top-name').value.trim(),
      countertopPerMeter: parseInt(document.getElementById('set-top-price').value) || 180000,
      countertopHoleCut: parseInt(document.getElementById('set-top-hole').value) || 60000,
      installBase: parseInt(document.getElementById('set-install-base').value) || 250000,
      installPerMeter: parseInt(document.getElementById('set-install-meter').value) || 40000,
      marginPercent: parseFloat(document.getElementById('set-margin').value) || 25,
      depositPercent: parseFloat(document.getElementById('set-deposit').value) || 50
    };

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated)
      });
      const data = await res.json();
      if (data.success) {
        settings = data.settings;
        calculateQuote();
        showToast('저장했습니다.');
      }
    } catch (err) {
      alert('저장 실패: ' + err.message);
    }
  });

  // 10. 관리자 - 기성 도어 카탈로그 관리 (웹에서 단가 수정 & 신규 등록)
  function renderDoorAdminTable() {
    const tbody = document.getElementById('doors-admin-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    doorCatalog.forEach(d => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${d.vendor}</strong></td>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="display:inline-block; width:18px; height:18px; border-radius:4px; background:${d.colorHex}; border:1px solid var(--border-strong);"></span>
            <span style="font-weight:600;">${d.name}</span>
          </div>
        </td>
        <td style="font-size:12px; color:var(--text-secondary);">${d.finish}</td>
        <td>
          <input type="number" class="input-control door-price-inp" value="${d.sqmPrice}" style="width:110px;">
        </td>
        <td>
          <div style="display:flex; gap:6px;">
            <button class="btn-primary btn-sm btn-save-door-price" style="width:auto;">수정저장</button>
            <button class="btn-outline btn-sm btn-del-door" style="color:#B91C1C;">삭제</button>
          </div>
        </td>
      `;

      tr.querySelector('.btn-save-door-price').onclick = async () => {
        const newPrice = parseInt(tr.querySelector('.door-price-inp').value) || d.sqmPrice;
        const res = await fetch('/api/doors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...d, sqmPrice: newPrice })
        });
        const data = await res.json();
        if (data.success) {
          doorCatalog = data.doors;
          if (state.selectedDoor?.id === d.id) {
            state.selectedDoor.sqmPrice = newPrice;
            updateSelectedDoorCard();
            calculateQuote();
          }
          showToast(`[${d.name}] 단가가 저장되었습니다.`);
        }
      };

      tr.querySelector('.btn-del-door').onclick = async () => {
        if (confirm(`[${d.name}] 도어 모델을 삭제하시겠습니까?`)) {
          const res = await fetch(`/api/doors/${d.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (data.success) {
            doorCatalog = data.doors;
            renderDoorAdminTable();
          }
        }
      };

      tbody.appendChild(tr);
    });
  }

  // 신규 기성 도어 등록
  document.getElementById('btn-add-new-door').addEventListener('click', async () => {
    const vendor = document.getElementById('new-door-vendor').value;
    const style = document.getElementById('new-door-style').value;
    const name = document.getElementById('new-door-name').value.trim();
    const finish = document.getElementById('new-door-finish').value.trim();
    const colorHex = document.getElementById('new-door-color').value;
    const sqmPrice = parseInt(document.getElementById('new-door-price').value) || 45000;

    if (!name) {
      alert('도어 모델명을 입력해 주세요.');
      return;
    }

    const res = await fetch('/api/doors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vendor, style, name, finish, colorHex, sqmPrice })
    });
    const data = await res.json();
    if (data.success) {
      doorCatalog = data.doors;
      document.getElementById('new-door-name').value = '';
      renderDoorAdminTable();
      showToast('도어를 등록했습니다.');
    }
  });

  // 초기 구동
  loadInitialData();
});
