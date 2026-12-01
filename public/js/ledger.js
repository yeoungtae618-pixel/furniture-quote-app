/**
 * ledger.js - 피앙세가구 자재·제품 수불부 (입고 / 출고 / 현재고 / 수동 입력)
 */
(function () {
  let ledgerData = {
    entries: [],
    stocks: [],
    stats: {
      totalInAmount: 0,
      totalOutAmount: 0,
      inCount: 0,
      outCount: 0,
      itemTypeCount: 0,
      totalStockValue: 0
    }
  };

  let currentFilterType = 'all'; // 'all' | 'in' | 'out'
  let currentSearchQuery = '';
  let editingEntryId = null;

  const QUICK_ITEMS = [
    { label: '원목원장 (2220×2440)', category: '원목원장', itemName: '원목/PB 원장 (2220×2440)', unit: '장', unitPrice: 50000 },
    { label: '완제품 문짝(도어)', category: '문짝(도어)', itemName: '완제품 도어(문짝)', unit: '개', unitPrice: 20000 },
    { label: 'EP 측면마감판', category: 'EP·몰딩·걸레받이', itemName: 'EP 측면 마감판', unit: '장', unitPrice: 25000 },
    { label: '몰딩/걸레받이', category: 'EP·몰딩·걸레받이', itemName: '상부 몰딩 / 걸레받이', unit: '개', unitPrice: 15000 },
    { label: '사각싱크볼+거위목수전', category: '싱크볼·수전·기기', itemName: '사각 싱크볼 + 거위목 수전 세트', unit: '세트', unitPrice: 210000 },
    { label: '댐퍼경첩+볼레일', category: '하드웨어·부속', itemName: '독일식 댐퍼 경첩 & 3단 볼레일', unit: '세트', unitPrice: 130000 },
    { label: '인조대리석 상판', category: '인조대리석 상판', itemName: '인조대리석 상판 (40T)', unit: 'm', unitPrice: 130000 }
  ];

  function initLedgerView() {
    const container = document.getElementById('view-ledger');
    if (!container) return;

    if (container.dataset.inited !== 'true') {
      setupLedgerDOM(container);
      bindLedgerEvents();
      container.dataset.inited = 'true';
    }

    loadLedgerData();
  }

  function setupLedgerDOM(container) {
    const today = new Date().toISOString().slice(0, 10);

    container.innerHTML = `
      <!-- 상단 배너 & KPI 요약 카드 -->
      <div class="card" style="margin-bottom:16px; border-left:4px solid var(--brand); background:linear-gradient(135deg, #ffffff 0%, #fdfbf7 100%);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
          <div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:20px;">📦</span>
              <h2 style="font-size:16px; font-weight:800; color:var(--brand-dark); margin:0;">피앙세가구 자재·제품 수불부 (입고·출고·재고 수동 관리)</h2>
            </div>
            <p style="font-size:12px; color:var(--text-secondary); margin-top:4px;">
              원목원장, 완제품 문짝, 하드웨어, 싱크볼·수전, 현장 출고 자재를 수동으로 직접 등록하고 품목별 현재고와 입출고 내역을 관리합니다.
            </p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-outline btn-sm" id="btn-ledger-export-csv" style="font-weight:700;">
              📥 엑셀(CSV) 내보내기
            </button>
            <button type="button" class="btn-outline btn-sm" id="btn-ledger-clear-all" style="color:#EF4444; border-color:#FCA5A5;">
              🗑️ 수불부 전체 초기화
            </button>
          </div>
        </div>

        <!-- 3대 KPI 카드 -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
          <div style="background:#EFF6FF; border:1px solid #BFDBFE; border-radius:10px; padding:12px 14px;">
            <div style="font-size:11.5px; color:#1E40AF; font-weight:700;">📥 총 입고(매입) 누계</div>
            <div id="ledger-stat-in" style="font-size:18px; font-weight:800; color:#1D4ED8; margin-top:4px;">0원 (0건)</div>
          </div>
          <div style="background:#FEF2F2; border:1px solid #FECACA; border-radius:10px; padding:12px 14px;">
            <div style="font-size:11.5px; color:#991B1B; font-weight:700;">📤 총 출고(현장 투입) 누계</div>
            <div id="ledger-stat-out" style="font-size:18px; font-weight:800; color:#DC2626; margin-top:4px;">0원 (0건)</div>
          </div>
          <div style="background:#ECFDF5; border:1px solid #A7F3D0; border-radius:10px; padding:12px 14px;">
            <div style="font-size:11.5px; color:#065F46; font-weight:700;">📊 현재 보유 재고 자산 (품목수)</div>
            <div id="ledger-stat-stock" style="font-size:18px; font-weight:800; color:#059669; margin-top:4px;">0원 (0종)</div>
          </div>
        </div>
      </div>

      <!-- 본문 2열 레이아웃: 좌측 수동 입력 폼 / 우측 품목별 재고 및 수불 대장 -->
      <div style="display:grid; grid-template-columns:minmax(320px, 380px) minmax(0, 1fr); gap:16px; align-items:start;" id="ledger-layout-grid">
        
        <!-- 좌측: 수불부 수동 입력 카드 -->
        <div class="card" style="min-width:0;">
          <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
            <div class="card-title" id="ledger-form-title">
              <span>✍️ 수불부 수동 입력</span>
            </div>
            <button type="button" class="btn-outline btn-sm" id="btn-ledger-cancel-edit" style="display:none; font-size:11px; padding:2px 8px;">
              수정 취소
            </button>
          </div>

          <form id="ledger-manual-form" style="display:flex; flex-direction:column; gap:10px;">
            <!-- 입고 / 출고 토글 -->
            <div>
              <label class="form-label" style="font-size:11.5px;">입출고 구분 *</label>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                <button type="button" class="btn-outline ledger-type-btn active-in" data-ledger-type="in" id="btn-type-in" style="font-weight:700; padding:9px;">
                  📥 입고 (매입)
                </button>
                <button type="button" class="btn-outline ledger-type-btn" data-ledger-type="out" id="btn-type-out" style="font-weight:700; padding:9px;">
                  📤 출고 (사용)
                </button>
              </div>
              <input type="hidden" id="ledger-input-type" value="in">
            </div>

            <!-- 자주 쓰는 자재 빠른 선택 -->
            <div>
              <label class="form-label" style="font-size:11px; color:var(--text-secondary);">자주 쓰는 품목 빠른 입력 (클릭 시 자동 채움)</label>
              <div style="display:flex; flex-wrap:wrap; gap:5px;" id="ledger-quick-chips">
                ${QUICK_ITEMS.map((q, i) => `
                  <button type="button" class="btn-outline btn-sm ledger-quick-chip" data-quick-idx="${i}" style="font-size:11px; padding:3px 7px; border-radius:14px;">
                    + ${q.label}
                  </button>
                `).join('')}
              </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <div>
                <label class="form-label" style="font-size:11.5px;">일자 *</label>
                <input type="date" id="ledger-input-date" class="form-control" value="${today}" required style="font-size:12.5px;">
              </div>
              <div>
                <label class="form-label" style="font-size:11.5px;">자재 분류 *</label>
                <select id="ledger-input-category" class="form-control" style="font-size:12.5px;">
                  <option value="원목원장">원목원장</option>
                  <option value="문짝(도어)">문짝(도어)</option>
                  <option value="EP·몰딩·걸레받이">EP·몰딩·걸레받이</option>
                  <option value="하드웨어·부속">하드웨어·부속</option>
                  <option value="싱크볼·수전·기기">싱크볼·수전·기기</option>
                  <option value="인조대리석 상판">인조대리석 상판</option>
                  <option value="완제품 가구">완제품 가구</option>
                  <option value="기타자재">기타자재</option>
                </select>
              </div>
            </div>

            <div>
              <label class="form-label" style="font-size:11.5px;">품명 / 규격 *</label>
              <input type="text" id="ledger-input-name" class="form-control" placeholder="예: 원목/PB 원장 (2220×2440), 도어 등" required style="font-size:12.5px; font-weight:600;">
            </div>

            <div style="display:grid; grid-template-columns:1fr 0.8fr 1.2fr; gap:8px;">
              <div>
                <label class="form-label" style="font-size:11.5px;">수량 *</label>
                <input type="number" id="ledger-input-qty" class="form-control" value="1" min="0.1" step="any" required style="font-size:12.5px; font-weight:700; text-align:right;">
              </div>
              <div>
                <label class="form-label" style="font-size:11.5px;">단위</label>
                <select id="ledger-input-unit" class="form-control" style="font-size:12.5px;">
                  <option value="장">장</option>
                  <option value="개" selected>개</option>
                  <option value="세트">세트</option>
                  <option value="m">m</option>
                  <option value="식">식</option>
                  <option value="박스">박스</option>
                </select>
              </div>
              <div>
                <label class="form-label" style="font-size:11.5px;">단가 (원)</label>
                <input type="number" id="ledger-input-price" class="form-control" value="0" min="0" step="100" style="font-size:12.5px; text-align:right;">
              </div>
            </div>

            <div style="background:var(--bg-subtle); padding:8px 12px; border-radius:6px; display:flex; justify-content:space-between; align-items:center; font-size:12.5px;">
              <span style="color:var(--text-secondary); font-weight:600;">합계 금액 (수량 × 단가):</span>
              <strong id="ledger-preview-total" style="color:var(--brand-dark); font-size:14px;">0원</strong>
            </div>

            <div>
              <label class="form-label" style="font-size:11.5px;">거래처 / 현장명</label>
              <input type="text" id="ledger-input-partner" class="form-control" placeholder="예: 영진목재 입고, 래미안 34평 현장 등" style="font-size:12.5px;">
            </div>

            <div>
              <label class="form-label" style="font-size:11.5px;">비고 / 메모</label>
              <input type="text" id="ledger-input-memo" class="form-control" placeholder="참고 사항 (선택)" style="font-size:12.5px;">
            </div>

            <button type="submit" class="btn-primary" id="btn-ledger-submit" style="margin-top:4px; padding:12px; font-size:14px; font-weight:800;">
              ➕ 수불부 수동 등록하기
            </button>
          </form>
        </div>

        <!-- 우측: 품목별 현재 재고 현황 + 수불부 내역 테이블 -->
        <div style="display:flex; flex-direction:column; gap:16px; min-width:0;">
          
          <!-- 품목별 현재고 요약 -->
          <div class="card">
            <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
              <div class="card-title">📊 품목별 현재 재고 현황 (실시간 자동 집계)</div>
            </div>
            <div style="overflow-x:auto;">
              <table class="admin-table" style="font-size:12px; width:100%;">
                <thead>
                  <tr>
                    <th>분류</th>
                    <th>품명 / 규격</th>
                    <th style="text-align:right;">총 입고</th>
                    <th style="text-align:right;">총 출고</th>
                    <th style="text-align:right;">현재고</th>
                    <th style="text-align:right;">최근단가</th>
                    <th style="text-align:right;">재고자산</th>
                  </tr>
                </thead>
                <tbody id="ledger-stock-tbody"></tbody>
              </table>
            </div>
          </div>

          <!-- 입출고 수불 내역 대장 -->
          <div class="card">
            <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div class="card-title">📒 입출고 수불 내역 대장</div>
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                <div style="display:flex; gap:4px;">
                  <button type="button" class="tool-chip active" data-ledger-filter="all">전체</button>
                  <button type="button" class="tool-chip" data-ledger-filter="in">📥 입고만</button>
                  <button type="button" class="tool-chip" data-ledger-filter="out">📤 출고만</button>
                </div>
                <input type="text" id="ledger-search-input" class="form-control" placeholder="품명·거래처·현장 검색..." style="width:170px; font-size:12px; padding:4px 8px;">
              </div>
            </div>

            <div style="overflow-x:auto;">
              <table class="admin-table" style="font-size:12px; width:100%;">
                <thead>
                  <tr>
                    <th style="width:90px;">일자</th>
                    <th style="width:65px; text-align:center;">구분</th>
                    <th>분류</th>
                    <th>품명 / 규격</th>
                    <th style="text-align:right;">수량</th>
                    <th style="text-align:right;">단가</th>
                    <th style="text-align:right;">금액</th>
                    <th>거래처 / 현장</th>
                    <th>비고</th>
                    <th style="width:76px; text-align:center;">관리</th>
                  </tr>
                </thead>
                <tbody id="ledger-entries-tbody"></tbody>
              </table>
            </div>
          </div>

        </div>
      </div>
    `;

    injectLedgerStyles();
  }

  function injectLedgerStyles() {
    if (document.getElementById('ledger-custom-styles')) return;
    const style = document.createElement('style');
    style.id = 'ledger-custom-styles';
    style.textContent = `
      .ledger-type-btn.active-in {
        background: #EFF6FF !important;
        border-color: #2563EB !important;
        color: #1D4ED8 !important;
      }
      .ledger-type-btn.active-out {
        background: #FEF2F2 !important;
        border-color: #DC2626 !important;
        color: #B91C1C !important;
      }
      @media (max-width: 1024px) {
        #ledger-layout-grid {
          grid-template-columns: 1fr !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function bindLedgerEvents() {
    // 입고/출고 토글
    const btnIn = document.getElementById('btn-type-in');
    const btnOut = document.getElementById('btn-type-out');
    const inpType = document.getElementById('ledger-input-type');

    function setLedgerType(t) {
      inpType.value = t;
      btnIn.classList.toggle('active-in', t === 'in');
      btnOut.classList.toggle('active-out', t === 'out');
    }

    if (btnIn) btnIn.onclick = () => setLedgerType('in');
    if (btnOut) btnOut.onclick = () => setLedgerType('out');

    // 빠른 품목 칩
    document.querySelectorAll('.ledger-quick-chip').forEach(chip => {
      chip.onclick = () => {
        const q = QUICK_ITEMS[parseInt(chip.dataset.quickIdx, 10)];
        if (!q) return;
        document.getElementById('ledger-input-category').value = q.category;
        document.getElementById('ledger-input-name').value = q.itemName;
        document.getElementById('ledger-input-unit').value = q.unit;
        document.getElementById('ledger-input-price').value = q.unitPrice;
        updatePreviewTotal();
        if (window.showToast) window.showToast(`'${q.itemName}' 기본 정보가 입력되었습니다.`);
      };
    });

    // 합계 미리보기
    const inpQty = document.getElementById('ledger-input-qty');
    const inpPrice = document.getElementById('ledger-input-price');
    function updatePreviewTotal() {
      const q = Number(inpQty.value) || 0;
      const p = Number(inpPrice.value) || 0;
      const el = document.getElementById('ledger-preview-total');
      if (el) el.innerText = `${Math.round(q * p).toLocaleString()}원`;
    }
    if (inpQty) inpQty.addEventListener('input', updatePreviewTotal);
    if (inpPrice) inpPrice.addEventListener('input', updatePreviewTotal);

    // 폼 제출 (신규 수동 등록 또는 수정 저장)
    const form = document.getElementById('ledger-manual-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const payload = {
          date: document.getElementById('ledger-input-date').value,
          type: document.getElementById('ledger-input-type').value,
          category: document.getElementById('ledger-input-category').value,
          itemName: document.getElementById('ledger-input-name').value.trim(),
          qty: Number(document.getElementById('ledger-input-qty').value) || 0,
          unit: document.getElementById('ledger-input-unit').value,
          unitPrice: Number(document.getElementById('ledger-input-price').value) || 0,
          partner: document.getElementById('ledger-input-partner').value.trim(),
          memo: document.getElementById('ledger-input-memo').value.trim()
        };

        if (!payload.itemName) {
          alert('품명/규격을 입력해주세요.');
          return;
        }
        if (payload.qty <= 0) {
          alert('수량은 0보다 커야 합니다.');
          return;
        }

        try {
          const url = editingEntryId ? `/api/ledger/${editingEntryId}` : '/api/ledger';
          const method = editingEntryId ? 'PATCH' : 'POST';
          const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          if (data.success) {
            if (window.showToast) {
              window.showToast(editingEntryId ? '✅ 수불 내역이 수정되었습니다.' : '✅ 수불부에 수동 등록되었습니다.');
            }
            resetLedgerForm();
            await loadLedgerData();
          } else {
            alert(data.message || '저장 실패');
          }
        } catch (err) {
          console.error(err);
          alert('서버 통신 중 오류가 발생했습니다.');
        }
      };
    }

    // 수정 취소
    const btnCancelEdit = document.getElementById('btn-ledger-cancel-edit');
    if (btnCancelEdit) {
      btnCancelEdit.onclick = () => resetLedgerForm();
    }

    // 필터 버튼
    document.querySelectorAll('[data-ledger-filter]').forEach(btn => {
      btn.onclick = () => {
        currentFilterType = btn.dataset.ledgerFilter;
        document.querySelectorAll('[data-ledger-filter]').forEach(b => b.classList.toggle('active', b === btn));
        renderEntriesTable();
      };
    });

    // 검색
    const searchInput = document.getElementById('ledger-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        currentSearchQuery = (e.target.value || '').trim().toLowerCase();
        renderEntriesTable();
      });
    }

    // CSV 내보내기
    const btnCsv = document.getElementById('btn-ledger-export-csv');
    if (btnCsv) btnCsv.onclick = exportLedgerCsv;

    // 전체 초기화
    const btnClearAll = document.getElementById('btn-ledger-clear-all');
    if (btnClearAll) {
      btnClearAll.onclick = async () => {
        if (!confirm('수불부의 모든 입출고 내역을 초기화(전체 삭제)하시겠습니까?')) return;
        await fetch('/api/ledger', { method: 'DELETE' });
        resetLedgerForm();
        await loadLedgerData();
        if (window.showToast) window.showToast('수불부 내역이 모두 초기화되었습니다.');
      };
    }
  }

  function resetLedgerForm() {
    editingEntryId = null;
    document.getElementById('ledger-form-title').innerHTML = '<span>✍️ 수불부 수동 입력</span>';
    document.getElementById('btn-ledger-submit').innerText = '➕ 수불부 수동 등록하기';
    document.getElementById('btn-ledger-cancel-edit').style.display = 'none';
    document.getElementById('ledger-input-name').value = '';
    document.getElementById('ledger-input-qty').value = '1';
    document.getElementById('ledger-input-price').value = '0';
    document.getElementById('ledger-input-partner').value = '';
    document.getElementById('ledger-input-memo').value = '';
    document.getElementById('ledger-preview-total').innerText = '0원';
  }

  async function loadLedgerData() {
    try {
      const res = await fetch('/api/ledger');
      const data = await res.json();
      if (data.success) {
        ledgerData = data;
        renderLedgerSummary();
        renderStockTable();
        renderEntriesTable();
      }
    } catch (err) {
      console.error('수불부 로드 실패:', err);
    }
  }

  function renderLedgerSummary() {
    const s = ledgerData.stats || {};
    document.getElementById('ledger-stat-in').innerText = `${(s.totalInAmount || 0).toLocaleString()}원 (${s.inCount || 0}건)`;
    document.getElementById('ledger-stat-out').innerText = `${(s.totalOutAmount || 0).toLocaleString()}원 (${s.outCount || 0}건)`;
    document.getElementById('ledger-stat-stock').innerText = `${(s.totalStockValue || 0).toLocaleString()}원 (${s.itemTypeCount || 0}종)`;
  }

  function renderStockTable() {
    const tbody = document.getElementById('ledger-stock-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const stocks = ledgerData.stocks || [];
    if (stocks.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-tertiary);">등록된 자재 재고 내역이 없습니다. 좌측에서 수동으로 입고·출고를 등록해보세요.</td></tr>`;
      return;
    }

    stocks.forEach(st => {
      const tr = document.createElement('tr');
      const stockColor = st.stockQty <= 0 ? '#DC2626' : '#059669';
      tr.innerHTML = `
        <td><span class="badge" style="background:var(--bg-subtle); color:var(--text-primary);">${escapeHtml(st.category)}</span></td>
        <td style="font-weight:700;">${escapeHtml(st.itemName)}</td>
        <td style="text-align:right; color:#2563EB; font-weight:600;">+${st.inQty} ${escapeHtml(st.unit)}</td>
        <td style="text-align:right; color:#DC2626; font-weight:600;">-${st.outQty} ${escapeHtml(st.unit)}</td>
        <td style="text-align:right; font-weight:800; color:${stockColor};">${st.stockQty} ${escapeHtml(st.unit)}</td>
        <td style="text-align:right;">${(st.lastUnitPrice || 0).toLocaleString()}원</td>
        <td style="text-align:right; font-weight:700;">${Math.max(0, Math.round(st.stockValue || 0)).toLocaleString()}원</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function renderEntriesTable() {
    const tbody = document.getElementById('ledger-entries-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    let entries = ledgerData.entries || [];
    if (currentFilterType !== 'all') {
      entries = entries.filter(e => e.type === currentFilterType);
    }
    if (currentSearchQuery) {
      entries = entries.filter(e =>
        (e.itemName || '').toLowerCase().includes(currentSearchQuery) ||
        (e.category || '').toLowerCase().includes(currentSearchQuery) ||
        (e.partner || '').toLowerCase().includes(currentSearchQuery) ||
        (e.memo || '').toLowerCase().includes(currentSearchQuery)
      );
    }

    if (entries.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:24px; color:var(--text-tertiary);">표시할 수불 내역이 없습니다.</td></tr>`;
      return;
    }

    entries.forEach(entry => {
      const tr = document.createElement('tr');
      const isIn = entry.type === 'in';
      const typeBadge = isIn
        ? `<span class="badge" style="background:#DBEAFE; color:#1E40AF; font-weight:700;">📥 입고</span>`
        : `<span class="badge" style="background:#FEE2E2; color:#991B1B; font-weight:700;">📤 출고</span>`;

      tr.innerHTML = `
        <td style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(entry.date)}</td>
        <td style="text-align:center;">${typeBadge}</td>
        <td style="font-size:11.5px;">${escapeHtml(entry.category)}</td>
        <td style="font-weight:700;">${escapeHtml(entry.itemName)}</td>
        <td style="text-align:right; font-weight:700; color:${isIn ? '#1D4ED8' : '#DC2626'};">${isIn ? '+' : '-'}${entry.qty} ${escapeHtml(entry.unit)}</td>
        <td style="text-align:right;">${(entry.unitPrice || 0).toLocaleString()}원</td>
        <td style="text-align:right; font-weight:700;">${(entry.totalAmount || 0).toLocaleString()}원</td>
        <td style="font-size:11.5px;">${escapeHtml(entry.partner || '-')}</td>
        <td style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(entry.memo || '-')}</td>
        <td style="text-align:center; white-space:nowrap;">
          <button type="button" class="btn-outline btn-sm btn-edit-ledger" style="padding:2px 6px; font-size:11px;" title="수정">✏️</button>
          <button type="button" class="btn-outline btn-sm btn-del-ledger" style="padding:2px 6px; font-size:11px; color:#EF4444; border-color:#FCA5A5;" title="삭제">🗑️</button>
        </td>
      `;

      tr.querySelector('.btn-edit-ledger').onclick = () => startEditEntry(entry);
      tr.querySelector('.btn-del-ledger').onclick = async () => {
        if (!confirm(`'${entry.itemName}' 내역을 삭제하시겠습니까?`)) return;
        await fetch(`/api/ledger/${entry.id}`, { method: 'DELETE' });
        await loadLedgerData();
        if (window.showToast) window.showToast('수불 내역이 삭제되었습니다.');
      };

      tbody.appendChild(tr);
    });
  }

  function startEditEntry(entry) {
    editingEntryId = entry.id;
    document.getElementById('ledger-form-title').innerHTML = '<span>✏️ 수불 내역 수정 중</span>';
    document.getElementById('btn-ledger-submit').innerText = '💾 수정 내용 저장하기';
    document.getElementById('btn-ledger-cancel-edit').style.display = 'inline-block';

    const t = entry.type === 'out' ? 'out' : 'in';
    document.getElementById('ledger-input-type').value = t;
    document.getElementById('btn-type-in').classList.toggle('active-in', t === 'in');
    document.getElementById('btn-type-out').classList.toggle('active-out', t === 'out');

    document.getElementById('ledger-input-date').value = entry.date || new Date().toISOString().slice(0, 10);
    document.getElementById('ledger-input-category').value = entry.category || '기타자재';
    document.getElementById('ledger-input-name').value = entry.itemName || '';
    document.getElementById('ledger-input-qty').value = entry.qty || 1;
    document.getElementById('ledger-input-unit').value = entry.unit || '개';
    document.getElementById('ledger-input-price').value = entry.unitPrice || 0;
    document.getElementById('ledger-input-partner').value = entry.partner || '';
    document.getElementById('ledger-input-memo').value = entry.memo || '';
    document.getElementById('ledger-preview-total').innerText = `${(entry.totalAmount || 0).toLocaleString()}원`;
  }

  function exportLedgerCsv() {
    const entries = ledgerData.entries || [];
    if (entries.length === 0) {
      alert('내보낼 수불 내역이 없습니다.');
      return;
    }
    const header = ['일자', '구분', '분류', '품명/규격', '수량', '단위', '단가', '합계금액', '거래처/현장', '비고'];
    const rows = entries.map(e => [
      e.date,
      e.type === 'in' ? '입고' : '출고',
      e.category,
      `"${(e.itemName || '').replace(/"/g, '""')}"`,
      e.qty,
      e.unit,
      e.unitPrice,
      e.totalAmount,
      `"${(e.partner || '').replace(/"/g, '""')}"`,
      `"${(e.memo || '').replace(/"/g, '""')}"`
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `피앙세가구_자재수불부_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  window.initLedgerView = initLedgerView;
})();
