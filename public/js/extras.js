/**
 * extras.js - 스케치 도면, 문자 설정, 산출식 요약, 작업 자동 저장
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
      location.href = '/admin';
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
      const data = await window.woodpeckerApp.sendSms(to, `[${window.woodpeckerApp.getSettings().companyName || 'Woodpecker'}] 시험 문자입니다.`);
      alert(data.success ? '발송이 접수되었습니다.' : data.message);
    };
  }

  // W·F 업체 로그인 비밀번호 (대표만)
  async function loadRoles() {
    if (window.WP_ROLE && window.WP_ROLE !== 'admin') return;
    try {
      const r = await api('/api/roles');
      ['w', 'f'].forEach(k => {
        const el = document.getElementById(`role-${k}-state`);
        if (el) el.textContent = r[k] ? '설정됨' : '미설정';
      });
    } catch (err) { console.error(err); }
  }

  function bindRoles() {
    document.querySelectorAll('[data-role-save]').forEach(b => b.addEventListener('click', async () => {
      const k = b.dataset.roleSave;
      const input = document.getElementById(`role-${k}-pass`);
      if (!input.value) return toast('비밀번호를 넣어주세요.');
      try {
        await api('/api/roles', 'POST', { role: k, password: input.value });
        input.value = '';
        await loadRoles();
        toast(`${k.toUpperCase()} 업체 비밀번호를 저장했습니다.`);
      } catch (err) { alert(err.message); }
    }));
    document.querySelectorAll('[data-role-clear]').forEach(b => b.addEventListener('click', async () => {
      const k = b.dataset.roleClear;
      if (!confirm(`${k.toUpperCase()} 업체 로그인을 끌까요? (그 비밀번호로는 못 들어옵니다)`)) return;
      try {
        await api('/api/roles', 'POST', { role: k, password: '' });
        await loadRoles();
        toast('껐습니다.');
      } catch (err) { alert(err.message); }
    }));
  }

  // F 업체(제작사) 비공개 정보 (대표만)
  async function loadPartner() {
    if (window.WP_ROLE && window.WP_ROLE !== 'admin') return;
    try {
      const r = await api('/api/partner');
      document.querySelectorAll('[data-partner]').forEach(el => { el.value = r.partner[el.dataset.partner] || ''; });
      const bk = document.getElementById('partner-backup');
      if (bk) {
        const b = r.backup;
        const names = { companyName: '상호', companyOwner: '대표자', bankHolder: '예금주', sealTextTop: '직인 윗줄', sealTextBot: '직인 아랫줄' };
        bk.textContent = b ? '예전에 화면에 보이던 값 (Woodpecker로 바꾸며 보관): ' + Object.keys(b).map(k => `${names[k] || k} ${b[k]}`).join(' · ') : '';
      }
    } catch (err) { console.error(err); }
  }

  function bindPartner() {
    const btn = document.getElementById('btn-save-partner');
    if (!btn) return;
    btn.onclick = async () => {
      const body = {};
      document.querySelectorAll('[data-partner]').forEach(el => { body[el.dataset.partner] = el.value; });
      try {
        await api('/api/partner', 'POST', body);
        toast('F 업체 정보를 저장했습니다. (대표만 보임)');
      } catch (err) { alert(err.message); }
    };
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindSms();
    bindPartner();
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-nav="company"]')) loadPartner(); });
    bindRoles();
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-nav="company"]')) loadRoles(); });
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-nav="company"]')) loadSmsConfig(); });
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
    const curView = window.getCurrentView ? window.getCurrentView() : 'orders';
    return {
      items: st.items,
      activeItemIndex: st.activeItemIndex,
      editingQuoteId: st.editingQuoteId || null,
      sketchPlan: st.sketchPlan || null,
      formula: window.formulaDraft.get(),
      sketch: window.sketchDraft.get(),
      fields,
      view: curView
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
    while (!(window.woodpeckerApp && window.woodpeckerApp.ready)) await new Promise(r => setTimeout(r, 100));
    let saved;
    try {
      saved = await api('/api/draft');
    } catch (err) {
      toast('저장된 작업을 불러오지 못했습니다. 새로고침해주세요.');
      return;
    }
    const d = saved.draft;
    try {
      if (Array.isArray(d.items) && d.items.length) window.woodpeckerApp.restoreItems(d.items, d.activeItemIndex);
      // 산출표는 저장 버튼으로만 고객에 저장 → 새로고침하면 저장된 값으로 돌아감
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
          window.woodpeckerApp.showLinked(json.quote);
          window.formulaDraft.load(json.quote.rough && json.quote.rough.formula, d.editingQuoteId);
        }
      }
      window.switchView(d.view || 'orders');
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
