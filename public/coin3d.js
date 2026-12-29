/*
  Interactive 3D keepsake coin (Three.js). Drag to spin, it floats and glows in the theme colour.
  Both faces are the same SVG artwork the downloads use (BTArt.coinFace), so what you spin is what you save.
  mountCoin(THREE, host, cfg, Art, { name, getLogo }) -> { el, update(cfg), dispose() }
*/
export function mountCoin(THREE, host, cfg, Art, opt) {
  opt = opt || {};
  const el = document.createElement('div');
  el.className = 'coinwrap';
  host.appendChild(el);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const cv = renderer.domElement;
  cv.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;cursor:grab';
  el.appendChild(cv);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0, 4.9);
  scene.add(new THREE.AmbientLight(0xffffff, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 4, 5); scene.add(key);
  const rimLight = new THREE.PointLight(0xffffff, 38, 14); rimLight.position.set(-3, -1.5, 3); scene.add(rimLight);

  const pivot = new THREE.Group(); scene.add(pivot);
  const coin = new THREE.Group(); pivot.add(coin);

  const sideMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.45, roughness: 0.32 });
  const faceMat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.2, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.5 });
  const frontMat = faceMat(), backMat = faceMat();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.16, 128, 1, false), [sideMat, frontMat, backMat]);
  body.rotation.x = Math.PI / 2;
  coin.add(body);
  // Neon rim: a torus whose vertex colours blend from the theme glow to a partner colour around the circle.
  const rimMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const rimGeo = new THREE.TorusGeometry(1.012, 0.04, 20, 160);
  rimGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rimGeo.attributes.position.count * 3), 3));
  const rim = new THREE.Mesh(rimGeo, rimMat);
  coin.add(rim);
  const PARTNER = { red: '#5b7cff', blue: '#c05bff', purple: '#ff5bd0', gold: '#ff6a3d', green: '#3dffe0', teal: '#6a8cff' };
  function paintRim(a, b) {
    const ca = new THREE.Color(a), cb = new THREE.Color(b), col = rimGeo.attributes.color, pos = rimGeo.attributes.position, tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const t = (Math.cos(Math.atan2(pos.getY(i), pos.getX(i)) - 0.6) + 1) / 2; tmp.copy(ca).lerp(cb, t); col.setXYZ(i, tmp.r, tmp.g, tmp.b); }
    col.needsUpdate = true;
  }
  // Soft bloom behind the coin.
  const hc = document.createElement('canvas'); hc.width = hc.height = 256;
  const hg = hc.getContext('2d'), gr = hg.createRadialGradient(128, 128, 20, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  hg.fillStyle = gr; hg.fillRect(0, 0, 256, 256);
  const haloTex = new THREE.CanvasTexture(hc);
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, color: 0xffffff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), haloMat); halo.position.z = -0.5; scene.add(halo);

  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.02, 8, 200), ringMat); ring1.scale.set(1, 0.42, 1); ring1.rotation.set(1.1, 0.2, 0.3); pivot.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.014, 8, 200), ringMat); ring2.scale.set(1, 0.3, 1); ring2.rotation.set(0.5, -0.5, -0.6); pivot.add(ring2);

  const N = 70, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const r = 1.3 + Math.random() * 1.1, a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * 2.2; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = b; pos[i * 3 + 2] = Math.sin(a) * r * 0.6; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparkMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.045, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
  const sparks = new THREE.Points(pg, sparkMat); pivot.add(sparks);

  let curCfg = cfg, serial = 0;
  function loadTexture(svg, flip, done, token) {
    const img = new Image();
    img.onload = () => {
      if (token !== serial) return;
      const c = document.createElement('canvas'); c.width = c.height = 1024;
      c.getContext('2d').drawImage(img, 0, 0, 1024, 1024);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      tex.center.set(0.5, 0.5); tex.rotation = Math.PI / 2;
      done(tex);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function setMap(mat, tex) { if (mat.map) mat.map.dispose(); mat.map = tex; mat.emissiveMap = tex; mat.needsUpdate = true; }
  function update(next) {
    curCfg = next || curCfg;
    const c = Art.clean(curCfg) || Art.DEFAULT, t = Art.THEMES[c.theme], token = ++serial;
    const logo = opt.getLogo ? opt.getLogo() : null;
    sideMat.color.set(t.c1); paintRim(t.glow, PARTNER[c.theme] || t.c2); haloMat.color.set(t.glow); ringMat.color.set(t.glow); sparkMat.color.set(t.c1); rimLight.color.set(t.glow);
    loadTexture(Art.coinFace(c, 'front', { name: opt.name, logo }), false, tex => setMap(frontMat, tex), token);
    loadTexture(Art.coinFace(c, 'back', { name: opt.name, logo }), true, tex => setMap(backMat, tex), token);
  }
  update(cfg);

  // Drag to spin, with inertia. When idle the coin slowly turns and floats.
  let yaw = -0.5, pitch = 0.12, vy = 0, vx = 0, drag = false, lastX = 0, lastY = 0, idle = 0, alive = true, last = performance.now(), w = 0, h = 0;
  cv.addEventListener('pointerdown', e => { drag = true; lastX = e.clientX; lastY = e.clientY; vy = vx = 0; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } cv.style.cursor = 'grabbing'; e.preventDefault(); });
  cv.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY; yaw += dx * 0.012; pitch = Math.max(-0.7, Math.min(0.7, pitch + dy * 0.008)); vy = dx * 0.012 * 60; vx = dy * 0.008 * 60; idle = 0; });
  const up = () => { drag = false; cv.style.cursor = 'grab'; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('dblclick', () => { vy = 9; });

  function frame(now) {
    if (!alive) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!el.isConnected) return;
    const cw = el.clientWidth, ch = el.clientHeight;
    if (cw && ch && (cw !== w || ch !== h)) { w = cw; h = ch; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1 ? 44 : 32; camera.updateProjectionMatrix(); }
    if (!w) return;
    if (!drag) {
      yaw += vy * dt; vy *= Math.pow(0.04, dt);
      pitch += vx * dt; vx *= Math.pow(0.04, dt);
      idle += dt;
      if (idle > 1.2 && Math.abs(vy) < 0.4) yaw += dt * 0.55;
      pitch += (0.12 - pitch) * Math.min(1, dt * 1.5);
    }
    const t = now / 1000;
    coin.rotation.set(pitch, yaw, 0);
    pivot.position.y = Math.sin(t * 1.4) * 0.06;
    ring1.rotation.z += dt * 0.5; ring2.rotation.z -= dt * 0.35; sparks.rotation.y += dt * 0.12;
    haloMat.opacity = 0.5 + Math.sin(t * 2.2) * 0.12;
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  return {
    el, update,
    pose(y, p) { yaw = y; pitch = p; vy = vx = 0; idle = -1e9; },
    dispose() {
      alive = false; serial++;
      [frontMat, backMat].forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      sideMat.dispose(); rimMat.dispose(); ringMat.dispose(); sparkMat.dispose(); haloMat.dispose(); haloTex.dispose(); halo.geometry.dispose();
      body.geometry.dispose(); rimGeo.dispose(); ring1.geometry.dispose(); ring2.geometry.dispose(); pg.dispose();
      renderer.dispose(); el.remove();
    },
  };
}
