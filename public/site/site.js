/* Woodpecker 홈페이지 동작: 모바일 메뉴, 맨 위로, 메인 슬라이드, 제품 갤러리, 온라인 문의 */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];

  // 모바일 메뉴
  const mnav = $('.mnav');
  if (mnav) {
    $('.menu-btn').onclick = () => mnav.classList.add('open');
    mnav.onclick = e => { if (e.target === mnav || e.target.closest('.close')) mnav.classList.remove('open'); };
  }

  // 맨 위로
  const top = $('.top-btn');
  if (top) {
    addEventListener('scroll', () => top.classList.toggle('show', scrollY > 300), { passive: true });
    top.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
  }

  // 스크롤하면 헤더 그림자
  const hd = $('.hd');
  if (hd) addEventListener('scroll', () => hd.classList.toggle('scrolled', scrollY > 10), { passive: true });

  // 스크롤 등장 효과: 화면에 들어오면 아래에서 떠오름
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => {
    es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }) : null;
  const reveal = (els, step) => els.forEach((el, k) => {
    if (!io || el.classList.contains('rv')) return;
    el.classList.add('rv');
    el.style.setProperty('--d', ((k % 4) * (step === undefined ? 0.12 : step)) + 's');
    io.observe(el);
  });
  window.__reveal = reveal;
  reveal($$('.tit, .contact p, .contact .cards'));
  reveal($$('.works a'), 0.15);
  reveal($$('.cards-bg .cards a'), 0.15);
  reveal($$('.greet img.main, .greet .quote, .greet .body p, .greet .sign'), 0);
  reveal($$('.biz > *'), 0);
  reveal($$('.merit li, .species div'), 0.1);
  reveal($$('.proc .head, .proc .steps, .proc .list > div'), 0);
  reveal($$('.faq details, .board, .inq .wrap > *'), 0.08);

  // 메인 슬라이드
  const hero = $('.hero');
  if (hero) {
    const slides = $$('.slide', hero);
    let i = 0, timer;
    const show = n => {
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle('on', k === i));
      $('.count b', hero).textContent = String(i + 1).padStart(2, '0');
      const bar = $('.count i', hero);
      bar.classList.remove('run'); void bar.offsetWidth; bar.classList.add('run');
    };
    const play = () => { clearInterval(timer); timer = setInterval(() => show(i + 1), 5000); };
    $('.prev', hero).onclick = () => { show(i - 1); play(); };
    $('.next', hero).onclick = () => { show(i + 1); play(); };
    let sx = null;
    hero.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener('touchend', e => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 40) { show(i + (dx < 0 ? 1 : -1)); play(); }
      sx = null;
    });
    show(0); play();
  }

  // 제품 갤러리
  const gal = $('.gal');
  if (gal) {
    const cat = gal.dataset.cat;
    const PER = 16;
    let all = [], list = [], page = 1;
    const lb = $('.lb');
    let cur = 0;
    const esc = v => String(v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
    const draw = () => {
      const start = (page - 1) * PER;
      const items = list.slice(start, start + PER);
      gal.innerHTML = items.length ? items.map((it, k) => `
        <a data-k="${start + k}"><div class="ph"><img src="${esc(it.s)}" alt="${esc(it.title)}" loading="lazy"></div>
        <h5>${esc(it.title)}</h5><small>Woodpecker</small></a>`).join('')
        : '<div class="gal-empty">검색 결과가 없습니다.</div>';
      const pages = Math.ceil(list.length / PER);
      const pg = $('.pager');
      pg.innerHTML = pages > 1 ? Array.from({ length: pages }, (_, n) => `<button type="button" class="${n + 1 === page ? 'on' : ''}" data-p="${n + 1}">${n + 1}</button>`).join('') : '';
      $$('button', pg).forEach(b => { b.onclick = () => { page = +b.dataset.p; draw(); gal.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
      $$('a', gal).forEach(a => { a.onclick = () => openLb(+a.dataset.k); });
      if (window.__reveal) window.__reveal($$('a', gal), 0.08);
    };
    const openLb = k => {
      cur = (k + list.length) % list.length;
      $('img', lb).src = list[cur].l;
      $('p', lb).textContent = list[cur].title;
      lb.classList.add('open');
    };
    lb.onclick = e => {
      if (e.target.closest('.l')) return openLb(cur - 1);
      if (e.target.closest('.r')) return openLb(cur + 1);
      if (e.target === lb || e.target.closest('.x')) lb.classList.remove('open');
    };
    addEventListener('keydown', e => {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') lb.classList.remove('open');
      if (e.key === 'ArrowLeft') openLb(cur - 1);
      if (e.key === 'ArrowRight') openLb(cur + 1);
    });
    const search = () => {
      const q = $('.gal-top input').value.trim();
      list = q ? all.filter(it => it.title.includes(q)) : all;
      page = 1; draw();
    };
    $('.gal-top button').onclick = search;
    $('.gal-top input').onkeydown = e => { if (e.key === 'Enter') search(); };
    fetch('/site/gallery.json').then(r => r.json()).then(d => { all = list = d[cat] || []; draw(); });
  }

  // 온라인 문의 → 관리자 앱 고객 목록에 '상담'으로 등록
  const form = $('#inq-form');
  if (form) {
    form.onsubmit = async e => {
      e.preventDefault();
      const msg = $('.msg', form);
      const btn = $('button[type=submit]', form);
      const data = Object.fromEntries(new FormData(form));
      if (!data.name.trim() || !data.phone.trim()) { msg.textContent = '이름과 연락처를 입력해주세요.'; return; }
      if (!data.agree) { msg.textContent = '개인정보 수집에 동의해주세요.'; return; }
      btn.disabled = true; msg.textContent = '';
      try {
        const res = await fetch('/api/public/inquiry', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
        });
        const j = await res.json();
        if (!j.success) throw new Error(j.message || '접수에 실패했습니다.');
        form.reset();
        msg.style.color = '#5b6b2c';
        msg.textContent = '문의가 접수되었습니다. 담당자가 확인 후 연락드리겠습니다.';
      } catch (err) {
        msg.style.color = '#b91c1c';
        msg.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    };
  }
})();
