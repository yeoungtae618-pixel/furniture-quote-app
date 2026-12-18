// 이미지 저장 공용: 의미 없는 파일명 / 폰은 공유창(사진 저장) / PC는 다운로드
(function () {
  function randomName(ext) {
    const a = 'abcdefghjkmnpqrstuvwxyz23456789';
    let s = '';
    const r = new Uint8Array(10);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(r) : r.forEach((_, i) => { r[i] = Math.random() * 256; });
    r.forEach(n => { s += a[n % a.length]; });
    return `${s}.${ext}`;
  }
  function dataUrlToBlob(url) {
    const [head, body] = url.split(',');
    const mime = (head.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
    const bin = atob(body);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: mime });
  }
  function isMobile() {
    return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function showLongPress(blob) {
    const url = URL.createObjectURL(blob);
    const wrap = document.createElement('div');
    wrap.className = 'wp-saveimg';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;gap:12px;';
    wrap.innerHTML = '<div style="color:#fff;font-size:15px;font-weight:600;text-align:center">이미지를 꾹 눌러 “사진에 저장”을 누르세요</div>' +
      `<img src="${url}" style="max-width:100%;max-height:75vh;border-radius:6px;-webkit-touch-callout:default;user-select:auto">` +
      '<button type="button" style="padding:10px 28px;border-radius:20px;border:0;background:#fff;font-weight:700">닫기</button>';
    wrap.querySelector('button').onclick = () => { wrap.remove(); URL.revokeObjectURL(url); };
    document.body.appendChild(wrap);
  }
  // src: dataURL 문자열 또는 Blob
  async function save(src, ext) {
    const blob = typeof src === 'string' ? dataUrlToBlob(src) : src;
    const name = randomName(ext || (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg'));
    if (!isMobile()) { download(blob, name); return 'download'; }
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return 'share'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    }
    if (/^image\//.test(blob.type)) { showLongPress(blob); return 'longpress'; }
    download(blob, name); return 'download';
  }
  window.WPSaveImage = { save, randomName, dataUrlToBlob };
})();
