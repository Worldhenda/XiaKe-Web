import { XiakeAutomotiveStudio } from './studio-scene.js';

/**
 * XIAKE Automotive Flagship Controller
 * Wires Real-Time 360° HDRI Studio Mood Switcher, Scroll Choreography,
 * Interactive Part Inspection, and Fullscreen Exploded Disassembly Theater.
 */

const loaderEl = document.getElementById('cad-loader');
const loaderFill = document.getElementById('loader-bar-fill');
const loaderStatus = document.getElementById('loader-status');
const loaderPct = document.getElementById('loader-pct');

const header = document.getElementById('site-header');
const hoverTooltip = document.getElementById('hover-tooltip');

const roLayer = document.getElementById('ro-layer');
const roName = document.getElementById('ro-name');
const roDims = document.getElementById('ro-dims');
const roMat = document.getElementById('ro-mat');

const expSlider = document.getElementById('exp-slider');
const expPct = document.getElementById('exp-pct');
const btnExpPlay = document.getElementById('btn-exp-play');
const btnExpPause = document.getElementById('btn-exp-pause');
const btnExpReset = document.getElementById('btn-exp-reset');

function updatePartReadout(comp) {
  if (!comp) {
    roLayer.textContent = 'REAL STEP ASSEMBLY';
    roName.textContent = '点击任意零件检视详情';
    roDims.textContent = studio.overallDimsMm
      ? `整机包络：${studio.overallDimsMm.length} × ${studio.overallDimsMm.width} × ${studio.overallDimsMm.height} mm`
      : '支持自由旋转、缩放、平移与分层高亮';
    roMat.textContent = '所有尺寸均由 侠客.step 实时计算';
    return;
  }
  roLayer.textContent = `${comp.layerName} · CAD: ${comp.cadName}`;
  roName.textContent = comp.name;
  roDims.textContent = `实测尺寸：${comp.dimsMm.z} × ${comp.dimsMm.x} × ${comp.dimsMm.y} mm`;
  roMat.textContent = comp.material;
}

const studio = new XiakeAutomotiveStudio(document.getElementById('main-3d-canvas'), {
  stepUrl: './assets/xiake.step',

  onProgress(pct, msg) {
    const p = Math.round(pct * 100);
    loaderFill.style.width = `${p}%`;
    loaderPct.textContent = `${p}%`;
    if (msg) loaderStatus.textContent = msg;
  },

  onLoaded({ overallDimsMm }) {
    document.getElementById('m-length').innerHTML = `${overallDimsMm.length}<span>MM</span>`;
    document.getElementById('m-width').innerHTML = `${overallDimsMm.width}<span>MM</span>`;
    document.getElementById('m-height').innerHTML = `${overallDimsMm.height}<span>MM</span>`;
    document.getElementById('m-parts').innerHTML = `${overallDimsMm.partCount}<span>PCS</span>`;

    document.getElementById('spec-dims').textContent =
      `${overallDimsMm.length} × ${overallDimsMm.width} × ${overallDimsMm.height} mm`;
    document.getElementById('spec-parts').textContent =
      `${overallDimsMm.partCount} 个独立 BREP 实体（零增删）`;
    document.getElementById('spec-tris').textContent =
      `${overallDimsMm.triangleCount.toLocaleString()} 三角面（高精度 NURBS 细分）`;

    updatePartReadout(null);
    setTimeout(() => loaderEl.classList.add('hidden'), 320);
  },

  onError(err) {
    loaderStatus.textContent = `CAD LOAD ERROR: ${err.message}`;
  },

  onHover(comp, x, y) {
    if (!comp) {
      hoverTooltip.classList.remove('visible');
      return;
    }
    hoverTooltip.textContent = `${comp.name}  |  ${comp.dimsMm.z}×${comp.dimsMm.x}×${comp.dimsMm.y} mm`;
    hoverTooltip.style.left = `${x}px`;
    hoverTooltip.style.top = `${y}px`;
    hoverTooltip.classList.add('visible');
  },

  onSelect(comp) {
    updatePartReadout(comp);
  },

  onExplodeChange(val, state) {
    const pct = Math.round(val * 100);
    expSlider.value = String(pct);
    expPct.textContent = `${pct}%`;

    if (state === 'playing_out' || state === 'playing_in') {
      btnExpPlay.textContent = '展开中';
      btnExpPause.textContent = '暂停';
    } else if (state === 'paused') {
      btnExpPlay.textContent = '继续';
      btnExpPause.textContent = '已暂停';
    } else {
      btnExpPlay.textContent = pct >= 92 ? '收起总成' : '展开拆解';
      btnExpPause.textContent = '暂停';
    }
  },
});

// Sticky Header Glass Transition
window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 40);
}, { passive: true });

// Real-Time 360° Studio Lighting Mood Switcher
const moodBtns = document.querySelectorAll('[data-mood]');
moodBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    moodBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    studio.setStudioMood(btn.dataset.mood);
  });
});

// Hero Camera Presets
const camLinks = document.querySelectorAll('[data-cam]');
camLinks.forEach((btn) => {
  btn.addEventListener('click', () => {
    camLinks.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    studio.setCameraPreset(btn.dataset.cam);
  });
});

document.getElementById('btn-hero-reset').addEventListener('click', () => studio.resetView());

const rotateBtn = document.getElementById('btn-hero-rotate');
let autoRot = false;
rotateBtn.addEventListener('click', () => {
  autoRot = !autoRot;
  studio.setAutoRotate(autoRot);
  rotateBtn.classList.toggle('active', autoRot);
});

// Fullscreen & GLB Export
document.getElementById('btn-header-fullscreen').addEventListener('click', () => studio.toggleFullscreen());
document.getElementById('btn-exp-fullscreen').addEventListener('click', () => studio.toggleFullscreen());
document.getElementById('btn-export-glb').addEventListener('click', () => {
  studio.exportGLB('xiake_cad_flagship.glb');
});

// Exploded View Theater Controls
btnExpPlay.addEventListener('click', () => {
  if (studio.explodeAnimState === 'paused') {
    studio.resumeExplode();
  } else {
    studio.playExplode();
  }
});

btnExpPause.addEventListener('click', () => {
  if (studio.explodeAnimState === 'paused') {
    studio.resumeExplode();
  } else {
    studio.pauseExplode();
  }
});

btnExpReset.addEventListener('click', () => {
  studio.resetExplode();
  document.querySelectorAll('.layer-tab').forEach((b) => b.classList.toggle('active', b.dataset.layer === '1'));
  updatePartReadout(null);
});

expSlider.addEventListener('input', () => {
  studio.setExplode(Number(expSlider.value) / 100);
});

document.querySelectorAll('.layer-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.layer-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    studio.setLayerFilter(Number(btn.dataset.layer));
  });
});

// Scroll-Coordinated Choreography between 01 — HERO and 04 — EXPLODED VIEW
const heroEl = document.getElementById('hero');
const explodedEl = document.getElementById('exploded');

const sectionObserver = new IntersectionObserver(
  (entries) => {
    if (!studio.robotRoot) return;
    for (const entry of entries) {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.45) continue;
      if (entry.target === heroEl) {
        studio.setExplode(0);
        studio.setCameraPreset('hero');
      } else if (entry.target === explodedEl) {
        studio.setExplode(0.88);
        studio.setCameraPreset('exploded');
      }
    }
  },
  { threshold: [0.5] }
);

sectionObserver.observe(heroEl);
sectionObserver.observe(explodedEl);
