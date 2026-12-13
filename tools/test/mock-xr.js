// 假的 WebXR：电脑上没有 ARCore，用它把 xr.js 的整条路跑一遍（着色器、放置、投影、画圈、溶解、结束）。
// 视角：站在地上 1.4 米高、低头 25°；地面识别点固定在前方 1.6 米。
(function () {
  const W = 390, H = 844, dpr = 2;
  const persp = (fovy, asp, n, f) => { const t = 1 / Math.tan(fovy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
  const a = 25 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  // 视图矩阵 = Rx(25°) · T(0,-1.4,0)，列主序
  const view = new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, -1.4 * c, -1.4 * s, 1]);
  const proj = persp(64 * Math.PI / 180, W / H, 0.05, 100);
  const hit = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1.6, 1]);
  window.XRWebGLLayer = class {
    constructor(session, gl) {
      this.framebuffer = null; this.gl = gl;
      const cv = gl.canvas; cv.width = W * dpr; cv.height = H * dpr;
      cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none';
      document.body.insertBefore(cv, document.getElementById('xr-ui'));
    }
    getViewport() { return { x: 0, y: 0, width: W * dpr, height: H * dpr }; }
  };
  // 电脑上没有 XR 设备时原生的 makeXRCompatible 不会返回
  WebGLRenderingContext.prototype.makeXRCompatible = () => Promise.resolve();
  const ls = {};
  const session = {
    renderState: {},
    updateRenderState(o) { Object.assign(this.renderState, o); },
    requestReferenceSpace: () => Promise.resolve({}),
    requestHitTestSource: () => Promise.resolve({ cancel() { } }),
    requestAnimationFrame(cb) {
      setTimeout(() => cb(performance.now(), {
        getViewerPose: () => ({ transform: { position: { x: 0, y: 1.4, z: 0 } }, views: [{ projectionMatrix: proj, transform: { inverse: { matrix: view } } }] }),
        getHitTestResults: () => [{ getPose: () => ({ transform: { matrix: hit } }) }],
      }), 16);
    },
    addEventListener(t, f) { (ls[t] = ls[t] || []).push(f); },
    end() { setTimeout(() => (ls.end || []).forEach(f => f()), 30); },
  };
  navigator.__defineGetter__('xr', () => ({
    isSessionSupported: () => Promise.resolve(true),
    requestSession: () => { window.__xrSession = session; return Promise.resolve(session); },
  }));
})();
