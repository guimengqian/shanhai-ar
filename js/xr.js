// WebXR 真 AR：识别地面，把狍鸮像一张皮影立在地上；收妖时墨点一样散掉。
// 安卓 Chrome（装了 Google Play 的 AR 服务）才有；没有就由 main.js 退回陀螺仪模式。
(function () {
  const VS = `
attribute vec3 aPos; attribute vec2 aUv;
uniform mat4 uP, uV, uM;
varying vec2 vUv;
void main() { vUv = aUv; gl_Position = uP * uV * uM * vec4(aPos, 1.0); }`;
  const FS = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform int uMode;
uniform float uAlpha, uDissolve, uTime;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  if (uMode == 0) {
    vec4 c = texture2D(uTex, vUv);
    float n = hash(floor(vUv * 90.0)) * 0.7 + (1.0 - vUv.y) * 0.3;
    if (n < uDissolve) discard;
    if (n < uDissolve + 0.05 && uDissolve > 0.0) c = vec4(vec3(0.95, 0.8, 0.45) * c.a, c.a);
    gl_FragColor = c * uAlpha;
  } else if (uMode == 1) {
    float d = length(vUv - 0.5) * 2.0;
    float pulse = 0.85 + 0.15 * sin(uTime * 4.0);
    float a = smoothstep(0.74, 0.79, d) * (1.0 - smoothstep(0.9, 0.95, d)) + (1.0 - smoothstep(0.08, 0.12, d));
    gl_FragColor = vec4(vec3(0.79, 0.64, 0.36) * a, a) * pulse * uAlpha;
  } else {
    float d = length(vUv - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.15, 1.0, d)) * 0.55 * uAlpha;
    gl_FragColor = vec4(0.0, 0.0, 0.0, a);
  }
}`;

  // 列主序 4×4 矩阵
  const M = {
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
      return o;
    },
    T(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); },
    S(x, y, z) { return new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]); },
    Ry(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
    Rz(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    apply(m, v) {
      return [0, 1, 2, 3].map(r => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]);
    },
  };

  const XR = window.XR = {
    async supported() {
      try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')); } catch (e) { return false; }
    },

    // opts: { img, height, overlay, onPlaced(), onEnd(captured) }
    // 返回控制器：beastScreen() 兽在屏幕上的位置；capture() 开始收妖；end()
    async start(opts) {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true, antialias: true });
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay'],
        domOverlay: { root: opts.overlay },
      });
      await gl.makeXRCompatible();
      session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
      const ref = await session.requestReferenceSpace('local');
      const viewer = await session.requestReferenceSpace('viewer');
      const hitSrc = await session.requestHitTestSource({ space: viewer });

      // 着色器
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog); gl.useProgram(prog);
      const U = n => gl.getUniformLocation(prog, n);
      const u = { P: U('uP'), V: U('uV'), M: U('uM'), mode: U('uMode'), alpha: U('uAlpha'), dis: U('uDissolve'), time: U('uTime'), tex: U('uTex') };
      const aPos = gl.getAttribLocation(prog, 'aPos'), aUv = gl.getAttribLocation(prog, 'aUv');
      const quad = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); return b; };
      // 立着的：底边中点是原点，朝 +Z；平放的：中心是原点，躺在地上
      const stand = quad([-0.5, 0, 0, 0, 0, 0.5, 0, 0, 1, 0, -0.5, 1, 0, 0, 1, 0.5, 1, 0, 1, 1]);
      const flat = quad([-0.5, 0, 0.5, 0, 0, 0.5, 0, 0.5, 1, 0, -0.5, 0, -0.5, 0, 1, 0.5, 0, -0.5, 1, 1]);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, opts.img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const H = opts.height, W = H * opts.img.width / opts.img.height;
      let reticle = null, anchor = null, yaw = null, turning = false, placedAt = 0, capAt = 0, ended = false, captured = false;
      let lastPV = null;

      function draw(buf, model, mode, alpha, dis, t) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 20, 12);
        gl.uniformMatrix4fv(u.M, false, model);
        gl.uniform1i(u.mode, mode); gl.uniform1f(u.alpha, alpha); gl.uniform1f(u.dis, dis); gl.uniform1f(u.time, t);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      function place() {
        if (anchor || !reticle) return;
        anchor = [reticle[12], reticle[13], reticle[14]];
        placedAt = performance.now();
        opts.onPlaced && opts.onPlaced();
      }
      session.addEventListener('select', place);

      function frame(time, fr) {
        if (ended) return;
        session.requestAnimationFrame(frame);
        const pose = fr.getViewerPose(ref);
        const layer = session.renderState.baseLayer;
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (!pose) return;
        const t = time / 1000;
        if (!anchor) {
          const hits = fr.getHitTestResults(hitSrc);
          reticle = hits.length ? hits[0].getPose(ref).transform.matrix : null;
        } else {
          // 皮影总是正对着人，转身时一顿一顿地跟过来
          const p = pose.transform.position;
          const want = Math.atan2(p.x - anchor[0], p.z - anchor[2]);
          if (yaw === null) yaw = want;
          const d = ((want - yaw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
          if (Math.abs(d) > 0.35) turning = true;
          if (turning) { yaw += d * 0.12; if (Math.abs(d) < 0.03) turning = false; }
        }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const view of pose.views) {
          const vp = layer.getViewport(view);
          gl.viewport(vp.x, vp.y, vp.width, vp.height);
          gl.uniformMatrix4fv(u.P, false, view.projectionMatrix);
          gl.uniformMatrix4fv(u.V, false, view.transform.inverse.matrix);
          lastPV = M.mul(view.projectionMatrix, view.transform.inverse.matrix);
          if (!anchor) {
            if (reticle) draw(flat, M.mul(reticle, M.S(0.45, 1, 0.45)), 1, 1, 0, t);
            continue;
          }
          const rise = Math.min(1, (performance.now() - placedAt) / 900);         // 从地里冒出来
          const cap = capAt ? Math.min(1, (performance.now() - capAt) / 1800) : 0; // 收妖进度
          const step = Math.floor(t * 5) / 5;                                     // 皮影的顿挫
          const sway = Math.sin(step * 2.2) * 0.06;
          const base = M.mul(M.T(anchor[0], anchor[1], anchor[2]), M.Ry(yaw));
          draw(flat, M.mul(base, M.S(W * 1.2, 1, W * 0.55)), 2, (1 - cap) * rise, 0, t);
          const lift = cap * cap * 0.6;
          const model = M.mul(M.mul(M.mul(base, M.T(0, lift, 0)), M.Rz(sway * (1 - cap))), M.S(W * rise, H * rise * (1 + 0.015 * Math.sin(t * 2)), 1));
          draw(stand, model, 0, 1, cap * 1.05, t);
          if (cap >= 1 && !captured) { captured = true; setTimeout(() => ctl.end(), 400); }
        }
      }
      session.requestAnimationFrame(frame);

      const ctl = {
        session,
        placed: () => !!anchor,
        place,
        // 兽身中间在屏幕上的位置和大概多大（像素）
        beastScreen() {
          if (!anchor || !lastPV) return null;
          const pr = v => { const c = M.apply(lastPV, [v[0], v[1], v[2], 1]); return c[3] > 0 ? [(c[0] / c[3] * 0.5 + 0.5) * innerWidth, (0.5 - c[1] / c[3] * 0.5) * innerHeight] : null; };
          const mid = pr([anchor[0], anchor[1] + H / 2, anchor[2]]), top = pr([anchor[0], anchor[1] + H, anchor[2]]), bot = pr(anchor);
          if (!mid || !top || !bot) return null;
          return { x: mid[0], y: mid[1], r: Math.abs(bot[1] - top[1]) / 2 };
        },
        capture() { if (!capAt) capAt = performance.now(); },
        end() { if (!ended) session.end(); },
      };
      session.addEventListener('end', () => { ended = true; hitSrc.cancel && hitSrc.cancel(); opts.onEnd && opts.onEnd(captured); });
      return ctl;
    },
  };
})();
