/**
 * viewer.js - 소비자 전용 3D 도면 뷰어 & 정식 공급계약서(전자서명 포함)
 */

document.addEventListener('DOMContentLoaded', async () => {
  const urlParams = new URLSearchParams(window.location.search);
  const quoteId = window.__QID || urlParams.get('id');

  if (!quoteId) {
    document.body.classList.remove('vw-loading');
    alert('유효하지 않은 계약서 링크입니다.');
    return;
  }

  let quoteData = null;
  let settingsData = null;

  try {
    const res = await fetch(`/api/quotes/${quoteId}`);
    const data = await res.json();
    if (!data.success) {
      document.body.classList.remove('vw-loading');
      alert('계약서 정보를 찾을 수 없습니다.');
      return;
    }
    quoteData = data.quote;
    settingsData = data.settings || {};
    renderContract(quoteData, settingsData);
    await applyContractDoc(quoteData);
  } catch (err) {
    document.body.classList.remove('vw-loading');
    alert('계약서 로딩 오류: ' + err.message);
    return;
  }
  document.body.classList.remove('vw-loading');

  // 서명은 됐는데 서명본 PDF가 아직 없으면(앞서 실패 등) 지금 만들어 올림
  if (quoteData.signatureImage && !quoteData.signedPdfAt) setTimeout(() => saveSignedPdf(), 2500);

  // ---------- 확정 계약서 원본(쪽 이미지)이 붙어 있으면: 앱 기본 양식 대신 그 계약서를 그대로 보여 줌 ----------
  async function applyContractDoc(q) {
    const meta = q && q.contractDoc;
    if (!meta || !meta.pageCount) return;
    const box = document.getElementById('contract-doc-pages');
    if (!box || box.dataset.loaded) return;
    const res = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}/contract-doc`);
    const data = await res.json();
    const pages = (data && data.pages) || [];
    if (!pages.length) return;
    box.innerHTML = pages.map((src, i) =>
      `<img src="${src}" alt="계약서 ${i + 1}쪽" style="display:block;width:100%;height:auto;border:1px solid #e5e5e5;margin:0 0 12px;">`).join('');
    await Promise.all(Array.from(box.querySelectorAll('img')).map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
    box.style.display = '';
    box.dataset.loaded = '1';
    const tpl = document.getElementById('doc-template-body');
    if (tpl) tpl.style.display = 'none';
    const card3d = document.getElementById('viewer-3d-card');
    if (card3d) card3d.style.display = 'none';
    setText('doc-sign-title', '계약 체결 확인 및 당사자 날인');
    setText('doc-sign-lead', `'갑'과 '을'은 위 계약서(총 ${pages.length}쪽)의 내용과 도면을 충분히 설명받고 동의하였음을 증명하기 위하여 아래와 같이 서명·날인한다.`);
    setText('sign-agree-text', `위 계약서(총 ${pages.length}쪽)의 계약 조건·금액·도면을 모두 확인하였으며, 이에 동의하여 전자서명을 완료합니다.`);
  }

  // ---------- 서명본 PDF (서명 이미지·서명 일시·고객 이름·연락처가 들어간 계약서 화면 그대로) ----------
  function loadHtml2canvas() {
    if (window.html2canvas) return Promise.resolve();
    return new Promise((ok, no) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
      sc.onload = ok; sc.onerror = () => no(new Error('PDF 도구를 불러오지 못했습니다.'));
      document.head.appendChild(sc);
    });
  }
  function pdfFromPages(pages) {
    const enc = new TextEncoder();
    const parts = []; const offsets = []; let len = 0;
    const push = c => { const b = typeof c === 'string' ? enc.encode(c) : c; parts.push(b); len += b.length; };
    const pageW = 595.28;
    const n = pages.length;
    // 객체 번호: 1 카탈로그, 2 페이지 목록, 페이지마다 3개(페이지·이미지·내용)
    const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const obj = (num, body) => { offsets[num] = len; push(`${num} 0 obj\n`); body(); push('\nendobj\n'); };
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
    pages.forEach((pg, i) => {
      const base = 3 + i * 3;
      const pageH = pageW * pg.h / pg.w;
      const bin = atob(pg.jpg.split(',')[1]);
      const img = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) img[k] = bin.charCodeAt(k);
      const content = `q ${pageW.toFixed(2)} 0 0 ${pageH.toFixed(2)} 0 0 cm /Im${i} Do Q`;
      obj(base, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im${i} ${base + 1} 0 R >> >> /Contents ${base + 2} 0 R >>`));
      obj(base + 1, () => { push(`<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`); push(img); push('\nendstream'); });
      obj(base + 2, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    });
    const total = 3 + n * 3;
    const xref = len;
    let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) table += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    push(table + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  async function saveSignedPdf() {
    try {
      await loadHtml2canvas();
      const paper = document.querySelector('.contract-paper');
      const full = await window.html2canvas(paper, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, windowWidth: Math.max(paper.scrollWidth, 800) });
      // A4 비율로 잘라 여러 쪽으로
      const pageHpx = Math.round(full.width * 842 / 595.28);
      const pages = [];
      for (let y = 0; y < full.height; y += pageHpx) {
        const h = Math.min(pageHpx, full.height - y);
        const c = document.createElement('canvas');
        c.width = full.width; c.height = pageHpx;
        const cx = c.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
        cx.drawImage(full, 0, y, full.width, h, 0, 0, full.width, h);
        pages.push({ jpg: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height });
      }
      const blob = pdfFromPages(pages);
      const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      const res = await fetch(`/api/quotes/${quoteId}/signed-pdf`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pdf: dataUrl }) });
      const j = await res.json();
      if (!j.success) throw new Error(j.message || 'PDF 저장 실패');
      return true;
    } catch (e) {
      console.warn('서명본 PDF 저장 실패:', e.message);
      return false;
    }
  }

  // 인쇄 / PDF 저장 버튼
  const printFn = () => window.print();
  const printBtnTop = document.getElementById('btn-print-contract');
  const printBtnSigned = document.getElementById('btn-print-signed');
  if (printBtnTop) printBtnTop.addEventListener('click', printFn);
  if (printBtnSigned) printBtnSigned.addEventListener('click', printFn);

  // 3D 뷰어 + 2D 치수 평면도 초기화 (구버전 견적 필드 호환 fallback 적용)
  function normalizeItemSpec(spec = {}) {
    const totalW = spec.totalWidth || spec.width || 2700;
    const sinkW = spec.sinkBayWidth || Math.round(totalW * 0.37);
    const cookW = spec.cooktopBayWidth || Math.round(totalW * 0.33);
    const prepW = spec.prepBayWidth || (totalW - sinkW - cookW);

    return {
      ...spec, // 품목 고유 값(깊이·세탁기 자리·칸 나누기 등)은 그대로 쓰고 아래 기본값만 채움
      category: spec.category || 'sink',
      layoutType: spec.layoutType || 'straight',
      sideLength: spec.sideLength || 1800,
      wingHasUpper: Boolean(spec.wingHasUpper),
      totalWidth: totalW,
      ceilingHeight: spec.ceilingHeight || 2350,
      lowerHeight: spec.lowerHeight || 860,
      lowerDepth: spec.lowerDepth || 600,
      sinkBayWidth: sinkW,
      prepBayWidth: prepW,
      cooktopBayWidth: cookW,
      upperHeight: spec.upperHeight || 700,
      upperDepth: spec.upperDepth || 350,
      midwayHeight: spec.midwayHeight || 650,
      hasUpperCabinets: spec.hasUpperCabinets !== false,
      doorColor: spec.doorColor || '#fcfcfc',
      doorStyle: spec.doorStyle || 'flat',
      countertopType: spec.countertopType || 'white_marble',
      handleType: spec.handleType || 'j_channel',
      handleColor: spec.handleColor || 'matte_black',
      wallDesign: spec.wallDesign || 'warm_greige',
      tileDesign: spec.tileDesign || 'white_subway',
      floorDesign: spec.floorDesign || 'natural_oak',
      underlightTemp: spec.underlightTemp || 'warm',
      hoodType: spec.hoodType || 'hidden',
      cooktopType: spec.cooktopType || 'black_ind',
      faucetType: spec.faucetType || 'gooseneck',
      showDimensions: true,
      isViewerMode: true,
      wardrobeDepth: spec.wardrobeDepth || 650,
      islandDepth: spec.islandDepth || 850
    };
  }

  // 발주서(산출표) 치수로 만든 계약: 모양·가로·날개로 도면을 그림
  function specFromFormula(f) {
    if (!f || !f.sinkMainW) return null;
    const wing = f.sinkShape === 'U' ? Math.max(f.sinkSubW || 0, f.sinkSub2W || 0) : (f.sinkSubW || 0);
    return {
      category: 'sink',
      layoutType: f.sinkShape === 'U' ? 'u_shape' : (f.sinkShape === 'L' ? 'l_left' : 'straight'),
      totalWidth: Number(f.sinkMainW),
      sideLength: wing ? Math.max(1000, Number(wing)) : 1800,
      hasUpperCabinets: f.hasUpper !== false,
      hoodType: f.hiddenHood ? 'hidden' : 'chimney',
      doorColor: f.doorColor || undefined,
      doorStyle: f.doorStyle === 'shaker' ? 'shaker' : 'flat'
    };
  }
  const hasSpec = quoteData.spec && Object.keys(quoteData.spec).length > 0;
  const poSpec = !hasSpec && specFromFormula((quoteData.rough && quoteData.rough.formula) || (quoteData.po && quoteData.po.formula));
  const itemsList = (Array.isArray(quoteData.items) && quoteData.items.length > 0)
    ? quoteData.items
    : [{ name: '주방 씽크대', category: (poSpec || quoteData.spec || {}).category || 'sink', spec: poSpec || quoteData.spec, pricing: quoteData.pricing }];

  let currentActiveItemIdx = 0;
  let normalizedSpec = normalizeItemSpec(itemsList[0].spec);

  const canvasContainer = document.getElementById('viewer-canvas');
  const planContainer = document.getElementById('viewer-plan2d');
  const engine = new Furniture3DEngine(canvasContainer, normalizedSpec);
  const plan2d = (planContainer && typeof KitchenPlan2DEngine !== 'undefined')
    ? new KitchenPlan2DEngine(planContainer, normalizedSpec, { isViewerMode: true })
    : null;

  // 뷰어 툴바 모바일 터치 슬라이드 & 마우스 휠 가로 스크롤 최적화
  const viewerToolbar = canvasContainer ? canvasContainer.querySelector('.viewer-toolbar') : null;
  if (viewerToolbar) {
    ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove'].forEach(ev => {
      viewerToolbar.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    });
    viewerToolbar.addEventListener('wheel', e => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        viewerToolbar.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  // 다중 품목 전환 탭 바 렌더링 (2개 이상 발주 시 활성화)
  const itemsBar = document.getElementById('viewer-items-bar');
  const vHouseCamBtnIds = ['btn-vcam-house', 'btn-vcam-kitchen', 'btn-vcam-bedroom', 'btn-vcam-living'];

  function switchViewerMode(mode) {
    document.querySelectorAll('[data-viewer-mode]').forEach(b => b.classList.toggle('active', b.dataset.viewerMode === mode));
    const stdCamBtns = document.querySelectorAll('.viewer-toolbar [data-cam="iso"], .viewer-toolbar [data-cam="cad_iso"], .viewer-toolbar [data-cam="front"], .viewer-toolbar [data-cam="top"]');

    if (mode === '2d') {
      canvasContainer.style.display = 'none';
      if (planContainer) planContainer.style.display = 'block';
      if (plan2d) plan2d.updateSpec(normalizedSpec);
    } else if (mode === 'full_house') {
      if (planContainer) planContainer.style.display = 'none';
      canvasContainer.style.display = 'block';
      if (engine) {
        engine.resize();
        engine.setFullHouseMode(itemsList, true);
      }
      vHouseCamBtnIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'inline-flex';
      });
      stdCamBtns.forEach(b => b.style.display = 'none');
    } else {
      if (planContainer) planContainer.style.display = 'none';
      canvasContainer.style.display = 'block';
      if (engine) {
        engine.resize();
        engine.setFullHouseMode(itemsList, false);
        engine.updateSpec(normalizedSpec);
      }
      vHouseCamBtnIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
      stdCamBtns.forEach(b => b.style.display = 'inline-flex');
    }
  }

  if (itemsBar && itemsList.length > 1) {
    itemsBar.style.display = 'flex';
    itemsBar.innerHTML = '';

    // 0. 집안 전체 3D 쇼룸 바로가기 탭
    const houseBtn = document.createElement('button');
    houseBtn.type = 'button';
    houseBtn.className = 'view-mode-btn';
    houseBtn.style.cssText = 'padding:6px 14px; font-size:12px; font-weight:800; white-space:nowrap; border-radius:20px; color:var(--brand-dark); background:#F4F4F5; border:1px solid var(--brand);';
    houseBtn.innerHTML = `집안 전체 3D 쇼룸`;
    houseBtn.addEventListener('click', () => {
      itemsBar.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      houseBtn.classList.add('active');
      switchViewerMode('full_house');
    });
    // 집안 전체 3D 쇼룸은 사용하지 않음

    itemsList.forEach((it, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `view-mode-btn ${idx === 0 ? 'active' : ''}`;
      btn.style.cssText = 'padding:6px 14px; font-size:12px; font-weight:700; white-space:nowrap; border-radius:20px;';
      btn.innerHTML = `${idx + 1}. ${it.name}`;

      btn.addEventListener('click', () => {
        currentActiveItemIdx = idx;
        itemsBar.querySelectorAll('button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        normalizedSpec = normalizeItemSpec(it.spec);
        switchViewerMode('3d');
        if (engine) engine.updateSpec(normalizedSpec);
        if (plan2d) plan2d.updateSpec(normalizedSpec);
      });

      itemsBar.appendChild(btn);
    });
  }

  // 3D 모델뷰 <-> 집안 전체 3D <-> 2D 치수 평면도 전환
  document.querySelectorAll('[data-viewer-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.viewerMode;
      switchViewerMode(mode);
    });
  });

  // 카메라 뷰 프리셋 (투시도 / 정면 / 항공)
  document.querySelectorAll('[data-cam]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('active', b === btn));
      engine.setCameraPreset(btn.dataset.cam);
    });
  });

  // 뷰어 툴바
  const doorBtn = document.getElementById('btn-door-toggle');
  doorBtn.addEventListener('click', () => {
    const isOpen = engine.toggleDoors();
    doorBtn.classList.toggle('active', isOpen);
    doorBtn.querySelector('span').innerText = isOpen ? '도어 닫기' : '도어 열기';
  });

  const dimBtn = document.getElementById('btn-dim-toggle');
  dimBtn.addEventListener('click', () => {
    const isShow = engine.toggleDimensions();
    dimBtn.classList.toggle('active', isShow);
  });

  const cadBtn = document.getElementById('btn-cad-toggle');
  if (cadBtn) {
    cadBtn.addEventListener('click', () => {
      if (!engine) return;
      const isShow = engine.toggleCadEdges();
      cadBtn.classList.toggle('active', isShow);
    });
  }

  const calloutBtn = document.getElementById('btn-callout-toggle');
  if (calloutBtn) {
    calloutBtn.addEventListener('click', () => {
      if (!engine) return;
      const isShow = engine.toggleCallouts();
      calloutBtn.classList.toggle('active', isShow);
    });
  }

  // 모바일 전자서명 패드 (미서명 시 활성화)
  const signCanvas = document.getElementById('sign-pad');
  const ctx = signCanvas.getContext('2d');
  let isDrawing = false;
  let hasSigned = false;

  function resizeCanvas() {
    const rect = signCanvas.getBoundingClientRect();
    if (rect.width === 0) return;
    signCanvas.width = rect.width * 2;
    signCanvas.height = rect.height * 2;
    ctx.scale(2, 2);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#222222';
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  function getPos(e) {
    const rect = signCanvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function start(e) {
    isDrawing = true;
    hasSigned = true;
    const p = getPos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }
  function move(e) {
    if (!isDrawing) return;
    e.preventDefault();
    const p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  function end() { isDrawing = false; }

  signCanvas.addEventListener('mousedown', start);
  signCanvas.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);

  signCanvas.addEventListener('touchstart', start, { passive: false });
  signCanvas.addEventListener('touchmove', move, { passive: false });
  window.addEventListener('touchend', end);

  document.getElementById('btn-clear-sign').onclick = () => {
    ctx.clearRect(0, 0, signCanvas.width, signCanvas.height);
    hasSigned = false;
  };

  document.getElementById('btn-submit-sign').onclick = async () => {
    if (!hasSigned) {
      alert('서명란에 먼저 서명(날인)을 진행해 주세요.');
      return;
    }

    const sigData = signCanvas.toDataURL('image/png');
    const btn = document.getElementById('btn-submit-sign');
    btn.innerText = '계약서 날인 처리 중...';
    btn.disabled = true;

    try {
      const res = await fetch(`/api/quotes/${quoteId}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signature: sigData })
      });
      const result = await res.json();
      if (!result.success) throw new Error(result.message || '서명 저장 실패');
      btn.innerText = '서명본 PDF 만드는 중...';
      const again = await (await fetch(`/api/quotes/${quoteId}`)).json();
      quoteData = again.quote; settingsData = again.settings || {};
      renderContract(quoteData, settingsData);
      await saveSignedPdf();
      alert('공급계약서 전자서명이 완료되었습니다. 안내 계좌로 계약금을 입금해 주시면 원목 재단 및 제작 일정이 확정됩니다.');
      location.reload();
    } catch (err) {
      alert('오류: ' + err.message);
      btn.disabled = false;
      btn.innerText = '공급계약서 전자서명 및 주문 확정하기';
    }
  };

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatKoreanDate(isoStr) {
    const d = isoStr ? new Date(isoStr) : new Date();
    if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString('ko-KR');
    return `${d.getFullYear()}년 ${String(d.getMonth() + 1).padStart(2, '0')}월 ${String(d.getDate()).padStart(2, '0')}일`;
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  }

  function renderContract(q, settings) {
    const s = q.spec || {};
    const cust = q.customer || {};
    const tW = s.totalWidth || s.width || 2700;
    const sW = s.sinkBayWidth || Math.round(tW * 0.37);
    const cW = s.cooktopBayWidth || Math.round(tW * 0.33);
    const pW = s.prepBayWidth || (tW - sW - cW);
    const upperDesc = s.hasUpperCabinets === false ? '상부장 제외(하부장 단독)' : `상부장 포함 (H ${s.upperHeight || 700}mm)`;

    const hoodMap = { hidden: '빌트인 히든후드', chimney: 'T자 침니후드' };
    const cookMap = { black_ind: '블랙 3구 인덕션', white_ind: '화이트 인덕션', gas_3: '3구 가스레인지' };
    const faucetMap = { gooseneck: '거위목 수전', square_l: '모던 직각 L형 수전' };

    const hoodName = s.hoodLabel || hoodMap[s.hoodType] || '빌트인 히든후드';
    const cookName = s.cooktopLabel || cookMap[s.cooktopType] || '블랙 3구 인덕션';
    const faucetName = s.faucetLabel || faucetMap[s.faucetType] || '거위목 수전';

    const woodName = s.woodBodyName || settings.woodBodyName || '친환경 E0 자작합판 18T 원목 몸통';
    const doorName = s.selectedDoorName || '기성 18T MDF 도어';
    const topName = s.countertopName || settings.countertopName || '인조대리석 상판';

    const includedList = Array.isArray(s.includedItems) && s.includedItems.length > 0
      ? s.includedItems
      : (settings.fixedItems || []).filter(i => i.enabled).map(i => i.name);

    const supName = settings.companyName || 'Woodpecker';
    const supOwner = settings.companyOwner || '대표 홍길동';
    const supPhone = settings.companyPhone || '010-0000-0000';
    const supBizNo = settings.companyBizNo || '123-45-67890';
    const supAddr = settings.companyAddress || '경기도 남양주시 가구공단로 123';
    const sealTop = settings.sealTextTop || (supName.length >= 3 ? supName.substring(0, 3) : supName);
    const sealBot = settings.sealTextBot || '팩커';

    // 상단 헤더 & 문서 기본정보
    setText('view-company-name', supName);
    setText('view-cust-name', cust.name || '고객');
    setText('view-brand-mark', supName.charAt(0));
    document.title = `${supName} — 맞춤 가구 제작 및 시공 공급계약서`;
    setText('doc-quote-id', q.id);
    setText('doc-created-date', formatKoreanDate(q.createdAt));
    setText('doc-sign-date', formatKoreanDate(q.signedAt || q.createdAt));

    // 당사자 표 & 하단 날인 박스
    setText('doc-cust-name', cust.name || '고객님');
    setText('doc-cust-phone', cust.phone || '미기재');
    setText('doc-cust-address', cust.address || '현장 실측지 기준');
    setText('doc-sup-name', supName);
    setText('doc-sup-owner', supOwner);
    setText('doc-sup-phone', supPhone);
    setText('doc-sup-bizno', supBizNo);
    setText('doc-sup-address', supAddr);

    setText('sign-box-cust-name', cust.name || '고객님');
    setText('sign-box-cust-phone', cust.phone || '-');
    setText('sign-box-cust-addr', cust.address || '현장 실측지 기준');
    setText('sign-box-sup-name', supName);
    setText('sign-box-sup-bizno', supBizNo);
    setText('sign-box-sup-addr', supAddr);
    setText('sign-box-sup-owner', supOwner);

    setText('seal-text-top', sealTop);
    setText('seal-text-bot', sealBot);

    // 2. 공급 품목 명세표 (단일 품목 또는 다중 맞춤 품목 일괄 명세 자동 반영)
    const hasMultipleItems = Array.isArray(q.items) && q.items.length > 1;
    let rows = [];

    if (hasMultipleItems) {
      rows = q.items.map((it, idx) => {
        const itemSpec = it.spec || {};
        const cat = it.category || 'sink';
        const doorStr = itemSpec.selectedDoorName || s.selectedDoorName || '기성 도어';
        const topStr = (cat === 'sink' || cat === 'prep_counter' || cat === 'island' || cat === 'base_corner')
          ? ` · 상판: ${itemSpec.countertopName || topName}`
          : '';
        const layoutText = itemSpec.layoutLabel || `W${Number(itemSpec.totalWidth || 2700).toLocaleString()}mm`;
        const itemPrice = it.pricing?.totalPrice ? `${Number(it.pricing.totalPrice).toLocaleString()}원` : '별도산출';

        return {
          item: `[제${idx + 1}품목] ${it.name}`,
          detail: `친환경 원목 맞춤 가구 · ${layoutText} · 도어: ${doorStr}${topStr}`,
          basis: `1식 (${itemPrice})`
        };
      });

      // 공통 하드웨어 및 책임 시공 안내
      rows.push({
        item: '공통 하드웨어 및 현장 시공',
        detail: includedList.length > 0 ? `${includedList.join(', ')} 및 전 품목 전문 시공팀 일괄 직영 시공` : '전 품목 고급 댐핑 하드웨어 및 전문 직영 시공',
        basis: '일괄 포함'
      });
    } else {
      const layoutNote = (s.layoutType === 'u_shape')
        ? `ㄷ자형 (양측코너) ${tW.toLocaleString()} × ${(s.sideLength || 1800).toLocaleString()}mm`
        : ((s.layoutType === 'l_left' || s.layoutType === 'l_right')
          ? `ㄱ자형 (${s.layoutType === 'l_left' ? '좌코너' : '우코너'}) ${tW.toLocaleString()} × ${(s.sideLength || 1800).toLocaleString()}mm`
          : `일자형 전체 폭 ${tW.toLocaleString()}mm`);

      const sfMap = {
        square_gooseneck: '백조 Grand 사각 싱크볼 + 프리미엄 거위목 수전 세트',
        round_standard: '기본 라운드 점보 싱크볼 + 일반 입수전 세트',
        emboss_waterfall: '최고급 엠보 방음 사각볼 + 폭포수 멀티 거위목 수전 세트',
        none: '싱크볼 / 수전 제외 (고객 직접 준비)'
      };
      const hwMap = {
        damper_3ball: '문앤문 110° 댐핑 경첩 + 3단 볼베어링 레일 조합 (충격방지 댐퍼 일체)',
        standard_2ball: '일반 스프링 경첩 + 2단 볼레일 기본형',
        hafele_under: '독일 헤펠레(Häfele) 댐핑 경첩 + 언더 댐퍼레일 세트',
        blum_tandem: '오스트리아 블룸(Blum) 댐퍼 경첩 + 무소음 탠덤 언더레일 세트'
      };

      const sinkFaucetDetail = sfMap[s.sinkFaucetCombo] || `${faucetName} · 사각 싱크볼 구성`;
      const hardwareDetail = hwMap[s.hardwareCombo] || '문앤문 110° 댐핑 경첩 + 3단 볼베어링 레일 조합';
      const isCornerLayout = (s.layoutType === 'l_left' || s.layoutType === 'l_right' || s.layoutType === 'u_shape');

      rows = [
        {
          item: '맞춤 가구 몸통 (원목)',
          detail: `${woodName} · ${layoutNote} (개수대 ${sW.toLocaleString()} / 조리대 ${pW.toLocaleString()} / 가열대 ${cW.toLocaleString()}mm · ${upperDesc})`,
          basis: '1식 (직영제작)'
        },
        {
          item: '도어 외주 사양',
          detail: `${doorName}${s.selectedDoorFinish ? ` (${s.selectedDoorFinish})` : ''}`,
          basis: '기성 도어'
        },
        {
          item: '상판 제작 및 가공',
          detail: `${topName} (개수대 · 쿡탑 타공 및 접합 가공 포함)`,
          basis: '1식'
        },
        {
          item: '싱크볼 & 수전 세트',
          detail: sinkFaucetDetail,
          basis: '지정 사양'
        },
        {
          item: '주방 빌트인 가전',
          detail: `${hoodName} · ${cookName}`,
          basis: '지정 사양'
        },
        {
          item: '하드웨어 (경첩/레일)',
          detail: hardwareDetail,
          basis: '지정 사양'
        }
      ];

      if (isCornerLayout) {
        rows.push({
          item: '코너 일체형 연결',
          detail: '상부·하부 코너장 일체화 연결 시공 및 인조대리석 코너 현장 접합 연마 1식',
          basis: '일체 포함'
        });
      }

      rows.push({
        item: '전문 현장 시공비',
        detail: `${supName} 전문 직영팀 양중, 수평 레벨링, 훼손 방지 보양 및 폐기물 수거`,
        basis: '포함 (1식)'
      });
    }

    // F 업체 발주 확정서로 만든 계약: 확정된 견적 내역으로 명세표를 채움
    const confirmRows = q.poConfirm && ((q.poConfirm.rows && q.poConfirm.rows.length) ? q.poConfirm.rows : (q.rough && q.rough.sheet && q.rough.sheet.rows));
    if (q.poConfirm) {
      const wonTxt = n => `${Math.round(Number(n) || 0).toLocaleString()}원`;
      // 품목은 실측 전 가견적 내역 기준 (개별 금액 대신 '포함'), 금액은 아래 확정 금액
      rows = (confirmRows || []).map(r => ({ item: r[0], detail: r[1], basis: '포함' }));
      rows.push({ item: '실측 후 확정 금액', detail: `공급가액 ${wonTxt(q.poConfirm.supply)} + 부가세 ${wonTxt(q.poConfirm.vat)}`, basis: wonTxt(q.poConfirm.grand) });
      if (q.poConfirm.installDate) rows.push({ item: '시공 예정일', detail: q.poConfirm.installDate, basis: '협의 확정' });
      const th = document.querySelector('#view-total-price') && document.querySelector('#view-total-price').previousElementSibling;
      if (th) th.textContent = '총 계약금액 (VAT 포함 · 제작 · 시공 일체)';
    }

    const tbody = document.getElementById('doc-items-tbody');
    if (tbody) {
      tbody.innerHTML = rows.map(r => `
        <tr>
          <th>${esc(r.item)}</th>
          <td>${esc(r.detail)}</td>
          <td class="center">${esc(r.basis)}</td>
        </tr>
      `).join('');
    }

    // 3. 계약 공급가액 (000,000원 단위 포맷 및 계약금/잔금 합산 일치)
    const totalPrice = Number(q.orderGrandTotal || q.pricing?.totalPrice || 0);
    const depositPrice = Number(q.orderGrandDeposit || q.pricing?.depositPrice || 0);
    const balancePrice = Math.max(0, totalPrice - depositPrice);

    setText('doc-deposit-pct', q.depositPercent || settings.depositPercent || 50);
    setText('view-total-price', `${totalPrice.toLocaleString()}원`);
    setText('view-deposit-price', `${depositPrice.toLocaleString()}원`);
    setText('view-balance-price', `${balancePrice.toLocaleString()}원`);

    const bankStr = `${settings.bankName || '국민은행'} ${settings.bankAccount || '123402-04-567890'} (예금주: ${settings.bankHolder || supOwner})`;
    setText('view-bank-info', bankStr);

    // 4. 서명/결제 상태 반영
    const statusBadge = document.getElementById('view-status-badge');
    const signSec = document.getElementById('sign-section');
    const signedCard = document.getElementById('signed-complete-card');
    const buyerSlot = document.getElementById('doc-buyer-sign-slot');

    if (q.status === 'paid' || q.status === 'signed') {
      if (q.status === 'paid') {
        statusBadge.innerHTML = '<span class="badge badge-paid">입금 확인 (제작중)</span>';
      } else {
        statusBadge.innerHTML = '<span class="badge badge-signed">서명 완료 (입금 대기)</span>';
      }
      signSec.style.display = 'none';
      signedCard.style.display = 'block';

      if (q.signedAt) {
        const kst = new Date(new Date(q.signedAt).getTime() + 9 * 3600 * 1000);
        const two = v => String(v).padStart(2, '0');
        setText('sign-box-signed-at', `${kst.getUTCFullYear()}-${two(kst.getUTCMonth() + 1)}-${two(kst.getUTCDate())} ${two(kst.getUTCHours())}:${two(kst.getUTCMinutes())}:${two(kst.getUTCSeconds())} (한국시간)`);
        const row = document.getElementById('sign-box-signed-row');
        if (row) row.style.display = '';
      }
      if (q.signatureImage && buyerSlot) {
        buyerSlot.innerHTML = `<img src="${q.signatureImage}" alt="구매자 전자서명" style="max-height:48px; max-width:150px; vertical-align:middle;">`;
      }
    } else {
      statusBadge.innerHTML = '<span class="badge badge-pending">서명 대기중</span>';
      signSec.style.display = 'block';
      signedCard.style.display = 'none';
    }
  }
});
