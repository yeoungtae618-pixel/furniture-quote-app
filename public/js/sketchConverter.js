/**
 * sketchConverter.js - 현장 수기 스케치 & 실측 사진 도면 변환 엔진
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

    // 이미 만들어진 화면은 그대로 둔다
    if (document.getElementById('sketch-items-list')) {
      checkAiConfigStatus();
      return;
    }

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
          if (window.showToast) window.showToast(`'${SKETCH_PRESETS[pKey].name}' 스케치를 불러왔습니다.`);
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
    // 화면에서만 돌리지 않고 사진 자체를 돌린다 → AI에도 돌린 사진이 간다
    if (btnRotate) btnRotate.onclick = async () => {
      if (!currentSketch.imageSrc) return;
      btnRotate.disabled = true;
      try {
        await rotateSketch90();
        rotationDeg = 0;
        updateImageView();
        renderOverlayPins();
        if (currentSketch.items.length) setReadBadge('사진을 돌렸어요. AI 판독을 다시 누르면 돌린 사진으로 읽어요.', '#2563EB');
      } catch (e) {
        alert(e.message);
      } finally {
        btnRotate.disabled = false;
      }
    };
    if (btnResetView) btnResetView.onclick = () => { zoomLevel = 1; rotationDeg = 0; updateImageView(); };

    // 6. 방 규격 변경 바인딩
    const roomW = document.getElementById('sketch-room-w');
    const roomD = document.getElementById('sketch-room-d');
    const roomH = document.getElementById('sketch-room-h');

    const roomEdited = key => {
      if (currentSketch.room.src && currentSketch.room.src[key]) currentSketch.room.src[key] = 'user';
      renderSourceSummary();
      drawPlans();
    };
    if (roomW) roomW.onchange = (e) => { currentSketch.room.width = parseInt(e.target.value) || 4000; roomEdited('width'); };
    if (roomD) roomD.onchange = (e) => { currentSketch.room.depth = parseInt(e.target.value) || 3000; roomEdited('depth'); };
    if (roomH) roomH.onchange = (e) => { currentSketch.room.ceilingHeight = parseInt(e.target.value) || 2400; roomEdited('ceilingHeight'); };

    // 7. 가구 추가 버튼
    const btnAddItem = document.getElementById('btn-sketch-add-item');
    if (btnAddItem) {
      btnAddItem.onclick = () => {
        const newItem = {
          id: 'sk_custom_' + Date.now(),
          name: '새 품목',
          layout: 'I',
          x: null,
          y: null,
          rot: 0,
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
        if (window.showToast) window.showToast('행 추가됨');
      };
    }

    // 8. 핵심 연동 버튼들 (2D 평면/입면도, 3D 스튜디오, 공장 산출식, 자유 드로잉)
    const btnApply2D = document.getElementById('btn-sketch-apply-2d');
    if (btnApply2D) btnApply2D.onclick = () => {
      if (!currentSketch.items.length || !syncSketchToStateItems()) return;
      window.switchView('studio');
      setTimeout(() => document.querySelector('[data-viewmode="2d"]').click(), 150);
    };
    const btnGenerate = document.getElementById('btn-sketch-generate');
    if (btnGenerate) btnGenerate.onclick = generateAll;
    const btnSaveOrder = document.getElementById('btn-sketch-save-order');
    if (btnSaveOrder) btnSaveOrder.onclick = () => {
      if (!currentSketch.items.length || !syncSketchToStateItems()) return;
      window.switchView('studio');
      document.getElementById('btn-open-submit').click();
    };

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
      currentSketch.merged = [];
      currentSketch.raw = null;
          currentSketch.imageSrc = '';
          currentSketch.imageName = '등록된 이미지 없음';
          renderSketchWorkspace();
          if (window.showToast) window.showToast('초기화했습니다.');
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
            if (window.showToast) window.showToast('AI 키를 저장했습니다.');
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
      localStorage.removeItem('fiance_ai_config');
    } catch (e) {}
    return null;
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
          statusBtn.innerHTML = `AI 비전 인식 연결됨 (${data.provider === 'openai' ? 'GPT-4o' : 'Gemini'}) · 설정`;
          statusBtn.style.borderColor = '#10B981';
          statusBtn.style.color = '#047857';
        } else {
          statusBtn.innerHTML = `AI 비전 키 설정 (손글씨·치수 자동 인식 활성화)`;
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
  // 사진과 인식 박스를 함께 시계 방향 90도
  async function rotateSketch90() {
    currentSketch.imageSrc = await rotateImage(currentSketch.imageSrc);
    currentSketch.items.forEach(it => {
      if (!it.box) return;
      const b = it.box;
      it.box = { x: Math.max(0, 100 - (b.y + b.h)), y: b.x, w: b.h, h: b.w };
    });
  }

  // 사진을 시계 방향 90도로 돌린 새 사진
  async function rotateImage(src) {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('사진을 돌리지 못했습니다.'));
      img.src = src;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalHeight;
    canvas.height = img.naturalWidth;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.92);
  }

  async function toBase64DataUrl(src) {
    if (!src) return null;
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('사진을 열지 못했습니다. JPG나 PNG로 올려주세요.'));
      img.src = src;
    });
    const scale = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  // 판독 진행 화면
  const READ_STEPS = ['사진 준비', '사진 전송', 'AI 판독', '도면 정리'];
  let readJob = null;

  function showReadBox(job) {
    let box = document.getElementById('sketch-read-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'sketch-read-box';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    box.innerHTML = `<div class="read-card">
      <div class="read-photo"><img alt="판독 중인 사진"><div class="read-scan"></div></div>
      <div class="read-head"><strong class="read-title">판독 중</strong><span class="read-time">0초</span></div>
      <div class="read-bar"><div></div></div>
      <ol class="read-steps">${READ_STEPS.map(t => `<li><i></i><span>${t}</span><em></em></li>`).join('')}</ol>
      <div class="read-msg"></div>
      <div class="read-actions"></div></div>`;
    box.querySelector('img').src = currentSketch.imageSrc;
    box.style.display = 'flex';
    job.box = box;
    job.started = Date.now();
    job.timer = setInterval(() => {
      box.querySelector('.read-time').textContent = Math.floor((Date.now() - job.started) / 1000) + '초';
    }, 500);
    readButtons(job, [['취소', () => cancelRead(job)]]);
  }

  function readButtons(job, list) {
    const wrap = job.box.querySelector('.read-actions');
    wrap.innerHTML = '';
    list.forEach(([label, fn], i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = (i === 0 && list.length > 1 ? 'btn-primary' : 'btn-outline') + ' btn-sm';
      btn.textContent = label;
      btn.onclick = fn;
      wrap.appendChild(btn);
    });
  }

  function readStep(job, index, note) {
    job.step = index;
    job.box.querySelectorAll('.read-steps li').forEach((li, i) => {
      li.className = i < index ? 'done' : (i === index ? 'now' : '');
      li.querySelector('em').textContent = i === index ? (note || '') : (i < index ? '완료' : '');
    });
    const bar = job.box.querySelector('.read-bar');
    bar.classList.toggle('waiting', index === 2);
    bar.firstElementChild.style.width = [10, 30, 60, 90, 100][index] + '%';
  }

  function closeRead(job) {
    clearInterval(job.timer);
    if (readJob !== job) return;
    readJob = null;
    job.box.style.display = 'none';
  }

  function cancelRead(job) {
    job.cancelled = true;
    if (job.xhr) job.xhr.abort();
    if (job.directAbort) job.directAbort();
    closeRead(job);
    setReadBadge('판독을 취소했습니다.', '#B45309');
  }

  function setReadBadge(text, color) {
    const badge = document.getElementById('sketch-status-badge');
    if (!badge) return;
    badge.textContent = text;
    badge.style.color = color;
  }

  function failRead(job, message, needKey) {
    clearInterval(job.timer);
    job.box.querySelector('.read-card').classList.add('failed');
    job.box.querySelector('.read-title').textContent = '판독 실패';
    const li = job.box.querySelectorAll('.read-steps li')[job.step];
    li.className = 'bad';
    li.querySelector('em').textContent = '실패';
    job.box.querySelector('.read-msg').textContent = message;
    setReadBadge('판독 실패', '#DC2626');
    const list = [['다시 시도', () => {
      closeRead(job);
      analyzeCurrentImageWithAI();
    }]];
    list.push(['닫기', () => closeRead(job)]);
    readButtons(job, list);
  }

  function sendSketch(job, payload) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      job.xhr = xhr;
      xhr.open('POST', '/api/sketch/analyze');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 200000;
      xhr.upload.onprogress = e => {
        if (e.lengthComputable && job.step === 1) readStep(job, 1, Math.round(e.loaded / e.total * 100) + '%');
      };
      xhr.upload.onload = () => readStep(job, 2, '읽는 중');
      xhr.onload = () => {
        if (xhr.status === 401) return reject(new Error('로그인이 풀렸습니다. 새로고침 후 다시 로그인해주세요.'));
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch (err) {
          reject(new Error(`서버 응답을 읽지 못했습니다. (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error('서버에 연결하지 못했습니다.'));
      xhr.ontimeout = () => reject(new Error('응답이 너무 오래 걸립니다.'));
      xhr.onabort = () => reject(new Error('취소됨'));
      xhr.send(JSON.stringify(payload));
    });
  }

  function extractJsonText(text) {
    const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    try { return JSON.parse(t); } catch (e) {}
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('AI 응답을 해석하지 못했습니다');
  }

  /**
   * 서버(Render) 지역이 Gemini 미지원일 때: 이 기기(한국)에서 Gemini를 직접 호출
   */
  /**
   * 구글에 '지금 쓸 수 있는 모델 목록'을 물어보고 가장 최신 모델부터 시도
   * (모델 이름을 코드에 고정하지 않아서 구글이 구버전을 없애도 계속 동작)
   */
  async function pickGeminiModels(keyQ) {
    const fallback = ['gemini-flash-latest', 'gemini-pro-latest'];
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${keyQ}`);
      if (!r.ok) return fallback;
      const j = await r.json();
      const names = (j.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => m.name.replace(/^models\//, ''))
        .filter(n => /^gemini-\d/.test(n) && /flash|pro/.test(n))
        .filter(n => !/lite|tts|audio|image|live|embedding|robotics|computer|thinking|exp|learnlm/i.test(n));
      const version = n => parseFloat((n.match(/^gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
      const isPreview = n => /preview/i.test(n) ? 1 : 0;
      // 최신 버전 우선 → 같은 버전이면 정식판 우선 → 빠른 flash 우선
      names.sort((a, b) => (version(b) - version(a)) || (isPreview(a) - isPreview(b)) || ((/flash/.test(b) ? 1 : 0) - (/flash/.test(a) ? 1 : 0)));
      return Array.from(new Set([...names.slice(0, 3), ...fallback]));
    } catch (e) {
      return fallback;
    }
  }

  async function analyzeDirectFromDevice(job, imageBase64) {
    const cfgRes = await fetch('/api/sketch/direct-config', { cache: 'no-store' });
    if (cfgRes.status === 401) throw new Error('로그인이 풀렸습니다. 새로고침 후 다시 로그인해주세요.');
    const cfg = await cfgRes.json();
    if (!cfg.success) return cfg;
    const m = String(imageBase64).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!m) throw new Error('이미지 형식 오류');
    const keyQ = encodeURIComponent(cfg.apiKey);
    const models = await pickGeminiModels(keyQ);
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [
        { text: cfg.prompt },
        { inlineData: { mimeType: m[1], data: m[2] } }
      ] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
    });
    let lastErr = null;
    for (const model of models) {
      if (job.cancelled) throw new Error('취소됨');
      try {
        const ctrl = new AbortController();
        job.directAbort = () => ctrl.abort();
        const timer = setTimeout(() => ctrl.abort(), 150000);
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${keyQ}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ctrl.signal
        }).finally(() => clearTimeout(timer));
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error?.message || `Gemini 오류 (${r.status})`);
        const parts = j.candidates?.[0]?.content?.parts || [];
        const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join('');
        if (!text) throw new Error('AI가 결과를 돌려주지 않았습니다');
        const normRes = await fetch('/api/sketch/normalize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parsed: extractJsonText(text) })
        });
        const norm = await normRes.json();
        norm.model = model;
        return norm;
      } catch (e) {
        if (e.name === 'AbortError') e = new Error(job.cancelled ? '취소됨' : '응답이 너무 오래 걸립니다.');
        if (!lastErr || !/not found/i.test(e.message)) lastErr = e;
      }
    }
    throw lastErr || new Error('기기 직접 판독 실패');
  }

  async function analyzeCurrentImageWithAI() {
    if (!currentSketch.imageSrc) {
      alert('먼저 분석할 스케치 사진을 업로드해주세요.');
      return;
    }
    if (readJob) cancelRead(readJob);
    const job = { step: 0, cancelled: false };
    readJob = job;
    showReadBox(job);
    readStep(job, 0);
    setReadBadge('판독 중', '#2563EB');
    const btn = document.getElementById('btn-sketch-ai-analyze');
    if (btn) {
      btn.disabled = true;
      btn.innerText = '판독 중';
    }

    try {
      const imageBase64 = await toBase64DataUrl(currentSketch.imageSrc);
      if (job.cancelled) return;
      readStep(job, 1, '0%');
      let data = await sendSketch(job, { imageBase64 });
      if (job.cancelled) return;
      // 서버 지역이 Gemini 미지원 → 이 기기에서 직접 판독
      if (data && !data.success && (data.locationBlocked || /location is not supported/i.test(data.message || ''))) {
        readStep(job, 2, '기기에서 직접 판독');
        data = await analyzeDirectFromDevice(job, imageBase64);
        if (job.cancelled) return;
      }
      if (!data.success || !data.analysis) {
        const message = data.message || '사진을 읽지 못했습니다.';
        failRead(job, message, data.needApiKey || /API key/i.test(message));
        return;
      }
      readStep(job, 3);
      currentSketch.room = data.analysis.room || currentSketch.room;
      currentSketch.items = data.analysis.items || [];
      currentSketch.merged = data.analysis.merged || [];
      currentSketch.raw = data.analysis.raw || null;
      // AI가 사진이 누워 있다고 하면 사진을 똑바로 돌려 둔다 (다음 판독도 똑바른 사진으로)
      const turns = (Number(data.analysis.photoRotation) || 0) / 90;
      if (turns && currentSketch.imageSrc) {
        try {
          for (let i = 0; i < turns; i++) await rotateSketch90();
          currentSketch.merged.push(`사진이 ${data.analysis.photoRotation}도 누워 있어서 똑바로 돌려 둠`);
        } catch (e) { /* 돌리기 실패해도 결과는 그대로 */ }
      }
      renderSketchWorkspace();
      hideResult();
      const count = currentSketch.items.length;
      const doubt = currentSketch.items.filter(i => i.uncertain).length;
      clearInterval(job.timer);
      if (!count) {
        failRead(job, '사진에서 가구를 찾지 못했습니다.');
        return;
      }
      readStep(job, 4);
      const probN = currentSketch.items.reduce((a, it) => a + checkItem(it).length, 0);
      const fixN = currentSketch.items.reduce((a, it) => a + (it.check && it.check.fixed ? it.check.fixed.length : 0), 0);
      const text = `품목 ${count}개` + (doubt ? `, 확인 필요 ${doubt}개` : '') + (probN ? `, 자동 점검 안 맞음 ${probN}곳` : ', 자동 점검 통과') + (fixN ? `, 자동 맞춤 ${fixN}칸` : '') + (data.model ? ` · AI: ${data.model}` : '');
      job.box.querySelector('.read-card').classList.add('finished');
      job.box.querySelector('.read-bar').classList.remove('waiting');
      job.box.querySelector('.read-bar').firstElementChild.style.width = '100%';
      job.box.querySelector('.read-title').textContent = '판독 완료';
      job.box.querySelector('.read-msg').textContent = text;
      setReadBadge('판독 완료: ' + text, '#059669');
      const list = document.getElementById('sketch-items-list');
      readButtons(job, [['결과 확인', () => {
        closeRead(job);
        list.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }], ['닫기', () => closeRead(job)]]);
    } catch (err) {
      if (!job.cancelled) failRead(job, err.message);
    } finally {
      if (btn && (!readJob || readJob === job)) {
        btn.disabled = false;
        btn.innerText = 'AI 판독';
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
      currentSketch.merged = [];
      currentSketch.raw = null;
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
        badge.innerText = `${currentSketch.imageName || '도면'} (${currentSketch.items.length}개 인식)`;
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
          <span style="font-size:11px; white-space:nowrap;">${esc(item.name)} (${item.w}×${item.d})</span>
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
  const CATEGORY_LABELS = {
    sink: '씽크대', tall: '냉장고장·키큰장', wardrobe: '붙박이장', shoe_cabinet: '신발장', island: '아일랜드',
    drawers: '서랍장', storage: '수납장', bathroom: '욕실 구역', partition: '자바라·가벽'
  };

  function esc(v) {
    return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
  }

  // 값 출처 표시: 사진에서 읽음 / AI가 짐작 / 사진에 없어 기본값 / 직접 입력
  const SEG_NAMES = { corner: '코너', sink: '개수대', cook: '가스대', drawer: '서랍', door: '수납', filler: '마감', open: '빈칸', dishwasher: '식세기', hood: '후드', micro: '전자레인지', spice: '양념장', ep: 'EP', unknown: '미확인' };
  const SEG_ALIAS = [
    [/후드/, 'hood'],
    [/코너|꺾/, 'corner'], [/개수|싱크|씽크|볼/, 'sink'], [/전자|오븐/, 'micro'], [/가스|가열|인덕션|쿡|화구|하이라이트/, 'cook'], [/양념/, 'spice'], [/서랍/, 'drawer'],
    [/EP|이피/i, 'ep'], [/마감|휠라|필러|filler/i, 'filler'], [/빈|오픈|open/i, 'open'], [/식세|식기/, 'dishwasher'], [/수납|도어|문|장/, 'door']
  ];
  const segText = segs => (segs || []).map(g => `${SEG_NAMES[g.t] || g.t}${g.under === 'drawer' ? '(밑 서랍)' : ''} ${g.w}`).join(', ');
  function parseSegText(text) {
    return String(text || '').split(/[,，\n]+/).map(part => {
      const w = parseInt(part.replace(/[^0-9]/g, ''), 10);
      if (!w) return null;
      const hit = SEG_ALIAS.find(([re]) => re.test(part.replace(/\(밑\s*서랍\)/, '')));
      const t = hit ? hit[1] : 'unknown';
      return { t, w, read: false, ...((t === 'cook' || t === 'micro') && /밑\s*서랍/.test(part) ? { under: 'drawer' } : {}) };
    }).filter(Boolean);
  }

  // 칸 치수표: 정면·꺾인 쪽, 하부·상부. 이 표 숫자대로 2D·3D를 그린다
  const LOWER_TYPES = { corner: '코너', sink: '개수대', cook: '가스대', drawer: '서랍', door: '수납(문)', micro: '전자레인지', spice: '양념장', dishwasher: '식세기', filler: '마감', ep: 'EP 마감판', open: '빈칸', unknown: '미확인 (확인 필요)' };
  const UPPER_TYPES = { door: '상부장(문)', hood: '후드', corner: '코너', filler: '마감', ep: 'EP 마감판', open: '빈칸(없음)', unknown: '미확인 (확인 필요)' };
  function segSections(item) {
    const out = [{ key: 'segments', title: '정면 하부장', dir: '왼쪽부터', target: item.w, types: LOWER_TYPES }];
    if (item.hasUpper !== false) out.push({ key: 'upperSegments', title: '정면 상부장', dir: '왼쪽부터', target: item.w, types: UPPER_TYPES });
    if (item.layout && item.layout !== 'I') {
      out.push({ key: 'wingSegments', title: '꺾인 쪽 하부장', dir: '코너부터 끝까지', target: item.sideLength, types: LOWER_TYPES });
      if (item.hasUpper !== false) out.push({ key: 'wingUpperSegments', title: '꺾인 쪽 상부장', dir: '코너부터 끝까지', target: item.sideLength, types: UPPER_TYPES });
    }
    return out;
  }
  // 자동 점검 (서버 checkSketchItem과 같은 규칙): 칸 합계 = 길이, 코너 방향, 후드는 가스 위, 높이 합 = 천장
  const SEG_LIST_NAMES = { segments: '정면 하부장', upperSegments: '정면 상부장', wingSegments: '꺾인 쪽 하부장', wingUpperSegments: '꺾인 쪽 상부장' };
  function checkItem(it) {
    const out = [];
    if (it.category !== 'sink') return out;
    const ssum = l => (l || []).reduce((a, g) => a + (Number(g.w) || 0), 0);
    const ranges = l => { let x = 0; return (l || []).map(g => { const r = { t: g.t, a: x, b: x + (Number(g.w) || 0) }; x = r.b; return r; }); };
    const bent = it.layout === 'L' || it.layout === 'R';
    const lists = [['segments', it.w], ['upperSegments', it.w]];
    if (it.layout && it.layout !== 'I') lists.push(['wingSegments', it.sideLength], ['wingUpperSegments', it.sideLength]);
    lists.forEach(([key, target]) => {
      const list = it[key] || [];
      if (!list.length || !target || (/pper/.test(key) && it.hasUpper === false)) return;
      const sum = ssum(list);
      if (Math.abs(sum - target) > 5) out.push(`${SEG_LIST_NAMES[key]} 칸 합계 ${sum.toLocaleString()} ≠ 길이 ${Number(target).toLocaleString()} (${sum > target ? '+' : ''}${(sum - target).toLocaleString()})`);
    });
    const segs = it.segments || [];
    if (bent && segs.length && segs[0].t !== 'corner' && segs[segs.length - 1].t !== 'corner') out.push(`ㄱ자인데 정면 하부장 끝에 코너 칸이 없음 (${it.layout === 'L' ? '왼쪽' : '오른쪽'} 끝)`);
    if (bent && segs.length && it.layout === 'L' && segs[segs.length - 1].t === 'corner' && segs[0].t !== 'corner') out.push('코너가 오른쪽 끝인데 형태가 ㄱ자(왼쪽)');
    if (bent && segs.length && it.layout === 'R' && segs[0].t === 'corner' && segs[segs.length - 1].t !== 'corner') out.push('코너가 왼쪽 끝인데 형태가 ㄱ자(오른쪽)');
    if ((it.layout || 'I') === 'I' && ((it.wingSegments || []).length || segs.some(g => g.t === 'corner'))) out.push('일자인데 코너 칸이 있음 (ㄱ자인지 확인)');
    const sides = [['segments', 'upperSegments', '정면'], ['wingSegments', 'wingUpperSegments', '꺾인 쪽']];
    const cookSide = sides.find(([lo]) => (it[lo] || []).some(g => g.t === 'cook'));
    const hoodSide = it.hasUpper === false ? null : sides.find(([, up]) => (it[up] || []).some(g => g.t === 'hood'));
    if (cookSide && hoodSide && cookSide !== hoodSide) out.push(`가스는 ${cookSide[2]}, 후드는 ${hoodSide[2]} 상부장에 있음`);
    else if (cookSide && hoodSide) {
      const c = ranges(it[cookSide[0]]).find(r => r.t === 'cook');
      const h = ranges(it[hoodSide[1]]).find(r => r.t === 'hood');
      if (c && h && (h.b <= c.a || h.a >= c.b)) out.push(`후드(${Math.round(h.a)}~${Math.round(h.b)})가 가스 칸(${Math.round(c.a)}~${Math.round(c.b)}) 위에 있지 않음`);
    }
    const allLower = [...segs, ...(it.wingSegments || [])];
    if (allLower.length && !allLower.some(g => g.t === 'sink')) out.push('개수대 칸이 없음 (싱크볼 칸을 골라 주세요)');
    if (allLower.length && !allLower.some(g => g.t === 'cook') && (it.cooktopType || hoodSide)) out.push('가스/후드가 있는데 가스 칸이 없음 (화구 칸을 골라 주세요)');
    const unk = ['segments', 'upperSegments', 'wingSegments', 'wingUpperSegments'].reduce((a, k) => a + (it[k] || []).filter(g => g.t === 'unknown').length, 0);
    if (unk) out.push(`종류를 모르는 칸 ${unk}개 (노란 칸, 종류를 골라 주세요)`);
    if (it.hasUpper !== false && it.moldH) {
      const hs = heightSum(it);
      if (!hs.ok) out.push(`높이 합 ${hs.sum.toLocaleString()} ≠ 천장 ${hs.ceil.toLocaleString()}`);
    }
    return out;
  }

  // 높이 합계: 하부 + 벽면 + 상부 + 몰딩 = 천장
  function heightSum(item) {
    const ceil = Number(item.ceilH) || Number(currentSketch && currentSketch.room && currentSketch.room.ceilingHeight) || 0;
    if (item.hasUpper === false) return { ceil, sum: Number(item.h) || 0, ok: true };
    const sum = (Number(item.h) || 0) + (Number(item.midH) || 650) + (Number(item.upperH) || 700) + (Number(item.moldH) || 0);
    return { ceil, sum, ok: !item.moldH || !ceil || Math.abs(sum - ceil) <= 5 };
  }
  function segTables(item, options, tag, num) {
    const hs = heightSum(item);
    const roomCeil = currentSketch && currentSketch.room ? currentSketch.room.ceilingHeight : '';
    const heights = `<div class="seg-sec seg-heights">
        <div class="seg-sec-head">높이·마감 <span>빈칸이면 기본값</span>
          ${item.hasUpper === false ? '' : `<b class="${hs.ok ? 'seg-ok' : 'seg-bad'}">하부 ${hs.sum ? `${(Number(item.h) || 0).toLocaleString()} + 벽면 ${(Number(item.midH) || 650).toLocaleString()} + 상부 ${(Number(item.upperH) || 700).toLocaleString()}${item.moldH ? ' + 몰딩 ' + Number(item.moldH).toLocaleString() : ''} = ${hs.sum.toLocaleString()}` : ''}${hs.ceil ? ` / 천장 ${hs.ceil.toLocaleString()}` : ''}</b>`}
        </div>
        <div class="seg-heights-grid">
          <label>천장 높이<input type="number" data-k="ceilH" class="form-control" value="${esc(item.ceilH || '')}" placeholder="${esc(roomCeil)}" step="10"></label>
          ${item.hasUpper === false ? '' : `${num('벽면 높이', 'midH', item.midH || 650, item)}${num('상부 높이', 'upperH', item.upperH || 700, item)}${num('상부 깊이', 'upperD', item.upperD || 350, item)}${num('몰딩 높이', 'moldH', item.moldH, item)}`}
          ${num('뒷선반 깊이', 'backShelf', item.backShelf, item)}
        </div>
      </div>`;
    // 판독 당시 숫자 대조 결과 (사진에 없는 숫자, 안 쓰인 숫자) — 표를 고친 칸은 빠짐
    const numProbs = item.check && item.check.problems ? item.check.problems.filter(p => p.kind === 'unused' || (p.kind === 'invented' && (item[p.key] || []).some(g => g.suspect && g.read))).map(p => p.msg) : [];
    const probs = checkItem(item).concat(numProbs);
    const fixedNotes = item.check && item.check.fixed ? item.check.fixed : [];
    const checkBox = `<div class="seg-check ${probs.length ? 'bad' : 'ok'}">
        <b>${probs.length ? `자동 점검: 맞지 않는 곳 ${probs.length}개` : '자동 점검: 칸 합계·코너·후드·높이 모두 맞음'}</b>${item.check && item.check.retried ? ' <span>(AI에 한 번 다시 물어봄)</span>' : ''}
        ${probs.length ? `<ul>${probs.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        ${fixedNotes.length ? `<div class="seg-fixed-note">프로그램이 자동으로 맞춘 칸 (빨간 칸, 사진과 비교해 주세요)<ul>${fixedNotes.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
      </div>`;
    return `<div class="seg-tables"><div class="seg-tables-title">칸 치수표 <span>여기 숫자대로 2D·3D가 그려져요. 틀린 칸은 바로 고치세요.</span></div>${checkBox}${heights}${segSections(item).map(sec => {
      const list = item[sec.key] || [];
      const sum = list.reduce((a, g) => a + (Number(g.w) || 0), 0);
      const target = Number(sec.target) || 0;
      const diff = sum - target;
      const status = !list.length ? '<b class="seg-empty">칸 없음 (자동으로 그림)</b>' : (Math.abs(diff) <= 5 ? `<b class="seg-ok">합계 ${sum.toLocaleString()} ${diff ? '≈' : '='} ${target.toLocaleString()}</b>` : `<b class="seg-bad">합계 ${sum.toLocaleString()} / 길이 ${target.toLocaleString()} (${diff > 0 ? '+' : ''}${diff.toLocaleString()})</b>`);
      return `<div class="seg-sec" data-sec="${sec.key}">
        <div class="seg-sec-head">${sec.title} <span>${sec.dir}</span>${tag(item, sec.key)} ${status}</div>
        ${list.map((g, i) => `<div class="seg-row${g.fixed || (g.suspect && g.read) ? ' seg-fixed' : ''}${g.t === 'unknown' || !sec.types[g.t] ? ' seg-unknown' : ''}" data-i="${i}" title="${g.fixed ? `자동 맞춤: 원래 ${g.fixed}` : (g.read ? '사진에서 읽음' : 'AI 짐작 또는 직접 입력')}">
          <span class="seg-no ${g.fixed ? 'fx' : (g.read ? 'rd' : 'gs')}">${i + 1}</span>
          <select data-f="t" class="form-control">${options(sec.types, sec.types[g.t] ? g.t : 'unknown')}</select>
          <input type="number" data-f="w" class="form-control" value="${esc(g.w)}" step="10" aria-label="폭">
          ${/pper/.test(sec.key) ? `<input type="number" data-f="h" class="form-control" value="${esc(g.h || '')}" placeholder="높이" step="10" title="이 칸만 높이가 다르면 (예: 후드 박스 180). 빈칸이면 상부 높이 그대로" aria-label="칸 높이">` : g.t === 'cook' || g.t === 'micro' ? `<label class="seg-under"><input type="checkbox" data-f="under"${g.under === 'drawer' ? ' checked' : ''}>밑 서랍</label>` : '<span></span>'}
          <button type="button" class="btn-outline btn-sm" data-a="up" title="앞으로">↑</button>
          <button type="button" class="btn-outline btn-sm" data-a="down" title="뒤로">↓</button>
          <button type="button" class="btn-outline btn-sm" data-a="del" title="삭제">✕</button>
        </div>`).join('')}
        <button type="button" class="btn-outline btn-sm seg-add" data-a="add">+ 칸 추가${list.length && target > sum ? ` (남은 ${(target - sum).toLocaleString()})` : ''}</button>
      </div>`;
    }).join('')}</div>`;
  }
  function bindSegTables(row, item, after) {
    row.querySelectorAll('.seg-sec').forEach(secEl => {
      const key = secEl.dataset.sec;
      const isUpper = /pper/.test(key);
      const touch = () => {
        item.src = item.src || {};
        item.src[key] = 'user';
        after();
      };
      secEl.querySelectorAll('.seg-row').forEach(r => {
        const i = Number(r.dataset.i);
        const list = item[key];
        r.querySelectorAll('[data-f]').forEach(el => {
          el.onchange = () => {
            const g = list[i];
            if (el.dataset.f === 't') { g.t = el.value; if (g.t !== 'cook' && g.t !== 'micro') delete g.under; }
            else if (el.dataset.f === 'w') g.w = Math.max(0, parseInt(el.value, 10) || 0);
            else if (el.dataset.f === 'h') { const h = parseInt(el.value, 10); if (h > 0) g.h = h; else delete g.h; }
            else if (el.dataset.f === 'under') { if (el.checked) g.under = 'drawer'; else delete g.under; }
            g.read = false;
            delete g.fixed;
            delete g.suspect;
            touch();
          };
        });
        r.querySelectorAll('[data-a]').forEach(b => {
          b.onclick = () => {
            const a = b.dataset.a;
            if (a === 'del') list.splice(i, 1);
            else if (a === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
            else if (a === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
            else return;
            touch();
          };
        });
      });
      const add = secEl.querySelector('.seg-add');
      if (add) add.onclick = () => {
        const list = item[key] = item[key] || [];
        const sec = segSections(item).find(x => x.key === key);
        const sum = list.reduce((a, g) => a + (Number(g.w) || 0), 0);
        const rest = Math.max(0, (Number(sec && sec.target) || 0) - sum);
        list.push({ t: 'unknown', w: rest > 0 ? rest : 600, read: false });
        touch();
      };
    });
  }

  const SRC_LABELS = { read: '사진', guess: 'AI 짐작', none: '기본값', user: '직접 입력' };
  const FIELD_LABELS = {
    w: '가로', d: '깊이', h: '높이', x: '방 안 위치(왼쪽에서)', y: '방 안 위치(위에서)', rot: '등 대는 벽',
    sideLength: '꺾인 길이', hasUpper: '상부장 유무', upperH: '상부장 높이', upperD: '상부장 깊이', midH: '상판~상부장 벽 높이',
    segments: '칸 나누기', upperSegments: '상부장 칸 나누기', wingSegments: '꺾인 쪽 칸 나누기', wingUpperSegments: '꺾인 쪽 상부장 칸', moldH: '몰딩 높이', backShelf: '뒷선반 깊이', hoodType: '후드 종류', sinkPos: '개수대 위치', sinkW: '개수대 폭', cookPos: '가열대 위치', cookW: '가열대 폭', cooktopType: '가스/인덕션 종류',
    layout: 'ㄱ자 방향', width: '방 가로', depth: '방 세로', ceilingHeight: '천장 높이'
  };

  // 도면 만들 때 프로그램이 대신 정하는 것 (사진 값이 없을 때)
  function programAssumptions(item) {
    if (item.category !== 'sink') return [];
    const out = [];
    const missing = v => v === null || v === undefined || v === '';
    const segs = item.segments || [];
    if (segs.length) {
      const sum = segs.reduce((a, g) => a + g.w, 0);
      if (Math.abs(sum - item.w) > item.w * 0.1) out.push(`칸 합계 ${sum}mm가 가로 ${item.w}mm와 많이 달라서 칸 나누기를 쓰지 않고 3칸으로 자동 분할`);
      else if (Math.abs(sum - item.w) > 5) out.push(`칸 합계 ${sum}mm를 가로 ${item.w}mm에 맞춰 비율로 늘이거나 줄여서 그림`);
      const wing = item.layout !== 'I' ? (item.wingSegments || []) : [];
      if (item.layout !== 'I' && !wing.length) out.push('꺾인 쪽 칸 나누기가 없어 꺾인 쪽은 문짝만 그림');
      if (wing.length && item.sideLength && Math.abs(wing.reduce((a, g) => a + g.w, 0) - item.sideLength) > item.sideLength * 0.1) out.push('꺾인 쪽 칸 합계가 꺾인 길이와 많이 달라서 꺾인 쪽 칸 나누기를 쓰지 않음');
      if (!segs.concat(wing).some(g => g.t === 'cook')) out.push('칸 나누기에 가스대가 없어 가스대를 그리지 않음');
      if (!segs.concat(wing).some(g => g.t === 'sink')) out.push('칸 나누기에 개수대가 없어 개수대를 그리지 않음');
      if (!item.cooktopType) out.push('가열대 종류를 모르면 "3구 인덕션"으로 표시');
      upperNotes(item, out);
      return out;
    }
    if (missing(item.sinkW) || missing(item.cookW)) out.push('칸 폭을 가로의 개수대 37% · 가열대 33% · 나머지 조리대로 자동 분할');
    if (missing(item.cookPos)) out.push('가열대를 오른쪽 끝에 배치');
    else out.push('칸 나누기가 없어 개수대·가열대 위치로 순서만 맞추고, 남는 폭은 조리대 한 칸으로 그림');
    if (!item.cooktopType) out.push('가열대 종류를 모르면 "3구 인덕션"으로 표시');
    upperNotes(item, out);
    return out;
  }

  function upperNotes(item, out) {
    if (item.hasUpper === false) return;
    const ups = item.upperSegments || [];
    if (!ups.length) out.push('상부장 칸 나누기가 없어 하부장 칸에 맞춰 상부장을 그림 (후드는 가스대 위)');
    else {
      const sum = ups.reduce((a, g) => a + g.w, 0);
      if (Math.abs(sum - item.w) > item.w * 0.1) out.push(`상부장 칸 합계 ${sum}mm가 가로 ${item.w}mm와 많이 달라서 상부장 칸 나누기를 쓰지 않음`);
      if (!ups.concat(item.wingUpperSegments || []).some(g => g.t === 'hood')) out.push('상부장 칸 나누기에 후드가 없어 후드를 그리지 않음');
    }
  }

  function renderSourceSummary() {
    const box = document.getElementById('sketch-source-summary');
    if (!box) return;
    const roomSrc = currentSketch.room.src || {};
    const groups = { none: [], guess: [] };
    Object.keys(roomSrc).forEach(k => { if (groups[roomSrc[k]]) groups[roomSrc[k]].push(FIELD_LABELS[k]); });
    const assumed = [];
    currentSketch.items.forEach((it, i) => {
      const label = `${i + 1}. ${it.name}`;
      const src = it.src || {};
      const by = { none: [], guess: [] };
      Object.keys(src).forEach(k => { if (by[src[k]]) by[src[k]].push(FIELD_LABELS[k] || k); });
      if (by.none.length) groups.none.push(`${label} · ${by.none.join(', ')}`);
      if (by.guess.length) groups.guess.push(`${label} · ${by.guess.join(', ')}`);
      programAssumptions(it).forEach(a => assumed.push(`${label} · ${a}`));
    });
    const merged = currentSketch.merged || [];
    const raw = currentSketch.raw;
    const hasSrc = Object.keys(roomSrc).length || currentSketch.items.some(it => it.src);
    if (!hasSrc && !assumed.length && !merged.length && !raw) {
      box.style.display = 'none';
      return;
    }
    const list = arr => arr.length ? `<ul>${arr.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<div class="src-ok">없음</div>';
    box.style.display = 'block';
    box.innerHTML = `
      <div class="src-sum-title">판독 결과 점검 <span>사진에 더 적어야 할 것 확인용</span></div>
      <div class="src-legend"><span class="src-tag src-read">사진</span> 사진에 적힌 걸 읽음 <span class="src-tag src-guess">AI 짐작</span> 사진에 없어 AI가 표준·그림으로 채움 <span class="src-tag src-none">기본값</span> AI도 못 채워 프로그램 기본값 <span class="src-tag src-user">직접 입력</span></div>
      <div class="src-sec src-sec-none"><b>사진에 없어 기본값으로 채운 값</b> (스케치에 적어 주세요)${list(groups.none)}</div>
      <div class="src-sec src-sec-guess"><b>AI가 짐작한 값</b> (맞는지 확인, 정확히 하려면 숫자로 적기)${list(groups.guess)}</div>
      <div class="src-sec src-sec-prog"><b>도면 만들 때 프로그램이 임의로 정하는 것</b>${list(assumed)}</div>
      ${merged.length ? `<div class="src-sec src-sec-prog"><b>프로그램이 합친 것</b> (AI가 나눠서 준 것을 하나로)${list(merged)}</div>` : ''}
      ${raw ? `<details class="src-raw"><summary>AI가 실제로 답한 내용 보기</summary><pre>${esc(JSON.stringify(raw, null, 2))}</pre><button type="button" class="btn-outline btn-sm" id="btn-copy-raw">복사</button></details>` : ''}`;
    const copy = box.querySelector('#btn-copy-raw');
    if (copy) copy.onclick = () => navigator.clipboard.writeText(JSON.stringify(raw, null, 2)).then(() => { copy.textContent = '복사됨'; }).catch(() => {});
  }

  function renderItemsTable() {
    const box = document.getElementById('sketch-items-list');
    if (!box) return;
    renderSourceSummary();
    box.innerHTML = '';
    if (currentSketch.items.length === 0) {
      box.innerHTML = '<div class="sketch-empty">품목 없음</div>';
      return;
    }
    const options = (map, cur) => Object.keys(map).map(k => `<option value="${k}" ${String(cur) === k ? 'selected' : ''}>${map[k]}</option>`).join('');
    const tag = (item, key) => {
      const k = (item.src || {})[key];
      return k ? `<span class="src-tag src-${k}">${SRC_LABELS[k]}</span>` : '';
    };
    const num = (label, key, val, item) => `<label class="src-field${item && item.src && item.src[key] ? ' src-' + item.src[key] : ''}">${label}${item ? tag(item, key) : ''}<input type="number" data-k="${key}" class="form-control" value="${esc(val)}" step="10"></label>`;

    currentSketch.items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'sketch-item-row' + (item.uncertain ? ' needs-check' : '');
      row.id = `tr-item-${item.id}`;
      row.innerHTML = `
        <div class="sketch-item-head">
          <strong>${idx + 1}</strong>
          <select data-k="category" class="form-control">${options(CATEGORY_LABELS, item.category)}</select>
          <input type="text" data-k="name" class="form-control" value="${esc(item.name)}" aria-label="품목명">
          <button type="button" class="btn-outline btn-sm btn-del-row">삭제</button>
        </div>
        <div class="sketch-item-grid">
          ${num('가로', 'w', item.w, item)}${num('깊이', 'd', item.d, item)}${num('높이', 'h', item.h, item)}
          <label>형태<select data-k="layout" class="form-control">${options({ I: '일자', L: 'ㄱ자(왼쪽)', R: 'ㄱ자(오른쪽)', U: 'ㄷ자' }, item.layout || 'I')}</select></label>
          ${num('꺾인 길이', 'sideLength', item.sideLength || 0, item)}
          ${item.category === 'sink' ? `<label class="src-field${item.src && item.src.hasUpper ? ' src-' + item.src.hasUpper : ''}">상부장${tag(item, 'hasUpper')}<select data-k="hasUpper" class="form-control">${options({ 1: '있음', 0: '없음' }, item.hasUpper === false ? 0 : 1)}</select></label>
          ${(item.segments || []).length ? '' : `${num('개수대 중심', 'sinkPos', item.sinkPos, item)}${num('개수대 폭', 'sinkW', item.sinkW, item)}${num('가열대 중심', 'cookPos', item.cookPos, item)}${num('가열대 폭', 'cookW', item.cookW, item)}`}
          <label class="src-field${item.src && item.src.hoodType ? ' src-' + item.src.hoodType : ''}">후드${tag(item, 'hoodType')}<select data-k="hoodType" class="form-control">${options({ '': '모름', hidden: '상부장 안 (히든)', chimney: '침니 (벽걸이)' }, item.hoodType || '')}</select></label>
          <label class="src-field${item.src && item.src.cooktopType ? ' src-' + item.src.cooktopType : ''}">가열대 종류${tag(item, 'cooktopType')}<select data-k="cooktopType" class="form-control">${options({ '': '모름', gas: '가스레인지', induction: '인덕션' }, item.cooktopType || '')}</select></label>` : ''}
          ${num('왼쪽에서', 'x', item.x, item)}${num('위에서', 'y', item.y, item)}
          <label class="src-field${item.src && item.src.rot ? ' src-' + item.src.rot : ''}">벽면${tag(item, 'rot')}<select data-k="rot" class="form-control">${options({ 0: '위쪽 벽', 90: '왼쪽 벽', 180: '아래쪽 벽', 270: '오른쪽 벽' }, item.rot || 0)}</select></label>
        </div>
        ${item.category === 'sink' ? segTables(item, options, tag, num) : ''}
        <input type="text" data-k="notes" class="form-control" value="${esc(item.notes)}" placeholder="메모" aria-label="메모">
        ${item.uncertain ? '<button type="button" class="btn-outline btn-sm btn-checked">치수 확인 완료</button>' : ''}`;
      row.querySelectorAll('[data-k]').forEach(el => {
        el.onchange = () => {
          const key = el.dataset.k;
          if (key === 'hasUpper') item.hasUpper = el.value === '1';
          else if (['w', 'd', 'h', 'sideLength', 'rot', 'upperH', 'upperD', 'midH'].includes(key)) item[key] = Math.max(0, parseInt(el.value, 10) || 0);
          else if (['x', 'y', 'sinkPos', 'sinkW', 'cookPos', 'cookW', 'moldH', 'backShelf', 'ceilH'].includes(key)) item[key] = el.value === '' ? null : Math.max(0, parseInt(el.value, 10) || 0);
          else if (key === 'cooktopType') item[key] = el.value || null;
          else if (key === 'segments') item.segments = parseSegText(el.value);
          else if (key === 'upperSegments') item.upperSegments = parseSegText(el.value).map(g => (g.t === 'door' || g.t === 'hood' || g.t === 'open' || g.t === 'filler' || g.t === 'corner' || g.t === 'ep' || g.t === 'unknown') ? g : { ...g, t: 'unknown' });
          else if (key === 'wingSegments') item.wingSegments = parseSegText(el.value);
          else if (key === 'wingUpperSegments') item.wingUpperSegments = parseSegText(el.value).map(g => (g.t === 'door' || g.t === 'hood' || g.t === 'open' || g.t === 'filler' || g.t === 'corner' || g.t === 'ep' || g.t === 'unknown') ? g : { ...g, t: 'unknown' });
          else if (key === 'hoodType') item.hoodType = el.value || null;
          else item[key] = el.value;
          // 천장·몰딩을 넣으면 벽면 높이는 직접 넣지 않은 경우 자동으로 맞춤 (천장 - 하부 - 상부 - 몰딩)
          if (['ceilH', 'moldH', 'upperH', 'h'].includes(key) && item.category === 'sink' && item.hasUpper !== false && item.moldH && !(item.src && (item.src.midH === 'user' || item.src.midH === 'read'))) {
            const ceil = Number(item.ceilH) || Number(currentSketch.room.ceilingHeight) || 0;
            const mid = ceil - (Number(item.h) || 0) - (Number(item.upperH) || 700) - Number(item.moldH);
            if (mid >= 300 && mid <= 1200) item.midH = mid;
          }
          if (item.src && item.src[key] !== undefined) item.src[key] = 'user';
          if ((item.src && item.src[key] !== undefined) || ['ceilH', 'moldH', 'upperH', 'midH', 'h', 'hasUpper'].includes(key)) renderItemsTable();
          renderOverlayPins();
          drawPlans();
        };
      });
      bindSegTables(row, item, () => {
        renderItemsTable();
        renderOverlayPins();
        drawPlans();
      });
      row.querySelector('.btn-del-row').onclick = () => {
        currentSketch.items.splice(idx, 1);
        renderItemsTable();
        renderOverlayPins();
        drawPlans();
      };
      const checked = row.querySelector('.btn-checked');
      if (checked) {
        checked.onclick = () => {
          item.uncertain = false;
          renderItemsTable();
        };
      }
      box.appendChild(row);
    });
  }

  function resultOpen() {
    const box = document.getElementById('sketch-result');
    return Boolean(box && box.style.display === 'block');
  }

  function hideResult() {
    const box = document.getElementById('sketch-result');
    if (box) box.style.display = 'none';
    placeViewer('sketch');
  }

  // 3D 설계 탭의 뷰어를 스케치 결과 자리로 옮겨 같은 도면을 그대로 쓴다
  let viewerHome = null;

  function placeViewer(view) {
    const viewer = document.getElementById('canvas-container').closest('.card');
    const pills = document.getElementById('order-items-pills').parentElement;
    const parts = [pills, viewer];
    if (!viewerHome) {
      viewerHome = parts.map(el => {
        const mark = document.createComment('viewer');
        el.parentNode.insertBefore(mark, el);
        return mark;
      });
    }
    const slot = document.getElementById('sketch-viewer-slot');
    if (view === 'sketch' && slot && resultOpen()) slot.append(...parts);
    else parts.forEach((el, i) => viewerHome[i].parentNode.insertBefore(el, viewerHome[i].nextSibling));
    setTimeout(() => window.woodpeckerApp.resizeViewer(), 60);
  }
  window.placeViewer = placeViewer;

  let syncing = false;

  function drawPlans(push = true) {
    if (!resultOpen()) return;
    if (push && currentSketch.items.length) {
      syncSketchToStateItems();
      window.woodpeckerApp.redrawHouse();
    }
  }

  // 뷰어에서 고친 치수를 스케치 표로 되돌려 받는다
  window.sketchPull = () => {
    if (syncing || !resultOpen() || !window.state) return;
    const linked = window.state.items.filter(i => i.sketchId !== undefined);
    if (!linked.length) return;
    let changed = false;
    currentSketch.items = currentSketch.items.filter(it => {
      const item = linked.find(i => i.sketchId === it.id);
      if (!item) {
        changed = true;
        return false;
      }
      const sp = item.spec;
      const low = ['sink', 'island', 'drawers'].includes(it.category);
      const next = {
        w: sp.totalWidth,
        d: it.category === 'island' ? sp.islandDepth : sp.lowerDepth,
        h: low ? sp.lowerHeight : sp.ceilingHeight
      };
      if (it.category === 'sink') {
        // 뷰어에서 칸 폭을 직접 고쳤으면 스케치 값으로 받아 둔다
        const bays = it._bays || [];
        if (bays.length && sp.sinkBayWidth !== bays[0]) {
          next.sinkW = sp.sinkBayWidth;
          if (it.src) it.src.sinkW = 'user';
        }
        if (bays.length && sp.cooktopBayWidth !== bays[1]) {
          next.cookW = sp.cooktopBayWidth;
          if (it.src) it.src.cookW = 'user';
        }
        next.sideLength = it.layout === 'I' ? it.sideLength : sp.sideLength;
        next.hasUpper = sp.hasUpperCabinets;
        next.upperH = sp.upperHeight;
        next.upperD = sp.upperDepth;
        next.midH = sp.midwayHeight;
      }
      Object.keys(next).forEach(k => {
        if (next[k] === undefined || next[k] === it[k]) return;
        it[k] = next[k];
        changed = true;
      });
      if (sp.floorPos) {
        sp.floorPos.w = it.w;
        sp.floorPos.d = it.d;
      }
      return true;
    });
    if (!changed) return;
    renderItemsTable();
    renderOverlayPins();
    drawPlans(false);
  };

  async function generateAll() {
    if (!currentSketch.items.length) return alert('품목이 없습니다.');
    if (currentSketch.items.some(i => !i.w || !i.d || !i.h)) return alert('가로·깊이·높이가 비어 있는 품목이 있습니다.');
    const doubt = currentSketch.items.filter(i => i.uncertain).length;
    if (doubt && !confirm(`확인이 필요한 품목이 ${doubt}개 있습니다. 이대로 만들까요?`)) return;
    if (!window.state || !window.woodpeckerApp) return alert('도면 화면을 불러오지 못했습니다.');
    document.getElementById('sketch-result').style.display = 'block';
    drawPlans();
    placeViewer('sketch');
    setTimeout(() => {
      const singleBtn = document.querySelector('[data-viewmode="3d"]');
      if (singleBtn) singleBtn.click();
      document.getElementById('sketch-result').scrollIntoView({ behavior: 'smooth' });
    }, 150);
  }

  window.sketchDraft = {
    get() {
      const box = document.getElementById('sketch-result');
      return {
        room: currentSketch.room,
        items: currentSketch.items,
        imageName: currentSketch.imageName,
        made: Boolean(box && box.style.display === 'block')
      };
    },
    image: () => currentSketch.imageSrc || '',
    shrink: () => toBase64DataUrl(currentSketch.imageSrc),
    set(saved, image) {
      initSketchConverter();
      currentSketch.room = { ...currentSketch.room, ...saved.room };
      currentSketch.items = saved.items || [];
      currentSketch.merged = [];
      currentSketch.raw = null;
      currentSketch.imageName = saved.imageName || '';
      currentSketch.imageSrc = image || '';
      renderSketchWorkspace();
      if (saved.made && currentSketch.items.length) {
        document.getElementById('sketch-result').style.display = 'block';
        drawPlans(false);
      }
    }
  };

  window.restoreSketch = plan => {
    currentSketch.room = { ...currentSketch.room, ...plan.room };
    currentSketch.items = JSON.parse(JSON.stringify(plan.items || []));
    currentSketch.merged = [];
    currentSketch.raw = null;
    currentSketch.imageSrc = '';
    currentSketch.imageName = '저장된 스케치';
    if (document.getElementById('sketch-items-list')) {
      hideResult();
      renderSketchWorkspace();
    }
  };

    // =========================================================================
  // 핵심 연동 액션 (2D 드로잉, 3D 스튜디오, 공장 산출식)
  // =========================================================================

  /**
   * 0. 스케치 데이터를 state.items 및 통합 스펙으로 동기화
   */
  function validSegs(it) {
    const segs = (it.segments || []).filter(g => g && g.w > 0);
    if (!segs.length) return null;
    const sum = segs.reduce((a, g) => a + g.w, 0);
    return Math.abs(sum - it.w) <= it.w * 0.1 ? segs : null;
  }

  // 꺾인 쪽 칸 목록 (코너부터). 꺾인 길이와 크게 다르면 쓰지 않는다
  function validWing(list, sideLength) {
    const segs = (list || []).filter(g => g && g.w > 0);
    if (!segs.length) return null;
    const sum = segs.reduce((a, g) => a + g.w, 0);
    const L = Number(sideLength) || sum;
    if (Math.abs(sum - L) > L * 0.1) return null;
    return segs.map(g => ({ t: g.t, w: g.w, ...(g.under ? { under: g.under } : {}), ...(g.h ? { h: g.h } : {}) }));
  }

  // 칸 목록이 없을 때: 개수대·가열대 위치로 3칸 순서 정하기
  function orderFromPositions(it, sinkW, cookW) {
    const has = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    if (!has(it.cookPos) && !has(it.sinkPos)) return null;
    const w = it.w;
    const cookPos = has(it.cookPos) ? Number(it.cookPos) : (Number(it.sinkPos) < w / 2 ? w - cookW / 2 : cookW / 2);
    const sinkPos = has(it.sinkPos) ? Number(it.sinkPos) : (cookPos < w / 2 ? w - sinkW / 2 : sinkW / 2);
    const [a, b] = sinkPos <= cookPos ? [['sink', sinkPos, sinkW], ['cook', cookPos, cookW]] : [['cook', cookPos, cookW], ['sink', sinkPos, sinkW]];
    const gaps = {
      first: a[1] - a[2] / 2,
      mid: (b[1] - b[2] / 2) - (a[1] + a[2] / 2),
      last: w - (b[1] + b[2] / 2)
    };
    const where = Object.keys(gaps).sort((x, y) => gaps[y] - gaps[x])[0];
    const order = where === 'first' ? ['prep', a[0], b[0]] : (where === 'mid' ? [a[0], 'prep', b[0]] : [a[0], b[0], 'prep']);
    return order.join(',');
  }

  function syncSketchToStateItems() {
    if (!window.state || !window.woodpeckerApp) return false;
    const st = window.state;
    const room = currentSketch.room;
    const catMap = { tall: 'tall_cabinet' };
    const layoutMap = { I: 'straight', L: 'l_left', R: 'l_right', U: 'u_shape' };

    // 상부장만 따로 적힌 품목은 하부장과 한 세트로 합친다
    const isUpper = it => /상부장/.test(it.name || '') && !/하부/.test(it.name || '');
    currentSketch.items.filter(isUpper).forEach(up => {
      const base = currentSketch.items.find(it => it.category === 'sink' && !isUpper(it));
      if (!base) return;
      base.hasUpper = true;
      base.upperH = up.h;
      base.upperD = up.d;
      currentSketch.items = currentSketch.items.filter(it => it !== up);
    });

    const currentId = (st.items[st.activeItemIndex] || {}).sketchId;
    const placed = window.SketchPlan.place(room, currentSketch.items);
    syncing = true;
    try {
      st.items = currentSketch.items.map((it, idx) => {
        const category = catMap[it.category] || it.category;
        const isSink = category === 'sink';
        const old = st.items.find(o => o.sketchId === it.id && o.category === category);
        const base = old ? old.spec : st.spec;
        if (isSink) {
          if (it.h > 1100) it.h = 860;
          if (it.hasUpper === undefined) it.hasUpper = true;
          it.upperH = it.upperH || 700;
          it.upperD = it.upperD || 350;
          it.midH = it.midH || 650;
        }
        const sameW = old && old.spec.totalWidth === it.w;
        let sinkBay = sameW ? base.sinkBayWidth : Math.round(it.w * 0.37);
        let cookBay = sameW ? base.cooktopBayWidth : Math.round(it.w * 0.33);
        // 사진에서 읽은 칸 폭이 있으면 비율 대신 그 값을 쓴다
        if (isSink && Number(it.sinkW) > 0) sinkBay = Number(it.sinkW);
        if (isSink && Number(it.cookW) > 0) cookBay = Number(it.cookW);
        if (sinkBay + cookBay > it.w) {
          const k = it.w / (sinkBay + cookBay);
          sinkBay = Math.round(sinkBay * k);
          cookBay = it.w - sinkBay;
        }
        const segs = isSink ? validSegs(it) : null;
        if (segs) {
          const sumOf = t => segs.filter(g => g.t === t).reduce((a, g) => a + g.w, 0);
          if (sumOf('sink')) sinkBay = sumOf('sink');
          if (sumOf('cook')) cookBay = sumOf('cook');
        }
        const bayOrder = isSink && !segs ? orderFromPositions(it, sinkBay, cookBay) : null;
        // 칸 나누기에 코너가 있으면 모양도 ㄱ자로 (2D·3D 같은 모양)
        let effLayout = it.layout;
        if (isSink && segs && it.layout === 'I') {
          if (segs[0].t === 'corner') effLayout = 'L';
          else if (segs[segs.length - 1].t === 'corner') effLayout = 'R';
          if (effLayout !== 'I') {
            it.layout = effLayout;
            if (!it.sideLength) it.sideLength = it.d + (effLayout === 'L' ? segs[0].w : segs[segs.length - 1].w);
          }
        }
        if (isSink) it._bays = [sinkBay, cookBay];
        const p = placed[idx];
        const tallType = /냉장고/.test(it.name) ? 'fridge' : (/팬트리|수납/.test(it.name) ? 'pantry' : 'appliance');
        return {
          ...(old || {}),
          id: old ? old.id : 'item_sk_' + idx + '_' + Date.now(),
          sketchId: it.id,
          name: it.name,
          category,
          selectedDoor: old ? old.selectedDoor : st.selectedDoor,
          pricing: {},
          spec: {
            ...base,
            category,
            layoutType: isSink ? (layoutMap[effLayout] || 'straight') : 'straight',
            sideLength: it.sideLength || 1800,
            wingHasUpper: old ? base.wingHasUpper : false,
            totalWidth: it.w,
            ceilingHeight: isSink || ['drawers', 'island'].includes(category) ? (Number(it.ceilH) || room.ceilingHeight) : it.h,
            lowerHeight: it.h,
            lowerDepth: it.d,
            wardrobeDepth: it.d,
            islandDepth: it.d,
            sinkBayWidth: sinkBay,
            cooktopBayWidth: cookBay,
            prepBayWidth: it.w - sinkBay - cookBay,
            tallCabinet: old ? base.tallCabinet : 'none',
            tallCabinetWidth: category === 'tall_cabinet' ? it.w : 600,
            tallCabinetType: old ? base.tallCabinetType : tallType,
            hasUpperCabinets: isSink && it.hasUpper,
            upperHeight: isSink ? it.upperH : 700,
            upperDepth: isSink ? it.upperD : 350,
            midwayHeight: isSink ? it.midH : 650,
            segments: segs ? segs.map(g => ({ t: g.t, w: g.w, ...(g.under ? { under: g.under } : {}) })) : null,
            wingSegments: isSink && effLayout !== 'I' ? validWing(it.wingSegments, it.sideLength) : null,
            wingUpperSegments: isSink && effLayout !== 'I' ? validWing(it.wingUpperSegments, it.sideLength) : null,
            moldHeight: isSink && it.moldH ? it.moldH : null,
            backShelf: isSink && it.backShelf ? it.backShelf : null,
            wingDepth: null,
            cornerWidth: segs && effLayout === 'L' && segs[0].t === 'corner' ? segs[0].w : (segs && effLayout === 'R' && segs[segs.length - 1].t === 'corner' ? segs[segs.length - 1].w : null),
            upperSegments: isSink && (it.upperSegments || []).length ? it.upperSegments.map(g => ({ t: g.t, w: g.w, ...(g.h ? { h: g.h } : {}) })) : null,
            ...(isSink && it.hoodType ? { hoodType: it.hoodType } : {}),
            bayOrder: bayOrder,
            ...(isSink && it.cooktopType ? { cooktopType: it.cooktopType === 'gas' ? 'gas_3' : (base.cooktopType === 'gas_3' ? 'black_ind' : base.cooktopType) } : {}),
            floorPos: { x: p.x, y: p.y, rot: p.rot, w: it.w, d: it.d, roomW: room.width, roomD: room.depth }
          }
        };
      });
      let active = st.items.findIndex(i => i.sketchId === currentId);
      if (active < 0) active = st.items.findIndex(i => i.category === 'sink');
      st.activeItemIndex = Math.max(0, active);
      const cur = st.items[st.activeItemIndex];
      st.spec = JSON.parse(JSON.stringify(cur.spec));
      st.selectedDoor = cur.selectedDoor;
      st.sketchPlan = JSON.parse(JSON.stringify({ room, items: currentSketch.items }));
      window.woodpeckerApp.refresh();
      if (st.editingQuoteId && window.CustomerHub) window.CustomerHub.saveSketch(st.editingQuoteId, st.sketchPlan);
    } finally {
      syncing = false;
    }
    renderItemsTable();
    return true;
  }

  /**
   * 2. [3D 스튜디오 모델로 생성 (집안 전체 3D)]
   */
  function applyTo3DStudio() {
    if (!currentSketch.items || currentSketch.items.length === 0) {
      alert('3D로 변환할 가구 품목이 없습니다.');
      return;
    }

    if (!syncSketchToStateItems()) {
      alert('3D 스튜디오 상태를 찾을 수 없습니다.');
      return;
    }

    // 3D 뷰로 전환
    if (typeof window.switchView === 'function') {
      window.switchView('studio');
      setTimeout(() => {
        const singleBtn = document.querySelector('[data-viewmode="3d"]');
        if (singleBtn) singleBtn.click();

        if (window.showToast) {
          window.showToast(`${currentSketch.items.length}개 품목을 3D로 만들었습니다.`);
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
      sinkMainW: sinkW,
      sinkSubW: 0,
      sinkSub2W: 0,
      hasUpper: true,
      sinkEpCount: sinkW ? 4 : 0,
      moldingCount: 2,
      plinthCount: 1,
      tallW: tallW,
      tallEpCount: tallW ? 2 : 0,
      closetW: closetW || 0,
      closetInstallCostPerJa: 20000,
      closetIsSliding: false,
      closetSlidingExtraPerJa: 20000,
      shoeW: shoeW || 0,
      hasCountertop: sinkW > 0,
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
          window.showToast('공장 산출에 반영했습니다.');
        }
      }, 150);
    }
  }

  /**
   * 실측 리포트 텍스트 복사
   */
  function copySketchReport() {
    let report = `[현장 수기 실측 메모 분석 리포트]\n`;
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
        if (window.showToast) window.showToast('복사했습니다.');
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
            
            <h2 style="font-size:15px; font-weight:800; color:var(--brand-dark); margin:0;">사진 도면 변환</h2>
            <span id="sketch-status-badge" style="font-size:11.5px; font-weight:600; color:var(--text-secondary); margin-left:6px;"></span>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <button type="button" class="btn-primary btn-sm" onclick="document.getElementById('sketch-file-input').click()" style="font-weight:700;">
              사진 업로드 / 촬영
            </button>
            <button type="button" class="btn-outline btn-sm" id="btn-sketch-reset-all" style="color:#EF4444; border-color:#FCA5A5;">
              초기화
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

            <div id="sketch-source-summary" style="display:none;"></div>
            <div id="sketch-items-list"></div>
            <button type="button" class="btn-primary" id="btn-sketch-generate" style="margin-top:14px; padding:14px; font-size:15px; font-weight:800;">2D · 3D 만들기</button>
          </div>

        </div>
      </div>
      <div id="sketch-result" style="display:none; margin-top:14px;">
        <div id="sketch-viewer-slot"></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:14px;">
          <button type="button" class="btn-outline btn-sm" id="btn-sketch-apply-3d" style="width:auto;">3D 설계에서 편집</button>
          <button type="button" class="btn-outline btn-sm" id="btn-sketch-apply-formula" style="width:auto;">공장 산출식으로</button>
          <button type="button" class="btn-primary btn-sm" id="btn-sketch-save-order" style="width:auto;">고객 수주로 저장</button>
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
      #sketch-read-box { display:none; position:fixed; inset:0; z-index:5000; align-items:center; justify-content:center; padding:16px; background:rgba(42,33,27,0.55); }
      .read-card { width:min(420px, 100%); max-height:92vh; overflow-y:auto; background:#fff; border-radius:14px; padding:18px; box-sizing:border-box; }
      .read-photo { position:relative; overflow:hidden; height:200px; border-radius:10px; background:#F1F5F9; }
      .read-photo img { width:100%; height:100%; object-fit:contain; display:block; }
      .read-scan { position:absolute; left:0; right:0; top:0; height:36px; background:linear-gradient(rgba(37,99,235,0), rgba(37,99,235,0.35)); border-bottom:2px solid #2563EB; animation:readScan 2s ease-in-out infinite alternate; }
      .read-card.failed .read-scan, .read-card.finished .read-scan { display:none; }
      @keyframes readScan { from { transform:translateY(-36px); } to { transform:translateY(164px); } }
      .read-head { display:flex; justify-content:space-between; align-items:baseline; margin:14px 0 8px; font-size:16px; }
      .read-time { font-size:14px; color:var(--text-secondary); font-variant-numeric:tabular-nums; }
      .read-bar { height:8px; border-radius:4px; background:#E5E7EB; overflow:hidden; }
      .read-bar div { height:100%; width:0; background:#2563EB; transition:width 0.3s; }
      .read-bar.waiting div { width:35% !important; animation:readWait 1.2s linear infinite; }
      @keyframes readWait { from { transform:translateX(-100%); } to { transform:translateX(290%); } }
      .read-card.finished .read-bar div { background:#059669; }
      .read-card.failed .read-bar div { background:#DC2626; animation:none; width:100% !important; transform:none; }
      .read-steps { list-style:none; margin:14px 0 0; padding:0; }
      .read-steps li { display:flex; align-items:center; gap:10px; padding:6px 0; font-size:14px; color:#9CA3AF; }
      .read-steps i { width:14px; height:14px; border-radius:50%; border:2px solid #D1D5DB; box-sizing:border-box; flex-shrink:0; }
      .read-steps em { margin-left:auto; font-style:normal; font-size:13px; }
      .read-steps .done { color:#047857; }
      .read-steps .done i { background:#059669; border-color:#059669; }
      .read-steps .now { color:#1D4ED8; font-weight:700; }
      .read-steps .now i { border-color:#2563EB; border-top-color:transparent; animation:readSpin 0.8s linear infinite; }
      .read-steps .bad { color:#DC2626; font-weight:700; }
      .read-steps .bad i { background:#DC2626; border-color:#DC2626; }
      @keyframes readSpin { to { transform:rotate(360deg); } }
      .read-msg { font-size:14px; font-weight:600; margin-top:8px; overflow-wrap:anywhere; }
      .read-card.failed .read-msg { color:#DC2626; }
      .read-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; margin-top:14px; }
      .read-actions button { width:auto; }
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
      #sketch-items-list { display:flex; flex-direction:column; gap:10px; }
      .sketch-item-row { border:1px solid var(--border); border-radius:8px; padding:10px; display:flex; flex-direction:column; gap:8px; }
      .sketch-item-row.needs-check { border:2px solid #D97706; background:#FFFBEB; }
      .sketch-item-head { display:grid; grid-template-columns:20px minmax(90px,130px) 1fr auto; gap:6px; align-items:center; }
      .sketch-item-grid { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:6px; }
      .sketch-item-grid label { font-size:11px; color:var(--text-secondary); min-width:0; }
      .sketch-item-grid .seg-field { grid-column:1 / -1; }
      .seg-tables { border:1px solid #CBD5E1; border-radius:8px; padding:8px; background:#F8FAFC; display:flex; flex-direction:column; gap:8px; }
      .seg-tables-title { font-weight:800; font-size:13px; }
      .seg-tables-title span { font-weight:500; font-size:11px; color:var(--text-secondary); margin-left:6px; }
      .seg-sec { background:#FFFFFF; border:1px solid var(--border); border-radius:6px; padding:6px; display:flex; flex-direction:column; gap:4px; }
      .seg-sec-head { font-size:12px; font-weight:700; display:flex; flex-wrap:wrap; align-items:center; gap:4px; }
      .seg-sec-head > span { font-weight:500; font-size:11px; color:var(--text-secondary); }
      .seg-sec-head b { font-size:11px; margin-left:auto; }
      .seg-ok { color:#166534; } .seg-bad { color:#B91C1C; } .seg-empty { color:#92400E; }
      .seg-row { display:grid; grid-template-columns:18px minmax(80px,1.3fr) minmax(60px,1fr) 64px 28px 28px 28px; gap:4px; align-items:center; }
      .seg-row .btn-sm { padding:4px 0; min-width:0; }
      .seg-no { font-size:11px; color:var(--text-secondary); text-align:right; }
      .seg-under { font-size:11px; display:flex; align-items:center; gap:2px; white-space:nowrap; }
      .seg-under input { width:auto; }
      .seg-add { align-self:flex-start; }
      .seg-check { border-radius:6px; padding:6px 8px; font-size:12px; }
      .seg-check.ok { background:#DCFCE7; color:#166534; }
      .seg-check.bad { background:#FEE2E2; color:#991B1B; }
      .seg-check span { font-weight:500; font-size:11px; }
      .seg-check ul { margin:4px 0 0 16px; padding:0; }
      .seg-fixed-note { margin-top:4px; color:#B91C1C; font-weight:700; }
      .seg-row.seg-unknown select { border-color:#F59E0B; background:#FEF3C7; font-weight:700; }
      .seg-row.seg-fixed .form-control { border-color:#DC2626; background:#FEF2F2; }
      .seg-no.rd { color:#166534; font-weight:800; } .seg-no.gs { color:#B45309; } .seg-no.fx { color:#DC2626; font-weight:800; }
      .seg-heights-grid { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:6px; }
      .seg-heights-grid label { font-size:11px; color:var(--text-secondary); min-width:0; }
      .sketch-item-row .form-control { width:100%; min-width:0; font-size:12px; padding:6px; box-sizing:border-box; }
      .sketch-empty { text-align:center; padding:24px; color:var(--text-tertiary); }
      .src-tag { display:inline-block; margin-left:4px; padding:0 5px; border-radius:4px; font-size:10px; font-weight:700; line-height:16px; vertical-align:middle; }
      .src-tag.src-read { background:#DCFCE7; color:#166534; }
      .src-tag.src-guess { background:#FEF3C7; color:#92400E; }
      .src-tag.src-none { background:#FEE2E2; color:#991B1B; }
      .src-tag.src-user { background:#DBEAFE; color:#1E40AF; }
      .src-field.src-guess .form-control { border-color:#F59E0B; background:#FFFBEB; }
      .src-field.src-none .form-control { border-color:#EF4444; background:#FEF2F2; }
      .src-field.src-read .form-control { border-color:#22C55E; }
      #sketch-source-summary { border:1px solid var(--border); border-radius:8px; padding:10px 12px; margin-bottom:10px; font-size:12px; background:#FAFAFA; }
      #sketch-source-summary ul { margin:4px 0 0; padding-left:18px; }
      #sketch-source-summary li { margin:2px 0; }
      .src-sum-title { font-weight:800; font-size:13px; margin-bottom:6px; }
      .src-sum-title span { font-weight:500; font-size:11px; color:var(--text-secondary); margin-left:6px; }
      .src-legend { font-size:11px; color:var(--text-secondary); margin-bottom:8px; line-height:1.9; }
      .src-sec { margin-top:8px; }
      .src-sec-none b { color:#B91C1C; }
      .src-sec-guess b { color:#B45309; }
      .src-sec-prog b { color:#334155; }
      .src-ok { color:var(--text-tertiary); padding-left:4px; }
      .src-raw { margin-top:10px; }
      .src-raw summary { cursor:pointer; font-weight:700; color:var(--brand); }
      .src-raw pre { max-height:260px; overflow:auto; background:#0F172A; color:#E2E8F0; font-size:11px; padding:8px; border-radius:6px; white-space:pre-wrap; word-break:break-all; }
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
