/**
 * notify.js - 고객 서명 알림
 *  1) 관리자 화면을 켜 두면 1분마다 확인해서 새 서명이 있으면 화면 알림(+브라우저 알림)
 *  2) 설정 화면에 "서명 알림(무료 폰 푸시)" 안내: ntfy 앱으로 주제 구독 → 서버가 서명 즉시 푸시
 */
(function () {
  const KEY = 'woodpecker.signSeenAt';
  const role = (document.querySelector('meta[name="wp-role"]') || {}).content || 'admin';
  const toast = m => (window.showToast ? window.showToast(m) : alert(m));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function checkSigned() {
    if (document.hidden) return;
    try {
      const r = await fetch('/api/quotes', { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      const seen = localStorage.getItem(KEY);
      const now = new Date().toISOString();
      if (!seen) { localStorage.setItem(KEY, now); return; }
      const fresh = (j.quotes || []).filter(q => q.signedAt && q.signedAt > seen);
      if (!fresh.length) return;
      localStorage.setItem(KEY, fresh.map(q => q.signedAt).sort().pop());
      const names = fresh.map(q => (q.customer && q.customer.name) || '고객').join(', ');
      const msg = `${names}님이 계약서에 서명했습니다.`;
      toast(msg);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('계약서 서명 완료', { body: msg }); } catch (e) { /* 일부 폰 브라우저는 미지원 */ }
      }
      if (window.WFlow && window.WFlow.load) window.WFlow.load();
    } catch (e) { /* 다음 확인 때 다시 */ }
  }

  async function settingsCard() {
    if (role !== 'admin') return;
    const host = document.getElementById('view-settings');
    if (!host || document.getElementById('notify-card')) return;
    let info;
    try { info = await (await fetch('/api/notify', { cache: 'no-store' })).json(); } catch (e) { return; }
    if (!info || !info.success) return;
    const card = document.createElement('div');
    card.className = 'card'; card.id = 'notify-card'; card.style.marginBottom = '16px';
    card.innerHTML = `
      <div class="card-header"><div class="card-title">서명 알림 (무료 폰 푸시)</div></div>
      <div class="card-body" style="font-size:13.5px; line-height:1.7;">
        <p style="margin:0 0 8px;">고객이 계약서에 서명하면 대표님 폰으로 바로 알림이 갑니다. 한 번만 설정하세요.</p>
        <ol style="margin:0 0 10px 18px; padding:0;">
          <li>폰에 <b>ntfy</b> 앱 설치 (앱스토어·플레이스토어, 무료)</li>
          <li>이 화면을 <b>폰</b>에서 열고 <b>폰 앱에서 바로 구독</b>을 누르기 (안 되면 앱에서 <b>+</b> 누르고 아래 주제 이름을 붙여넣기)</li>
          <li>아래 <b>테스트 알림</b>을 눌러 폰에 오는지 확인</li>
        </ol>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:8px;">
          <code id="notify-topic" style="background:#f3f3f3; padding:6px 10px; border-radius:6px; user-select:all;">${esc(info.topic)}</code>
          <button type="button" class="btn-outline btn-sm" id="notify-copy">복사</button>
          <a class="btn-outline btn-sm" id="notify-open" href="ntfy://ntfy.sh/${esc(info.topic)}" style="text-decoration:none;">폰 앱에서 바로 구독</a>
          <a class="btn-outline btn-sm" href="${esc(info.url)}" target="_blank" rel="noopener" style="text-decoration:none;">웹에서 열기</a>
          <button type="button" class="btn-primary btn-sm" id="notify-test" style="width:auto;">테스트 알림</button>
          <button type="button" class="btn-outline btn-sm" id="notify-browser">이 기기 브라우저 알림 켜기</button>
        </div>
        <p style="margin:0; color:var(--text-secondary); font-size:12px;">주제 이름을 아는 사람은 누구나 알림을 볼 수 있으니 다른 사람에게 알려 주지 마세요. 알림에는 고객 이름·합계·서명 시각만 들어갑니다.</p>
      </div>`;
    card.style.marginBottom = '0';
    const grid = host.querySelector(':scope > div') || host;
    grid.insertBefore(card, grid.firstChild);
    card.querySelector('#notify-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(info.topic); toast('복사했습니다.'); } catch (e) { toast('주제 이름을 길게 눌러 복사하세요.'); }
    };
    card.querySelector('#notify-test').onclick = async () => {
      try { const j = await (await fetch('/api/notify/test', { method: 'POST' })).json(); toast(j.message || (j.success ? '보냈습니다.' : '실패')); } catch (e) { toast('보내지 못했습니다.'); }
    };
    const nb = card.querySelector('#notify-browser');
    if (!('Notification' in window)) nb.style.display = 'none';
    nb.onclick = async () => { const p = await Notification.requestPermission(); toast(p === 'granted' ? '이 기기에서도 알림을 받습니다(관리자 화면이 열려 있을 때).' : '브라우저 알림이 꺼져 있습니다.'); };
  }

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(checkSigned, 3000);
    setInterval(checkSigned, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkSigned(); });
    settingsCard();
  });
})();
