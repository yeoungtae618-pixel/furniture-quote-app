/**
 * sketchConverter.js - 피앙세가구 현장 수기 스케치 & 실측 사진 도면 변환 엔진
 * - 현장 수첩, 이면지, 출력물에 적은 손스케치/실측 메모 사진을 업로드하거나 붙여넣기(Ctrl+V)하여
 *   품목과 치수를 시각적으로 판독 및 확인하고, 2D 평면도 / 3D 스튜디오 / 공장 산출식으로 원클릭 반영
 */

(function () {
  // 프리셋 데이터
  const SKETCH_PRESETS = {
    notebook: {
      name: '방금 업로드하신 수첩 스케치 (화장실 3m, 자바라, 냉장고장 1965, 씽크대 1700)',
      imageSrc: '/img/sample_sketch_notebook.jpg',
      imageName: '현장_수첩_스케치_노트.jpg',
      room: {
        name: '실측 현장 전체 구역',
        width: 5000,
        depth: 4600,
        ceilingHeight: 2460 // H2460
      },
      items: [
        {
          id: 'sk_1',
          name: '화장실 (바닥)',
          category: 'bathroom',
          type: 'room_zone',
          w: 3000,
          d: 3000,
          h: 2460,
          color: '#E0F2FE',
          box: { x: 38, y: 10, w: 22, h: 14 },
          notes: '바닥 3m × 3m (3000×3000mm) 타일/방수 구역'
        },
        {
          id: 'sk_2',
          name: '자바라 (홀딩도어/가벽)',
          category: 'partition',
          type: 'partition_door',
          w: 1350,
          d: 150,
          h: 2460,
          length: 4600,
          color: '#FEF3C7',
          box: { x: 58, y: 24, w: 26, h: 28 },
          notes: '길이 4600mm 라인, 폭 1350mm, 높이 H2460mm 공간 분할 칸막이'
        },
        {
          id: 'sk_3',
          name: '냉장고장 / 키큰수납장',
          category: 'tall',
          type: 'tall_pantry',
          w: 1965,
          d: 975,
          h: 2350,
          color: '#DCFCE7',
          box: { x: 18, y: 58, w: 34, h: 18 },
          notes: '가로 1965mm × 깊이 975mm (일반 냉장고 800mm 수납 등 2칸 분할)'
        },
        {
          id: 'sk_4',
          name: '주방 씽크대 하부장 (싱크볼 포함)',
          category: 'sink',
          type: 'sink_base',
          w: 1700,
          d: 700,
          h: 860,
          color: '#FEE2E2',
          box: { x: 52, y: 64, w: 32, h: 16 },
          notes: '가로 1700mm × 깊이 700mm, 사각 싱크볼 배치 (냉장고장과 단차 260~275mm)'
        }
      ]
    },
    apartment34: {
      name: '34평형 국민형 (주방 ㄱ자 + 키큰장 + 안방 붙박이장 10자)',
      imageSrc: '/img/sample_sketch_notebook.jpg',
      imageName: '34평_국민형_실측메모.jpg',
      room: {
        name: '34평 아파트 주방 & 안방',
        width: 4800,
        depth: 3600,
        ceilingHeight: 2350
      },
      items: [
        {
          id: 'sk_34_1',
          name: '주방 하부 씽크대 (ㄱ자)',
          category: 'sink',
          type: 'sink_base',
          w: 3000,
          d: 600,
          h: 860,
          color: '#FEE2E2',
          box: { x: 20, y: 60, w: 40, h: 20 },
          notes: '메인 3000mm + 꺾임 1800mm ㄱ자형 씽크대'
        },
        {
          id: 'sk_34_2',
          name: '키큰 가전수납장',
          category: 'tall',
          type: 'tall_pantry',
          w: 600,
          d: 600,
          h: 2350,
          color: '#DCFCE7',
          box: { x: 62, y: 60, w: 15, h: 20 },
          notes: '밥솥/전자레인지 인출선반 내장'
        },
        {
          id: 'sk_34_3',
          name: '안방 붙박이장 (10자)',
          category: 'wardrobe',
          type: 'wardrobe',
          w: 3000,
          d: 650,
          h: 2300,
          color: '#E0E7FF',
          box: { x: 25, y: 15, w: 50, h: 22 },
          notes: '10자(3000mm) 여닫이/슬라이딩 도어 수납장'
        }
      ]
    },
    studio: {
      name: '소형 원룸 / 오피스텔 (일자 씽크대 1800 + 현관 신발장 3자)',
      imageSrc: '/img/sample_sketch_notebook.jpg',
      imageName: '원룸_실측스케치.jpg',
      room: {
        name: '원룸 오피스텔',
        width: 3600,
        depth: 2800,
        ceilingHeight: 2300
      },
      items: [
        {
          id: 'sk_st_1',
          name: '원룸 일자 씽크대',
          category: 'sink',
          type: 'sink_base',
          w: 1800,
          d: 600,
          h: 860,
          color: '#FEE2E2',
          box: { x: 25, y: 55, w: 45, h: 22 },
          notes: '1800mm 콤팩트 싱크볼 & 2구 인덕션'
        },
        {
          id: 'sk_st_2',
          name: '현관 신발장 (3자)',
          category: 'shoe_cabinet',
          type: 'shoe_rack',
          w: 900,
          d: 350,
          h: 2100,
          color: '#FEF3C7',
          box: { x: 30, y: 20, w: 30, h: 20 },
          notes: '하부 띄움 시공(간접조명 홈) 신발장'
        }
      ]
    }
  };

  // 현재 스케치 상태 (심플 초기 상태)
  let currentSketch = {
    name: '',
    imageSrc: '',
    imageName: '',
    room: { name: '현장 공간', width: 4500, depth: 3600, ceilingHeight: 2350 },
    items: []
  };
  let zoomLevel = 1;
  let rotationDeg = 0;
  let activeHoverItemId = null;

  /**
   * 스케치 탭 초기화 함수
   */
  function initSketchConverter() {
    const container = document.getElementById('view-sketch');
    if (!container) return;

    setupSketchDOM();
    bindSketchEvents();
    renderSketchWorkspace();
    checkAiConfigStatus();
  }

  /**
   * DOM 바인딩 및 이벤트 등록
   */
  function bindSketchEvents() {
    // 1. 프리셋 버튼
    document.querySelectorAll('[data-sketch-preset]').forEach(btn => {
      btn.onclick = () => {
        const pKey = btn.dataset.sketchPreset;
        if (SKETCH_PRESETS[pKey]) {
          currentSketch = JSON.parse(JSON.stringify(SKETCH_PRESETS[pKey]));
          zoomLevel = 1;
          rotationDeg = 0;
          renderSketchWorkspace();
          if (window.showToast) window.showToast(`📋 '${SKETCH_PRESETS[pKey].name}' 스케치를 불러왔습니다.`);
        }
      };
    });

    // 2. 파일 업로드 input
    const fileInput = document.getElementById('sketch-file-input');
    if (fileInput) {
      fileInput.onchange = (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) handleImageFile(file);
      };
    }

    // 3. 드래그 & 드롭
    const dropzone = document.getElementById('sketch-dropzone');
    if (dropzone) {
      dropzone.ondragover = (e) => {
        e.preventDefault();
        dropzone.classList.add('drag-over');
      };
      dropzone.ondragleave = () => dropzone.classList.remove('drag-over');
      dropzone.ondrop = (e) => {
        e.preventDefault();
        dropzone.classList.remove('drag-over');
        const file = e.dataTransfer.files && e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) {
          handleImageFile(file);
        }
      };
      dropzone.onclick = (e) => {
        if (e.target.tagName !== 'BUTTON' && !e.target.closest('button')) {
          if (fileInput) fileInput.click();
        }
      };
    }

    // 4. 클립보드 붙여넣기 (Ctrl + V)
    document.addEventListener('paste', (e) => {
      const sketchView = document.getElementById('view-sketch');
      if (!sketchView || sketchView.style.display === 'none') return;

      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            handleImageFile(file, '클립보드_붙여넣기_스케치.png');
            break;
          }
        }
      }
    });

    // 5. 줌 & 회전 컨트롤
    const btnZoomIn = document.getElementById('btn-sketch-zoom-in');
    const btnZoomOut = document.getElementById('btn-sketch-zoom-out');
    const btnRotate = document.getElementById('btn-sketch-rotate');
    const btnResetView = document.getElementById('btn-sketch-reset-view');

    if (btnZoomIn) btnZoomIn.onclick = () => { zoomLevel = Math.min(zoomLevel + 0.2, 3); updateImageView(); };
    if (btnZoomOut) btnZoomOut.onclick = () => { zoomLevel = Math.max(zoomLevel - 0.2, 0.5); updateImageView(); };
    if (btnRotate) btnRotate.onclick = () => { rotationDeg = (rotationDeg + 90) % 360; updateImageView(); };
    if (btnResetView) btnResetView.onclick = () => { zoomLevel = 1; rotationDeg = 0; updateImageView(); };

    // 6. 방 규격 변경 바인딩
    const roomW = document.getElementById('sketch-room-w');
    const roomD = document.getElementById('sketch-room-d');
    const roomH = document.getElementById('sketch-room-h');

    if (roomW) roomW.onchange = (e) => { currentSketch.room.width = parseInt(e.target.value) || 4000; };
    if (roomD) roomD.onchange = (e) => { currentSketch.room.depth = parseInt(e.target.value) || 3000; };
    if (roomH) roomH.onchange = (e) => { currentSketch.room.ceilingHeight = parseInt(e.target.value) || 2400; };

    // 7. 가구 추가 버튼
    const btnAddItem = document.getElementById('btn-sketch-add-item');
    if (btnAddItem) {
      btnAddItem.onclick = () => {
        const newItem = {
          id: 'sk_custom_' + Date.now(),
          name: '새 맞춤 수납장',
          category: 'storage',
          type: 'storage_unit',
          w: 900,
          d: 600,
          h: 2350,
          color: '#F1F5F9',
          box: { x: 30 + Math.random() * 20, y: 30 + Math.random() * 20, w: 20, h: 15 },
          notes: '현장 실측 가구'
        };
        currentSketch.items.push(newItem);
        renderItemsTable();
        renderOverlayPins();
        if (window.showToast) window.showToast('새 가구 행이 추가되었습니다.');
      };
    }

    // 8. 핵심 연동 버튼들 (2D 평면/입면도, 3D 스튜디오, 공장 산출식, 자유 드로잉)
    const btnApply2D = document.getElementById('btn-sketch-apply-2d');
    if (btnApply2D) btnApply2D.onclick = applyTo2DPlanAndElevation;

    const btnApplyCad = document.getElementById('btn-sketch-apply-cad');
    if (btnApplyCad) btnApplyCad.onclick = applyToManualCadDrawing;

    const btnApply3D = document.getElementById('btn-sketch-apply-3d');
    if (btnApply3D) btnApply3D.onclick = applyTo3DStudio;

    const btnApplyFormula = document.getElementById('btn-sketch-apply-formula');
    if (btnApplyFormula) btnApplyFormula.onclick = applyToFactoryFormula;

    const btnCopyReport = document.getElementById('btn-sketch-copy-report');
    if (btnCopyReport) btnCopyReport.onclick = copySketchReport;

    const btnResetAll = document.getElementById('btn-sketch-reset-all');
    if (btnResetAll) {
      btnResetAll.onclick = () => {
        if (confirm('스케치 인식 내용과 목록을 초기화하시겠습니까?')) {
          currentSketch.items = [];
          currentSketch.imageSrc = '';
          currentSketch.imageName = '등록된 이미지 없음';
          renderSketchWorkspace();
          if (window.showToast) window.showToast('스케치 데이터가 초기화되었습니다.');
        }
      };
    }

    // 9. AI 비전 자동 인식 및 API 키 설정 이벤트
    const btnReanalyze = document.getElementById('btn-sketch-ai-analyze');
    if (btnReanalyze) btnReanalyze.onclick = () => analyzeCurrentImageWithAI();

    const btnToggleAiCfg = document.getElementById('btn-toggle-ai-config');
    if (btnToggleAiCfg) {
      btnToggleAiCfg.onclick = () => {
        const panel = document.getElementById('sketch-ai-config-panel');
        if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
      };
    }

    const btnSaveAiCfg = document.getElementById('btn-save-ai-config');
    if (btnSaveAiCfg) {
      btnSaveAiCfg.onclick = async () => {
        const provider = document.getElementById('sketch-ai-provider').value;
        const apiKey = document.getElementById('sketch-ai-apikey').value.trim();
        if (!apiKey) {
          alert('API 키를 입력해주세요.');
          return;
        }
        try {
          try {
            localStorage.setItem('fiance_ai_config', JSON.stringify({ provider, apiKey }));
          } catch (lsErr) {}

          const res = await fetch('/api/sketch/ai-config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider, apiKey })
          });
          const data = await res.json();
          if (data.success) {
            document.getElementById('sketch-ai-apikey').value = '';
            document.getElementById('sketch-ai-config-panel').style.display = 'none';
            await checkAiConfigStatus();
            if (window.showToast) window.showToast('✅ AI 비전 인식 키가 저장되었습니다! 도면을 분석합니다.');
            if (currentSketch.imageSrc) {
              await analyzeCurrentImageWithAI();
            }
          }
        } catch (err) {
          alert('설정 저장 중 오류가 발생했습니다.');
        }
      };
    }
  }

  function getLocalAiConfig() {
    try {
      const raw = localStorage.getItem('fiance_ai_config');
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  async function checkAiConfigStatus() {
    try {
      let res = await fetch('/api/sketch/ai-config');
      let data = await res.json();

      // 서버 재배포 등으로 키가 초기화되었고 브라우저에 저장된 키가 있다면 자동 복구
      if (data.success && !data.hasKey) {
        const localCfg = getLocalAiConfig();
        if (localCfg && localCfg.apiKey) {
          const syncRes = await fetch('/api/sketch/ai-config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(localCfg)
          });
          data = await syncRes.json();
        }
      }

      const statusBtn = document.getElementById('btn-toggle-ai-config');
      if (statusBtn && data.success) {
        if (data.hasKey) {
          statusBtn.innerHTML = `🟢 AI 비전 인식 연결됨 (${data.provider === 'openai' ? 'GPT-4o' : 'Gemini'}) · 설정`;
          statusBtn.style.borderColor = '#10B981';
          statusBtn.style.color = '#047857';
        } else {
          statusBtn.innerHTML = `🔑 AI 비전 키 설정 (손글씨·치수 자동 인식 활성화)`;
          statusBtn.style.borderColor = '#F59E0B';
          statusBtn.style.color = '#B45309';
        }
      }
    } catch (e) {
      // ignore
    }
  }

  /**
   * 이미지 URL 또는 DataURL을 Base64 DataURL로 변환 후 서버 AI 비전 분석 호출
   */
  async function toBase64DataUrl(src) {
    if (!src) return null;
    if (src.startsWith('data:image/')) return src;
    const resp = await fetch(src);
    const blob = await resp.blob();
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  /**
   * 휴대폰 원본 사진(수 MB)을 AI 판독에 적당한 크기(긴 변 2000px JPEG)로 줄임
   * - 전송 속도 향상, 서버 용량 초과·시간 초과 방지
   */
  function shrinkImageDataUrl(dataUrl, maxSide = 2000, quality = 0.88) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          const w = Math.round(img.naturalWidth * scale);
          const h = Math.round(img.naturalHeight * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function extractJsonText(text) {
    let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    try { return JSON.parse(t); } catch (e) {}
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('AI 응답을 해석하지 못했습니다');
  }

  /**
   * 서버(Render) 지역이 Gemini 미지원일 때: 이 기기(한국)에서 Gemini를 직접 호출
   */
  async function analyzeDirectFromBrowser(dataUrl, apiKey) {
    const promptRes = await fetch('/api/sketch/prompt');
    const promptData = await promptRes.json();
    const m = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!m) throw new Error('이미지 형식 오류');
    const keyQ = encodeURIComponent(apiKey);
    const isStudioKey = /^AIza/.test(apiKey);
    const studio = ['gemini-2.5-flash', 'gemini-flash-latest'].map(mm => `https://generativelanguage.googleapis.com/v1beta/models/${mm}:generateContent?key=${keyQ}`);
    const vertex = ['gemini-2.5-flash', 'gemini-2.0-flash-001'].map(mm => `https://aiplatform.googleapis.com/v1/publishers/google/models/${mm}:generateContent?key=${keyQ}`);
    const urls = isStudioKey ? studio : [...vertex, ...studio];
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [
        { text: promptData.prompt },
        { inlineData: { mimeType: m[1], data: m[2] } }
      ] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
    });
    let lastErr = null;
    for (const url of urls) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error?.message || `Gemini 오류 (${r.status})`);
        const parts = j.candidates?.[0]?.content?.parts || [];
        const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join('');
        if (!text) throw new Error('AI가 결과를 돌려주지 않았습니다');
        const parsed = extractJsonText(text);
        const normRes = await fetch('/api/sketch/normalize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parsed })
        });
        const norm = await normRes.json();
        if (!norm.success) throw new Error(norm.message || '결과 정리 실패');
        return { success: true, provider: 'gemini', analysis: norm.analysis, direct: true };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('브라우저 직접 판독 실패');
  }

  async function analyzeCurrentImageWithAI() {
    if (!currentSketch.imageSrc) {
      alert('먼저 분석할 스케치 사진을 업로드해주세요.');
      return;
    }

    const badge = document.getElementById('sketch-status-badge');
    const btnReanalyze = document.getElementById('btn-sketch-ai-analyze');
    if (badge) {
      badge.innerHTML = '⏳ <strong>AI 비전이 스케치 사진 속 손글씨 치수(mm)와 가구 구조를 정밀 판독 중입니다...</strong>';
      badge.style.color = '#2563EB';
    }
    if (btnReanalyze) {
      btnReanalyze.disabled = true;
      btnReanalyze.innerText = '⏳ AI 판독 중...';
    }

    try {
      const originalDataUrl = await toBase64DataUrl(currentSketch.imageSrc);
      const dataUrl = await shrinkImageDataUrl(originalDataUrl);
      const localCfg = getLocalAiConfig();
      const payload = { imageBase64: dataUrl };
      if (localCfg && localCfg.apiKey) {
        payload.apiKey = localCfg.apiKey;
        payload.provider = localCfg.provider;
      }
      const res = await fetch('/api/sketch/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      let data;
      try {
        data = await res.json();
      } catch (parseErr) {
        data = { success: false, message: `서버 응답 오류 (HTTP ${res.status}) — 사진 용량이 너무 크거나 서버가 재시작 중일 수 있습니다. 잠시 후 다시 시도해주세요.` };
      }

      // 서버 지역이 Gemini 미지원 → 이 기기에서 직접 호출해서 재시도
      const isLocationBlocked = data && !data.success && (data.locationBlocked || /location is not supported/i.test(data.message || ''));
      if (isLocationBlocked && localCfg && localCfg.apiKey && localCfg.provider !== 'openai') {
        if (badge) badge.innerHTML = '⏳ <strong>서버 지역 제한으로 이 기기에서 직접 AI 판독을 시도합니다...</strong>';
        try {
          data = await analyzeDirectFromBrowser(dataUrl, localCfg.apiKey);
        } catch (directErr) {
          data = { success: false, message: `서버 지역 제한(Render) + 기기 직접 판독도 실패: ${directErr.message}` };
        }
      }
      else if (isLocationBlocked) {
        data.message = '서버 지역 제한으로 이 기기에서 직접 판독해야 합니다. [🔑 AI 비전 키 설정]에서 Gemini 키를 한 번 다시 입력·저장해주세요.';
        data.needApiKey = true;
      }

      if (data.success && data.analysis) {
        currentSketch.room = data.analysis.room || currentSketch.room;
        currentSketch.items = data.analysis.items || [];
        renderSketchWorkspace();
        if (badge) {
          badge.innerHTML = `✅ <strong>AI 정밀 판독 완료 (${data.provider === 'openai' ? 'GPT-4o' : 'Gemini Vision'})</strong>: ${data.analysis.summary || (currentSketch.items.length + '개 가구/구역 인식')}`;
          badge.style.color = '#059669';
        }
        if (window.showToast) {
          window.showToast(`🤖 AI가 스케치에서 ${currentSketch.items.length}개 가구와 치수를 자동으로 읽어냈습니다!`);
        }
      } else {
        if (data.needApiKey || (data.message && /api key|API_KEY/i.test(data.message))) {
          const panel = document.getElementById('sketch-ai-config-panel');
          if (panel) panel.style.display = 'block';
        }
        if (badge) {
          badge.innerHTML = `⚠️ ${data.message || 'AI 판독 실패 — 아래 표에서 직접 치수를 수정하거나 AI 키를 확인해주세요.'}`;
          badge.style.color = '#DC2626';
        }
        if (window.showToast) window.showToast(data.message || 'AI 판독 실패');
      }
    } catch (err) {
      console.error('AI analyze error:', err);
      if (badge) {
        badge.innerHTML = `⚠️ AI 판독 중 통신 오류가 발생했습니다. (${err.message})`;
        badge.style.color = '#DC2626';
      }
    } finally {
      if (btnReanalyze) {
        btnReanalyze.disabled = false;
        btnReanalyze.innerText = '🤖 AI로 도면 다시 판독';
      }
    }
  }

  /**
   * 이미지 파일 로드 처리 -> 즉시 AI 비전 자동 판독 실행
   */
  function handleImageFile(file, customName) {
    const reader = new FileReader();
    reader.onload = async (e) => {
      currentSketch.imageSrc = e.target.result;
      currentSketch.imageName = customName || file.name;
      currentSketch.items = [];
      zoomLevel = 1;
      rotationDeg = 0;

      renderSketchWorkspace();
      await analyzeCurrentImageWithAI();
    };
    reader.readAsDataURL(file);
  }

  /**
   * 전체 워크스페이스 렌더링
   */
  function renderSketchWorkspace() {
    // 1. 방 정보 세팅
    const roomW = document.getElementById('sketch-room-w');
    const roomD = document.getElementById('sketch-room-d');
    const roomH = document.getElementById('sketch-room-h');
    if (roomW) roomW.value = currentSketch.room.width;
    if (roomD) roomD.value = currentSketch.room.depth;
    if (roomH) roomH.value = currentSketch.room.ceilingHeight;

    // 2. 상태 뱃지
    const badge = document.getElementById('sketch-status-badge');
    if (badge) {
      if (!currentSketch.imageSrc && currentSketch.items.length === 0) {
        badge.innerText = '';
      } else {
        badge.innerText = `✅ ${currentSketch.imageName || '도면'} (${currentSketch.items.length}개 인식)`;
      }
    }

    // 3. 이미지 및 오버레이 핀 렌더링
    updateImageView();
    renderOverlayPins();

    // 4. 가구 품목 테이블 렌더링
    renderItemsTable();
  }

  /**
   * 이미지 뷰어 확대/회전 업데이트
   */
  function updateImageView() {
    const img = document.getElementById('sketch-preview-img');
    const emptyNotice = document.getElementById('sketch-empty-notice');
    if (!img) return;

    if (currentSketch.imageSrc) {
      img.src = currentSketch.imageSrc;
      img.style.display = 'block';
      img.style.transform = `scale(${zoomLevel}) rotate(${rotationDeg}deg)`;
      if (emptyNotice) emptyNotice.style.display = 'none';
    } else {
      img.style.display = 'none';
      if (emptyNotice) emptyNotice.style.display = 'flex';
    }

    const zoomIndicator = document.getElementById('sketch-zoom-indicator');
    if (zoomIndicator) {
      zoomIndicator.innerText = `${Math.round(zoomLevel * 100)}% (${rotationDeg}°)`;
    }
  }

  /**
   * 스케치 이미지 위 감지 핀포인트 오버레이
   */
  function renderOverlayPins() {
    const container = document.getElementById('sketch-overlay-container');
    if (!container) return;
    container.innerHTML = '';

    if (!currentSketch.imageSrc) return;

    currentSketch.items.forEach((item, idx) => {
      if (!item.box) return;

      const pin = document.createElement('div');
      pin.className = 'sketch-detect-box';
      pin.id = `sketch-box-${item.id}`;
      pin.style.left = `${item.box.x}%`;
      pin.style.top = `${item.box.y}%`;
      pin.style.width = `${item.box.w}%`;
      pin.style.height = `${item.box.h}%`;
      pin.title = `${item.name} (${item.w}×${item.d}mm)`;

      pin.innerHTML = `
        <div class="sketch-pin-tag" style="background:${item.color || '#3B82F6'};">
          <span style="font-weight:800; font-size:11px;">#${idx + 1}</span>
          <span style="font-size:11px; white-space:nowrap;">${item.name} (${item.w}×${item.d})</span>
        </div>
      `;

      pin.onclick = () => {
        highlightTableRow(item.id);
      };

      container.appendChild(pin);
    });
  }

  /**
   * 테이블 특정 행 하이라이트
   */
  function highlightTableRow(itemId) {
    document.querySelectorAll('.sketch-item-row').forEach(tr => tr.classList.remove('active-row'));
    const targetTr = document.getElementById(`tr-item-${itemId}`);
    if (targetTr) {
      targetTr.classList.add('active-row');
      targetTr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  /**
   * 인식된 가구 품목 테이블 렌더링
   */
  function renderItemsTable() {
    const tbody = document.getElementById('sketch-items-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (currentSketch.items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding:24px; color:var(--text-tertiary);">
            사진을 업로드하거나 [+ 품목 추가] 버튼을 눌러주세요.
          </td>
        </tr>
      `;
      return;
    }

    currentSketch.items.forEach((item, idx) => {
      const tr = document.createElement('tr');
      tr.className = 'sketch-item-row';
      tr.id = `tr-item-${item.id}`;

      // 카테고리 뱃지
      let catBadge = `<span class="badge" style="background:#F1F5F9; color:#475569;">기타</span>`;
      if (item.category === 'sink') catBadge = `<span class="badge" style="background:#FEE2E2; color:#991B1B;">🍽️ 씽크대</span>`;
      else if (item.category === 'tall') catBadge = `<span class="badge" style="background:#DCFCE7; color:#166534;">🧊 냉장고/키큰</span>`;
      else if (item.category === 'bathroom') catBadge = `<span class="badge" style="background:#E0F2FE; color:#075985;">🚿 욕실/화장실</span>`;
      else if (item.category === 'partition') catBadge = `<span class="badge" style="background:#FEF3C7; color:#92400E;">🚪 자바라/가벽</span>`;
      else if (item.category === 'wardrobe') catBadge = `<span class="badge" style="background:#E0E7FF; color:#3730A3;">👔 붙박이장</span>`;
      else if (item.category === 'shoe_cabinet') catBadge = `<span class="badge" style="background:#FEF9C3; color:#854D0E;">👞 신발장</span>`;

      tr.innerHTML = `
        <td style="text-align:center; font-weight:700; color:var(--text-secondary); width:40px;">${idx + 1}</td>
        <td style="width:110px;">${catBadge}</td>
        <td>
          <input type="text" class="form-control form-control-sm item-name-input" value="${item.name}" style="font-size:12px; font-weight:600;">
        </td>
        <td style="width:90px;">
          <div style="display:flex; align-items:center; gap:2px;">
            <input type="number" class="form-control form-control-sm item-w-input" value="${item.w}" step="10" style="font-size:12px; font-weight:700; text-align:right;">
            <span style="font-size:11px; color:var(--text-tertiary);">mm</span>
          </div>
        </td>
        <td style="width:90px;">
          <div style="display:flex; align-items:center; gap:2px;">
            <input type="number" class="form-control form-control-sm item-d-input" value="${item.d}" step="10" style="font-size:12px; text-align:right;">
            <span style="font-size:11px; color:var(--text-tertiary);">mm</span>
          </div>
        </td>
        <td style="width:90px;">
          <div style="display:flex; align-items:center; gap:2px;">
            <input type="number" class="form-control form-control-sm item-h-input" value="${item.h || 860}" step="10" style="font-size:12px; text-align:right;">
            <span style="font-size:11px; color:var(--text-tertiary);">mm</span>
          </div>
        </td>
        <td>
          <input type="text" class="form-control form-control-sm item-notes-input" value="${item.notes || ''}" placeholder="메모 및 특이사항" style="font-size:11.5px; color:var(--text-secondary);">
        </td>
        <td style="text-align:center; width:50px;">
          <button type="button" class="btn-outline btn-sm btn-del-row" style="padding:2px 6px; color:#EF4444; border-color:#FCA5A5;" title="품목 삭제">🗑️</button>
        </td>
      `;

      // 인라인 입력 바인딩
      const inpName = tr.querySelector('.item-name-input');
      const inpW = tr.querySelector('.item-w-input');
      const inpD = tr.querySelector('.item-d-input');
      const inpH = tr.querySelector('.item-h-input');
      const inpNotes = tr.querySelector('.item-notes-input');
      const btnDel = tr.querySelector('.btn-del-row');

      inpName.onchange = (e) => { item.name = e.target.value; renderOverlayPins(); };
      inpW.onchange = (e) => { item.w = parseInt(e.target.value) || 0; renderOverlayPins(); };
      inpD.onchange = (e) => { item.d = parseInt(e.target.value) || 0; renderOverlayPins(); };
      inpH.onchange = (e) => { item.h = parseInt(e.target.value) || 0; };
      inpNotes.onchange = (e) => { item.notes = e.target.value; };

      btnDel.onclick = () => {
        currentSketch.items.splice(idx, 1);
        renderItemsTable();
        renderOverlayPins();
      };

      tbody.appendChild(tr);
    });
  }

  // =========================================================================
  // 핵심 연동 액션 (2D 드로잉, 3D 스튜디오, 공장 산출식)
  // =========================================================================

  /**
   * 0. 스케치 데이터를 state.items 및 통합 스펙으로 동기화
   */
  function syncSketchToStateItems(combineTallIntoKitchen = false) {
    if (!window.state) return false;
    window.state.items = [];

    const tallItem = currentSketch.items.find(i => i.category === 'tall');
    const sinkItem = currentSketch.items.find(i => i.category === 'sink');

    currentSketch.items.forEach((it, idx) => {
      const cat = it.category;
      let orderCat = 'storage';

      if (cat === 'sink') orderCat = 'sink';
      else if (cat === 'tall') orderCat = 'tall_cabinet';
      else if (cat === 'wardrobe') orderCat = 'wardrobe';
      else if (cat === 'shoe_cabinet') orderCat = 'shoe_cabinet';
      else if (cat === 'bathroom') orderCat = 'bathroom';
      else if (cat === 'partition') orderCat = 'partition';

      let w = Math.max(400, it.w || 1700);
      const d = Math.max(300, it.d || 600);
      const h = it.h || 860;
      const ceilH = currentSketch.room.ceilingHeight || 2460;

      let tallCabinet = 'none';
      let tallCabinetWidth = w;
      let tallCabinetType = 'appliance';
      let counterW = w;

      // 2D 평면/입면 통합 도면 생성 시 냉장고장 + 씽크대를 한 도면에 나란히 결합
      if (combineTallIntoKitchen && orderCat === 'sink' && tallItem) {
        tallCabinet = 'left';
        tallCabinetWidth = Math.max(400, tallItem.w || 1965);
        tallCabinetType = 'fridge';
        counterW = w;
        w = tallCabinetWidth + counterW;
      }

      const sinkBay = Math.round(counterW * 0.50);
      const prepBay = Math.round(counterW * 0.22);
      const cookBay = Math.max(300, counterW - sinkBay - prepBay);

      window.state.items.push({
        id: 'item_sk_' + idx + '_' + Date.now(),
        name: it.name,
        category: orderCat,
        spec: {
          category: orderCat,
          layoutType: 'straight',
          sideLength: 1800,
          wingHasUpper: false,
          totalWidth: w,
          ceilingHeight: ceilH,
          lowerHeight: (orderCat === 'sink') ? h : 860,
          lowerDepth: d,
          sinkBayWidth: sinkBay,
          prepBayWidth: prepBay,
          cooktopBayWidth: cookBay,
          tallCabinet,
          tallCabinetWidth,
          tallCabinetType,
          wardrobeDepth: d,
          islandDepth: d,
          upperHeight: 700,
          upperDepth: 350,
          midwayHeight: 650,
          hasUpperCabinets: (orderCat === 'sink'),
          doorColor: '#fcfcfc',
          doorStyle: 'flat',
          countertopType: 'white_marble',
          countertopLabel: '',
          handleType: 'j_channel',
          handleColor: 'matte_black',
          wallDesign: 'warm_greige',
          tileDesign: 'white_subway',
          floorDesign: 'natural_oak',
          underlightTemp: 'warm',
          hoodType: 'hidden',
          cooktopType: 'black_ind',
          faucetType: 'gooseneck',
          sinkFaucetCombo: 'square_gooseneck',
          hardwareCombo: 'damper_3ball',
          showDimensions: true
        }
      });
    });

    // 주방 씽크대 항목을 기본 활성 항목으로 선택 (2D 평면·입면도 표시용)
    const sinkIdx = window.state.items.findIndex(i => i.category === 'sink');
    window.state.activeItemIndex = sinkIdx >= 0 ? sinkIdx : 0;
    if (window.state.items[window.state.activeItemIndex]) {
      window.state.spec = window.state.items[window.state.activeItemIndex].spec;
    }

    if (typeof window.renderOrderItemsBar === 'function') window.renderOrderItemsBar();
    if (typeof window.syncFormInputsFromSpec === 'function') window.syncFormInputsFromSpec();
    if (typeof window.calculateQuote === 'function') window.calculateQuote();
    return true;
  }

  /**
   * 1. [2D 평면·입면 통합 도면 생성] (PLAN + ELEV)
   */
  function applyTo2DPlanAndElevation() {
    if (!currentSketch.items || currentSketch.items.length === 0) {
      alert('도면으로 변환할 가구 품목이 없습니다.');
      return;
    }

    if (!syncSketchToStateItems(true)) {
      alert('도면 상태 시스템을 찾을 수 없습니다.');
      return;
    }

    if (typeof window.switchView === 'function') {
      window.switchView('studio');
      setTimeout(() => {
        const btn2d = document.querySelector('[data-viewmode="2d"]');
        if (btn2d) btn2d.click();

        if (window.showToast) {
          window.showToast('📐 현장 스케치 치수 기반 KS 2D 평면도 + 입면도 통합 도면이 생성되었습니다!');
        }
      }, 150);
    }
  }

  /**
   * 1-B. [자유 드로잉(CAD) 탭으로 보내기]
   */
  function applyToManualCadDrawing() {
    if (!currentSketch.items || currentSketch.items.length === 0) {
      alert('도면으로 변환할 가구 품목이 없습니다.');
      return;
    }

    if (typeof window.switchView !== 'function') {
      alert('도면 뷰 전환 시스템을 찾을 수 없습니다.');
      return;
    }

    window.switchView('drawing');

    setTimeout(() => {
      const container = document.getElementById('drawing-cad-container');
      if (!container) return;

      if (!window.drawingEngine && typeof window.DrawingCadEngine !== 'undefined') {
        window.drawingEngine = new window.DrawingCadEngine(container);
      }

      const de = window.drawingEngine;
      if (!de) return;

      de.roomW = currentSketch.room.width || 5000;
      de.roomD = currentSketch.room.depth || 4600;
      de.items = [];
      de.customWalls = [];

      const startX = -de.roomW / 2 + 100;
      const startY = -de.roomD / 2 + 100;
      let curX = startX;

      currentSketch.items.forEach(it => {
        let type = 'prep_base';
        let cat = 'sink';
        let col = '#F8FAFC';

        if (it.category === 'sink') { type = 'sink_base'; cat = 'sink'; col = '#FEE2E2'; }
        else if (it.category === 'tall') { type = 'tall_pantry'; cat = 'sink'; col = '#DCFCE7'; }
        else if (it.category === 'bathroom') { type = 'storage_unit'; cat = 'room'; col = '#E0F2FE'; }
        else if (it.category === 'partition') { type = 'storage_unit'; cat = 'partition'; col = '#FEF3C7'; }
        else if (it.category === 'wardrobe') { type = 'wardrobe'; cat = 'wardrobe'; col = '#E0E7FF'; }
        else if (it.category === 'shoe_cabinet') { type = 'shoe_rack'; cat = 'shoe_cabinet'; col = '#FEF9C3'; }

        de.addItem({
          type,
          name: it.name,
          category: cat,
          w: it.w,
          d: it.d,
          x: curX + it.w / 2,
          y: startY + it.d / 2,
          rot: 0,
          color: col
        });

        curX += it.w + 120;
      });

      de.fitToScreen();
      de.render();

      if (window.showToast) {
        window.showToast(`✏️ 현장 스케치의 ${currentSketch.items.length}개 품목이 자유 드로잉 탭에 배치되었습니다.`);
      }
    }, 150);
  }

  /**
   * 2. [3D 스튜디오 모델로 생성 (집안 전체 3D)]
   */
  function applyTo3DStudio() {
    if (!currentSketch.items || currentSketch.items.length === 0) {
      alert('3D로 변환할 가구 품목이 없습니다.');
      return;
    }

    if (!syncSketchToStateItems(false)) {
      alert('3D 스튜디오 상태를 찾을 수 없습니다.');
      return;
    }

    // 3D 뷰로 전환
    if (typeof window.switchView === 'function') {
      window.switchView('studio');
      setTimeout(() => {
        const fullHouseBtn = document.getElementById('btn-viewmode-fullhouse');
        if (fullHouseBtn) fullHouseBtn.click();

        if (window.showToast) {
          window.showToast(`🎉 현장 스케치의 ${currentSketch.items.length}개 가구가 3D 시뮬레이션으로 즉시 모델링되었습니다!`);
        }
      }, 150);
    }
  }

  /**
   * 3. [공장 가구 산출식 & 원장 네스팅 전송]
   */
  function applyToFactoryFormula() {
    if (!currentSketch.items || currentSketch.items.length === 0) {
      alert('산출식으로 변환할 가구 품목이 없습니다.');
      return;
    }

    let sinkW = 0;
    let tallW = 0;
    let closetW = 0;
    let shoeW = 0;

    currentSketch.items.forEach(it => {
      if (it.category === 'sink') sinkW += it.w;
      else if (it.category === 'tall') tallW += it.w;
      else if (it.category === 'wardrobe') closetW += it.w;
      else if (it.category === 'shoe_cabinet') shoeW += it.w;
    });

    // 기본값 폴백 (스케치에 싱크대가 있으면 싱크대 세팅)
    const formulaPayload = {
      sinkShape: 'I',
      sinkMainW: sinkW || 1700,
      sinkSubW: 0,
      sinkSub2W: 0,
      hasUpper: true,
      sinkEpCount: 4,
      moldingCount: 2,
      plinthCount: 1,
      tallW: tallW || 1965,
      tallEpCount: 2,
      closetW: closetW || 0,
      closetInstallCostPerJa: 20000,
      closetIsSliding: false,
      closetSlidingExtraPerJa: 20000,
      shoeW: shoeW || 0,
      hasCountertop: true,
      countertopPricePerM: 220000,
      doorPricePerPiece: 35000,
      rawBoardPrice: 50000,
      doorPurchasePrice: 20000
    };

    if (typeof window.switchView === 'function') {
      window.switchView('formula');
      setTimeout(() => {
        const applyBtn = document.querySelector('[data-formula-preset]');
        if (typeof window.applyFormulaPreset === 'function') {
          window.applyFormulaPreset(formulaPayload);
        }
        if (window.showToast) {
          window.showToast('🏭 현장 스케치 치수가 공장 가구 산출식 및 2220×2440 원장 네스팅 엔진에 반영되었습니다!');
        }
      }, 150);
    }
  }

  /**
   * 실측 리포트 텍스트 복사
   */
  function copySketchReport() {
    let report = `[피앙세가구 현장 수기 실측 메모 분석 리포트]\n`;
    report += `파일명: ${currentSketch.imageName}\n`;
    report += `공간 규격: 가로 ${currentSketch.room.width}mm × 세로 ${currentSketch.room.depth}mm (천장고 H${currentSketch.room.ceilingHeight}mm)\n`;
    report += `───────────────────────────────────\n`;
    report += `실측 품목 상세 (${currentSketch.items.length}개):\n`;
    currentSketch.items.forEach((it, idx) => {
      report += `${idx + 1}. [${it.name}] 가로 ${it.w}mm × 깊이 ${it.d}mm × 높이 ${it.h || 860}mm (${it.notes || '-'})\n`;
    });
    report += `───────────────────────────────────\n`;
    report += `생성일시: ${new Date().toLocaleString('ko-KR')}\n`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(report).then(() => {
        if (window.showToast) window.showToast('📋 실측 분석 리포트가 클립보드에 복사되었습니다!');
      });
    } else {
      prompt('실측 분석 리포트를 복사하세요 (Ctrl+C):', report);
    }
  }

  /**
   * HTML 템플릿 주입 (view-sketch 내부)
   */
  function setupSketchDOM() {
    const container = document.getElementById('view-sketch');
    if (!container || container.dataset.inited === 'true') return;

    container.innerHTML = `
      <!-- 1. 심플 상단 바 -->
      <div class="card" style="margin-bottom:14px; padding:14px 16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:18px;">📷</span>
            <h2 style="font-size:15px; font-weight:800; color:var(--brand-dark); margin:0;">사진 도면 변환</h2>
            <span id="sketch-status-badge" style="font-size:11.5px; font-weight:600; color:var(--text-secondary); margin-left:6px;"></span>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <button type="button" class="btn-primary btn-sm" onclick="document.getElementById('sketch-file-input').click()" style="font-weight:700;">
              📁 사진 업로드 / 촬영
            </button>
            <button type="button" class="btn-outline btn-sm" id="btn-toggle-ai-config" style="font-weight:600;">
              🔑 AI 키 설정
            </button>
            <button type="button" class="btn-outline btn-sm" id="btn-sketch-reset-all" style="color:#EF4444; border-color:#FCA5A5;">
              초기화
            </button>
          </div>
        </div>

        <!-- AI 비전 API 키 설정 패널 (접이식) -->
        <div id="sketch-ai-config-panel" style="display:none; margin-top:12px; padding:12px; background:#FFFBEB; border:1px solid #FDE68A; border-radius:8px;">
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <select id="sketch-ai-provider" class="form-control" style="width:140px; font-size:12px;">
              <option value="gemini">Gemini Vision</option>
              <option value="openai">OpenAI GPT-4o</option>
            </select>
            <input type="password" id="sketch-ai-apikey" class="form-control" placeholder="API 키 입력 (AIzaSy... 또는 sk-...)" style="flex:1; min-width:200px; font-size:12px;">
            <button type="button" class="btn-primary btn-sm" id="btn-save-ai-config" style="font-weight:700;">
              저장 & 판독
            </button>
          </div>
        </div>

        <input type="file" id="sketch-file-input" accept="image/*" style="display:none;">
      </div>

      <!-- 2. 본문 2열 레이아웃 -->
      <div style="display:grid; grid-template-columns:minmax(320px, 1fr) minmax(0, 1.35fr); gap:14px; align-items:start;" id="sketch-workspace-grid">
        
        <!-- 좌측: 현장 스케치 원본 -->
        <div class="card" style="display:flex; flex-direction:column; min-height:500px; min-width:0;">
          <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; padding-bottom:10px; border-bottom:1px solid var(--border-color);">
            <div class="card-title" style="font-size:13.5px;">원본 사진</div>
            <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">
              <button type="button" class="btn-primary btn-sm" id="btn-sketch-ai-analyze" style="padding:3px 9px; font-size:11.5px; font-weight:700;">AI 판독</button>
              <span id="sketch-zoom-indicator" style="font-size:11px; color:var(--text-secondary); margin:0 4px;">100%</span>
              <button type="button" class="btn-outline btn-sm" id="btn-sketch-zoom-in" style="padding:2px 7px;" title="확대">+</button>
              <button type="button" class="btn-outline btn-sm" id="btn-sketch-zoom-out" style="padding:2px 7px;" title="축소">-</button>
              <button type="button" class="btn-outline btn-sm" id="btn-sketch-rotate" style="padding:2px 7px;" title="회전">↻</button>
              <button type="button" class="btn-outline btn-sm" id="btn-sketch-reset-view" style="padding:2px 7px;" title="원래 크기">1:1</button>
            </div>
          </div>

          <!-- 이미지 스테이지 (드래그&드롭 + Ctrl+V 지원) -->
          <div class="sketch-image-stage" id="sketch-dropzone">
            <div id="sketch-empty-notice" style="display:none; flex-direction:column; align-items:center; justify-content:center; height:100%; color:var(--text-tertiary); cursor:pointer;">
              <span style="font-size:32px; margin-bottom:6px;">📷</span>
              <span style="font-size:12.5px; font-weight:600;">사진 클릭 업로드 · 드래그 · Ctrl+V</span>
            </div>
            <div id="sketch-img-wrapper" style="position:relative; display:inline-block; width:100%; max-width:100%;">
              <img id="sketch-preview-img" src="" alt="현장 스케치 사진" style="display:block; width:100%; max-width:100%; height:auto; border-radius:6px; transition:transform 0.15s ease-out; transform-origin:center center;">
              <div id="sketch-overlay-container" style="position:absolute; top:0; left:0; width:100%; height:100%; pointer-events:auto;"></div>
            </div>
          </div>
        </div>

        <!-- 우측: 인식 치수 & 도면 변환 -->
        <div style="display:flex; flex-direction:column; gap:14px; min-width:0;">
          
          <!-- 공간 규격 -->
          <div class="card" style="padding:12px 14px;">
            <div style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:8px;">
              <div style="min-width:0;">
                <label class="form-label" style="font-size:11px;">전체 가로 (mm)</label>
                <input type="number" id="sketch-room-w" class="form-control" value="4500" step="50" style="width:100%; min-width:0; font-size:12px; font-weight:700;">
              </div>
              <div style="min-width:0;">
                <label class="form-label" style="font-size:11px;">전체 세로 (mm)</label>
                <input type="number" id="sketch-room-d" class="form-control" value="3600" step="50" style="width:100%; min-width:0; font-size:12px; font-weight:700;">
              </div>
              <div style="min-width:0;">
                <label class="form-label" style="font-size:11px;">천장고 H (mm)</label>
                <input type="number" id="sketch-room-h" class="form-control" value="2350" step="10" style="width:100%; min-width:0; font-size:12px; font-weight:700; color:var(--brand);">
              </div>
            </div>
          </div>

          <!-- 판독된 가구 품목 테이블 -->
          <div class="card" style="flex:1; display:flex; flex-direction:column;">
            <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; padding-bottom:10px;">
              <div class="card-title" style="font-size:13.5px;">인식 품목</div>
              <button type="button" class="btn-outline btn-sm" id="btn-sketch-add-item" style="font-size:11.5px; padding:3px 9px;">
                + 품목 추가
              </button>
            </div>

            <div style="flex:1; overflow-x:auto;">
              <table class="admin-table" style="font-size:12px; width:100%;">
                <thead>
                  <tr>
                    <th style="width:34px; text-align:center;">#</th>
                    <th style="width:100px;">구분</th>
                    <th>품목명</th>
                    <th style="width:85px; text-align:right;">가로(W)</th>
                    <th style="width:85px; text-align:right;">깊이(D)</th>
                    <th style="width:85px; text-align:right;">높이(H)</th>
                    <th>메모</th>
                    <th style="width:42px; text-align:center;">삭제</th>
                  </tr>
                </thead>
                <tbody id="sketch-items-tbody"></tbody>
              </table>
            </div>

            <!-- 하단 변환 버튼 -->
            <div style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border-color); display:grid; grid-template-columns:repeat(3, 1fr); gap:8px;">
              <button type="button" class="btn-primary" id="btn-sketch-apply-2d" style="padding:11px 8px; font-size:13px; font-weight:800;">
                📐 2D 평면·입면도
              </button>
              <button type="button" class="btn-primary" id="btn-sketch-apply-3d" style="background:#2563EB; border-color:#1D4ED8; padding:11px 8px; font-size:13px; font-weight:800;">
                🏠 3D 모델링
              </button>
              <button type="button" class="btn-primary" id="btn-sketch-apply-formula" style="background:#0F172A; border-color:#020617; padding:11px 8px; font-size:13px; font-weight:800;">
                📊 공장 산출식
              </button>
            </div>
          </div>

        </div>
      </div>
    `;

    // 커스텀 스타일 주입
    injectSketchStyles();

    container.dataset.inited = 'true';
  }

  /**
   * 스케치 탭 전용 CSS 스타일
   */
  function injectSketchStyles() {
    if (document.getElementById('sketch-converter-styles')) return;
    const style = document.createElement('style');
    style.id = 'sketch-converter-styles';
    style.textContent = `
      .sketch-upload-dropzone {
        border: 2px dashed var(--brand);
        background: #FFFDF9;
        border-radius: 10px;
        padding: 16px 20px;
        cursor: pointer;
        transition: all 0.2s ease;
      }
      .sketch-upload-dropzone:hover, .sketch-upload-dropzone.drag-over {
        background: var(--brand-soft);
        border-color: var(--brand-dark);
      }
      .sketch-image-stage {
        flex: 1;
        background: #F8FAFC;
        border-radius: 8px;
        border: 1px solid var(--border-color);
        overflow: auto;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        min-height: 440px;
        position: relative;
      }
      .sketch-detect-box {
        position: absolute;
        border: 2px solid #2563EB;
        background: rgba(37, 99, 235, 0.12);
        border-radius: 4px;
        cursor: pointer;
        transition: all 0.2s ease;
      }
      .sketch-detect-box:hover {
        border-color: #DC2626;
        background: rgba(220, 38, 38, 0.2);
        box-shadow: 0 0 10px rgba(220, 38, 38, 0.5);
        z-index: 10;
      }
      .sketch-pin-tag {
        position: absolute;
        top: -10px;
        left: -6px;
        color: #1E293B;
        padding: 2px 7px;
        border-radius: 12px;
        box-shadow: 0 2px 6px rgba(0,0,0,0.25);
        display: flex;
        align-items: center;
        gap: 4px;
        border: 1px solid rgba(0,0,0,0.15);
      }
      .sketch-item-row.active-row {
        background: #FEF3C7 !important;
        outline: 2px solid #F59E0B;
      }
      @media (max-width: 900px) {
        #sketch-workspace-grid {
          grid-template-columns: 1fr !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  // 전역 내보내기
  window.initSketchConverter = initSketchConverter;
  window.SKETCH_PRESETS = SKETCH_PRESETS;
})();
