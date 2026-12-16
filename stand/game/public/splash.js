// Живой арт заставки: картинка рисуется в WebGL и чуть деформируется шейдером —
// волосы на ветру и лёгкий наезд камеры. Без WebGL,
// в лёгком режиме и при «меньше движения» остаётся обычная картинка <img>.
// Скрипт обычный (не модуль) и стоит сразу после разметки #splash, чтобы ожить до загрузки игры.
// Картинка берётся из кэша как blob и распаковывается в фоне (createImageBitmap(blob) — не на главном потоке; от <img>
// Chrome распаковывает прямо в вызове), и только потом — WebGL: раньше синхронная распаковка арта в texImage2D
// и сборка шейдеров держали разбор страницы ~0,22 с на «среднем телефоне» (замер 08.11.2026).
// Пока живой арт готовится, видна обычная картинка — холст проявляется поверх, как и раньше (класс gl).
(() => {
  const root = document.getElementById('splash');
  const img = root?.querySelector('.sp-art img');
  const cv = root?.querySelector('.sp-gl');
  if (!img || !cv) return;
  let liteSaved = null;
  try { liteSaved = localStorage.getItem('uwuFx'); } catch {}
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || liteSaved === 'lite' || liteSaved === 'auto-lite') return;

  // Пряди волос, которые колышутся: cx, cy, rx, ry в долях картинки (x слева, y сверху).
  // Сменил art.webp — перемерь. С 19.11.2026 арт 9:16 (веер карт у подбородка): длинные пряди слева ниже плеча
  // и край волос справа от лица на фоне луны.
  const HAIR = [[0.11, 0.52, 0.08, 0.10], [0.76, 0.35, 0.06, 0.09]];
  const POS = [0.5, 0.3]; // как object-position у <img>: куда прижат кадр при обрезке

  const begin = (src) => {
    const gl = cv.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) return;
    const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}';
    const FS = `precision mediump float;
  varying vec2 v;uniform sampler2D tex;uniform vec2 view,size,off;uniform float t,zoom;
  uniform vec4 h0,h1;
  float lobe(vec2 u,vec4 z){vec2 d=(u-z.xy)/z.zw;return exp(-dot(d,d)*1.6);}
  void main(){
    vec2 px=v*view;
    vec2 u=(px-off)/size;
    u=(u-vec2(.5,.35))/zoom+vec2(.5,.35);
    // ветер: бегущая по прядям волна + мелкая рябь, а сила дышит порывами — без ровного качания
    float gust=.55+.45*sin(t*.31)*sin(t*.17+1.);
    float w=sin(t*1.1+u.y*9.)*.65+sin(t*2.7+u.y*23.+1.7)*.2+sin(t*.43+u.y*4.)*.35;
    float hw=lobe(u,h0)+lobe(u,h1);
    u.x-=hw*w*gust*.005;
    u.y-=hw*sin(t*.9+u.x*7.)*gust*.0015;
    gl_FragColor=texture2D(tex,clamp(u,0.,1.));
  }`;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n) => gl.getUniformLocation(prog, n);
    const uView = U('view'), uSize = U('size'), uOff = U('off'), uT = U('t'), uZoom = U('zoom');
    gl.uniform4fv(U('h0'), HAIR[0]); gl.uniform4fv(U('h1'), HAIR[1]);

    let W = 0, H = 0;
    function fit() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const r = cv.getBoundingClientRect(); // свой размер холста: в широком окне арт — столбец по центру (fx.css)
      W = Math.round(r.width * dpr); H = Math.round(r.height * dpr);
      cv.width = W; cv.height = H;
      gl.viewport(0, 0, W, H);
      const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
      gl.uniform2f(uView, W, H);
      gl.uniform2f(uSize, dw, dh);
      gl.uniform2f(uOff, (W - dw) * POS[0], (H - dh) * POS[1]);
    }

    function start() {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
      if (src !== img) src.close?.(); // ImageBitmap больше не нужен — текстура уже на видеокарте
      fit();
      addEventListener('resize', fit);
      const t0 = performance.now();
      let shown = false;
      const frame = (now) => {
        if (!root.isConnected) { removeEventListener('resize', fit); return; } // заставка ушла — стоп
        const t = (now - t0) / 1000;
        gl.uniform1f(uT, t);
        gl.uniform1f(uZoom, 1.012 + Math.sin(t * 0.37) * 0.006 + Math.sin(t * 0.83 + 1.3) * 0.002); // медленный «вдох» камеры, не ровный
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (!shown) { shown = true; root.classList.add('gl'); }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    start();
  };
  // распаковать арт в фоне; не вышло (старый браузер) — как раньше, из <img>, но уже после разбора страницы
  const fallback = () => setTimeout(() => begin(img), 0);
  const go = () => {
    if (!window.createImageBitmap || !window.fetch) return fallback();
    fetch(img.currentSrc || img.src).then((r) => r.blob()).then((b) => createImageBitmap(b))
      .then((bmp) => setTimeout(() => begin(bmp), 0), fallback);
  };
  if (img.complete && img.naturalWidth) go();
  else img.addEventListener('load', go, { once: true });
})();
