const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

// 서버 이전: 예전 싱가포르 서버(OLD_HOST)는 새 미국 서버(NEW_SITE)가 살아 있으면 모든 접속을 그쪽으로 넘긴다.
// 새 서버가 아직 없으면 예전처럼 그대로 동작한다.
const OLD_HOST = 'furniture-quote-app.onrender.com';
const NEW_SITE = 'https://furniture-quote-us.onrender.com';
const isOldServer = (() => {
  try { return new URL(process.env.RENDER_EXTERNAL_URL || 'http://x').hostname === OLD_HOST; } catch (e) { return false; }
})();
let movedToNew = false;
async function checkNewSite() {
  try {
    const r = await fetch(NEW_SITE + '/healthz', { signal: AbortSignal.timeout(60000) });
    movedToNew = r.ok;
  } catch (e) {
    movedToNew = false;
  }
}
const firstCheck = isOldServer ? checkNewSite() : Promise.resolve();
if (isOldServer) setInterval(checkNewSite, 10 * 60 * 1000);
app.use(async (req, res, next) => {
  if (!isOldServer) return next();
  await Promise.race([firstCheck, new Promise(r => setTimeout(r, 8000))]);
  if (!movedToNew) return next();
  res.redirect(302, NEW_SITE + req.originalUrl);
});

// ===================================================
// 관리자 로그인 (비밀번호는 Railway Variables의 ADMIN_PASSWORD에서만 읽음)
// ===================================================
// 서버가 재시작돼도 로그인이 유지되도록 loadStore()에서 DB에 보관된 값으로 교체
let sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_LOGIN_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
let loginFails = 0;
let lockedUntil = 0;

function hmac(text) {
  return crypto.createHmac('sha256', sessionSecret + (process.env.ADMIN_PASSWORD || '')).update(String(text)).digest('hex');
}

function safeEqual(a, b) {
  return crypto.timingSafeEqual(Buffer.from(hmac(a)), Buffer.from(hmac(b)));
}

// 로그인한 역할: 'admin'(대표) · 'w'(W 업체) · 'f'(F 업체), 로그인 안 했으면 null
function sessionRole(req) {
  const match = /(?:^|;\s*)admin_session=(\d+)\.(?:(admin|w|f)\.)?([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (!match || Number(match[1]) <= Date.now()) return null;
  const role = match[2] || 'admin';
  // 업체 계정(W·F) 로그인은 쓰지 않음: 대표 로그인 하나로 W/F 화면을 오감
  if (role !== 'admin') return null;
  const signed = match[2] ? hmac('session:' + match[1] + ':' + role) : hmac('session:' + match[1]);
  return safeEqual(match[3], signed) ? role : null;
}

function isAdmin(req) {
  return !!sessionRole(req);
}

function roleForPassword(pw) {
  if (process.env.ADMIN_PASSWORD && safeEqual(pw, process.env.ADMIN_PASSWORD)) return 'admin';
  return null;
}

function loginPage(message) {
  return '<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Woodpecker 로그인</title></head>'
    + '<body style="font-family:sans-serif;display:flex;justify-content:center;padding-top:20vh;background:#f5f5f4">'
    + '<form method="post" action="/login" style="background:#fff;padding:32px;border-radius:12px;width:260px">'
    + '<h1 style="font-size:20px;margin:0 0 16px">Woodpecker</h1>'
    + '<input type="password" name="password" inputmode="numeric" aria-label="비밀번호" placeholder="비밀번호" required autofocus style="width:100%;box-sizing:border-box;padding:12px;font-size:16px">'
    + '<button style="width:100%;margin-top:12px;padding:12px;font-size:16px">로그인</button>'
    + '<p style="color:#b91c1c;font-size:14px">' + message + '</p></form></body></html>';
}

// 깨어 있는지 확인용 (로그인 불필요)
app.get('/healthz', (req, res) => res.type('text').send('ok'));

app.post('/login', express.urlencoded({ extended: false, limit: '10kb' }), (req, res) => {
  res.set('Cache-Control', 'no-store');
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return res.status(503).send(loginPage('서버에 ADMIN_PASSWORD가 설정되지 않았습니다.'));
  if (Date.now() < lockedUntil) return res.status(429).send(loginPage('여러 번 틀려 잠겼습니다. 15분 후 다시 시도해주세요.'));
  const role = roleForPassword((req.body && req.body.password) || '');
  if (!role) {
    loginFails += 1;
    if (loginFails >= MAX_LOGIN_FAILS) {
      loginFails = 0;
      lockedUntil = Date.now() + LOCK_MS;
    }
    return res.status(401).send(loginPage('비밀번호가 맞지 않습니다.'));
  }
  loginFails = 0;
  const expires = String(Date.now() + SESSION_MS);
  res.cookie('admin_session', expires + '.' + role + '.' + hmac('session:' + expires + ':' + role), {
    httpOnly: true, sameSite: 'lax', maxAge: SESSION_MS, secure: req.headers['x-forwarded-proto'] === 'https'
  });
  res.redirect(303, '/admin');
});
app.get('/login', (req, res) => res.redirect(302, '/admin'));

// 고객용 견적 조회와 서명, 홈페이지 문의 접수만 공개, 나머지 API는 로그인 필요
app.use('/api', (req, res, next) => {
  const isPublic = (req.method === 'GET' && /^\/quotes\/[A-Za-z0-9-]+$/.test(req.path))
    || (req.method === 'POST' && /^\/quotes\/[A-Za-z0-9-]+\/sign$/.test(req.path))
    || (req.method === 'POST' && /^\/quotes\/[A-Za-z0-9-]+\/signed-pdf$/.test(req.path))
    || (req.method === 'GET' && /^\/quotes\/[A-Za-z0-9-]+\/contract-doc$/.test(req.path))
    || (req.method === 'POST' && req.path === '/public/inquiry');
  if (isPublic || isAdmin(req)) return next();
  res.status(401).json({ success: false, message: '로그인이 필요합니다.' });
});

// 대표만: 설정·단가·도어·문자 설정·업체 비밀번호·고객 삭제·AI 설정·수불부
app.use('/api', (req, res, next) => {
  const role = sessionRole(req);
  if (!role || role === 'admin') return next();
  const p = req.path;
  const ownerOnly = (req.method !== 'GET' && (p === '/settings' || p.startsWith('/doors') || p === '/sms/config' || p === '/sketch/ai-config'))
    || p.startsWith('/partner') || p.startsWith('/ledger') || p.startsWith('/notify')
    || (req.method === 'DELETE' && /^\/quotes\//.test(p));
  if (ownerOnly) return res.status(403).json({ success: false, message: '대표만 할 수 있습니다.' });
  next();
});

// DB 저장이 끝난 뒤에만 성공 응답
app.use('/api', (req, res, next) => {
  if (!pool || req.method === 'GET') return next();
  const send = res.json.bind(res);
  res.json = body => {
    flushStore().then(() => send(body), err => {
      console.error('DB save error:', err.message);
      res.status(500);
      send({ success: false, message: '저장에 실패했습니다. 다시 시도해주세요.' });
    });
    return res;
  };
  next();
});

// 관리자 앱은 /admin (로그인 필요)
app.get('/admin', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.path.endsWith('/')) return res.redirect(301, '/admin');
  const role = sessionRole(req);
  if (!role) return res.status(401).send(loginPage(''));
  // 로그인한 역할을 화면에 알려줌 (W·F 메뉴 나누기)
  const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf-8')
    .replace('<head>', `<head>\n  <meta name="wp-role" content="${role}">`);
  res.type('html').send(html);
});
app.get('/index.html', (req, res) => res.redirect(301, '/admin'));

// 사업자 홈페이지 (누구나 볼 수 있음)
const SITE_PAGES = {
  '/': 'index.html', '/company': 'company.html', '/history': 'history.html', '/location': 'location.html',
  '/business': 'business.html', '/process': 'process.html',
  '/product/kitchen': 'product-kitchen.html', '/product/living': 'product-living.html',
  '/product/wardrobe': 'product-wardrobe.html', '/product/shoe': 'product-shoe.html',
  '/product/interior': 'product-interior.html',
  '/online': 'online.html', '/notice': 'notice.html', '/qna': 'qna.html', '/faq': 'faq.html'
};
app.get(Object.keys(SITE_PAGES), (req, res) => {
  const file = SITE_PAGES[req.path] || SITE_PAGES[req.path.replace(/\/$/, '')];
  if (!file) return res.redirect(301, req.path.replace(/\/$/, ''));
  res.sendFile(path.join(__dirname, 'public', 'site', file));
});

// 고객에게 보내는 짧은 계약서 링크: /s/짧은코드 (카톡 미리보기에 업체명 · "계약서 서명")
const SHORT_ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
function newShortCode(quotes) {
  let c;
  do { c = Array.from(crypto.randomBytes(7), b => SHORT_ALPHA[b % SHORT_ALPHA.length]).join(''); }
  while (quotes.some(q => q.shortCode === c));
  return c;
}
const escHtml = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
app.get('/s/:code', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const code = String(req.params.code || '').toLowerCase();
  const q = /^[a-z0-9]{5,12}$/.test(code) ? readJson(QUOTES_FILE, []).find(x => x.shortCode === code) : null;
  if (!q) return res.status(404).type('html').send('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>링크를 찾을 수 없습니다</title><p style="font-family:sans-serif;padding:40px;text-align:center">링크가 만료되었거나 잘못되었습니다.<br>업체에 다시 요청해 주세요.</p>');
  const settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, DEFAULT_SETTINGS) };
  const company = (settings.companyName || '').trim();
  const title = (company ? company + ' ' : '') + '계약서 서명';
  const desc = '맞춤 가구 제작·시공 계약서입니다. 내용을 확인하고 서명해 주세요.';
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
  const origin = proto + '://' + req.get('host');
  const meta = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escHtml(title)}">`,
    `<meta property="og:description" content="${escHtml(desc)}">`,
    `<meta property="og:image" content="${escHtml(origin)}/img/og-contract.png">`,
    `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
    `<meta property="og:url" content="${escHtml(origin + '/s/' + code)}">`,
    `<meta name="description" content="${escHtml(desc)}">`,
    `<meta name="robots" content="noindex">`,
    `<script>window.__QID=${JSON.stringify(q.id)};</script>`
  ].join('\n  ');
  const html = fs.readFileSync(path.join(__dirname, 'public', 'viewer.html'), 'utf-8')
    .replace(/<title>[^<]*<\/title>/, `<title>${escHtml(title)}</title>\n  ${meta}`);
  res.type('html').send(html);
});

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ===================================================
// 데이터 저장소: DATABASE_URL이 있으면 PostgreSQL, 없으면 로컬 JSON 파일
// ===================================================
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 3 })
  : null;
if (pool) pool.on('error', err => console.error('DB idle connection error:', err.message));
const store = new Map();
const dirtyKeys = new Set();
let flushChain = Promise.resolve();

function readSeed(filePath, defaultVal) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    return structuredClone(defaultVal);
  }
}

async function loadStore() {
  if (!pool) return;
  await pool.query('CREATE TABLE IF NOT EXISTS app_data (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const { rows } = await pool.query('SELECT key, value FROM app_data');
  rows.forEach(row => store.set(row.key, row.value));
  if (!process.env.SESSION_SECRET) {
    if (!store.has('session_secret')) {
      store.set('session_secret', sessionSecret);
      dirtyKeys.add('session_secret');
      await flushStore();
    }
    sessionSecret = store.get('session_secret');
  }
}

async function saveDirty() {
  for (const key of [...dirtyKeys]) {
    dirtyKeys.delete(key);
    try {
      await pool.query(
        'INSERT INTO app_data (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()',
        [key, JSON.stringify(store.get(key))]
      );
    } catch (err) {
      dirtyKeys.add(key);
      throw err;
    }
  }
}

function flushStore() {
  flushChain = flushChain.catch(() => {}).then(saveDirty);
  return flushChain;
}

// JSON 파일 헬퍼
function readJson(filePath, defaultVal) {
  if (pool) {
    const key = path.basename(filePath, '.json');
    if (!store.has(key)) store.set(key, readSeed(filePath, defaultVal));
    return structuredClone(store.get(key));
  }
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(defaultVal, null, 2), 'utf-8');
      return defaultVal;
    }
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    console.error('JSON read error:', filePath, err);
    return defaultVal;
  }
}

function writeJson(filePath, data) {
  if (pool) {
    const key = path.basename(filePath, '.json');
    store.set(key, structuredClone(data));
    dirtyKeys.add(key);
    return true;
  }
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('JSON write error:', filePath, err);
    return false;
  }
}

const DATA_DIR = path.join(__dirname, 'data');
const QUOTES_FILE = path.join(DATA_DIR, 'quotes.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DOORS_FILE = path.join(DATA_DIR, 'doors.json');
const LEDGER_FILE = path.join(DATA_DIR, 'ledger.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// 초기 파일 보장
readJson(QUOTES_FILE, []);
readJson(LEDGER_FILE, []);

// 기본 고정 단가표 및 회사 설정 초기값
const DEFAULT_SETTINGS = {
  companyName: 'Woodpecker',
  companyOwner: '대표 홍길동',
  companyBizNo: '123-45-67890',
  companyAddress: '경기도 남양주시 가구공단로 123',
  companyPhone: '010-0000-0000',
  bankName: '국민은행',
  bankAccount: '123402-04-567890',
  bankHolder: '',
  sealTextTop: '우드',
  sealTextBot: '팩커',
  
  // 고정 단가 및 제작 기준
  woodBodyName: '친환경 E0 자작합판 18T 원목 몸통',
  woodBodyPerMeter: 230000,
  
  countertopName: 'LG/롯데 40T 오로라 비앙코 인조대리석',
  countertopPerMeter: 180000,
  countertopHoleCut: 60000,
  
  installBase: 250000,
  installPerMeter: 40000,
  
  marginPercent: 25,
  depositPercent: 50,
  demolitionPrice: 200000,

  // 견적서 고정 부자재/하드웨어 항목 (웹에서 직접 추가/수정/삭제 가능)
  fixedItems: [
    { id: 'item-sink', name: '백조 Grand 사각 싱크볼 + 거위목 수전 세트', price: 210000, enabled: true },
    { id: 'item-hinge', name: '독일식 댐퍼 경첩 & 3단 볼레일 하드웨어 일체', price: 130000, enabled: true },
    { id: 'item-hood', name: '히든 슬림 빌트인 후드 (기본형)', price: 150000, enabled: false },
    { id: 'item-led', name: '상부장 하단 T5 온백색 LED 간접조명 시공', price: 60000, enabled: true }
  ]
};

// 기본 기성품 도어 초기 카탈로그
const DEFAULT_DOORS = [
  { id: 'yl-pet-white', vendor: '영림도어', style: 'flat', name: '영림 프리미엄 매트화이트 PET', finish: '무광 친환경 PET (18T MDF)', colorHex: '#fcfcfc', sqmPrice: 42000 },
  { id: 'yl-pet-cashmere', vendor: '영림도어', style: 'flat', name: '영림 소프트 캐시미어 크림', finish: '무광 PET (18T MDF)', colorHex: '#ede5d8', sqmPrice: 43000 },
  { id: 'yl-shaker-fog', vendor: '영림도어', style: 'shaker', name: '영림 쉐이커 엣지 포그그레이', finish: '수성 도장 마감 (22T MDF 프레임)', colorHex: '#c8cbd0', sqmPrice: 58000 },
  { id: 'yr-pet-charcoal', vendor: '예림임업', style: 'flat', name: '예림 벨벳 차콜그레이', finish: '지문방지 하이퍼PET (18T MDF)', colorHex: '#30343f', sqmPrice: 45000 },
  { id: 'yr-classic-cream', vendor: '예림임업', style: 'shaker', name: '예림 로열 클래식 크림도어', finish: '우레탄 5회 도장 (20T MDF)', colorHex: '#f5f0e6', sqmPrice: 72000 },
  { id: 'yr-pet-sage', vendor: '예림임업', style: 'flat', name: '예림 세이지 올리브 그린', finish: '무광 실키PET (18T MDF)', colorHex: '#6b7a69', sqmPrice: 47000 },
  { id: 'hs-milan-white', vendor: '한샘제휴', style: 'flat', name: '한샘 밀란 퓨어화이트', finish: '친환경 ASA 무광 마감', colorHex: '#fafafa', sqmPrice: 49000 },
  { id: 'hs-euro-oak', vendor: '한샘제휴', style: 'flat', name: '한샘 유로 내추럴 오크우드', finish: '입체 동조 엠보 우드 (18T MDF)', colorHex: '#cbb08b', sqmPrice: 54000 },
  { id: 'dj-warm-taupe', vendor: '대진/동화', style: 'flat', name: '동화자연마루 웜 토프베이지', finish: '내지문 슈퍼E0 무광', colorHex: '#d8cbba', sqmPrice: 44000 },
  { id: 'dj-walnut-line', vendor: '대진/동화', style: 'flat', name: '대진 프리미엄 다크월넛', finish: '천연 질감 무늬목 래핑', colorHex: '#483526', sqmPrice: 59000 }
];

// 초기 파일 보장
readJson(QUOTES_FILE, []);
readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
readJson(DOORS_FILE, DEFAULT_DOORS);

function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

// AI 키는 어떤 응답에도 포함하지 않음
function publicSettings(settings) {
  const { aiApiKey, smsApiKey, smsApiSecret, rolePass, partnerInfo, companyBackup, notifyTopic, ...rest } = settings;
  return rest;
}

// --- API 엔드포인트 ---

// 0. 서버 네트워크 정보
app.get('/api/server-info', (req, res) => {
  res.json({
    success: true,
    localIp: getLocalIpAddress(),
    port: PORT
  });
});

// 1. 설정 및 고정 단가표 조회/저장
// 작업 중인 입력값 자동 저장
const DRAFT_FILE = path.join(DATA_DIR, 'draft.json');
const DRAFT_IMAGE_FILE = path.join(DATA_DIR, 'draft_image.json');

// 작업 중 값은 대표·W·F 각자 따로 (서로 덮어쓰지 않게)
const draftFiles = req => {
  const role = sessionRole(req);
  const suffix = role && role !== 'admin' ? '_' + role : '';
  return [path.join(DATA_DIR, 'draft' + suffix + '.json'), path.join(DATA_DIR, 'draft_image' + suffix + '.json')];
};

app.get('/api/draft', (req, res) => {
  const [d, i] = draftFiles(req);
  res.json({ success: true, draft: readJson(d, {}), image: readJson(i, {}) });
});

app.post('/api/draft', (req, res) => {
  const { draft, image } = req.body || {};
  const [d, i] = draftFiles(req);
  if (draft) writeJson(d, draft);
  if (image) writeJson(i, image);
  res.json({ success: true });
});

app.get('/api/settings', (req, res) => {
  const settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, DEFAULT_SETTINGS) };
  res.json({ success: true, settings: publicSettings(settings) });
});

app.post('/api/settings', (req, res) => {
  const current = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  const { aiApiKey, smsApiKey, smsApiSecret, smsSender, rolePass, partnerInfo, companyBackup, notifyTopic, ...changes } = req.body;
  const updated = { ...current, ...changes };
  writeJson(SETTINGS_FILE, updated);
  res.json({ success: true, settings: publicSettings(updated) });
});

// 로그인한 역할 (화면을 W·F로 나누는 데 씀)
app.get('/api/me', (req, res) => {
  res.json({ success: true, role: sessionRole(req) });
});

// F 업체(제작사) 정보: 대표만 보고 고침. 고객 화면·계약서·문자·W/F 화면 어디에도 나가지 않음
const PARTNER_KEYS = ['name', 'owner', 'bizNo', 'address', 'phone', 'bankName', 'bankAccount', 'bankHolder', 'memo'];
app.get('/api/partner', (req, res) => {
  const st = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  res.json({ success: true, partner: st.partnerInfo || {}, backup: st.companyBackup || null });
});

app.post('/api/partner', (req, res) => {
  const b = req.body || {};
  const st = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  const next = {};
  PARTNER_KEYS.forEach(k => { next[k] = String(b[k] == null ? '' : b[k]).trim().slice(0, k === 'memo' ? 2000 : 200); });
  st.partnerInfo = next;
  writeJson(SETTINGS_FILE, st);
  res.json({ success: true, partner: next });
});

// 2. 기성 도어 카탈로그 조회/추가/수정/삭제
app.get('/api/doors', (req, res) => {
  const doors = readJson(DOORS_FILE, DEFAULT_DOORS);
  res.json({ success: true, doors });
});

app.post('/api/doors', (req, res) => {
  const doors = readJson(DOORS_FILE, DEFAULT_DOORS);
  const payload = req.body;
  if (payload.id) {
    const idx = doors.findIndex(d => d.id === payload.id);
    if (idx !== -1) {
      doors[idx] = { ...doors[idx], ...payload };
    } else {
      doors.push(payload);
    }
  } else {
    const newDoor = {
      id: 'door-' + Date.now().toString(36),
      vendor: payload.vendor || '자체등록',
      style: payload.style || 'flat',
      name: payload.name || '신규 도어',
      finish: payload.finish || '친환경 PET (18T MDF)',
      colorHex: payload.colorHex || '#f5f5f5',
      sqmPrice: parseInt(payload.sqmPrice) || 45000
    };
    doors.unshift(newDoor);
  }
  writeJson(DOORS_FILE, doors);
  res.json({ success: true, doors });
});

app.delete('/api/doors/:id', (req, res) => {
  let doors = readJson(DOORS_FILE, DEFAULT_DOORS);
  doors = doors.filter(d => d.id !== req.params.id);
  writeJson(DOORS_FILE, doors);
  res.json({ success: true, doors });
});

// ===================================================
// 고객 건 진행 단계
// 상담 → 실측(사진 도면) → 견적 → 계약 → 계약금 → 시공 → 잔금 → 완료 / 옆길: 보류, 미진행
// ===================================================
const STAGE_FLOW = ['lead', 'measure', 'quote', 'contract', 'deposit', 'install', 'balance', 'done'];
const STAGE_SIDE = ['hold', 'drop'];
const STAGE_ALL = [...STAGE_FLOW, ...STAGE_SIDE];

function hasQuote(q) {
  const total = Number(q.orderGrandTotal || (q.pricing && q.pricing.totalPrice) || 0);
  return Array.isArray(q.items) && q.items.length > 0 && q.source !== 'manual' && total > 0;
}

// 예전 자료(단계 없음)는 계약 상태와 내용으로 단계를 추정
function stageOf(q) {
  if (STAGE_ALL.includes(q.stage)) return q.stage;
  if (q.status === 'paid') return 'deposit';
  if (q.status === 'signed') return 'contract';
  if (hasQuote(q)) return 'quote';
  if (q.sketch) return 'measure';
  return 'lead';
}

function setStage(q, stage, note) {
  const now = new Date().toISOString();
  q.stage = stage;
  q.stageAt = now;
  q.history = Array.isArray(q.history) ? q.history : [];
  q.history.push({ stage, at: now, note: note || '' });
}

// 자동 진행: 앞 단계일 때만 앞으로 (보류·미진행 중이면 다시 흐름으로 복귀)
function advanceStage(q, stage, note) {
  const cur = stageOf(q);
  if (STAGE_SIDE.includes(cur) || STAGE_FLOW.indexOf(cur) < STAGE_FLOW.indexOf(stage)) setStage(q, stage, note);
}

function withStage(q) {
  return { ...q, stage: stageOf(q) };
}

// 3. 견적 목록 및 통계
app.get('/api/quotes', (req, res) => {
  const all = readJson(QUOTES_FILE, []);
  const quotes = sessionRole(req) === 'f' ? all.filter(q => q.po) : all;
  const totalCount = quotes.length;
  const signedCount = quotes.filter(q => q.status === 'signed' || q.status === 'paid').length;
  const paidCount = quotes.filter(q => q.status === 'paid').length;
  const totalRevenue = quotes
    .filter(q => q.status === 'paid' || q.status === 'signed')
    .reduce((sum, q) => sum + (q.pricing?.totalPrice || 0), 0);

  const stageCounts = {};
  STAGE_ALL.forEach(st => { stageCounts[st] = 0; });
  quotes.forEach(q => { stageCounts[stageOf(q)] += 1; });
  res.json({
    success: true,
    stats: { totalCount, signedCount, paidCount, totalRevenue, stageCounts },
    quotes: quotes.slice().reverse().map(withStage)
  });
});

// 4. 단일 견적 조회 (소비자 뷰어용 + 현재 설정 정보 포함)
app.get('/api/quotes/:id', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const quote = quotes.find(q => q.id === req.params.id);
  if (!quote) {
    return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });
  }
  const settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, DEFAULT_SETTINGS) };
  // 서명된 계약은 서명 당시 내용(스냅샷)으로만 보여줌 → 이후 수정해도 계약서는 그대로
  const snap = quote.contractSnapshot;
  if (snap) {
    const { settings: snapSettings, ...fields } = snap;
    return res.json({ success: true, quote: withStage({ ...quote, ...fields }), settings: snapSettings || publicSettings(settings) });
  }
  res.json({ success: true, quote: withStage(quote), settings: publicSettings(settings) });
});

// 5. 신규 견적 저장
app.post('/api/quotes', (req, res) => {
  try {
    const quotes = readJson(QUOTES_FILE, []);
    const newQuote = {
      id: 'QT-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 5).toUpperCase(),
      createdAt: new Date().toISOString(),
      status: 'pending',
      customer: {
        name: req.body.customerName || '고객님',
        phone: req.body.customerPhone || '',
        address: req.body.customerAddress || ''
      },
      items: req.body.items || [],
      orderGrandTotal: req.body.orderGrandTotal || (req.body.pricing?.totalPrice || 0),
      orderGrandDeposit: req.body.orderGrandDeposit || (req.body.pricing?.depositPrice || 0),
      spec: req.body.spec || {},
      pricing: req.body.pricing || {},
      capturedImage: req.body.capturedImage || null,
      memo: req.body.memo || '',
      siteName: req.body.siteName || '',
      repName: req.body.repName || '',
      measureDate: req.body.measureDate || '',
      sketch: req.body.sketch || null,
      source: req.body.source === 'manual' ? 'manual' : 'drawing',
      installDate: req.body.installDate || '',
      history: []
    };
    const firstStage = hasQuote(newQuote) ? 'quote' : (newQuote.sketch ? 'measure' : 'lead');
    setStage(newQuote, firstStage, '등록');

    quotes.push(newQuote);
    writeJson(QUOTES_FILE, quotes);

    res.json({
      success: true,
      quote: withStage(newQuote),
      localIp: getLocalIpAddress(),
      port: PORT
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5-0. 홈페이지 온라인 문의 → 고객 관리에 '상담'으로 등록
const inquiryHits = new Map();
app.post('/api/public/inquiry', (req, res) => {
  const b = req.body || {};
  const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  if (b.website) return res.json({ success: true });
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  const recent = (inquiryHits.get(ip) || []).filter(t => now - t < 60 * 60 * 1000);
  if (recent.length >= 5) return res.status(429).json({ success: false, message: '문의가 너무 많습니다. 잠시 후 다시 시도해주세요.' });
  const name = clip(b.name, 40);
  const phone = clip(b.phone, 30);
  if (!name || !/^[0-9+\-\s()]{8,30}$/.test(phone)) return res.status(400).json({ success: false, message: '이름과 연락처를 정확히 입력해주세요.' });
  if (!b.agree) return res.status(400).json({ success: false, message: '개인정보 수집에 동의해주세요.' });
  recent.push(now);
  inquiryHits.set(ip, recent);
  if (inquiryHits.size > 1000) inquiryHits.clear();
  const kind = b.kind === '일반문의' ? '일반문의' : '제품문의';
  const email = clip(b.email, 100);
  const content = clip(b.content, 3000);
  const quotes = readJson(QUOTES_FILE, []);
  const q = {
    id: 'QT-' + now.toString(36).toUpperCase() + Math.random().toString(36).substring(2, 5).toUpperCase(),
    createdAt: new Date(now).toISOString(),
    status: 'pending',
    customer: { name, phone, address: '' },
    items: [], orderGrandTotal: 0, orderGrandDeposit: 0, spec: {}, pricing: {}, capturedImage: null,
    memo: `[홈페이지 ${kind}]` + (email ? `\n이메일: ${email}` : '') + (content ? `\n${content}` : ''),
    siteName: '', repName: '', measureDate: '', sketch: null, source: 'manual', installDate: '', history: []
  };
  setStage(q, 'lead', '홈페이지 문의');
  quotes.push(q);
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true });
});

// 5-1. 견적/고객 정보 수정 (수기 입력 및 도면 재저장)
app.patch('/api/quotes/:id', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const quote = quotes.find(q => q.id === req.params.id);
  if (!quote) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });
  const b = req.body || {};
  const contractKeys = ['items', 'spec', 'pricing', 'capturedImage', 'sketch', 'orderGrandTotal', 'orderGrandDeposit'];
  if (quote.status !== 'pending' && contractKeys.some(k => b[k] !== undefined)) {
    return res.status(409).json({ success: false, message: '서명 또는 입금이 끝난 계약의 도면과 금액은 바꿀 수 없습니다. 상태를 견적 대기로 바꾼 뒤 수정하세요.' });
  }
  // 고객이 서명한 계약은 계약 내용(고객 정보·품목·금액·산출표·현장명)을 바꿀 수 없음 → 바꾸려면 새 고객 건으로
  const signedLocked = !!(quote.signatureImage || quote.contractSnapshot);
  const lockedKeys = ['customerName', 'customerPhone', 'customerAddress', 'rough', 'siteName', ...contractKeys];
  if (signedLocked && (lockedKeys.some(k => b[k] !== undefined) || (b.status !== undefined && b.status !== quote.status && b.status !== 'paid'))) {
    return res.status(409).json({ success: false, message: '고객이 서명한 계약서는 수정할 수 없습니다. 내용을 바꾸려면 새 고객 건으로 다시 만들어 주세요.' });
  }
  const fieldMap = { customerName: 'name', customerPhone: 'phone', customerAddress: 'address' };
  Object.keys(fieldMap).forEach(k => {
    if (b[k] !== undefined) quote.customer[fieldMap[k]] = String(b[k]).trim();
  });
  // 가견적(산출표): 고객별로 저장, 고객용 링크에서 보여줌
  if (b.rough !== undefined) {
    if (b.rough !== null && (typeof b.rough !== 'object' || JSON.stringify(b.rough).length > 50000)) {
      return res.status(400).json({ success: false, message: '산출표 자료가 올바르지 않습니다.' });
    }
    quote.rough = b.rough;
  }
  ['memo', 'siteName', 'repName', 'measureDate', 'installDate', 'holdUntil', 'dropReason', 'asMemo', ...contractKeys].forEach(k => {
    if (b[k] !== undefined) quote[k] = b[k];
  });
  if (b.items !== undefined) quote.source = 'drawing';
  if (b.status === 'pending' && quote.signatureImage) {
    return res.status(409).json({ success: false, message: '고객이 서명한 계약서는 되돌릴 수 없습니다. 내용을 바꾸려면 새 고객 건으로 다시 만들어 주세요.' });
  }
  if (['pending', 'signed', 'paid'].includes(b.status)) quote.status = b.status;

  // 자동 진행: 사진 도면 저장 → 실측, 견적 저장 → 견적
  if (b.sketch) advanceStage(quote, 'measure', '사진 도면');
  if (b.items !== undefined && hasQuote(quote)) advanceStage(quote, 'quote', '견적 작성');

  // 직접 단계 변경 (앞·뒤 모두 가능)
  if (b.stage !== undefined) {
    if (!STAGE_ALL.includes(b.stage)) return res.status(400).json({ success: false, message: '알 수 없는 단계입니다.' });
    const now = new Date().toISOString();
    if (b.stage === 'contract' && quote.status === 'pending') { quote.status = 'signed'; quote.signedAt = quote.signedAt || now; }
    if (['deposit', 'install', 'balance', 'done'].includes(b.stage) && quote.status !== 'paid') { quote.status = 'paid'; quote.paidAt = quote.paidAt || now; }
    if (b.stage === 'balance' || b.stage === 'done') quote.balancePaidAt = quote.balancePaidAt || now;
    if (b.stage === 'done') quote.completedAt = quote.completedAt || now;
    if (stageOf(quote) !== b.stage) setStage(quote, b.stage, b.stageNote);
  }
  // 시공일을 잡으면 시공 단계로
  if (b.installDate && ['contract', 'deposit'].includes(stageOf(quote))) advanceStage(quote, 'install', '시공일 ' + b.installDate);

  quote.updatedAt = new Date().toISOString();
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true, quote: withStage(quote) });
});

// 문자 발송 (솔라피)
app.get('/api/sms/config', (req, res) => {
  const st = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  res.json({ success: true, configured: !!(st.smsApiKey && st.smsApiSecret && st.smsSender), sender: st.smsSender || '' });
});

app.post('/api/sms/config', (req, res) => {
  const st = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  const b = req.body || {};
  if (b.apiKey) st.smsApiKey = String(b.apiKey).trim();
  if (b.apiSecret) st.smsApiSecret = String(b.apiSecret).trim();
  if (b.sender !== undefined) st.smsSender = String(b.sender).replace(/\D/g, '');
  writeJson(SETTINGS_FILE, st);
  res.json({ success: true, configured: !!(st.smsApiKey && st.smsApiSecret && st.smsSender) });
});

app.post('/api/sms/send', async (req, res) => {
  const st = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  if (!st.smsApiKey || !st.smsApiSecret || !st.smsSender) {
    return res.status(400).json({ success: false, needConfig: true, message: '문자 발송 설정이 없습니다.' });
  }
  const to = String((req.body && req.body.to) || '').replace(/\D/g, '');
  const text = String((req.body && req.body.text) || '').trim();
  if (!/^01\d{8,9}$/.test(to)) return res.status(400).json({ success: false, message: '휴대전화 번호를 확인해주세요.' });
  if (!text || text.length > 1000) return res.status(400).json({ success: false, message: '문자 내용은 1~1000자여야 합니다.' });
  try {
    const date = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const signature = crypto.createHmac('sha256', st.smsApiSecret).update(date + salt).digest('hex');
    const r = await fetch('https://api.solapi.com/messages/v4/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `HMAC-SHA256 apiKey=${st.smsApiKey}, date=${date}, salt=${salt}, signature=${signature}`
      },
      body: JSON.stringify({ message: { to, from: st.smsSender, text } })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ success: false, message: '발송 실패: ' + (data.errorMessage || r.status) });
    res.json({ success: true, messageId: data.messageId || '', status: data.statusMessage || '접수됨' });
  } catch (err) {
    res.status(502).json({ success: false, message: '발송 실패: ' + err.message });
  }
});

// 고객 건별 현장 사진 (목록이 무거워지지 않도록 따로 저장)
const photoFile = id => path.join(DATA_DIR, 'photo_' + String(id).replace(/[^A-Za-z0-9-]/g, '') + '.json');

app.get('/api/quotes/:id/photo', (req, res) => {
  const saved = readJson(photoFile(req.params.id), { src: '' });
  res.json({ success: true, src: saved.src || '' });
});

app.put('/api/quotes/:id/photo', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  if (!quotes.some(q => q.id === req.params.id)) return res.status(404).json({ success: false, message: '고객을 찾을 수 없습니다.' });
  const src = String((req.body && req.body.src) || '');
  if (src && !/^data:image\/(jpeg|png|webp);base64,/.test(src)) return res.status(400).json({ success: false, message: '사진 형식 오류' });
  writeJson(photoFile(req.params.id), { src });
  res.json({ success: true });
});

// 6. 견적 삭제 (관리자용)
app.delete('/api/quotes/:id', (req, res) => {
  let quotes = readJson(QUOTES_FILE, []);
  quotes = quotes.filter(q => q.id !== req.params.id);
  writeJson(QUOTES_FILE, quotes);
  writeJson(photoFile(req.params.id), { src: '' });
  writeJson(signedPdfFile(req.params.id), { pdf: '' });
  writeJson(contractDocFile(req.params.id), { pages: [] });
  res.json({ success: true });
});

// 7. 계약서 서명 날인
const signedPdfFile = id => path.join(DATA_DIR, 'signedpdf_' + String(id).replace(/[^A-Za-z0-9-]/g, '') + '.json');
const contractDocFile = id => path.join(DATA_DIR, 'contractdoc_' + String(id).replace(/[^A-Za-z0-9-]/g, '') + '.json');
const SNAPSHOT_KEYS = ['contractDoc', 'customer', 'items', 'spec', 'pricing', 'orderGrandTotal', 'orderGrandDeposit', 'depositPercent', 'installDate', 'poConfirm', 'rough', 'createdAt', 'siteName'];

// 관리자 화면 오류를 서버 로그에 남김 (원인 확인용)
app.post('/api/client-log', (req, res) => {
  const b = req.body || {};
  const errs = (Array.isArray(b.errs) ? b.errs : []).slice(0, 10).map(x => String(x).slice(0, 300));
  console.warn('[client-error]', String(b.where || '').slice(0, 40), JSON.stringify(errs), 'w=' + Number(b.w || 0), String(b.ua || '').slice(0, 160));
  res.json({ success: true });
});

// 서명 알림: 무료 푸시(ntfy.sh). 추측할 수 없는 주제 이름을 대표 폰의 ntfy 앱에서 구독하면 알림이 옴
function getNotifyTopic() {
  const cur = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  if (cur.notifyTopic) return cur.notifyTopic;
  const topic = 'wp-' + crypto.randomBytes(12).toString('hex');
  writeJson(SETTINGS_FILE, { ...cur, notifyTopic: topic });
  return topic;
}
async function pushNotify(title, message, click) {
  try {
    getNotifyTopic(); // 아직 설정 화면을 안 열었어도 주제를 만들어 둠 (나중에 구독해도 최근 알림을 볼 수 있음)
    const cur = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
    if (!cur.notifyTopic || cur.notifyOff) return false;
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch('https://ntfy.sh/', {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: cur.notifyTopic, title, message, tags: ['memo'], priority: 4, ...(click ? { click } : {}) })
    });
    clearTimeout(t);
    if (!r.ok) console.warn('[notify] ntfy', r.status);
    return r.ok;
  } catch (e) { console.warn('[notify] fail', e.message); return false; }
}
app.get('/api/notify', (req, res) => {
  const topic = getNotifyTopic();
  const cur = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  res.json({ success: true, topic, url: 'https://ntfy.sh/' + topic, off: !!cur.notifyOff });
});
app.post('/api/notify/test', async (req, res) => {
  getNotifyTopic();
  const ok = await pushNotify('알림 테스트', '계약서 서명 알림이 이 폰으로 옵니다.');
  res.json({ success: ok, message: ok ? '보냈습니다.' : '보내지 못했습니다. 잠시 후 다시 해 보세요.' });
});
app.post('/api/notify/off', (req, res) => {
  const cur = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  writeJson(SETTINGS_FILE, { ...cur, notifyOff: !!(req.body && req.body.off) });
  res.json({ success: true });
});

// 짧은 링크 만들기 (이미 있으면 그대로)
// 고객 링크용 대표 주소: 이 도메인이 실제로 이 앱에 연결돼 있을 때만 사용 (아니면 지금 접속한 주소)
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://woodpeckerofficial.com').replace(/\/+$/, '');
const APP_ID = crypto.createHash('sha256').update('app-id:' + sessionSecret).digest('hex').slice(0, 16);
app.get('/app-id', (req, res) => { res.set('Cache-Control', 'no-store'); res.type('text').send(APP_ID); });
let publicBaseCache = { ok: false, at: 0 };
async function publicBaseOk() {
  if (Date.now() - publicBaseCache.at < 10 * 60 * 1000) return publicBaseCache.ok;
  let ok = false;
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch(PUBLIC_BASE_URL + '/app-id', { signal: ctrl.signal });
    clearTimeout(t);
    ok = r.ok && (await r.text()).trim() === APP_ID;
  } catch (e) { ok = false; }
  publicBaseCache = { ok, at: Date.now() };
  return ok;
}

app.post('/api/quotes/:id/short-link', async (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const q = quotes.find(x => x.id === req.params.id);
  if (!q) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });
  if (!q.shortCode) { q.shortCode = newShortCode(quotes); writeJson(QUOTES_FILE, quotes); }
  const base = (await publicBaseOk()) ? PUBLIC_BASE_URL : '';
  res.json({ success: true, code: q.shortCode, path: '/s/' + q.shortCode, url: base ? base + '/s/' + q.shortCode : '' });
});

// 확정된 계약서 원본(쪽 이미지)을 고객 건에 붙이기 → 고객은 이 계약서 그대로 보고 서명
app.get('/api/quotes/:id/contract-doc', (req, res) => {
  const d = readJson(contractDocFile(req.params.id), { pages: [] });
  res.json({ success: true, name: d.name || '', pages: Array.isArray(d.pages) ? d.pages : [] });
});
app.put('/api/quotes/:id/contract-doc', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const q = quotes.find(x => x.id === req.params.id);
  if (!q) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });
  if (q.signatureImage || q.contractSnapshot) return res.status(409).json({ success: false, message: '서명이 끝난 계약서는 바꿀 수 없습니다.' });
  const pages = Array.isArray(req.body && req.body.pages) ? req.body.pages.map(String) : [];
  const total = pages.reduce((n, p) => n + p.length, 0);
  if (!pages.length || pages.length > 20 || total > 12 * 1024 * 1024
    || !pages.every(p => /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p))) {
    return res.status(400).json({ success: false, message: '계약서 쪽 이미지가 올바르지 않습니다. (최대 20쪽)' });
  }
  const name = String((req.body && req.body.name) || '').slice(0, 120);
  writeJson(contractDocFile(q.id), { name, pages });
  q.contractDoc = {
    name, pageCount: pages.length, uploadedAt: new Date().toISOString(),
    hash: crypto.createHash('sha256').update(pages.join('|')).digest('hex')
  };
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true, contractDoc: q.contractDoc });
});
app.delete('/api/quotes/:id/contract-doc', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const q = quotes.find(x => x.id === req.params.id);
  if (!q) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });
  if (q.signatureImage || q.contractSnapshot) return res.status(409).json({ success: false, message: '서명이 끝난 계약서는 바꿀 수 없습니다.' });
  writeJson(contractDocFile(q.id), { pages: [] });
  delete q.contractDoc;
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true });
});

app.post('/api/quotes/:id/sign', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const idx = quotes.findIndex(q => q.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });
  const q = quotes[idx];
  if (q.signatureImage || q.contractSnapshot) return res.status(409).json({ success: false, message: '이미 서명이 끝난 계약서입니다.' });
  const sig = String((req.body && req.body.signature) || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length > 400000) return res.status(400).json({ success: false, message: '서명 이미지가 올바르지 않습니다.' });

  const settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, DEFAULT_SETTINGS) };
  const snap = JSON.parse(JSON.stringify(SNAPSHOT_KEYS.reduce((o, k) => { if (q[k] !== undefined) o[k] = q[k]; return o; }, {})));
  snap.settings = publicSettings(settings);
  q.contractSnapshot = snap;
  q.status = 'signed';
  q.signedAt = new Date().toISOString();
  q.signatureImage = sig;
  q.signMeta = { ip: String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 60), ua: String(req.headers['user-agent'] || '').slice(0, 200) };
  advanceStage(q, 'contract', '고객 서명');
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true, quote: q });
  // 대표에게 서명 알림 (응답 뒤, 실패해도 서명에는 영향 없음)
  const kst = new Date(Date.now() + 9 * 3600000).toISOString().replace('T', ' ').slice(0, 16);
  const total = (q.poConfirm && q.poConfirm.grand) || q.orderGrandTotal || 0;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
  pushNotify('계약서 서명 완료', `${(q.customer && q.customer.name) || '고객'}님이 계약서에 서명했습니다.${total ? ' 합계 ' + Number(total).toLocaleString('ko-KR') + '원.' : ''} (${kst})`, proto + '://' + req.get('host') + '/admin')
    .then(ok => { if (ok) { const qs = readJson(QUOTES_FILE, []); const x = qs.find(y => y.id === q.id); if (x) { x.signNotifiedAt = new Date().toISOString(); writeJson(QUOTES_FILE, qs); } } });
});

// 서명본 PDF: 서명한 화면에서 만들어 한 번만 올림 (관리자 화면에서 열람)
app.post('/api/quotes/:id/signed-pdf', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const q = quotes.find(x => x.id === req.params.id);
  if (!q) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });
  if (!q.signatureImage) return res.status(409).json({ success: false, message: '서명 전입니다.' });
  if (q.signedPdfAt) return res.json({ success: true, already: true });
  const pdf = String((req.body && req.body.pdf) || '');
  const m = pdf.match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/);
  if (!m || pdf.length > 12 * 1024 * 1024) return res.status(400).json({ success: false, message: 'PDF 형식이 올바르지 않습니다.' });
  const buf = Buffer.from(m[1], 'base64');
  if (buf.slice(0, 5).toString() !== '%PDF-') return res.status(400).json({ success: false, message: 'PDF 형식이 올바르지 않습니다.' });
  writeJson(signedPdfFile(q.id), { pdf });
  q.signedPdfAt = new Date().toISOString();
  q.signedPdfHash = crypto.createHash('sha256').update(buf).digest('hex');
  q.signedPdfSize = buf.length;
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true });
});

app.get('/api/quotes/:id/signed.pdf', (req, res) => {
  const saved = readJson(signedPdfFile(req.params.id), { pdf: '' });
  const m = String(saved.pdf || '').match(/^data:application\/pdf;base64,(.+)$/);
  if (!m) return res.status(404).type('text').send('서명본 PDF가 아직 없습니다.');
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `inline; filename="${String(req.params.id).replace(/[^A-Za-z0-9-]/g, '')}.pdf"`);
  res.set('Cache-Control', 'no-store');
  res.send(Buffer.from(m[1], 'base64'));
});

// 8. 입금 확인 처리
app.post('/api/quotes/:id/payment', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const idx = quotes.findIndex(q => q.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });

  quotes[idx].status = 'paid';
  quotes[idx].paidAt = new Date().toISOString();
  quotes[idx].depositAmount = req.body.depositAmount || (quotes[idx].pricing && quotes[idx].pricing.depositPrice) || 0;
  advanceStage(quotes[idx], 'deposit', '계약금 입금');
  writeJson(QUOTES_FILE, quotes);

  res.json({ success: true, quote: quotes[idx] });
});

// ===================================================
// 발주 흐름: W 발주서 → F 실측 → F 발주 확정서(실견적·시공일) → 대표 계약서 발송 → 고객 서명
//           → F 제작 → F 시공 → 사후관리 / W 리뷰
// ===================================================
function flowRoleOk(req, res, roles) {
  const role = sessionRole(req);
  if (role === 'admin' || roles.includes(role)) return true;
  res.status(403).json({ success: false, message: '이 업체 화면에서는 할 수 없는 일입니다.' });
  return false;
}

function findQuote(id) {
  const quotes = readJson(QUOTES_FILE, []);
  return { quotes, quote: quotes.find(q => q.id === id) };
}

const clipText = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

// W → F 발주서 (가견적 + 고객 정보 + 요청사항, 도면은 치수로 다시 그림)
app.post('/api/quotes/:id/po', (req, res) => {
  if (!flowRoleOk(req, res, ['w'])) return;
  const { quotes, quote } = findQuote(req.params.id);
  if (!quote) return res.status(404).json({ success: false, message: '고객을 찾을 수 없습니다.' });
  if (quote.po && quote.po.status === 'confirmed') return res.status(409).json({ success: false, message: 'F 업체가 이미 발주를 확정했습니다.' });
  if (quote.signatureImage || quote.contractSnapshot) return res.status(409).json({ success: false, message: '고객이 서명한 계약은 바꿀 수 없습니다.' });
  const b = req.body || {};
  const rough = b.rough;
  if (!rough || typeof rough !== 'object' || !rough.sheet || !Array.isArray(rough.sheet.rows) || !rough.sheet.rows.length || JSON.stringify(rough).length > 50000) {
    return res.status(400).json({ success: false, message: '가견적(산출표)을 먼저 넣어주세요.' });
  }
  const now = new Date().toISOString();
  quote.rough = { ...rough, savedAt: now };
  quote.po = { status: 'sent', sentAt: now, request: clipText(b.request, 2000), formula: rough.formula || {}, sheet: rough.sheet };
  advanceStage(quote, 'measure', '발주서 전송');
  quote.updatedAt = now;
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true, quote: withStage(quote) });
});

// F: 실측 끝
app.post('/api/quotes/:id/po/measured', (req, res) => {
  if (!flowRoleOk(req, res, ['f'])) return;
  const { quotes, quote } = findQuote(req.params.id);
  if (!quote || !quote.po) return res.status(404).json({ success: false, message: '발주서를 찾을 수 없습니다.' });
  quote.po.measuredAt = quote.po.measuredAt || new Date().toISOString();
  if (req.body && req.body.measureNote !== undefined) quote.po.measureNote = clipText(req.body.measureNote, 2000);
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true, quote: withStage(quote) });
});

// F → 대표 발주 확정서 (실견적 공급가액 + 시공일)
app.post('/api/quotes/:id/po/confirm', (req, res) => {
  if (!flowRoleOk(req, res, ['f'])) return;
  const { quotes, quote } = findQuote(req.params.id);
  if (!quote || !quote.po) return res.status(404).json({ success: false, message: '발주서를 찾을 수 없습니다.' });
  if (quote.status !== 'pending') return res.status(409).json({ success: false, message: '고객 서명이 끝난 건은 금액을 바꿀 수 없습니다.' });
  const b = req.body || {};
  const supply = Math.round(Number(b.supply));
  if (!(supply > 0) || supply > 10000000000) return res.status(400).json({ success: false, message: '실견적 공급가액을 넣어주세요.' });
  if (!isDate(b.installDate)) return res.status(400).json({ success: false, message: '시공일을 골라주세요.' });
  let rows = null;
  if (b.sheet && Array.isArray(b.sheet.rows) && b.sheet.rows.length && JSON.stringify(b.sheet).length < 50000) rows = b.sheet.rows;
  const st = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, DEFAULT_SETTINGS) };
  const pct = Number(st.depositPercent) > 0 ? Number(st.depositPercent) : 50;
  const vat = Math.round(supply * 0.1);
  const grand = supply + vat;
  const deposit = Math.round(grand * pct / 100 / 10000) * 10000;
  const now = new Date().toISOString();
  quote.poConfirm = { at: now, supply, vat, grand, installDate: b.installDate, note: clipText(b.note, 2000), rows };
  quote.po.status = 'confirmed';
  quote.po.measuredAt = quote.po.measuredAt || now;
  quote.orderGrandTotal = grand;
  quote.orderGrandDeposit = deposit;
  quote.depositPercent = pct;
  quote.installDate = b.installDate;
  advanceStage(quote, 'quote', '발주 확정서');
  quote.updatedAt = now;
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true, quote: withStage(quote) });
});

// 진행 표시: 계약서 발송·제작 완료·시공 완료·리뷰
const FLOW_ACTIONS = {
  contractSent: ['w'], made: ['f'], installed: ['f'], reviewRequested: ['w'], reviewDone: ['w']
};
app.post('/api/quotes/:id/flow', (req, res) => {
  const action = req.body && req.body.action;
  if (!FLOW_ACTIONS[action]) return res.status(400).json({ success: false, message: '알 수 없는 작업입니다.' });
  if (!flowRoleOk(req, res, FLOW_ACTIONS[action])) return;
  const { quotes, quote } = findQuote(req.params.id);
  if (!quote) return res.status(404).json({ success: false, message: '고객을 찾을 수 없습니다.' });
  const now = new Date().toISOString();
  if (action === 'contractSent') {
    quote.contractSentAt = now;
  } else if (action === 'made') {
    if (quote.status === 'pending') return res.status(409).json({ success: false, message: '고객 서명 전입니다.' });
    quote.madeAt = quote.madeAt || now;
    advanceStage(quote, 'install', '제작 완료');
  } else if (action === 'installed') {
    if (!quote.madeAt) return res.status(409).json({ success: false, message: '제작 완료를 먼저 눌러주세요.' });
    quote.installedAt = quote.installedAt || now;
    advanceStage(quote, 'balance', '시공 완료');
  } else if (action === 'reviewRequested') {
    quote.review = { ...(quote.review || {}), requestedAt: now };
  } else if (action === 'reviewDone') {
    quote.review = { ...(quote.review || {}), doneAt: now, memo: clipText(req.body.memo, 1000) };
  }
  quote.updatedAt = now;
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true, quote: withStage(quote) });
});

// ===================================================
// 현장 스케치 AI 비전 자동 판독 API (치수/품목/구조 인식)
// ===================================================
const SKETCH_CAT_COLORS = {
  sink: '#FEE2E2',
  tall: '#DCFCE7',
  wardrobe: '#E0E7FF',
  shoe_cabinet: '#FEF9C3',
  island: '#F3E8FF',
  drawers: '#FFEDD5',
  storage: '#F1F5F9',
  bathroom: '#E0F2FE',
  partition: '#FEF3C7'
};

function getAiVisionConfig() {
  const settings = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  // 환경변수를 항상 우선 사용 (재배포해도 유지됨)
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return {
      hasKey: true,
      provider: 'gemini',
      apiKey: process.env.GEMINI_API_KEY.trim(),
      source: 'env'
    };
  }
  if (process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim()) {
    return {
      hasKey: true,
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY.trim(),
      source: 'env'
    };
  }
  if (settings.aiApiKey && settings.aiApiKey.trim()) {
    return {
      hasKey: true,
      provider: settings.aiProvider || 'gemini',
      apiKey: settings.aiApiKey.trim(),
      source: 'settings'
    };
  }
  return { hasKey: false, provider: 'gemini', apiKey: '', source: 'none' };
}

app.get('/api/sketch/ai-config', (req, res) => {
  const cfg = getAiVisionConfig();
  res.json({
    success: true,
    hasKey: cfg.hasKey,
    provider: cfg.provider,
    source: cfg.source
  });
});

app.post('/api/sketch/ai-config', (req, res) => {
  const { provider, apiKey } = req.body;
  const settings = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  if (provider) settings.aiProvider = provider === 'openai' ? 'openai' : 'gemini';
  // 환경변수로 고정된 경우 화면에서 덮어쓰지 않음
  if (apiKey !== undefined && getAiVisionConfig().source !== 'env') settings.aiApiKey = String(apiKey).trim();
  writeJson(SETTINGS_FILE, settings);
  const cfg = getAiVisionConfig();
  res.json({
    success: true,
    hasKey: cfg.hasKey,
    provider: cfg.provider,
    source: cfg.source
  });
});

const SKETCH_PROMPT = `당신은 대한민국 맞춤 가구·인테리어 30년 경력의 현장 실측 및 CAD 도면 설계 전문가입니다.
첨부된 현장 손스케치/메모 사진 속의 손글씨 치수(mm/m/자), 기호, 가구 명칭, 공간 구획을 하나도 빠짐없이 정밀 판독하여 아래 JSON 형식으로만 반환하세요.

[판독 규칙]
1. 단위 변환:
   - 모든 치수는 mm 단위 정수로 변환하세요. (예: 3m -> 3000, 1.8m -> 1800, 10자 -> 3000, 1965 -> 1965)
   - 천장고 표기("H2460", "H 2400", "천장 2350" 등)는 room.ceilingHeight에 반영하고, 키큰장/붙박이장/자바라 높이(h)에도 적용하세요.
   - 깊이가 명시되지 않은 경우 한국 표준 규격을 적용하세요: 싱크대(600), 냉장고장/키큰장(600), 붙박이장(650), 신발장(350), 아일랜드(800). 명시되어 있으면(예: 700, 975) 반드시 그 수치를 그대로 사용하세요.
   - 싱크대 하부장 높이가 미기재 시 기본 860mm를 사용하세요.
2. 품목 분류 (category는 반드시 아래 9개 중 하나만 사용):
   - "sink": 주방 씽크대, 하부장, 싱크볼, 개수대, 조리대, 가스대/인덕션대 (일자/ㄱ자/ㄷ자)
   - "tall": 냉장고장, 김치냉장고장, 키큰장, 팬트리장, 가전수납장, 오븐장
   - "wardrobe": 붙박이장, 드레스룸, 슬라이딩장, 이불장
   - "shoe_cabinet": 신발장, 현관장
   - "island": 아일랜드 식탁, 보조식탁, 반도형 카운터
   - "drawers": 서랍장, 3단/4단/5단 서랍, 화장대
   - "storage": 일반 수납장, 다용도실 장, 세탁기장, 보조장
   - "bathroom": 화장실, 욕실, 샤워실, 바닥 타일 구역
   - "partition": 자바라, 홀딩도어, 가벽, 중문, 파티션
0. 사진 방향:
   - 사진이 옆으로 누워 있거나 거꾸로면, 글씨가 바로 읽히는 방향으로 돌려서 보고 판단하세요. 왼쪽·오른쪽·위·아래는 모두 돌린 뒤 기준입니다.
   - photoRotation: 글씨가 바로 읽히려면 사진을 시계 방향으로 몇 도 돌려야 하는지 (0, 90, 180, 270).
   - box 좌표만은 원래 받은 사진 기준으로 적으세요.
3. 이미지 위치 좌표 (box):
   - 해당 가구/구역이 사진 내에서 차지하는 영역을 퍼센트(0~100) 좌표 { "x": 좌측%, "y": 상단%, "w": 너비%, "h": 높이% }로 정확히 추정하세요.

4. 배치 좌표 (평면도 기준, 방의 왼쪽 위 모서리가 0,0, 오른쪽이 x, 아래가 y, 단위 mm):
   - x, y는 회전한 뒤 가구가 차지하는 사각형의 왼쪽 위 좌표입니다. 스케치에서 위치를 알 수 없으면 null로 두세요.
   - rot: 등을 대는 벽이 위쪽이면 0, 왼쪽이면 90, 아래쪽이면 180, 오른쪽이면 270.
5. 꺾인 쪽이 왼쪽인 ㄱ자는 layout "L", 오른쪽이면 "R", ㄷ자는 "U"로 하고 꺾인 쪽 길이를 sideLength에 적으세요.
6. 글씨가 흐리거나 추정한 치수가 있는 품목은 uncertain을 true로 하고 무엇이 불확실한지 notes에 적으세요. 보이지 않는 품목을 지어내지 마세요.
7. 씽크대 상부장은 따로 품목으로 만들지 말고 같은 하부장(category "sink")에 합치세요. 상부장이 있으면 hasUpper true, 없으면 false로 하고 상부장 높이 upperH(미기재 700), 상부장 깊이 upperD(미기재 350), 상판과 상부장 사이 벽 높이 midH(미기재 650)를 적으세요. 이때 h는 하부장 높이입니다.
8. 씽크대(category "sink")는 하부장 안의 개수대(싱크볼)와 가열대(가스레인지/인덕션) 위치를 꼭 적으세요. 하부장을 정면에서 볼 때 왼쪽 끝이 0입니다.
   - sinkPos: 개수대 중심이 왼쪽 끝에서 몇 mm인지, sinkW: 개수대 칸 폭(mm)
   - cookPos: 가열대 중심이 왼쪽 끝에서 몇 mm인지, cookW: 가열대 칸 폭(mm)
   - cooktopType: 가스레인지면 "gas", 인덕션/하이라이트면 "induction", 알 수 없으면 null
   - 그림으로 위치만 보이고 숫자가 없으면 그림 비율로 추정하세요. 그림에도 없으면 null로 두세요.
   - 개수대(싱크볼), 가스레인지, 인덕션은 절대 따로 품목으로 만들지 마세요. 싱크대 품목의 sinkPos/sinkW/cookPos/cookW/cooktopType으로만 적으세요.
   - ㄱ자·ㄷ자로 꺾인 주방은 벽마다 나누지 말고 품목 하나로 만들고 layout과 sideLength로 꺾인 쪽을 적으세요. 이때 w는 정면(가장 긴 쪽) 길이입니다.
   - segments: 싱크대 정면(가장 긴 쪽)을 왼쪽부터 오른쪽까지 칸으로 나눈 목록. 스케치에 칸 치수가 적혀 있으면 빠짐없이 그대로 적으세요.
     각 칸은 { "t": 종류, "w": 폭mm, "read": 사진에 숫자로 적혀 있으면 true }. 종류는 다음 중 하나:
     "corner"(ㄱ자 코너 부분), "sink"(개수대), "cook"(가스레인지/인덕션 칸), "drawer"(서랍), "door"(일반 수납 문), "filler"(마감재·휠라, 보통 20~100mm), "open"(빈칸·오픈), "dishwasher"(식기세척기), "micro"(전자레인지·오븐 자리), "spice"(양념장·좁은 빼는 장), "ep"(벽 끝 EP 마감판)
     "unknown"(종류를 모름). 종류는 사진에 글자로 적혀 있거나 그림(싱크볼, 화구 동그라미, 서랍 줄, 문 손잡이)으로 분명히 보일 때만 적으세요. 폭만 적혀 있고 무슨 칸인지 안 보이면 반드시 "unknown"으로 두세요. 특히 양념장·전자레인지·식기세척기·서랍은 사진에 그렇게 적혀 있거나 그려져 있을 때만 쓰고, 표준 주방 구성으로 짐작해서 넣으면 안 됩니다.
     가스대·전자레인지 칸 밑이 서랍이면 그 칸에 "under": "drawer"를 붙이세요.
     칸 폭은 사진에 적힌 숫자를 그대로 적으세요. 합계가 w와 안 맞아도 숫자를 바꾸거나 깎지 마세요 (합계는 프로그램이 따로 점검합니다). 숫자가 안 적힌 칸만 read를 false로 하고 그림 비율로 적으세요. 칸 구분이 안 보이면 빈 배열 []로 두세요.
     가스레인지·인덕션 그림(화구 동그라미)이 있는 칸은 그 밑이 서랍이어도 반드시 "cook"으로 적고 "under": "drawer"를 붙이세요. 싱크볼 그림이 있는 칸은 "sink"입니다.
   - upperSegments: 상부장 정면을 왼쪽부터 오른쪽까지 칸으로 나눈 목록. 형식은 segments와 같고 종류는 "door"(상부장 문), "hood"(후드가 들어가는 칸), "open"(상부장 없는 빈칸), "filler"(마감), "ep"(EP 마감판), "corner"(코너), "unknown"(종류를 모름). 종류가 사진에 안 보이면 "unknown"으로 두세요. 적힌 숫자를 그대로 적고 합계에 맞추려고 바꾸지 마세요. 어떤 칸만 다른 칸보다 높이가 짧게 적혀 있으면(예: 후드 박스 180) 그 칸에 "h": 180 을 넣으세요. 상부장 칸 치수가 적혀 있으면 빠짐없이 적으세요. 상부장이 없거나 칸 구분이 안 보이면 [].
   - hoodType: 후드가 상부장 안에 들어가면(히든·빌트인·슬라이딩 후드) "hidden", 벽에 거는 침니 후드면 "chimney", 언급이 없으면 null.
   - 상부장 높이·깊이가 적혀 있으면 upperH·upperD에 꼭 적고 read에 넣으세요.
   - ㄱ자·ㄷ자는 꺾인 쪽도 반드시 칸으로 적으세요. 메모(notes)에만 적고 빠뜨리면 안 됩니다. 가스대·후드가 꺾인 쪽에 있는 경우가 많습니다.
     wingSegments: 꺾인 쪽 하부장 칸 목록. 코너에서 시작해서 꺾인 쪽 끝까지 순서대로. 형식은 segments와 같고, 적힌 숫자를 그대로 적으세요 (합계를 맞추려고 바꾸지 말 것). 첫 칸은 보통 "corner"이고, 그 폭은 정면 하부장 깊이까지 포함한 길이입니다 (예: 문 앞 440 + 깊이 600 = 1040).
     wingUpperSegments: 꺾인 쪽 상부장 칸 목록. 코너에서 시작. 꺾인 쪽에 상부장이 없고 후드만 있으면 후드 앞뒤는 "open"으로 채워 합이 sideLength가 되게 하세요. 없으면 [].
     후드 칸("hood")은 후드가 실제로 있는 쪽 목록(정면이면 upperSegments, 꺾인 쪽이면 wingUpperSegments)에 넣으세요. 후드 박스 폭(예: 965)을 칸 폭으로 하고, 양옆 마감판(EP)은 "ep"로 적으세요.
   - moldH: 상부장 위 천장 몰딩 높이가 적혀 있으면 mm (예: 90). 전체 높이(바닥~천장, 예: 2290)가 적혀 있으면 room.ceilingHeight에 적으세요.
   - backShelf: 상판 뒤 선반(뒷선반) 깊이가 적혀 있으면 mm (예: 100), 없으면 null.
9. 값의 출처를 정직하게 표시하세요. 이 표시를 보고 사용자가 스케치에 무엇을 더 적어야 할지 판단합니다.
   - read: 사진에 숫자나 글씨로 직접 적혀 있어서 읽은 항목 이름 목록 (예: ["w", "h", "cooktopType"])
   - 표준 규격, 그림 비율, 짐작으로 채운 값은 read에 넣지 마세요.
   - room에도 같은 방식으로 read 목록을 넣으세요 (width, depth, ceilingHeight 중 읽은 것).
10. 가장 먼저 사진에 손글씨나 글자로 적힌 숫자를 하나도 빠짐없이 numbers에 적으세요. 각 숫자는 { "v": 숫자, "where": "어디에 적혀 있는지 (예: 꺾인 쪽 하부장 개수대 칸 아래)" }.
   한 자리씩 또박또박 읽으세요 (9와 8, 6과 0, 1과 7을 헷갈리지 않게). 지운 숫자(줄 그은 숫자)는 빼세요.
   칸 폭이나 치수에 read: true를 붙일 수 있는 것은 이 numbers 목록에 있는 숫자뿐입니다. 목록에 없는 숫자를 지어내지 마세요.

[반환 JSON 스키마]
{
  "numbers": [{ "v": 900, "where": "꺾인 쪽 하부장 개수대 칸 아래" }],
  "summary": "판독 요약 1~2문장 (한국어)",
  "photoRotation": 0,
  "room": {
    "name": "공간명 (예: 실측 현장 전체 구역)",
    "width": 5000,
    "depth": 4600,
    "ceilingHeight": 2460,
    "layoutType": "I 또는 L 또는 U",
    "read": ["width", "ceilingHeight"]
  },
  "items": [
    {
      "name": "품목명 (예: 냉장고장 / 키큰수납장)",
      "category": "tall",
      "w": 1965,
      "d": 975,
      "h": 2460,
      "layout": "I",
      "sideLength": 0,
      "hasUpper": false,
      "upperH": 700,
      "upperD": 350,
      "midH": 650,
      "sinkPos": 600,
      "sinkW": 900,
      "cookPos": 1200,
      "cookW": 600,
      "cooktopType": "gas",
      "segments": [{ "t": "corner", "w": 600, "read": true }, { "t": "sink", "w": 900, "read": true }, { "t": "cook", "w": 600, "read": true }],
      "upperSegments": [{ "t": "corner", "w": 600, "read": true }, { "t": "door", "w": 900, "read": true }, { "t": "hood", "w": 600, "read": true }],
      "hoodType": "hidden",
      "wingSegments": [],
      "wingUpperSegments": [],
      "moldH": null,
      "backShelf": null,
      "x": 0,
      "y": 0,
      "rot": 0,
      "uncertain": false,
      "read": ["w", "d", "cookPos", "cooktopType"],
      "box": { "x": 18, "y": 58, "w": 34, "h": 18 },
      "notes": "사진에서 읽은 세부 메모 (예: 일반 냉장고 800mm 수납 등 2칸 분할)"
    }
  ]
}`;

// "1,965", "1965mm" 같은 값도 숫자로 (쉼표 때문에 1로 읽히던 문제 방지)
function toMm(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : NaN;
  const n = parseFloat(String(v === undefined || v === null ? '' : v).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

// 값마다 어디서 왔는지 표시: read(사진에 적힌 것을 읽음) / guess(AI가 짐작) / none(사진에 없어 프로그램 기본값)
function sourceMap(raw, keys) {
  const read = Array.isArray(raw.read) ? raw.read.map(String) : [];
  const src = {};
  keys.forEach(k => {
    const v = raw[k];
    const missing = v === undefined || v === null || v === '' || (k !== 'cooktopType' && k !== 'hasUpper' && !Number.isFinite(toMm(v)));
    src[k] = missing ? 'none' : (read.includes(k) ? 'read' : 'guess');
  });
  return src;
}

const SEG_TYPES = ['corner', 'sink', 'cook', 'drawer', 'door', 'filler', 'open', 'dishwasher', 'hood', 'micro', 'spice', 'ep', 'unknown'];
function normSegments(list) {
  if (!Array.isArray(list)) return [];
  return list.map(g => {
    const out = {
      t: SEG_TYPES.includes(g && g.t) ? g.t : 'unknown',
      w: toMm(g && g.w),
      read: Boolean(g && g.read)
    };
    if (g && g.under === 'drawer' && (out.t === 'cook' || out.t === 'micro')) out.under = 'drawer';
    const h = toMm(g && g.h);
    if (h >= 50 && h <= 1500) out.h = h;
    return out;
  }).filter(g => g.w > 0);
}
const segSum = list => (list || []).reduce((a, g) => a + g.w, 0);
const segSrc = list => (!list || !list.length ? 'none' : (list.every(g => g.read) ? 'read' : 'guess'));

function normalizeSketchAnalysis(parsed) {
  // AI가 답 전체를 [ {...} ] 배열로 감싸서 주는 경우가 있다 (Gemini 3.5에서 확인) → 풀어서 합친다
  if (Array.isArray(parsed)) {
    const objs = parsed.filter(o => o && typeof o === 'object');
    if (objs.some(o => Array.isArray(o.items))) {
      const first = objs.find(o => Array.isArray(o.items));
      parsed = { ...first, items: objs.flatMap(o => (Array.isArray(o.items) ? o.items : [])) };
    } else {
      parsed = { items: objs };
    }
  }
  if (parsed && !Array.isArray(parsed.items) && parsed.result && typeof parsed.result === 'object') parsed = parsed.result;
  parsed = parsed || {};
  const room = parsed.room || {};
  const ceilH = toMm(room.ceilingHeight) || 2350;
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];

  const normalizedItems = rawItems.map((it, idx) => {
    const cat = SKETCH_CAT_COLORS[it.category] ? it.category : 'storage';
    const box = it.box || {};
    const w = toMm(it.w);
    const keys = ['w', 'd', 'h', 'x', 'y', 'rot'];
    if (['L', 'R', 'U'].includes(it.layout)) keys.push('sideLength');
    if (cat === 'sink') keys.push('hasUpper', 'upperH', 'upperD', 'midH', 'sinkPos', 'sinkW', 'cookPos', 'cookW', 'cooktopType', 'hoodType', 'moldH', 'backShelf');
    const pos = v => (Number.isFinite(toMm(v)) && toMm(v) >= 0 ? toMm(v) : null);
    return {
      id: 'sk_ai_' + Date.now() + '_' + idx,
      name: it.name || '인식된 가구',
      category: cat,
      type: cat === 'sink' ? 'sink_base' : (cat === 'tall' ? 'tall_pantry' : cat),
      w: Math.max(100, w || 900),
      d: Math.max(50, toMm(it.d) || (cat === 'shoe_cabinet' ? 350 : 600)),
      h: Math.max(100, toMm(it.h) || (cat === 'sink' ? 860 : ceilH)),
      layout: ['I', 'L', 'R', 'U'].includes(it.layout) ? it.layout : 'I',
      ...(cat === 'sink' ? {
        hasUpper: it.hasUpper !== false,
        upperH: toMm(it.upperH) || 700,
        upperD: toMm(it.upperD) || 350,
        midH: toMm(it.midH) || 650,
        sinkPos: pos(it.sinkPos),
        sinkW: pos(it.sinkW) || null,
        cookPos: pos(it.cookPos),
        cookW: pos(it.cookW) || null,
        cooktopType: ['gas', 'induction'].includes(it.cooktopType) ? it.cooktopType : null,
        segments: normSegments(it.segments),
        upperSegments: normSegments(it.upperSegments),
        wingSegments: normSegments(it.wingSegments),
        wingUpperSegments: normSegments(it.wingUpperSegments),
        hoodType: ['hidden', 'chimney'].includes(it.hoodType) ? it.hoodType : null,
        moldH: toMm(it.moldH) > 0 && toMm(it.moldH) < 600 ? toMm(it.moldH) : null,
        backShelf: toMm(it.backShelf) > 0 && toMm(it.backShelf) < 400 ? toMm(it.backShelf) : null
      } : {}),
      sideLength: Math.max(0, toMm(it.sideLength) || 0),
      x: Number.isFinite(toMm(it.x)) ? toMm(it.x) : null,
      y: Number.isFinite(toMm(it.y)) ? toMm(it.y) : null,
      rot: [0, 90, 180, 270].includes(Number(it.rot)) ? Number(it.rot) : 0,
      uncertain: it.uncertain === true || !w,
      src: sourceMap(it, keys),
      color: SKETCH_CAT_COLORS[cat] || '#F1F5F9',
      box: {
        x: Math.min(90, Math.max(2, Number(box.x) || (15 + idx * 18))),
        y: Math.min(90, Math.max(2, Number(box.y) || (20 + (idx % 2) * 30))),
        w: Math.min(80, Math.max(10, Number(box.w) || 24)),
        h: Math.min(80, Math.max(8, Number(box.h) || 18))
      },
      notes: it.notes || ''
    };
  });

  const merged = mergeSinkParts(normalizedItems, rawItems);
  normalizedItems.forEach(it => {
    if (it.category !== 'sink') return;
    const segs = it.segments || [];
    it.src.segments = !segs.length ? 'none' : (segs.every(g => g.read) ? 'read' : 'guess');
    // 칸에 코너가 있는데 모양을 '일자'로 답한 경우 → ㄱ자로 맞춘다 (2D·3D가 같은 모양을 그리도록)
    const cornerSide = segs.length && segs[0].t === 'corner' ? 'L' : (segs.length && segs[segs.length - 1].t === 'corner' ? 'R' : null);
    // 칸에서 코너가 반대쪽 끝에 있으면 ㄱ자 방향도 칸에 맞춘다 (AI가 L이라 답하고 코너는 오른쪽에 적는 경우)
    if (cornerSide && (it.layout === 'L' || it.layout === 'R') && it.layout !== cornerSide && !(segs[0].t === 'corner' && segs[segs.length - 1].t === 'corner')) {
      it.notes = (it.notes ? it.notes + ' / ' : '') + `AI가 꺾인 쪽을 ${it.layout === 'L' ? '왼쪽' : '오른쪽'}이라 했지만 칸의 코너가 ${cornerSide === 'L' ? '왼쪽' : '오른쪽'} 끝에 있어 맞춤`;
      it.layout = cornerSide;
      it.src.layout = 'guess';
    }
    if (cornerSide && it.layout === 'I') {
      const corner = cornerSide === 'L' ? segs[0] : segs[segs.length - 1];
      it.layout = cornerSide;
      it.src.layout = 'guess';
      if (!it.sideLength) {
        it.sideLength = it.d + corner.w;
        it.src.sideLength = 'guess';
      }
      it.notes = (it.notes ? it.notes + ' / ' : '') + `AI가 일자로 답했지만 칸에 코너가 있어 ㄱ자(${cornerSide === 'L' ? '왼쪽' : '오른쪽'})로 맞춤`;
    }
    const ups = it.upperSegments || [];
    it.src.upperSegments = segSrc(ups);
    // 꺾인 쪽 칸: 코너가 끝에 오면 코너부터 오도록 뒤집는다
    let wing = it.wingSegments || [];
    let wingUp = it.wingUpperSegments || [];
    if (wing.length > 1 && wing[wing.length - 1].t === 'corner' && wing[0].t !== 'corner') {
      wing = wing.slice().reverse();
      wingUp = wingUp.slice().reverse();
    }
    it.wingSegments = wing;
    it.wingUpperSegments = wingUp;
    it.src.wingSegments = segSrc(wing);
    it.src.wingUpperSegments = segSrc(wingUp);
    if (wing.length) {
      const ws = segSum(wing);
      if (it.layout === 'I') {
        it.layout = segs.length && segs[segs.length - 1].t === 'corner' ? 'R' : 'L';
        it.src.layout = 'guess';
        it.notes = (it.notes ? it.notes + ' / ' : '') + `꺾인 쪽 칸이 있어 ㄱ자(${it.layout === 'L' ? '왼쪽' : '오른쪽'})로 맞춤`;
      }
      if (!it.sideLength) {
        it.sideLength = ws;
        it.src.sideLength = it.src.wingSegments;
      } else if (Math.abs(ws - it.sideLength) > 5) {
        it.uncertain = true;
        it.notes = (it.notes ? it.notes + ' / ' : '') + `꺾인 쪽 칸 합계 ${ws}mm가 꺾인 길이 ${it.sideLength}mm와 다름`;
      }
      const wc = wing.find(g => g.t === 'cook');
      if (wc && !segs.some(g => g.t === 'cook') && (it.cookW === null || it.src.cookW === 'none')) {
        it.cookW = wc.w;
        it.src.cookW = wc.read ? 'read' : 'guess';
      }
    }
    if (wingUp.length) {
      const wus = segSum(wingUp);
      if (it.sideLength && Math.abs(wus - it.sideLength) > 5) {
        it.uncertain = true;
        it.notes = (it.notes ? it.notes + ' / ' : '') + `꺾인 쪽 상부장 칸 합계 ${wus}mm가 꺾인 길이 ${it.sideLength}mm와 다름`;
      }
      if (wingUp.some(g => g.t === 'hood') && !it.hoodType) {
        it.hoodType = 'hidden';
        it.src.hoodType = 'guess';
      }
    }
    // 몰딩 높이가 적혀 있고 벽 높이가 없으면: 천장 - 하부장 - 상부장 - 몰딩
    if (it.moldH && it.src.midH !== 'read' && it.hasUpper) {
      const mid = ceilH - it.h - it.upperH - it.moldH;
      if (mid >= 300 && mid <= 1000) {
        it.midH = mid;
        it.src.midH = 'guess';
        it.notes = (it.notes ? it.notes + ' / ' : '') + `벽면 높이 ${mid} = 천장 ${ceilH} - 하부 ${it.h} - 상부 ${it.upperH} - 몰딩 ${it.moldH}`;
      }
    }
    if (ups.length) {
      const us = ups.reduce((a, g) => a + g.w, 0);
      if (Math.abs(us - it.w) > 5) {
        it.uncertain = true;
        it.notes = (it.notes ? it.notes + ' / ' : '') + `상부장 칸 합계 ${us}mm가 전체 ${it.w}mm와 다름`;
      }
      if (ups.some(g => g.t === 'hood') && !it.hoodType) {
        it.hoodType = 'hidden';
        it.src.hoodType = 'guess';
      }
    }
    if (!segs.length) return;
    const sum = segs.reduce((a, g) => a + g.w, 0);
    if (Math.abs(sum - it.w) > 5) {
      it.uncertain = true;
      it.notes = (it.notes ? it.notes + ' / ' : '') + `칸 합계 ${sum}mm가 전체 ${it.w}mm와 다름`;
    }
    // 칸 목록에서 개수대·가열대 위치를 채운다 (따로 적힌 값이 없을 때)
    let x = 0;
    segs.forEach(g => {
      const key = g.t === 'sink' ? 'sink' : (g.t === 'cook' ? 'cook' : null);
      if (key && (it[key + 'Pos'] === null || it.src[key + 'Pos'] === 'none')) {
        it[key + 'Pos'] = Math.round(x + g.w / 2);
        it.src[key + 'Pos'] = g.read ? 'read' : 'guess';
      }
      if (key && (it[key + 'W'] === null || it.src[key + 'W'] === 'none')) {
        it[key + 'W'] = g.w;
        it.src[key + 'W'] = g.read ? 'read' : 'guess';
      }
      x += g.w;
    });
  });

  return {
    summary: parsed.summary || `${normalizedItems.length}개 가구/구역 판독 완료`,
    merged,
    photoRotation: [90, 180, 270].includes(Number(parsed.photoRotation)) ? Number(parsed.photoRotation) : 0,
    // 사진에 적힌 숫자 목록 (칸 숫자 대조용)
    numbers: (Array.isArray(parsed.numbers) ? parsed.numbers : []).map(n => (typeof n === 'object' && n ? { v: toMm(n.v), where: String(n.where || '').slice(0, 60) } : { v: toMm(n), where: '' })).filter(n => n.v > 0),
    raw: parsed,
    room: {
      name: room.name || '실측 현장 공간',
      width: Math.max(1000, toMm(room.width) || 4500),
      depth: Math.max(1000, toMm(room.depth) || 3500),
      ceilingHeight: ceilH,
      layoutType: room.layoutType || 'I',
      src: sourceMap(room, ['width', 'depth', 'ceilingHeight'])
    },
    items: normalizedItems.filter(it => !it._drop).map(it => { delete it._drop; return it; })
  };
}

// ── 판독 결과 자동 점검 ──────────────────────────────────────────
// 사람이 스케치를 보고 맞춰 보는 규칙을 프로그램으로: 칸 합계 = 길이, 코너 방향, 후드는 가스 위, 높이 합 = 천장
const SEG_LIST_NAMES = { segments: '정면 하부장', upperSegments: '정면 상부장', wingSegments: '꺾인 쪽 하부장', wingUpperSegments: '꺾인 쪽 상부장' };
function segRanges(list) {
  let x = 0;
  return (list || []).map(g => { const r = { t: g.t, a: x, b: x + g.w }; x += g.w; return r; });
}
function checkSketchItem(it, ceilH, nums) {
  const out = [];
  if (it.category !== 'sink') return out;
  // 숫자 대조: 사진에서 읽었다는 칸 폭이 사진에 적힌 숫자 목록에 없으면 지어낸 숫자
  if (Array.isArray(nums) && nums.length) {
    const have = new Set(nums.map(n => n.v));
    Object.keys(SEG_LIST_NAMES).forEach(key => (it[key] || []).forEach((g, i) => {
      g.suspect = false;
      if (g.read && !have.has(g.w)) {
        g.suspect = true;
        out.push({ key, kind: 'invented', msg: `${SEG_LIST_NAMES[key]} ${i + 1}번 칸 ${g.w.toLocaleString()}은 사진에 적힌 숫자 목록에 없습니다` });
      }
    }));
  }
  const bent = it.layout === 'L' || it.layout === 'R';
  const lists = [['segments', it.w], ['upperSegments', it.w]];
  if (bent || it.layout === 'U') lists.push(['wingSegments', it.sideLength], ['wingUpperSegments', it.sideLength]);
  lists.forEach(([key, target]) => {
    const list = it[key] || [];
    if (!list.length || !target) return;
    if (/pper/.test(key) && it.hasUpper === false) return;
    const sum = segSum(list);
    if (Math.abs(sum - target) > 5) {
      out.push({ key, kind: 'sum', diff: sum - target, msg: `${SEG_LIST_NAMES[key]} 칸 합계가 ${sum.toLocaleString()}인데 길이는 ${Number(target).toLocaleString()}입니다 (${sum > target ? '+' : ''}${(sum - target).toLocaleString()})` });
    }
  });
  // 코너 위치 = ㄱ자 방향
  const segs = it.segments || [];
  if (bent && segs.length) {
    const cornerFirst = segs[0].t === 'corner';
    const cornerLast = segs[segs.length - 1].t === 'corner';
    if (!cornerFirst && !cornerLast) out.push({ key: 'segments', kind: 'corner', msg: `ㄱ자인데 정면 하부장 양 끝에 코너 칸이 없습니다 (${it.layout === 'L' ? '왼쪽' : '오른쪽'} 끝이 코너여야 함)` });
  }
  if (it.layout === 'I' && ((it.wingSegments || []).length || segs.some(g => g.t === 'corner'))) {
    out.push({ key: 'layout', kind: 'corner', msg: '일자로 읽었는데 코너 칸이나 꺾인 쪽 칸이 있습니다 (ㄱ자인지 확인)' });
  }
  // 후드는 가스(가열대) 위에
  const sides = [['segments', 'upperSegments', '정면'], ['wingSegments', 'wingUpperSegments', '꺾인 쪽']];
  const cookSide = sides.find(([lo]) => (it[lo] || []).some(g => g.t === 'cook'));
  const hoodSide = sides.find(([, up]) => (it[up] || []).some(g => g.t === 'hood'));
  if (cookSide && hoodSide && cookSide !== hoodSide) {
    out.push({ key: hoodSide[1], kind: 'hood', msg: `가스는 ${cookSide[2]}에 있는데 후드는 ${hoodSide[2]} 상부장에 있습니다` });
  } else if (cookSide && hoodSide) {
    const c = segRanges(it[cookSide[0]]).find(r => r.t === 'cook');
    const h = segRanges(it[hoodSide[1]]).find(r => r.t === 'hood');
    if (c && h && (h.b <= c.a || h.a >= c.b)) {
      out.push({ key: hoodSide[1], kind: 'hood', msg: `후드(${Math.round(h.a)}~${Math.round(h.b)})가 가스 칸(${Math.round(c.a)}~${Math.round(c.b)}) 위에 있지 않습니다` });
    }
  }
  // 싱크대에는 개수대 칸과 가열대 칸이 있어야 함 (후드·가스 종류가 있는데 가스 칸이 없으면 빠뜨린 것)
  const allLower = [...segs, ...(it.wingSegments || [])];
  if (allLower.length && !allLower.some(g => g.t === 'sink')) out.push({ key: 'segments', kind: 'missing', msg: '하부장 칸 중에 개수대(sink) 칸이 없습니다. 싱크볼이 그려진 칸을 찾아 "sink"로 적어야 합니다' });
  if (allLower.length && !allLower.some(g => g.t === 'cook') && (it.cooktopType || hoodSide)) out.push({ key: 'segments', kind: 'missing', msg: '가스레인지/후드가 있는데 하부장 칸 중에 가스(cook) 칸이 없습니다. 화구가 그려진 칸을 "cook"으로 적어야 합니다' });
  // 높이 합 = 천장 (몰딩이 적혀 있을 때)
  if (it.hasUpper && it.moldH && ceilH) {
    const sum = (it.h || 0) + (it.midH || 0) + (it.upperH || 0) + it.moldH;
    if (Math.abs(sum - ceilH) > 10) out.push({ key: 'heights', kind: 'height', msg: `높이 합(하부 ${it.h} + 벽면 ${it.midH} + 상부 ${it.upperH} + 몰딩 ${it.moldH} = ${sum})이 천장 ${ceilH}와 다릅니다` });
  }
  return out;
}
// 사진에 적힌 숫자 중 어디에도 안 쓰인 것 (칸 폭·치수 어디에도 없음) → 빠뜨렸거나 잘못 읽은 것
function unusedNumbers(analysis) {
  const nums = analysis && Array.isArray(analysis.numbers) ? analysis.numbers : [];
  if (!nums.length) return [];
  const used = new Set();
  const room = analysis.room || {};
  [room.width, room.depth, room.ceilingHeight].forEach(v => used.add(v));
  (analysis.items || []).forEach(it => {
    ['w', 'd', 'h', 'sideLength', 'upperH', 'upperD', 'midH', 'moldH', 'backShelf', 'sinkW', 'cookW'].forEach(k => used.add(it[k]));
    Object.keys(SEG_LIST_NAMES).forEach(key => (it[key] || []).forEach(g => { used.add(g.w); if (g.h) used.add(g.h); }));
  });
  return nums.filter(n => n.v >= 100 && n.v <= 3000 && !used.has(n.v));
}
function checkSketch(analysis) {
  const ceilH = analysis && analysis.room ? analysis.room.ceilingHeight : 0;
  const nums = analysis && analysis.numbers;
  const out = (analysis && analysis.items || []).flatMap(it => checkSketchItem(it, ceilH, nums).map(p => ({ ...p, item: it })));
  const sink = (analysis && analysis.items || []).find(it => it.category === 'sink');
  if (sink) unusedNumbers(analysis).forEach(n => out.push({ key: 'numbers', kind: 'unused', msg: `사진에 적힌 ${n.v.toLocaleString()}${n.where ? '(' + n.where + ')' : ''}이 어느 칸·치수에도 안 쓰였습니다`, item: sink }));
  return out;
}
// 다시 물어봐도 합계가 안 맞으면: 고쳐도 되는 칸 하나만 맞춘다 (사진에서 읽지 못한 칸 1개, 없으면 빈칸)
function autoFixSketch(analysis) {
  const ceilH = analysis.room ? analysis.room.ceilingHeight : 0;
  const nums = analysis.numbers;
  const unused = unusedNumbers(analysis);
  (analysis.items || []).forEach(it => {
    const fixed = [];
    checkSketchItem(it, ceilH, nums).filter(p => p.kind === 'sum').forEach(p => {
      const list = it[p.key];
      const unread = list.filter(g => !g.read && g.t !== 'corner');
      const cand = unread.length === 1 ? unread[0] : (list.filter(g => g.t === 'open').length === 1 ? list.find(g => g.t === 'open') : null);
      if (!cand || cand.w - p.diff < 10) return;
      const old = cand.w;
      cand.w = old - p.diff;
      cand.read = false;
      cand.fixed = old;
      fixed.push(`${SEG_LIST_NAMES[p.key]} ${list.indexOf(cand) + 1}번 칸 ${old.toLocaleString()} → ${cand.w.toLocaleString()} (합계 맞춤)`);
    });
    if (fixed.length && it.notes) it.notes = it.notes.split(' / ').filter(t => !/칸 합계 \d+mm가/.test(t)).join(' / ');
    const problems = checkSketchItem(it, ceilH, nums).map(p => ({ key: p.key, kind: p.kind, msg: p.msg }));
    if (it.category === 'sink') unused.forEach(n => problems.push({ key: 'numbers', kind: 'unused', msg: `사진에 적힌 ${n.v.toLocaleString()}${n.where ? '(' + n.where + ')' : ''}이 어느 칸에도 안 쓰임` }));
    it.check = { problems, fixed, retried: Boolean(analysis.retried) };
    if (problems.length || fixed.length) it.uncertain = true;
  });
  return analysis;
}

// 싱크대 정면에서 볼 때 왼쪽 끝으로부터의 거리(mm). 평면 좌표가 없으면 사진 속 위치 비율로 짐작
function posAlongRun(main, part, partRaw) {
  const has = o => Number.isFinite(o.x) && Number.isFinite(o.y);
  if (has(main) && has(part)) {
    const turned = r => r === 90 || r === 270;
    const pw = turned(part.rot) ? part.d : part.w;
    const pd = turned(part.rot) ? part.w : part.d;
    const cx = part.x + pw / 2, cy = part.y + pd / 2;
    const r = main.rot;
    const pos = r === 0 ? cx - main.x : r === 180 ? main.x + main.w - cx : r === 90 ? main.y + main.w - cy : cy - main.y;
    return { pos: Math.round(pos), how: 'guess' };
  }
  if (partRaw && partRaw.box && main.box && main.box.w > 0) {
    const c = part.box.x + part.box.w / 2;
    const pos = (c - main.box.x) / main.box.w * main.w;
    return { pos: Math.round(Math.min(main.w, Math.max(0, pos))), how: 'guess' };
  }
  return null;
}

// AI가 개수대·가스대를 따로 품목으로 주거나, ㄱ자 주방을 벽마다 나눠 준 경우 하나로 합친다
function mergeSinkParts(items, rawItems) {
  const notes = [];
  const SINK_PART = /개수대|싱크볼|씽크볼|볼\s*위치/;
  const COOK_PART = /가스|인덕션|하이라이트|쿡탑|가열대|화구/;
  const RUN = /하부장|싱크대|씽크대|주방장|조리대/;
  const isPart = it => it.category === 'sink' && (SINK_PART.test(it.name) || COOK_PART.test(it.name)) && !RUN.test(it.name);
  const runs = items.filter(it => it.category === 'sink' && !isPart(it));
  if (!runs.length) return notes;
  const longest = () => runs.filter(r => !r._drop).sort((a, b) => b.w - a.w)[0];

  // 1. 따로 나온 개수대·가스대 → 가장 긴 싱크대 안 위치로
  items.forEach((it, i) => {
    if (!isPart(it)) return;
    const main = longest();
    if (!main || it.w >= main.w) return;
    const isCook = COOK_PART.test(it.name);
    const at = posAlongRun(main, it, rawItems[i]);
    const key = isCook ? 'cook' : 'sink';
    if (at && (main[key + 'Pos'] === null || main.src[key + 'Pos'] === 'none')) {
      main[key + 'Pos'] = at.pos;
      main.src[key + 'Pos'] = at.how;
    }
    if (main[key + 'W'] === null || main.src[key + 'W'] === 'none') {
      main[key + 'W'] = it.w;
      main.src[key + 'W'] = it.src.w === 'read' ? 'read' : 'guess';
    }
    if (isCook && !main.cooktopType) {
      const t = /가스/.test(it.name + it.notes) ? 'gas' : (/인덕션|하이라이트/.test(it.name + it.notes) ? 'induction' : null);
      if (t) {
        main.cooktopType = t;
        main.src.cooktopType = 'read';
      }
    }
    it._drop = true;
    notes.push(`AI가 따로 준 "${it.name}"을(를) "${main.name}" 안의 ${isCook ? '가열대' : '개수대'} 위치로 합침`);
  });

  // 2. 서로 직각인 싱크대 2개 → ㄱ자 1개
  const live = runs.filter(r => !r._drop);
  if (live.length === 2 && live.every(r => r.layout === 'I')) {
    const [a, b] = live.slice().sort((x, y) => y.w - x.w);
    const horiz = r => r.rot === 0 || r.rot === 180;
    const bothPlaced = [a, b].every(r => r.src.rot !== 'none');
    if (!bothPlaced || horiz(a) !== horiz(b)) {
      const ib = items.indexOf(b);
      const at = posAlongRun(a, b, rawItems[ib]) || posAlongRun(a, b, null);
      const leftSide = at ? at.pos < a.w / 2 : true;
      a.layout = leftSide ? 'L' : 'R';
      a.sideLength = b.w;
      a.src.sideLength = b.src.w === 'read' ? 'read' : 'guess';
      a.src.layout = 'guess';
      if (b.segments && b.segments.length && !(a.wingSegments || []).length) {
        let ws = b.segments.slice();
        let wu = (b.upperSegments || []).slice();
        // 코너 쪽부터: 꺾인 쪽이 왼쪽이면 b의 왼쪽 끝이 코너라고 보고, 코너가 끝에 있으면 뒤집는다
        if (ws[ws.length - 1].t === 'corner' && ws[0].t !== 'corner') { ws = ws.reverse(); wu = wu.reverse(); }
        a.wingSegments = ws;
        a.wingUpperSegments = wu;
      }
      if (b.cookPos !== null && a.cookPos === null) a.notes = (a.notes ? a.notes + ' / ' : '') + `꺾인 쪽(${b.name})에 가열대 있음`;
      if (b.sinkPos !== null && a.sinkPos === null) a.notes = (a.notes ? a.notes + ' / ' : '') + `꺾인 쪽(${b.name})에 개수대 있음`;
      b._drop = true;
      notes.push(`AI가 벽마다 따로 준 "${a.name}"·"${b.name}"을(를) ㄱ자 하나(꺾인 쪽 ${leftSide ? '왼쪽' : '오른쪽'}${at ? '' : ', 방향 짐작'})로 합침`);
    }
  }
  return notes;
}

// AI 응답에서 JSON만 안전하게 꺼내기 (```json 코드블록, 앞뒤 설명문 대응)
function extractJson(text) {
  const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('AI 응답을 해석하지 못했습니다');
}

function isLocationError(message) {
  return /location is not supported|not available in your country|unsupported_country/i.test(String(message || ''));
}

// 서버(Render) 지역이 Gemini 미지원일 때: 로그인한 관리자 기기에서 직접 Gemini를 호출하도록 설정 전달
// (/api 전체가 관리자 로그인 필요 → 키는 관리자에게만 전달됨)
app.get('/api/sketch/direct-config', (req, res) => {
  const cfg = getAiVisionConfig();
  if (!cfg.hasKey || cfg.provider !== 'gemini') {
    return res.status(400).json({ success: false, needApiKey: true, message: 'Gemini API 키가 설정되지 않았습니다.' });
  }
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, apiKey: cfg.apiKey, prompt: SKETCH_PROMPT });
});

// 기기에서 직접 받은 AI 결과를 서버와 같은 형식으로 정리
app.post('/api/sketch/normalize', (req, res) => {
  try {
    res.json({ success: true, provider: 'gemini', analysis: autoFixSketch(normalizeSketchAnalysis(req.body && req.body.parsed)) });
  } catch (err) {
    res.status(400).json({ success: false, message: 'AI 결과 정리 실패: ' + err.message });
  }
});

// ---------- 숨고 캡처 → F(제작사)로 넘기기 ----------
const HANDOFF_FILE = path.join(DATA_DIR, 'handoffs.json');
const HANDOFF_PROMPT = `아래 이미지들은 인테리어 가구(싱크대·붙박이장 등) 고객과 나눈 채팅 화면 캡처입니다.
고객이 원하는 것(요구사항)만 한국어로 짧게 3~8줄로 정리하세요.
규칙:
- 이미지에 실제로 적힌 내용만 쓰세요. 추측하거나 지어내지 마세요.
- 확실하지 않으면 그 줄은 쓰지 마세요.
- 치수 숫자, 고객 이름, 전화번호, 주소는 쓰지 마세요(사용자가 직접 입력합니다).
- 각 줄은 "- "로 시작하는 한 문장.
JSON으로만 답하세요: {"lines": ["- ...", "- ..."]}`;

app.post('/api/handoff/summarize', async (req, res) => {
  try {
    const images = (Array.isArray(req.body.images) ? req.body.images : []).slice(0, 8);
    if (!images.length) return res.status(400).json({ success: false, message: '이미지가 없습니다.' });
    const cfg = getAiVisionConfig();
    if (!cfg.hasKey) return res.status(400).json({ success: false, needApiKey: true, message: 'AI 키가 없어 요약할 수 없습니다. 요구사항을 직접 적어주세요.' });
    const parts = images.map(u => {
      const m = String(u).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      return m ? { mime: m[1], data: m[2] } : null;
    }).filter(Boolean);
    if (!parts.length) return res.status(400).json({ success: false, message: '이미지 형식이 맞지 않습니다.' });
    let raw = '';
    if (cfg.provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(90000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: 'gpt-4o', response_format: { type: 'json_object' }, temperature: 0.1, max_tokens: 1200,
          messages: [{ role: 'user', content: [{ type: 'text', text: HANDOFF_PROMPT }, ...parts.map(p => ({ type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } }))] }]
        })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || 'OpenAI 오류');
      raw = j.choices?.[0]?.message?.content || '';
    } else {
      let lastErr = null;
      for (const model of ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']) {
        try {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`, {
            method: 'POST',
            signal: AbortSignal.timeout(60000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: HANDOFF_PROMPT }, ...parts.map(p => ({ inline_data: { mime_type: p.mime, data: p.data } }))] }],
              generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
            })
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error?.message || `Gemini 오류 (${r.status})`);
          raw = (j.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
          if (raw) break;
        } catch (e) { lastErr = e; if (isLocationError(e.message)) break; }
      }
      if (!raw) throw lastErr || new Error('AI 응답 없음');
    }
    let lines = [];
    try { lines = (extractJson(raw).lines || []).map(String); } catch (e) { lines = []; }
    lines = lines.map(l => l.trim()).filter(Boolean).map(l => (l.startsWith('-') ? l : '- ' + l)).slice(0, 10);
    res.json({ success: true, text: lines.join('\n') });
  } catch (err) {
    console.error('handoff summarize error:', err.message);
    res.status(500).json({ success: false, message: 'AI 요약 실패: ' + err.message.slice(0, 120) + ' — 요구사항을 직접 적어주세요.' });
  }
});

app.get('/api/handoffs', (req, res) => {
  const list = readJson(HANDOFF_FILE, []);
  res.json({ success: true, handoffs: list.map(h => ({ ...h, images: undefined, imageCount: (h.images || []).length })) });
});
app.get('/api/handoffs/:id', (req, res) => {
  const h = readJson(HANDOFF_FILE, []).find(x => x.id === req.params.id);
  if (!h) return res.status(404).json({ success: false, message: '없음' });
  res.json({ success: true, handoff: h });
});
app.post('/api/handoffs', (req, res) => {
  const b = req.body || {};
  const customer = String(b.customer || '').trim().slice(0, 60);
  if (!customer) return res.status(400).json({ success: false, message: '고객명을 적어주세요.' });
  const images = (Array.isArray(b.images) ? b.images : []).filter(u => /^data:image\//.test(String(u))).slice(0, 8);
  const h = {
    id: 'h' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
    at: new Date().toISOString(),
    customer,
    dims: String(b.dims || '').slice(0, 2000),
    request: String(b.request || '').slice(0, 4000),
    images
  };
  const list = readJson(HANDOFF_FILE, []);
  list.unshift(h);
  writeJson(HANDOFF_FILE, list.slice(0, 200));
  res.json({ success: true, id: h.id });
});
app.delete('/api/handoffs/:id', (req, res) => {
  writeJson(HANDOFF_FILE, readJson(HANDOFF_FILE, []).filter(x => x.id !== req.params.id));
  res.json({ success: true });
});

app.post('/api/sketch/analyze', async (req, res) => {
  try {
    const startedAt = Date.now();
    const { imageBase64, mimeType, apiKey: reqApiKey, provider: reqProvider } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ success: false, message: '분석할 스케치 이미지 데이터가 없습니다.' });
    }

    let cfg = getAiVisionConfig();
    if (!cfg.hasKey && reqApiKey && String(reqApiKey).trim()) {
      cfg = {
        hasKey: true,
        provider: reqProvider === 'openai' ? 'openai' : 'gemini',
        apiKey: String(reqApiKey).trim(),
        source: 'request'
      };
    }
    if (!cfg.hasKey) {
      return res.status(400).json({
        success: false,
        needApiKey: true,
        message: 'AI 키가 설정되지 않았습니다. Render → Environment에 GEMINI_API_KEY를 등록해주세요.'
      });
    }

    let cleanBase64 = imageBase64;
    let detectedMime = mimeType || 'image/jpeg';
    const dataUrlMatch = String(imageBase64).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (dataUrlMatch) {
      detectedMime = dataUrlMatch[1];
      cleanBase64 = dataUrlMatch[2];
    }

    const promptText = SKETCH_PROMPT;

    let parsed = null;
    let usedModel = cfg.provider === 'openai' ? 'gpt-4o' : '';

    if (cfg.provider === 'openai') {
      const oaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: promptText },
                { type: 'image_url', image_url: { url: `data:${detectedMime};base64,${cleanBase64}` } }
              ]
            }
          ],
          max_tokens: 4096,
          temperature: 0.1
        })
      });
      const oaiJson = await oaiRes.json();
      if (!oaiRes.ok) {
        throw new Error(oaiJson.error?.message || 'OpenAI API 호출 오류');
      }
      const rawText = oaiJson.choices?.[0]?.message?.content || '{}';
      parsed = extractJson(rawText);
    } else {
      // Gemini Vision (최신 gemini-3.8-flash 우선, 실패 시 사용 가능한 flash 모델 자동 조회)
      let models = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];
      try {
        const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cfg.apiKey)}`);
        if (listRes.ok) {
          const listData = await listRes.json();
          const available = (listData.models || [])
            .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
            .map(m => m.name.replace(/^models\//, ''))
            .filter(name => /flash/i.test(name) && !/lite|8b|audio|tts|live|image|robotics|computer/i.test(name));
          if (available.length > 0) {
            // 최신 버전 우선 정렬 (내림차순)
            available.sort((a, b) => b.localeCompare(a));
            models = Array.from(new Set([...available.slice(0, 2), ...models]));
          }
        }
      } catch (e) {
        // ignore list errors and use fallback array
      }

      let lastErr = null;
      const deadline = Date.now() + 150000; // 칸이 많은 ㄱ자 도면은 답이 길어 1분 넘게 걸림
      for (const [mi, modelName] of models.entries()) {
        if (Date.now() > deadline) break;
        // 첫 모델이 붐비거나 오래 걸리면 50초에서 끊고 다음 모델로 (Gemini 3.8 혼잡 시 2분 넘게 묶이던 문제)
        const perModel = mi === 0 ? 50000 : 100000;
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
          const gemRes = await fetch(url, {
            method: 'POST',
            signal: AbortSignal.timeout(Math.max(20000, Math.min(perModel, deadline - Date.now()))),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                parts: [
                  { text: promptText },
                  { inline_data: { mime_type: detectedMime, data: cleanBase64 } }
                ]
              }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json'
              }
            })
          });
          const gemJson = await gemRes.json();
          if (!gemRes.ok) {
            throw new Error(gemJson.error?.message || `Gemini API 오류 (${gemRes.status})`);
          }
          const parts = gemJson.candidates?.[0]?.content?.parts || [];
          const rawText = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
          if (!rawText) throw new Error('AI가 결과를 돌려주지 않았습니다 (' + (gemJson.candidates?.[0]?.finishReason || '빈 응답') + ')');
          parsed = extractJson(rawText);
          usedModel = modelName;
          break;
        } catch (err) {
          // 지역 제한은 모델을 바꿔도 같으므로 즉시 중단, 그 외에는 '모델 없음'보다 실제 원인을 남김
          if (!lastErr || !/not found|is not supported for generateContent/i.test(err.message)) lastErr = err;
          if (isLocationError(err.message)) break;
        }
      }
      if (!parsed) throw lastErr || new Error('Gemini Vision 분석 실패');
    }

    let analysis = normalizeSketchAnalysis(parsed);
    // 점검 규칙에 걸리면: 틀린 내용을 적어서 같은 모델에 한 번만 다시 묻는다 (하루 한도 때문에 1회)
    const problems = checkSketch(analysis);
    let retryNote = '';
    const retryMs = Math.min(70000, 185000 - (Date.now() - startedAt));
    if (problems.length && cfg.provider === 'gemini' && usedModel && req.body.retry !== false && retryMs > 15000) {
      try {
        const fixText = `아래는 이 사진을 방금 판독한 결과입니다. 점검해 보니 다음이 맞지 않습니다:\n${problems.map(p => '- ' + p.msg).join('\n')}\n\n사진을 다시 자세히 보고 칸 치수를 하나씩 다시 읽어서 위 문제를 고친 전체 결과를 처음과 같은 JSON 형식으로 다시 주세요. 사진에 적힌 숫자를 우선하고, 숫자를 지어내지 마세요. 사진에 적힌 숫자가 정말 합계와 다르면 적힌 그대로 두세요.\n\n이전 결과:\n${JSON.stringify(parsed).slice(0, 12000)}`;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${usedModel}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const gemRes = await fetch(url, {
          method: 'POST',
          signal: AbortSignal.timeout(retryMs),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }, { inline_data: { mime_type: detectedMime, data: cleanBase64 } }, { text: fixText }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
          })
        });
        const gemJson = await gemRes.json();
        if (!gemRes.ok) throw new Error(gemJson.error?.message || `Gemini API 오류 (${gemRes.status})`);
        const rawText = (gemJson.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
        const again = normalizeSketchAnalysis(extractJson(rawText));
        const left = checkSketch(again);
        if (again.items.length && left.length < problems.length) {
          analysis = again;
          retryNote = `점검에서 ${problems.length}건이 맞지 않아 AI에 다시 물어 ${problems.length - left.length}건을 고침`;
        } else retryNote = `점검에서 ${problems.length}건이 맞지 않아 다시 물었지만 나아지지 않아 처음 결과를 씀`;
      } catch (e) {
        retryNote = `다시 묻기 실패 (${e.message.slice(0, 80)})`;
      }
      analysis.retried = true;
    }
    autoFixSketch(analysis);
    if (retryNote) analysis.merged = [...(analysis.merged || []), retryNote];

    res.json({
      success: true,
      provider: cfg.provider,
      model: usedModel,
      analysis
    });
  } catch (err) {
    console.error('Sketch AI analyze error:', err);
    res.status(500).json({
      success: false,
      locationBlocked: isLocationError(err.message),
      message: '스케치 AI 판독 중 오류가 발생했습니다: ' + err.message
    });
  }
});

// ===================================================
// 자재·제품 수불부 API (입고 / 출고 / 재고 / 수동 입력)
// ===================================================
function summarizeLedger(entries) {
  const stockMap = {};
  let totalInAmount = 0;
  let totalOutAmount = 0;
  let inCount = 0;
  let outCount = 0;

  entries.forEach(item => {
    const qty = Number(item.qty) || 0;
    const unitPrice = Number(item.unitPrice) || 0;
    const total = qty * unitPrice;
    const key = `${item.category || '기타'}::${item.itemName}`;

    if (!stockMap[key]) {
      stockMap[key] = {
        category: item.category || '기타',
        itemName: item.itemName,
        unit: item.unit || '개',
        inQty: 0,
        outQty: 0,
        stockQty: 0,
        lastUnitPrice: unitPrice,
        stockValue: 0
      };
    }

    if (item.type === 'in') {
      stockMap[key].inQty += qty;
      stockMap[key].stockQty += qty;
      totalInAmount += total;
      inCount++;
    } else {
      stockMap[key].outQty += qty;
      stockMap[key].stockQty -= qty;
      totalOutAmount += total;
      outCount++;
    }
    if (unitPrice > 0) stockMap[key].lastUnitPrice = unitPrice;
    stockMap[key].stockValue = stockMap[key].stockQty * stockMap[key].lastUnitPrice;
  });

  const stocks = Object.values(stockMap);
  const totalStockValue = stocks.reduce((acc, s) => acc + Math.max(0, s.stockValue), 0);

  return {
    stocks,
    stats: {
      totalInAmount,
      totalOutAmount,
      inCount,
      outCount,
      itemTypeCount: stocks.length,
      totalStockValue
    }
  };
}

app.get('/api/ledger', (req, res) => {
  const entries = readJson(LEDGER_FILE, []);
  const { stocks, stats } = summarizeLedger(entries);
  // 최신일자/등록순 정렬
  const sorted = entries.slice().sort((a, b) => {
    const dDiff = (b.date || '').localeCompare(a.date || '');
    if (dDiff !== 0) return dDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
  res.json({ success: true, entries: sorted, stocks, stats });
});

app.post('/api/ledger', (req, res) => {
  const { date, type, category, itemName, qty, unit, unitPrice, partner, memo } = req.body;
  if (!itemName || !itemName.trim()) {
    return res.status(400).json({ success: false, message: '품명/규격을 입력해주세요.' });
  }
  const numQty = Number(qty);
  if (!numQty || numQty <= 0) {
    return res.status(400).json({ success: false, message: '수량은 1 이상이어야 합니다.' });
  }

  const entries = readJson(LEDGER_FILE, []);
  const numPrice = Math.max(0, Number(unitPrice) || 0);
  const newEntry = {
    id: 'LDG-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 5).toUpperCase(),
    date: date || new Date().toISOString().slice(0, 10),
    type: type === 'out' ? 'out' : 'in',
    category: category || '원목원장',
    itemName: itemName.trim(),
    qty: numQty,
    unit: unit || '개',
    unitPrice: numPrice,
    totalAmount: Math.round(numQty * numPrice),
    partner: (partner || '').trim(),
    memo: (memo || '').trim(),
    createdAt: new Date().toISOString()
  };

  entries.push(newEntry);
  writeJson(LEDGER_FILE, entries);
  res.json({ success: true, entry: newEntry });
});

app.patch('/api/ledger/:id', (req, res) => {
  const entries = readJson(LEDGER_FILE, []);
  const idx = entries.findIndex(e => e.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: '수불 내역을 찾을 수 없습니다.' });
  }

  const target = entries[idx];
  const { date, type, category, itemName, qty, unit, unitPrice, partner, memo } = req.body;
  if (date !== undefined) target.date = date;
  if (type !== undefined) target.type = type === 'out' ? 'out' : 'in';
  if (category !== undefined) target.category = category;
  if (itemName !== undefined && itemName.trim()) target.itemName = itemName.trim();
  if (qty !== undefined) target.qty = Math.max(0, Number(qty) || 0);
  if (unit !== undefined) target.unit = unit;
  if (unitPrice !== undefined) target.unitPrice = Math.max(0, Number(unitPrice) || 0);
  if (partner !== undefined) target.partner = partner.trim();
  if (memo !== undefined) target.memo = memo.trim();
  target.totalAmount = Math.round(target.qty * target.unitPrice);
  target.updatedAt = new Date().toISOString();

  writeJson(LEDGER_FILE, entries);
  res.json({ success: true, entry: target });
});

app.delete('/api/ledger/:id', (req, res) => {
  const entries = readJson(LEDGER_FILE, []);
  const filtered = entries.filter(e => e.id !== req.params.id);
  writeJson(LEDGER_FILE, filtered);
  res.json({ success: true, count: filtered.length });
});

app.delete('/api/ledger', (req, res) => {
  writeJson(LEDGER_FILE, []);
  res.json({ success: true, count: 0 });
});

// Render 무료 서버는 15분 동안 접속이 없으면 잠들어서, 다음 접속 때 'Render 로딩 화면'이 뜬다.
// 24시간 10분마다 스스로 접속해서 깨워 둔다. (잠들어 버린 경우는 GitHub Actions keep-awake가 깨움)
// 무료 사용 시간은 한 달 750시간을 다른 무료 서버와 나눠 쓴다. 24시간 켜두면 이 서버만 약 744시간.
function startKeepAwake() {
  const base = process.env.RENDER_EXTERNAL_URL;
  if (!base) return;
  const ping = () => {
    fetch(base.replace(/\/$/, '') + '/healthz')
      .then(r => console.log('[keep-awake]', r.status))
      .catch(err => console.log('[keep-awake] 실패', err.message));
  };
  setInterval(ping, 10 * 60 * 1000);
}

function migrateSettings() {
  const st = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  if (st.rolePass) {
    delete st.rolePass;
    writeJson(SETTINGS_FILE, st);
  }
  // 겉으로 보이는 업체는 Woodpecker만: 피앙세가 들어간 화면 표시값을 바꾸고, 예전 값은 대표만 보는 곳에 보관
  const SHOWN = ['companyName', 'companyOwner', 'bankHolder', 'sealTextTop', 'sealTextBot'];
  if (!st.brandWoodpecker) {
    const hit = SHOWN.some(k => /피앙세/.test(String(st[k] || '')));
    if (hit) {
      st.companyBackup = {};
      SHOWN.forEach(k => { if (st[k] !== undefined) st.companyBackup[k] = st[k]; });
      if (/피앙세/.test(String(st.companyName || ''))) st.companyName = 'Woodpecker';
      if (/피앙세/.test(String(st.companyOwner || ''))) st.companyOwner = '';
      if (/피앙세/.test(String(st.bankHolder || ''))) st.bankHolder = '';
      if (/피앙세/.test(String(st.sealTextTop || '') + String(st.sealTextBot || ''))) { st.sealTextTop = '우드'; st.sealTextBot = '팩커'; }
    }
    st.brandWoodpecker = true;
    writeJson(SETTINGS_FILE, st);
  }
  if (!st.depositSet50) {
    if (Number(st.depositPercent) === 10 || st.depositPercent === undefined) st.depositPercent = 50;
    st.depositSet50 = true;
    writeJson(SETTINGS_FILE, st);
    if (pool) return flushStore();
  }
}

loadStore().then(migrateSettings).then(() => app.listen(PORT, '0.0.0.0', () => {
  const localIp = getLocalIpAddress();
  console.log(`\n======================================================`);
  console.log(`Woodpecker`);
  console.log(`💻 [PC 관리자 페이지]:    http://localhost:${PORT}`);
  console.log(`📱 [모바일 앱/현장 실측]: http://${localIp}:${PORT}`);
  console.log(`======================================================\n`);
  startKeepAwake();
})).catch(err => {
  console.error('DB load error:', err.message);
  process.exit(1);
});
