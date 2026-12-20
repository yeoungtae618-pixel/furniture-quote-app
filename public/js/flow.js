/**
 * flow.js - W·F 업체 발주 흐름 화면
 *  W: 가견적 → [발주서 보내기] → 계약(확정서 받으면 계약서 발송, 서명·계약금 확인) → 리뷰
 *  F: 실측(발주 받은 건) → 실견적·일정(발주 확정서 보내기) → 제작 → 시공 → 사후관리
 */
(function () {
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
  const won = n => `${Math.round(Number(n) || 0).toLocaleString()}원`;
  const day = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };
  const toast = m => (window.showToast ? window.showToast(m) : alert(m));
  let quotes = [];

  async function api(url, method, body) {
    const res = await fetch(url, {
      method: method || 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.status === 401) { location.href = '/admin'; throw new Error('로그인이 필요합니다.'); }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(json.message || '요청 실패');
    return json;
  }

  async function load() {
    const json = await api('/api/quotes');
    quotes = json.quotes || [];
    return quotes;
  }

  // ---------- 모달 ----------
  function modal(title, bodyHtml) {
    let box = document.getElementById('flow-modal');
    if (!box) {
      box = document.createElement('div');
      box.id = 'flow-modal';
      box.className = 'modal-backdrop';
      document.body.appendChild(box);
      box.addEventListener('click', e => { if (e.target === box) close(); });
    }
    box.innerHTML = `<div class="modal-window flow-modal"><div class="modal-header"><h3 class="modal-title">${esc(title)}</h3><button type="button" class="modal-close" data-close>&times;</button></div>${bodyHtml}</div>`;
    box.style.display = 'flex';
    box.querySelector('[data-close]').onclick = close;
    return box;
  }
  function close() {
    const box = document.getElementById('flow-modal');
    if (box) box.style.display = 'none';
  }

  // ---------- W: 발주서 보내기 (가견적 화면에서) ----------
  async function sendPo() {
    const app = window.woodpeckerApp;
    const cust = app && app.linkedCustomer && app.linkedCustomer();
    const id = window.state && window.state.editingQuoteId;
    if (!cust || !id) {
      toast('위에서 고객을 먼저 고르거나 새 고객을 등록하세요.');
      return;
    }
    const payload = typeof roughPayload === 'function' ? roughPayload() : null;
    if (!payload || !payload.sheet || !payload.sheet.rows.length) {
      toast('산출표에 치수를 먼저 넣어주세요.');
      return;
    }
    const f = payload.formula || {};
    const shape = { I: '일자', L: 'ㄱ자', U: 'ㄷ자' }[f.sinkShape] || '';
    const dims = f.sinkMainW ? `${shape} 가로 ${Number(f.sinkMainW).toLocaleString()}${f.sinkSubW && f.sinkShape !== 'I' ? ` · 날개 ${Number(f.sinkSubW).toLocaleString()}` : ''}${f.sinkSub2W && f.sinkShape === 'U' ? ` · 날개2 ${Number(f.sinkSub2W).toLocaleString()}` : ''}mm` : '';
    const prev = cust.po && cust.po.request ? cust.po.request : '';
    const box = modal('FIANCE 가구에 발주서 보내기', `
      <div class="flow-sum">
        <div><span>고객</span><b>${esc(cust.customer.name)}</b> ${esc(cust.customer.phone)}</div>
        <div><span>현장</span>${esc(cust.customer.address || '주소 없음')}</div>
        ${dims ? `<div><span>도면</span>${esc(dims)}${f.doorName ? ` · 도어 ${esc(f.doorName)}` : ''}</div>` : ''}
        <div><span>가견적</span><b>${won(payload.sheet.grand)}</b> (VAT 포함)</div>
      </div>
      <label class="field-label" for="po-request">요청사항</label>
      <textarea id="po-request" class="input-control" rows="4" placeholder="예: 고객이 원하는 시공 시기, 실측 가능한 시간, 특이사항">${esc(prev)}</textarea>
      ${cust.po ? '<p class="flow-warn">이미 보낸 발주서가 있어요. 보내면 새 내용으로 바뀝니다.</p>' : ''}
      <button type="button" class="btn-primary" id="po-go" style="margin-top:12px;">발주서 보내기</button>`);
    box.querySelector('#po-go').onclick = async () => {
      const btn = box.querySelector('#po-go');
      btn.disabled = true;
      try {
        const json = await api(`/api/quotes/${encodeURIComponent(id)}/po`, 'POST', { request: box.querySelector('#po-request').value, rough: payload });
        if (app.rememberQuote) app.rememberQuote(json.quote);
        if (window.CustomerHub && window.CustomerHub.load) window.CustomerHub.load();
        close();
        toast('FIANCE 가구에 발주서를 보냈습니다.');
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    };
  }

  // ---------- 카드 ----------
  function sheetTable(sheet) {
    if (!sheet || !Array.isArray(sheet.rows) || !sheet.rows.length) return '';
    return `<details class="flow-sheet"><summary>가견적 내역 보기 (${won(sheet.grand)})</summary><table>${sheet.rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${won(r[2])}</td></tr>`).join('')}
      <tr class="sum"><td>공급가액</td><td></td><td>${won(sheet.supply)}</td></tr><tr class="sum"><td>합계 (VAT 포함)</td><td></td><td>${won(sheet.grand)}</td></tr></table></details>`;
  }

  function dimsText(f) {
    if (!f || !f.sinkMainW) return '';
    const shape = { I: '일자', L: 'ㄱ자', U: 'ㄷ자' }[f.sinkShape] || '';
    let t = `${shape} 가로 ${Number(f.sinkMainW).toLocaleString()}`;
    if (f.sinkShape !== 'I' && f.sinkSubW) t += ` · 날개 ${Number(f.sinkSubW).toLocaleString()}`;
    if (f.sinkShape === 'U' && f.sinkSub2W) t += ` · 날개2 ${Number(f.sinkSub2W).toLocaleString()}`;
    t += 'mm';
    if (f.doorName) t += ` · 도어 ${f.doorName}`;
    if (f.hiddenHood) t += ' · 히든후드';
    if (f.demolition) t += ' · 철거 포함';
    return t;
  }

  function card(q, opts) {
    const c = q.customer || {};
    const po = q.po || {};
    const conf = q.poConfirm || null;
    const lines = [];
    if (opts.showPhone !== false) lines.push(`<div><span>연락처</span>${esc(c.phone || '-')}</div>`);
    lines.push(`<div><span>현장</span>${esc(c.address || q.siteName || '-')}</div>`);
    const dims = dimsText(po.formula);
    if (dims) lines.push(`<div><span>도면</span>${esc(dims)}</div>`);
    if (po.request) lines.push(`<div><span>요청</span>${esc(po.request)}</div>`);
    if (po.measureNote) lines.push(`<div><span>실측 메모</span>${esc(po.measureNote)}</div>`);
    if (conf) lines.push(`<div><span>실견적</span><b>${won(conf.grand)}</b> (VAT 포함) · 시공일 ${esc(conf.installDate)}${conf.note ? ` · ${esc(conf.note)}` : ''}</div>`);
    if (q.orderGrandDeposit && conf) lines.push(`<div><span>계약금</span>${won(q.orderGrandDeposit)} (${q.depositPercent || 50}%)</div>`);
    if (q.asMemo && opts.showAs) lines.push(`<div><span>사후관리</span>${esc(q.asMemo)}</div>`);
    if (q.review && q.review.memo) lines.push(`<div><span>리뷰</span>${esc(q.review.memo)}</div>`);
    return `<article class="flow-card" data-id="${esc(q.id)}">
      <header><strong>${esc(c.name || '고객')}</strong>${opts.tag ? `<span class="flow-tag ${opts.tagClass || ''}">${esc(opts.tag)}</span>` : ''}<small>${esc(opts.when || '')}</small></header>
      <div class="flow-lines">${lines.join('')}</div>
      ${opts.sheet ? sheetTable(po.sheet || (q.rough && q.rough.sheet)) : ''}
      ${opts.extra || ''}
      <div class="flow-actions">${opts.actions || ''}</div>
    </article>`;
  }

  const btn = (act, label, primary) => `<button type="button" class="${primary ? 'btn-primary' : 'btn-outline'} btn-sm" data-act="${act}">${label}</button>`;

  function section(title, list, mk, empty) {
    return `<section class="flow-sec"><h3>${esc(title)} <em>${list.length}</em></h3>${list.length ? list.map(mk).join('') : `<p class="flow-empty">${esc(empty || '없음')}</p>`}</section>`;
  }

  // ---------- 화면별 ----------
  const VIEWS = {
    // F: 발주 받은 건 → 실측
    'flow-measure': {
      intro: 'Woodpecker가 보낸 발주서입니다. 도면을 보고 현장 실측을 한 뒤 "실측 끝"을 누르세요.',
      html(list) {
        const todo = list.filter(q => q.po && q.po.status !== 'confirmed' && !q.po.measuredAt);
        const done = list.filter(q => q.po && q.po.status !== 'confirmed' && q.po.measuredAt);
        return section('실측할 곳', todo, q => card(q, {
          tag: '새 발주', when: '받음 ' + day(q.po.sentAt), sheet: true,
          actions: btn('draw', '도면 보기') + btn('field', '현장 실측 입력') + btn('measured', '실측 끝', true)
        }), '새 발주서가 없습니다.')
          + section('실측 끝 · 실견적 작성 차례', done, q => card(q, {
            tag: '실측 끝', when: day(q.po.measuredAt), sheet: true,
            actions: btn('draw', '도면 보기') + btn('goRequote', '실견적 쓰기', true)
          }));
      }
    },
    // F: 실견적·시공일 → 발주 확정서
    'flow-requote': {
      intro: '실측한 내용으로 실견적(공급가액)과 시공일을 정해 대표에게 발주 확정서를 보내세요. 산출표에서 계산하고 저장하면 금액을 불러올 수 있어요.',
      html(list) {
        const todo = list.filter(q => q.po && q.po.status !== 'confirmed');
        const sent = list.filter(q => q.po && q.po.status === 'confirmed' && q.status === 'pending');
        return section('확정서 보낼 차례', todo, q => {
          const supply = (q.rough && q.rough.sheet && q.rough.sheet.supply) || (q.po.sheet && q.po.sheet.supply) || '';
          return card(q, {
            tag: q.po.measuredAt ? '실측 끝' : '실측 전', tagClass: q.po.measuredAt ? '' : 'warn', when: '받음 ' + day(q.po.sentAt), sheet: true,
            extra: `<div class="flow-form">
              <label>실견적 공급가액 (VAT 별도)<span class="flow-money"><input type="number" inputmode="numeric" min="0" step="10000" data-k="supply" value="${esc(supply)}"><em>원</em></span></label>
              <label>시공일<input type="date" data-k="installDate" value="${esc(q.installDate || '')}"></label>
              <label class="wide">대표에게 전할 말<input type="text" data-k="note" placeholder="예: 상판 색상 변경, 실측 결과 가로 3,050mm"></label>
            </div>`,
            actions: btn('formula', '산출표에서 계산') + btn('fillSupply', '저장된 산출표 금액 넣기') + btn('confirm', '발주 확정서 보내기', true)
          });
        }, '확정서를 보낼 건이 없습니다.')
          + section('보낸 확정서 · 고객 계약 대기', sent, q => card(q, { tag: q.contractSentAt ? '계약서 발송됨' : '대표 확인 중', when: day(q.poConfirm.at) }));
      }
    },
    // F: 제작
    'flow-make': {
      intro: '고객이 계약서에 서명한 건입니다. 제작이 끝나면 "제작 완료"를 누르세요.',
      html(list) {
        const todo = list.filter(q => q.po && q.status !== 'pending' && !q.madeAt);
        const done = list.filter(q => q.madeAt && !q.installedAt);
        return section('제작할 것', todo, q => card(q, {
          tag: q.status === 'paid' ? '계약금 입금됨' : '서명 · 입금 대기', tagClass: q.status === 'paid' ? '' : 'warn', when: '서명 ' + day(q.signedAt),
          actions: btn('contract', '계약서 보기') + btn('draw', '도면 보기') + btn('made', '제작 완료', true)
        }), '제작할 건이 없습니다.')
          + section('제작 완료 · 시공 대기', done, q => card(q, { tag: '시공일 ' + (q.installDate || '미정'), when: day(q.madeAt) }));
      }
    },
    // F: 시공
    'flow-install': {
      intro: '제작이 끝난 건입니다. 시공일에 설치한 뒤 "시공 완료"를 누르세요.',
      html(list) {
        const todo = list.filter(q => q.madeAt && !q.installedAt)
          .sort((a, b) => String(a.installDate || '9').localeCompare(String(b.installDate || '9')));
        return section('시공할 곳', todo, q => card(q, {
          tag: '시공일 ' + (q.installDate || '미정'), when: '',
          actions: btn('draw', '도면 보기') + btn('installed', '시공 완료', true)
        }), '시공할 건이 없습니다.');
      }
    },
    // F: 사후관리
    'flow-after': {
      intro: '시공이 끝난 건입니다. A/S 요청이나 점검 내용을 적어 두세요.',
      html(list) {
        const done = list.filter(q => q.installedAt).sort((a, b) => String(b.installedAt).localeCompare(String(a.installedAt)));
        return section('시공 끝난 곳', done, q => card(q, {
          tag: '시공 ' + day(q.installedAt), when: '', showAs: false,
          extra: `<div class="flow-form"><label class="wide">사후관리 메모<textarea rows="2" data-k="asMemo" placeholder="예: 12/20 서랍 레일 조정">${esc(q.asMemo || '')}</textarea></label></div>`,
          actions: btn('saveAs', '메모 저장', true)
        }), '시공이 끝난 건이 없습니다.');
      }
    },
    // W(대표): 계약
    'flow-contract': {
      intro: 'FIANCE 가구의 발주 확정서가 오면 고객에게 계약서를 보내세요. 고객이 링크에서 서명하면 여기로 들어옵니다.',
      html(list) {
        const wait = list.filter(q => q.po && q.po.status !== 'confirmed');
        const ready = list.filter(q => q.poConfirm && q.status === 'pending' && !q.contractSentAt);
        const sent = list.filter(q => q.poConfirm && q.status === 'pending' && q.contractSentAt);
        const signed = list.filter(q => q.status === 'signed');
        const paid = list.filter(q => q.status === 'paid' && q.po).slice(0, 20);
        return section('계약서 보낼 차례', ready, q => card(q, {
          tag: '확정서 도착', when: day(q.poConfirm.at),
          actions: btn('contract', '계약서 미리 보기') + btn('sendContract', '고객에게 계약서 보내기', true)
        }), '받은 발주 확정서가 없습니다.')
          + section('고객 서명 기다리는 중', sent, q => card(q, {
            tag: '발송 ' + day(q.contractSentAt), when: '',
            actions: btn('contract', '계약서 보기') + btn('sendContract', '다시 보내기')
          }))
          + section('서명 완료 · 계약금 확인', signed, q => card(q, {
            tag: '서명 ' + day(q.signedAt), when: '',
            actions: btn('contract', '계약서 보기') + (q.signedPdfAt ? btn('pdf', '서명본 PDF') : '') + btn('paid', '계약금 입금 확인', true)
          }))
          + section('FIANCE 가구 실측·실견적 중', wait, q => card(q, { tag: q.po.measuredAt ? '실측 끝' : '실측 전', tagClass: 'muted', when: '발주 ' + day(q.po.sentAt), sheet: true }))
          + section('계약 완료 (최근)', paid, q => card(q, { tag: '계약금 입금', when: day(q.paidAt), actions: btn('contract', '계약서 보기') + (q.signedPdfAt ? btn('pdf', '서명본 PDF') : '') }));
      }
    },
    // W: 리뷰
    'flow-review': {
      intro: '시공이 끝난 고객에게 리뷰를 부탁하고, 받은 리뷰를 표시하세요.',
      html(list) {
        const ask = list.filter(q => q.installedAt && !(q.review && q.review.requestedAt));
        const waiting = list.filter(q => q.review && q.review.requestedAt && !q.review.doneAt);
        const done = list.filter(q => q.review && q.review.doneAt).slice(0, 30);
        return section('리뷰 부탁할 고객', ask, q => card(q, {
          tag: '시공 ' + day(q.installedAt), when: '',
          actions: btn('askReview', '리뷰 부탁 문자', true)
        }), '시공이 끝난 새 고객이 없습니다.')
          + section('리뷰 기다리는 중', waiting, q => card(q, {
            tag: '부탁 ' + day(q.review.requestedAt), when: '',
            actions: btn('askReview', '다시 부탁') + btn('reviewDone', '리뷰 받음', true)
          }))
          + section('리뷰 받음', done, q => card(q, { tag: '받음 ' + day(q.review.doneAt), when: '' }));
      }
    }
  };

  async function render(view) {
    const box = document.getElementById('view-' + view);
    const def = VIEWS[view];
    if (!box || !def) return;
    if (!box.innerHTML) box.innerHTML = '<p class="flow-empty">불러오는 중…</p>';
    try {
      await load();
    } catch (err) {
      box.innerHTML = `<p class="flow-empty">${esc(err.message)}</p>`;
      return;
    }
    box.innerHTML = `<p class="flow-intro">${esc(def.intro)}</p>${def.html(quotes)}`;
    box.querySelectorAll('.flow-card [data-act]').forEach(b => b.addEventListener('click', () => {
      const cardEl = b.closest('.flow-card');
      const q = quotes.find(x => x.id === cardEl.dataset.id);
      if (q) act(b.dataset.act, q, cardEl, view, b);
    }));
  }

  async function act(name, q, cardEl, view, b) {
    const id = encodeURIComponent(q.id);
    const app = window.woodpeckerApp;
    const val = k => { const el = cardEl.querySelector(`[data-k="${k}"]`); return el ? el.value : ''; };
    const run = async (fn, okMsg) => {
      if (b) b.disabled = true;
      try {
        await fn();
        if (okMsg) toast(okMsg);
        if (window.CustomerHub && window.CustomerHub.load) window.CustomerHub.load();
        render(view);
      } catch (err) {
        alert(err.message);
        if (b) b.disabled = false;
      }
    };
    switch (name) {
      case 'draw': {
        // 발주서 치수로 산출표·도면 불러와서 2D·3D 보기
        await openCustomer(q, 'formula');
        if (window.formulaDraft && q.po && q.po.formula) window.formulaDraft.set(q.rough && q.rough.formula ? q.rough.formula : q.po.formula);
        if (window.drawFromFormula) window.drawFromFormula();
        return;
      }
      case 'field': return openCustomer(q, 'field');
      case 'formula': return openCustomer(q, 'formula');
      case 'goRequote': return window.switchView('flow-requote');
      case 'contract': return window.open('/viewer.html?id=' + id, '_blank');
      case 'pdf': return window.open('/api/quotes/' + id + '/signed.pdf', '_blank');
      case 'measured': {
        const note = prompt('실측 메모 (없으면 비워두세요)', '');
        if (note === null) return;
        return run(() => api(`/api/quotes/${id}/po/measured`, 'POST', { measureNote: note }), '실측 끝으로 표시했습니다.');
      }
      case 'fillSupply': {
        try {
          const json = await api('/api/quotes/' + id);
          const sup = json.quote && json.quote.rough && json.quote.rough.sheet && json.quote.rough.sheet.supply;
          if (!sup) return toast('저장된 산출표가 없습니다. 산출표에서 계산하고 저장을 누르세요.');
          cardEl.querySelector('[data-k="supply"]').value = sup;
          q.rough = json.quote.rough;
          toast('산출표 금액을 넣었습니다.');
        } catch (err) { alert(err.message); }
        return;
      }
      case 'confirm': {
        const supply = Number(val('supply'));
        const installDate = val('installDate');
        if (!(supply > 0)) return toast('실견적 공급가액을 넣어주세요.');
        if (!installDate) return toast('시공일을 골라주세요.');
        const grand = supply + Math.round(supply * 0.1);
        if (!confirm(`대표에게 발주 확정서를 보낼까요?\n\n공급가액 ${won(supply)} + 부가세 = 합계 ${won(grand)}\n시공일 ${installDate}`)) return;
        const sheet = q.rough && q.rough.sheet ? q.rough.sheet : null;
        return run(() => api(`/api/quotes/${id}/po/confirm`, 'POST', { supply, installDate, note: val('note'), sheet }), '발주 확정서를 보냈습니다.');
      }
      case 'made':
        if (!confirm(`${q.customer.name} 고객 제작을 완료로 표시할까요?`)) return;
        return run(() => api(`/api/quotes/${id}/flow`, 'POST', { action: 'made' }), '제작 완료로 표시했습니다.');
      case 'installed':
        if (!confirm(`${q.customer.name} 고객 시공을 완료로 표시할까요?`)) return;
        return run(() => api(`/api/quotes/${id}/flow`, 'POST', { action: 'installed' }), '시공 완료로 표시했습니다.');
      case 'saveAs':
        return run(() => api(`/api/quotes/${id}`, 'PATCH', { asMemo: val('asMemo') }), '저장했습니다.');
      case 'paid':
        if (!confirm(`${q.customer.name} 고객 계약금 ${won(q.orderGrandDeposit)} 입금을 확인할까요?`)) return;
        return run(() => api(`/api/quotes/${id}/payment`, 'POST', { depositAmount: q.orderGrandDeposit }), '계약금 입금을 확인했습니다.');
      case 'sendContract': return sendContract(q, view);
      case 'askReview': return askReview(q, view);
      case 'reviewDone': {
        const memo = prompt('받은 리뷰 내용이나 위치 (예: 네이버 별점 5, 숨고 후기)', '');
        if (memo === null) return;
        return run(() => api(`/api/quotes/${id}/flow`, 'POST', { action: 'reviewDone', memo }), '리뷰 받음으로 표시했습니다.');
      }
      default:
    }
  }

  async function openCustomer(q, view) {
    if (window.CustomerHub && window.CustomerHub.linkTo) {
      await window.CustomerHub.linkTo(q.id, view);
    } else {
      window.switchView(view);
    }
  }

  // 문자 보내기 공통: 문자 서비스가 설정돼 있으면 바로 발송, 아니면 문자 앱·복사
  function messageModal(title, q, text, onSent) {
    const phone = (q.customer.phone || '').replace(/\D/g, '');
    const box = modal(title, `
      <div class="flow-sum"><div><span>받는 사람</span><b>${esc(q.customer.name)}</b> ${esc(q.customer.phone || '번호 없음')}</div></div>
      <label class="field-label" for="msg-text">문자 내용</label>
      <textarea id="msg-text" class="input-control" rows="6">${esc(text)}</textarea>
      <div class="flow-msg-btns">
        <button type="button" class="btn-primary" id="msg-send" ${phone ? '' : 'disabled'}>문자 바로 보내기</button>
        <a class="btn-outline" id="msg-app" href="#">문자 앱 열기</a>
        <button type="button" class="btn-outline" id="msg-share">카톡·공유</button>
        <button type="button" class="btn-outline" id="msg-copy">내용 복사</button>
      </div>
      <p class="flow-note">문자 바로 보내기는 설정 &gt; 문자 발송(솔라피)이 연결돼 있어야 합니다.</p>`);
    const textEl = box.querySelector('#msg-text');
    const appLink = box.querySelector('#msg-app');
    const refreshApp = () => { appLink.href = `sms:${phone}?body=${encodeURIComponent(textEl.value)}`; };
    refreshApp();
    textEl.addEventListener('input', refreshApp);
    appLink.addEventListener('click', () => { setTimeout(close, 300); onSent && onSent(); });
    const shareBtn = box.querySelector('#msg-share');
    if (!navigator.share) shareBtn.style.display = 'none';
    shareBtn.onclick = async () => {
      try {
        await navigator.share({ text: textEl.value });
        close();
        onSent && onSent();
      } catch (e) { if (!e || e.name !== 'AbortError') toast('공유창을 열지 못했습니다. 내용 복사를 쓰세요.'); }
    };
    box.querySelector('#msg-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(textEl.value); toast('복사했습니다. 카카오톡이나 문자에 붙여 넣으세요.'); } catch (e) { prompt('아래 내용을 복사하세요.', textEl.value); }
      close();
      onSent && onSent();
    };
    box.querySelector('#msg-send').onclick = async () => {
      const b = box.querySelector('#msg-send');
      b.disabled = true;
      try {
        const res = await window.woodpeckerApp.sendSms(phone, textEl.value);
        if (!res.success) throw new Error(res.needConfig ? '문자 발송 설정이 없습니다. 문자 앱 열기나 복사를 쓰세요.' : (res.message || '문자 발송 실패'));
        toast('문자를 보냈습니다.');
        close();
        onSent && onSent();
      } catch (err) {
        alert(err.message);
        b.disabled = false;
      }
    };
  }

  function companyName() {
    const st = (window.woodpeckerApp && window.woodpeckerApp.getSettings && window.woodpeckerApp.getSettings()) || {};
    return st.companyName || '';
  }

  async function contractLink(q) {
    try {
      const r = await api(`/api/quotes/${encodeURIComponent(q.id)}/short-link`, 'POST', {});
      if (r && r.url) return r.url;
      if (r && r.path) return location.origin + r.path;
    } catch (e) { /* 짧은 링크를 못 만들면 기존 주소 */ }
    return `${location.origin}/viewer.html?id=${encodeURIComponent(q.id)}`;
  }

  async function sendContract(q, view) {
    const link = await contractLink(q);
    const conf = q.poConfirm || {};
    const total = conf.grand || q.orderGrandTotal || 0;
    const text = `[${companyName()}] ${q.customer.name}님, 맞춤 가구 제작·시공 공급계약서입니다.\n`
      + (total ? `합계 ${won(total)}${conf.grand ? ' (VAT 포함)' : ''}${q.orderGrandDeposit ? ', 계약금 ' + won(q.orderGrandDeposit) : ''}\n` : '')
      + `시공 예정일 ${conf.installDate || '협의'}\n`
      + `아래 링크에서 내용을 확인하고 서명해 주세요.\n${link}`;
    messageModal('고객에게 계약서 보내기', q, text, async () => {
      try {
        await api(`/api/quotes/${encodeURIComponent(q.id)}/flow`, 'POST', { action: 'contractSent' });
        render(view);
      } catch (err) { alert(err.message); }
    });
  }

  function askReview(q, view) {
    const text = `[${companyName()}] ${q.customer.name}님, 가구 시공을 맡겨 주셔서 감사합니다.\n`
      + '사용해 보시고 만족하셨다면 짧은 후기를 남겨 주시면 큰 힘이 됩니다.\n불편한 점은 언제든 연락 주세요.';
    messageModal('리뷰 부탁 문자', q, text, async () => {
      try {
        await api(`/api/quotes/${encodeURIComponent(q.id)}/flow`, 'POST', { action: 'reviewRequested' });
        render(view);
      } catch (err) { alert(err.message); }
    });
  }

  window.WFlow = { render, sendPo, load, sendContract };
})();
