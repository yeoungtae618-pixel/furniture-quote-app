// 견적 합계 아래 "20% 할인가 보기" 체크 → 할인 금액을 함께 표시 (표시만, 저장·계약 금액은 그대로)
(function () {
  const RATE = 0.2;
  const KEY = 'woodpecker.show20off';
  const TARGETS = ['std-grand-total', 'quote-total-price', 'field-total-price'];
  const won = n => `${Math.round(n).toLocaleString()}원`;
  const num = t => Number(String(t || '').replace(/[^0-9.-]/g, '')) || 0;
  let on = localStorage.getItem(KEY) === '1';

  function rowFor(id) { return document.querySelector(`.dc-row[data-for="${id}"]`); }

  function update(id) {
    const el = document.getElementById(id), row = rowFor(id);
    if (!el || !row) return;
    const base = num(el.textContent);
    const out = row.querySelector('.dc-val');
    out.hidden = !on;
    out.textContent = base ? `${won(base * (1 - RATE))} (−${won(base * RATE)})` : '0원';
    row.querySelector('input').checked = on;
  }
  const all = () => TARGETS.forEach(update);

  function mount(id) {
    const el = document.getElementById(id);
    if (!el || rowFor(id)) return;
    const host = el.closest('.fx-grand, .quote-total-row') || el.parentElement;
    const row = document.createElement('div');
    row.className = 'dc-row';
    row.dataset.for = id;
    row.innerHTML = '<label class="dc-check"><input type="checkbox" aria-label="20% 할인가 보기"> 20% 할인가 보기</label><strong class="dc-val" hidden></strong>';
    host.insertAdjacentElement('afterend', row);
    row.querySelector('input').addEventListener('change', e => {
      on = e.target.checked;
      localStorage.setItem(KEY, on ? '1' : '0');
      all();
    });
    new MutationObserver(() => update(id)).observe(el, { childList: true, characterData: true, subtree: true });
    update(id);
  }

  function init() { TARGETS.forEach(mount); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.WDiscount = { RATE, refresh: all };
})();
