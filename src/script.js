import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";

let content;
try {
  const response = await fetch(new URL("./content.json", import.meta.url), { cache: "no-store" });
  if (!response.ok) throw new Error(`content.json: HTTP ${response.status}`);
  content = await response.json();

  const element = (selector) => {
    const result = document.querySelector(selector);
    if (!result) throw new Error(`Saknat element: ${selector}`);
    return result;
  };
  const requiredText = (value, name) => {
    if (typeof value !== "string") throw new Error(`Ogiltig text: ${name}`);
    return value;
  };
  const text = (selector, value) => {
    element(selector).textContent = requiredText(value, selector);
  };
  const rich = (node, value) => {
    if (typeof value !== "string") throw new Error("Ogiltig formaterad text");
    const parts = value.split(/\*\*(.+?)\*\*/g);
    node.replaceChildren(...parts.map((part, index) => {
      if (index % 2 === 0) return document.createTextNode(part);
      const strong = document.createElement("strong");
      strong.textContent = part;
      return strong;
    }));
  };
  const list = (selector, values) => {
    if (!Array.isArray(values)) throw new Error(`Ogiltig punktlista: ${selector}`);
    element(selector).replaceChildren(...values.map((value) => {
      const item = document.createElement("li");
      rich(item, value);
      return item;
    }));
  };
  const slides = content.slides;
  const keys = ["title", "intro", "flight", "overview", "buddhism", "hinduism", "jainism", "conclusion"];
  const sections = [...document.querySelectorAll(".screen")];
  keys.forEach((key, index) => {
    sections[index].dataset.title = requiredText(slides[key].label, `${key}.label`);
  });
  document.title = requiredText(content.documentTitle, "documentTitle");
  element("#cliff").alt = requiredText(content.panoramaAlt, "panoramaAlt");
  ["#pin-3", "#pin-4", "#pin-5"].forEach((selector, index) => text(selector, content.pins[index]));
  text("#prev", content.navigation.previous);
  text("#next", content.navigation.next);
  element("#mclose").setAttribute("aria-label", requiredText(content.gallery.close, "gallery.close"));
  element("#gprev").setAttribute("aria-label", requiredText(content.gallery.previous, "gallery.previous"));
  element("#gnext").setAttribute("aria-label", requiredText(content.gallery.next, "gallery.next"));
  requiredText(content.gallery.play, "gallery.play");
  text("#gauto", content.gallery.pause);
  text(".gallery-hint", content.gallery.hint);
  for (const [index, key] of [[0, "title"], [1, "intro"]]) {
    const prefix = `.screen:nth-of-type(${index + 1})`;
    text(`${prefix} .kicker`, slides[key].kicker);
    text(`${prefix} ${key === "title" ? "h1" : "h2"}`, slides[key].heading);
    text(`${prefix} .subtitle`, slides[key].subtitle);
    text(`${prefix} .cta`, slides[key].button);
  }
  text(".hero-box .hint", slides.title.hint);
  text(".video-caption", slides.flight.caption);
  text(".banner-kicker", slides.overview.kicker);
  rich(element(".banner-text"), slides.overview.text);
  ["buddhism", "hinduism", "jainism"].forEach((key, index) => {
    const section = sections[index + 4];
    section.querySelector(".tag").textContent = requiredText(slides[key].tag, `${key}.tag`);
    section.querySelector("h2").textContent = requiredText(slides[key].heading, `${key}.heading`);
    list(`.screen:nth-of-type(${index + 5}) .text-panel ul`, slides[key].points);
    const photos = section.querySelectorAll(".photo");
    if (!Array.isArray(slides[key].photos) || photos.length !== slides[key].photos.length) {
      throw new Error(`Fel antal bildtexter: ${key}`);
    }
    photos.forEach((photo, photoIndex) => {
      photo.querySelector("img").alt = requiredText(slides[key].photos[photoIndex].alt, `${key}.photos.alt`);
      photo.querySelector(".media-label").textContent = requiredText(slides[key].photos[photoIndex].caption, `${key}.photos.caption`);
    });
  });
  text(".video-box .media-label", slides.hinduism.videoCaption);
  text(".conclusion-card .kicker", slides.conclusion.kicker);
  text(".conclusion-card h2", slides.conclusion.heading);
  list(".conclusion-card .points", slides.conclusion.points);
  rich(element(".conclusion-line"), slides.conclusion.line);
  const sources = element(".conclusion-card .src");
  sources.replaceChildren(document.createTextNode(`${requiredText(slides.conclusion.sourcesLabel, "conclusion.sourcesLabel")} `));
  if (!Array.isArray(slides.conclusion.sources)) throw new Error("Ogiltig källista");
  slides.conclusion.sources.forEach((source, index) => {
    const url = new URL(source.url);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Ogiltig källadress");
    if (index) sources.append(document.createTextNode(" • "));
    const link = document.createElement("a");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = requiredText(source.label, "conclusion.sources.label");
    sources.append(link);
  });
} catch (error) {
  console.error("Presentationsinnehållet kunde inte laddas:", error);
  document.body.textContent = "Kunde inte ladda content.json. Kontrollera filen och öppna presentationen via en lokal webbserver.";
  throw error;
}

const screens = [...document.querySelectorAll(".screen")],
  world = document.getElementById("world"),
  stage = document.getElementById("three-stage"),
  charAnchor = document.getElementById("char-anchor"),
  status = document.getElementById("status"),
  prev = document.getElementById("prev"),
  next = document.getElementById("next"),
  slideFill = document.getElementById("slide-fill"),
  modal = document.getElementById("modal"),
  galleryImg = document.getElementById("gallery-img"),
  galleryCap = document.getElementById("gcap"),
  galleryCounter = document.getElementById("gcounter"),
  galleryAutoBtn = document.getElementById("gauto");

let cur = 0;

const SLIDE = { title: 0, intro: 1, flight: 2, overview: 3, buddhism: 4, hinduism: 5, jainism: 6, conclusion: 7 };
const MAP_WIDTH = world.offsetWidth;
const MAP_HEIGHT = world.offsetHeight;

// Camera positions follow the slide order.
const views = [
  { x: 0.52, y: 0.52, z: 1, bright: 0, pin: 0 },
  { x: 0.52, y: 0.52, z: 1, bright: 0, pin: 0 },
  { x: 0.52, y: 0.52, z: 1, bright: 0, pin: 0 },
  { x: 0.52, y: 0.52, z: 1, bright: 1, pin: 0 },
  { x: 0.916, y: 0.365, z: 2.05, bright: 1, pin: 3, screenX: 0.68 },
  { x: 0.75, y: 0.375, z: 2.15, bright: 1, pin: 4, screenX: 0.5 },
  { x: 0.055, y: 0.832, z: 2.05, bright: 1, pin: 5, screenX: 0.27 },
  { x: 0.52, y: 0.52, z: 1, bright: 1, pin: 0 },
];

// Panorama coordinates place the explorer on the ground at each stop.
const ANCHORS = {
  land: { u: 0.52, v: 0.68 },
  pin1: { u: 0.90, v: 0.42 },
  pin2: { u: 0.74, v: 0.45 },
  pin3: { u: 0.083, v: 0.80 },
};
const ROCK_SCREEN = () => ({
  x: window.innerWidth * (window.innerWidth <= 650 ? 0.78 : 0.85),
  y: window.innerHeight * (window.innerWidth <= 1100 ? 0.83 : 0.79),
});

// Photo groups for the full-screen slideshow lightbox.
const galleries = Object.fromEntries(["buddhism", "hinduism", "jainism"].map((key) => [
  key,
  [...document.querySelectorAll(`[data-gallery="${key}"]`)].map((photo) => ({
    src: photo.querySelector("img").getAttribute("src"),
    alt: photo.querySelector("img").alt,
    cap: photo.querySelector(".media-label").textContent,
  })),
]));

let activeGallery = null,
  galleryIdx = 0,
  galleryTimer = null,
  galleryAuto = true;
const GALLERY_INTERVAL = 3500;

/* ============================================================
   3D scene — plane fly-over, parachute drop, walking to each
   cave pin, and sitting on the rock on the conclusion slide.
   ============================================================ */
const ASSETS = "assets/3d/";
const assetUrl = (name) => encodeURI(ASSETS + name);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
// Straight-on camera: screen positions map cleanly to a plane in 3D space.
const camera = new THREE.PerspectiveCamera(
  42,
  window.innerWidth / window.innerHeight,
  0.1,
  100
);
camera.position.set(0, 3.2, 11);
camera.lookAt(0, 3.2, 0);

scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x2a241d, 1.65));
const keyLight = new THREE.DirectionalLight(0xffe3b8, 2.3);
keyLight.position.set(4, 8, 7);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -10;
keyLight.shadow.camera.right = 10;
keyLight.shadow.camera.top = 10;
keyLight.shadow.camera.bottom = -10;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.8);
rimLight.position.set(-6, 4, -3);
scene.add(rimLight);

const raycaster = new THREE.Raycaster();
const planeZ = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
function screenToWorld(sx, sy) {
  const ndc = new THREE.Vector2(
    (sx / window.innerWidth) * 2 - 1,
    -(sy / window.innerHeight) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const out = new THREE.Vector3();
  raycaster.ray.intersectPlane(planeZ, out);
  return out;
}
function uvToWorld(u, v) {
  charAnchor.style.left = u * 100 + "%";
  charAnchor.style.top = v * 100 + "%";
  const r = charAnchor.getBoundingClientRect();
  return screenToWorld(r.left, r.top);
}

// Soft radial contact shadow sprite (no opaque floor over the 2D panorama)
function makeShadowBlob(width, height, opacity) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(0,0,0,0.78)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.35)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
    })
  );
  mesh.position.z = -0.06;
  return mesh;
}
const charShadow = makeShadowBlob(0.85, 0.26, 0.65);
const rockShadow = makeShadowBlob(1.5, 0.42, 0.6);
function makePlaneShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.filter = "blur(4px)";
  ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
  ctx.beginPath();
  ctx.moveTo(242, 64);
  ctx.quadraticCurveTo(229, 55, 207, 56);
  ctx.lineTo(164, 55);
  ctx.lineTo(112, 9);
  ctx.lineTo(95, 9);
  ctx.lineTo(121, 55);
  ctx.lineTo(57, 55);
  ctx.lineTo(36, 36);
  ctx.lineTo(24, 36);
  ctx.lineTo(33, 64);
  ctx.lineTo(24, 92);
  ctx.lineTo(36, 92);
  ctx.lineTo(57, 73);
  ctx.lineTo(121, 73);
  ctx.lineTo(95, 119);
  ctx.lineTo(112, 119);
  ctx.lineTo(164, 73);
  ctx.lineTo(207, 72);
  ctx.quadraticCurveTo(229, 73, 242, 64);
  ctx.fill();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.3),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    })
  );
  shadow.visible = false;
  return shadow;
}
const planeShadow = makePlaneShadow();
scene.add(charShadow, rockShadow, planeShadow);

let sceneReady = false;
let sceneFailed = false;
let pendingSceneDir = 0;
let plane = null,
  character = null,
  rock = null,
  mixer = null;
const actions = {};
const seq = {
  mode: "hidden", // hidden | intro | fly | drop | walk | idle | finalWalk | sit
  t: 0,
  flyStartedAt: 0,
  flyStartX: 0,
  dur: 1,
  from: null,
  to: null,
  currentUv: null,
  anchor: null,
  screenFrom: null,
  screenTo: null,
  rockWorld: null,
  cameraFrom: null,
  cameraTo: null,
  faceTarget: 0,
};
const easeInOut = (t) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const lerp = THREE.MathUtils.lerp;
const planeHalfWidth = () =>
  (camera.position.z - plane.position.z) *
  Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;

function enableShadows(root) {
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        const mats = Array.isArray(child.material)
          ? child.material
          : [child.material];
        mats.forEach((m) => (m.side = THREE.DoubleSide));
      }
    }
  });
}
function crossFadeTo(name, duration = 0.3) {
  const nextAction = actions[name];
  if (!nextAction) return;
  Object.entries(actions).forEach(([key, action]) => {
    if (key !== name && action.isRunning()) action.fadeOut(duration);
  });
  nextAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
  nextAction.fadeIn(duration).play();
}
function clearRoamFx() {
  document.body.classList.remove("camera-moving");
}
function startRoamFx() {
  document.body.classList.add("camera-moving");
}
function updateRoamCamera(progress) {
  const from = seq.cameraFrom;
  const to = seq.cameraTo;
  if (!from || !to) return;
  const scaleX = lerp(from.scaleX, to.scaleX, progress);
  const scaleY = lerp(from.scaleY, to.scaleY, progress);
  let x = lerp(from.x, to.x, progress);
  if (seq.mode === "walk") {
    const startX = from.x + MAP_WIDTH * seq.from.u * from.scaleX;
    const endX = to.x + MAP_WIDTH * seq.to.u * to.scaleX;
    const u = lerp(seq.from.u, seq.to.u, progress);
    x = lerp(startX, endX, progress) - MAP_WIDTH * u * scaleX;
  }
  world.style.transform = `translate(${x}px, ${lerp(from.y, to.y, progress)}px) scale(${scaleX}, ${scaleY})`;
}
function updateShadows(groundY) {
  if (!character) return;
  const air = Math.max(0, character.position.y - groundY);
  charShadow.visible =
    character.visible && seq.mode !== "hidden" && seq.mode !== "sit" && air < 3.2;
  charShadow.position.set(
    character.position.x,
    groundY - 0.02,
    character.position.z - 0.05
  );
  const k = Math.max(0.35, 1 - air / 4);
  charShadow.scale.setScalar(k);
  charShadow.material.opacity = 0.65 * k;
  rockShadow.position.set(
    seq.rockWorld ? seq.rockWorld.x : 0,
    seq.rockWorld ? seq.rockWorld.y - 0.02 : 0,
    -0.12
  );
  rockShadow.visible = seq.mode === "finalWalk" || seq.mode === "sit";
}

function startWalk(from, target) {
  seq.from = from;
  seq.to = target;
  seq.anchor = null;
  seq.dur = 2.4;
  seq.mode = "walk";
  seq.faceTarget = target.u >= from.u ? Math.PI / 2 : -Math.PI / 2;
  character.rotation.y = seq.faceTarget;
  character.position.copy(uvToWorld(from.u, from.v));
  crossFadeTo("walk", 0.25);
  actions.walk.setEffectiveTimeScale(1.8);
  startRoamFx();
}

function positionSeatedCharacter() {
  const z = 0.7;
  const perspective = (camera.position.z - z) / camera.position.z;
  character.position.set(
    seq.rockWorld.x * perspective + 0.02,
    camera.position.y + (seq.rockWorld.y + 0.45 - camera.position.y) * perspective,
    z
  );
}

function syncScene(idx, dir) {
  if (!sceneReady) {
    pendingSceneDir = dir;
    return;
  }
  const forward = dir > 0;
  if (idx === SLIDE.title || idx === SLIDE.flight) {
    stage.classList.remove("show");
    seq.mode = "hidden";
    plane.visible = false;
    planeShadow.visible = false;
    character.visible = false;
    rock.visible = false;
    charShadow.visible = false;
    rockShadow.visible = false;
    clearRoamFx();
    return;
  }
  stage.classList.add("show");
  plane.visible = false;
  planeShadow.visible = false;
  rock.visible = false;
  clearRoamFx();
  Object.values(actions).forEach((a) => {
    a.stop();
    a.setEffectiveWeight(0);
  });
  seq.t = 0;
  seq.faceTarget = 0;
  character.rotation.y = 0;
  character.scale.setScalar(1.3);

  if (idx === SLIDE.intro) {
    character.visible = true;
    character.scale.setScalar(2);
    character.position.copy(screenToWorld(window.innerWidth * 0.74, window.innerHeight * 0.8));
    seq.anchor = null;
    seq.mode = "intro";
    crossFadeTo("idle", 0.2);
    return;
  }

  if (idx === SLIDE.overview) {
    if (forward) {
      // Fly-over and drop
      character.visible = false;
      plane.visible = true;
      plane.position.set(0, 6.2, -2);
      seq.flyStartX = -planeHalfWidth() - 4.5;
      plane.position.x = seq.flyStartX;
      seq.flyStartedAt = performance.now();
      seq.mode = "fly";
      seq.currentUv = ANCHORS.land;
    } else if (dir === -1 && seq.currentUv) {
      character.visible = true;
      startWalk(seq.currentUv, ANCHORS.land);
    } else {
      character.visible = true;
      character.position.copy(uvToWorld(ANCHORS.land.u, ANCHORS.land.v));
      seq.anchor = ANCHORS.land;
      seq.currentUv = ANCHORS.land;
      seq.mode = "idle";
      crossFadeTo("idle", 0.2);
    }
    return;
  }

  if (idx >= SLIDE.buddhism && idx <= SLIDE.jainism) {
    const targetKey = "pin" + (idx - SLIDE.overview);
    const target = ANCHORS[targetKey];
    character.visible = true;
    if (Math.abs(dir) === 1 && idx - dir >= SLIDE.overview && idx - dir <= SLIDE.jainism && seq.currentUv) {
      startWalk(seq.currentUv, target);
    } else {
      character.position.copy(uvToWorld(target.u, target.v));
      seq.anchor = target;
      seq.currentUv = target;
      seq.mode = "idle";
      actions.walk.setEffectiveTimeScale(1);
      crossFadeTo("idle", 0.2);
    }
    return;
  }

  // Walk to the rock and sit down.
  character.visible = true;
  rock.visible = true;
  if (forward && dir === 1) {
    const start = character.position.clone().project(camera);
    const scr = ROCK_SCREEN();
    seq.screenFrom = {
      x: (start.x + 1) * window.innerWidth / 2,
      y: (1 - start.y) * window.innerHeight / 2,
    };
    seq.screenTo = scr;
    seq.rockWorld = screenToWorld(scr.x, scr.y);
    rock.position.copy(seq.rockWorld);
    seq.anchor = null;
    seq.dur = 2.4;
    seq.mode = "finalWalk";
    seq.faceTarget = seq.screenTo.x >= seq.screenFrom.x ? Math.PI / 2 : -Math.PI / 2;
    character.rotation.y = seq.faceTarget;
    crossFadeTo("walk", 0.25);
    actions.walk.setEffectiveTimeScale(1.8);
    startRoamFx();
  } else {
    character.scale.setScalar(1);
    const scr = ROCK_SCREEN();
    seq.rockWorld = screenToWorld(scr.x, scr.y);
    rock.position.copy(seq.rockWorld);
    positionSeatedCharacter();
    seq.mode = "sit";
    crossFadeTo("sit", 0.2);
  }
}

function updateScene(dt) {
  if (!sceneReady || seq.mode === "hidden") return;
  seq.t += dt;

  if (plane.visible) {
    plane.position.x = seq.flyStartX + 6.2 * (performance.now() - seq.flyStartedAt) / 1000;
    if (plane.position.x > planeHalfWidth() + 4.5) plane.visible = false;
    const projected = plane.position.clone().project(camera);
    const ground = uvToWorld(ANCHORS.land.u, ANCHORS.land.v);
    const shadowX = screenToWorld((projected.x + 1) * window.innerWidth / 2, window.innerHeight / 2).x;
    planeShadow.position.set(shadowX, ground.y, -0.08);
  }
  planeShadow.visible = plane.visible;

  if (seq.mode === "intro") {
    character.position.copy(screenToWorld(window.innerWidth * 0.74, window.innerHeight * 0.8));
  } else if (seq.mode === "fly") {
    if (plane.position.x >= 0) {
      const p = uvToWorld(ANCHORS.land.u, ANCHORS.land.v);
      character.visible = true;
      character.position.set(p.x, 5.5, p.z);
      seq.anchor = ANCHORS.land;
      crossFadeTo("fall", 0.2);
      seq.mode = "drop";
      seq.t = 0;
    }
  } else if (seq.mode === "drop") {
    const p = uvToWorld(ANCHORS.land.u, ANCHORS.land.v);
    const k = Math.min(seq.t / 1.8, 1);
    character.position.set(p.x, lerp(5.5, p.y, easeInOut(k)), p.z);
    if (k >= 1) {
      crossFadeTo("idle", 0.3);
      seq.mode = "idle";
    }
  } else if (seq.mode === "walk") {
    const k = Math.min(seq.t / seq.dur, 1);
    const e = easeInOut(k);
    updateRoamCamera(e);
    const u = lerp(seq.from.u, seq.to.u, e);
    const v = lerp(seq.from.v, seq.to.v, e);
    seq.currentUv = { u, v };
    character.position.copy(uvToWorld(u, v));
    seq.faceTarget = seq.to.u >= seq.from.u ? Math.PI / 2 : -Math.PI / 2;
    if (k >= 1) {
      seq.anchor = seq.to;
      seq.faceTarget = 0;
      actions.walk.setEffectiveTimeScale(1);
      crossFadeTo("idle", 0.25);
      seq.mode = "idle";
      clearRoamFx();
    }
  } else if (seq.mode === "idle") {
    if (seq.anchor) character.position.copy(uvToWorld(seq.anchor.u, seq.anchor.v));
  } else if (seq.mode === "finalWalk") {
    const k = Math.min(seq.t / seq.dur, 1);
    const e = easeInOut(k);
    updateRoamCamera(e);
    seq.screenTo = ROCK_SCREEN();
    seq.rockWorld = screenToWorld(seq.screenTo.x, seq.screenTo.y);
    rock.position.copy(seq.rockWorld);
    const p = screenToWorld(
      lerp(seq.screenFrom.x, seq.screenTo.x, e),
      lerp(seq.screenFrom.y, seq.screenTo.y, e)
    );
    character.position.copy(p);
    seq.faceTarget = seq.screenTo.x >= seq.screenFrom.x ? Math.PI / 2 : -Math.PI / 2;
    if (k >= 1) {
      const scr = ROCK_SCREEN();
      seq.rockWorld = screenToWorld(scr.x, scr.y);
      rock.position.copy(seq.rockWorld);
      positionSeatedCharacter();
      character.scale.setScalar(1);
      seq.faceTarget = -0.18;
      crossFadeTo("sit", 0.4);
      seq.mode = "sit";
      clearRoamFx();
    }
  } else if (seq.mode === "sit") {
    const scr = ROCK_SCREEN();
    seq.rockWorld = screenToWorld(scr.x, scr.y);
    rock.position.copy(seq.rockWorld);
    positionSeatedCharacter();
  }

  if (seq.mode === "idle" && !plane.visible) {
    document.body.classList.remove("arrival-pending");
  }

  // Smoothly turn to face the travel direction, then back toward the viewer
  const delta =
    ((((seq.faceTarget - character.rotation.y + Math.PI) % (2 * Math.PI)) +
      2 * Math.PI) %
      (2 * Math.PI)) -
    Math.PI;
  character.rotation.y += delta * (1 - Math.exp(-7 * dt));

  const groundY =
    seq.mode === "sit" && seq.rockWorld
      ? seq.rockWorld.y + 0.49
      : seq.anchor
        ? uvToWorld(seq.anchor.u, seq.anchor.v).y
        : seq.mode === "walk" && seq.to
          ? uvToWorld(seq.to.u, seq.to.v).y
          : character.position.y;
  updateShadows(groundY);
  mixer.update(dt);
}

// Load all 3D assets; presentation remains usable if WebGL/assets are unavailable.
const gltfLoader = new GLTFLoader();
const fbxLoader = new FBXLoader();
const load = (loader, file) =>
  new Promise((resolve, reject) =>
    loader.load(assetUrl(file), resolve, undefined, () =>
      reject(new Error(`Kunde inte ladda ${file}`))
    )
  );

Promise.all([
  load(gltfLoader, "Airplane.glb"),
  load(fbxLoader, "Standing Idle.fbx"),
  load(fbxLoader, "Falling.fbx"),
  load(fbxLoader, "Walking.fbx"),
  load(fbxLoader, "Sitting And Pointing.fbx"),
  load(fbxLoader, "Rock.fbx"),
])
  .then(([gltf, idleFbx, fallFbx, walkFbx, sitFbx, rockFbx]) => {
    // Airplane: auto-scale to ~4.5 units long, nose pointing +X
    const planePivot = new THREE.Group();
    const aircraft = gltf.scene;
    const pb = new THREE.Box3().setFromObject(aircraft);
    const pSize = pb.getSize(new THREE.Vector3());
    const pCenter = pb.getCenter(new THREE.Vector3());
    aircraft.position.sub(pCenter);
    planePivot.add(aircraft);
    planePivot.scale.setScalar(4.5 / Math.max(pSize.x, pSize.y, pSize.z));
    planePivot.rotation.y = Math.PI / 2;
    enableShadows(planePivot);
    plane = planePivot;
    plane.visible = false;
    scene.add(plane);

    // Character: "With Skin" base mesh + idle animation, scale 0.01
    character = new THREE.Group();
    const model = idleFbx;
    model.scale.setScalar(0.01);
    enableShadows(model);
    character.add(model);
    const cb = new THREE.Box3().setFromObject(model);
    model.position.y -= cb.min.y + 0.12; // feet on the anchor baseline
    character.visible = false;
    scene.add(character);

    // Rock: center in XZ, sit its bottom on the anchor baseline
    const rockPivot = new THREE.Group();
    rockFbx.scale.setScalar(0.0045);
    const rb = new THREE.Box3().setFromObject(rockFbx);
    const rc = rb.getCenter(new THREE.Vector3());
    rockFbx.position.set(-rc.x, -rb.min.y, -rc.z);
    enableShadows(rockFbx);
    rockPivot.add(rockFbx);
    rockPivot.rotation.y = Math.PI;
    rock = rockPivot;
    rock.visible = false;
    scene.add(rock);

    mixer = new THREE.AnimationMixer(model);
    actions.idle = mixer.clipAction(idleFbx.animations[0]);
    actions.fall = mixer.clipAction(fallFbx.animations[0]);
    const walkClip = walkFbx.animations[0].clone();
    const hips = walkClip.tracks.find((track) => track.name === "mixamorigHips.position");
    if (!hips) throw new Error("Gånganimationens höftposition saknas");
    // The scene controls travel; retain the gait but remove its looping root drift.
    const last = hips.times.length - 1;
    const drift = hips.values[last * 3 + 2] - hips.values[2];
    const duration = hips.times[last] - hips.times[0];
    for (let i = 0; i <= last; i++) {
      hips.values[i * 3 + 2] -= drift * (hips.times[i] - hips.times[0]) / duration;
    }
    actions.walk = mixer.clipAction(walkClip);
    actions.sit = mixer.clipAction(sitFbx.animations[0]);
    Object.values(actions).forEach((a) => {
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = false;
    });

    sceneReady = true;
    syncScene(cur, pendingSceneDir);
  })
  .catch((err) => {
    sceneFailed = true;
    document.body.classList.remove("arrival-pending");
    console.warn("3D-scen kunde inte laddas:", err);
  });

window.__3d = {
  meshes() {
    const out = [];
    character.traverse(o => { if (o.isMesh || o.isSkinnedMesh) out.push({
      name: o.name, skinned: !!o.isSkinnedMesh, visible: o.visible,
      verts: o.geometry.attributes.position.count,
      gbox: o.geometry.boundingBox ? [o.geometry.boundingBox.min.toArray(), o.geometry.boundingBox.max.toArray()] : null,
      scale: o.scale.toArray(), parentScale: o.parent?.scale.toArray(),
      mat: o.material?.name, color: o.material?.color?.getHexString(),
      bones: o.skeleton?.bones?.length,
    }); });
    return out;
  },
  measure() {
    if (!sceneReady) return null;
    const cb = new THREE.Box3().setFromObject(character);
    const rb = new THREE.Box3().setFromObject(rock);
    let hips = null;
    character.traverse((o) => {
      if (o.name && o.name.toLowerCase().includes("hips")) {
        hips = new THREE.Vector3();
        o.getWorldPosition(hips);
      }
    });
    const proj = (v) => {
      const n = v.clone().project(camera);
      return [+((n.x + 1) / 2 * innerWidth).toFixed(0), +((1 - n.y) / 2 * innerHeight).toFixed(0)];
    };
    return {
      charBox: { min: cb.min.toArray().map(n => +n.toFixed(3)), max: cb.max.toArray().map(n => +n.toFixed(3)) },
      rockBox: { min: rb.min.toArray().map(n => +n.toFixed(3)), max: rb.max.toArray().map(n => +n.toFixed(3)) },
      hips: hips && { y: +hips.y.toFixed(3), screen: proj(hips) },
      charPos: character.position.toArray().map(n => +n.toFixed(3)),
      rockPos: rock.position.toArray().map(n => +n.toFixed(3)),
      charTopScreen: proj(new THREE.Vector3(cb.min.x, cb.max.y, 0)),
      rockTopScreen: proj(new THREE.Vector3(rock.position.x, rb.max.y, 0)),
      rockTopAtCenter: (() => {
        const meshes = [];
        rock.traverse(o => { if (o.isMesh) meshes.push(o); });
        const ray = new THREE.Raycaster();
        return [0, 0.12, -0.1].map(dz => {
          ray.set(new THREE.Vector3(rock.position.x, 10, rock.position.z + dz), new THREE.Vector3(0, -1, 0));
          const hit = ray.intersectObjects(meshes, true)[0];
          return hit ? +hit.point.y.toFixed(3) : null;
        });
      })(),
    };
  },
  get state() {
    const p = new THREE.Vector3();
    if (character) character.getWorldPosition(p);
    const ndc = p.clone().project(camera);
    return {
      sceneReady, seq: { ...seq },
      plane: plane && { x: plane.position.x, y: plane.position.y, visible: plane.visible },
      planeShadow: { x: planeShadow.position.x, y: planeShadow.position.y, visible: planeShadow.visible },
      char: character && {
        pos: character.position.toArray().map(n => +n.toFixed(2)),
        rotY: +character.rotation.y.toFixed(2),
        visible: character.visible,
        screen: [+( (ndc.x+1)/2*innerWidth ).toFixed(0), +((1-ndc.y)/2*innerHeight).toFixed(0)],
      },
      rock: rock && { pos: rock.position.toArray().map(n=>+n.toFixed(2)), visible: rock.visible },
      actions: Object.fromEntries(Object.entries(actions).map(([k,a]) => [k, +a.getEffectiveWeight().toFixed(2)])),
    };
  },
};

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  updateScene(dt);
  renderer.render(scene, camera);
}
animate();

/* ============================================================
   Presentation slides, media and photo lightbox
   ============================================================ */
function updateCamera(idx, dir, playSequence = true) {
  const v = views[idx],
    vw = window.innerWidth,
    vh = window.innerHeight,
    base = Math.max(vw / MAP_WIDTH, vh / MAP_HEIGHT),
    scaleX = idx === SLIDE.overview ? vw / MAP_WIDTH : base * v.z,
    scaleY = idx === SLIDE.overview ? vh / MAP_HEIGHT : base * v.z,
    offsetX = vw * (v.screenX ?? 0.5) - MAP_WIDTH * v.x * scaleX,
    offsetY = vh * (v.pin ? 0.18 : 0.42) - MAP_HEIGHT * v.y * scaleY,
    tx = idx === SLIDE.overview
      ? 0
      : THREE.MathUtils.clamp(offsetX, vw - MAP_WIDTH * scaleX, 0),
    ty = idx === SLIDE.overview
      ? 0
      : THREE.MathUtils.clamp(offsetY, vh - MAP_HEIGHT * scaleY, 0);
  world.classList.toggle("bright", !!v.bright);
  document
    .querySelectorAll(".map-pin")
    .forEach((p) => p.classList.remove("active"));
  if (v.pin) document.getElementById("pin-" + v.pin)?.classList.add("active");

  const current = new DOMMatrixReadOnly(getComputedStyle(world).transform);
  const destination = { x: tx, y: ty, scaleX, scaleY };
  if (!playSequence) {
    if (seq.mode === "walk" || seq.mode === "finalWalk") {
      seq.dur = Math.max(0.2, seq.dur - seq.t);
      seq.t = 0;
      seq.cameraFrom = { x: current.e, y: current.f, scaleX: current.a, scaleY: current.d };
      seq.cameraTo = destination;
      if (seq.mode === "walk") {
        seq.from = seq.currentUv;
        const x = THREE.MathUtils.clamp(current.e + MAP_WIDTH * seq.from.u * current.a, vw * 0.1, vw * 0.9);
        const y = THREE.MathUtils.clamp(current.f + MAP_HEIGHT * seq.from.v * current.d, vh * 0.2, vh * 0.8);
        seq.cameraFrom.x = x - MAP_WIDTH * seq.from.u * current.a;
        seq.cameraFrom.y = y - MAP_HEIGHT * seq.from.v * current.d;
      } else {
        const p = character.position.clone().project(camera);
        seq.screenFrom = {
          x: THREE.MathUtils.clamp((p.x + 1) * vw / 2, vw * 0.1, vw * 0.9),
          y: THREE.MathUtils.clamp((1 - p.y) * vh / 2, vh * 0.2, vh * 0.8),
        };
      }
      updateRoamCamera(0);
    } else {
      world.style.transform = `translate(${tx}px,${ty}px) scale(${scaleX},${scaleY})`;
    }
    return;
  }
  syncScene(idx, dir);
  if (seq.mode === "walk" || seq.mode === "finalWalk") {
    seq.cameraFrom = { x: current.e, y: current.f, scaleX: current.a, scaleY: current.d };
    seq.cameraTo = destination;
    updateRoamCamera(0);
  } else {
    world.style.transform = `translate(${tx}px,${ty}px) scale(${scaleX},${scaleY})`;
  }
}

function pauseAllVideos() {
  document.querySelectorAll("video").forEach((v) => {
    if (!v.closest("#modal")) v.pause();
  });
}

let clearCardTransition = () => {};

function go(n) {
  if (n < 0 || n >= screens.length) return;
  clearCardTransition();
  closeGallery();
  const dir = n - cur;
  const outgoing = screens[cur];
  const incoming = screens[n];
  const cardTransition = (cur === SLIDE.title && n === SLIDE.intro)
    || (cur === SLIDE.intro && n === SLIDE.title);
  pauseAllVideos();
  outgoing.classList.remove("active", "transition-in");
  outgoing
    .querySelectorAll(".story-card.active")
    .forEach((el) => el.classList.remove("active"));
  if (cardTransition) {
    outgoing.inert = true;
    outgoing.classList.add("transition-out");
    incoming.classList.add("transition-in");
    const finish = (event) => {
      if (event.target === outgoing) clearCardTransition();
    };
    clearCardTransition = () => {
      outgoing.removeEventListener("animationend", finish);
      outgoing.classList.remove("transition-out");
      outgoing.inert = false;
      clearCardTransition = () => {};
    };
    outgoing.addEventListener("animationend", finish);
  }
  cur = n;
  window.cur = cur;
  document.body.classList.toggle("arrival-pending", cur === SLIDE.overview && dir > 0 && !sceneFailed);
  screens[cur].classList.add("active");
  screens[cur]
    .querySelectorAll(".story-card")
    .forEach((el) => el.classList.add("active"));
  status.textContent = `${cur + 1} / ${screens.length} • ${screens[cur].dataset.title}`;
  prev.disabled = cur === 0;
  next.disabled = cur === screens.length - 1;
  slideFill.style.width = `${((cur + 1) / screens.length) * 100}%`;
  document.getElementById("conclusion-bg").classList.toggle("show", cur === SLIDE.conclusion);
  updateCamera(cur, dir);

  // Videos autoplay (muted), never the slide show itself.
  if (cur === SLIDE.flight) {
    document.getElementById("flight-vid")?.play().catch(() => {});
  }
  if (cur === SLIDE.hinduism) {
    document.getElementById("kailasa-video")?.play().catch(() => {});
  }
}

/* Full-screen photo slideshow */
function renderGallery() {
  const items = galleries[activeGallery];
  if (!items || !items.length) return;
  const item = items[galleryIdx];
  galleryImg.style.animation = "none";
  void galleryImg.offsetWidth;
  galleryImg.style.animation = "";
  galleryImg.src = item.src;
  galleryImg.alt = item.alt;
  galleryCap.textContent = item.cap;
  galleryCounter.textContent = `${galleryIdx + 1} / ${items.length}`;
}

function scheduleGallery() {
  clearTimeout(galleryTimer);
  galleryTimer = null;
  if (!galleryAuto || !activeGallery) return;
  galleryTimer = setTimeout(() => stepGallery(1), GALLERY_INTERVAL);
}

function openGallery(key, index = 0) {
  if (!galleries[key]) return;
  pauseAllVideos();
  activeGallery = key;
  galleryIdx = index;
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  renderGallery();
  scheduleGallery();
}

function stepGallery(delta) {
  if (!activeGallery) return;
  const len = galleries[activeGallery].length;
  galleryIdx = (galleryIdx + delta + len) % len;
  renderGallery();
  scheduleGallery();
}

function toggleGalleryAuto() {
  galleryAuto = !galleryAuto;
  galleryAutoBtn.textContent = galleryAuto ? content.gallery.pause : content.gallery.play;
  scheduleGallery();
}

function closeGallery() {
  if (!modal.classList.contains("open")) return;
  clearTimeout(galleryTimer);
  galleryTimer = null;
  activeGallery = null;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  galleryImg.removeAttribute("src");
  galleryImg.alt = "";
}

// Inline onclick handlers need these on window.
Object.assign(window, {
  cur,
  go,
  openGallery,
  stepGallery,
  toggleGalleryAuto,
  closeGallery,
});

window.addEventListener("keydown", (e) => {
  if (modal.classList.contains("open")) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeGallery();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepGallery(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepGallery(-1);
    } else if (e.key === " " || e.code === "Space") {
      e.preventDefault();
      toggleGalleryAuto();
    }
    return; // Never change the underlying presentation slide while the lightbox is open
  }
  if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
    e.preventDefault();
    go(cur + 1);
  } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
    e.preventDefault();
    go(cur - 1);
  } else if (e.key === "Home") {
    e.preventDefault();
    go(0);
  } else if (e.key === "End") {
    e.preventDefault();
    go(screens.length - 1);
  } else if (/^[1-8]$/.test(e.key)) {
    go(Number(e.key) - 1);
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  updateCamera(cur, 0, false);
});

go(0);
