(function () {
  'use strict';

  const inp1 = document.getElementById('inp1');
  const inp2 = document.getElementById('inp2');
  const line1 = document.getElementById('line1');
  const line2 = document.getElementById('line2');
  const preview = document.getElementById('preview');
  const btnExport = document.getElementById('btnExport');
  const radios = document.querySelectorAll('input[name="dir"]');
  const leafCanvas = document.getElementById('leafLayer');

  const MAX_WORDS = 20;
  const DOC_GAP = 50;
  const LINE_GAP = 40;
  const FONT_MIN = 10;

  let currentDir = 'ngang';
  let fontLoaded = false;

  /* ============================================================
     FONT MÃ HOÁ — hourse.dll (AES-256-GCM + PBKDF2)
     ============================================================ */
  const FONT_SALT_HEX = '31d7f798c04ecdf06148608f9b86e8ff';
  const FONT_ITERATIONS = 210000;
  const _pwB64 = 'VHJhbkN1b25nQDIwMjUjRm9udFppbg==';

  function _getPassword() { return atob(_pwB64); }

  function hexToBytes(hex) {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(hex.substr(i * 2, 2), 16);
    }
    return out;
  }

  async function deriveKey(password, salt, iterations) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      'raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  }

  async function loadEncryptedFont() {
    try {
      const res = await fetch('hourse.dll', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = new Uint8Array(await res.arrayBuffer());

      if (buf.length < 48 ||
          buf[0] !== 0x48 || buf[1] !== 0x52 ||
          buf[2] !== 0x53 || buf[3] !== 0x32) {
        throw new Error('Sai định dạng hourse.dll (cần HRS2)');
      }

      const salt   = buf.slice(4, 20);
      const iv     = buf.slice(20, 32);
      const tag    = buf.slice(32, 48);
      const cipher = buf.slice(48);

      const combined = new Uint8Array(cipher.length + tag.length);
      combined.set(cipher, 0);
      combined.set(tag, cipher.length);

      const password = _getPassword();
      const cryptoKey = await deriveKey(password, salt, FONT_ITERATIONS);

      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        cryptoKey,
        combined
      );

      const fontFace = new FontFace('DienThe', plainBuf);
      await fontFace.load();
      document.fonts.add(fontFace);
      fontLoaded = true;
      return true;
    } catch (err) {
      console.error('Không giải mã được font:', err);
      fontLoaded = false;
      return false;
    }
  }

  /* ============================================================
     LOGIC VĂN BẢN
     ============================================================ */
  function countWords(str) {
    return str.trim().split(/\s+/).filter(Boolean).length;
  }
  function clampWords(str) {
    const trimmed = str.trim();
    if (!trimmed) return '';
    const words = trimmed.split(/\s+/);
    if (words.length <= MAX_WORDS) return trimmed;
    return words.slice(0, MAX_WORDS).join(' ');
  }

  let limitWarned = false;
  function handleInput(input) {
    const raw = input.value;
    const words = raw.trim() ? raw.trim().split(/\s+/) : [];
    if (words.length > MAX_WORDS) {
      input.value = clampWords(raw);
      const len = input.value.length;
      input.setSelectionRange(len, len);
      if (!limitWarned) {
        limitWarned = true;
        showToast('Tối đa 20 chữ. Đã giữ lại 20 chữ đầu tiên.');
        setTimeout(() => { limitWarned = false; }, 2500);
      }
    }
    updateText();
  }

  /* ============================================================
     FILL LINE
     ============================================================ */
  function fillLine(el, text, isVertical, fontSize) {
    el.innerHTML = '';
    el.style.transform = 'none';
    el.style.display = 'flex';
    el.style.flexDirection = 'column';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.whiteSpace = 'nowrap';
    el.style.lineHeight = '1.15';
    el.style.fontSize = fontSize + 'px';
    el.style.fontFamily = "'DienThe', 'Noto Serif', serif";
    el.style.fontWeight = 'normal';
    el.style.color = '#000';
    el.style.gap = isVertical ? (fontSize * 0.05) + 'px' : '0';

    const raw = (text || '').trim();
    if (!raw) return;

    if (!isVertical) {
      el.textContent = raw;
      return;
    }

    raw.split(/\s+/).forEach(w => {
      const sp = document.createElement('span');
      sp.textContent = w;
      sp.style.display = 'block';
      sp.style.whiteSpace = 'nowrap';
      sp.style.lineHeight = '1.15';
      el.appendChild(sp);
    });
  }

  /* ============================================================
     ĐO KÍCH THƯỚC TỰ NHIÊN
     ============================================================ */
  function measureNatural(text, isVertical, fontSize) {
    if (!text || !text.trim()) return { w: 0, h: 0 };

    const probe = document.createElement('div');
    Object.assign(probe.style, {
      position: 'fixed',
      left: '-99999px',
      top: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      maxWidth: 'none',
      maxHeight: 'none',
      width: 'auto',
      height: 'auto'
    });
    document.body.appendChild(probe);
    fillLine(probe, text, isVertical, fontSize);

    void probe.offsetHeight;
    let w = probe.scrollWidth || probe.offsetWidth || 0;
    let h = probe.scrollHeight || probe.offsetHeight || 0;

    const kids = probe.children;
    for (let i = 0; i < kids.length; i++) {
      const r = kids[i].getBoundingClientRect();
      if (r.width > w) w = r.width;
    }
    if (!isVertical && probe.firstChild && probe.firstChild.nodeType === 3) {
      const range = document.createRange();
      range.selectNodeContents(probe);
      const rect = range.getBoundingClientRect();
      if (rect.width > w) w = rect.width;
      if (rect.height > h) h = rect.height;
    }

    document.body.removeChild(probe);
    return { w, h };
  }

  /* ============================================================
     HIỂN THỊ TRÊN WEB
     ============================================================ */
  function fitBothLines() {
    const isNgang = currentDir === 'ngang';
    const isVertical = !isNgang;
    const baseFont = isNgang ? 110 : 60;

    const s1 = measureNatural(inp1.value || '', isVertical, baseFont);
    const s2 = measureNatural(inp2.value || '', isVertical, baseFont);

    const cs = getComputedStyle(preview);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const availW = Math.max(100, preview.clientWidth - padL - padR);
    const availH = Math.max(100, preview.clientHeight - padT - padB);

    let maxW, maxH;
    if (isNgang) {
      maxW = availW;
      maxH = Math.max(40, (availH - LINE_GAP) / 2);
    } else {
      maxW = Math.max(40, (availW - DOC_GAP) / 2);
      maxH = availH;
    }

    const r1 = (s1.w > 0 && s1.h > 0) ? Math.min(maxW / s1.w, maxH / s1.h) : Infinity;
    const r2 = (s2.w > 0 && s2.h > 0) ? Math.min(maxW / s2.w, maxH / s2.h) : Infinity;
    let ratio = Math.min(r1, r2);
    if (!isFinite(ratio) || ratio <= 0) ratio = 1;

    let finalFont = baseFont * ratio;
    if (!isFinite(finalFont) || finalFont < FONT_MIN) finalFont = FONT_MIN;

    fillLine(line1, inp1.value || '', isVertical, finalFont);
    fillLine(line2, inp2.value || '', isVertical, finalFont);
  }

  function fitAll() {
    requestAnimationFrame(() => {
      fitBothLines();
      requestAnimationFrame(() => fitBothLines());
    });
  }

  function updateText() {
    fitAll();
  }

  function applyDirection(dir) {
    currentDir = dir;
    preview.classList.remove('dir-ngang', 'dir-doc');
    preview.classList.add('dir-' + dir);
    fitAll();
  }

  radios.forEach(r => {
    r.addEventListener('change', () => { if (r.checked) applyDirection(r.value); });
  });

  inp1.addEventListener('input', () => handleInput(inp1));
  inp2.addEventListener('input', () => handleInput(inp2));

  function handlePaste(e, input) {
    const paste = (e.clipboardData || window.clipboardData).getData('text');
    if (!paste) return;
    e.preventDefault();
    const before = input.value.slice(0, input.selectionStart);
    const after = input.value.slice(input.selectionEnd);
    const merged = before + paste + after;
    const clamped = clampWords(merged);
    input.value = clamped;
    if (countWords(merged) > MAX_WORDS) {
      showToast('Tối đa 20 chữ. Đã giữ lại 20 chữ đầu tiên.');
    }
    const len = input.value.length;
    input.setSelectionRange(len, len);
    updateText();
  }
  inp1.addEventListener('paste', (e) => handlePaste(e, inp1));
  inp2.addEventListener('paste', (e) => handlePaste(e, inp2));

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fitAll, 120);
  });
  window.addEventListener('orientationchange', () => setTimeout(fitAll, 250));

  /* ============================================================
     XUẤT PNG — VẼ CANVAS TRỰC TIẾP
     Sửa: 2 cột dọc gần nhau (hệ số fontSize), logo canh giữa chữ
     ============================================================ */
  async function exportPNG() {
    if (document.fonts && document.fonts.load) {
      try {
        await document.fonts.load('100px DienThe');
        await document.fonts.ready;
      } catch (e) {}
    }

    fitBothLines();
    await new Promise(r => requestAnimationFrame(r));

    const pRect = preview.getBoundingClientRect();
    const W = Math.round(pRect.width);
    const H = Math.round(pRect.height);
    if (W < 10 || H < 10) {
      alert('Khung xem trước chưa sẵn sàng. Vui lòng thử lại.');
      return;
    }

    const cs = getComputedStyle(preview);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const DPR = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    const ctx = canvas.getContext('2d');
    ctx.scale(DPR, DPR);

    const text1 = (inp1.value || '').trim();
    const text2 = (inp2.value || '').trim();

    // Lấy cỡ font thực tế từ web
    const renderedFont1 = parseFloat(getComputedStyle(line1).fontSize) || 0;
    const renderedFont2 = parseFloat(getComputedStyle(line2).fontSize) || 0;
    let fontSize;
    if (renderedFont1 > 0 && renderedFont2 > 0) {
      fontSize = Math.min(renderedFont1, renderedFont2);
    } else if (renderedFont1 > 0) {
      fontSize = renderedFont1;
    } else if (renderedFont2 > 0) {
      fontSize = renderedFont2;
    } else {
      fontSize = currentDir === 'ngang' ? 80 : 50;
    }
    if (!isFinite(fontSize) || fontSize < FONT_MIN) fontSize = FONT_MIN;

    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `normal ${fontSize}px "DienThe", "Noto Serif", serif`;

    const isNgang = currentDir === 'ngang';

    const drawHoriz = (text, cx, cy) => {
      if (!text) return;
      ctx.fillText(text, cx, cy);
    };

    const drawVert = (text, cx, cyTop, lineH) => {
      if (!text) return 0;
      const words = text.split(/\s+/).filter(Boolean);
      let y = cyTop + lineH / 2;
      for (const w of words) {
        ctx.fillText(w, cx, y);
        y += lineH;
      }
      return words.length * lineH;
    };

    if (isNgang) {
      const lineH = fontSize * 1.15;
      const totalH = lineH * 2 + LINE_GAP;
      const startY = padT + (innerH - totalH) / 2 + lineH / 2;
      const cx = padL + innerW / 2;

      drawHoriz(text1, cx, startY);
      drawHoriz(text2, cx, startY + lineH + LINE_GAP);
    } else {
            /* 2 CỘT DỌC — canh từ tâm ảnh ra 2 bên, colGap là khoảng cách thật giữa 2 cột */
      const VERT_COL_GAP_FACTOR = 1.8;
      const colGap = Math.max(16, Math.round(fontSize * VERT_COL_GAP_FACTOR));

      const centerX = padL + innerW / 2;
      const cx1 = centerX - colGap / 2;
      const cx2 = centerX + colGap / 2;

      const words1 = text1.split(/\s+/).filter(Boolean);
      const words2 = text2.split(/\s+/).filter(Boolean);
      const lineH = fontSize * 1.15;
      const h1 = words1.length * lineH;
      const h2 = words2.length * lineH;

      drawVert(text1, cx1, padT + (innerH - h1) / 2, lineH);
      drawVert(text2, cx2, padT + (innerH - h2) / 2, lineH);
    }

    /* ---------- Logo FontZin ở trên, chữ "Nguồn FontZin" căn giữa dưới logo ---------- */
    const logoSize = Math.max(48, Math.round(W * 0.075));
    const logoMargin = Math.max(10, Math.round(W * 0.02));
    const logoTextSize = Math.max(12, Math.round(logoSize * 0.24));
    const textGap = Math.max(4, Math.round(logoSize * 0.08));
    const textFont = `600 ${logoTextSize}px "Noto Serif", serif`;

    // Tâm ngang của khối logo (để canh giữa chữ bên dưới)
    const logoCenterX = W - logoMargin - logoSize / 2;

    try {
      const img = await loadImage('fontzin.webp');
      const ratioImg = img.height / img.width;
      const logoDrawH = logoSize * ratioImg;

      const blockH = logoDrawH + textGap + logoTextSize;
      const topY = H - logoMargin - blockH;
      const lx = W - logoMargin - logoSize;

      ctx.drawImage(img, lx, topY, logoSize, logoDrawH);

      // Chữ căn giữa theo tâm logo, nằm dưới logo
      ctx.font = textFont;
      ctx.fillStyle = '#000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('Nguồn FontZin', logoCenterX, H - logoMargin);
    } catch (e) {
      console.warn('Không vẽ được logo FontZin:', e);
      // Fallback: chỉ vẽ chữ, canh giữa theo vị trí tâm logo
      ctx.font = textFont;
      ctx.fillStyle = '#000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('Nguồn FontZin', logoCenterX, H - logoMargin);
    }

    try {
      const dataURL = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataURL;
      a.download = `chu-viet-${currentDir === 'ngang' ? 'ngang' : 'doc'}-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('Đã xuất PNG (đúng kích thước khung).');
    } catch (err) {
      console.error(err);
      alert('Xuất ảnh thất bại: ' + err.message);
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  btnExport.addEventListener('click', exportPNG);

  /* ============================================================
     HIỆU ỨNG LÁ CÂY RƠI
     ============================================================ */
  const LeafFX = (function () {
    const canvas = leafCanvas;
    if (!canvas) return { start() {}, stop() {} };
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, dpr = 1, leaves = [], rafId = null, spawnTimer = null, running = false, lastT = 0;
    const LEAF_COLORS = ['#2e7d32','#388e3c','#43a047','#1b5e20','#558b2f','#7cb342','#8bc34a','#c0ca33','#afb42b','#d4b106'];

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function rand(a, b) { return a + Math.random() * (b - a); }
    function createLeaf() {
      const r = Math.random(); let sx, sy, vx, vy;
      if (r < 0.4) { sx = rand(0, W); sy = -rand(20, 80); vx = rand(-18, 18); vy = rand(28, 58); }
      else if (r < 0.7) { sx = -rand(20, 120); sy = rand(-40, H * 0.25); vx = rand(35, 70); vy = rand(24, 50); }
      else { sx = W + rand(20, 120); sy = rand(-40, H * 0.25); vx = -rand(35, 70); vy = rand(24, 50); }
      const size = rand(14, 26);
      return { x: sx, y: sy, vx, vy, size, rot: rand(0, Math.PI * 2), vrot: rand(-1.4, 1.4),
        swayAmp: rand(10, 26), swayFreq: rand(0.8, 1.8), swayPhase: rand(0, Math.PI * 2),
        age: 0, life: rand(7, 12), color: LEAF_COLORS[(Math.random() * LEAF_COLORS.length) | 0],
        alpha: rand(0.75, 0.95), curve: rand(-0.35, 0.35), aspect: rand(0.42, 0.62) };
    }
    function drawLeaf(l) {
      const s = l.size, w = s * l.aspect, h = s;
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot); ctx.globalAlpha = l.alpha;
      ctx.beginPath(); ctx.moveTo(0, -h / 2);
      ctx.bezierCurveTo(w * 0.9 + l.curve * s, -h * 0.25, w * 0.9 + l.curve * s, h * 0.25, 0, h / 2);
      ctx.bezierCurveTo(-w * 0.9 + l.curve * s, h * 0.25, -w * 0.9 + l.curve * s, -h * 0.25, 0, -h / 2);
      ctx.closePath(); ctx.fillStyle = l.color; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = Math.max(1, s * 0.045);
      ctx.beginPath(); ctx.moveTo(0, -h / 2 + 1);
      ctx.quadraticCurveTo(l.curve * s * 0.6, 0, 0, h / 2 - 1); ctx.stroke(); ctx.restore();
    }
    function updateAndDraw(dt) {
      ctx.clearRect(0, 0, W, H);
      for (let i = leaves.length - 1; i >= 0; i--) {
        const l = leaves[i]; l.age += dt;
        const sway = Math.sin(l.age * l.swayFreq * 2 + l.swayPhase) * l.swayAmp;
        l.x += (l.vx + sway * 0.35) * dt; l.y += l.vy * dt; l.rot += l.vrot * dt;
        if (l.y > H + 60 || l.x < -100 || l.x > W + 100 || l.age > l.life) { leaves.splice(i, 1); continue; }
        drawLeaf(l);
      }
    }
    function loop(t) {
      if (!running) return;
      if (!lastT) lastT = t;
      const dt = Math.min((t - lastT) / 1000, 0.05); lastT = t;
      updateAndDraw(dt); rafId = requestAnimationFrame(loop);
    }
    function spawnWave() {
      const n = 2 + ((Math.random() * 3) | 0);
      for (let i = 0; i < n; i++) setTimeout(() => { if (running) leaves.push(createLeaf()); }, i * rand(150, 420));
    }
    function scheduleNextWave() {
      const delay = rand(1800, 3800);
      spawnTimer = setTimeout(() => { if (!running) return; spawnWave(); scheduleNextWave(); }, delay);
    }
    function start() {
      if (running) return;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      running = true; resize(); leaves = []; lastT = 0;
      window.addEventListener('resize', resize);
      rafId = requestAnimationFrame(loop);
      spawnWave(); scheduleNextWave();
    }
    function stop() {
      running = false; if (rafId) cancelAnimationFrame(rafId);
      if (spawnTimer) clearTimeout(spawnTimer);
      rafId = null; spawnTimer = null;
      window.removeEventListener('resize', resize);
    }
    return { start, stop };
  })();

  function showToast(msg) {
    document.querySelectorAll('.toast-tmp').forEach(el => el.remove());
    const t = document.createElement('div');
    t.className = 'toast-tmp'; t.textContent = msg;
    Object.assign(t.style, { position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)',
      background: 'rgba(0,0,0,0.82)', color: '#fff', padding: '12px 18px', borderRadius: '10px',
      fontSize: '13px', fontFamily: "'Noto Serif', serif", zIndex: '9999', maxWidth: '90vw',
      textAlign: 'center', boxShadow: '0 4px 16px rgba(0,0,0,0.35)', opacity: '0', transition: 'opacity .25s' });
    document.body.appendChild(t);
    requestAnimationFrame(() => { t.style.opacity = '1'; });
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3000);
  }

  async function init() {
    await loadEncryptedFont();
    applyDirection('ngang');
    updateText();
    LeafFX.start();
    window.addEventListener('load', () => setTimeout(fitAll, 100));
  }

  init();
})();