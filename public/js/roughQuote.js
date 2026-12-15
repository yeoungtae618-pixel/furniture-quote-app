/**
 * roughQuote.js - 가견적서 이미지(PNG) · PDF 만들기
 * 관리자 화면과 고객용 가견적 페이지(/rough.html)에서 같이 쓴다.
 * data = { company: {name, phone, address}, customer: {name, phone, address}, date, rows: [[항목, 계산, 금액]], supply, vat, grand }
 */
(function () {
  const won = n => `${Math.round(Number(n) || 0).toLocaleString()}원`;
  const FONT = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  function drawCanvas(data) {
    const W = 1240;
    const pad = 80;
    const rowH = 64;
    const rows = data.rows || [];
    const H = 640 + Math.max(1, rows.length) * rowH + 360;
    const scale = 1;
    const c = document.createElement('canvas');
    c.width = W * scale;
    c.height = H * scale;
    const g = c.getContext('2d');
    g.scale(scale, scale);
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';

    const text = (t, x, y, size, weight, color, align) => {
      g.font = `${weight || 400} ${size}px ${FONT}`;
      g.fillStyle = color || '#18181B';
      g.textAlign = align || 'left';
      g.fillText(String(t == null ? '' : t), x, y);
    };
    const line = (y, color, width) => {
      g.strokeStyle = color || '#E4E4E7';
      g.lineWidth = width || 1;
      g.beginPath();
      g.moveTo(pad, y);
      g.lineTo(W - pad, y);
      g.stroke();
    };

    // 머리
    const co = data.company || {};
    const cu = data.customer || {};
    text(co.name || '', pad, 110, 30, 700, '#52525B');
    text('가견적서', pad, 175, 56, 800);
    text(data.date || '', W - pad, 110, 26, 500, '#71717A', 'right');
    line(240, '#18181B', 3);

    text('고객', pad, 300, 24, 600, '#71717A');
    text(`${cu.name || '-'} 님`, pad + 120, 300, 30, 700);
    if (cu.address) text(cu.address, pad + 120, 345, 24, 400, '#52525B');

    // 표
    let y = 430;
    g.fillStyle = '#F4F4F5';
    g.fillRect(pad, y - 32, W - pad * 2, 64);
    text('항목', pad + 24, y, 24, 600, '#52525B');
    text('계산', pad + 420, y, 24, 600, '#52525B');
    text('금액', W - pad - 24, y, 24, 600, '#52525B', 'right');
    y += 32;
    if (!rows.length) {
      y += rowH / 2;
      text('항목 없음', W / 2, y, 26, 400, '#A1A1AA', 'center');
      y += rowH / 2;
      line(y);
    }
    rows.forEach(r => {
      y += rowH / 2;
      text(r[0], pad + 24, y, 27, 600);
      text(r[1], pad + 420, y, 25, 400, '#52525B');
      text(won(r[2]), W - pad - 24, y, 27, 700, '#18181B', 'right');
      y += rowH / 2;
      line(y);
    });

    // 합계
    y += 60;
    text('공급가액', W - pad - 560, y, 26, 500, '#52525B');
    text(won(data.supply), W - pad - 24, y, 28, 700, '#18181B', 'right');
    y += 50;
    text('부가세 10%', W - pad - 560, y, 26, 500, '#52525B');
    text(won(data.vat), W - pad - 24, y, 28, 500, '#52525B', 'right');
    y += 40;
    g.strokeStyle = '#18181B';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(W - pad - 580, y);
    g.lineTo(W - pad, y);
    g.stroke();
    y += 50;
    text('합계 (VAT 포함)', W - pad - 560, y, 28, 700);
    text(won(data.grand), W - pad - 24, y, 40, 800, '#18181B', 'right');

    // 안내
    y += 90;
    text('※ 가견적입니다. 현장 실측 후 금액이 달라질 수 있습니다.', pad, y, 23, 400, '#71717A');
    const contact = [co.phone, co.address].filter(Boolean).join('  ·  ');
    if (contact) text(contact, pad, y + 44, 23, 400, '#A1A1AA');
    return c;
  }

  function download(href, name) {
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function fileName(data, ext) {
    const who = ((data.customer && data.customer.name) || '고객').replace(/[\\/:*?"<>|\s]+/g, '');
    return `가견적_${who}_${(data.date || '').replace(/[^0-9]/g, '')}.${ext}`;
  }

  function savePng(data) {
    const c = drawCanvas(data);
    c.toBlob(blob => {
      const url = URL.createObjectURL(blob);
      download(url, fileName(data, 'png'));
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, 'image/png');
  }

  // 이미지 한 장을 A4 폭 페이지에 넣은 PDF (외부 라이브러리 없이)
  function pdfFromCanvas(c) {
    const jpg = atob(c.toDataURL('image/jpeg', 0.92).split(',')[1]);
    const pageW = 595.28;
    const pageH = pageW * c.height / c.width;
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let len = 0;
    const push = (chunk) => {
      const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk;
      parts.push(bytes);
      len += bytes.length;
    };
    const img = new Uint8Array(jpg.length);
    for (let i = 0; i < jpg.length; i++) img[i] = jpg.charCodeAt(i);
    const content = `q ${pageW.toFixed(2)} 0 0 ${pageH.toFixed(2)} 0 0 cm /Im0 Do Q`;

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
    obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
    obj(4, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`);
      push(img);
      push('\nendstream');
    });
    obj(5, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    const xref = len;
    let table = 'xref\n0 6\n0000000000 65535 f \n';
    for (let i = 1; i <= 5; i++) table += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    push(table + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  function savePdf(data) {
    const url = URL.createObjectURL(pdfFromCanvas(drawCanvas(data)));
    download(url, fileName(data, 'pdf'));
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  window.RoughQuote = { drawCanvas, savePng, savePdf, pdfFromCanvas };
})();
