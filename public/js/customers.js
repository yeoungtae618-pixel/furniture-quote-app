/**
 * customers.js - 고객 관리
 * 고객 한 건이 상담 → 실측(사진 도면) → 견적 → 계약 → 계약금 → 시공 → 잔금 → 완료 로 이어지고,
 * 언제든 보류(다시 연락할 날) / 미진행(사유)으로 빼거나 다시 진행할 수 있다.
 * 시공일은 '시공 일정' 달력에서 한눈에 본다.
 */
(function () {
  const esc = v => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
  const won = n => (Number(n) || 0).toLocaleString() + '원';
  const toast = msg => window.showToast && window.showToast(msg);

  // ---------- 확정 계약서 원본(PDF·사진)을 쪽 이미지로 바꿔 고객 건에 붙이기 ----------
  function loadScript(src) {
    return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('불러오기 실패: ' + src)); document.head.appendChild(s); });
  }
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  async function pdfToPages(file) {
    if (!window.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 20); i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 1400 / base.width });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: cx, viewport: vp }).promise;
      out.push(c.toDataURL('image/jpeg', 0.85));
    }
    return out;
  }
  function imageToPage(file) {
    return new Promise((ok, fail) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = Math.min(1400, img.naturalWidth), h = Math.round(img.naturalHeight * w / img.naturalWidth);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('이미지를 읽지 못했습니다: ' + file.name)); };
      img.src = url;
    });
  }
  function pickContractDoc(q) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'application/pdf,image/*'; inp.multiple = true;
    inp.onchange = async () => {
      const files = Array.from(inp.files || []);
      if (!files.length) return;
      toast('계약서를 읽는 중...');
      try {
        let pages = [];
        for (const f of files) {
          if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) pages = pages.concat(await pdfToPages(f));
          else pages.push(await imageToPage(f));
        }
        if (pages.length > 20) pages = pages.slice(0, 20);
        await api(`/api/quotes/${encodeURIComponent(q.id)}/contract-doc`, 'PUT', { name: files.map(f => f.name).join(', '), pages });
        current = (await api('/api/quotes/' + q.id)).quote;
        drawDetail();
        toast(`계약서 원본 ${pages.length}쪽을 붙였습니다. '계약서'로 고객 화면을 확인하세요.`);
      } catch (err) { alert('계약서 원본 붙이기 실패: ' + err.message); }
    };
    inp.click();
  }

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

  const FLOW = [
    ['lead', '상담'], ['measure', '실측'], ['quote', '견적'], ['contract', '계약'],
    ['deposit', '계약금'], ['install', '시공'], ['balance', '잔금'], ['done', '완료']
  ];
  const FLOW_KEYS = FLOW.map(f => f[0]);
  const LABEL = Object.fromEntries([...FLOW, ['hold', '보류'], ['drop', '미진행']]);
  const NEXT = {
    lead: '사진 도면 또는 견적 작성',
    measure: '견적 작성',
    quote: '계약',
    contract: '계약금 확인',
    deposit: '시공일 정하기',
    install: '시공 후 잔금 확인',
    balance: '완료 처리'
  };

  let customers = [];
  let counts = {};
  let filter = 'active';
  let current = null;

  const total = q => Number(q.orderGrandTotal || (q.pricing && q.pricing.totalPrice) || 0);
  const deposit = q => Number(q.orderGrandDeposit || (q.pricing && q.pricing.depositPrice) || 0);
  const hasQuote = q => Array.isArray(q.items) && q.items.length > 0 && q.source !== 'manual';
  const shortDate = d => {
    if (!d) return '';
    const [y, m, day] = String(d).slice(0, 10).split('-');
    return `${Number(m)}/${Number(day)}`;
  };
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  function info(q) {
    if (q.stage === 'hold') return q.holdUntil ? `다시 연락 ${shortDate(q.holdUntil)}` : '보류';
    if (q.stage === 'drop') return q.dropReason ? `사유: ${q.dropReason}` : '미진행';
    if (q.stage === 'install' && q.installDate) return `시공 ${shortDate(q.installDate)}`;
    if (q.stage === 'done') return q.completedAt ? `완료 ${shortDate(q.completedAt)}` : '완료';
    return NEXT[q.stage] ? `다음: ${NEXT[q.stage]}` : '';
  }

  function badge(stage) {
    return `<span class="cx-badge st-${esc(stage)}">${esc(LABEL[stage] || stage)}</span>`;
  }

  // ---------------------------------------------------------------
  // 목록
  // ---------------------------------------------------------------
  async function load() {
    try {
      const data = await api('/api/quotes');
      customers = data.quotes;
      counts = data.stats.stageCounts || {};
      drawFilters();
      drawList();
      if (window.woodpeckerApp && window.woodpeckerApp.renderCustomerPicker) window.woodpeckerApp.renderCustomerPicker();
      if (document.getElementById('view-schedule').style.display !== 'none') renderCalendar();
    } catch (err) {
      toast(err.message);
    }
  }

  function inFilter(q) {
    if (filter === 'all') return true;
    if (filter === 'active') return FLOW_KEYS.includes(q.stage) && q.stage !== 'done';
    return q.stage === filter;
  }

  function drawFilters() {
    const active = FLOW_KEYS.filter(k => k !== 'done').reduce((n, k) => n + (counts[k] || 0), 0);
    const chips = [['active', '진행 중', active], ...FLOW.map(([k, l]) => [k, l, counts[k] || 0]),
      ['hold', '보류', counts.hold || 0], ['drop', '미진행', counts.drop || 0], ['all', '전체', customers.length]];
    const box = document.getElementById('cx-filters');
    box.innerHTML = chips.map(([k, l, n]) =>
      `<button type="button" class="cx-chip${filter === k ? ' active' : ''}${n ? '' : ' empty'}" data-f="${k}">${l}<b>${n}</b></button>`).join('');
    box.querySelectorAll('[data-f]').forEach(b => {
      b.onclick = () => { filter = b.dataset.f; drawFilters(); drawList(); };
    });
  }

  function sortKey(q) {
    if (q.stage === 'hold') return q.holdUntil || '9999';
    if (q.stage === 'install') return q.installDate || '9999';
    return '';
  }

  function rowHtml(q) {
    return `<button type="button" class="cx-row" data-id="${esc(q.id)}">
      <span class="cx-row-main"><strong>${esc(q.customer.name)}</strong>${badge(q.stage)}</span>
      <span class="cx-row-amt">${total(q) ? won(total(q)) : ''}</span>
      <span class="cx-row-sub">${esc(q.customer.phone || '-')}${q.siteName || q.customer.address ? ' · ' + esc(q.siteName || q.customer.address) : ''}</span>
      <span class="cx-row-next">${esc(info(q))}</span>
    </button>`;
  }

  function drawList() {
    const key = (document.getElementById('cx-search').value || '').trim();
    const shown = customers
      .filter(inFilter)
      .filter(q => !key || [q.customer.name, q.customer.phone, q.customer.address, q.siteName, q.memo].join(' ').includes(key))
      .sort((a, b) => {
        const ka = sortKey(a), kb = sortKey(b);
        if (ka || kb) return ka.localeCompare(kb);
        return String(b.stageAt || b.updatedAt || b.createdAt).localeCompare(String(a.stageAt || a.updatedAt || a.createdAt));
      });
    const list = document.getElementById('cx-list');
    list.innerHTML = shown.length ? shown.map(q => `<div class="cx-row-wrap">${rowHtml(q)}<button type="button" class="cx-row-del" data-del="${esc(q.id)}" aria-label="${esc(q.customer.name)} 삭제">삭제</button></div>`).join('') : '<div class="cx-empty">해당하는 고객이 없습니다.</div>';
    list.querySelectorAll('.cx-row').forEach(r => { r.onclick = () => open(r.dataset.id); });
    list.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = async () => {
        const q = customers.find(x => x.id === b.dataset.del);
        if (q && await deleteCustomer(q)) load();
      };
    });
  }

  // 고객 삭제: 진행 정도에 따라 경고를 붙여 확인받고 지운다
  async function deleteCustomer(q) {
    const warn = [];
    if (q.signature || q.signedAt) warn.push('계약서 서명이 된 고객입니다.');
    if (q.po) warn.push('FIANCE 가구에 발주가 들어간 고객입니다.');
    if (q.paidAt || q.depositPaidAt) warn.push('계약금 입금 기록이 있습니다.');
    const msg = `${q.customer.name} 고객을 삭제할까요?\n\n${warn.length ? '⚠ ' + warn.join('\n⚠ ') + '\n\n' : ''}견적·계약서·사진·진행 기록이 함께 지워지고 되돌릴 수 없습니다.`;
    if (!confirm(msg)) return false;
    if (warn.length && !confirm('정말 삭제할까요? 한 번 더 확인합니다.')) return false;
    try {
      await api('/api/quotes/' + q.id, 'DELETE');
      if (window.state && window.state.editingQuoteId === q.id && window.woodpeckerApp) window.woodpeckerApp.unlink();
      return true;
    } catch (err) { alert(err.message); return false; }
  }

  // ---------------------------------------------------------------
  // 고객 등록
  // ---------------------------------------------------------------
  function openNew(onMade) {
    const box = document.getElementById('cx-detail');
    box.innerHTML = `<div class="cx-panel" role="dialog" aria-label="고객 등록">
      <div class="cx-head"><strong>고객 등록</strong><button type="button" class="cx-x" data-close aria-label="닫기">×</button></div>
      <div class="cx-body">
        <div class="cx-form">
          ${field('n-name', '이름', '', 'text', 'required')}
          ${field('n-phone', '휴대전화', '', 'tel')}
          ${field('n-address', '시공 주소', '')}
          ${field('n-site', '현장명', '')}
        </div>
        <label class="cx-label">메모<textarea id="n-memo" class="input-control" rows="3"></textarea></label>
        <div class="cx-actions"><button type="button" class="btn-primary" id="n-save">등록</button></div>
      </div></div>`;
    show(box);
    document.getElementById('n-name').focus();
    document.getElementById('n-save').onclick = async () => {
      const val = id => document.getElementById(id).value.trim();
      if (!val('n-name')) return alert('이름을 입력하세요.');
      try {
        const made = await api('/api/quotes', 'POST', {
          customerName: val('n-name'), customerPhone: val('n-phone'), customerAddress: val('n-address'),
          siteName: val('n-site'), memo: val('n-memo'), source: 'manual', spec: {}
        });
        await load();
        if (typeof onMade === 'function') { close(); onMade(made.quote); } else open(made.quote.id);
      } catch (err) {
        alert(err.message);
      }
    };
  }

  // ---------------------------------------------------------------
  // 고객 카드
  // ---------------------------------------------------------------
  function field(id, label, val, type, extra) {
    return `<label class="cx-label">${label}<input id="${id}" type="${type || 'text'}" class="input-control" value="${esc(val)}" ${extra || ''}></label>`;
  }

  function show(box) {
    box.classList.add('open');
    box.setAttribute('aria-hidden', 'false');
    box.onclick = e => { if (e.target === box || e.target.closest('[data-close]')) close(); };
  }

  function close() {
    const box = document.getElementById('cx-detail');
    box.classList.remove('open');
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '';
    current = null;
  }

  async function open(id) {
    try {
      current = (await api('/api/quotes/' + id)).quote;
    } catch (err) {
      return alert(err.message);
    }
    drawDetail();
  }

  async function patch(data, quiet) {
    try {
      current = (await api('/api/quotes/' + current.id, 'PATCH', data)).quote;
      const idx = customers.findIndex(c => c.id === current.id);
      if (idx >= 0) customers[idx] = current;
      if (!quiet) drawDetail();
      load();
      return true;
    } catch (err) {
      alert(err.message);
      return false;
    }
  }

  function actionButtons(q) {
    const b = (act, label, primary) => `<button type="button" class="${primary ? 'btn-primary' : 'btn-outline'}" data-act="${act}">${label}</button>`;
    switch (q.stage) {
      case 'lead': return b('sketch', '사진 도면', true) + b('studio', '견적 작성');
      case 'measure': return b('studio', '견적 작성', true) + b('sketch', '사진 도면 보기');
      case 'quote': return b('send', '계약서 보내기', true) + b('studio', '견적 열기') + b('contract', '계약 완료로');
      case 'contract': return b('paid', '계약금 입금 확인', true) + b('view', '계약서 보기');
      case 'deposit': return b('pickDate', '시공일 정하기', true) + b('view', '계약서 보기');
      case 'install': return b('balance', '잔금 입금 확인', true) + b('pickDate', '시공일 변경');
      case 'balance': return b('done', '완료', true);
      case 'done': return b('view', '계약서 보기');
      case 'hold':
      case 'drop': return b('resume', '다시 진행', true);
      default: return '';
    }
  }

  function lastFlowStage(q) {
    const hist = (q.history || []).slice().reverse();
    const h = hist.find(x => FLOW_KEYS.includes(x.stage));
    return h ? h.stage : (hasQuote(q) ? 'quote' : 'lead');
  }

  function drawDetail() {
    const q = current;
    if (!q) return;
    const box = document.getElementById('cx-detail');
    const idx = FLOW_KEYS.indexOf(q.stage);
    const off = !FLOW_KEYS.includes(q.stage);
    const base = off ? FLOW_KEYS.indexOf(lastFlowStage(q)) : idx;
    const steps = FLOW.map(([k, l], i) =>
      `<li class="${i < base || (i === base && off) ? 'done' : ''}${i === idx ? ' now' : ''}"><button type="button" data-stage="${k}">${l}</button></li>`).join('');
    const sideNote = q.stage === 'hold'
      ? `<div class="cx-side">보류${q.holdUntil ? ' · 다시 연락 ' + esc(q.holdUntil) : ''}</div>`
      : q.stage === 'drop' ? `<div class="cx-side">미진행${q.dropReason ? ' · ' + esc(q.dropReason) : ''}</div>` : '';
    const hist = (q.history || []).slice().reverse().map(h =>
      `<li><span>${esc(String(h.at).slice(0, 10))}</span>${esc(LABEL[h.stage] || h.stage)}${h.note ? ' · ' + esc(h.note) : ''}</li>`).join('');
    const t = total(q), d = deposit(q);

    box.innerHTML = `<div class="cx-panel" role="dialog" aria-label="고객 카드">
      <div class="cx-head"><strong>${esc(q.customer.name)}</strong>${badge(q.stage)}<button type="button" class="cx-x" data-close aria-label="닫기">×</button></div>
      <div class="cx-body">
        <ol class="cx-steps">${steps}</ol>
        ${sideNote}
        <div class="cx-actions">${actionButtons(q)}</div>
        <div class="cx-inline" id="cx-inline"></div>

        <div class="cx-section">고객 정보 <span class="cx-saved" id="cx-saved"></span></div>
        <div class="cx-form">
          ${field('c-name', '이름', q.customer.name)}
          ${field('c-phone', '휴대전화', q.customer.phone, 'tel')}
          ${field('c-address', '시공 주소', q.customer.address)}
          ${field('c-site', '현장명', q.siteName)}
          ${field('c-rep', '담당자', q.repName)}
          ${field('c-measure', '실측일', q.measureDate, 'date')}
          ${field('c-install', '시공일', q.installDate, 'date')}
        </div>
        <label class="cx-label">메모<textarea id="c-memo" class="input-control" rows="3">${esc(q.memo)}</textarea></label>
        ${q.stage === 'done' ? `<label class="cx-label">A/S 기록<textarea id="c-as" class="input-control" rows="3">${esc(q.asMemo)}</textarea></label>` : ''}

        <div class="cx-section">금액</div>
        <div class="cx-money">
          <div><span>합계</span><b>${t ? won(t) : '-'}</b></div>
          <div><span>계약금</span><b>${d ? won(d) : '-'}</b></div>
          <div><span>잔금</span><b>${t ? won(Math.max(0, t - d)) : '-'}</b></div>
        </div>

        <div class="cx-section">바로 가기</div>
        <div class="cx-links">
          <button type="button" class="btn-outline btn-sm" data-act="sketch">사진 도면</button>
          <button type="button" class="btn-outline btn-sm" data-act="formula">산출표·가견적</button>
          <button type="button" class="btn-outline btn-sm" data-act="studio">본견적</button>
          <button type="button" class="btn-outline btn-sm" data-act="field">현장 실측</button>
          ${hasQuote(q) || q.contractDoc ? '<button type="button" class="btn-outline btn-sm" data-act="view">계약서</button>' : ''}
          ${hasQuote(q) ? '<button type="button" class="btn-outline btn-sm" data-act="send">문자</button>' : ''}
          ${(hasQuote(q) || q.contractDoc) && !q.signatureImage ? '<button type="button" class="btn-outline btn-sm" data-act="sign">서명 받기(링크 보내기)</button>' : ''}
          ${!q.signatureImage ? `<button type="button" class="btn-outline btn-sm" data-act="docUpload">${q.contractDoc ? '계약서 원본 바꾸기' : '계약서 원본 붙이기(PDF)'}</button>` : ''}
          ${q.contractDoc && !q.signatureImage ? '<button type="button" class="btn-outline btn-sm" data-act="docRemove">원본 빼기</button>' : ''}
          ${q.signedPdfAt ? '<button type="button" class="btn-outline btn-sm" data-act="pdf">서명본 PDF</button>' : ''}
        </div>

        <div class="cx-section">상태 변경</div>
        <div class="cx-links">
          ${q.stage !== 'hold' ? '<button type="button" class="btn-outline btn-sm" data-act="hold">보류</button>' : ''}
          ${q.stage !== 'drop' ? '<button type="button" class="btn-outline btn-sm" data-act="drop">미진행</button>' : ''}
          <button type="button" class="btn-outline btn-sm cx-danger" data-act="delete">삭제</button>
        </div>

        <div class="cx-section">기록</div>
        <ul class="cx-history">${hist || '<li>기록 없음</li>'}</ul>
      </div></div>`;
    show(box);
    bindDetail();
  }

  function inline(html, onOk) {
    const box = document.getElementById('cx-inline');
    box.innerHTML = html + '<div class="cx-actions"><button type="button" class="btn-primary btn-sm" data-ok>확인</button><button type="button" class="btn-outline btn-sm" data-cancel>취소</button></div>';
    box.querySelector('input, textarea').focus();
    box.querySelector('[data-cancel]').onclick = () => { box.innerHTML = ''; };
    box.querySelector('[data-ok]').onclick = onOk;
  }

  function bindDetail() {
    const q = current;
    const box = document.getElementById('cx-detail');

    // 고객 정보: 칸을 벗어나면 바로 저장
    const map = {
      'c-name': 'customerName', 'c-phone': 'customerPhone', 'c-address': 'customerAddress', 'c-site': 'siteName',
      'c-rep': 'repName', 'c-measure': 'measureDate', 'c-install': 'installDate', 'c-memo': 'memo', 'c-as': 'asMemo'
    };
    const signedLock = !!(q.signatureImage || q.contractSnapshot);
    Object.keys(map).forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      // 서명된 계약: 고객 정보·현장명은 잠금 (계약서 내용)
      if (signedLock && ['c-name', 'c-phone', 'c-address', 'c-site'].includes(id)) {
        el.readOnly = true; el.title = '고객이 서명한 계약이라 바꿀 수 없습니다.'; el.style.background = '#f3f3f3';
        return;
      }
      el.addEventListener('change', async () => {
        if (id === 'c-name' && !el.value.trim()) { el.value = q.customer.name; return; }
        const redraw = id === 'c-install';
        if (await patch({ [map[id]]: el.value.trim() }, !redraw)) {
          const s = document.getElementById('cx-saved');
          if (s) { s.textContent = '저장됨'; setTimeout(() => { s.textContent = ''; }, 1500); }
          if (id === 'c-name') box.querySelector('.cx-head strong').textContent = el.value.trim();
        }
      });
    });

    // 진행 단계를 직접 누르면 그 단계로
    box.querySelectorAll('[data-stage]').forEach(btn => {
      btn.onclick = () => {
        const st = btn.dataset.stage;
        if (st === q.stage) return;
        if (confirm(`'${LABEL[st]}' 단계로 바꿀까요?`)) patch({ stage: st, stageNote: '직접 변경' });
      };
    });

    const act = {
      sketch: () => goTo('sketch'),
      formula: () => goTo('formula'),
      studio: () => goTo('studio'),
      field: () => goTo('field'),
      view: () => window.open('/viewer.html?id=' + encodeURIComponent(q.id), '_blank'),
      sign: () => { if (window.WFlow && window.WFlow.sendContract) window.WFlow.sendContract(q, null); },
      pdf: () => window.open('/api/quotes/' + encodeURIComponent(q.id) + '/signed.pdf', '_blank'),
      docUpload: () => pickContractDoc(q),
      docRemove: async () => {
        if (!confirm('붙인 계약서 원본을 뺄까요? (앱 기본 계약서 양식으로 돌아갑니다)')) return;
        try {
          await api(`/api/quotes/${encodeURIComponent(q.id)}/contract-doc`, 'DELETE');
          current = (await api('/api/quotes/' + q.id)).quote;
          drawDetail(); toast('원본을 뺐습니다.');
        } catch (err) { alert(err.message); }
      },
      send: () => window.woodpeckerApp.openLinkResultModal(q, location.hostname, location.port),
      contract: () => confirm('계약 완료로 바꿀까요? (고객 서명 없이 직접 처리)') && patch({ stage: 'contract', stageNote: '직접 처리' }),
      paid: async () => {
        if (!confirm('계약금 입금을 확인할까요?')) return;
        try {
          current = (await api(`/api/quotes/${q.id}/payment`, 'POST', {})).quote;
          current = (await api('/api/quotes/' + q.id)).quote;
          drawDetail();
          load();
        } catch (err) { alert(err.message); }
      },
      pickDate: () => inline(`<label class="cx-label">시공일<input type="date" id="i-date" class="input-control" value="${esc(q.installDate || today())}"></label>`, () => {
        const v = document.getElementById('i-date').value;
        if (!v) return alert('날짜를 고르세요.');
        patch({ installDate: v });
      }),
      balance: () => confirm('잔금 입금을 확인할까요?') && patch({ stage: 'balance', stageNote: '잔금 입금' }),
      done: () => confirm('완료로 바꿀까요?') && patch({ stage: 'done' }),
      hold: () => inline(`<label class="cx-label">다시 연락할 날<input type="date" id="i-hold" class="input-control" value="${esc(q.holdUntil || '')}"></label>`, () => {
        patch({ stage: 'hold', holdUntil: document.getElementById('i-hold').value, stageNote: '보류' });
      }),
      drop: () => inline(`<label class="cx-label">사유<input type="text" id="i-drop" class="input-control" value="${esc(q.dropReason || '')}" placeholder="예: 가격, 다른 업체"></label>`, () => {
        patch({ stage: 'drop', dropReason: document.getElementById('i-drop').value.trim(), stageNote: document.getElementById('i-drop').value.trim() });
      }),
      resume: () => patch({ stage: lastFlowStage(q), stageNote: '다시 진행' }),
      delete: async () => {
        if (!(await deleteCustomer(q))) return;
        close();
        load();
      }
    };
    box.querySelectorAll('[data-act]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await act[btn.dataset.act]();
        } catch (err) {
          alert(err.message);
        }
      };
    });
  }

  // 고객을 연결: 사진 도면 · 산출표 · 본견적이 모두 그 고객 것으로 바뀜
  async function linkCustomer(q, view) {
    window.woodpeckerApp.linkOrder(q, view);
    if (window.sketchDraft) {
      let src = '';
      try { src = (await api(`/api/quotes/${q.id}/photo`)).src; } catch (e) { src = ''; }
      const plan = q.sketch || {};
      window.sketchDraft.set({
        room: plan.room || { width: 4500, depth: 3600, ceilingHeight: 2350 },
        items: plan.items || [],
        imageName: src ? '저장된 사진' : '',
        made: Boolean(plan.items && plan.items.length)
      }, src);
    }
  }

  async function goTo(view) {
    const q = current;
    close();
    await linkCustomer(q, view);
  }

  async function linkTo(id, view) {
    let q = customers.find(x => x.id === id);
    try { q = (await api('/api/quotes/' + id)).quote; } catch (e) { /* 목록 값으로 진행 */ }
    if (!q) return toast('고객을 찾을 수 없습니다.');
    await linkCustomer(q, view);
    toast(`${q.customer.name} 고객으로 바꿨습니다.`);
  }

  // 사진 도면에서 '만들기'를 누르면 연결된 고객에 도면과 사진 저장
  let sketchTimer = null;
  function saveSketch(id, plan) {
    clearTimeout(sketchTimer);
    sketchTimer = setTimeout(async () => {
      try {
        await api('/api/quotes/' + id, 'PATCH', { sketch: plan });
        const src = window.sketchDraft && window.sketchDraft.image() ? await window.sketchDraft.shrink() : '';
        if (src) await api(`/api/quotes/${id}/photo`, 'PUT', { src });
        toast('고객에 사진 도면을 저장했습니다.');
        load();
      } catch (err) {
        // 계약 이후에는 도면을 바꿀 수 없음 → 조용히 넘어감
        if (!/바꿀 수 없습니다/.test(err.message)) toast('사진 도면 저장 실패: ' + err.message);
      }
    }, 800);
  }

  // ---------------------------------------------------------------
  // 시공 일정 달력
  // ---------------------------------------------------------------
  let calMonth = null;

  function renderCalendar() {
    if (!calMonth) {
      const n = new Date();
      calMonth = new Date(n.getFullYear(), n.getMonth(), 1);
    }
    const y = calMonth.getFullYear(), m = calMonth.getMonth();
    document.getElementById('cal-title').textContent = `${y}년 ${m + 1}월`;
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const key = d => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const byDay = {};
    customers.forEach(q => {
      if (q.installDate && q.stage !== 'drop') (byDay[q.installDate] = byDay[q.installDate] || []).push(['install', q]);
      if (q.stage === 'hold' && q.holdUntil) (byDay[q.holdUntil] = byDay[q.holdUntil] || []).push(['call', q]);
    });
    const t = today();
    let html = ['일', '월', '화', '수', '목', '금', '토'].map(w => `<div class="cal-w">${w}</div>`).join('');
    for (let i = 0; i < first; i++) html += '<div class="cal-d blank"></div>';
    for (let d = 1; d <= days; d++) {
      const k = key(d);
      const ev = (byDay[k] || []).map(([type, q]) =>
        `<button type="button" class="cal-ev ${type}" data-id="${esc(q.id)}">${type === 'call' ? '연락 ' : ''}${esc(q.customer.name)}</button>`).join('');
      html += `<div class="cal-d${k === t ? ' today' : ''}"><span class="cal-n">${d}</span>${ev}</div>`;
    }
    const grid = document.getElementById('cal-grid');
    grid.innerHTML = html;
    grid.querySelectorAll('.cal-ev').forEach(b => { b.onclick = () => open(b.dataset.id); });

    const waiting = customers.filter(q => ['contract', 'deposit'].includes(q.stage) && !q.installDate);
    const side = document.getElementById('cal-unscheduled');
    side.innerHTML = waiting.length ? waiting.map(rowHtml).join('') : '<div class="cx-empty">없음</div>';
    side.querySelectorAll('.cx-row').forEach(r => { r.onclick = () => open(r.dataset.id); });
  }

  function moveMonth(diff) {
    calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + diff, 1);
    renderCalendar();
  }

  window.CustomerHub = { open, load, saveSketch, renderCalendar, linkTo, openNew, list: () => customers };

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('cx-search').addEventListener('input', drawList);
    document.getElementById('cx-new').onclick = openNew;
    document.getElementById('cal-prev').onclick = () => moveMonth(-1);
    document.getElementById('cal-next').onclick = () => moveMonth(1);
    document.getElementById('cal-today').onclick = () => { calMonth = null; renderCalendar(); };
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.getElementById('cx-detail').classList.contains('open')) close();
    });
    load();
  });
})();
