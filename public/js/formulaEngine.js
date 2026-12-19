/**
 * - 공장 가구 산출식 및 원장(2220x2440mm) 자투리 극대화 절단 네스팅 엔진
 * 
 * [가구 산출식 핵심 공식]
 * 1. 붙박이장, 신발장: 높이 무관 자(300mm) 당 120,000원 (VAT 별도)
 * 2. 씽크대: m(1000mm) 당 250,000원 (VAT 별도), 상부장/하부장 별도 계산, 코너 중복(하부 600mm, 상부 350mm) 제외
 *    - EP (측면 마감판): 양끝 노출면 약 5장, 장당 50,000원
 * 3. 몰딩: 평균 3개, 개당 50,000원 / 걸레받이: 개당 30,000원 (일자 1개, 코너마다 1개씩 추가)
 * 4. 시공비:
 *    - 일반 가구(씽크대, 키큰장, 신발장): 실연장 m당 50,000원 (VAT 별도)
 *    - 붙박이장 시공비: 자(300mm)당 20,000원 (VAT 별도)
 * 5. 키큰장: 3개 장 복합 모듈, 폭 m 기준 적용, EP 1~2장(장당 100,000원)
 * 6. 상판 (인조대리석): m당 220,000원 (VAT 별도)
 * 7. 문짝 (도어): 개당 35,000원 (VAT 별도), 보통 600mm당 1개씩 적용
 * 8. 붙박이장 슬라이딩 도어: 선택 시 자당 추가 비용 (기본 자당 20,000원)
 * 
 * [원장(Raw Board) 네스팅 & 공장 원가 계산 규칙]
 * - 원목원장 규격: 2220 x 2440 mm (장당 보통 50,000원으로 계산)
 * - 원목원장으로는 문짝, EP, 몰딩을 만들지 않음! 오직 순수 가구 몸통(Carcase) 부재만 재단!
 * - 문짝은 완제품으로 별도 구매(사입)하며 원가 개당 약 20,000원(2만원)으로 계산
 * - EP 및 몰딩도 완제품 사입 자재로 원가 계산에 포함
 */

const RAW_BOARD_WIDTH = 2440;  // mm
const RAW_BOARD_HEIGHT = 2220; // mm
const SAW_KERF = 4;            // 톱날 두께 (mm)

// 프리셋 데이터
const FORMULA_PRESETS = {
  preset34: {
    name: '국민평형 34평 (주방 ㄱ자 + 키큰장 + 안방 붙박이장)',
    sinkShape: 'L',
    sinkMainW: 3000,
    sinkSubW: 1800,
    hasUpper: true,
    sinkEpCount: 5,
    moldingCount: 3,
    plinthCount: 2,
    tallW: 600,
    tallEpCount: 1,
    closetW: 3000, // 10자 (3000mm)
    closetInstallCostPerJa: 20000,
    closetIsSliding: false,
    closetSlidingExtraPerJa: 20000,
    shoeW: 0,
    hasCountertop: true,
    countertopPricePerM: 220000,
    doorPricePerPiece: 35000,
    rawBoardPrice: 50000, // 원장은 보통 5만원으로 계산
    doorPurchasePrice: 20000 // 문짝 별도 구매 원가 개당 2만원
  },
  presetStudio: {
    name: '소형 원룸 / 오피스텔 (일자 씽크대 + 현관 신발장)',
    sinkShape: 'I',
    sinkMainW: 1800,
    sinkSubW: 0,
    hasUpper: true,
    sinkEpCount: 3,
    moldingCount: 2,
    plinthCount: 1,
    tallW: 0,
    tallEpCount: 0,
    closetW: 0,
    closetInstallCostPerJa: 20000,
    closetIsSliding: false,
    closetSlidingExtraPerJa: 20000,
    shoeW: 900,
    hasCountertop: true,
    countertopPricePerM: 220000,
    doorPricePerPiece: 35000,
    rawBoardPrice: 50000,
    doorPurchasePrice: 20000
  },
  preset50: {
    name: '대형 50평 풀옵션 (주방 ㄷ자 + 대형 키큰장 + 붙박이장 12자 + 신발장 4자)',
    sinkShape: 'U',
    sinkMainW: 3600,
    sinkSubW: 2400,
    sinkSub2W: 1200,
    hasUpper: true,
    sinkEpCount: 6,
    moldingCount: 4,
    plinthCount: 3,
    tallW: 1200,
    tallEpCount: 2,
    closetW: 3600,
    closetInstallCostPerJa: 20000,
    closetIsSliding: true,
    closetSlidingExtraPerJa: 20000,
    shoeW: 1200,
    hasCountertop: true,
    countertopPricePerM: 220000,
    doorPricePerPiece: 35000,
    rawBoardPrice: 50000,
    doorPurchasePrice: 20000
  }
};

let currentFormulaState = {
  sinkShape: 'L',
  sinkMainW: 3000,
  sinkSubW: 1800,
  sinkSub2W: 1200,
  hasUpper: true,
  sinkEpCount: 5,
  moldingCount: 3,
  plinthCount: 2,
  tallW: 600,
  tallEpCount: 1,
  closetW: 3000,
  closetInstallCostPerJa: 20000,
  closetIsSliding: false,
  closetSlidingExtraPerJa: 20000,
  shoeW: 0,
  hasCountertop: true,
  countertopM: null,
  countertopPricePerM: 220000,
  doorCount: null,
  doorPricePerPiece: 35000,
  rawBoardPrice: 50000,        // 원장 보통 5만원
  doorPurchasePrice: 20000,    // 문짝 별도 구매 원가 개당 2만원
  edgeCostPerM: 800,
  hardwareBaseCost: 150000,
  installCostPerM: 50000
};

let currentNestingResult = null;
let currentActiveSheetIndex = 0;

/**
 * 1. 현장 표준 가구 산출식 계산 (규칙 1~8)
 */
function calculateStandardFormula(state) {
  // 1) 붙박이장 & 신발장 (자 당 120,000원, 1자 = 300mm)
  const closetJa = (state.closetW || 0) / 300;
  const closetCost = Math.round(closetJa * 120000);

  const shoeJa = (state.shoeW || 0) / 300;
  const shoeCost = Math.round(shoeJa * 120000);

  // 붙박이장 슬라이딩 도어 추가 비용
  const closetIsSliding = !!state.closetIsSliding;
  const closetSlidingExtraPerJa = state.closetSlidingExtraPerJa !== undefined ? state.closetSlidingExtraPerJa : 20000;
  const closetSlidingCost = (state.closetW > 0 && closetIsSliding) ? Math.round(closetJa * closetSlidingExtraPerJa) : 0;

  // 2) 씽크대 (m당 250,000원, 코너 중복 제외, 상부/하부 별도)
  let lowerM = 0;
  let upperM = 0;
  const mainM = (state.sinkMainW || 0) / 1000;
  const subM = (state.sinkSubW || 0) / 1000;
  const sub2M = (state.sinkSub2W || 0) / 1000;

  if (state.sinkShape === 'I') {
    lowerM = mainM;
    upperM = state.hasUpper ? mainM : 0;
  } else if (state.sinkShape === 'L') {
    lowerM = Math.max(0, mainM + Math.max(0, subM - 0.6));
    upperM = state.hasUpper ? Math.max(0, mainM + Math.max(0, subM - 0.35)) : 0;
  } else if (state.sinkShape === 'U') {
    lowerM = Math.max(0, mainM + Math.max(0, subM - 0.6) + Math.max(0, sub2M - 0.6));
    upperM = state.hasUpper ? Math.max(0, mainM + Math.max(0, subM - 0.35) + Math.max(0, sub2M - 0.35)) : 0;
  }

  const lowerCost = Math.round(lowerM * 250000);
  const upperCost = Math.round(upperM * 250000);
  const sinkBaseCost = lowerCost + upperCost;

  // EP (측면 마감판): 장당 50,000원
  const epCount = state.sinkEpCount !== undefined ? state.sinkEpCount : 5;
  const epCost = epCount * 50000;

  // 3) 몰딩 & 걸레받이
  const moldingCount = state.moldingCount !== undefined ? state.moldingCount : 3;
  const moldingCost = moldingCount * 50000;

  let plinthCount = state.plinthCount !== undefined ? state.plinthCount : 2;
  const plinthCost = plinthCount * 30000;

  // 4) 키큰장: 폭 m당 계산 (m당 250,000원 기준) + EP 1~2장(장당 100,000원)
  const tallM = (state.tallW || 0) / 1000;
  const tallBaseCost = Math.round(tallM * 250000);
  const tallEpCount = state.tallEpCount !== undefined ? state.tallEpCount : 1;
  const tallEpCost = tallEpCount * 100000;
  const tallCost = tallBaseCost + tallEpCost;

  // 5) 시공비 분리 산출
  const closetInstallCostPerJa = state.closetInstallCostPerJa !== undefined ? state.closetInstallCostPerJa : 20000;
  const closetInstallCost = (state.closetW > 0) ? Math.round(closetJa * closetInstallCostPerJa) : 0;

  const shoeM = (state.shoeW || 0) / 1000;
  const generalFurnitureM = lowerM + tallM + shoeM;
  const generalInstallCost = Math.round(generalFurnitureM * (state.installCostPerM || 50000));

  const totalInstallCost = generalInstallCost + closetInstallCost;
  const totalFurnitureM = generalFurnitureM + (closetJa * 0.3);

  // 6) 상판 (인조대리석): m당 220,000원 (VAT 별도)
  const hasCountertop = state.hasCountertop !== false;
  const countertopM = (state.countertopM !== null && state.countertopM !== undefined && state.countertopM >= 0) ? 
                      state.countertopM : lowerM;
  const countertopPricePerM = state.countertopPricePerM || 220000;
  const countertopCost = hasCountertop ? Math.round(countertopM * countertopPricePerM) : 0;

  // 7) 문짝 (도어): 개당 35,000원 (VAT 별도) - 보통 600mm당 1개씩 들어감
  const lowerDoors = Math.max(0, Math.round((lowerM * 1000) / 600));
  const upperDoors = state.hasUpper ? Math.max(0, Math.round((upperM * 1000) / 600)) : 0;
  const tallDoors = (state.tallW || 0) > 0 ? Math.max(1, Math.round((state.tallW || 0) / 600) * 3) : 0;
  const closetDoors = (state.closetW || 0) > 0 ? 
                      (closetIsSliding ? Math.max(2, Math.round((state.closetW || 0) / 1000)) : Math.max(1, Math.round((state.closetW || 0) / 600))) : 0;
  const shoeDoors = (state.shoeW || 0) > 0 ? Math.max(1, Math.round((state.shoeW || 0) / 600)) : 0;
  const autoCalculatedDoors = lowerDoors + upperDoors + tallDoors + closetDoors + shoeDoors;

  const doorCount = (state.doorCount !== null && state.doorCount !== undefined && state.doorCount >= 0) ?
                    state.doorCount : autoCalculatedDoors;
  const doorPricePerPiece = state.doorPricePerPiece || 35000;
  const doorCost = Math.round(doorCount * doorPricePerPiece);

  // 히든 후드 (씽크대가 있을 때만), 철거·폐기 (가구가 하나라도 있으면 기본 포함)
  const hoodPrice = state.hoodPrice !== undefined ? state.hoodPrice : 150000;
  const hoodCost = (state.hiddenHood && lowerM > 0) ? hoodPrice : 0;
  const hasFurniture = lowerM > 0 || tallM > 0 || closetJa > 0 || shoeJa > 0;
  const demolitionPrice = state.demolitionPrice !== undefined ? state.demolitionPrice : 200000;
  const demolitionCost = (state.demolition && hasFurniture) ? demolitionPrice : 0;

  // 품목별 합산 (공급가액, VAT 별도)
  const supplyTotal = closetCost + shoeCost + sinkBaseCost + epCost + moldingCost + plinthCost + tallCost + 
                      generalInstallCost + closetInstallCost + closetSlidingCost + countertopCost + doorCost +
                      hoodCost + demolitionCost;
  const vat = Math.round(supplyTotal * 0.1);
  const grandTotal = supplyTotal + vat;

  return {
    closetJa,
    closetCost,
    closetIsSliding,
    closetSlidingExtraPerJa,
    closetSlidingCost,
    shoeJa,
    shoeCost,
    lowerM,
    lowerCost,
    upperM,
    upperCost,
    sinkBaseCost,
    epCount,
    epCost,
    moldingCount,
    moldingCost,
    plinthCount,
    plinthCost,
    tallM,
    tallBaseCost,
    tallEpCount,
    tallEpCost,
    tallCost,
    generalFurnitureM,
    generalInstallCost,
    closetInstallCostPerJa,
    closetInstallCost,
    totalFurnitureM,
    installCost: totalInstallCost,
    totalInstallCost,
    hasCountertop,
    countertopM,
    countertopPricePerM,
    countertopCost,
    autoCalculatedDoors,
    lowerDoors,
    upperDoors,
    tallDoors,
    closetDoors,
    shoeDoors,
    doorCount,
    doorPricePerPiece,
    doorCost,
    hoodCost,
    demolitionCost,
    supplyTotal,
    vat,
    grandTotal
  };
}

/**
 * 2. 원장(2220 x 2440 mm) 기준 가구 부재 목록 생성
 * ★ 사용자 규칙: 원목원장으로 문짝, EP, 몰딩은 만들지 않음! 오직 순수 몸통(Carcase) 부재만 재단!
 */
function generateFurnitureParts(state) {
  const parts = [];

  const COLORS = {
    carcase: '#3B82F6',   // 측판/천지판 (파랑)
    shelf: '#10B981',     // 선반/인출판 (초록)
    back: '#8B5CF6',      // 백패널 (보라)
    filler: '#6B7280'     // 보강대/자투리활용 쫄대 (회색)
  };

  // 1) 씽크대 하부장 몸통 부재 (문짝, EP 제외)
  const lowerLen = (state.sinkShape === 'I') ? state.sinkMainW :
                   (state.sinkShape === 'L') ? (state.sinkMainW + Math.max(0, state.sinkSubW - 600)) :
                   (state.sinkMainW + Math.max(0, state.sinkSubW - 600) + Math.max(0, (state.sinkSub2W || 1200) - 600));
  
  const lowerBoxCount = Math.max(1, Math.round(lowerLen / 800));
  const boxW = Math.round(lowerLen / lowerBoxCount);

  for (let i = 0; i < lowerBoxCount; i++) {
    parts.push({ name: `하부장[${i+1}] 측판L`, w: 820, h: 580, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `하부장[${i+1}] 측판R`, w: 820, h: 580, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `하부장[${i+1}] 지판`, w: Math.min(boxW, 1100), h: 580, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `하부장[${i+1}] 선반`, w: Math.min(boxW, 1100), h: 540, color: COLORS.shelf, type: 'shelf' });
    parts.push({ name: `하부[${i+1}] 백패널`, w: 720, h: Math.min(boxW, 1100), color: COLORS.back, type: 'back' });
    parts.push({ name: `하부[${i+1}] 상부보강대1`, w: Math.min(boxW, 1100), h: 100, color: COLORS.filler, type: 'filler' });
    parts.push({ name: `하부[${i+1}] 상부보강대2`, w: Math.min(boxW, 1100), h: 100, color: COLORS.filler, type: 'filler' });
  }

  // 2) 씽크대 상부장 몸통 부재 (문짝, 몰딩 제외)
  if (state.hasUpper) {
    const upperBoxCount = lowerBoxCount;
    const uBoxW = boxW;
    for (let i = 0; i < upperBoxCount; i++) {
      parts.push({ name: `상부장[${i+1}] 측판L`, w: 700, h: 330, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `상부장[${i+1}] 측판R`, w: 700, h: 330, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `상부장[${i+1}] 천판`, w: Math.min(uBoxW, 1100), h: 330, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `상부장[${i+1}] 지판`, w: Math.min(uBoxW, 1100), h: 330, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `상부장[${i+1}] 선반`, w: Math.min(uBoxW, 1100), h: 310, color: COLORS.shelf, type: 'shelf' });
      parts.push({ name: `상부[${i+1}] 백패널`, w: 680, h: Math.min(uBoxW, 1100), color: COLORS.back, type: 'back' });
    }
  }

  // 3) 키큰장 몸통 부재 (문짝, 전장EP 제외)
  if (state.tallW > 0) {
    const tW = state.tallW;
    parts.push({ name: `키큰장 측판L`, w: 2150, h: 580, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `키큰장 측판R`, w: 2150, h: 580, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `키큰장 천판`, w: tW - 36, h: 580, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `키큰장 지판`, w: tW - 36, h: 580, color: COLORS.carcase, type: 'carcase' });
    for (let s = 1; s <= 3; s++) {
      parts.push({ name: `키큰장 고정선반${s}`, w: tW - 36, h: 560, color: COLORS.shelf, type: 'shelf' });
    }
    parts.push({ name: `키큰장 밥솥인출판`, w: tW - 40, h: 450, color: COLORS.shelf, type: 'shelf' });
    parts.push({ name: `키큰장 백패널`, w: 2100, h: tW - 4, color: COLORS.back, type: 'back' });
  }

  // 4) 붙박이장 몸통 부재 (문짝 제외, 레일목만 포함)
  if (state.closetW > 0) {
    const isSliding = !!state.closetIsSliding;
    const cBoxCount = Math.max(1, Math.round(state.closetW / 900));
    const cBoxW = Math.round(state.closetW / cBoxCount);
    for (let i = 0; i < cBoxCount; i++) {
      parts.push({ name: `붙박이[${i+1}] 측판L`, w: 2300, h: 580, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `붙박이[${i+1}] 측판R`, w: 2300, h: 580, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `붙박이[${i+1}] 천판`, w: cBoxW - 36, h: 580, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `붙박이[${i+1}] 지판`, w: cBoxW - 36, h: 580, color: COLORS.carcase, type: 'carcase' });
      parts.push({ name: `붙박이[${i+1}] 중선반`, w: cBoxW - 36, h: 560, color: COLORS.shelf, type: 'shelf' });
      parts.push({ name: `붙박이[${i+1}] 하선반`, w: cBoxW - 36, h: 560, color: COLORS.shelf, type: 'shelf' });
      parts.push({ name: `붙박이[${i+1}] 백패널`, w: 2260, h: cBoxW - 4, color: COLORS.back, type: 'back' });
    }

    if (isSliding) {
      // 슬라이딩 레일 지지 상하부 가이드목만 몸통 원장 재단
      parts.push({ name: `슬라이딩 상부 레일목`, w: state.closetW, h: 100, color: COLORS.filler, type: 'filler' });
      parts.push({ name: `슬라이딩 하부 레일목`, w: state.closetW, h: 100, color: COLORS.filler, type: 'filler' });
    }
  }

  // 5) 신발장 몸통 부재 (문짝 제외)
  if (state.shoeW > 0) {
    const sBoxW = state.shoeW;
    parts.push({ name: `신발장 측판L`, w: 2200, h: 350, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `신발장 측판R`, w: 2200, h: 350, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `신발장 천판`, w: sBoxW - 36, h: 350, color: COLORS.carcase, type: 'carcase' });
    parts.push({ name: `신발장 지판`, w: sBoxW - 36, h: 350, color: COLORS.carcase, type: 'carcase' });
    for (let k = 1; k <= 5; k++) {
      parts.push({ name: `신발장 선반${k}`, w: sBoxW - 36, h: 330, color: COLORS.shelf, type: 'shelf' });
    }
    parts.push({ name: `신발장 백패널`, w: 2160, h: sBoxW - 4, color: COLORS.back, type: 'back' });
  }

  // 6) 몸통 결합용 코너 보강 쫄대들 (원장 자투리 틈새 알뜰 활용)
  const fillerCount = Math.max(4, Math.round(lowerLen / 500));
  for (let f = 1; f <= fillerCount; f++) {
    parts.push({ name: `몸통 코너보강재${f}`, w: 600, h: 80, color: COLORS.filler, type: 'filler' });
    parts.push({ name: `하부 수평지지대${f}`, w: 450, h: 80, color: COLORS.filler, type: 'filler' });
  }

  return parts;
}

/**
 * 3. 2220 x 2440 mm 원장 2D 네스팅 알고리즘
 */
function nestPartsOnRawBoards(partsList, boardW = RAW_BOARD_WIDTH, boardH = RAW_BOARD_HEIGHT, kerf = SAW_KERF) {
  if (!partsList || partsList.length === 0) {
    const singleSheetArea = boardW * boardH;
    return {
      boardWidth: boardW,
      boardHeight: boardH,
      sheets: [{
        index: 1,
        width: boardW,
        height: boardH,
        placedParts: [],
        freeRects: [{ x: 0, y: 0, w: boardW, h: boardH }],
        usedArea: 0,
        yieldRate: 0,
        scrapArea: singleSheetArea,
        scrapRate: 0
      }],
      sheetCount: 0,
      singleSheetAreaM2: (singleSheetArea / 1000000).toFixed(4),
      totalRawBoardAreaM2: '0.00',
      totalPartsAreaM2: '0.00',
      overallYield: '0.0',
      overallScrapRate: '0.0'
    };
  }
  const sortedParts = [...partsList].map(p => {
    const w = Math.max(p.w, p.h);
    const h = Math.min(p.w, p.h);
    return { ...p, w, h, area: w * h };
  }).sort((a, b) => b.area - a.area);

  const sheets = [];
  const singleSheetArea = boardW * boardH;

  function createNewSheet() {
    return {
      index: sheets.length + 1,
      width: boardW,
      height: boardH,
      placedParts: [],
      freeRects: [{ x: 0, y: 0, w: boardW, h: boardH }]
    };
  }

  sheets.push(createNewSheet());

  sortedParts.forEach(part => {
    let placed = false;

    for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
      const sheet = sheets[sIdx];
      let bestRectIdx = -1;
      let bestShortSideFit = Infinity;
      let bestRotate = false;

      for (let rIdx = 0; rIdx < sheet.freeRects.length; rIdx++) {
        const fr = sheet.freeRects[rIdx];

        if (part.w + kerf <= fr.w && part.h + kerf <= fr.h) {
          const leftoverX = fr.w - (part.w + kerf);
          const leftoverY = fr.h - (part.h + kerf);
          const shortSideFit = Math.min(leftoverX, leftoverY);
          if (shortSideFit < bestShortSideFit) {
            bestShortSideFit = shortSideFit;
            bestRectIdx = rIdx;
            bestRotate = false;
          }
        }

        if (part.h + kerf <= fr.w && part.w + kerf <= fr.h) {
          const leftoverX = fr.w - (part.h + kerf);
          const leftoverY = fr.h - (part.w + kerf);
          const shortSideFit = Math.min(leftoverX, leftoverY);
          if (shortSideFit < bestShortSideFit) {
            bestShortSideFit = shortSideFit;
            bestRectIdx = rIdx;
            bestRotate = true;
          }
        }
      }

      if (bestRectIdx !== -1) {
        const fr = sheet.freeRects[bestRectIdx];
        const pw = bestRotate ? part.h : part.w;
        const ph = bestRotate ? part.w : part.h;

        sheet.placedParts.push({
          ...part,
          x: fr.x,
          y: fr.y,
          placedW: pw,
          placedH: ph,
          rotated: bestRotate
        });

        sheet.freeRects.splice(bestRectIdx, 1);

        const rightRect = {
          x: fr.x + pw + kerf,
          y: fr.y,
          w: fr.w - (pw + kerf),
          h: ph + kerf
        };
        const bottomRect = {
          x: fr.x,
          y: fr.y + ph + kerf,
          w: fr.w,
          h: fr.h - (ph + kerf)
        };

        if (rightRect.w > 40 && rightRect.h > 40) sheet.freeRects.push(rightRect);
        if (bottomRect.w > 40 && bottomRect.h > 40) sheet.freeRects.push(bottomRect);

        placed = true;
        break;
      }
    }

    if (!placed) {
      const newSheet = createNewSheet();
      const pw = (part.w <= boardW && part.h <= boardH) ? part.w : part.h;
      const ph = (part.w <= boardW && part.h <= boardH) ? part.h : part.w;

      newSheet.placedParts.push({
        ...part,
        x: 0,
        y: 0,
        placedW: pw,
        placedH: ph,
        rotated: pw !== part.w
      });

      newSheet.freeRects = [];
      const rightRect = { x: pw + kerf, y: 0, w: boardW - (pw + kerf), h: ph + kerf };
      const bottomRect = { x: 0, y: ph + kerf, w: boardW, h: boardH - (ph + kerf) };
      if (rightRect.w > 40 && rightRect.h > 40) newSheet.freeRects.push(rightRect);
      if (bottomRect.w > 40 && bottomRect.h > 40) newSheet.freeRects.push(bottomRect);

      sheets.push(newSheet);
    }
  });

  let totalPartsArea = 0;
  sheets.forEach(sheet => {
    sheet.usedArea = sheet.placedParts.reduce((acc, p) => acc + (p.placedW * p.placedH), 0);
    sheet.yieldRate = (sheet.usedArea / singleSheetArea) * 100;
    sheet.scrapArea = singleSheetArea - sheet.usedArea;
    sheet.scrapRate = 100 - sheet.yieldRate;
    totalPartsArea += sheet.usedArea;
  });

  const totalRawBoardArea = sheets.length * singleSheetArea;
  const overallYield = (totalPartsArea / totalRawBoardArea) * 100;
  const overallScrapRate = 100 - overallYield;

  return {
    boardWidth: boardW,
    boardHeight: boardH,
    sheets,
    sheetCount: sheets.length,
    singleSheetAreaM2: (singleSheetArea / 1000000).toFixed(4),
    totalRawBoardAreaM2: (totalRawBoardArea / 1000000).toFixed(2),
    totalPartsAreaM2: (totalPartsArea / 1000000).toFixed(2),
    overallYield: overallYield.toFixed(1),
    overallScrapRate: overallScrapRate.toFixed(1)
  };
}

/**
 * 4. 원장 기준 공장 제조 원가 및 마진율 비교 계산
 * ★ 원장 보통 5만원 계산 + 문짝 별도 구매(개당 2만원) + EP/몰딩 외주비 포함
 */
function calculateRawBoardCostComparison(standardQuote, nestingResult, state) {
  const sheetCount = nestingResult.sheetCount || 0;
  const boardUnitCost = state.rawBoardPrice || 50000; // 원장 보통 5만원
  const totalBoardCost = sheetCount * boardUnitCost;

  // 1) 문짝(도어) 완제품 별도 구매(사입) 비용: 개당 약 20,000원 (2만원)
  const doorPurchasePrice = state.doorPurchasePrice || 20000;
  const doorPurchaseCost = Math.round((standardQuote.doorCount || 0) * doorPurchasePrice);

  // 2) EP 및 몰딩/걸레받이 완제품 사입 비용 (원목원장 미제작 품목)
  const epUnitPurchase = 25000; // EP 장당 약 2.5만 매입
  const epPurchaseCost = ((standardQuote.epCount || 0) + (standardQuote.tallEpCount || 0)) * epUnitPurchase;
  const moldingUnitPurchase = 15000; // 몰딩/걸레받이 개당 약 1.5만 매입
  const moldingPurchaseCost = ((standardQuote.moldingCount || 0) + (standardQuote.plinthCount || 0)) * moldingUnitPurchase;
  const finishMaterialCost = epPurchaseCost + moldingPurchaseCost;

  // 3) 엣지 밴딩 비용 (몸통 부재 둘레 기준 m x 800원)
  const totalPartsArea = parseFloat(nestingResult.totalPartsAreaM2 || 0);
  const totalEdgeLenM = Math.round(totalPartsArea * 3.5);
  const totalEdgeCost = totalEdgeLenM * (state.edgeCostPerM || 800);

  // 4) 재단 및 가공 인건비 (원장 장당 약 20,000원)
  const cutProcessCost = sheetCount * 20000;

  // 5) 하드웨어 및 기본 부자재 (경첩, 볼레일, 피스 등)
  let hardwareCost = (sheetCount > 0 || (standardQuote.supplyTotal || 0) > 0) ? (state.hardwareBaseCost || 150000) : 0;
  if (standardQuote.closetIsSliding && (standardQuote.closetCost || 0) > 0) {
    hardwareCost += 60000; // 슬라이딩 댐퍼/알루미늄 레일 하드웨어 원가
  }

  // 6) 현장 시공비 (붙박이장 자당 2만 + 일반 가구 m당 5만)
  const installCost = standardQuote.totalInstallCost || 0;

  // 7) 외주 대리석 상판 납품 원가 (m당 약 130,000원)
  const countertopRawCost = (standardQuote.hasCountertop && (standardQuote.countertopM || 0) > 0) ? Math.round(standardQuote.countertopM * 130000) : 0;

  // 원장 기준 총 순제조 원가 (공급가 기준)
  const rawManufactureCost = (sheetCount === 0 && (standardQuote.supplyTotal || 0) === 0) ? 0 :
    (totalBoardCost + doorPurchaseCost + finishMaterialCost + totalEdgeCost + cutProcessCost + hardwareCost + installCost + countertopRawCost);
  const rawManufactureVat = Math.round(rawManufactureCost * 0.1);
  const rawManufactureTotal = rawManufactureCost + rawManufactureVat;

  // 표준 산출 견적가 (소비자 판매 공급가)
  const standardSupplyTotal = standardQuote.supplyTotal || 0;

  // 공장 이익(마진) 및 절감액 비교
  const profitAmount = (standardSupplyTotal > 0 || rawManufactureCost > 0) ? (standardSupplyTotal - rawManufactureCost) : 0;
  const profitMarginPercent = (standardSupplyTotal > 0 && rawManufactureCost > 0) ? ((profitAmount / standardSupplyTotal) * 100).toFixed(1) : 0;
  
  // 자투리 알뜰 활용으로 아낀 절감액
  const savedSheets = sheetCount > 0 ? Math.max(1, Math.round(sheetCount * (parseFloat(nestingResult.overallYield) / 100 > 0.85 ? 0.2 : 0.1))) : 0;
  const savedMaterialCost = savedSheets * boardUnitCost;

  return {
    sheetCount,
    boardUnitCost,
    totalBoardCost,
    doorPurchaseCost,
    doorPurchasePrice,
    finishMaterialCost,
    epPurchaseCost,
    moldingPurchaseCost,
    totalEdgeLenM,
    totalEdgeCost,
    cutProcessCost,
    hardwareCost,
    installCost,
    countertopRawCost,
    rawManufactureCost,
    rawManufactureVat,
    rawManufactureTotal,
    standardSupplyTotal,
    profitAmount,
    profitMarginPercent,
    savedSheets,
    savedMaterialCost
  };
}

/**
 * 5. 원장 2D 네스팅 배치도 인터랙티브 Canvas 렌더링
 */
function renderNestingCanvas(canvas, sheet, options = {}) {
  if (!canvas || !sheet) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;

  const rect = canvas.getBoundingClientRect();
  const width = rect.width || canvas.width || 800;
  const height = rect.height || canvas.height || 500;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, width, height);

  const margin = 24;
  const availW = width - margin * 2;
  const availH = height - margin * 2;
  const scale = Math.min(availW / RAW_BOARD_WIDTH, availH / RAW_BOARD_HEIGHT);

  const boardDrawW = RAW_BOARD_WIDTH * scale;
  const boardDrawH = RAW_BOARD_HEIGHT * scale;
  const startX = (width - boardDrawW) / 2;
  const startY = (height - boardDrawH) / 2;

  ctx.save();
  ctx.fillStyle = '#FEF3C7';
  ctx.fillRect(startX, startY, boardDrawW, boardDrawH);
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 2;
  ctx.strokeRect(startX, startY, boardDrawW, boardDrawH);

  ctx.strokeStyle = 'rgba(180, 83, 9, 0.15)';
  ctx.lineWidth = 0.8;
  for (let x = 500; x < RAW_BOARD_WIDTH; x += 500) {
    const gx = startX + x * scale;
    ctx.beginPath();
    ctx.moveTo(gx, startY);
    ctx.lineTo(gx, startY + boardDrawH);
    ctx.stroke();
  }
  for (let y = 500; y < RAW_BOARD_HEIGHT; y += 500) {
    const gy = startY + y * scale;
    ctx.beginPath();
    ctx.moveTo(startX, gy);
    ctx.lineTo(startX + boardDrawW, gy);
    ctx.stroke();
  }

  if (!sheet.placedParts || sheet.placedParts.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('현재 배치할 가구 부재가 없습니다.', startX + boardDrawW / 2, startY + boardDrawH / 2 - 12);
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('치수를 입력하세요.', startX + boardDrawW / 2, startY + boardDrawH / 2 + 12);
  }

  sheet.placedParts.forEach((part, idx) => {
    const px = startX + part.x * scale;
    const py = startY + part.y * scale;
    const pw = part.placedW * scale;
    const ph = part.placedH * scale;

    ctx.fillStyle = part.color || '#3B82F6';
    ctx.fillRect(px, py, pw, ph);

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1;
    ctx.strokeRect(px, py, pw, ph);

    if (pw > 35 && ph > 18) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      const text = `${part.name}`;
      const dimText = `${part.placedW}×${part.placedH}`;

      if (ph > 32) {
        ctx.fillText(text, px + pw / 2, py + ph / 2 - 6);
        ctx.font = '9px sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fillText(dimText, px + pw / 2, py + ph / 2 + 7);
      } else {
        ctx.fillText(`${part.name.substring(0, 6)}.. (${part.placedW})`, px + pw / 2, py + ph / 2);
      }
    }
  });

  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`2,440 mm (원장 가로)`, startX + boardDrawW / 2, startY - 8);

  ctx.save();
  ctx.translate(startX - 8, startY + boardDrawH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`2,220 mm (원장 세로)`, 0, 0);
  ctx.restore();

  ctx.restore();
}

/**
 * 6. 화면 입력 · 산출표 · 초기화
 *  - 입력칸은 data-fx="상태키" 로 연결
 *  - 단가(PRICE_KEYS)는 기기에 저장되고, 초기화해도 유지
 *  - 초기화/비우기 후 10초 동안 되돌리기 가능
 */
const PRICE_KEYS = ['countertopPricePerM', 'doorPricePerPiece', 'closetInstallCostPerJa', 'closetSlidingExtraPerJa', 'rawBoardPrice', 'doorPurchasePrice'];
const PRICE_DEFAULTS = { countertopPricePerM: 220000, doorPricePerPiece: 35000, closetInstallCostPerJa: 20000, closetSlidingExtraPerJa: 20000, rawBoardPrice: 50000, doorPurchasePrice: 20000 };
const PRICE_STORE = 'woodpecker.formulaPrices';
const AUTO_KEYS = ['countertopM', 'doorCount'];

const BLANK_GROUPS = {
  sink: { sinkShape: 'I', sinkMainW: 0, sinkSubW: 0, sinkSub2W: 0, hasUpper: true, sinkEpCount: 0, moldingCount: 0, plinthCount: 0, demolition: true, hiddenHood: false, doorId: '', doorName: '', doorColor: '', doorStyle: '' },
  tall: { tallW: 0, tallEpCount: 0 },
  closet: { closetW: 0, shoeW: 0, closetIsSliding: false },
  finish: { hasCountertop: true, countertopM: null, doorCount: null }
};
const GROUP_NAMES = { sink: '씽크대', tall: '키큰장', closet: '붙박이장·신발장', finish: '상판·문짝' };

function blankJob() {
  return Object.assign({}, BLANK_GROUPS.sink, BLANK_GROUPS.tall, BLANK_GROUPS.closet, BLANK_GROUPS.finish);
}

function loadPrices() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(PRICE_STORE) || '{}') || {}; } catch (e) { saved = {}; }
  const out = {};
  PRICE_KEYS.forEach(k => { out[k] = Number(saved[k]) > 0 ? Number(saved[k]) : PRICE_DEFAULTS[k]; });
  return out;
}

function savePrices() {
  const out = {};
  PRICE_KEYS.forEach(k => { out[k] = currentFormulaState[k]; });
  try { localStorage.setItem(PRICE_STORE, JSON.stringify(out)); } catch (e) { /* 저장 불가 환경 무시 */ }
}

function jobOnly(obj) {
  const out = { ...obj };
  PRICE_KEYS.forEach(k => delete out[k]);
  return out;
}

const fxView = () => document.getElementById('view-formula');

/* 모양별 마감재 수량: 보이는 면당 하나 (ㄷ자 3개씩, ㄱ자 2개씩, 일자는 아직 기준 없음) */
const FINISH_BY_SHAPE = { U: 3, L: 2 };
function applyShapeFinish(shape) {
  const n = FINISH_BY_SHAPE[shape];
  if (n === undefined) return;
  currentFormulaState.sinkEpCount = n;
  currentFormulaState.moldingCount = n;
  currentFormulaState.plinthCount = n;
}

/* 설정 화면의 히든 후드·철거 단가를 산출표에 반영 */
function applySettingPrices() {
  const app = window.woodpeckerApp;
  const st = (app && app.getSettings && app.getSettings()) || {};
  const hood = (st.fixedItems || []).find(fi => fi.id === 'item-hood');
  currentFormulaState.hoodPrice = hood ? (parseInt(hood.price, 10) || 0) : 150000;
  const demo = Number(st.demolitionPrice);
  currentFormulaState.demolitionPrice = (st.demolitionPrice !== undefined && st.demolitionPrice !== '' && demo >= 0) ? demo : 200000;
}

/* 도어 고르기 (도어 목록에서) */
let fxDoors = [];
async function loadFormulaDoors() {
  try {
    const res = await fetch('/api/doors');
    const json = await res.json();
    fxDoors = (json && json.doors) || [];
  } catch (e) { fxDoors = []; }
  renderDoorSelect();
}
function renderDoorSelect() {
  const sel = document.getElementById('fx-door');
  if (!sel) return;
  const esc = v => String(v || '').replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
  sel.innerHTML = '<option value="">도어 고르기 (나중에 정해도 됨)</option>' + fxDoors.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
  sel.value = currentFormulaState.doorId || '';
}
const fxMan = (n) => (n % 10000 === 0 ? `${n / 10000}만` : n.toLocaleString());
const fxWon = (n) => `${Math.round(n).toLocaleString()}원`;
const fxNum = (n, d) => Number(n.toFixed(d)).toString();

/* 되돌리기 */
let fxUndoSnapshot = null;
let fxUndoTimer = null;

function rememberForUndo(message) {
  fxUndoSnapshot = { ...currentFormulaState };
  const bar = document.getElementById('fx-undo');
  const text = document.getElementById('fx-undo-text');
  if (!bar) return;
  text.textContent = message;
  bar.hidden = false;
  clearTimeout(fxUndoTimer);
  fxUndoTimer = setTimeout(() => { bar.hidden = true; fxUndoSnapshot = null; }, 10000);
}

function undoLastClear() {
  if (!fxUndoSnapshot) return;
  currentFormulaState = fxUndoSnapshot;
  fxUndoSnapshot = null;
  clearTimeout(fxUndoTimer);
  const bar = document.getElementById('fx-undo');
  if (bar) bar.hidden = true;
  renderFormulaInputs(true);
  updateFormulaSimulation();
  if (typeof showToast === 'function') showToast('되돌렸습니다.');
}

/**
 * 6-1. 공장 산출식 전체 초기화 (단가는 유지)
 */
function resetFormulaState() {
  rememberForUndo('전체를 비웠습니다.');
  currentFormulaState = { ...currentFormulaState, ...blankJob() };
  currentActiveSheetIndex = 0;
  renderFormulaInputs(true);
  updateFormulaSimulation();
  const first = fxView()?.querySelector('[data-fx="sinkMainW"]');
  if (first) first.focus();
}

function clearFormulaGroup(group) {
  if (!BLANK_GROUPS[group]) return;
  rememberForUndo(group === 'finish' ? '상판·문짝을 자동 계산으로 돌렸습니다.' : `${GROUP_NAMES[group]}을(를) 비웠습니다.`);
  currentFormulaState = { ...currentFormulaState, ...BLANK_GROUPS[group] };
  renderFormulaInputs(true);
  updateFormulaSimulation();
}

/* 상태 → 입력칸 반영 (지금 입력 중인 칸은 건드리지 않음) */
function renderFormulaInputs(force) {
  const view = fxView();
  if (!view) return;
  const st = currentFormulaState;
  const auto = calculateStandardFormula(st);

  view.querySelectorAll('[data-fx]').forEach(el => {
    if (!force && document.activeElement === el) return;
    const key = el.dataset.fx;
    const v = st[key];
    if (el.dataset.autoField) {
      el.value = (v === null || v === undefined) ? '' : v;
      el.placeholder = key === 'countertopM' ? fxNum(auto.countertopM, 2) : String(auto.autoCalculatedDoors);
    } else if (PRICE_KEYS.includes(key)) {
      el.value = v;
    } else {
      el.value = v ? v : '';
    }
  });

  view.querySelectorAll('[data-fx-check]').forEach(el => { el.checked = !!st[el.dataset.fxCheck]; });
  view.querySelectorAll('#fx-sink-shape [data-shape]').forEach(b => b.classList.toggle('on', b.dataset.shape === st.sinkShape));
  view.querySelectorAll('[data-show]').forEach(box => { box.style.display = box.dataset.show.split(',').includes(st.sinkShape) ? '' : 'none'; });

  view.querySelectorAll('[data-hint]').forEach(h => {
    const mm = st[h.dataset.hint] || 0;
    if (!mm) { h.textContent = ''; return; }
    h.textContent = (h.dataset.hint === 'closetW' || h.dataset.hint === 'shoeW') ? `= ${fxNum(mm / 300, 1)}자` : `= ${fxNum(mm / 1000, 2)}m`;
  });

  view.querySelectorAll('[data-auto]').forEach(b => {
    const isAuto = st[b.dataset.auto] === null || st[b.dataset.auto] === undefined;
    b.textContent = isAuto ? '자동' : '직접 입력 · 자동으로';
    b.classList.toggle('manual', !isAuto);
  });

  const ct = view.querySelector('[data-fx="countertopM"]');
  if (ct) ct.disabled = !st.hasCountertop;

  const doorSel = document.getElementById('fx-door');
  if (doorSel && document.activeElement !== doorSel) doorSel.value = st.doorId || '';
  const note = document.getElementById('fx-finish-note');
  if (note) {
    note.textContent = st.sinkShape === 'I'
      ? '일자는 EP·몰딩·걸레받이 수량 기준이 아직 없어요. 현장에 맞게 직접 넣어주세요.'
      : `${st.sinkShape === 'U' ? 'ㄷ자' : 'ㄱ자'}: 보이는 면마다 1개씩, EP·몰딩·걸레받이 각 ${FINISH_BY_SHAPE[st.sinkShape]}개로 넣었어요. 필요하면 바꾸세요.`;
  }
  const won = n => `+${Math.round(n || 0).toLocaleString()}원`;
  const hp = document.getElementById('fx-hood-price');
  if (hp) hp.textContent = won(st.hoodPrice);
  const dp = document.getElementById('fx-demo-price');
  if (dp) dp.textContent = `${won(st.demolitionPrice)} · 기본 포함`;
}

/* 산출표 */
function formulaSheetRows(q) {
  const st = currentFormulaState;
  return [
    ['씽크대 하부장', `${fxNum(q.lowerM, 2)}m × 25만`, q.lowerCost],
    ['씽크대 상부장', `${fxNum(q.upperM, 2)}m × 25만`, q.upperCost],
    ['EP 측면마감', `${q.epCount}장 × 5만`, q.epCost],
    ['몰딩', `${q.moldingCount}개 × 5만`, q.moldingCost],
    ['걸레받이', `${q.plinthCount}개 × 3만`, q.plinthCost],
    ['키큰장', `${fxNum(q.tallM, 2)}m × 25만`, q.tallBaseCost],
    ['키큰장 EP', `${q.tallEpCount}장 × 10만`, q.tallEpCost],
    ['붙박이장', `${fxNum(q.closetJa, 1)}자 × 12만`, q.closetCost],
    ['슬라이딩 도어 추가', `${fxNum(q.closetJa, 1)}자 × ${fxMan(q.closetSlidingExtraPerJa)}`, q.closetSlidingCost],
    ['신발장', `${fxNum(q.shoeJa, 1)}자 × 12만`, q.shoeCost],
    ['상판', `${fxNum(q.countertopM, 2)}m × ${fxMan(q.countertopPricePerM)}`, q.countertopCost],
    [st.doorName ? `문짝 (${st.doorName})` : '문짝', `${q.doorCount}개 × ${fxMan(q.doorPricePerPiece)}`, q.doorCost],
    ['히든 후드', '1개', q.hoodCost],
    ['기존 가구 철거·폐기', '1식', q.demolitionCost],
    ['시공비 (일반 가구)', `${fxNum(q.generalFurnitureM, 2)}m × ${fxMan(st.installCostPerM || 50000)}`, q.generalInstallCost],
    ['시공비 (붙박이장)', `${fxNum(q.closetJa, 1)}자 × ${fxMan(q.closetInstallCostPerJa)}`, q.closetInstallCost]
  ].filter(r => r[2] > 0);
}

/* 지금 산출표를 가견적 자료로 (고객 저장 · 링크 · PNG · PDF 공용) */
function roughQuoteData() {
  const q = calculateStandardFormula(currentFormulaState);
  const app = window.woodpeckerApp;
  const settings = (app && app.getSettings && app.getSettings()) || {};
  const cust = (app && app.linkedCustomer && app.linkedCustomer()) || null;
  const d = new Date();
  return {
    company: { name: settings.companyName || '', phone: settings.companyPhone || '', address: settings.companyAddress || '' },
    customer: cust ? { name: cust.customer.name, phone: cust.customer.phone, address: cust.customer.address } : { name: '', phone: '', address: '' },
    date: `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`,
    rows: formulaSheetRows(q),
    supply: q.supplyTotal,
    vat: q.vat,
    grand: q.grandTotal
  };
}

function renderFormulaSheet(q) {
  const rows = formulaSheetRows(q);

  const body = document.getElementById('fx-sheet-body');
  if (body) {
    body.innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${fxWon(r[2])}</td></tr>`).join('');
  }
  const empty = document.getElementById('fx-sheet-empty');
  if (empty) empty.style.display = rows.length ? 'none' : '';

  const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  setText('std-supply-total', fxWon(q.supplyTotal));
  setText('std-vat-amount', fxWon(q.vat));
  setText('std-grand-total', fxWon(q.grandTotal));
  setText('fx-mobile-total-value', fxWon(q.grandTotal));
}

let formulaReady = false;

function initFormulaEngine() {
  const view = fxView();
  if (!view) return;
  // 화면을 다시 열 때는 입력값을 유지하고 다시 그리기만 한다
  if (formulaReady) {
    refreshRoughSend();
    renderFormulaInputs(true);
    updateFormulaSimulation();
    return;
  }
  formulaReady = true;
  currentFormulaState = { ...currentFormulaState, ...blankJob(), ...loadPrices() };

  const inputs = () => Array.from(view.querySelectorAll('input[data-fx]')).filter(el => !el.disabled && el.offsetParent !== null);

  view.querySelectorAll('input[data-fx]').forEach(el => {
    const key = el.dataset.fx;
    const isPrice = PRICE_KEYS.includes(key);
    el.addEventListener('input', () => {
      const raw = el.value.trim();
      if (el.dataset.autoField) {
        currentFormulaState[key] = raw === '' ? null : Math.max(0, parseFloat(raw) || 0);
      } else if (isPrice) {
        if (raw === '') return;
        currentFormulaState[key] = Math.max(0, parseInt(raw, 10) || 0);
        savePrices();
      } else {
        currentFormulaState[key] = Math.max(0, parseInt(raw, 10) || 0);
      }
      updateFormulaSimulation();
    });
    el.addEventListener('focus', () => el.select());
    el.addEventListener('blur', () => {
      if (isPrice && el.value.trim() === '') {
        currentFormulaState[key] = PRICE_DEFAULTS[key];
        savePrices();
        updateFormulaSimulation();
      }
      renderFormulaInputs(false);
    });
    // Enter → 다음 칸
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const list = inputs();
      const next = list[list.indexOf(el) + 1];
      if (next) next.focus(); else el.blur();
    });
  });

  view.querySelectorAll('[data-fx-check]').forEach(el => {
    el.addEventListener('change', () => {
      currentFormulaState[el.dataset.fxCheck] = el.checked;
      renderFormulaInputs(false);
      updateFormulaSimulation();
    });
  });

  view.querySelectorAll('#fx-sink-shape [data-shape]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentFormulaState.sinkShape = btn.dataset.shape;
      applyShapeFinish(btn.dataset.shape);
      renderFormulaInputs(true);
      updateFormulaSimulation();
    });
  });

  view.querySelectorAll('.fx-step [data-step]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = btn.parentElement.querySelector('input[data-fx]');
      const key = input.dataset.fx;
      currentFormulaState[key] = Math.max(0, (currentFormulaState[key] || 0) + Number(btn.dataset.step));
      renderFormulaInputs(true);
      updateFormulaSimulation();
    });
  });

  view.querySelectorAll('[data-auto]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      currentFormulaState[b.dataset.auto] = null;
      renderFormulaInputs(true);
      updateFormulaSimulation();
    });
  });

  view.querySelectorAll('[data-fx-clear]').forEach(b => b.addEventListener('click', () => clearFormulaGroup(b.dataset.fxClear)));

  const preset = document.getElementById('fx-preset');
  if (preset) {
    preset.addEventListener('change', () => {
      const p = FORMULA_PRESETS[preset.value];
      if (p) {
        rememberForUndo('예시 값을 넣었습니다.');
        applyFormulaPreset(p);
      }
      preset.value = '';
    });
  }

  const btnReset = document.getElementById('btn-reset-formula');
  if (btnReset) btnReset.addEventListener('click', resetFormulaState);

  const btnUndo = document.getElementById('fx-undo-btn');
  if (btnUndo) btnUndo.addEventListener('click', undoLastClear);

  const btnSyncStudio = document.getElementById('btn-sync-formula-from-studio');
  if (btnSyncStudio) btnSyncStudio.addEventListener('click', syncFormulaFromCurrentStudio);

  const mobileTotal = document.getElementById('fx-mobile-total');
  if (mobileTotal) {
    mobileTotal.addEventListener('click', () => document.getElementById('fx-sheet')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  const doorSel = document.getElementById('fx-door');
  if (doorSel) {
    doorSel.addEventListener('change', () => {
      const d = fxDoors.find(x => x.id === doorSel.value);
      currentFormulaState.doorId = d ? d.id : '';
      currentFormulaState.doorName = d ? d.name : '';
      currentFormulaState.doorColor = d ? d.colorHex : '';
      currentFormulaState.doorStyle = d ? d.style : '';
      updateFormulaSimulation();
    });
  }
  loadFormulaDoors();

  const drawBtn = document.getElementById('fx-draw');
  if (drawBtn) drawBtn.addEventListener('click', drawFromFormula);
  const poBtn = document.getElementById('fx-po-send');
  if (poBtn) poBtn.addEventListener('click', () => window.WFlow && window.WFlow.sendPo());

  bindRoughSend();
  renderFormulaInputs(true);
  updateFormulaSimulation();
}

/* 산출표 치수(모양·가로·날개) → 2D·3D 도면 자동 생성 */
function drawFromFormula() {
  const st = currentFormulaState;
  if (!st.sinkMainW && !(st.closetW > 0) && !(st.shoeW > 0)) {
    if (typeof showToast === 'function') showToast('씽크대·붙박이장·신발장 중 하나의 가로를 먼저 넣어주세요.');
    return;
  }
  const door = fxDoors.find(d => d.id === st.doorId);
  window.woodpeckerApp.drawFromDims({
    closetW: st.closetW || 0,
    closetSliding: !!st.closetIsSliding,
    shoeW: st.shoeW || 0,
    shape: st.sinkShape,
    width: st.sinkMainW,
    wing: st.sinkShape === 'I' ? 0 : (st.sinkShape === 'U' ? Math.max(st.sinkSubW || 0, st.sinkSub2W || 0) : (st.sinkSubW || 0)),
    hasUpper: !!st.hasUpper,
    hiddenHood: !!st.hiddenHood,
    demolition: !!st.demolition,
    door
  });
}
window.drawFromFormula = drawFromFormula;

/* 가견적 보내기: 링크(문자/복사) · PDF · PNG */
function roughLink() {
  const id = window.state && window.state.editingQuoteId;
  return id ? `${location.origin}/rough.html?id=${encodeURIComponent(id)}` : '';
}

function refreshRoughSend() {
  const cust = window.woodpeckerApp && window.woodpeckerApp.linkedCustomer && window.woodpeckerApp.linkedCustomer();
  const who = document.getElementById('fx-send-who');
  const note = document.getElementById('fx-send-note');
  const linked = !!(cust && window.state && window.state.editingQuoteId);
  if (who) who.textContent = linked ? `${cust.customer.name} 고객` : '고객을 고르면 링크를 보낼 수 있어요';
  if (note) note.textContent = linked ? (cust.customer.phone ? `문자는 ${cust.customer.phone} 으로 갑니다.` : '고객 휴대전화가 없어 문자는 못 보내요. 링크 복사를 쓰세요.') : '링크는 위에서 고객을 고른 뒤 보낼 수 있어요.';
  ['fx-send-sms', 'fx-send-copy'].forEach(id => { const b = document.getElementById(id); if (b) b.disabled = !linked; });
  const sms = document.getElementById('fx-send-sms');
  if (sms && linked && !cust.customer.phone) sms.disabled = true;
}

function bindRoughSend() {
  const saveBtn = document.getElementById('fx-save');
  if (saveBtn) saveBtn.onclick = onSaveClick;
  const toast = (m) => typeof showToast === 'function' && showToast(m);
  const needRows = () => {
    if (calculateStandardFormula(currentFormulaState).supplyTotal > 0) return true;
    toast('산출표에 치수를 먼저 넣어주세요.');
    return false;
  };
  const byId = (id) => document.getElementById(id);
  if (byId('fx-send-png')) byId('fx-send-png').onclick = () => { if (needRows()) window.RoughQuote.savePng(roughQuoteData()); };
  if (byId('fx-send-pdf')) byId('fx-send-pdf').onclick = () => { if (needRows()) window.RoughQuote.savePdf(roughQuoteData()); };
  if (byId('fx-send-copy')) byId('fx-send-copy').onclick = async () => {
    if (!needRows()) return;
    if (isRoughDirty() && !confirm('저장 안 한 변경이 있어요. 저장하고 링크를 복사할까요?')) return;
    try {
      await saveRoughNow();
      const link = roughLink();
      try { await navigator.clipboard.writeText(link); toast('링크를 복사했습니다.'); } catch (e) { prompt('아래 링크를 복사하세요.', link); }
    } catch (err) { alert(err.message); }
  };
  if (byId('fx-send-sms')) byId('fx-send-sms').onclick = async () => {
    if (!needRows()) return;
    const cust = window.woodpeckerApp.linkedCustomer();
    if (!cust || !cust.customer.phone) return;
    const data = roughQuoteData();
    const company = data.company.name || '';
    const text = `[${company}] ${cust.customer.name}님 가견적입니다.\n합계 ${data.grand.toLocaleString()}원 (VAT 포함)\n${roughLink()}`;
    const note = isRoughDirty() ? '\n\n(저장 안 한 변경이 있어 지금 값으로 저장한 뒤 보냅니다)' : '';
    if (!confirm(`${cust.customer.phone} 으로 아래 문자를 보낼까요?\n\n${text}${note}`)) return;
    try {
      await saveRoughNow();
      const res = await window.woodpeckerApp.sendSms(cust.customer.phone, text);
      alert(res.success ? '문자 발송이 접수되었습니다.' : (res.message || '문자 발송 실패'));
    } catch (err) { alert(err.message); }
  };
  refreshRoughSend();
}

/* 산출표 저장: 저장 버튼을 눌러야만 고객에 저장 (실수로 넣은 값이 박히지 않게) */
let roughSavedKey = '';
let saveAfterLink = false;

function roughPayload() {
  const data = roughQuoteData();
  return { formula: jobOnly(currentFormulaState), sheet: { rows: data.rows, supply: data.supply, vat: data.vat, grand: data.grand } };
}

function roughKey() {
  const id = window.state && window.state.editingQuoteId;
  return (id || '') + JSON.stringify(jobOnly(currentFormulaState));
}

function isRoughDirty() {
  if (!formulaReady) return false;
  if (window.state && window.state.editingQuoteId) return roughKey() !== roughSavedKey;
  return calculateStandardFormula(currentFormulaState).supplyTotal > 0;
}

function refreshSaveState() {
  const linked = !!(window.state && window.state.editingQuoteId);
  const dirty = isRoughDirty();
  const el = document.getElementById('fx-save-state');
  const btn = document.getElementById('fx-save');
  if (el) {
    el.textContent = !linked ? (dirty ? '저장 안 됨 · 고객을 고르면 저장할 수 있어요' : '') : (dirty ? '저장 안 됨' : '저장됨');
    el.classList.toggle('dirty', dirty);
  }
  if (btn) btn.classList.toggle('dirty', dirty);
}

async function saveRoughNow() {
  const id = window.state && window.state.editingQuoteId;
  if (!id) return false;
  const payload = roughPayload();
  const key = roughKey();
  if (key === roughSavedKey) return true;
  const res = await fetch('/api/quotes/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rough: { ...payload, savedAt: new Date().toISOString() } })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(json.message || '산출표 저장 실패');
  roughSavedKey = key;
  if (window.woodpeckerApp && window.woodpeckerApp.rememberQuote) window.woodpeckerApp.rememberQuote(json.quote);
  refreshSaveState();
  return true;
}

async function onSaveClick() {
  const toast = (m) => typeof showToast === 'function' && showToast(m);
  if (!(window.state && window.state.editingQuoteId)) {
    // 고객이 없으면 새 고객을 등록하고 그 고객에 저장 (기존 고객은 위 드롭다운에서 고르면 됨)
    toast('저장할 고객을 등록하세요. 기존 고객이면 위에서 고르세요.');
    saveAfterLink = true;
    if (window.CustomerHub) window.CustomerHub.openNew(made => window.CustomerHub.linkTo(made.id, 'formula'));
    return;
  }
  try {
    await saveRoughNow();
    const cust = window.woodpeckerApp.linkedCustomer();
    toast(`${cust ? cust.customer.name + ' 고객에 ' : ''}저장했습니다.`);
  } catch (err) { alert(err.message); }
}

window.addEventListener('beforeunload', (e) => {
  if (window.state && window.state.editingQuoteId && isRoughDirty()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

window.formulaDraft = {
  get: () => (formulaReady ? { ...currentFormulaState } : null),
  isDirty: () => !!(window.state && window.state.editingQuoteId) && isRoughDirty(),
  // 고객을 고르면 그 고객의 저장된 산출표로 바꾸기 (없으면 빈 산출표)
  // carryOver: 고객 없이 넣던 값이 있고 고른 고객에 저장된 산출표가 없으면, 그 값을 그대로 둠 (저장 버튼으로 저장)
  load(saved, quoteId, carryOver) {
    initFormulaEngine();
    const hasSaved = saved && Object.keys(saved).length > 0;
    const pendingSave = saveAfterLink;
    saveAfterLink = false;
    if (quoteId && carryOver && !hasSaved && calculateStandardFormula(currentFormulaState).supplyTotal > 0) {
      roughSavedKey = '';
      refreshRoughSend();
      refreshSaveState();
      if (pendingSave) {
        saveRoughNow().then(() => typeof showToast === 'function' && showToast('입력하던 산출표를 이 고객에 저장했습니다.'))
          .catch(err => alert(err.message));
      } else if (typeof showToast === 'function') {
        showToast('입력하던 값을 그대로 두었습니다. 저장을 눌러야 이 고객에 저장됩니다.');
      }
      return;
    }
    const legacy = hasSaved && saved.demolition === undefined ? { demolition: false } : {};
    currentFormulaState = { ...currentFormulaState, ...blankJob(), ...legacy, ...jobOnly(saved || {}) };
    applySettingPrices();
    renderFormulaInputs(true);
    roughSavedKey = quoteId ? roughKey() : '';
    updateFormulaSimulation();
    refreshRoughSend();
    if (document.getElementById('view-cost')?.style.display !== 'none' && costReady) updateCostView();
  },
  set(saved) {
    initFormulaEngine();
    currentFormulaState = { ...currentFormulaState, ...blankJob(), ...jobOnly(saved) };
    renderFormulaInputs(true);
    updateFormulaSimulation();
  }
};

/**
 * 예시 / 스케치 / 도면 값 넣기 (단가는 지금 값 유지, 상판·문짝은 자동)
 */
function applyFormulaPreset(preset) {
  if (!formulaReady) initFormulaEngine();
  currentFormulaState = { ...currentFormulaState, ...blankJob(), ...jobOnly(preset) };
  currentFormulaState.countertopM = null;
  currentFormulaState.doorCount = null;
  renderFormulaInputs(true);
  updateFormulaSimulation();
}

/**
 * 3D 스튜디오의 실제 발주 품목 치수를 공장 산출식으로 가져오기
 */
function syncFormulaFromCurrentStudio() {
  if (typeof state === 'undefined' || !state.items || state.items.length === 0) {
    if (typeof showToast === 'function') showToast('3D 도면에 등록된 품목이 없습니다.');
    return;
  }

  let closetW = 0;
  let shoeW = 0;
  let sinkShape = 'I';
  let sinkMainW = 0;
  let sinkSubW = 0;
  let sinkSub2W = 0;
  let tallW = 0;
  let hasUpper = true;

  state.items.forEach(item => {
    const spec = item.spec || {};
    const cat = item.category || spec.category || 'sink';
    const width = spec.totalWidth || 0;
    if (cat === 'wardrobe') {
      closetW += width;
    } else if (cat === 'shoe_cabinet') {
      shoeW += width;
    } else if (cat === 'tall_cabinet') {
      tallW += width;
    } else if (cat === 'sink') {
      const layout = spec.layoutType || 'straight';
      sinkShape = layout.startsWith('u') ? 'U' : (layout.startsWith('l') ? 'L' : 'I');
      sinkMainW += width;
      sinkSubW = sinkShape === 'I' ? 0 : (spec.sideLength || 0);
      sinkSub2W = sinkShape === 'U' ? (spec.sideLength || 0) : 0;
      hasUpper = spec.hasUpperCabinets !== false;
    }
  });

  rememberForUndo('도면 치수를 불러왔습니다.');
  // EP·몰딩·걸레받이 수량은 지금 입력값 유지
  const keep = { sinkEpCount: currentFormulaState.sinkEpCount, moldingCount: currentFormulaState.moldingCount, plinthCount: currentFormulaState.plinthCount, tallEpCount: currentFormulaState.tallEpCount };
  applyFormulaPreset({ ...keep, sinkShape, sinkMainW, sinkSubW, sinkSub2W, hasUpper, closetW, shoeW, tallW, closetIsSliding: false, hasCountertop: sinkMainW > 0 });
}

/**
 * 실시간 계산 → 산출표 갱신
 */
function updateFormulaSimulation() {
  applySettingPrices();
  const stdQuote = calculateStandardFormula(currentFormulaState);
  renderFormulaSheet(stdQuote);
  refreshSaveState();
  // 자동 계산 칸의 안내값(placeholder)과 힌트 갱신
  renderFormulaInputs(false);
}



/**
 * 7. 원가 화면 (원가·마진 + 원장 재단 배치) - 산출표 입력값 기준
 */
let costReady = false;

function initCostView() {
  initFormulaEngine();
  const view = document.getElementById('view-cost');
  if (!view) return;
  if (!costReady) {
    costReady = true;
    view.querySelectorAll('[data-cost-price]').forEach(el => {
      const key = el.dataset.costPrice;
      el.addEventListener('focus', () => el.select());
      el.addEventListener('input', () => {
        if (el.value.trim() === '') return;
        currentFormulaState[key] = Math.max(0, parseInt(el.value, 10) || 0);
        savePrices();
        updateCostView();
      });
      el.addEventListener('blur', () => {
        if (el.value.trim() === '') {
          currentFormulaState[key] = PRICE_DEFAULTS[key];
          savePrices();
          updateCostView();
        }
      });
    });
    view.querySelectorAll('[data-goto-view]').forEach(b => b.addEventListener('click', () => window.switchView && window.switchView(b.dataset.gotoView)));
    const prev = document.getElementById('btn-prev-raw-sheet');
    const next = document.getElementById('btn-next-raw-sheet');
    if (prev) prev.addEventListener('click', () => {
      if (currentNestingResult && currentActiveSheetIndex > 0) { currentActiveSheetIndex--; updateNestingCanvasView(); }
    });
    if (next) next.addEventListener('click', () => {
      if (currentNestingResult && currentActiveSheetIndex < currentNestingResult.sheets.length - 1) { currentActiveSheetIndex++; updateNestingCanvasView(); }
    });
    window.addEventListener('resize', () => {
      if (view.style.display !== 'none') updateNestingCanvasView();
    });
  }
  view.querySelectorAll('[data-cost-price]').forEach(el => {
    if (document.activeElement !== el) el.value = currentFormulaState[el.dataset.costPrice];
  });
  currentActiveSheetIndex = 0;
  updateCostView();
}

function updateCostView() {
  const st = currentFormulaState;
  const q = calculateStandardFormula(st);
  const parts = generateFurnitureParts(st);
  const nest = nestPartsOnRawBoards(parts, RAW_BOARD_WIDTH, RAW_BOARD_HEIGHT, SAW_KERF);
  currentNestingResult = nest;
  const c = calculateRawBoardCostComparison(q, nest, st);
  const hasJob = q.supplyTotal > 0;

  const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  const rows = [
    ['원장 자재', `${c.sheetCount}장 × ${fxMan(c.boardUnitCost)}`, c.totalBoardCost],
    ['문짝 매입', `${q.doorCount}개 × ${fxMan(c.doorPurchasePrice)}`, c.doorPurchaseCost],
    ['EP 매입', `${q.epCount + q.tallEpCount}장 × 2.5만`, c.epPurchaseCost],
    ['몰딩·걸레받이 매입', `${q.moldingCount + q.plinthCount}개 × 1.5만`, c.moldingPurchaseCost],
    ['재단·가공', `${c.sheetCount}장 × 2만`, c.cutProcessCost],
    ['엣지', `${c.totalEdgeLenM}m × 800`, c.totalEdgeCost],
    ['하드웨어·부자재', q.closetIsSliding ? '기본 15만 + 슬라이딩 6만' : '기본 15만', c.hardwareCost],
    ['시공비', '산출표 시공비와 동일', c.installCost],
    ['상판 매입', `${fxNum(q.countertopM, 2)}m × 13만`, c.countertopRawCost]
  ].filter(r => r[2] > 0);
  const body = document.getElementById('cost-body');
  if (body) body.innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${fxWon(r[2])}</td></tr>`).join('');

  const profit = `${c.profitAmount >= 0 ? '+' : ''}${fxWon(c.profitAmount)}`;
  setText('cost-total', fxWon(c.rawManufactureCost));
  setText('cost-supply', fxWon(q.supplyTotal));
  setText('cost-profit', profit);
  setText('cost-kpi-supply', fxWon(q.supplyTotal));
  setText('cost-kpi-cost', fxWon(c.rawManufactureCost));
  setText('cost-kpi-profit', profit);
  setText('cost-kpi-rate', `${c.profitMarginPercent}%`);
  setText('cost-kpi-sheets', `${c.sheetCount}장`);
  setText('nesting-sheet-count', `${nest.sheetCount}장`);
  setText('nesting-overall-yield', `${nest.overallYield}%`);
  setText('nesting-scrap-rate', `${nest.overallScrapRate}%`);
  setText('nesting-parts-count', `${parts.length}개`);
  const empty = document.getElementById('cost-empty');
  if (empty) empty.style.display = hasJob ? 'none' : '';

  if (currentActiveSheetIndex >= nest.sheets.length) currentActiveSheetIndex = 0;
  updateNestingCanvasView();
}

function updateNestingCanvasView() {
  const indicator = document.getElementById('raw-sheet-indicator');
  const canvas = document.getElementById('raw-nesting-canvas');
  if (!currentNestingResult || !currentNestingResult.sheets || !currentNestingResult.sheets.length) {
    if (indicator) indicator.textContent = '';
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const sheet = currentNestingResult.sheets[currentActiveSheetIndex];
  if (!canvas || !sheet) return;
  if (indicator) {
    indicator.textContent = sheet.placedParts.length
      ? `${sheet.index} / ${currentNestingResult.sheetCount || currentNestingResult.sheets.length}장 · 수율 ${sheet.yieldRate.toFixed(1)}%`
      : '';
  }
  renderNestingCanvas(canvas, sheet);
}

// 전역 및 모듈 내보내기
if (typeof window !== 'undefined') {
  window.initFormulaEngine = initFormulaEngine;
  window.initCostView = initCostView;
  window.roughQuoteData = roughQuoteData;
  window.saveRoughNow = saveRoughNow;
  window.calculateStandardFormula = calculateStandardFormula;
  window.nestPartsOnRawBoards = nestPartsOnRawBoards;
  window.calculateRawBoardCostComparison = calculateRawBoardCostComparison;
  window.resetFormulaState = resetFormulaState;
  window.applyFormulaPreset = applyFormulaPreset;
  window.FORMULA_PRESETS = FORMULA_PRESETS;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    initFormulaEngine,
    calculateStandardFormula,
    nestPartsOnRawBoards,
    calculateRawBoardCostComparison,
    resetFormulaState,
    applyFormulaPreset,
    FORMULA_PRESETS
  };
}
