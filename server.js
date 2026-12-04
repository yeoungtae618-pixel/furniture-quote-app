const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const DATA_DIR = path.join(__dirname, 'data');
const QUOTES_FILE = path.join(DATA_DIR, 'quotes.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DOORS_FILE = path.join(DATA_DIR, 'doors.json');
const DEV_REQUESTS_FILE = path.join(DATA_DIR, 'dev_requests.json');
const LEDGER_FILE = path.join(DATA_DIR, 'ledger.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// 초기 파일 보장
readJson(QUOTES_FILE, []);
readJson(DEV_REQUESTS_FILE, []);
readJson(LEDGER_FILE, []);

// 기본 고정 단가표 및 회사 설정 초기값
const DEFAULT_SETTINGS = {
  companyName: '피앙세가구',
  companyOwner: '대표 홍길동',
  companyBizNo: '123-45-67890',
  companyAddress: '경기도 남양주시 가구공단로 123',
  companyPhone: '010-0000-0000',
  bankName: '국민은행',
  bankAccount: '123402-04-567890',
  bankHolder: '피앙세가구',
  sealTextTop: '피앙세',
  sealTextBot: '가구인',
  
  // 고정 단가 및 제작 기준
  woodBodyName: '친환경 E0 자작합판 18T 원목 몸통',
  woodBodyPerMeter: 230000,
  
  countertopName: 'LG/롯데 40T 오로라 비앙코 인조대리석',
  countertopPerMeter: 180000,
  countertopHoleCut: 60000,
  
  installBase: 250000,
  installPerMeter: 40000,
  
  marginPercent: 25,
  depositPercent: 10,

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

// JSON 파일 헬퍼
function readJson(filePath, defaultVal) {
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
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('JSON write error:', filePath, err);
    return false;
  }
}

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
app.get('/api/settings', (req, res) => {
  const settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, DEFAULT_SETTINGS) };
  res.json({ success: true, settings });
});

app.post('/api/settings', (req, res) => {
  const current = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  const updated = { ...current, ...req.body };
  writeJson(SETTINGS_FILE, updated);
  res.json({ success: true, settings: updated });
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

// 3. 견적 목록 및 통계
app.get('/api/quotes', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const totalCount = quotes.length;
  const signedCount = quotes.filter(q => q.status === 'signed' || q.status === 'paid').length;
  const paidCount = quotes.filter(q => q.status === 'paid').length;
  const totalRevenue = quotes
    .filter(q => q.status === 'paid' || q.status === 'signed')
    .reduce((sum, q) => sum + (q.pricing?.totalPrice || 0), 0);

  res.json({
    success: true,
    stats: { totalCount, signedCount, paidCount, totalRevenue },
    quotes: quotes.slice().reverse()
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
  res.json({ success: true, quote, settings });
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
      memo: req.body.memo || ''
    };

    quotes.push(newQuote);
    writeJson(QUOTES_FILE, quotes);

    res.json({
      success: true,
      quote: newQuote,
      localIp: getLocalIpAddress(),
      port: PORT
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 6. 견적 삭제 (관리자용)
app.delete('/api/quotes/:id', (req, res) => {
  let quotes = readJson(QUOTES_FILE, []);
  quotes = quotes.filter(q => q.id !== req.params.id);
  writeJson(QUOTES_FILE, quotes);
  res.json({ success: true });
});

// 7. 계약서 서명 날인
app.post('/api/quotes/:id/sign', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const idx = quotes.findIndex(q => q.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });

  quotes[idx].status = 'signed';
  quotes[idx].signedAt = new Date().toISOString();
  quotes[idx].signatureImage = req.body.signature;
  writeJson(QUOTES_FILE, quotes);

  res.json({ success: true, quote: quotes[idx] });
});

// 8. 입금 확인 처리
app.post('/api/quotes/:id/payment', (req, res) => {
  const quotes = readJson(QUOTES_FILE, []);
  const idx = quotes.findIndex(q => q.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: '견적서를 찾을 수 없습니다.' });

  quotes[idx].status = 'paid';
  quotes[idx].paidAt = new Date().toISOString();
  quotes[idx].depositAmount = req.body.depositAmount || quotes[idx].pricing.depositPrice;
  writeJson(QUOTES_FILE, quotes);

  res.json({ success: true, quote: quotes[idx] });
});

// 9. AI 개발 요청 큐 (Dev Requests) — 사용자가 웹에서 보낸 요구사항 저장 및 조회
app.get('/api/dev-requests', (req, res) => {
  const requests = readJson(DEV_REQUESTS_FILE, []);
  res.json({
    success: true,
    requests: requests.slice().reverse(),
    pendingCount: requests.filter(r => r.status === 'pending').length
  });
});

app.post('/api/dev-requests', (req, res) => {
  const { message, author } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ success: false, message: '개발 요청 내용을 입력해주세요.' });
  }

  const requests = readJson(DEV_REQUESTS_FILE, []);
  const newReq = {
    id: 'REQ-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
    message: message.trim(),
    author: author || '관리자',
    createdAt: new Date().toISOString(),
    status: 'pending', // 'pending' | 'processing' | 'done' | 'failed'
    response: null,
    completedAt: null
  };

  requests.push(newReq);
  writeJson(DEV_REQUESTS_FILE, requests);

  res.json({ success: true, request: newReq });
});

app.patch('/api/dev-requests/:id', (req, res) => {
  const requests = readJson(DEV_REQUESTS_FILE, []);
  const idx = requests.findIndex(r => r.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: '요청을 찾을 수 없습니다.' });
  }

  requests[idx] = {
    ...requests[idx],
    ...req.body,
    updatedAt: new Date().toISOString()
  };

  if (req.body.status === 'done' && !requests[idx].completedAt) {
    requests[idx].completedAt = new Date().toISOString();
  }

  writeJson(DEV_REQUESTS_FILE, requests);
  res.json({ success: true, request: requests[idx] });
});

app.delete('/api/dev-requests/:id', (req, res) => {
  const requests = readJson(DEV_REQUESTS_FILE, []);
  const filtered = requests.filter(r => r.id !== req.params.id);
  writeJson(DEV_REQUESTS_FILE, filtered);
  res.json({ success: true, count: filtered.length });
});

app.delete('/api/dev-requests', (req, res) => {
  // 완료된 항목 일괄 정리
  const requests = readJson(DEV_REQUESTS_FILE, []);
  const filtered = requests.filter(r => r.status !== 'done');
  writeJson(DEV_REQUESTS_FILE, filtered);
  res.json({ success: true, count: filtered.length });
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

function fetchWithTimeout(url, options = {}, ms = 60000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...options, signal: ctrl.signal })
    .catch(err => {
      if (err.name === 'AbortError') throw new Error(`AI 응답 시간 초과 (${Math.round(ms / 1000)}초)`);
      throw err;
    })
    .finally(() => clearTimeout(timer));
}

// AI 응답에서 JSON만 안전하게 꺼내기 (```json 코드블록, 앞뒤 설명문 대응)
function extractJson(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('AI 응답을 해석하지 못했습니다');
}

function getAiVisionConfig() {
  const settings = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  if (settings.aiApiKey && settings.aiApiKey.trim()) {
    return {
      hasKey: true,
      provider: settings.aiProvider || 'gemini',
      apiKey: settings.aiApiKey.trim(),
      source: 'settings'
    };
  }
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
  if (apiKey !== undefined) settings.aiApiKey = String(apiKey).trim();
  writeJson(SETTINGS_FILE, settings);
  const cfg = getAiVisionConfig();
  res.json({
    success: true,
    hasKey: cfg.hasKey,
    provider: cfg.provider,
    source: cfg.source
  });
});

const SKETCH_PROMPT = `당신은 대한민국 맞춤 가구·인테리어(피앙세가구) 30년 경력의 현장 실측 및 CAD 도면 설계 전문가입니다.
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
3. 이미지 위치 좌표 (box):
   - 해당 가구/구역이 사진 내에서 차지하는 영역을 퍼센트(0~100) 좌표 { "x": 좌측%, "y": 상단%, "w": 너비%, "h": 높이% }로 정확히 추정하세요.

[반환 JSON 스키마]
{
  "summary": "판독 요약 1~2문장 (한국어)",
  "room": {
    "name": "공간명 (예: 실측 현장 전체 구역)",
    "width": 5000,
    "depth": 4600,
    "ceilingHeight": 2460,
    "layoutType": "I 또는 L 또는 U"
  },
  "items": [
    {
      "name": "품목명 (예: 냉장고장 / 키큰수납장)",
      "category": "tall",
      "w": 1965,
      "d": 975,
      "h": 2460,
      "layout": "I",
      "box": { "x": 18, "y": 58, "w": 34, "h": 18 },
      "notes": "사진에서 읽은 세부 메모 (예: 일반 냉장고 800mm 수납 등 2칸 분할)"
    }
  ]
}`;

function normalizeSketchAnalysis(parsed) {
  parsed = parsed || {};
  const room = parsed.room || {};
  const ceilH = parseInt(room.ceilingHeight, 10) || 2350;
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];

  const normalizedItems = rawItems.map((it, idx) => {
    const cat = SKETCH_CAT_COLORS[it.category] ? it.category : 'storage';
    const box = it.box || {};
    return {
      id: 'sk_ai_' + Date.now() + '_' + idx,
      name: it.name || '인식된 가구',
      category: cat,
      type: cat === 'sink' ? 'sink_base' : (cat === 'tall' ? 'tall_pantry' : cat),
      w: Math.max(100, parseInt(it.w, 10) || 900),
      d: Math.max(50, parseInt(it.d, 10) || (cat === 'shoe_cabinet' ? 350 : 600)),
      h: Math.max(100, parseInt(it.h, 10) || (cat === 'sink' ? 860 : ceilH)),
      layout: it.layout || 'I',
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

  return {
    summary: parsed.summary || `${normalizedItems.length}개 가구/구역 판독 완료`,
    room: {
      name: room.name || '실측 현장 공간',
      width: Math.max(1000, parseInt(room.width, 10) || 4500),
      depth: Math.max(1000, parseInt(room.depth, 10) || 3500),
      ceilingHeight: ceilH,
      layoutType: room.layoutType || 'I'
    },
    items: normalizedItems
  };
}

// 브라우저에서 직접 Gemini를 호출할 때 쓰는 프롬프트 (서버 지역이 Gemini 미지원일 때 우회용)
app.get('/api/sketch/prompt', (req, res) => {
  res.json({ success: true, prompt: SKETCH_PROMPT });
});

// 브라우저가 직접 받은 AI 결과를 서버와 같은 형식으로 정리
app.post('/api/sketch/normalize', (req, res) => {
  try {
    res.json({ success: true, analysis: normalizeSketchAnalysis(req.body && req.body.parsed) });
  } catch (err) {
    res.status(400).json({ success: false, message: 'AI 결과 정리 실패: ' + err.message });
  }
});

app.post('/api/sketch/analyze', async (req, res) => {
  try {
    const { imageBase64, mimeType, apiKey: reqApiKey, provider: reqProvider } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ success: false, message: '분석할 스케치 이미지 데이터가 없습니다.' });
    }

    // 브라우저에 저장된 키(사용자가 가장 최근에 입력한 키)를 우선 사용
    let cfg = getAiVisionConfig();
    if (reqApiKey && String(reqApiKey).trim()) {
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
        message: 'AI 비전 API 키가 설정되지 않았습니다. 상단의 [🔑 AI 인식 설정]에서 Gemini 또는 OpenAI API 키를 1회 등록해주세요.'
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

    if (cfg.provider === 'openai') {
      const oaiRes = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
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
      }, 90000);
      const oaiJson = await oaiRes.json();
      if (!oaiRes.ok) {
        throw new Error(oaiJson.error?.message || 'OpenAI API 호출 오류');
      }
      const rawText = oaiJson.choices?.[0]?.message?.content || '{}';
      parsed = extractJson(rawText);
    } else {
      // Gemini Vision: 실제 사용 가능한 모델 목록을 조회해서 안정 버전 우선으로 시도
      const fallbackModels = ['gemini-2.5-flash', 'gemini-flash-latest'];
      const isStudioKey = /^AIza/.test(cfg.apiKey);
      let models = [...fallbackModels];
      try {
        const listRes = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cfg.apiKey)}`, {}, 15000);
        const listData = await listRes.json().catch(() => ({}));
        if (!listRes.ok) {
          // 키 자체가 잘못된 경우 여기서 바로 원인을 알려줌
          throw new Error(listData.error?.message || `Gemini 모델 목록 조회 실패 (${listRes.status})`);
        }
        const available = (listData.models || [])
          .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map(m => m.name.replace(/^models\//, ''))
          .filter(name => /flash/i.test(name) && !/lite|8b|audio|tts|live|image|thinking|embedding|exp/i.test(name));
        const isPreview = n => /preview/i.test(n);
        const version = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
        available.sort((a, b) => (isPreview(a) - isPreview(b)) || (version(b) - version(a)) || a.localeCompare(b));
        models = Array.from(new Set([...available.slice(0, 4), ...fallbackModels]));
      } catch (e) {
        // AIza(AI Studio) 키인데 키 오류면 즉시 중단, 그 외(AQ 등 클라우드 키)는 Vertex AI 경로로 계속 시도
        if (isStudioKey && /api key|API_KEY|permission|denied/i.test(e.message)) throw e;
      }

      // 시도 목록: AI Studio 주소 + (AIza가 아닌 키는) Google Cloud Vertex AI 주소
      const keyQ = encodeURIComponent(cfg.apiKey);
      const studioAttempts = models.map(m => ({
        label: `AI Studio ${m}`,
        url: `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${keyQ}`
      }));
      const vertexAttempts = ['gemini-2.5-flash', 'gemini-2.0-flash-001'].map(m => ({
        label: `Vertex AI ${m}`,
        url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${m}:generateContent?key=${keyQ}`
      }));
      const attempts = isStudioKey ? studioAttempts : [...vertexAttempts, ...studioAttempts];

      const errors = [];
      for (const { label: modelName, url } of attempts) {
        try {
          const gemRes = await fetchWithTimeout(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                role: 'user',
                parts: [
                  { text: promptText },
                  { inlineData: { mimeType: detectedMime, data: cleanBase64 } }
                ]
              }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json'
              }
            })
          }, 90000);
          const gemJson = await gemRes.json().catch(() => ({}));
          if (!gemRes.ok) {
            const e = new Error(gemJson.error?.message || `Gemini API 오류 (${gemRes.status})`);
            e.status = gemRes.status;
            throw e;
          }
          const parts = gemJson.candidates?.[0]?.content?.parts || [];
          let rawText = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
          if (!rawText) {
            const reason = gemJson.candidates?.[0]?.finishReason || gemJson.promptFeedback?.blockReason || '빈 응답';
            throw new Error(`AI가 결과를 돌려주지 않았습니다 (${reason})`);
          }
          parsed = extractJson(rawText);
          console.log(`[sketch] Gemini 판독 성공: ${modelName}`);
          break;
        } catch (err) {
          console.warn(`[sketch] ${modelName} 실패:`, err.message);
          err.message = `[${modelName}] ${err.message}`;
          errors.push(err);
          // 키 오류는 다른 모델로 바꿔도 동일하므로 즉시 중단
          if (isStudioKey && err.status === 400 && /api key/i.test(err.message)) break;
          if (isStudioKey && (err.status === 401 || err.status === 403)) break;
        }
      }
      if (!parsed) {
        // "모델 없음(404)" 오류보다 실제 원인(키·할당량 등)을 우선 보여줌
        const meaningful = errors.find(e => e.status && e.status !== 404) || errors[0];
        if (!isStudioKey && meaningful) {
          meaningful.message += ' — 입력한 키가 AIza로 시작하지 않습니다. https://aistudio.google.com/apikey 에서 AIza로 시작하는 Gemini 키를 새로 받아 넣어보세요.';
        }
        throw meaningful || new Error('Gemini Vision 분석 실패');
      }
    }

    res.json({
      success: true,
      provider: cfg.provider,
      analysis: normalizeSketchAnalysis(parsed)
    });
  } catch (err) {
    console.error('Sketch AI analyze error:', err);
    res.status(500).json({
      success: false,
      // 서버(Render) 지역이 Gemini 미지원 국가일 때 → 브라우저에서 직접 호출하도록 신호
      locationBlocked: /location is not supported|not available in your country|unsupported_country/i.test(err.message || ''),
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

app.listen(PORT, '0.0.0.0', () => {
  const localIp = getLocalIpAddress();
  console.log(`\n======================================================`);
  console.log(`✨ 피앙세가구 (프리미엄 맞춤 가구 설계 & 견적 포털)`);
  console.log(`💻 [PC 관리자 페이지]:    http://localhost:${PORT}`);
  console.log(`📱 [모바일 앱/현장 실측]: http://${localIp}:${PORT}`);
  console.log(`======================================================\n`);
});
