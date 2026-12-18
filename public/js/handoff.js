// 숨고 캡처 → FIANCE 가구로 넘기기 (고객명·치수는 직접 입력, 요구사항은 AI가 초안)
(function () {
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
  const toast = m => (window.showToast ? window.showToast(m) : alert(m));
  let imgs = []; // {url(dataURL), file}
  let inited = false;

  async function api(url, method, body) {
    const res = await fetch(url, { method: method || 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(json.message || '요청 실패');
    return json;
  }

  function shrink(file) {
    return new Promise((ok, no) => {
      const fr = new FileReader();
      fr.onerror = no;
      fr.onload = () => {
        const im = new Image();
        im.onerror = no;
        im.onload = () => {
          const max = 1400, k = Math.min(1, max / Math.max(im.width, im.height));
          const c = document.createElement('canvas');
          c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          ok(c.toDataURL('image/jpeg', 0.82));
        };
        im.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  const toFile = url => {
    const blob = WPSaveImage.dataUrlToBlob(url);
    return new File([blob], WPSaveImage.randomName('jpg'), { type: 'image/jpeg' });
  };

  function $(id) { return document.getElementById(id); }

  function buildText() {
    const name = $('ho-name').value.trim();
    const dims = $('ho-dims').value.trim();
    const req = $('ho-req').value.trim();
    return [`[고객] ${name}`, dims ? `[치수]\n${dims}` : '', req ? `[요구사항]\n${req}` : ''].filter(Boolean).join('\n\n');
  }

  function renderThumbs() {
    $('ho-thumbs').innerHTML = imgs.map((x, i) => `<div class="ho-thumb"><img src="${x.url}" alt=""><button type="button" data-del="${i}" aria-label="빼기">×</button></div>`).join('');
    $('ho-thumbs').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { imgs.splice(+b.dataset.del, 1); renderThumbs(); });
    $('ho-ai').disabled = !imgs.length;
  }

  async function summarize() {
    if (!imgs.length) return;
    const btn = $('ho-ai');
    btn.disabled = true; btn.textContent = 'AI가 읽는 중…';
    try {
      const j = await api('/api/handoff/summarize', 'POST', { images: imgs.map(x => x.url) });
      if (j.text) {
        const cur = $('ho-req').value.trim();
        $('ho-req').value = cur ? cur + '\n' + j.text : j.text;
        toast('요구사항 초안을 채웠어요. 확인하고 고쳐주세요.');
      } else toast('AI가 확실한 요구사항을 찾지 못했어요. 직접 적어주세요.');
    } catch (e) { toast(e.message); }
    btn.disabled = false; btn.textContent = 'AI로 요구사항 읽기';
  }

  function bigView(urls, text) {
    const wrap = document.createElement('div');
    wrap.className = 'wp-saveimg';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.9);overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px;align-items:center;';
    wrap.innerHTML = `<div style="color:#fff;font-size:14px;text-align:center">글은 "글 복사"로 붙여넣고, 사진은 꾹 눌러 저장하세요</div>
      <div style="display:flex;gap:8px"><button type="button" data-copy style="padding:9px 18px;border-radius:18px;border:0;background:#fff;font-weight:700">글 복사</button><button type="button" data-close style="padding:9px 18px;border-radius:18px;border:0;background:#52525B;color:#fff;font-weight:700">닫기</button></div>
      <pre style="white-space:pre-wrap;background:#fff;border-radius:8px;padding:12px;max-width:600px;width:100%;font-family:Pretendard,-apple-system,sans-serif;font-size:14px;line-height:1.5;margin:0">${esc(text)}</pre>
      ${urls.map(u => `<img src="${u}" style="max-width:100%;max-height:80vh;border-radius:6px;-webkit-touch-callout:default">`).join('')}`;
    wrap.querySelector('[data-close]').onclick = () => wrap.remove();
    wrap.querySelector('[data-copy]').onclick = () => copy(text);
    document.body.appendChild(wrap);
  }
  function copy(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('글을 복사했어요.'), () => {
      const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); toast('글을 복사했어요.'); } catch (e) { toast('복사하지 못했어요.'); }
      t.remove();
    });
  }

  async function share(text, urls, files) {
    const data = { text, files };
    if (navigator.share && navigator.canShare && files.length && navigator.canShare(data)) {
      try { await navigator.share(data); return 'share'; } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    } else if (navigator.share && !files.length) {
      try { await navigator.share({ text }); return 'share'; } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    }
    bigView(urls, text);
    return 'view';
  }

  async function send() {
    const name = $('ho-name').value.trim();
    if (!name) { toast('고객명을 적어주세요.'); $('ho-name').focus(); return; }
    const text = buildText();
    const urls = imgs.map(x => x.url);
    const files = imgs.map(x => x.file);
    // 공유창은 누른 직후에 띄워야 해서 저장보다 먼저
    const r = await share(text, urls, files);
    if (r === 'cancel') return;
    try {
      await api('/api/handoffs', 'POST', { customer: name, dims: $('ho-dims').value, request: $('ho-req').value, images: urls });
      toast('넘긴 기록을 남겼어요.');
      if (r === 'share') reset();
      loadList();
    } catch (e) { toast('기록 저장 실패: ' + e.message); }
  }

  function reset() {
    imgs = []; renderThumbs();
    ['ho-name', 'ho-dims', 'ho-req'].forEach(id => { $(id).value = ''; });
  }

  async function loadList() {
    const box = $('ho-list');
    try {
      const j = await api('/api/handoffs');
      const list = j.handoffs || [];
      box.innerHTML = list.length ? list.map(h => {
        const d = new Date(h.at);
        return `<button type="button" class="ho-row" data-id="${esc(h.id)}"><b>${esc(h.customer)}</b><span>${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · 사진 ${h.imageCount}장</span></button>`;
      }).join('') : '<div class="ho-empty">아직 넘긴 건이 없어요.</div>';
      box.querySelectorAll('[data-id]').forEach(b => b.onclick = () => openOne(b.dataset.id));
    } catch (e) { box.innerHTML = `<div class="ho-empty">${esc(e.message)}</div>`; }
  }

  async function openOne(id) {
    try {
      const { handoff: h } = await api('/api/handoffs/' + encodeURIComponent(id));
      const text = [`[고객] ${h.customer}`, h.dims ? `[치수]\n${h.dims}` : '', h.request ? `[요구사항]\n${h.request}` : ''].filter(Boolean).join('\n\n');
      const files = (h.images || []).map(toFile);
      const wrap = document.createElement('div');
      wrap.className = 'wp-saveimg';
      wrap.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.9);overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px;align-items:center;';
      wrap.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
          <button type="button" data-re style="padding:9px 18px;border-radius:18px;border:0;background:#fff;font-weight:700">다시 넘기기</button>
          <button type="button" data-copy style="padding:9px 18px;border-radius:18px;border:0;background:#fff;font-weight:700">글 복사</button>
          <button type="button" data-delete style="padding:9px 18px;border-radius:18px;border:0;background:#7F1D1D;color:#fff;font-weight:700">삭제</button>
          <button type="button" data-close style="padding:9px 18px;border-radius:18px;border:0;background:#52525B;color:#fff;font-weight:700">닫기</button></div>
        <pre style="white-space:pre-wrap;background:#fff;border-radius:8px;padding:12px;max-width:600px;width:100%;font-family:Pretendard,-apple-system,sans-serif;font-size:14px;line-height:1.5;margin:0">${esc(text)}</pre>
        ${(h.images || []).map(u => `<img src="${u}" style="max-width:100%;max-height:80vh;border-radius:6px;-webkit-touch-callout:default">`).join('')}`;
      wrap.querySelector('[data-close]').onclick = () => wrap.remove();
      wrap.querySelector('[data-copy]').onclick = () => copy(text);
      wrap.querySelector('[data-re]').onclick = () => { share(text, h.images || [], files); };
      wrap.querySelector('[data-delete]').onclick = async () => {
        if (!confirm('이 기록을 지울까요?')) return;
        await api('/api/handoffs/' + encodeURIComponent(id), 'DELETE'); wrap.remove(); loadList();
      };
      document.body.appendChild(wrap);
    } catch (e) { toast(e.message); }
  }

  function render() {
    const sec = $('view-handoff');
    if (!sec) return;
    if (!inited) {
      inited = true;
      sec.innerHTML = `
        <div class="card ho-card">
          <h3 class="ho-title">숨고 캡처 → FIANCE 가구로 넘기기</h3>
          <label class="ho-label">1. 채팅 캡처 사진</label>
          <label class="ho-pick"><input type="file" id="ho-files" accept="image/*" multiple hidden>사진 고르기 (여러 장)</label>
          <div id="ho-thumbs" class="ho-thumbs"></div>
          <label class="ho-label" for="ho-name">2. 고객명</label>
          <input id="ho-name" class="input-control" type="text" placeholder="직접 입력" autocomplete="off">
          <label class="ho-label" for="ho-dims">3. 치수</label>
          <textarea id="ho-dims" class="input-control" rows="3" placeholder="예) 가로 2700 / 날개 1500 / 천장 2350"></textarea>
          <div class="ho-label-row"><label class="ho-label" for="ho-req">4. 요구사항</label><button type="button" id="ho-ai" class="btn-outline btn-sm" disabled>AI로 요구사항 읽기</button></div>
          <textarea id="ho-req" class="input-control" rows="6" placeholder="AI가 캡처를 읽고 초안을 채워요. 틀린 건 고쳐주세요."></textarea>
          <button type="button" id="ho-send" class="btn-primary ho-send">넘기기</button>
          <p class="ho-hint">폰에서는 공유창이 떠요. 카톡·문자를 골라 보내세요.</p>
        </div>
        <div class="card ho-card">
          <h3 class="ho-title">넘긴 기록</h3>
          <div id="ho-list" class="ho-list"></div>
        </div>`;
      $('ho-files').onchange = async e => {
        const fs = Array.from(e.target.files || []).slice(0, 8 - imgs.length);
        for (const f of fs) {
          try { const url = await shrink(f); imgs.push({ url, file: toFile(url) }); } catch (er) { toast('사진을 읽지 못했어요.'); }
        }
        e.target.value = '';
        renderThumbs();
      };
      $('ho-ai').onclick = summarize;
      $('ho-send').onclick = send;
      renderThumbs();
    }
    loadList();
  }

  window.WHandoff = { render };
})();
