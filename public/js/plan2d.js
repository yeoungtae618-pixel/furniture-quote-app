/**
 * plan2d.js - 건축/가구 제작용 실시간 2D 평면도 & 정면 입면도 CAD 엔진
 * - KS 건축 치수선 표기 (mm 단위, 도어 스윙 반경, 상부장 점선, 문짝 폭 자동 분할 표기)
 * - 평면도 상에서 모듈 경계선 드래그(50mm 스냅) 및 치수 클릭 편집 -> 즉시 3D & 견적 동기화
 * - 고해상도 PNG 도면 저장 지원
 */

class KitchenPlan2DEngine {
  constructor(containerElement, spec = {}, options = {}) {
    this.container = containerElement;
    this.isViewerMode = Boolean(options.isViewerMode);
    this.onSpecChange = typeof options.onSpecChange === 'function' ? options.onSpecChange : null;
    this.viewMode = options.viewMode || 'both'; // 'both' | 'plan' | 'elev'

    this.spec = {
      layoutType: 'straight', // 'straight' | 'l_left' | 'l_right'
      sideLength: 1800,
      wingHasUpper: false,
      totalWidth: 2700,
      lowerHeight: 860,
      lowerDepth: 600,
      plinthHeight: 120,
      topThickness: 40,
      sinkBayWidth: 1000,
      prepBayWidth: 800,
      cooktopBayWidth: 900,
      upperHeight: 700,
      upperDepth: 350,
      midwayHeight: 650,
      ceilingHeight: 2350,
      hasUpperCabinets: true,
      doorColor: '#fcfcfc',
      hoodType: 'hidden',
      cooktopType: 'black_ind',
      faucetType: 'gooseneck',
      ...spec
    };

    this.dragState = null;
    this.svgEl = null;
    this.editorPopover = null;
    this.initDOM();
    this.render();
  }

  initDOM() {
    this.container.innerHTML = '';
    this.container.classList.add('plan2d-wrapper');

    // 상단 도면 뷰 컨트롤 바
    const bar = document.createElement('div');
    bar.className = 'plan2d-topbar';

    const modeTabs = document.createElement('div');
    modeTabs.className = 'plan2d-mode-tabs';
    [
      { id: 'both', label: '통합 도면 (평면+정면)' },
      { id: 'plan', label: '평면도 (PLAN)' },
      { id: 'elev', label: '입면도 (ELEV)' }
    ].forEach(t => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `plan2d-tab-btn ${this.viewMode === t.id ? 'active' : ''}`;
      b.dataset.mode = t.id;
      b.innerText = t.label;
      b.onclick = () => {
        this.viewMode = t.id;
        modeTabs.querySelectorAll('.plan2d-tab-btn').forEach(x => x.classList.toggle('active', x.dataset.mode === t.id));
        this.render();
      };
      modeTabs.appendChild(b);
    });
    bar.appendChild(modeTabs);

    const rightControls = document.createElement('div');
    rightControls.style.cssText = 'display:flex; align-items:center; gap:6px; flex-wrap:wrap;';

    if (!this.isViewerMode) {
      const hint = document.createElement('span');
      hint.className = 'plan2d-hint';
      hint.innerText = '';
      rightControls.appendChild(hint);
    }

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn-outline btn-sm';
    dlBtn.innerText = '도면 PNG 저장';
    dlBtn.onclick = () => this.downloadPNG();
    rightControls.appendChild(dlBtn);

    bar.appendChild(rightControls);
    this.container.appendChild(bar);

    this.stage = document.createElement('div');
    this.stage.className = 'plan2d-stage';
    this.container.appendChild(this.stage);

    // 인라인 치수 수정 팝오버
    this.popover = document.createElement('div');
    this.popover.className = 'plan2d-popover';
    this.popover.style.display = 'none';
    this.popover.innerHTML = `
      <div class="plan2d-popover-title" id="p2d-pop-label">치수 입력 (mm)</div>
      <div style="display:flex; gap:6px; align-items:center;">
        <input type="number" id="p2d-pop-input" class="input-control" step="10" style="width:96px; padding:6px 8px;">
        <button type="button" id="p2d-pop-apply" class="btn-primary btn-sm" style="width:auto; padding:6px 10px;">적용</button>
        <button type="button" id="p2d-pop-cancel" class="btn-outline btn-sm" style="padding:6px 8px;">취소</button>
      </div>
    `;
    this.container.appendChild(this.popover);

    const applyEdit = () => {
      if (!this._editingField) return;
      const val = parseInt(this.popover.querySelector('#p2d-pop-input').value, 10);
      if (!Number.isFinite(val) || val < 200) {
        this.popover.style.display = 'none';
        return;
      }
      this.applyFieldEdit(this._editingField, val);
      this.popover.style.display = 'none';
      this._editingField = null;
    };

    this.popover.querySelector('#p2d-pop-apply').onclick = applyEdit;
    this.popover.querySelector('#p2d-pop-cancel').onclick = () => {
      this.popover.style.display = 'none';
      this._editingField = null;
    };
    this.popover.querySelector('#p2d-pop-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') applyEdit();
      if (e.key === 'Escape') {
        this.popover.style.display = 'none';
        this._editingField = null;
      }
    });
  }

  updateSpec(newSpec) {
    this.spec = { ...this.spec, ...newSpec };
    this.render();
  }

  applyFieldEdit(field, val) {
    const next = { ...this.spec };
    if (this.spec.category && this.spec.category !== 'sink') {
      next[field] = Math.max(80, Math.min(field === 'ceilingHeight' ? 4000 : 10000, val));
      if (field === 'totalWidth' && this.spec.category === 'tall_cabinet') next.tallCabinetWidth = next.totalWidth;
      if (field === 'lowerDepth') {
        next.wardrobeDepth = next.lowerDepth;
        next.islandDepth = next.lowerDepth;
        next.cabDepth = next.lowerDepth;
      }
    } else if (field === 'totalWidth') {
      const clamped = Math.max(1500, Math.min(5000, val));
      const sW = Math.round((clamped * 0.37) / 50) * 50;
      const cW = Math.round((clamped * 0.33) / 50) * 50;
      const pW = Math.max(300, clamped - sW - cW);
      next.totalWidth = sW + pW + cW;
      next.sinkBayWidth = sW;
      next.prepBayWidth = pW;
      next.cooktopBayWidth = cW;
    } else if (field === 'sinkBayWidth') {
      next.sinkBayWidth = Math.max(600, Math.min(1800, val));
      next.totalWidth = next.sinkBayWidth + next.prepBayWidth + next.cooktopBayWidth;
    } else if (field === 'prepBayWidth') {
      next.prepBayWidth = Math.max(300, Math.min(2000, val));
      next.totalWidth = next.sinkBayWidth + next.prepBayWidth + next.cooktopBayWidth;
    } else if (field === 'cooktopBayWidth') {
      next.cooktopBayWidth = Math.max(550, Math.min(1600, val));
      next.totalWidth = next.sinkBayWidth + next.prepBayWidth + next.cooktopBayWidth;
    } else if (field === 'lowerDepth') {
      next.lowerDepth = Math.max(500, Math.min(800, val));
    } else if (field === 'sideLength') {
      next.sideLength = Math.max(1000, Math.min(3400, val));
    } else if (field === 'lowerHeight') {
      next.lowerHeight = Math.max(750, Math.min(950, val));
    } else if (field === 'upperHeight') {
      next.upperHeight = Math.max(400, Math.min(1100, val));
    }

    this.spec = next;
    this.render();
    if (this.onSpecChange) this.onSpecChange(next);
  }

  openDimensionPopover(field, label, currentVal, clientX, clientY) {
    if (this.isViewerMode) return;
    this._editingField = field;
    const pop = this.popover;
    pop.querySelector('#p2d-pop-label').innerText = `${label} (mm)`;
    const inp = pop.querySelector('#p2d-pop-input');
    inp.value = Math.round(currentVal);
    pop.style.display = 'block';

    const rect = this.container.getBoundingClientRect();
    let left = clientX - rect.left - 80;
    let top = clientY - rect.top + 12;
    left = Math.max(10, Math.min(rect.width - 230, left));
    top = Math.max(45, Math.min(rect.height - 95, top));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    inp.focus();
    inp.select();
  }

  // 상부장 칸 배치 (사진에서 읽은 upperSegments). 없으면 null
  upperPositions(s, startPx, endPx) {
    const total = Number(s.totalWidth) || 0;
    const segs = Array.isArray(s.upperSegments) ? s.upperSegments.filter(g => g && Number(g.w) > 0) : [];
    const sum = segs.reduce((a, g) => a + Number(g.w), 0);
    if (!segs.length || !total || Math.abs(sum - total) > total * 0.1) return null;
    let acc = startPx;
    return segs.map((g, i) => {
      const x1 = i === segs.length - 1 ? endPx : acc + Number(g.w) / sum * (endPx - startPx);
      const out = { t: g.t || 'door', w: Number(g.w), h: Number(g.h) > 0 ? Number(g.h) : null, x0: acc, x1 };
      acc = x1;
      return out;
    });
  }

  // 하부장 칸 배치. 사진에서 읽은 칸 목록(segments)이 있으면 그대로, 없으면 개수대·조리대·가열대 3칸
  bayPositions(s, startPx, endPx, sc, widths) {
    const total = Number(s.totalWidth) || 0;
    const segs = Array.isArray(s.segments) ? s.segments.filter(g => g && Number(g.w) > 0) : [];
    const segSum = segs.reduce((a, g) => a + Number(g.w), 0);
    let list;
    let custom = false;
    if (segs.length && total && Math.abs(segSum - total) <= total * 0.1) {
      list = segs.map(g => ({ t: g.t === 'cook' ? 'cook' : (g.t || 'door'), w: Number(g.w), under: g.under || null }));
      custom = true;
    } else {
      const raw = String(s.bayOrder || '').split(',');
      const ok = raw.length === 3 && ['sink', 'prep', 'cook'].every(t => raw.includes(t));
      const order = ok ? raw : ['sink', 'prep', 'cook'];
      custom = order.join() !== 'sink,prep,cook';
      list = order.map(t => ({ t, w: widths[t] }));
    }
    const sum = list.reduce((a, g) => a + g.w, 0) || 1;
    const span = endPx - startPx;
    const out = { segs: [], inner: [], custom, isDefault: !custom, order: list.map(g => g.t), sink: null, prep: null, cook: null };
    let acc = startPx;
    list.forEach((g, i) => {
      const x1 = i === list.length - 1 ? endPx : acc + g.w / sum * span;
      out.segs.push({ t: g.t, w: g.w, under: g.under || null, x0: acc, x1 });
      if (i < list.length - 1) out.inner.push(x1);
      const key = g.t === 'drawer' ? 'prep' : g.t;
      if (['sink', 'prep', 'cook'].includes(key) && !out[key]) out[key] = [acc, x1];
      acc = x1;
    });
    return out;
  }

  // 꺾인 쪽 칸 (코너부터 끝까지). 꺾인 길이와 크게 다르면 null
  wingList(s, key, sideL) {
    const segs = Array.isArray(s[key]) ? s[key].filter(g => g && Number(g.w) > 0).map(g => ({ t: g.t || 'door', w: Number(g.w), under: g.under || null, h: Number(g.h) > 0 ? Number(g.h) : null })) : [];
    const sum = segs.reduce((a, g) => a + g.w, 0);
    if (!segs.length || Math.abs(sum - sideL) > sideL * 0.1) return null;
    return segs;
  }

  render(opts = {}) {
    const s = opts.spec || this.spec;
    const sub = Boolean(opts.sub);
    const tW = Number(s.totalWidth) || 2700;
    const sW = Number(s.sinkBayWidth) || 1000;
    const pW = Number(s.prepBayWidth) || 800;
    const cW = Number(s.cooktopBayWidth) || 900;
    const lD = Number(s.lowerDepth) || 600;
    const uD = Number(s.upperDepth) || 350;
    const lH = Number(s.lowerHeight) || 860;
    const uH = Number(s.upperHeight) || 700;
    const mH = Number(s.midwayHeight) || 650;
    const plinthH = Number(s.plinthHeight) || 120;
    const topT = Number(s.topThickness) || 40;
    const isL = s.layoutType === 'l_left' || s.layoutType === 'l_right';
    const isU = s.layoutType === 'u_shape';
    const hasSide = isL || isU;
    const sideL = hasSide ? Math.max(lD + 400, Number(s.sideLength) || 1800) : lD;
    const wingNet = hasSide ? Math.max(0, sideL - lD) : 0;
    // 꺾인 쪽 장 깊이 = 본체 깊이 (코너 칸 폭과 따로)
    const wingDmm = lD;
    const cornerRaw = Number(s.cornerWidth) || Number(s.wingDepth) || 0;
    const cornerDmm = cornerRaw > 200 && cornerRaw < 1800 ? Math.max(cornerRaw, lD) : lD;
    const ceilMm = Number(s.ceilingHeight) || 0;
    // 몰딩 높이: 직접 넣은 값이 있으면 그대로, 없으면 천장 - (하부+벽면+상부)
    const moldH = !s.hasUpperCabinets ? 0 : (Number(s.moldHeight) > 0 ? Number(s.moldHeight) : (ceilMm > lH + mH + uH ? ceilMm - (lH + mH + uH) : 0));

    // 1mm = 0.22 SVG unit
    const sc = 0.22;
    const wingDimsOut = isL && Array.isArray(s.wingSegments) && s.wingSegments.length && !sub;
    const padL = 56 + (wingDimsOut && s.layoutType === 'l_left' ? 70 : 0);
    const padR = 176 + (wingDimsOut && s.layoutType === 'l_right' ? 60 : 0);
    const drawW = tW * sc;
    const svgW = Math.max(820, padL + drawW + padR);
    const ox = padL + Math.max(0, (svgW - padL - padR - drawW) / 2);

    let planHeight = 0;
    let elevHeight = 0;
    const wallT = 26;

    const showPlan = !sub && (this.viewMode === 'both' || this.viewMode === 'plan');
    const showElev = sub || this.viewMode === 'both' || this.viewMode === 'elev';
    const wingSegs = hasSide && !isU ? this.wingList(s, 'wingSegments', sideL) : null;
    const wingUps = hasSide && !isU ? this.wingList(s, 'wingUpperSegments', sideL) : null;

    const planBodyH = Math.max(lD, sideL) * sc + (isL ? 110 : 120);
    if (showPlan) planHeight = 96 + planBodyH + 40;

    const totalStackH = (s.hasUpperCabinets ? (lH + mH + uH + moldH) : lH) * sc;
    if (showElev) elevHeight = 76 + 56 + totalStackH + 100;

    const gapY = (showPlan && showElev) ? 18 : 0;
    const svgH = planHeight + gapY + elevHeight;

    const parts = [];

    // Defs: 빗금 해치 & 도면 그리드 & 화살표 마커
    parts.push(`
      <defs>
        <pattern id="p2d-grid-sm" width="${100 * sc}" height="${100 * sc}" patternUnits="userSpaceOnUse">
          <path d="M ${100 * sc} 0 L 0 0 0 ${100 * sc}" fill="none" stroke="#E8E8E8" stroke-width="0.7"/>
        </pattern>
        <pattern id="p2d-grid-lg" width="${500 * sc}" height="${500 * sc}" patternUnits="userSpaceOnUse">
          <rect width="${500 * sc}" height="${500 * sc}" fill="url(#p2d-grid-sm)"/>
          <path d="M ${500 * sc} 0 L 0 0 0 ${500 * sc}" fill="none" stroke="#DADADA" stroke-width="1"/>
        </pattern>
        <pattern id="p2d-wall-hatch" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#D4D4D4"/>
          <line x1="0" y1="0" x2="0" y2="8" stroke="#8E8E8E" stroke-width="2.2"/>
        </pattern>
        <pattern id="p2d-corner-hatch" width="10" height="10" patternTransform="rotate(-45 0 0)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="10" stroke="#A8A8A8" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="${svgW}" height="${svgH}" fill="#FAFAFA"/>
      <rect width="${svgW}" height="${svgH}" fill="url(#p2d-grid-lg)"/>
    `);

    const fmt = n => Math.round(n).toLocaleString();

    const dimChip = (cx, cy, text, field, label, rawVal, accent = false) => {
      const w = Math.max(54, text.length * 6.8 + 14);
      const cls = (!this.isViewerMode && field) ? 'p2d-dim-click' : '';
      const bg = accent ? '#18181B' : '#FFFFFF';
      const fg = accent ? '#FFFFFF' : '#222222';
      const bd = accent ? '#18181B' : '#A8A8A8';
      return `
        <g class="${cls}" data-field="${field || ''}" data-label="${label || ''}" data-val="${rawVal || 0}">
          <rect x="${cx - w / 2}" y="${cy - 9.5}" width="${w}" height="19" rx="3.5" fill="${bg}" stroke="${bd}" stroke-width="1"/>
          <text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${fg}" font-family="'Pretendard', sans-serif">${text}</text>
        </g>
      `;
    };

    const hDimLine = (x1, x2, y, label, field, editLabel, rawVal, accent = false) => {
      const mx = (x1 + x2) / 2;
      return `
        <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${accent ? '#18181B' : '#6F6F6F'}" stroke-width="${accent ? 1.4 : 1}"/>
        <line x1="${x1}" y1="${y - 4.5}" x2="${x1}" y2="${y + 4.5}" stroke="${accent ? '#18181B' : '#6F6F6F'}" stroke-width="1.2"/>
        <line x1="${x2}" y1="${y - 4.5}" x2="${x2}" y2="${y + 4.5}" stroke="${accent ? '#18181B' : '#6F6F6F'}" stroke-width="1.2"/>
        ${dimChip(mx, y, label, field, editLabel, rawVal, accent)}
      `;
    };

    const vDimLine = (x, y1, y2, label, field, editLabel, rawVal, accent = false) => {
      const my = (y1 + y2) / 2;
      return `
        <line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${accent ? '#18181B' : '#6F6F6F'}" stroke-width="${accent ? 1.4 : 1}"/>
        <line x1="${x - 4.5}" y1="${y1}" x2="${x + 4.5}" y2="${y1}" stroke="${accent ? '#18181B' : '#6F6F6F'}" stroke-width="1.2"/>
        <line x1="${x - 4.5}" y1="${y2}" x2="${x + 4.5}" y2="${y2}" stroke="${accent ? '#18181B' : '#6F6F6F'}" stroke-width="1.2"/>
        ${dimChip(x, my, label, field, editLabel, rawVal, accent)}
      `;
    };

    if (s.category && !['sink', 'base_corner', 'upper_corner'].includes(s.category)) {
      this.stage.innerHTML = this.renderCabinet({ s, defs: parts[0].slice(0, parts[0].indexOf('</defs>') + 7), fmt, hDimLine, vDimLine });
      this.svgEl = this.stage.querySelector('#plan2d-svg');
      this.bindSvgInteractions(0, sc, tW);
      return;
    }

    // =========================================================
    // 1. 평면도 (PLAN VIEW · TOP)
    // =========================================================
    if (showPlan) {
      const wy = 92; // 내벽 상단선 (캐비닛 뒷선)
      const hasTall = Boolean(s.tallCabinet && s.tallCabinet !== 'none');
      const isLeftTall = s.tallCabinet === 'left';
      const tallW = hasTall ? (Number(s.tallCabinetWidth) || 600) : 0;
      const tallWpx = tallW * sc;
      const counterStartPx = (hasTall && isLeftTall) ? (ox + tallWpx) : ox;
      const px0 = ox;
      const pxSinkEnd = counterStartPx + sW * sc;
      const pxPrepEnd = pxSinkEnd + pW * sc;
      const pxEnd = ox + drawW;
      const depthPx = lD * sc;
      // 개수대·조리대·가열대 순서 (사진에서 읽은 위치대로, 기본은 개수대→조리대→가열대)
      const bayEndPx = pxEnd - (hasTall && !isLeftTall ? tallWpx : 0);
      const bx = this.bayPositions(s, counterStartPx, bayEndPx, sc, { sink: sW, prep: pW, cook: cW });
      const defaultOrder = bx.isDefault;
      const SEG_LABEL = { corner: '코너', sink: '개수대', cook: '가열대', prep: '조리대', drawer: '서랍', door: '수납', filler: '마감', open: '빈칸', dishwasher: '식기세척기', micro: '전자레인지', spice: '양념장', ep: 'EP', unknown: '미확인' };
      const upperDPx = uD * sc;

      // 섹션 타이틀
      const layoutName = s.layoutType === 'l_left' ? 'ㄱ자형 (좌코너)' : (s.layoutType === 'l_right' ? 'ㄴ자형 (우코너)' : (s.layoutType === 'u_shape' ? 'ㄷ자형 (양측코너)' : '일자형 (I-Type)'));
      const catTitle = s.category && s.category !== 'sink' ? (s.categoryName || '맞춤 가구') : '주방 씽크대';
      parts.push(`
        <text x="18" y="24" font-size="13" font-weight="800" fill="#222222">01. 평면도 (FLOOR PLAN · TOP VIEW) — ${catTitle}</text>
        <text x="${svgW - 18}" y="24" text-anchor="end" font-size="11" font-weight="700" fill="#18181B">${layoutName} · 단위 mm</text>
      `);

      // 건축 벽체 (뒷벽 + ㄱ/ㄴ/ㄷ자 선택 시 측벽)
      const wallLeftExt = (s.layoutType === 'l_left' || isU) ? wallT : 16;
      const wallRightExt = (s.layoutType === 'l_right' || isU) ? wallT : 16;
      parts.push(`
        <rect x="${px0 - wallLeftExt}" y="${wy - wallT}" width="${drawW + wallLeftExt + wallRightExt}" height="${wallT}" fill="url(#p2d-wall-hatch)" stroke="#09090B" stroke-width="1.6"/>
      `);
      if (s.layoutType === 'l_left' || isU) {
        parts.push(`<rect x="${px0 - wallT}" y="${wy}" width="${wallT}" height="${sideL * sc + 16}" fill="url(#p2d-wall-hatch)" stroke="#09090B" stroke-width="1.6"/>`);
      }
      if (s.layoutType === 'l_right' || isU) {
        parts.push(`<rect x="${pxEnd}" y="${wy}" width="${wallT}" height="${sideL * sc + 16}" fill="url(#p2d-wall-hatch)" stroke="#09090B" stroke-width="1.6"/>`);
      }

      // 주방 하부장 외곽 본체
      parts.push(`
        <rect x="${px0}" y="${wy}" width="${drawW}" height="${depthPx}" fill="#FFFFFF" stroke="#222222" stroke-width="1.8"/>
      `);

      // 키큰장 평면 박스
      if (hasTall && isLeftTall) {
        parts.push(`
          <rect x="${px0}" y="${wy}" width="${tallWpx}" height="${depthPx}" fill="#F8F8F8" stroke="#222222" stroke-width="1.8"/>
          <line x1="${px0}" y1="${wy}" x2="${px0 + tallWpx}" y2="${wy + depthPx}" stroke="#A8A8A8" stroke-width="0.9" stroke-dasharray="3,3"/>
          <line x1="${px0 + tallWpx}" y1="${wy}" x2="${px0}" y2="${wy + depthPx}" stroke="#A8A8A8" stroke-width="0.9" stroke-dasharray="3,3"/>
          <text x="${px0 + tallWpx / 2}" y="${wy + depthPx / 2 - 2}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#09090B">키큰장</text>
          <text x="${px0 + tallWpx / 2}" y="${wy + depthPx / 2 + 12}" text-anchor="middle" font-size="9" fill="#18181B">${s.tallCabinetType === 'appliance' ? '밥솥·오븐' : (s.tallCabinetType === 'fridge' ? '냉장고' : '팬트리')}</text>
        `);
      } else if (hasTall && !isLeftTall) {
        const tx = pxEnd - tallWpx;
        parts.push(`
          <rect x="${tx}" y="${wy}" width="${tallWpx}" height="${depthPx}" fill="#F8F8F8" stroke="#222222" stroke-width="1.8"/>
          <line x1="${tx}" y1="${wy}" x2="${tx + tallWpx}" y2="${wy + depthPx}" stroke="#A8A8A8" stroke-width="0.9" stroke-dasharray="3,3"/>
          <line x1="${tx + tallWpx}" y1="${wy}" x2="${tx}" y2="${wy + depthPx}" stroke="#A8A8A8" stroke-width="0.9" stroke-dasharray="3,3"/>
          <text x="${tx + tallWpx / 2}" y="${wy + depthPx / 2 - 2}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#09090B">키큰장</text>
          <text x="${tx + tallWpx / 2}" y="${wy + depthPx / 2 + 12}" text-anchor="middle" font-size="9" fill="#18181B">${s.tallCabinetType === 'appliance' ? '밥솥·오븐' : (s.tallCabinetType === 'fridge' ? '냉장고' : '팬트리')}</text>
        `);
      }

      // 모듈 경계선 & 라벨
      parts.push(`
        ${bx.inner.map(x => `<line x1="${x}" y1="${wy}" x2="${x}" y2="${wy + depthPx}" stroke="#4F4F4F" stroke-width="1.1"/>`).join('')}
      `);

      // 싱크볼 CAD 기호 (개수대)
      const sinkCx = bx.sink ? (bx.sink[0] + bx.sink[1]) / 2 : -9999;
      const sinkWpx = Math.min(760, sW - 140) * sc;
      const sinkDpx = 430 * sc;
      const sinkTopY = wy + 75 * sc;
      const drainX = sinkCx + sinkWpx * 0.16;
      const drainY = sinkTopY + sinkDpx * 0.36;
      if (bx.sink) parts.push(`
        <rect x="${sinkCx - sinkWpx / 2}" y="${sinkTopY}" width="${sinkWpx}" height="${sinkDpx}" rx="5" fill="#F3F5F7" stroke="#334155" stroke-width="1.4"/>
        <rect x="${sinkCx - sinkWpx / 2 + 5}" y="${sinkTopY + 5}" width="${sinkWpx - 10}" height="${sinkDpx - 10}" rx="3" fill="none" stroke="#64748B" stroke-width="0.9"/>
        <circle cx="${drainX}" cy="${drainY}" r="5.5" fill="#FFFFFF" stroke="#475569" stroke-width="1.1"/>
        <line x1="${drainX - 7}" y1="${drainY}" x2="${drainX + 7}" y2="${drainY}" stroke="#475569" stroke-width="0.8"/>
        <line x1="${drainX}" y1="${drainY - 7}" x2="${drainX}" y2="${drainY + 7}" stroke="#475569" stroke-width="0.8"/>
        <circle cx="${sinkCx}" cy="${wy + 36 * sc}" r="4.5" fill="#222222"/>
        <line x1="${sinkCx}" y1="${wy + 36 * sc}" x2="${sinkCx}" y2="${sinkTopY + 26 * sc}" stroke="#222222" stroke-width="2.2" stroke-linecap="round"/>
        <text x="${sinkCx}" y="${wy + depthPx - 10}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#475569">개수대 (SINK)</text>
      `);

      // 3단 서랍장 (조리대)
      const prepCx = bx.prep ? (bx.prep[0] + bx.prep[1]) / 2 : -9999;
      if (bx.custom) {
        bx.segs.forEach(g => {
          if (g.t === 'sink' || g.t === 'cook') return;
          const cx = (g.x0 + g.x1) / 2;
          if (g.t === 'corner') {
            parts.push(`<rect x="${g.x0}" y="${wy}" width="${g.x1 - g.x0}" height="${depthPx}" fill="url(#p2d-corner-hatch)" fill-opacity="0.3" stroke="none"/>`);
          }
          if (g.x1 - g.x0 >= 26) parts.push(`<text x="${cx}" y="${wy + depthPx * 0.72}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#09090B">${SEG_LABEL[g.t] || g.t}</text>`);
        });
      } else parts.push(`
        <text x="${prepCx}" y="${wy + depthPx / 2 - 2}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#09090B">조리대</text>
        <text x="${prepCx}" y="${wy + depthPx / 2 + 12}" text-anchor="middle" font-size="9" fill="#626262">3단 서랍</text>
        <line x1="${bx.prep[0] + 8}" y1="${wy + depthPx + 14}" x2="${bx.prep[1] - 8}" y2="${wy + depthPx + 14}" stroke="#18181B" stroke-width="1" stroke-dasharray="3,2"/>
      `);

      // 쿡탑 CAD 기호 (가열대)
      const cookCx = bx.cook ? (bx.cook[0] + bx.cook[1]) / 2 : -9999;
      const ckW = Math.min(590, cW - 100) * sc;
      const ckD = 510 * sc;
      const ckCy = wy + depthPx / 2 + 4;
      const ckColor = s.cooktopType === 'white_ind' ? '#F8FAFC' : (s.cooktopType === 'gas_3' ? '#E2E8F0' : '#1E293B');
      const ckRing = s.cooktopType === 'black_ind' ? '#94A3B8' : '#334155';
      if (bx.cook) parts.push(`
        <rect x="${cookCx - ckW / 2}" y="${ckCy - ckD / 2}" width="${ckW}" height="${ckD}" rx="3" fill="${ckColor}" stroke="#334155" stroke-width="1.3"/>
        <circle cx="${cookCx - ckW * 0.24}" cy="${ckCy}" r="${12}" fill="none" stroke="${ckRing}" stroke-width="1.2"/>
        <circle cx="${cookCx + ckW * 0.22}" cy="${ckCy - ckD * 0.16}" r="${13.5}" fill="none" stroke="${ckRing}" stroke-width="1.2"/>
        <circle cx="${cookCx + ckW * 0.22}" cy="${ckCy + ckD * 0.2}" r="${9}" fill="none" stroke="${ckRing}" stroke-width="1.2"/>
        <text x="${cookCx}" y="${wy + depthPx - 8}" text-anchor="middle" font-size="9" font-weight="700" fill="${s.cooktopType === 'black_ind' ? '#CBD5E1' : '#334155'}">${s.cooktopType === 'gas_3' ? '가스 3구' : '3구 인덕션'}</text>
      `);

      // ㄱ자형 코너 날개장 렌더링
      if (hasSide && wingNet > 0) (isU ? ['l_left', 'l_right'] : [s.layoutType]).forEach(side => {
        const wingPx = wingDmm * sc; // 날개 폭: 사진의 코너 칸 폭 (없으면 본체 깊이)
        const wingX = side === 'l_left' ? px0 : (pxEnd - wingPx);
        const cornerTop = wy + depthPx;
        const wingHpx = wingNet * sc;

        // 코너 데드스페이스 표시
        const cornerPx = cornerDmm * sc; // 정면 쪽 코너 칸 폭 (깊이보다 크면 막힌 코너)
        const blindX = side === 'l_left' ? px0 : (pxEnd - cornerPx);
        parts.push(`
          <rect x="${blindX}" y="${wy}" width="${cornerPx}" height="${depthPx}" fill="url(#p2d-corner-hatch)" fill-opacity="0.35" stroke="#18181B" stroke-width="0.9" stroke-dasharray="3,3"/>
          <rect x="${wingX}" y="${cornerTop}" width="${wingPx}" height="${wingHpx}" fill="#FFFFFF" stroke="#222222" stroke-width="1.8"/>
        `);
        if (wingSegs) {
          // 꺾인 쪽 칸 (코너부터 끝까지, 뒷벽에서 시작)
          const wsum = wingSegs.reduce((a, g) => a + g.w, 0) || 1;
          const k = (sideL * sc) / wsum;
          const dimX = side === 'l_left' ? (px0 - wallT - 40) : (pxEnd + wallT + 150);
          let acc = wy;
          wingSegs.forEach((g, i) => {
            const y0 = acc;
            const y1 = i === wingSegs.length - 1 ? wy + sideL * sc : acc + g.w * k;
            acc = y1;
            const vy0 = Math.max(y0, cornerTop);
            if (y1 > cornerTop + 0.5 && i < wingSegs.length - 1) parts.push(`<line x1="${wingX}" y1="${y1}" x2="${wingX + wingPx}" y2="${y1}" stroke="#4F4F4F" stroke-width="1.1"/>`);
            const cx = wingX + wingPx / 2;
            const cy = (vy0 + y1) / 2;
            if (y1 - vy0 > 4 && g.t === 'corner') parts.push(`<rect x="${wingX}" y="${vy0}" width="${wingPx}" height="${y1 - vy0}" fill="url(#p2d-corner-hatch)" fill-opacity="0.3" stroke="none"/>`);
            if (g.t === 'cook' && y1 - vy0 > 30) {
              const ckH = Math.min(590, g.w - 40) * sc;
              const ckW2 = Math.min(510, wingDmm - 60) * sc;
              const ckColor2 = s.cooktopType === 'gas_3' ? '#E2E8F0' : (s.cooktopType === 'white_ind' ? '#F8FAFC' : '#1E293B');
              parts.push(`
                <rect x="${cx - ckW2 / 2}" y="${cy - ckH / 2}" width="${ckW2}" height="${ckH}" rx="3" fill="${ckColor2}" stroke="#334155" stroke-width="1.3"/>
                <circle cx="${cx}" cy="${cy - ckH * 0.24}" r="11" fill="none" stroke="#334155" stroke-width="1.2"/>
                <circle cx="${cx - ckW2 * 0.18}" cy="${cy + ckH * 0.22}" r="12" fill="none" stroke="#334155" stroke-width="1.2"/>
                <circle cx="${cx + ckW2 * 0.2}" cy="${cy + ckH * 0.22}" r="9" fill="none" stroke="#334155" stroke-width="1.2"/>
                <text x="${cx}" y="${y1 - 4}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#334155">${s.cooktopType === 'gas_3' ? '가스 3구' : '가열대'}</text>`);
            } else if (g.t === 'sink' && y1 - vy0 > 30) {
              const skH = Math.min(760, g.w - 140) * sc;
              const skW = 430 * sc;
              parts.push(`<rect x="${cx - skW / 2}" y="${cy - skH / 2}" width="${skW}" height="${skH}" rx="5" fill="#F3F5F7" stroke="#334155" stroke-width="1.4"/>
                <text x="${cx}" y="${y1 - 4}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#475569">개수대</text>`);
            } else if (y1 - vy0 >= 14) {
              parts.push(`<text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#09090B">${SEG_LABEL[g.t] || g.t}${g.under === 'drawer' ? '·서랍' : ''}</text>`);
            }
            parts.push(vDimLine(dimX, y0, y1, y1 - y0 >= 40 ? fmt(g.w) : String(g.w), '', '', 0));
          });
          parts.push(`<line x1="${side === 'l_left' ? px0 - wallT : pxEnd + wallT}" y1="${wy + sideL * sc}" x2="${dimX}" y2="${wy + sideL * sc}" stroke="#B0B0B0" stroke-width="0.8"/>`);
          if (wingUps && s.hasUpperCabinets) {
            // 꺾인 쪽 상부장·후드 투영 (점선)
            let ua = wy;
            const uk = (sideL * sc) / (wingUps.reduce((a, g) => a + g.w, 0) || 1);
            const uDPx = uD * sc;
            const ux = side === 'l_left' ? px0 : pxEnd - uDPx;
            wingUps.forEach((g, i) => {
              const y0 = ua;
              const y1 = i === wingUps.length - 1 ? wy + sideL * sc : ua + g.w * uk;
              ua = y1;
              if (g.t === 'open') return;
              const isHood = g.t === 'hood';
              const dpx = isHood ? Math.min(wingDmm, 500) * sc : uDPx;
              const hx = side === 'l_left' ? px0 : pxEnd - dpx;
              parts.push(`<rect x="${hx}" y="${y0}" width="${dpx}" height="${y1 - y0}" fill="none" stroke="${isHood ? '#64748B' : '#18181B'}" stroke-width="1.2" stroke-dasharray="${isHood ? '4,2' : '5,3'}"/>`);
              if (isHood) parts.push(`<text x="${hx + dpx / 2}" y="${y0 + 11}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#475569">후드 ${fmt(g.w)}</text>`);
            });
            void ux;
          }
        } else {
          parts.push(`
            <text x="${wingX + wingPx / 2}" y="${cornerTop + wingHpx / 2 - 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#09090B">코너 보조날개</text>
            <text x="${wingX + wingPx / 2}" y="${cornerTop + wingHpx / 2 + 10}" text-anchor="middle" font-size="9.5" fill="#626262">${fmt(wingDmm)}×${fmt(wingNet)}</text>
          `);
        }

        // 날개장 안쪽 문짝 스윙 반경 (90도 호)
        if (!wingSegs) {
        const swingR = Math.min(48, Math.max(26, wingHpx * 0.45));
        const hingeEdgeX = side === 'l_left' ? (wingX + wingPx) : wingX;
        const swingDir = side === 'l_left' ? 1 : -1;
        parts.push(`
          <line x1="${hingeEdgeX}" y1="${cornerTop + 10}" x2="${hingeEdgeX + swingDir * swingR}" y2="${cornerTop + 10}" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>
          <path d="M ${hingeEdgeX + swingDir * swingR} ${cornerTop + 10} A ${swingR} ${swingR} 0 0 ${swingDir > 0 ? 1 : 0} ${hingeEdgeX} ${cornerTop + 10 + swingR}" fill="none" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>
        `);
        }

        // 드래그 가능한 ㄱ자 세로 길이 핸들 (편집 모드)
        if (!this.isViewerMode) {
          const wyEnd = cornerTop + wingHpx;
          parts.push(`
            <g class="p2d-drag-wing" data-drag="wing">
              <line x1="${wingX}" y1="${wyEnd}" x2="${wingX + wingPx}" y2="${wyEnd}" stroke="#2563EB" stroke-width="3" stroke-dasharray="4,2"/>
              <circle cx="${wingX + wingPx / 2}" cy="${wyEnd}" r="6" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>
            </g>
          `);
        }
      });

      // 90도 여닫이 도어 스윙 아크 (개수대 & 가열대)
      const drawSwingArcPair = (xStart, xEnd, yFront) => {
        const leafW = (xEnd - xStart) / 2;
        const r = Math.min(leafW * 0.86, 56);
        parts.push(`
          <line x1="${xStart}" y1="${yFront}" x2="${xStart}" y2="${yFront + r}" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>
          <path d="M ${xStart} ${yFront + r} A ${r} ${r} 0 0 0 ${xStart + r} ${yFront}" fill="none" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>
          <line x1="${xEnd}" y1="${yFront}" x2="${xEnd}" y2="${yFront + r}" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>
          <path d="M ${xEnd} ${yFront + r} A ${r} ${r} 0 0 1 ${xEnd - r} ${yFront}" fill="none" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>
        `);
      };
      if (bx.sink) drawSwingArcPair(bx.sink[0], bx.sink[1], wy + depthPx);
      if (bx.cook) drawSwingArcPair(bx.cook[0], bx.cook[1], wy + depthPx);

      // 상부장 점선 투영선 (D:350)
      if (s.hasUpperCabinets) {
        if (s.hoodType === 'chimney' && defaultOrder) {
          const upperSpan = (sW + pW) * sc;
          parts.push(`
            <rect x="${px0}" y="${wy}" width="${upperSpan}" height="${upperDPx}" fill="none" stroke="#18181B" stroke-width="1.2" stroke-dasharray="5,3"/>
            <rect x="${cookCx - (Math.min(880, cW - 40) * sc) / 2}" y="${wy}" width="${Math.min(880, cW - 40) * sc}" height="${460 * sc}" fill="none" stroke="#64748B" stroke-width="1.2" stroke-dasharray="4,2"/>
          `);
        } else {
          parts.push(`
            <rect x="${px0}" y="${wy}" width="${drawW}" height="${upperDPx}" fill="none" stroke="#18181B" stroke-width="1.2" stroke-dasharray="5,3"/>
          `);
        }
        parts.push(`<text x="${px0 + 8}" y="${wy + upperDPx - 5}" font-size="8.5" font-weight="600" fill="#18181B">상부장 라인 (점선 D:${uD})</text>`);
      }

      // 드래그 가능한 모듈 경계 핸들 (평면도 -> 3D 즉시 수정)
      if (!this.isViewerMode && defaultOrder) {
        parts.push(`
          <g class="p2d-drag-handle" data-drag="split1">
            <line x1="${pxSinkEnd}" y1="${wy}" x2="${pxSinkEnd}" y2="${wy + depthPx}" stroke="#2563EB" stroke-width="2.5"/>
            <circle cx="${pxSinkEnd}" cy="${wy + depthPx / 2}" r="6.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>
          </g>
          <g class="p2d-drag-handle" data-drag="split2">
            <line x1="${pxPrepEnd}" y1="${wy}" x2="${pxPrepEnd}" y2="${wy + depthPx}" stroke="#2563EB" stroke-width="2.5"/>
            <circle cx="${pxPrepEnd}" cy="${wy + depthPx / 2}" r="6.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>
          </g>
        `);
      }

      // 평면도 상단 2중 치수선
      parts.push(`
        <line x1="${px0}" y1="${wy - wallT}" x2="${px0}" y2="${wy - wallT - 34}" stroke="#B0B0B0" stroke-width="0.8"/>
        ${bx.inner.map(x => `<line x1="${x}" y1="${wy}" x2="${x}" y2="${wy - wallT - 18}" stroke="#B0B0B0" stroke-width="0.8"/>`).join('')}
        <line x1="${pxEnd}" y1="${wy - wallT}" x2="${pxEnd}" y2="${wy - wallT - 34}" stroke="#B0B0B0" stroke-width="0.8"/>
      `);
      parts.push(hDimLine(px0, pxEnd, wy - wallT - 32, `전체 폭 ${fmt(tW)}`, 'totalWidth', '전체 폭', tW, true));
      const BAY_LABEL = { sink: '개수대', prep: '조리대', cook: '가열대' };
      const BAY_FIELD = { sink: 'sinkBayWidth', prep: 'prepBayWidth', cook: 'cooktopBayWidth' };
      const BAY_W = { sink: sW, prep: pW, cook: cW };
      if (hasTall && isLeftTall) {
        parts.push(hDimLine(px0, counterStartPx, wy - wallT - 10, `키큰장 ${fmt(tallW)}`, 'tallCabinetWidth', '키큰장 폭', tallW));
        bx.segs.forEach(g => parts.push(bx.custom
          ? hDimLine(g.x0, g.x1, wy - wallT - 10, g.x1 - g.x0 >= 40 ? fmt(g.w) : String(g.w), '', '', 0)
          : hDimLine(g.x0, g.x1, wy - wallT - 10, `${BAY_LABEL[g.t]} ${fmt(BAY_W[g.t])}`, BAY_FIELD[g.t], BAY_LABEL[g.t] + ' 폭', BAY_W[g.t])));
      } else if (hasTall && !isLeftTall) {
        bx.segs.forEach(g => parts.push(bx.custom
          ? hDimLine(g.x0, g.x1, wy - wallT - 10, g.x1 - g.x0 >= 40 ? fmt(g.w) : String(g.w), '', '', 0)
          : hDimLine(g.x0, g.x1, wy - wallT - 10, `${BAY_LABEL[g.t]} ${fmt(BAY_W[g.t])}`, BAY_FIELD[g.t], BAY_LABEL[g.t] + ' 폭', BAY_W[g.t])));
        parts.push(hDimLine(pxEnd - tallWpx, pxEnd, wy - wallT - 10, `키큰장 ${fmt(tallW)}`, 'tallCabinetWidth', '키큰장 폭', tallW));
      } else {
        bx.segs.forEach(g => parts.push(bx.custom
          ? hDimLine(g.x0, g.x1, wy - wallT - 10, g.x1 - g.x0 >= 40 ? fmt(g.w) : String(g.w), '', '', 0)
          : hDimLine(g.x0, g.x1, wy - wallT - 10, `${BAY_LABEL[g.t]} ${fmt(BAY_W[g.t])}`, BAY_FIELD[g.t], BAY_LABEL[g.t] + ' 폭', BAY_W[g.t])));
      }

      // 평면도 우측 세로 치수선 (하부장 깊이 + ㄱ자 날개 총 세로 길이)
      const rightDimX = pxEnd + (s.layoutType === 'l_right' || isU ? wallT + 36 : 38);
      parts.push(vDimLine(rightDimX, wy, wy + depthPx, `D:${fmt(lD)}`, 'lowerDepth', '하부장 깊이', lD));
      if (hasSide && wingNet > 0) {
        parts.push(vDimLine(rightDimX + 54, wy, wy + sideL * sc, `세로 ${fmt(sideL)}`, 'sideLength', 'ㄱ자 세로 전체길이', sideL, true));
      }
    }

    // =========================================================
    // 2. 정면 입면도 (FRONT ELEVATION VIEW)
    // =========================================================
    if (showElev) {
      const elevTopOffset = planHeight + gapY;
      const totalElHpx = (s.hasUpperCabinets ? (lH + mH + uH + moldH) : lH) * sc;
      const floorY = elevTopOffset + 48 + 56 + totalElHpx;
      const counterTopY = floorY - lH * sc;
      const bodyTopY = counterTopY + topT * sc;
      const plinthTopY = floorY - plinthH * sc;
      const uBotY = counterTopY - mH * sc;
      const uTopY = uBotY - uH * sc;

      const px0 = ox;
      const pxEnd = ox + drawW;
      const ex = this.bayPositions(s, ox, pxEnd, sc, { sink: sW, prep: pW, cook: cW });
      let ups = null;

      parts.push(`
        <text x="18" y="${elevTopOffset + 22}" font-size="13" font-weight="800" fill="#222222">${opts.title || '02. 정면 입면도 (FRONT ELEVATION)'}</text>
        <text x="${svgW - 18}" y="${elevTopOffset + 22}" text-anchor="end" font-size="11" font-weight="600" fill="#626262">문짝 분할 폭 · 걸레받이 ${plinthH} / 상판 ${topT}mm</text>
      `);

      // 바닥 기준선
      parts.push(`
        <line x1="${px0 - 24}" y1="${floorY}" x2="${pxEnd + 24}" y2="${floorY}" stroke="#222222" stroke-width="2"/>
      `);

      // 걸레받이 (Plinth)
      parts.push(`
        <rect x="${px0 + 4}" y="${plinthTopY}" width="${drawW - 8}" height="${plinthH * sc}" fill="#3E3E3E" stroke="#222222" stroke-width="1"/>
      `);

      // 하부장 몸통 & 도어/서랍 분할
      const bodyPxH = plinthTopY - bodyTopY;
      const doorFill = s.doorColor || '#FFFFFF';

      const drawDoorLeaf = (x, y, w, h, hingeSide) => {
        const midY = y + h / 2;
        const vx = hingeSide === 'left' ? x : x + w;
        const oxEdge = hingeSide === 'left' ? x + w : x;
        return `
          <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${doorFill}" stroke="#313131" stroke-width="1.2"/>
          <polyline points="${oxEdge},${y} ${vx},${midY} ${oxEdge},${y + h}" fill="none" stroke="#A6A6A6" stroke-width="0.85" stroke-dasharray="3,2"/>
        `;
      };

      const segLeaves = [];
      const leafS = (sW / 2) * sc;
      const leafC = (cW / 2) * sc;
      if (ex.custom) {
        // 사진에서 읽은 칸 순서대로 문·서랍
        ex.segs.forEach(g => {
          const w = g.x1 - g.x0;
          const drawers = (y0, n) => {
            const dh = (bodyTopY + bodyPxH - y0) / n;
            for (let i = 0; i < n; i++) {
              const dy = y0 + i * dh;
              parts.push(`
                <rect x="${g.x0}" y="${dy}" width="${w}" height="${dh}" fill="${doorFill}" stroke="#313131" stroke-width="1.2"/>
                <line x1="${(g.x0 + g.x1) / 2 - 14}" y1="${dy + 7}" x2="${(g.x0 + g.x1) / 2 + 14}" y2="${dy + 7}" stroke="#626262" stroke-width="1.8" stroke-linecap="round"/>`);
            }
          };
          if (g.t === 'micro') {
            // 전자레인지 자리 (위 열린 칸) + 밑 서랍/문
            const nicheH = bodyPxH * 0.45;
            parts.push(`<rect x="${g.x0}" y="${bodyTopY}" width="${w}" height="${nicheH}" fill="#E5E7EB" stroke="#313131" stroke-width="1.2"/>
              <text x="${(g.x0 + g.x1) / 2}" y="${bodyTopY + nicheH / 2 + 3.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#334155">전자레인지</text>`);
            if (g.under === 'drawer') drawers(bodyTopY + nicheH, 2);
            else parts.push(drawDoorLeaf(g.x0, bodyTopY + nicheH, w, bodyPxH - nicheH, 'left'));
            segLeaves.push({ x1: g.x0, x2: g.x1, w: g.w });
          } else if (g.t === 'cook' && g.under === 'drawer') {
            drawers(bodyTopY, 3);
            segLeaves.push({ x1: g.x0, x2: g.x1, w: g.w });
          } else if (g.t === 'unknown') {
            // 종류 모르는 칸: 짐작해서 그리지 않고 '미확인'으로 표시
            parts.push(`<rect x="${g.x0}" y="${bodyTopY}" width="${w}" height="${bodyPxH}" fill="#FEF3C7" stroke="#B45309" stroke-width="1.2" stroke-dasharray="5,3"/>
              ${w >= 22 ? `<text x="${(g.x0 + g.x1) / 2}" y="${bodyTopY + bodyPxH / 2 + 3}" text-anchor="middle" font-size="9" font-weight="800" fill="#92400E">미확인</text>` : ''}`);
            segLeaves.push({ x1: g.x0, x2: g.x1, w: g.w });
          } else if (g.t === 'spice') {
            parts.push(drawDoorLeaf(g.x0, bodyTopY, w, bodyPxH, 'left'));
            if (w >= 22) parts.push(`<text x="${(g.x0 + g.x1) / 2}" y="${bodyTopY + bodyPxH / 2}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#334155">양념</text>`);
            segLeaves.push({ x1: g.x0, x2: g.x1, w: g.w });
          } else if (g.t === 'drawer' || g.t === 'prep') {
            const dh = bodyPxH / 3;
            for (let i = 0; i < 3; i++) {
              const dy = bodyTopY + i * dh;
              parts.push(`
                <rect x="${g.x0}" y="${dy}" width="${w}" height="${dh}" fill="${doorFill}" stroke="#313131" stroke-width="1.2"/>
                <line x1="${(g.x0 + g.x1) / 2 - 14}" y1="${dy + 7}" x2="${(g.x0 + g.x1) / 2 + 14}" y2="${dy + 7}" stroke="#626262" stroke-width="1.8" stroke-linecap="round"/>`);
            }
            segLeaves.push({ x1: g.x0, x2: g.x1, w: g.w });
          } else if (g.t === 'filler' || g.t === 'ep' || g.t === 'open' || g.t === 'corner' || w < 40 * sc * 10 / 2.2) {
            parts.push(`<rect x="${g.x0}" y="${bodyTopY}" width="${w}" height="${bodyPxH}" fill="${g.t === 'open' ? '#FFFFFF' : doorFill}" stroke="#313131" stroke-width="1.2"${g.t === 'corner' ? ' stroke-dasharray="4,3"' : ''}/>`);
            segLeaves.push({ x1: g.x0, x2: g.x1, w: g.w });
          } else if (g.w > 550) {
            parts.push(drawDoorLeaf(g.x0, bodyTopY, w / 2, bodyPxH, 'left'));
            parts.push(drawDoorLeaf(g.x0 + w / 2, bodyTopY, w / 2, bodyPxH, 'right'));
            segLeaves.push({ x1: g.x0, x2: g.x0 + w / 2, w: g.w / 2 }, { x1: g.x0 + w / 2, x2: g.x1, w: g.w / 2 });
          } else {
            parts.push(drawDoorLeaf(g.x0, bodyTopY, w, bodyPxH, 'left'));
            segLeaves.push({ x1: g.x0, x2: g.x1, w: g.w });
          }
        });
      } else {
      // 개수대 2도어 + 조리대 3단서랍 + 가열대 2도어
      parts.push(drawDoorLeaf(ex.sink[0], bodyTopY, leafS, bodyPxH, 'left'));
      parts.push(drawDoorLeaf(ex.sink[0] + leafS, bodyTopY, leafS, bodyPxH, 'right'));

      // 3단 서랍
      const drH = bodyPxH / 3;
      for (let i = 0; i < 3; i++) {
        const dy = bodyTopY + i * drH;
        parts.push(`
          <rect x="${ex.prep[0]}" y="${dy}" width="${pW * sc}" height="${drH}" fill="${doorFill}" stroke="#313131" stroke-width="1.2"/>
          <line x1="${(ex.prep[0] + ex.prep[1]) / 2 - 14}" y1="${dy + 7}" x2="${(ex.prep[0] + ex.prep[1]) / 2 + 14}" y2="${dy + 7}" stroke="#626262" stroke-width="1.8" stroke-linecap="round"/>
        `);
      }

      parts.push(drawDoorLeaf(ex.cook[0], bodyTopY, leafC, bodyPxH, 'left'));
      parts.push(drawDoorLeaf(ex.cook[0] + leafC, bodyTopY, leafC, bodyPxH, 'right'));

      }

      // 인조대리석 상판
      parts.push(`
        <rect x="${px0 - 2}" y="${counterTopY}" width="${drawW + 4}" height="${topT * sc}" fill="#E6E6E6" stroke="#222222" stroke-width="1.4"/>
      `);

      // 수전 입면 실루엣 (거위목 vs 직각 L)
      const faucetX = ex.sink ? (ex.sink[0] + ex.sink[1]) / 2 : -9999;
      if (!ex.sink) {
        // 개수대 칸이 없으면 수전도 그리지 않음
      } else if (s.faucetType === 'square_l') {
        parts.push(`<polyline points="${faucetX},${counterTopY} ${faucetX},${counterTopY - 46} ${faucetX + 26},${counterTopY - 46} ${faucetX + 26},${counterTopY - 38}" fill="none" stroke="#475569" stroke-width="2.4"/>`);
      } else {
        parts.push(`<path d="M ${faucetX} ${counterTopY} L ${faucetX} ${counterTopY - 36} Q ${faucetX + 14} ${counterTopY - 62} ${faucetX + 26} ${counterTopY - 34}" fill="none" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/>`);
      }

      // 미드웨이 타일 영역 표시
      if (s.hasUpperCabinets) {
        parts.push(`
          <rect x="${px0}" y="${uBotY}" width="${drawW}" height="${mH * sc}" fill="#F6F6F6" fill-opacity="0.55" stroke="#C6C6C6" stroke-width="0.9" stroke-dasharray="4,3"/>
        `);

        // 상부장 (히든 vs 침니 후드)
        const uPxH = uH * sc;
        ups = this.upperPositions(s, px0, pxEnd);
        if (ups) {
          ups.forEach(g => {
            const w = g.x1 - g.x0;
            if (g.t === 'open') return;
            // 칸 높이(h)를 따로 넣었으면: 후드(침니)는 아래에 붙여 h만큼, 나머지 장은 위에 붙여 h만큼
            const ghPx = g.h ? Math.min(g.h, uH) * sc : uPxH;
            if (g.t === 'filler' || g.t === 'ep' || w < 40 * sc * 10 / 2.2) {
              parts.push(`<rect x="${g.x0}" y="${uTopY}" width="${w}" height="${ghPx}" fill="${doorFill}" stroke="#313131" stroke-width="1.2"/>`);
            } else if (g.t === 'unknown') {
              parts.push(`<rect x="${g.x0}" y="${uTopY}" width="${w}" height="${ghPx}" fill="#FEF3C7" stroke="#B45309" stroke-width="1.2" stroke-dasharray="5,3"/>
                <text x="${(g.x0 + g.x1) / 2}" y="${uTopY + ghPx / 2 + 3}" text-anchor="middle" font-size="9" font-weight="800" fill="#92400E">미확인</text>`);
            } else if (g.t === 'hood' && s.hoodType === 'chimney') {
              // 침니 후드: 칸 폭 그대로 후드 박스 + 천장까지 연통
              const cx = (g.x0 + g.x1) / 2;
              const boxH = (g.h || 180) * sc;
              const chTop = uTopY - moldH * sc;
              parts.push(`
                <rect x="${g.x0}" y="${uBotY - boxH}" width="${w}" height="${boxH}" fill="#CBD5E1" stroke="#334155" stroke-width="1.3"/>
                <rect x="${cx - 140 * sc}" y="${chTop}" width="${280 * sc}" height="${uBotY - boxH - chTop}" fill="#E2E8F0" stroke="#334155" stroke-width="1.3"/>
                <text x="${cx}" y="${uBotY - boxH / 2 + 3.5}" text-anchor="middle" font-size="9" font-weight="800" fill="#334155">후드</text>`);
            } else {
              if (g.w > 550) {
                parts.push(drawDoorLeaf(g.x0, uTopY, w / 2, ghPx, 'left'));
                parts.push(drawDoorLeaf(g.x0 + w / 2, uTopY, w / 2, ghPx, 'right'));
              } else parts.push(drawDoorLeaf(g.x0, uTopY, w, ghPx, 'left'));
              if (g.t === 'hood') {
                // 히든 후드: 짧은 후드장 아래에 후드 몸통
                const hb = uTopY + ghPx;
                if (g.h && g.h < uH) parts.push(`<rect x="${g.x0 + 4}" y="${hb}" width="${w - 8}" height="${Math.min(90 * sc, uBotY - hb)}" fill="#CBD5E1" stroke="#334155" stroke-width="1"/>`);
                else parts.push(`<rect x="${g.x0 + 4}" y="${uBotY - 6}" width="${w - 8}" height="6" fill="#94A3B8"/>`);
                parts.push(`<text x="${(g.x0 + g.x1) / 2}" y="${uTopY + ghPx / 2 + 4}" text-anchor="middle" font-size="10" font-weight="800" fill="#334155">후드</text>`);
              }
            }
            // 높이를 따로 넣은 칸은 세로 치수 표시
            if (g.h && g.h < uH && w >= 30) {
              const y0 = g.t === 'hood' && s.hoodType === 'chimney' ? uBotY - g.h * sc : uTopY;
              parts.push(`<text x="${(g.x0 + g.x1) / 2}" y="${y0 + g.h * sc + 11}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#B45309">H${fmt(g.h)}</text>`);
            }
          });
          // 상부장 칸 치수
          const udY = uTopY - moldH * sc - 14;
          ups.forEach(g => parts.push(hDimLine(g.x0, g.x1, udY, g.x1 - g.x0 >= 40 ? fmt(g.w) : String(g.w), '', '', 0)));
        } else if (ex.custom) {
          ex.segs.forEach(g => {
            const w = g.x1 - g.x0;
            if (g.t === 'filler' || g.t === 'ep' || g.t === 'corner' || w < 40 * sc * 10 / 2.2) {
              parts.push(`<rect x="${g.x0}" y="${uTopY}" width="${w}" height="${uPxH}" fill="${doorFill}" stroke="#313131" stroke-width="1.2"/>`);
            } else if (g.t === 'cook' && s.hoodType === 'chimney') {
              const cx = (g.x0 + g.x1) / 2;
              const hw = Math.min(880, g.w - 40) * sc;
              parts.push(`
                <rect x="${cx - hw / 2}" y="${uBotY - 12}" width="${hw}" height="12" fill="#CBD5E1" stroke="#334155" stroke-width="1.3"/>
                <rect x="${cx - 28 * sc * 10 / 2}" y="${uTopY - 8}" width="${280 * sc}" height="${uPxH - 4}" fill="#E2E8F0" stroke="#334155" stroke-width="1.3"/>`);
            } else {
              if (g.w > 550) {
                parts.push(drawDoorLeaf(g.x0, uTopY, w / 2, uPxH, 'left'));
                parts.push(drawDoorLeaf(g.x0 + w / 2, uTopY, w / 2, uPxH, 'right'));
              } else parts.push(drawDoorLeaf(g.x0, uTopY, w, uPxH, 'left'));
              if (g.t === 'cook') parts.push(`<rect x="${g.x0 + 4}" y="${uBotY - 6}" width="${w - 8}" height="6" fill="#94A3B8"/>`);
            }
          });
        } else {
        parts.push(drawDoorLeaf(ex.sink[0], uTopY, leafS, uPxH, 'left'));
        parts.push(drawDoorLeaf(ex.sink[0] + leafS, uTopY, leafS, uPxH, 'right'));

        const leafP = (pW / 2) * sc;
        parts.push(drawDoorLeaf(ex.prep[0], uTopY, leafP, uPxH, 'left'));
        parts.push(drawDoorLeaf(ex.prep[0] + leafP, uTopY, leafP, uPxH, 'right'));

        if (s.hoodType === 'chimney') {
          const cookCx = (ex.cook[0] + ex.cook[1]) / 2;
          const hoodWpx = Math.min(880, cW - 40) * sc;
          parts.push(`
            <rect x="${cookCx - hoodWpx / 2}" y="${uBotY - 12}" width="${hoodWpx}" height="12" fill="#CBD5E1" stroke="#334155" stroke-width="1.3"/>
            <rect x="${cookCx - 28 * sc * 10 / 2}" y="${uTopY - 8}" width="${280 * sc}" height="${uPxH - 4}" fill="#E2E8F0" stroke="#334155" stroke-width="1.3"/>
          `);
        } else {
          parts.push(drawDoorLeaf(ex.cook[0], uTopY, leafC, uPxH, 'left'));
          parts.push(drawDoorLeaf(ex.cook[0] + leafC, uTopY, leafC, uPxH, 'right'));
          parts.push(`<rect x="${ex.cook[0] + 4}" y="${uBotY - 6}" width="${cW * sc - 8}" height="6" fill="#94A3B8"/>`);
        }
        }
      }

      // 천장 몰딩 (상부장 위 ~ 천장, 장 전체 폭에 딱 맞춤)
      const moldTopY = uTopY - moldH * sc;
      if (s.hasUpperCabinets && moldH > 0) {
        // 몰딩은 상부장이 있는 구간에만 (빈칸·침니 후드 위는 제외)
        const spans = [];
        if (ups) {
          ups.forEach(g => {
            const skip = g.t === 'open' || (g.t === 'hood' && s.hoodType === 'chimney');
            if (skip) return;
            const last = spans[spans.length - 1];
            if (last && Math.abs(last.x1 - g.x0) < 0.5) { last.x1 = g.x1; last.w += g.w; } else spans.push({ x0: g.x0, x1: g.x1, w: g.w });
          });
        } else spans.push({ x0: px0, x1: pxEnd, w: drawW / sc });
        spans.forEach(sp => parts.push(`
          <rect x="${sp.x0}" y="${moldTopY}" width="${sp.x1 - sp.x0}" height="${moldH * sc}" fill="${doorFill}" stroke="#313131" stroke-width="1.2"/>
          ${sp.x1 - sp.x0 > 90 ? `<text x="${(sp.x0 + sp.x1) / 2}" y="${moldTopY + moldH * sc / 2 + 3.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#475569">몰딩 ${fmt(sp.w)} × ${fmt(moldH)}</text>` : ''}`));
        parts.push(`<line x1="${px0 - 24}" y1="${moldTopY}" x2="${pxEnd + 24}" y2="${moldTopY}" stroke="#222222" stroke-width="2"/>`);
      }
      // 뒷선반 (사진에 적힌 경우)
      if (Number(s.backShelf) > 0) {
        parts.push(`<rect x="${px0}" y="${counterTopY - 30 * sc}" width="${drawW}" height="${30 * sc}" fill="#D6D3D1" stroke="#57534E" stroke-width="0.9"/>
          <text x="${px0 + 6}" y="${counterTopY - 30 * sc - 3}" font-size="8.5" font-weight="700" fill="#57534E">뒷선반 D${fmt(s.backShelf)}</text>`);
      }
      // 입면도 위 전체 폭 치수
      const topRefY = (s.hasUpperCabinets ? moldTopY : counterTopY);
      parts.push(hDimLine(px0, pxEnd, topRefY - (ups ? 40 : 16), `전체 폭 ${fmt(tW)}`, '', '', 0, true));

      // 하단 문짝 개별 폭 치수표 (공장 재단/발주 핵심 치수)
      const leafDimY = floorY + 22;
      const leafOf = ex.custom ? {} : {
        sink: [{ x1: ex.sink[0], x2: ex.sink[0] + leafS, w: sW / 2 }, { x1: ex.sink[0] + leafS, x2: ex.sink[1], w: sW / 2 }],
        prep: [{ x1: ex.prep[0], x2: ex.prep[1], w: pW }],
        cook: [{ x1: ex.cook[0], x2: ex.cook[0] + leafC, w: cW / 2 }, { x1: ex.cook[0] + leafC, x2: ex.cook[1], w: cW / 2 }]
      };
      const leaves = ex.custom ? segLeaves : ex.order.flatMap(t => leafOf[t]);
      parts.push(`<line x1="${px0}" y1="${leafDimY}" x2="${pxEnd}" y2="${leafDimY}" stroke="#18181B" stroke-width="1"/>`);
      leaves.forEach(lf => {
        const mx = (lf.x1 + lf.x2) / 2;
        parts.push(`
          <line x1="${lf.x1}" y1="${floorY + 3}" x2="${lf.x1}" y2="${leafDimY + 4}" stroke="#18181B" stroke-width="1"/>
          <rect x="${mx - 18}" y="${leafDimY - 8}" width="36" height="16" rx="2.5" fill="#FFFFFF" stroke="#C6C6C6"/>
          <text x="${mx}" y="${leafDimY + 3.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#09090B">${Math.round(lf.w)}</text>
        `);
      });
      parts.push(`<line x1="${pxEnd}" y1="${floorY + 3}" x2="${pxEnd}" y2="${leafDimY + 4}" stroke="#18181B" stroke-width="1"/>`);

      // 하부장 칸 폭 (사진의 칸 그대로)
      if (ex.custom) {
        ex.segs.forEach(g => parts.push(hDimLine(g.x0, g.x1, floorY + 48, g.x1 - g.x0 >= 40 ? fmt(g.w) : String(g.w), '', '', 0)));
      }
      parts.push(hDimLine(px0, pxEnd, floorY + (ex.custom ? 72 : 48), `전체 폭 ${fmt(tW)}`, '', '', 0, true));

      // 우측 수직 높이 치수선 (걸레받이, 하부장 H, 미드웨이 H, 상부장 H, 몰딩, 천장고)
      const rvX = pxEnd + 42;
      parts.push(vDimLine(rvX - 30, plinthTopY, floorY, `${plinthH}`, '', '', 0));
      parts.push(vDimLine(rvX, counterTopY, floorY, `하부 H:${lH}`, 'lowerHeight', '하부장 높이', lH));
      if (s.hasUpperCabinets) {
        parts.push(vDimLine(rvX, uBotY, counterTopY, `벽 ${mH}`, '', '', 0));
        parts.push(vDimLine(rvX, uTopY, uBotY, `상부 H:${uH}`, 'upperHeight', '상부장 높이', uH));
        if (moldH > 0) parts.push(vDimLine(rvX, moldTopY, uTopY, `몰딩 ${fmt(moldH)}`, '', '', 0));
        parts.push(vDimLine(rvX + 54, moldTopY, floorY, moldH > 0 ? `천장 ${fmt(lH + mH + uH + moldH)}` : `총고 ${fmt(lH + mH + uH)}`, '', '', 0, true));
      }
    }

    const svg = `<svg id="${sub ? 'plan2d-svg-wing' : 'plan2d-svg'}" viewBox="0 0 ${svgW} ${svgH}" width="100%" preserveAspectRatio="xMidYMid meet">${parts.join('')}</svg>`;
    if (sub) return svg;
    // ㄱ자 꺾인 쪽 입면도 (꺾인 쪽 칸을 읽은 경우): 그 벽을 마주 보고 선 방향으로 그림
    let wingSvg = '';
    if (showElev && wingSegs) {
      const viewOrder = list => (list && s.layoutType === 'l_left' ? list.slice().reverse() : list);
      const hasWingUpper = Boolean(s.hasUpperCabinets && wingUps && wingUps.some(g => g.t !== 'open'));
      wingSvg = this.render({
        sub: true,
        title: `03. 꺾인 쪽 입면도 (${s.layoutType === 'l_left' ? '왼쪽' : '오른쪽'} 벽 · 코너가 ${s.layoutType === 'l_left' ? '오른쪽' : '왼쪽'})`,
        spec: {
          ...s,
          layoutType: 'straight', tallCabinet: 'none', bayOrder: null,
          totalWidth: sideL,
          segments: viewOrder(wingSegs),
          upperSegments: hasWingUpper ? viewOrder(wingUps) : null,
          wingSegments: null, wingUpperSegments: null,
          hasUpperCabinets: hasWingUpper
        }
      });
    }
    this.stage.innerHTML = wingSvg ? `<div style="display:flex;flex-direction:column;gap:14px;width:100%">${svg}${wingSvg}</div>` : svg;
    this.svgEl = this.stage.querySelector('#plan2d-svg');
    this.bindSvgInteractions(ox, sc, tW);
  }

  // 씽크대 외 가구(붙박이장·키큰장·신발장·서랍장 등) 평면도 + 입면도
  renderCabinet({ s, defs, fmt, hDimLine, vDimLine }) {
    const cat = s.category;
    const names = { wardrobe: '붙박이장', shoe_cabinet: '신발장', storage: '수납장', drawers: '서랍장', island: '아일랜드', display_glass: '장식장', prep_counter: '조리대', tall_cabinet: '키큰장', tv_console: '티비다이', hood_cabinet: '후드장', partition: '자바라·가벽', bathroom: '욕실', upper_cabinet: '상부장', laundry_cabinet: '세탁기장' };
    const fixedD = { wardrobe: 650, shoe_cabinet: 380, storage: 450, drawers: 500, display_glass: 400, prep_counter: 600, tv_console: 420, hood_cabinet: 350, partition: 80, upper_cabinet: 350, laundry_cabinet: 700 };
    const W = Number(cat === 'tall_cabinet' ? (s.tallCabinetWidth || s.totalWidth) : s.totalWidth) || 1000;
    let D = fixedD[cat] || Number(s.lowerDepth) || 600;
    if (cat === 'island') D = Number(s.islandDepth) || 850;
    else if (s.floorPos && cat !== 'tv_console' && cat !== 'hood_cabinet') D = Number(s.lowerDepth) || D;
    if (Number(s.cabDepth) >= 150) D = Number(s.cabDepth);
    const editD = cat !== 'partition' && cat !== 'bathroom';
    if (cat === 'upper_cabinet') return this.renderUpperCabinet({ s, defs, fmt, hDimLine, vDimLine, W, D, names });
    const low = ['drawers', 'island', 'prep_counter'].includes(cat);
    const H = cat === 'tv_console' ? 450 : (low ? Number(s.lowerHeight) || 860 : Number(s.ceilingHeight) || 2350);

    const leaves = [];
    const row = (n, y, h, type) => {
      for (let i = 0; i < n; i++) leaves.push({ x: W * i / n, y, w: W / n, h, type, hinge: i % 2 ? 'right' : 'left' });
    };
    let plinth = 80;
    let top = 0;
    let inner = [];
    if (cat === 'wardrobe') {
      top = 50;
      const bays = Math.max(2, Math.round(W / 850));
      inner = Array.from({ length: bays - 1 }, (_, i) => W * (i + 1) / bays);
      const body = H - plinth - top;
      if (s.wardrobeDoorType !== 'swing') row(W <= 2200 ? 2 : 3, plinth, body, 'slide');
      else row(bays * 2, plinth, body, 'door');
    } else if (cat === 'shoe_cabinet') {
      plinth = 200;
      top = 40;
      const n = Math.max(2, Math.round(W / 450));
      row(n, 200, 850, 'door');
      leaves.push({ x: 0, y: 1050, w: W, h: 350, type: 'open' });
      row(n, 1400, Math.max(100, H - 40 - 1400), 'door');
    } else if (cat === 'drawers') {
      for (let i = 0; i < 4; i++) leaves.push({ x: 0, y: plinth + (H - plinth) * i / 4, w: W, h: (H - plinth) / 4, type: 'drawer' });
    } else if (cat === 'island') {
      plinth = 100;
      top = 40;
      row(Math.max(2, Math.round(W / 600)), plinth, H - plinth - top, 'door');
    } else if (cat === 'prep_counter') {
      plinth = 120;
      top = 40;
      row(2, plinth, H - plinth - top - 180, 'door');
      leaves.push({ x: 0, y: H - top - 180, w: W, h: 180, type: 'drawer' });
    } else if (cat === 'tall_cabinet') {
      plinth = 120;
      const n = Math.max(1, Math.round(W / 600));
      const body = H - plinth;
      if (s.tallCabinetType === 'fridge') {
        leaves.push({ x: 0, y: plinth, w: W, h: body * 0.78, type: 'open' });
        row(n, plinth + body * 0.78, body * 0.22, 'door');
      } else if (s.tallCabinetType === 'pantry') {
        row(n, plinth, body, 'door');
      } else {
        row(n, plinth, body * 0.3, 'door');
        leaves.push({ x: 0, y: plinth + body * 0.3, w: W, h: body * 0.35, type: 'open' });
        row(n, plinth + body * 0.65, body * 0.35, 'door');
      }
    } else if (cat === 'laundry_cabinet') {
      plinth = 0;
      const niche = Math.min(H - 300, Number(s.laundryNicheHeight) || 1150);
      leaves.push({ x: 0, y: 0, w: W, h: niche, type: 'open' });
      row(Math.max(2, Math.round(W / 500)), niche, H - niche, 'door');
    } else if (cat === 'tv_console') {
      plinth = 60;
      leaves.push({ x: 0, y: plinth, w: W * 0.31, h: H - plinth, type: 'drawer' }, { x: W * 0.31, y: plinth, w: W * 0.38, h: H - plinth, type: 'open' }, { x: W * 0.69, y: plinth, w: W * 0.31, h: H - plinth, type: 'drawer' });
    } else if (cat === 'partition') {
      plinth = 0;
      row(Math.max(2, Math.round(W / 150)), 0, H, 'slide');
    } else if (cat !== 'bathroom') {
      row(2, plinth, H - plinth, 'door');
    }

    const sc = 0.22;
    const dw = W * sc;
    const padL = 70;
    const padR = 180;
    const svgW = Math.max(820, padL + dw + padR);
    const ox = padL + Math.max(0, (svgW - padL - padR - dw) / 2);
    const end = ox + dw;
    const showPlan = this.viewMode !== 'elev';
    const showElev = this.viewMode !== 'plan' && cat !== 'bathroom';
    const planH = showPlan ? 110 + D * sc + 100 : 0;
    const elevH = showElev ? 80 + H * sc + 80 : 0;
    const svgH = planH + elevH;
    const fill = s.doorColor || '#FFFFFF';
    const out = [`${defs}<rect width="${svgW}" height="${svgH}" fill="#FAFAFA"/><rect width="${svgW}" height="${svgH}" fill="url(#p2d-grid-lg)"/>`];

    if (showPlan) {
      const wy = 100;
      const front = wy + D * sc;
      out.push(`<text x="18" y="24" font-size="13" font-weight="800" fill="#222222">01. 평면도 (FLOOR PLAN · TOP VIEW) — ${names[cat] || '맞춤 가구'}</text>
        <text x="${svgW - 18}" y="24" text-anchor="end" font-size="11" font-weight="700" fill="#18181B">단위 mm</text>`);
      if (cat !== 'island') out.push(`<rect x="${ox - 16}" y="${wy - 26}" width="${dw + 32}" height="26" fill="url(#p2d-wall-hatch)" stroke="#09090B" stroke-width="1.6"/>`);
      out.push(`<rect x="${ox}" y="${wy}" width="${dw}" height="${D * sc}" fill="#FFFFFF" stroke="#222222" stroke-width="1.8"/>`);
      inner.forEach(x => out.push(`<line x1="${ox + x * sc}" y1="${wy}" x2="${ox + x * sc}" y2="${front}" stroke="#4F4F4F" stroke-width="1.1"/>`));
      if (cat === 'wardrobe') out.push(`<line x1="${ox + 6}" y1="${wy + D * sc / 2}" x2="${end - 6}" y2="${wy + D * sc / 2}" stroke="#18181B" stroke-width="1" stroke-dasharray="6,3"/>`);
      const firstY = Math.min(...leaves.map(l => l.y), H);
      leaves.filter(l => l.y === firstY).forEach((l, i) => {
        const x1 = ox + l.x * sc;
        const x2 = x1 + l.w * sc;
        if (l.type === 'door') {
          const r = Math.min(56, l.w * sc * 0.9);
          const hx = l.hinge === 'left' ? x1 : x2;
          const dir = l.hinge === 'left' ? 1 : -1;
          out.push(`<line x1="${hx}" y1="${front}" x2="${hx}" y2="${front + r}" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>
            <path d="M ${hx} ${front + r} A ${r} ${r} 0 0 ${dir > 0 ? 0 : 1} ${hx + dir * r} ${front}" fill="none" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>`);
        } else if (l.type === 'slide') {
          const y = front - (i % 2 ? 4 : 9);
          out.push(`<rect x="${x1 - (i ? 6 : 0)}" y="${y}" width="${l.w * sc + (i ? 6 : 0)}" height="4" fill="${fill}" stroke="#313131" stroke-width="0.9"/>`);
        } else if (l.type === 'drawer') {
          out.push(`<rect x="${x1 + 6}" y="${front}" width="${l.w * sc - 12}" height="30" fill="none" stroke="#8F8F8F" stroke-width="0.9" stroke-dasharray="3,2"/>`);
        }
      });
      out.push(`<text x="${ox + dw / 2}" y="${wy + D * sc / 2 + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#09090B">${names[cat] || ''}</text>`);
      out.push(hDimLine(ox, end, wy - 44, `전체 폭 ${fmt(W)}`, 'totalWidth', '전체 폭', W, true));
      out.push(vDimLine(end + 42, wy, front, `D:${fmt(D)}`, editD ? 'lowerDepth' : '', '깊이', D));
    }

    if (showElev) {
      const floor = planH + 50 + H * sc;
      const yOf = y => floor - y * sc;
      out.push(`<text x="18" y="${planH + 22}" font-size="13" font-weight="800" fill="#222222">02. 정면 입면도 (FRONT ELEVATION)</text>
        <line x1="${ox - 24}" y1="${floor}" x2="${end + 24}" y2="${floor}" stroke="#222222" stroke-width="2"/>
        <rect x="${ox}" y="${yOf(H)}" width="${dw}" height="${(H - (cat === 'shoe_cabinet' ? plinth : 0)) * sc}" fill="#EEEEEE" stroke="#222222" stroke-width="1.6"/>`);
      if (plinth && cat !== 'shoe_cabinet') out.push(`<rect x="${ox + 4}" y="${yOf(plinth)}" width="${dw - 8}" height="${plinth * sc}" fill="#3E3E3E"/>`);
      if (top) out.push(`<rect x="${ox}" y="${yOf(H)}" width="${dw}" height="${top * sc}" fill="#E6E6E6" stroke="#222222" stroke-width="1"/>`);
      leaves.forEach(l => {
        const x = ox + l.x * sc;
        const y = yOf(l.y + l.h);
        const w = l.w * sc;
        const h = l.h * sc;
        if (l.type === 'open') {
          out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#E0E0E0" stroke="#313131" stroke-width="1.2"/>
            <path d="M ${x} ${y} L ${x + w} ${y + h} M ${x + w} ${y} L ${x} ${y + h}" stroke="#A6A6A6" stroke-width="0.8" stroke-dasharray="4,3"/>
            <text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#09090B">${cat === 'tall_cabinet' ? (s.tallCabinetType === 'fridge' ? '냉장고' : '가전') : (cat === 'laundry_cabinet' ? '세탁기 자리' : '오픈')}</text>`);
          return;
        }
        out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#313131" stroke-width="1.2"/>`);
        if (l.type === 'door') {
          const tip = l.hinge === 'left' ? x : x + w;
          const edge = l.hinge === 'left' ? x + w : x;
          out.push(`<polyline points="${edge},${y} ${tip},${y + h / 2} ${edge},${y + h}" fill="none" stroke="#A6A6A6" stroke-width="0.85" stroke-dasharray="3,2"/>`);
        } else if (l.type === 'drawer') {
          out.push(`<line x1="${x + w / 2 - 14}" y1="${y + 8}" x2="${x + w / 2 + 14}" y2="${y + 8}" stroke="#626262" stroke-width="1.8" stroke-linecap="round"/>`);
        } else if (cat === 'wardrobe') {
          out.push(`<path d="M ${x + w / 2 - 14} ${y + h / 2} H ${x + w / 2 + 14} M ${x + w / 2 + 9} ${y + h / 2 - 4} L ${x + w / 2 + 14} ${y + h / 2} L ${x + w / 2 + 9} ${y + h / 2 + 4}" fill="none" stroke="#18181B" stroke-width="1.1"/>`);
        }
      });
      const byCols = leaves.reduce((m, l) => ({ ...m, [l.y]: [...(m[l.y] || []), l] }), {});
      const widest = Object.values(byCols).sort((a, b) => b.length - a.length)[0] || [];
      if (widest.length > 1 && widest[0].w * sc >= 34) {
        widest.forEach(l => out.push(hDimLine(ox + l.x * sc, ox + (l.x + l.w) * sc, floor + 26, String(Math.round(l.w)), '', '', 0)));
      }
      const rows = Object.values(byCols).map(r => r[0]).sort((a, b) => a.y - b.y);
      if (rows.length > 1) rows.filter(l => l.h * sc >= 22).forEach(l => out.push(vDimLine(end + 42, yOf(l.y + l.h), yOf(l.y), String(Math.round(l.h)), '', '', 0)));
      out.push(vDimLine(end + 104, yOf(H), floor, `H:${fmt(H)}`, cat === 'tv_console' ? '' : (low ? 'lowerHeight' : 'ceilingHeight'), '높이', H, true));
    }
    return `<svg id="plan2d-svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" preserveAspectRatio="xMidYMid meet">${out.join('')}</svg>`;
  }

  // 벽걸이 상부장 (일자 / ㄱ자 / ㄴ자): 평면은 ㄱ자 모양, 입면은 바닥에서 띄워 벽에 건 위치로
  renderUpperCabinet({ s, defs, fmt, hDimLine, vDimLine, W, D }) {
    const lt = s.layoutType;
    const isL = lt === 'l_left' || lt === 'l_right';
    const side = isL ? Math.max(D + 200, Number(s.sideLength) || 1500) : 0;
    const H = Number(s.upperHeight) || 700;
    const CH = Number(s.ceilingHeight) || 2350;
    const y0 = Math.max(300, CH - H);
    const sc = 0.22;
    const dw = W * sc;
    const padL = 90;
    const padR = 180;
    const svgW = Math.max(820, padL + dw + padR);
    const ox = padL + Math.max(0, (svgW - padL - padR - dw) / 2);
    const end = ox + dw;
    const showPlan = this.viewMode !== 'elev';
    const showElev = this.viewMode !== 'plan';
    const planDepth = isL ? side : D;
    const planH = showPlan ? 110 + planDepth * sc + 90 : 0;
    const elevH = showElev ? 80 + CH * sc + 80 : 0;
    const svgH = planH + elevH;
    const fill = s.doorColor || '#FFFFFF';
    const out = [`${defs}<rect width="${svgW}" height="${svgH}" fill="#FAFAFA"/><rect width="${svgW}" height="${svgH}" fill="url(#p2d-grid-lg)"/>`];
    const title = isL ? (lt === 'l_left' ? 'ㄱ자 상부장 (왼쪽 꺾임)' : 'ㄴ자 상부장 (오른쪽 꺾임)') : '상부장 (벽걸이)';
    const doorsOf = len => Math.max(1, Math.round(len / 450));
    if (showPlan) {
      const wy = 100;
      out.push(`<text x="18" y="24" font-size="13" font-weight="800" fill="#222222">01. 평면도 (FLOOR PLAN · TOP VIEW) — ${title}</text>
        <text x="${svgW - 18}" y="24" text-anchor="end" font-size="11" font-weight="700" fill="#18181B">단위 mm · 바닥에서 ${fmt(y0)} 띄움</text>
        <rect x="${ox - 16}" y="${wy - 26}" width="${dw + 32}" height="26" fill="url(#p2d-wall-hatch)" stroke="#09090B" stroke-width="1.6"/>
        <rect x="${ox}" y="${wy}" width="${dw}" height="${D * sc}" fill="#FFFFFF" stroke="#222222" stroke-width="1.8" stroke-dasharray="7,3"/>`);
      if (isL) {
        const wx = lt === 'l_left' ? ox : end - D * sc;
        const wallX = lt === 'l_left' ? ox - 26 : end;
        out.push(`<rect x="${wallX}" y="${wy}" width="26" height="${side * sc + 16}" fill="url(#p2d-wall-hatch)" stroke="#09090B" stroke-width="1.6"/>
          <rect x="${wx}" y="${wy + D * sc}" width="${D * sc}" height="${(side - D) * sc}" fill="#FFFFFF" stroke="#222222" stroke-width="1.8" stroke-dasharray="7,3"/>`);
        out.push(vDimLine(lt === 'l_left' ? end + 42 : ox - 42, wy, wy + side * sc, `꺾인 쪽 ${fmt(side)}`, 'sideLength', '꺾인 쪽 길이', side, true));
      }
      out.push(`<text x="${ox + dw / 2}" y="${wy + D * sc / 2 + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#09090B">상부장 (점선 = 벽에 걸림)</text>`);
      out.push(hDimLine(ox, end, wy - 44, `전체 폭 ${fmt(W)}`, 'totalWidth', '전체 폭', W, true));
      if (!isL || lt === 'l_right') out.push(vDimLine(ox - 42 - (isL ? 60 : 0), wy, wy + D * sc, `D:${fmt(D)}`, 'lowerDepth', '깊이', D));
      else out.push(vDimLine(end + 104, wy, wy + D * sc, `D:${fmt(D)}`, 'lowerDepth', '깊이', D));
    }
    if (showElev) {
      const floor = planH + 50 + CH * sc;
      const yOf = y => floor - y * sc;
      const n = doorsOf(W);
      out.push(`<text x="18" y="${planH + 22}" font-size="13" font-weight="800" fill="#222222">02. 정면 입면도 (FRONT ELEVATION) — 정면 줄</text>
        <line x1="${ox - 24}" y1="${floor}" x2="${end + 24}" y2="${floor}" stroke="#222222" stroke-width="2"/>
        <line x1="${ox - 24}" y1="${yOf(CH)}" x2="${end + 24}" y2="${yOf(CH)}" stroke="#9A9A9A" stroke-width="1" stroke-dasharray="6,4"/>
        <text x="${ox - 22}" y="${yOf(CH) - 5}" font-size="9.5" fill="#6F6F6F">천장</text>
        <text x="${ox - 22}" y="${floor - 5}" font-size="9.5" fill="#6F6F6F">바닥</text>`);
      for (let i = 0; i < n; i++) {
        const x = ox + dw * i / n;
        const w = dw / n;
        const y = yOf(y0 + H);
        const h = H * sc;
        const tip = i % 2 ? x + w : x;
        const edge = i % 2 ? x : x + w;
        out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#313131" stroke-width="1.2"/>
          <polyline points="${edge},${y} ${tip},${y + h / 2} ${edge},${y + h}" fill="none" stroke="#A6A6A6" stroke-width="0.85" stroke-dasharray="3,2"/>`);
      }
      if (n > 1 && dw / n >= 34) for (let i = 0; i < n; i++) out.push(hDimLine(ox + dw * i / n, ox + dw * (i + 1) / n, yOf(y0) + 26, String(Math.round(W / n)), '', '', 0));
      out.push(vDimLine(end + 42, yOf(y0 + H), yOf(y0), `H:${fmt(H)}`, 'upperHeight', '상부장 높이', H, true));
      out.push(vDimLine(end + 42, yOf(y0), floor, `바닥~장 밑 ${fmt(y0)}`, '', '', 0));
      out.push(vDimLine(end + 120, yOf(CH), floor, `천장 ${fmt(CH)}`, 'ceilingHeight', '천장 높이', CH));
      if (isL) out.push(`<text x="${ox}" y="${floor + 52}" font-size="10.5" fill="#52525B">꺾인 쪽 ${fmt(side)} (코너 포함) · 문 ${doorsOf(side - D)}짝 · 높이·바닥 띄움은 정면과 같음</text>`);
    }
    return `<svg id="plan2d-svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" preserveAspectRatio="xMidYMid meet">${out.join('')}</svg>`;
  }

  bindSvgInteractions(ox, sc, tW) {
    if (!this.svgEl || this.isViewerMode) return;

    // 1. 치수 배지 클릭 -> 인라인 입력
    this.svgEl.querySelectorAll('.p2d-dim-click').forEach(el => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', e => {
        e.stopPropagation();
        const field = el.dataset.field;
        const label = el.dataset.label;
        const val = parseFloat(el.dataset.val);
        if (field) this.openDimensionPopover(field, label, val, e.clientX, e.clientY);
      });
    });

    // 2. 파란 경계선 드래그 (50mm 스냅 -> 즉시 3D 반영)
    const getSvgPoint = (e) => {
      const pt = this.svgEl.createSVGPoint();
      pt.x = e.touches ? e.touches[0].clientX : e.clientX;
      pt.y = e.touches ? e.touches[0].clientY : e.clientY;
      return pt.matrixTransform(this.svgEl.getScreenCTM().inverse());
    };

    const startDrag = (type, e) => {
      e.preventDefault();
      e.stopPropagation();
      this.dragState = {
        type,
        startSpec: { ...this.spec },
        startPt: getSvgPoint(e)
      };
    };

    this.svgEl.querySelectorAll('[data-drag]').forEach(handle => {
      handle.style.cursor = handle.dataset.drag === 'wing' ? 'ns-resize' : 'ew-resize';
      handle.addEventListener('mousedown', e => startDrag(handle.dataset.drag, e));
      handle.addEventListener('touchstart', e => startDrag(handle.dataset.drag, e), { passive: false });
    });

    const onMove = (e) => {
      if (!this.dragState) return;
      e.preventDefault();
      const pt = getSvgPoint(e);
      const { type, startSpec } = this.dragState;
      const snap50 = mm => Math.round(mm / 50) * 50;

      if (type === 'split1') {
        const minSink = 650;
        const minPrep = 350;
        const maxSink = (startSpec.sinkBayWidth + startSpec.prepBayWidth) - minPrep;
        const targetSink = snap50((pt.x - ox) / sc);
        const clampedSink = Math.max(minSink, Math.min(maxSink, targetSink));
        const nextPrep = (startSpec.sinkBayWidth + startSpec.prepBayWidth) - clampedSink;
        if (clampedSink !== this.spec.sinkBayWidth) {
          this.spec.sinkBayWidth = clampedSink;
          this.spec.prepBayWidth = nextPrep;
          this.render();
          if (this.onSpecChange) this.onSpecChange({ ...this.spec });
        }
      } else if (type === 'split2') {
        const minPrep = 350;
        const minCook = 600;
        const maxPrep = (startSpec.prepBayWidth + startSpec.cooktopBayWidth) - minCook;
        const splitXmm = (pt.x - ox) / sc;
        const targetPrep = snap50(splitXmm - startSpec.sinkBayWidth);
        const clampedPrep = Math.max(minPrep, Math.min(maxPrep, targetPrep));
        const nextCook = (startSpec.prepBayWidth + startSpec.cooktopBayWidth) - clampedPrep;
        if (clampedPrep !== this.spec.prepBayWidth) {
          this.spec.prepBayWidth = clampedPrep;
          this.spec.cooktopBayWidth = nextCook;
          this.render();
          if (this.onSpecChange) this.onSpecChange({ ...this.spec });
        }
      } else if (type === 'wing') {
        const wy = 92;
        const targetSide = snap50((pt.y - wy) / sc);
        const clampedSide = Math.max((startSpec.lowerDepth || 600) + 400, Math.min(3400, targetSide));
        if (clampedSide !== this.spec.sideLength) {
          this.spec.sideLength = clampedSide;
          this.render();
          if (this.onSpecChange) this.onSpecChange({ ...this.spec });
        }
      }
    };

    const endDrag = () => { this.dragState = null; };

    this._activeOnMove = onMove;
    this._activeEndDrag = endDrag;

    if (!this._boundWindowDrag) {
      this._boundWindowDrag = true;
      window.addEventListener('mousemove', e => { if (this._activeOnMove) this._activeOnMove(e); });
      window.addEventListener('mouseup', () => { if (this._activeEndDrag) this._activeEndDrag(); });
      window.addEventListener('touchmove', e => { if (this._activeOnMove) this._activeOnMove(e); }, { passive: false });
      window.addEventListener('touchend', () => { if (this._activeEndDrag) this._activeEndDrag(); });
    }
  }

  downloadPNG() {
    if (!this.svgEl) return;
    // 정면 도면 + (있으면) 꺾인 쪽 입면도를 한 장으로
    const svgs = [this.svgEl, this.stage.querySelector('#plan2d-svg-wing')].filter(Boolean);
    const load = el => new Promise(resolve => {
      const vb = el.viewBox.baseVal;
      const clone = el.cloneNode(true);
      clone.setAttribute('width', vb.width * 2);
      clone.setAttribute('height', vb.height * 2);
      const xml = new XMLSerializer().serializeToString(clone);
      const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve({ img, w: vb.width * 2, h: vb.height * 2 }); };
      img.src = url;
    });
    Promise.all(svgs.map(load)).then(list => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(...list.map(x => x.w));
      canvas.height = list.reduce((a, x) => a + x.h, 0);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FAFAFA';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      let y = 0;
      list.forEach(x => { ctx.drawImage(x.img, 0, y, x.w, x.h); y += x.h; });
      WPSaveImage.save(canvas.toDataURL('image/png'), 'png');
    });
  }
}

window.KitchenPlan2DEngine = KitchenPlan2DEngine;
