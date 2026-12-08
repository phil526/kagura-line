// Bakes the lift's neon signs into one picture (0.11.0), so the kanji never depend on the player's fonts.
//   node tools/signs/make_signs.cjs     -> art/signs/lift_neon.jpg (black = nothing: the game adds it as light)
//                                           art/decals/liftmark.png (worn floor paint, see-through)
// Needs IPAGothic, Inter and JetBrains Mono on the machine that bakes (the cloud container has them).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent('<canvas id=c width=1024 height=1024></canvas><canvas id=d width=512 height=512></canvas>');
  const out = await p.evaluate(async () => {
    await document.fonts.ready;
    const c = document.getElementById('c'), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
    const JP = '"IPAGothic", "IPAPGothic", sans-serif', EN = '"Inter Display", "Inter", sans-serif', MONO = '"JetBrains Mono", monospace';
    // a neon tube: wide soft glow, a coloured tube, a white-hot core
    const neon = (txt, x, y, font, col, w = 5, align = 'center', fill = false) => {
      g.font = font; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [blur, lw, a] of [[26, w * 1.6, 0.55], [10, w, 0.9]]) {
        g.save(); g.shadowColor = col; g.shadowBlur = blur; g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = lw; g.strokeText(txt, x, y);
        if (fill) { g.fillStyle = col; g.fillText(txt, x, y); } g.restore();
      }
      g.save(); g.strokeStyle = '#ffffff'; g.globalAlpha = 0.85; g.lineWidth = Math.max(1, w * 0.3); g.strokeText(txt, x, y); g.restore();
    };
    const tube = (pts, col, w = 5) => {
      for (const [blur, lw, a, cc] of [[24, w * 1.6, 0.55, col], [10, w, 0.9, col], [0, w * 0.3, 0.85, '#fff']]) {
        g.save(); g.shadowColor = col; g.shadowBlur = blur; g.strokeStyle = cc; g.globalAlpha = a; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round';
        g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.restore();
      }
    };
    const clip = (x, y, w, h, fn) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(); g.restore(); };
    const CY = '#3ff5e0', AM = '#ffa030', GR = '#58ff8a', RD = '#ff5a28', YE = '#ffd23a', WH = '#bff4ff';
    // MAIN 0,0 1024x256: 昇降機 LIFT with chevrons either side
    clip(0, 0, 1024, 256, () => {
      neon('昇降機', 400, 112, `150px ${JP}`, CY, 7);
      neon('LIFT', 800, 98, `800 118px ${EN}`, AM, 6);
      neon('TETHER  LINE  ▲  UP', 800, 196, `600 30px ${MONO}`, CY, 2.2, 'center', true);
      for (const x of [60, 115]) tube([[x - 30, 150], [x, 100], [x + 30, 150]], AM, 6), tube([[x - 30, 100], [x, 50], [x + 30, 100]], AM, 6), tube([[x - 30, 200], [x, 150], [x + 30, 200]], AM, 6);
      tube([[190, 226], [616, 226]], CY, 4);
    });
    // TICKER 0,256 1024x64: amber dot matrix
    clip(0, 256, 1024, 64, () => {
      g.font = `700 40px ${MONO}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = AM;
      const s = 'NEXT CAR ▲ UP ・ 上り ・ CLEAR THE DECK TO UNLOCK ・ 軌道エレベーター ・ ';
      g.save(); g.shadowColor = AM; g.shadowBlur = 8; g.fillText(s, 6, 289); g.font = `40px ${JP}`; g.restore();
      // cut it into dots
      g.fillStyle = '#000'; for (let x = 0; x < 1024; x += 4) g.fillRect(x + 3, 256, 1, 64); for (let y = 256; y < 320; y += 4) g.fillRect(0, y + 3, 1024, 1);
    });
    // RING 0,320 1024x64: the band of the hologram
    clip(0, 320, 1024, 64, () => {
      g.font = `700 34px ${MONO}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
      g.save(); g.shadowColor = '#fff'; g.shadowBlur = 6; g.fillText('▲ LIFT ▲ 昇降 ▲ UP ▲ 上階 ▲ TETHER ▲ 昇降 ▲ GO ▲ 上り ', 4, 353); g.restore();
      g.fillStyle = '#fff'; g.fillRect(0, 322, 1024, 3); g.fillRect(0, 379, 1024, 3);
    });
    // LOCK 0,384 512x128 and OPEN 512,384 512x128
    clip(0, 384, 512, 128, () => { neon('封鎖中', 150, 448, `84px ${JP}`, RD, 4.5); neon('LOCKED', 385, 448, `800 52px ${EN}`, RD, 3.5); });
    clip(512, 384, 512, 128, () => { neon('開放', 630, 448, `88px ${JP}`, GR, 4.5); neon('OPEN', 850, 448, `800 60px ${EN}`, GR, 3.5); tube([[740, 470], [760, 430], [780, 470]], GR, 4); });
    // VERT 0,512 128x512: カグラ線 top to bottom
    clip(0, 512, 128, 512, () => { ['カ', 'グ', 'ラ', '線'].forEach((ch, i) => neon(ch, 64, 584 + i * 122, `96px ${JP}`, AM, 5)); });
    // SUB 128,512 640x96
    clip(128, 512, 640, 96, () => { neon('軌道エレベーター', 330, 560, `46px ${JP}`, WH, 2.6); neon('TETHER TRANSIT', 640, 562, `700 26px ${MONO}`, WH, 1.6, 'center', true); });
    // KIOSK 128,608 448x288: the call terminal's screen
    clip(128, 608, 448, 288, () => {
      g.fillStyle = '#031418'; g.fillRect(128, 608, 448, 288);
      g.strokeStyle = CY; g.lineWidth = 3; g.globalAlpha = 0.9; g.strokeRect(138, 618, 428, 268); g.globalAlpha = 1;
      neon('呼出', 230, 676, `64px ${JP}`, CY, 2.6); neon('CALL LIFT', 440, 668, `800 34px ${EN}`, CY, 1.6, 'center', true);
      g.font = `600 20px ${MONO}`; g.fillStyle = CY; g.textAlign = 'left';
      ['DECK  STATUS', 'LOAD  00.4 t', 'LINE  PWR 87%', 'CAR   ▲ UP'].forEach((s, i) => g.fillText(s, 152, 734 + i * 30));
      for (let i = 0; i < 9; i++) { g.fillStyle = i < 6 ? AM : '#3a2a10'; g.fillRect(380 + i * 19, 724, 13, 46 + (i % 3) * 14); }
      g.fillStyle = CY; for (let i = 0; i < 16; i++) g.fillRect(380 + i * 11, 842, 7, 20 + ((i * 7) % 5) * 5);
      g.fillStyle = '#000'; g.globalAlpha = 0.28; for (let y = 608; y < 896; y += 4) g.fillRect(128, y, 448, 2); g.globalAlpha = 1;
    });
    // ARROWS 576,608 192x288
    clip(576, 608, 192, 288, () => { for (let i = 0; i < 3; i++) tube([[616, 700 + i * 84], [672, 646 + i * 84], [728, 700 + i * 84]], '#ffffff', 9); });
    // small signs
    clip(768, 512, 256, 128, () => { neon('立入注意', 896, 576, `54px ${JP}`, YE, 3); });
    clip(768, 640, 256, 128, () => { neon('高圧危険', 896, 704, `54px ${JP}`, RD, 3); });
    clip(768, 768, 256, 128, () => { neon('貨物', 850, 832, `64px ${JP}`, AM, 3.4); neon('24H', 962, 832, `800 44px ${EN}`, CY, 2.6); });
    clip(576, 896, 448, 128, () => { neon('DECK', 690, 960, `800 64px ${EN}`, CY, 3.4); tube([[820, 990], [860, 930], [900, 990]], AM, 6); tube([[910, 990], [950, 930], [990, 990]], AM, 6); });

    // ---- floor paint: worn white stencil, see-through
    const d = document.getElementById('d'), h = d.getContext('2d');
    h.clearRect(0, 0, 512, 512);
    h.fillStyle = '#e8e4d8'; h.strokeStyle = '#e8e4d8'; h.textAlign = 'center'; h.textBaseline = 'middle';
    h.font = `800 120px ${EN}`; h.fillText('LIFT', 256, 330);
    h.font = `96px ${JP}`; h.fillText('昇降機', 256, 440);
    h.lineWidth = 26; h.lineJoin = 'miter';
    for (let i = 0; i < 2; i++) { h.beginPath(); h.moveTo(136, 220 - i * 100); h.lineTo(256, 130 - i * 100); h.lineTo(376, 220 - i * 100); h.stroke(); }
    // wear: scratches and chips rubbed out
    h.globalCompositeOperation = 'destination-out';
    let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 900; i++) { h.globalAlpha = 0.25 + R() * 0.6; const x = R() * 512, y = R() * 512, w = 2 + R() * 16; h.fillRect(x, y, w, 1 + R() * 3); }
    for (let i = 0; i < 60; i++) { h.globalAlpha = 0.7; h.beginPath(); h.arc(R() * 512, R() * 512, 2 + R() * 9, 0, 7); h.fill(); }
    return [c.toDataURL('image/jpeg', 0.88), d.toDataURL('image/png')];
  });
  fs.mkdirSync(path.join(ROOT, 'art/signs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'art/signs/lift_neon.jpg'), Buffer.from(out[0].split(',')[1], 'base64'));
  fs.writeFileSync(path.join(ROOT, 'art/decals/liftmark.png'), Buffer.from(out[1].split(',')[1], 'base64'));
  await b.close();
  console.log('signs baked');
})();
