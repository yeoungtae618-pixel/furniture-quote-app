/**
 * extras.js - 수주 관리, 스케치 도면, 문자 설정, 산출식 요약
 */
(function (){
  const esc = v => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
  const won = n => (Number(n) || 0).toLocaleString() + '원';
  const toast = msg => window.showToast && window.showToast(msg);

  async function api(url, method, data) {
    const res = await fetch(url, {
      method: method || 'GET',
      headers: data ? { 'Content-Type': 'application/json' } : undefined,
      body: data ? JSON.stringify(data) : undefined
    });
    if (res.status === 401) {
      location.href = '/';
      throw new Error('로그인이 필요합니다.');
    }
    const json = await res.json();
    if (!json.success) throw new Error(json.message || '요청에 실패했습니다.');
    return json;
  }

  // ---------------------------------------------------------------
  // 스케치 평면도 / 정면도
  // ---------------------------------------------------------------
  const COLORS = { sink: '#FEE2E2', tall: '#DCFCE7', wardrobe: '#E0E7FF', shoe_cabinet: '#FEF9C3', island: '#F3E8FF', drawers: '#FFEDD5', storage: '#F1F5F9', bathroom: '#E0F2FE', partition: '#FEF3C7' };

  function place(room, items) {
    let cursor = 0;
    return items.map(it => {
      const rot = Number(it.rot) || 0;
      const turned = rot === 90 || rot === 270;
      const fw = turned ? it.d : it.w;
      const fh = turned ? it.w : it.d;
      let x = it.x;
      let y = it.y;
      if (!Number.isFinite(x)) {
        if (rot === 90) x = 0;
        else if (rot === 270) x = room.width - fw;
        else {
          x = cursor;
          cursor += fw;
        }
      }
      if (!Number.isFinite(y)) y = rot === 180 ? room.depth - fh : 0;
      return { x, y, rot, fw, fh };
    });
  }

  function outline(it, p) {
    const depth = it.d;
    const side = Math.max(depth, it.sideLength || 1800);
    if (it.category !== 'sink' || !['L', 'R', 'U'].includes(it.layout)) return null;
    const pts = it.layout === 'R'
      ? [[0, 0], [it.w, 0], [it.w, side], [it.w - depth, side], [it.w - depth, depth], [0, depth]]
      : it.layout === 'L'
      ? [[0, 0], [it.w, 0], [it.w, depth], [depth, depth], [depth, side], [0, side]]
      : [[0, 0], [it.w, 0], [it.w, side], [it.w - depth, side], [it.w - depth, depth], [depth, depth], [depth, side], [0, side]];
    const map = {
      0: ([a, b]) => [p.x + a, p.y + b],
      90: ([a, b]) => [p.x + b, p.y + it.w - a],
      180: ([a, b]) => [p.x + it.w - a, p.y + depth - b],
      270: ([a, b]) => [p.x + depth - b, p.y + a]
    }[p.rot];
    return pts.map(map).map(q => q.join(',')).join(' ');
  }

  function plan(room, items) {
    const W = room.width;
    const D = room.depth;
    const m = Math.max(W, D) * 0.09;
    const fs = Math.max(W, D) / 42;
    const placed = place(room, items);
    let out = '';
    let warn = '';
    items.forEach((it, i) => {
      const p = placed[i];
      const poly = outline(it, p);
      const attrs = `fill="${COLORS[it.category] || '#F1F5F9'}" stroke="${it.uncertain ? '#D97706' : '#334155'}" stroke-width="${fs / 6}"`;
      out += poly ? `<polygon points="${poly}" ${attrs}/>` : `<rect x="${p.x}" y="${p.y}" width="${p.fw}" height="${p.fh}" ${attrs}/>`;
      const cx = p.x + p.fw / 2;
      const cy = p.y + p.fh / 2;
      out += `<text x="${cx}" y="${cy}" font-size="${fs}" font-weight="700" text-anchor="middle">${i + 1}. ${esc(it.name)}</text>`;
      out += `<text x="${cx}" y="${cy + fs * 1.2}" font-size="${fs * 0.85}" text-anchor="middle">${it.w} × ${it.d}</text>`;
      if (p.x < 0 || p.y < 0 || p.x + p.fw > W || p.y + p.fh > D) warn += `<div class="sketch-plan-warn">${i + 1}. ${esc(it.name)}: 방 크기를 벗어납니다.</div>`;
      for (let j = 0; j < i; j++) {
        const q = placed[j];
        if (p.x < q.x + q.fw && q.x < p.x + p.fw && p.y < q.y + q.fh && q.y < p.y + p.fh) {
          warn += `<div class="sketch-plan-warn">${j + 1}번과 ${i + 1}번이 겹칩니다.</div>`;
        }
      }
    });
    return `${warn}<svg viewBox="${-m} ${-m} ${W + m * 2} ${D + m * 2}" style="width:100%; max-height:70vh; background:#fff;">
      <rect x="0" y="0" width="${W}" height="${D}" fill="none" stroke="#0F172A" stroke-width="${fs / 2}"/>${out}
      <text x="${W / 2}" y="${-m / 3}" font-size="${fs * 1.1}" text-anchor="middle" font-weight="700">${W} mm</text>
      <text transform="translate(${-m / 3} ${D / 2}) rotate(-90)" font-size="${fs * 1.1}" text-anchor="middle" font-weight="700">${D} mm</text></svg>`;
  }

  function elevations(items) {
    return '<div class="sketch-elev-grid">' + items.filter(it => it.category !== 'bathroom').map((it, i) => {
      const doors = Math.max(1, Math.round(it.w / 500));
      const m = Math.max(it.w, it.h) * 0.14;
      const fs = Math.max(it.w, it.h) / 22;
      let shapes = `<rect x="0" y="0" width="${it.w}" height="${it.h}" fill="${COLORS[it.category] || '#F1F5F9'}" stroke="#334155" stroke-width="${fs / 6}"/>`;
      if (it.category === 'drawers') {
        for (let k = 1; k < 4; k++) shapes += `<line x1="0" x2="${it.w}" y1="${it.h * k / 4}" y2="${it.h * k / 4}" stroke="#334155" stroke-width="${fs / 8}"/>`;
      } else {
        for (let k = 1; k < doors; k++) shapes += `<line x1="${it.w * k / doors}" x2="${it.w * k / doors}" y1="0" y2="${it.h}" stroke="#334155" stroke-width="${fs / 8}"/>`;
      }
      return `<div><strong>${esc(it.name)}</strong><svg viewBox="${-m} ${-m} ${it.w + m * 2} ${it.h + m * 2}" style="width:100%; max-height:300px; background:#fff;">${shapes}
        <text x="${it.w / 2}" y="${-m / 3}" font-size="${fs}" text-anchor="middle">${it.w}</text>
        <text transform="translate(${-m / 3} ${it.h / 2}) rotate(-90)" font-size="${fs}" text-anchor="middle">${it.h}</text></svg></div>`;
    }).join('') + '</div>';
  }

  window.SketchPlan = { place, plan, elevations };

  // ---------------------------------------------------------------
  // 수주 및 고객 관리
  // ---------------------------------------------------------------
  const STATUS = { pending: '견적 대기', signed: '계약 완료', paid: '입금 완료' };
  let orders = [];
  let editing = null;

  function openForm(q) {
    editing = q || null;
    const box = document.getElementById('order-form');
    const cust = q ? q.customer : {};
    const price = q ? q.pricing || {} : {};
    const lock = q && q.status !== 'pending' ? 'disabled' : '';
    const input = (id, label, val, type, extra) => `<label class="field-label">${label}<input id="of-${id}" type="${type || 'text'}" class="input-control" value="${esc(val)}" ${extra || ''}></label>`;
    box.innerHTML = `<div class="card-header"><div class="card-title">${q ? '고객 정보 수정' : '수기 등록'}</div></div>
      <div class="card-body"><div class="order-form-grid">
        ${input('name', '고객명', cust.name)}${input('phone', '휴대전화', cust.phone, 'tel')}
        ${input('address', '시공 주소', cust.address)}${input('site', '현장명', q && q.siteName)}
        ${input('rep', '담당자', q && q.repName)}${input('date', '실측일', q && q.measureDate, 'date')}
        ${input('total', '총 금액', price.totalPrice || '', 'number', lock)}${input('deposit', '계약금', price.depositPrice || '', 'number', lock)}
        <label class="field-label">상태<select id="of-status" class="input-control">${Object.keys(STATUS).map(k => `<option value="${k}" ${q && q.status === k ? 'selected' : ''}>${STATUS[k]}</option>`).join('')}</select></label>
      </div>
      <label class="field-label">메모<textarea id="of-memo" class="input-control" rows="3">${esc(q && q.memo)}</textarea></label>
      <div class="order-actions"><button type="button" class="btn-primary btn-sm" id="of-save">저장</button><button type="button" class="btn-outline btn-sm" id="of-cancel">닫기</button></div></div>`;
    box.style.display = 'block';
    document.getElementById('of-cancel').onclick = () => { box.style.display = 'none'; };
    document.getElementById('of-save').onclick = saveForm;
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveForm() {
    const val = id => document.getElementById('of-' + id).value.trim();
    if (!val('name')) return alert('고객명을 입력하세요.');
    const btn = document.getElementById('of-save');
    btn.disabled = true;
    const data = {
      customerName: val('name'), customerPhone: val('phone'), customerAddress: val('address'),
      siteName: val('site'), repName: val('rep'), measureDate: val('date'), memo: val('memo'), status: val('status')
    };
    try {
      const old = editing ? editing.pricing || {} : {};
      const total = Math.max(0, Number(val('total')) || 0);
      const deposit = Math.max(0, Number(val('deposit')) || 0);
      if (!editing || total !== (old.totalPrice || 0) || deposit !== (old.depositPrice || 0)) {
        data.pricing = { ...old, totalPrice: total, depositPrice: deposit, balancePrice: Math.max(0, total - deposit) };
        data.orderGrandTotal = total;
        data.orderGrandDeposit = deposit;
      }
      if (editing) {
        await api('/api/quotes/' + editing.id, 'PATCH', data);
      } else {
        const made = await api('/api/quotes', 'POST', { ...data, source: 'manual', spec: {} });
        if (data.status !== 'pending') await api('/api/quotes/' + made.quote.id, 'PATCH', { status: data.status });
      }
      document.getElementById('order-form').style.display = 'none';
      toast('저장했습니다.');
      await renderOrders();
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
    }
  }

  async function openFull(id) {
    return (await api('/api/quotes/' + id)).quote;
  }

  function drawOrders() {
    const list = document.getElementById('orders-list');
    const key = (document.getElementById('orders-search').value || '').trim();
    const shown = orders.filter(q => !key || [q.customer.name, q.customer.phone, q.customer.address, q.siteName].join(' ').includes(key));
    list.innerHTML = shown.length ? '' : '<div class="card" style="padding:24px; text-align:center;">등록된 내역이 없습니다.</div>';
    shown.forEach(q => {
      const hasDrawing = Array.isArray(q.items) && q.items.length > 0;
      const el = document.createElement('div');
      el.className = 'card order-row';
      el.innerHTML = `<div><strong>${esc(q.customer.name)}</strong> <span class="badge badge-${esc(q.status)}">${STATUS[q.status] || ''}</span>
          <div class="order-sub">${esc(q.customer.phone || '-')} · ${esc(q.siteName || q.customer.address || '-')}</div>
          <div class="order-sub">${q.measureDate ? '실측 ' + esc(q.measureDate) + ' · ' : ''}${esc(q.repName || '')} ${hasDrawing ? q.items.length + '개 품목' : '도면 없음'}</div>
          ${q.memo ? `<div class="order-sub">${esc(q.memo)}</div>` : ''}</div>
        <div class="order-price"><strong>${won(q.pricing && q.pricing.totalPrice)}</strong><div class="order-sub">계약금 ${won(q.pricing && q.pricing.depositPrice)}</div></div>
        <div class="order-actions">
          <button type="button" class="btn-primary btn-sm" data-a="studio">${hasDrawing ? '도면 열기' : '도면 설계 시작'}</button>
          <button type="button" class="btn-outline btn-sm" data-a="field">실측</button>
          <button type="button" class="btn-outline btn-sm" data-a="edit">수정</button>
          ${hasDrawing ? '<button type="button" class="btn-outline btn-sm" data-a="view">계약서</button><button type="button" class="btn-outline btn-sm" data-a="sms">문자</button>' : ''}
          ${q.status !== 'paid' ? '<button type="button" class="btn-outline btn-sm" data-a="paid">입금확인</button>' : ''}
          <button type="button" class="btn-outline btn-sm" data-a="del">삭제</button>
        </div>`;
      const act = {
        studio: async () => window.fianceApp.linkOrder(await openFull(q.id), 'studio'),
        field: async () => window.fianceApp.linkOrder(await openFull(q.id), 'field'),
        edit: () => openForm(q),
        view: () => window.open('/viewer.html?id=' + encodeURIComponent(q.id), '_blank'),
        sms: async () => window.fianceApp.openLinkResultModal(await openFull(q.id), location.hostname, location.port),
        paid: async () => {
          if (!confirm(`${q.customer.name} 계약금 입금을 확인할까요?`)) return;
          await api(`/api/quotes/${q.id}/payment`, 'POST', {});
          await renderOrders();
        },
        del: async () => {
          if (!confirm(`${q.customer.name} 내역을 삭제할까요? 되돌릴 수 없습니다.`)) return;
          await api('/api/quotes/' + q.id, 'DELETE');
          if (window.state.editingQuoteId === q.id) window.fianceApp.unlink();
          await renderOrders();
        }
      };
      el.querySelectorAll('[data-a]').forEach(b => {
        b.onclick = async () => {
          try {
            await act[b.dataset.a]();
          } catch (err) {
            alert(err.message);
          }
        };
      });
      list.appendChild(el);
    });
  }

  async function renderOrders() {
    try {
      const data = await api('/api/quotes');
      orders = data.quotes;
      const set = (id, t) => { document.getElementById(id).innerText = t; };
      set('kpi-total', data.stats.totalCount + '건');
      set('kpi-signed', data.stats.signedCount + '건');
      set('kpi-paid', data.stats.paidCount + '건');
      set('kpi-revenue', won(data.stats.totalRevenue));
      drawOrders();
    } catch (err) {
      toast(err.message);
    }
  }
  window.renderOrders = renderOrders;

  // ---------------------------------------------------------------
  // 문자 발송 설정
  // ---------------------------------------------------------------
  async function loadSmsConfig() {
    try {
      const cfg = await api('/api/sms/config');
      document.getElementById('sms-sender').value = cfg.sender;
      document.getElementById('sms-state').innerText = cfg.configured ? '설정됨' : '미설정';
    } catch (err) {
      console.error(err);
    }
  }

  function bindSms() {
    const val = id => document.getElementById(id).value.trim();
    document.getElementById('btn-save-sms').onclick = async () => {
      try {
        await api('/api/sms/config', 'POST', { apiKey: val('sms-key'), apiSecret: val('sms-secret'), sender: val('sms-sender') });
        document.getElementById('sms-key').value = '';
        document.getElementById('sms-secret').value = '';
        await loadSmsConfig();
        toast('문자 설정을 저장했습니다.');
      } catch (err) {
        alert(err.message);
      }
    };
    document.getElementById('btn-test-sms').onclick = async () => {
      const to = val('sms-test-to');
      if (!to || !confirm(to + ' 번호로 시험 문자를 보낼까요?')) return;
      const data = await window.fianceApp.sendSms(to, `[${window.fianceApp.getSettings().companyName || '피앙세가구'}] 시험 문자입니다.`);
      alert(data.success ? '발송이 접수되었습니다.' : data.message);
    };
  }

  // ---------------------------------------------------------------
  // 공장 산출식 요약
  // ---------------------------------------------------------------
  function setupFormula() {
    const view = document.getElementById('view-formula');
    const grid = document.getElementById('formula-layout-grid');
    if (!view || !grid) return;
    const tiles = [['std-grand-total', '고객 견적 (VAT 포함)'], ['comp-raw-total-cost', '제조 원가'], ['comp-profit-amount', '예상 마진'], ['comp-profit-margin', '마진율'], ['nesting-sheet-count', '필요 원장']];
    const bar = document.createElement('div');
    bar.className = 'formula-summary';
    bar.innerHTML = tiles.map(t => `<div class="kpi-card"><div class="kpi-title">${t[1]}</div><div class="kpi-value" id="sum-${t[0]}">-</div></div>`).join('');
    view.insertBefore(bar, grid);

    const prices = document.createElement('details');
    prices.className = 'formula-details';
    prices.innerHTML = '<summary>단가 설정</summary><div class="formula-price-grid"></div>';
    const priceGrid = prices.lastElementChild;
    const card = document.getElementById('formula-sink-main-w').closest('.card');
    ['formula-countertop-price', 'formula-door-price', 'formula-closet-install-price'].forEach(id => priceGrid.appendChild(document.getElementById(id).parentElement));
    const board = document.getElementById('formula-rawboard-price').parentElement.parentElement;
    priceGrid.appendChild(board);
    card.appendChild(prices);

    const fold = (id, title) => {
      const table = document.getElementById(id).closest('table');
      const box = document.createElement('details');
      box.className = 'formula-details';
      box.innerHTML = `<summary>${title}</summary>`;
      table.parentNode.insertBefore(box, table);
      box.appendChild(table);
    };
    fold('val-closet-calc', '산출 내역 보기');
    fold('comp-raw-sheet-cost', '원가 내역 보기');

    const sync = () => {
      tiles.forEach(t => {
        const from = document.getElementById(t[0]);
        const to = document.getElementById('sum-' + t[0]);
        if (from && to.textContent !== from.textContent.trim()) to.textContent = from.textContent.trim();
      });
      view.querySelectorAll('td[id^="val-"]').forEach(td => {
        td.parentElement.style.display = /^(-|0원)$/.test(td.textContent.trim()) ? 'none' : '';
      });
    };
    new MutationObserver(sync).observe(grid, { childList: true, subtree: true, characterData: true });
    sync();
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('btn-order-manual').onclick = () => openForm(null);
    document.getElementById('orders-search').oninput = drawOrders;
    bindSms();
    document.querySelectorAll('[data-nav="company"]').forEach(b => b.addEventListener('click', loadSmsConfig));
    setupFormula();
  });

  // ---------------------------------------------------------------
  // 작업 중인 값 자동 저장 / 복원
  // ---------------------------------------------------------------
  const DRAFT_FIELDS = ['field-site-name', 'field-client-name', 'field-client-phone', 'field-rep-name', 'field-measure-date', 'field-drain-pos', 'field-gas-pos', 'field-notes', 'cust-name', 'cust-phone', 'cust-address', 'sms-test-to'];
  let lastDraft = '';
  let lastImage = '';
  let draftBusy = false;

  function collectDraft() {
    const st = window.state;
    const fields = {};
    DRAFT_FIELDS.forEach(id => {
      const el = document.getElementById(id);
      if (el) fields[id] = el.value;
    });
    const nav = document.querySelector('[data-nav].active');
    return {
      items: st.items,
      activeItemIndex: st.activeItemIndex,
      editingQuoteId: st.editingQuoteId || null,
      sketchPlan: st.sketchPlan || null,
      formula: window.formulaDraft.get(),
      sketch: window.sketchDraft.get(),
      fields,
      view: nav ? nav.dataset.nav : 'studio'
    };
  }

  async function saveDraft() {
    if (draftBusy) return;
    const text = JSON.stringify(collectDraft());
    const image = window.sketchDraft.image();
    if (text === lastDraft && image === lastImage) return;
    draftBusy = true;
    try {
      const body = { draft: JSON.parse(text) };
      if (image !== lastImage) body.image = { src: image ? await window.sketchDraft.shrink() : '' };
      await api('/api/draft', 'POST', body);
      lastDraft = text;
      lastImage = image;
    } catch (err) {
      console.error('자동 저장 실패:', err.message);
    } finally {
      draftBusy = false;
    }
  }

  async function startDraft() {
    while (!(window.fianceApp && window.fianceApp.ready)) await new Promise(r => setTimeout(r, 100));
    let saved;
    try {
      saved = await api('/api/draft');
    } catch (err) {
      toast('저장된 작업을 불러오지 못했습니다. 새로고침해주세요.');
      return;
    }
    const d = saved.draft;
    try {
      if (Array.isArray(d.items) && d.items.length) window.fianceApp.restoreItems(d.items, d.activeItemIndex);
      if (d.formula) window.formulaDraft.set(d.formula);
      const image = saved.image.src || '';
      if (d.sketch && (d.sketch.items.length || image)) window.sketchDraft.set(d.sketch, image);
      Object.keys(d.fields || {}).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = d.fields[id];
      });
      window.state.sketchPlan = d.sketchPlan || null;
      if (d.editingQuoteId) {
        const res = await fetch('/api/quotes/' + d.editingQuoteId);
        const json = await res.json();
        if (json.success) {
          window.state.editingQuoteId = d.editingQuoteId;
          window.fianceApp.showLinked(json.quote);
        }
      }
      if (d.view && d.view !== 'studio') window.switchView(d.view);
    } catch (err) {
      console.error('작업 복원 실패:', err);
      toast('저장된 작업을 불러오지 못했습니다. 새로고침해주세요.');
      return;
    }
    lastDraft = JSON.stringify(collectDraft());
    lastImage = window.sketchDraft.image();
    setInterval(saveDraft, 1500);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveDraft();
    });
  }

  // 사업자 정보와 단가 설정은 값을 바꾸면 바로 저장
  function autoSave(viewId, buttonId, match) {
    let timer;
    const queue = e => {
      if (!e.target.closest(match)) return;
      clearTimeout(timer);
      timer = setTimeout(() => document.getElementById(buttonId).click(), 500);
    };
    const view = document.getElementById(viewId);
    view.addEventListener('change', queue);
    view.addEventListener('click', e => {
      if (e.target.closest('.f-del, #btn-add-fixed-item')) {
        clearTimeout(timer);
        timer = setTimeout(() => document.getElementById(buttonId).click(), 500);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    autoSave('view-company', 'btn-save-biz-info', '[id^="biz-"]');
    autoSave('view-settings', 'btn-save-settings', 'input');
    startDraft();
  });
})();
