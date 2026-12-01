"use client";
// "Live on your wall": the phone's camera fills the screen and the work appears on the wall in front of the visitor,
// at true size, in the oak shadow frame (7 mm oak + 3 mm gap, no mat), never cropped or stretched. It stays where it
// was hung as the phone turns (the motion sensors drive a perspective transform), swipes to the next work, and the
// shutter saves a photo with the work in it. Runs in any phone browser: no app, no AR mode, nothing to install.
// The camera picture never leaves the phone.

import { useCallback, useEffect, useRef, useState } from "react";
import { cameraStream, type LiveStart } from "@/lib/liveStart";

export type LiveWork = {
  slug: string; title: string; image: string; thumb: string; pixels: { w: number; h: number }; size: string;
};

type M3 = number[];
type Q = [number, number, number, number]; // w, x, y, z

// Field of view across the long side of a phone's main camera. Most phones are 63–70°. The distance setting
// corrects for the rest.
const FOV_LONG = (65 * Math.PI) / 180;
const FRAME_CM = 1.0; // oak shadow frame: 7 mm oak + 3 mm gap
const SLICE = 56; // px of oak and gap around the edge of /brand/frame-oak.png
const D_MIN = 0.6, D_MAX = 8; // metres
const POS_Y = 0.3; // a camera picture shown whole sits this far down the spare space, clear of the bottom panel
const FACING = (35 * Math.PI) / 180; // the phone counts as facing a wall when it points within 35° of level

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const nums = (s: string) => (s.match(/\d+(\.\d+)?/g) || []).map(Number);
const sizeText = (s: string) => s.replace(/\s*x\s*/i, " × ");

/* ---- 3x3 matrices ---- */
const mul3 = (a: M3, b: M3): M3 => {
  const o: M3 = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
  return o;
};
const tr3 = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
function inv3(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}
const applyH = (m: M3, x: number, y: number) => {
  const w = m[6] * x + m[7] * y + m[8];
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w, w };
};
const cssMatrix = (m: M3) => `matrix3d(${m[0]},${m[3]},0,${m[6]},${m[1]},${m[4]},0,${m[7]},0,0,1,0,${m[2]},${m[5]},0,${m[8]})`;
const I3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
type V3 = [number, number, number];
const mulv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const unit = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/* ---- quaternions, for smoothing the motion sensor ---- */
const qmul = (a: Q, b: Q): Q => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const qaxis = (ax: 0 | 1 | 2, rad: number): Q => {
  const q: Q = [Math.cos(rad / 2), 0, 0, 0];
  q[ax + 1] = Math.sin(rad / 2);
  return q;
};
function qnlerp(a: Q, b: Q, t: number): Q {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = dot < 0 ? -1 : 1;
  const o = a.map((v, i) => v + (s * b[i] - v) * t) as Q, n = Math.hypot(...o);
  return o.map((v) => v / n) as Q;
}
const qmat = ([w, x, y, z]: Q): M3 => [
  1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
  2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
  2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
];
const D_FLIP: M3 = [1, 0, 0, 0, -1, 0, 0, 0, -1]; // device axes (y up, z towards the viewer) to camera axes (y down, z ahead)

/* ---- the framed work as one picture ---- */
const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImg(src: string) {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise((res, rej) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
    imgCache.set(src, p);
  }
  return p;
}

type Piece = { canvas: HTMLCanvasElement; wCm: number; hCm: number };

/** The photograph at its own proportions with the area of the listed size, inside the 10 mm oak shadow frame. */
async function compose(work: LiveWork, size: string): Promise<Piece> {
  const [img, fr] = await Promise.all([loadImg(work.image), loadImg("/brand/frame-oak.png")]);
  const [a, b] = nums(size);
  const s = Math.sqrt(((a || 100) * (b || 100)) / (work.pixels.w * work.pixels.h));
  const artW = work.pixels.w * s, artH = work.pixels.h * s;
  const wCm = artW + 2 * FRAME_CM, hCm = artH + 2 * FRAME_CM;
  const k = 1500 / Math.max(wCm, hCm); // px per cm in the picture
  const c = document.createElement("canvas");
  c.width = Math.round(wCm * k); c.height = Math.round(hCm * k);
  const x = c.getContext("2d")!;
  const W = c.width, H = c.height, t = FRAME_CM * k, S = fr.naturalWidth, n = SLICE;
  x.imageSmoothingQuality = "high";
  x.drawImage(img, t, t, W - 2 * t, H - 2 * t);
  x.drawImage(fr, 0, 0, n, n, 0, 0, t, t);
  x.drawImage(fr, S - n, 0, n, n, W - t, 0, t, t);
  x.drawImage(fr, 0, S - n, n, n, 0, H - t, t, t);
  x.drawImage(fr, S - n, S - n, n, n, W - t, H - t, t, t);
  x.drawImage(fr, n, 0, S - 2 * n, n, t, 0, W - 2 * t, t);
  x.drawImage(fr, n, S - n, S - 2 * n, n, t, H - t, W - 2 * t, t);
  x.drawImage(fr, 0, n, n, S - 2 * n, 0, t, t, H - 2 * t);
  x.drawImage(fr, S - n, n, n, S - 2 * n, W - t, t, t, H - 2 * t);
  return { canvas: c, wCm, hCm };
}

/** Draws a picture through a perspective transform by splitting it into small triangles (canvas has no 3D). */
function warp(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, T: M3, cssW: number, cssH: number, r: number, ox = 0, oy = 0) {
  const N = 14, iw = img.width, ih = img.height;
  const P = (i: number, j: number) => {
    const p = applyH(T, (i / N) * cssW, (j / N) * cssH);
    return { x: (p.x - ox) * r, y: (p.y - oy) * r, u: (i / N) * iw, v: (j / N) * ih };
  };
  const tri = (a: ReturnType<typeof P>, b: typeof a, c: typeof a) => {
    const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, g = (p: typeof a) => {
      const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1;
      return [p.x + (dx / l) * 0.7, p.y + (dy / l) * 0.7];
    };
    const d = a.u * (b.v - c.v) + b.u * (c.v - a.v) + c.u * (a.v - b.v);
    if (!d) return;
    const m11 = (a.x * (b.v - c.v) + b.x * (c.v - a.v) + c.x * (a.v - b.v)) / d;
    const m12 = (a.y * (b.v - c.v) + b.y * (c.v - a.v) + c.y * (a.v - b.v)) / d;
    const m21 = (a.x * (c.u - b.u) + b.x * (a.u - c.u) + c.x * (b.u - a.u)) / d;
    const m22 = (a.y * (c.u - b.u) + b.y * (a.u - c.u) + c.y * (b.u - a.u)) / d;
    const dx = (a.x * (b.u * c.v - c.u * b.v) + b.x * (c.u * a.v - a.u * c.v) + c.x * (a.u * b.v - b.u * a.v)) / d;
    const dy = (a.y * (b.u * c.v - c.u * b.v) + b.y * (c.u * a.v - a.u * c.v) + c.y * (a.u * b.v - b.u * a.v)) / d;
    ctx.save();
    ctx.beginPath();
    const [p0, p1, p2] = [g(a), g(b), g(c)];
    ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.closePath(); ctx.clip();
    ctx.setTransform(m11, m12, m21, m22, dx, dy);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i, j + 1), d = P(i + 1, j + 1);
    tri(a, b, c); tri(b, d, c);
  }
}

function dimmed(src: HTMLCanvasElement, f: number) {
  if (f >= 0.995) return src;
  const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
  const x = c.getContext("2d")!; x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { p[i] *= f; p[i + 1] *= f; p[i + 2] *= f; }
  x.putImageData(d, 0, 0);
  return c;
}

type Shot = { url: string; file: File; share: boolean };
type Pt = { pointerId: number; clientX: number; clientY: number; target: EventTarget | null };
const isUI = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("[data-ui]");

export default function LiveWall({
  start, works, startSlug, startSize, onClose,
}: { start: LiveStart; works: LiveWork[]; startSlug: string; startSize?: string; onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLCanvasElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null), bottomRef = useRef<HTMLDivElement>(null);

  const [idx, setIdx] = useState(() => Math.max(0, works.findIndex((w) => w.slug === startSlug)));
  const [dist, setDist] = useState(3); // metres
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [fade, setFade] = useState(false);
  const [hint, setHint] = useState(true);
  const [shot, setShot] = useState<Shot | null>(null);
  const [flash, setFlash] = useState(false);
  // camera: waiting for permission, waiting a long time, needs a tap to start (some browsers, e.g. Brave), or running
  const [cam, setCam] = useState<"asking" | "slow" | "tap" | "on">("asking");
  const [raise, setRaise] = useState(false);
  // "cover" fills the screen. Some browsers (Firefox on Android) hand over a landscape picture on an upright phone even
  // when asked otherwise; filling the screen with that would zoom in about four times, so it is shown whole instead.
  const [fit, setFit] = useState<"cover" | "contain">("cover");
  const fitRef = useRef<"cover" | "contain">("cover");
  // "Wide" shows the camera's whole picture, like the phone's own camera app; "Fill" fills the screen (cutting the sides)
  const [wide, setWide] = useState(true);
  const wideRef = useRef(true);
  const [band, setBand] = useState({ t: 0, r: 0, b: 0, l: 0 }); // bars around a picture shown whole; the work stays inside
  const swapTried = useRef(false); // phone pointing at the floor or ceiling, so the work isn't hung yet

  const work = works[idx];
  const sizeOf = useCallback((w: LiveWork) => (w.slug === startSlug && startSize ? startSize : w.size), [startSlug, startSize]);

  // everything the animation loop reads lives in refs, so the loop never waits on React
  const st = useRef({
    piece: null as Piece | null, dist: 3, q: null as Q | null, qs: null as Q | null, motion: false,
    R0: null as M3 | null, ax: 0, ay: 0, anchored: false, T: I3, w: 0, h: 0, k: 0, bright: 1, visible: true,
    // "follow": the work sits in the middle of the screen until the phone faces a wall; "hung": it stays on the wall
    mode: "follow" as "follow" | "hung", upSince: 0, offSince: 0, raise: false, lastT: 0,
    yaw: 0, // turn of the wall about the upright, set by a two-finger twist, for walls not seen square-on
    // the work hangs on an upright wall: d is the direction from the phone to its centre (room axes: x east, y north,
    // z up), P its centre in cm, u and v the wall's right and up directions. RD turns camera directions into room ones.
    d: null as V3 | null, P: null as V3 | null, u: [1, 0, 0] as V3, RD: null as M3 | null, f: 1,
  });

  /* camera */
  const streamRef = useRef<MediaStream | null>(null), deadRef = useRef(false);
  const play = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.play().then(() => setCam("on")).catch(() => setCam("tap"));
  }, []);
  const attach = useCallback((p: Promise<MediaStream>) => {
    setCam("asking");
    const slow = setTimeout(() => setCam((c) => (c === "asking" ? "slow" : c)), 2000);
    p.then((s) => {
      clearTimeout(slow);
      if (deadRef.current) { s.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = s;
      const v = videoRef.current!;
      v.muted = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", "");
      v.srcObject = s;
      play();
      // a browser that won't let the video start by itself gets a "Tap to start the camera" button
      setTimeout(() => { if (!deadRef.current && (v.paused || v.readyState < 2)) setCam("tap"); }, 2500);
    }).catch((e: DOMException) => {
      clearTimeout(slow);
      setError((e?.name === "NotAllowedError" || e?.name === "SecurityError"
        ? "Camera access is turned off for this site. Allow the camera for this site in your browser settings, then try again."
        : e?.name === "NotReadableError" ? "Another app or browser tab is using the camera. Close it, then try again."
        : "We couldn't start your camera on this device.") + ` (${e?.name || e?.message || "unknown"})`);
    });
  }, [play]);
  useEffect(() => {
    deadRef.current = false;
    attach(start.stream);
    start.motion.then((ok) => { st.current.motion = ok; });
    return () => { deadRef.current = true; streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  }, [start, attach]);
  const retry = () => { setError(null); attach(cameraStream()); };

  /* motion sensor */
  useEffect(() => {
    const onOri = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      const r = Math.PI / 180;
      const ang = ((screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) * r);
      let q = qmul(qmul(qaxis(2, e.alpha * r), qaxis(0, e.beta * r)), qaxis(1, e.gamma * r));
      q = qmul(q, qaxis(2, ang));
      st.current.q = q;
      st.current.motion = true;
    };
    addEventListener("deviceorientation", onOri);
    return () => removeEventListener("deviceorientation", onOri);
  }, []);

  // where the work first appears: a little above the middle, or the middle of a camera picture shown whole
  const homeAt = () => {
    if (fitRef.current === "cover") return innerHeight / 2 - innerHeight * 0.06;
    const L = layout();
    return L.oy + L.dh / 2;
  };

  /* hang the work at the middle of the screen, facing the camera, at the chosen distance ("Hang here") */
  const anchor = useCallback(() => {
    const s = st.current;
    s.ax = innerWidth / 2; s.ay = homeAt();
    s.d = null; // taken from the middle of the screen on the next frame
    s.anchored = true; s.mode = "hung"; s.offSince = 0;
  }, []);
  /* show the work in front of the phone, and hang it once the phone faces a wall */
  const begin = useCallback(() => {
    const s = st.current;
    s.ax = innerWidth / 2; s.ay = homeAt();
    s.d = null; s.anchored = true; s.mode = "follow"; s.upSince = 0; s.offSince = 0;
  }, []);

  /* focal length in screen px, from the video size and how it is scaled to cover the screen */
  const layout = () => {
    const v = videoRef.current;
    const vw = v?.videoWidth || 1080, vh = v?.videoHeight || 1920, W = innerWidth, H = innerHeight;
    const scale = fitRef.current === "cover" ? Math.max(W / vw, H / vh) : Math.min(W / vw, H / vh);
    const dw = vw * scale, dh = vh * scale, ox = (W - dw) / 2, oy = (H - dh) * (fitRef.current === "cover" ? 0.5 : POS_Y);
    // the camera picture's long side normally spans the lens's long side; a landscape picture on an upright phone
    // (or the reverse) is a crop across the lens's short side, which sees about three quarters as far
    const matches = (vw >= vh) === (W >= H);
    const half = matches ? Math.tan(FOV_LONG / 2) : Math.tan(FOV_LONG / 2) * 0.75;
    return { vw, vh, scale, dw, dh, ox, oy, f: ((Math.max(vw, vh) / 2) / half) * scale };
  };
  const focal = () => layout().f;
  /* the camera picture's shape against the screen's: ask again the other way round once, else show it whole */
  const checkShape = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const matches = (v.videoWidth >= v.videoHeight) === (innerWidth >= innerHeight);
    if (!matches && !swapTried.current) {
      swapTried.current = true;
      attach(cameraStream(v.videoHeight, v.videoWidth));
      return;
    }
    const want = matches && !wideRef.current ? "cover" : "contain";
    fitRef.current = want; setFit(want);
    const L = layout();
    setBand(want === "contain"
      ? { t: Math.max(0, L.oy), l: Math.max(0, L.ox), b: Math.max(0, innerHeight - L.oy - L.dh), r: Math.max(0, innerWidth - L.ox - L.dw) }
      : { t: 0, r: 0, b: 0, l: 0 });
  };

  /* animation loop */
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const s = st.current, p = s.piece, el = holderRef.current;
      if (!p || !el || !s.anchored) return;
      // smoothing that takes the same time whatever the frame rate (about 50 ms to settle), so slow phones keep up
      const tNow = performance.now(), dt = Math.min(500, tNow - (s.lastT || tNow)); s.lastT = tNow;
      if (s.q) {
        if (!s.qs) s.qs = s.q;
        else {
          const dot = Math.abs(s.qs[0] * s.q[0] + s.qs[1] * s.q[1] + s.qs[2] * s.q[2] + s.qs[3] * s.q[3]);
          const ang = 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI; // degrees between shown and measured
          const tau = ang < 0.6 ? 220 : ang > 4 ? 35 : 220 - ((ang - 0.6) / 3.4) * 185; // ms
          s.qs = qnlerp(s.qs, s.q, 1 - Math.exp(-dt / tau));
        }
      }
      const f = focal(), cx = innerWidth / 2, cy = innerHeight / 2, now = performance.now();
      let raise = false;
      const k = f / (s.dist * 100); // screen px per cm of wall, straight ahead at the set distance
      const w = p.wCm * k, h = p.hCm * k, homeY = homeAt();
      // without motion sensors the work simply sits on the screen where it was put
      let T: M3 = [1, 0, s.ax - w / 2, 0, 1, s.ay - h / 2, 0, 0, 1];
      s.RD = null; s.P = null; s.f = f;
      if (s.qs) {
        const R = qmat(s.qs), RD = mul3(R, D_FLIP), C = tr3(RD); // camera to room, room to camera
        const elev = Math.asin(clamp(-R[8], -1, 1)); // how far the camera points above or below level
        const ray = (x: number, y: number) => unit(mulv(RD, [(x - cx) / f, (y - cy) / f, 1]));
        // where the phone points, but kept within maxDeg of level, so a work hung while sitting with the phone tipped
        // down still hangs near eye level and is in view after standing up
        const aim = (maxDeg: number): V3 => {
          const r = ray(cx, homeY), hz = Math.hypot(r[0], r[1]) || 1, e = clamp(Math.asin(clamp(r[2], -1, 1)), -maxDeg * Math.PI / 180, maxDeg * Math.PI / 180);
          return [(r[0] / hz) * Math.cos(e), (r[1] / hz) * Math.cos(e), Math.sin(e)];
        };
        s.RD = RD;
        if (s.mode === "follow") {
          // the work stays in front of the phone until it has faced a wall for a moment, then stays on that wall
          s.d = aim(6);
          if (Math.abs(elev) < FACING) { s.upSince = s.upSince || now; if (now - s.upSince > 300) { s.mode = "hung"; s.offSince = 0; } }
          else { s.upSince = 0; raise = true; }
        }
        if (!s.d) s.d = aim(35); // "Hang here": where the phone points
        const d = s.d, hl = Math.hypot(d[0], d[1]);
        if (hl > 0.45) {
          // an upright wall facing the phone at the set distance; the work's edges are level and plumb on it, so it
          // stays square however the phone is held
          const D = s.dist * 100 / hl, P: V3 = [d[0] * D, d[1] * D, d[2] * D];
          const cy0 = Math.cos(s.yaw), sy0 = Math.sin(s.yaw), nx = d[0] / hl, ny = d[1] / hl;
          const n: V3 = [nx * cy0 - ny * sy0, nx * sy0 + ny * cy0, 0], u: V3 = [n[1], -n[0], 0];
          const K: M3 = [f, 0, cx, 0, f, cy, 0, 0, 1], KC = mul3(K, C);
          const Ku = mulv(KC, u), Kv = mulv(KC, [0, 0, 1]), KP = mulv(KC, P);
          const a = (w / 2) / k, b = (h / 2) / k;
          T = [
            Ku[0] / k, -Kv[0] / k, KP[0] - a * Ku[0] + b * Kv[0],
            Ku[1] / k, -Kv[1] / k, KP[1] - a * Ku[1] + b * Kv[1],
            Ku[2] / k, -Kv[2] / k, KP[2] - a * Ku[2] + b * Kv[2],
          ];
          s.P = P; s.u = u;
        } else {
          // pointing almost straight at the floor or ceiling: no wall to hang it on, so keep it in front of the phone
          T = [1, 0, cx - w / 2, 0, 1, homeY - h / 2, 0, 0, 1];
        }
      }
      const corners = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => applyH(T, x, y));
      const vis = corners.every((c) => c.w > 0.05);
      if (s.mode === "hung" && s.qs) {
        // most of the work has been out of sight for a moment (the visitor stood up, turned round, walked to another
        // wall): bring it back in front of the phone. "In sight" is the clear part of the screen, between the top bar
        // and the panel at the bottom, which hides whatever is behind it.
        const Lc = layout(); // with a picture shown whole, only the picture itself counts
        const top = Math.max(topRef.current?.getBoundingClientRect().bottom ?? 0, Lc.oy);
        const bottom = Math.min((bottomRef.current?.getBoundingClientRect().top ?? innerHeight) + 40, Lc.oy + Lc.dh);
        let seen = 0;
        if (vis) {
          const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
          const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          const iw = Math.max(0, Math.min(x1, innerWidth) - Math.max(x0, 0)), ih = Math.max(0, Math.min(y1, bottom) - Math.max(y0, top));
          seen = (iw * ih) / Math.max(1, (x1 - x0) * (y1 - y0));
        }
        const dragging = g.current.pts.size > 0;
        if (seen < 0.6 && !dragging) { s.offSince = s.offSince || now; if (now - s.offSince > 700) { s.mode = "follow"; s.upSince = 0; s.offSince = 0; } }
        else s.offSince = 0;
      }
      if (raise !== s.raise) { s.raise = raise; setRaise(raise); }
      s.T = T; s.w = w; s.h = h; s.k = k; s.visible = vis;
      el.style.width = w + "px"; el.style.height = h + "px";
      el.style.transform = cssMatrix(T);
      el.style.visibility = vis ? "visible" : "hidden";

      const sh = shadowRef.current;
      if (sh) sh.style.boxShadow = `${0.6 * k}px ${1.8 * k}px ${3.5 * k}px rgba(0,0,0,0.38), 0 ${0.3 * k}px ${0.8 * k}px rgba(0,0,0,0.25)`;
      if (artRef.current) artRef.current.style.filter = `brightness(${s.bright.toFixed(3)})`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* match the work's brightness to the room the camera sees */
  useEffect(() => {
    const c = document.createElement("canvas"); c.width = c.height = 24;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    const id = setInterval(() => {
      const v = videoRef.current;
      if (!v || v.readyState < 2) return;
      x.drawImage(v, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data;
      let L = 0;
      for (let i = 0; i < d.length; i += 4) L += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      L /= (d.length / 4) * 255;
      const target = clamp(0.72 + 0.45 * L, 0.78, 1.02), s = st.current;
      s.bright += (target - s.bright) * 0.5;
    }, 700);
    return () => clearInterval(id);
  }, []);

  /* the current work's picture */
  useEffect(() => {
    let live = true;
    setFade(true);
    compose(work, sizeOf(work)).then((p) => {
      if (!live) return;
      const c = artRef.current!;
      c.width = p.canvas.width; c.height = p.canvas.height;
      c.getContext("2d")!.drawImage(p.canvas, 0, 0);
      st.current.piece = p;
      requestAnimationFrame(() => setFade(false));
    });
    // fetch the neighbours now, so the next swipe is instant
    [works[(idx + 1) % works.length], works[(idx - 1 + works.length) % works.length]].forEach((w) => loadImg(w.image).catch(() => {}));
    return () => { live = false; };
  }, [idx, work, works, sizeOf]);

  useEffect(() => { st.current.dist = dist; }, [dist]);

  /* lock the page behind, close on Escape, re-hang when the phone turns */
  useEffect(() => {
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const turn = () => setTimeout(begin, 300);
    addEventListener("keydown", key);
    addEventListener("orientationchange", turn);
    const t = setTimeout(() => setHint(false), 6000);
    return () => {
      document.documentElement.style.overflow = prev;
      removeEventListener("keydown", key); removeEventListener("orientationchange", turn); clearTimeout(t);
    };
  }, [onClose, begin]);

  const go = useCallback((step: number) => { setIdx((i) => (i + step + works.length) % works.length); setHint(false); }, [works.length]);

  /* touch fallback for older iPhones (before iOS 13) that have no pointer events */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || "PointerEvent" in window) return;
    const each = (fn: (p: Pt) => void) => (e: TouchEvent) => {
      if (isUI(e.target)) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        fn({ pointerId: t.identifier, clientX: t.clientX, clientY: t.clientY, target: e.target });
      }
    };
    const down = each((p) => onDownRef.current(p)), move = each((p) => onMoveRef.current(p)), up = each((p) => onUpRef.current(p));
    const o = { passive: false } as AddEventListenerOptions;
    root.addEventListener("touchstart", down, o); root.addEventListener("touchmove", move, o);
    root.addEventListener("touchend", up, o); root.addEventListener("touchcancel", up, o);
    return () => {
      root.removeEventListener("touchstart", down); root.removeEventListener("touchmove", move);
      root.removeEventListener("touchend", up); root.removeEventListener("touchcancel", up);
    };
  }, []);

  /* gestures: swipe for the next work, drag the work to move it, pinch to set the distance */
  const g = useRef({
    pts: new Map<number, { x: number; y: number }>(), x: 0, y: 0, t: 0, onArt: false, ax: 0, ay: 0,
    pinch: 0, pinchDist: 2, moved: false,
    Ti: I3, P: null as V3 | null, u: [1, 0, 0] as V3, k: 1, d: null as V3 | null, ang: 0, yaw: 0,
  });
  // a screen point, on the work's own picture (px across and down from its top-left corner) as it was at touch-down
  const onPic = (Ti: M3, x: number, y: number) => applyH(Ti, x, y);
  const dragTo = (x: number, y: number) => {
    const G = g.current, s = st.current, a = onPic(G.Ti, G.x, G.y), b = onPic(G.Ti, x, y);
    const dx = b.x - a.x, dy = b.y - a.y;
    if (G.P) {
      const cm = 1 / G.k, P: V3 = [G.P[0] + dx * cm * G.u[0], G.P[1] + dx * cm * G.u[1], G.P[2] - dy * cm];
      s.d = unit(P);
    } else { s.ax = G.ax + dx; s.ay = G.ay + dy; }
  };
  const onDown = (e: Pt) => {
    const G = g.current;
    if (isUI(e.target)) return;
    G.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { (e.target as Element & { setPointerCapture?: (id: number) => void })?.setPointerCapture?.(e.pointerId); } catch { /* touch fallback */ }
    if (G.pts.size === 1) {
      const s = st.current, Ti = inv3(s.T), p = onPic(Ti, e.clientX, e.clientY);
      G.onArt = p.w > 0 && p.x >= 0 && p.x <= s.w && p.y >= 0 && p.y <= s.h;
      G.x = e.clientX; G.y = e.clientY; G.t = performance.now(); G.ax = s.ax; G.ay = s.ay; G.moved = false;
      G.Ti = Ti; G.P = s.P; G.u = s.u; G.k = s.k; G.d = s.d;
      if (G.onArt && s.mode === "follow") { s.mode = "hung"; s.offSince = 0; } // touching it hangs it where it is
    } else if (G.pts.size === 2) {
      const [a, b] = [...G.pts.values()];
      G.pinch = Math.hypot(a.x - b.x, a.y - b.y); G.pinchDist = st.current.dist;
      G.ang = Math.atan2(b.y - a.y, b.x - a.x); G.yaw = st.current.yaw;
      st.current.ax = G.ax; st.current.ay = G.ay; if (G.d) st.current.d = G.d; // a pinch is not a move
    }
  };
  const onMove = (e: Pt) => {
    const G = g.current;
    if (!G.pts.has(e.pointerId)) return;
    G.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (G.pts.size === 2) {
      const [a, b] = [...G.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (G.pinch > 0) setDist(clamp(G.pinchDist * (G.pinch / d), D_MIN, D_MAX));
      // twisting two fingers swings the work round on its upright axis, to lie flat on a wall seen at an angle
      let turn = Math.atan2(b.y - a.y, b.x - a.x) - G.ang;
      if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
      st.current.yaw = clamp(G.yaw + turn, -1.05, 1.05); // up to 60° either way
      return;
    }
    if (G.onArt) {
      if (Math.hypot(e.clientX - G.x, e.clientY - G.y) > 6) G.moved = true;
      dragTo(e.clientX, e.clientY);
    }
  };
  const onUp = (e: Pt) => {
    const G = g.current;
    if (!G.pts.has(e.pointerId)) return;
    const n = G.pts.size;
    G.pts.delete(e.pointerId);
    if (n !== 1) { G.onArt = false; G.pinch = 0; return; }
    const dx = e.clientX - G.x, dy = e.clientY - G.y, dt = performance.now() - G.t;
    const flick = Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4 && (dt < 350 || !G.onArt);
    if (flick) {
      if (G.onArt) { st.current.ax = G.ax; st.current.ay = G.ay; if (G.d) st.current.d = G.d; } // a swipe, not a move
      go(dx < 0 ? 1 : -1);
    }
  };

  const onDownRef = useRef(onDown), onMoveRef = useRef(onMove), onUpRef = useRef(onUp);
  onDownRef.current = onDown; onMoveRef.current = onMove; onUpRef.current = onUp;

  /* take the photo: the camera picture as the screen shows it, with the work drawn in */
  async function capture() {
    const v = videoRef.current, s = st.current;
    if (!v || !s.piece || v.readyState < 2) return;
    setFlash(true); setTimeout(() => setFlash(false), 180);
    const L = layout(), W = innerWidth, H = innerHeight, r = 1 / L.scale;
    const X0 = Math.max(L.ox, 0), Y0 = Math.max(L.oy, 0), X1 = Math.min(L.ox + L.dw, W), Y1 = Math.min(L.oy + L.dh, H);
    const out = document.createElement("canvas");
    out.width = Math.round((X1 - X0) * r); out.height = Math.round((Y1 - Y0) * r);
    const x = out.getContext("2d")!;
    x.drawImage(v, (X0 - L.ox) * r, (Y0 - L.oy) * r, (X1 - X0) * r, (Y1 - Y0) * r, 0, 0, out.width, out.height);
    if (s.visible) {
      const q = [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]].map(([a, b]) => applyH(s.T, a, b));
      const shadow = (ox: number, oy: number, blur: number, alpha: number) => {
        x.save();
        x.shadowColor = `rgba(0,0,0,${alpha})`; x.shadowBlur = blur * s.k * r; x.shadowOffsetX = ox * s.k * r; x.shadowOffsetY = oy * s.k * r;
        x.fillStyle = "#000"; x.beginPath();
        q.forEach((p, i) => (i ? x.lineTo((p.x - X0) * r, (p.y - Y0) * r) : x.moveTo((p.x - X0) * r, (p.y - Y0) * r))); x.closePath(); x.fill();
        x.restore();
      };
      shadow(0.6, 1.8, 3.5, 0.38); shadow(0, 0.3, 0.8, 0.25);
      warp(x, dimmed(s.piece.canvas, s.bright), s.T, s.w, s.h, r, X0, Y0);
    }
    // a discreet caption so the photo says what the work is
    const fs = Math.round(out.width * 0.032), pad = Math.round(fs * 0.9);
    const grad = x.createLinearGradient(0, out.height - fs * 4.2, 0, out.height);
    grad.addColorStop(0, "rgba(0,0,0,0)"); grad.addColorStop(1, "rgba(0,0,0,0.55)");
    x.fillStyle = grad; x.fillRect(0, out.height - fs * 4.2, out.width, fs * 4.2);
    x.fillStyle = "#fff"; x.textBaseline = "alphabetic";
    x.font = `${fs}px "Cormorant Garamond", Georgia, serif`;
    x.fillText(`${work.title}, ${sizeText(sizeOf(work))}`, pad, out.height - pad - fs * 1.15);
    x.font = `${Math.round(fs * 0.62)}px system-ui, sans-serif`;
    x.globalAlpha = 0.85;
    x.fillText("Fifty Pages of Shades · Nick Brand · fiftypagesofshades.com", pad, out.height - pad);
    x.globalAlpha = 1;
    const blob: Blob | null = await new Promise((res) => out.toBlob(res, "image/jpeg", 0.92));
    if (!blob) return;
    const name = `${work.slug}-on-my-wall.jpg`;
    let file: File;
    try { file = new File([blob], name, { type: "image/jpeg" }); } catch { file = Object.assign(blob, { name, lastModified: Date.now() }) as File; }
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    let share = false;
    try { share = !!nav.canShare?.({ files: [file] }); } catch { share = false; }
    setShot({ url: URL.createObjectURL(blob), file, share });
  }

  async function saveShot() {
    if (!shot) return;
    if (shot.share) {
      try { await navigator.share({ files: [shot.file], title: work.title }); return; } catch (e) { if ((e as DOMException).name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = shot.url; a.download = shot.file.name; a.click();
  }

  const closeShot = () => { if (shot) URL.revokeObjectURL(shot.url); setShot(null); };

  const btn = "flex items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md active:scale-95 transition";

  return (
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label="Live on your wall"
      className="fixed top-0 right-0 bottom-0 left-0 z-[200] select-none overflow-hidden bg-black text-white"
      style={{ touchAction: "none", height: "100dvh" }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>

      <video ref={videoRef} playsInline muted autoPlay
        onLoadedMetadata={() => { checkShape(); setReady(true); setTimeout(begin, 60); }}
        onResize={checkShape}
        onPlaying={() => { setCam("on"); setReady(true); }}
        className={`absolute top-0 right-0 bottom-0 left-0 h-full w-full ${fit === "cover" ? "object-cover" : "object-contain"}`}
        style={{ objectPosition: fit === "cover" ? "50% 50%" : `50% ${POS_Y * 100}%` }} />

      <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-0"
        style={fit === "contain" ? { clipPath: `inset(${band.t}px ${band.r}px ${band.b}px ${band.l}px)`, WebkitClipPath: `inset(${band.t}px ${band.r}px ${band.b}px ${band.l}px)` } : undefined}>
      <div ref={holderRef} className="pointer-events-none absolute left-0 top-0" style={{ transformOrigin: "0 0", willChange: "transform", transition: "opacity 250ms ease" }}>
        <div className="absolute top-0 right-0 bottom-0 left-0" style={{ opacity: fade || !ready ? 0 : 1, transition: "opacity 160ms ease" }}>
          <div ref={shadowRef} className="absolute top-0 right-0 bottom-0 left-0" />
          <canvas ref={artRef} className="absolute top-0 right-0 bottom-0 left-0 h-full w-full" />
        </div>
      </div>
      </div>

      {/* top bar */}
      <div ref={topRef} className="absolute inset-x-0 top-0 flex items-start justify-between p-4" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
        <button data-ui onClick={onClose} aria-label="Close" className={`${btn} h-11 w-11 text-2xl leading-none`}>×</button>
        <button data-ui onClick={() => { wideRef.current = !wideRef.current; setWide(wideRef.current); checkShape(); setTimeout(() => { st.current.mode = "follow"; st.current.upSince = 0; }, 50); }}
          aria-label={wide ? "Fill the screen" : "Show the whole camera view"}
          className={`${btn} h-11 px-3 text-[11px] uppercase tracking-widest2`}>{wide ? "Fill" : "Wide"}</button>
        <div data-ui className="flex items-center rounded-full bg-black/45 px-1 py-1 text-sm backdrop-blur-md">
          <button aria-label="Closer" onClick={() => setDist((d) => clamp(+(d - 0.25).toFixed(2), D_MIN, D_MAX))} className="h-9 w-9 rounded-full text-lg active:bg-white/20">−</button>
          <span className="mx-1 min-w-[7.5rem] text-center tabular-nums">{dist.toFixed(1)} m from wall</span>
          <button aria-label="Further" onClick={() => setDist((d) => clamp(+(d + 0.25).toFixed(2), D_MIN, D_MAX))} className="h-9 w-9 rounded-full text-lg active:bg-white/20">+</button>
        </div>
      </div>

      {cam === "slow" && !error && (
        <div className="pointer-events-none absolute inset-x-6 top-1/3 mx-auto max-w-sm text-center text-sm leading-snug text-white/85">
          Starting the camera&hellip;<br />If your browser asks, tap <b>Allow</b>.
        </div>
      )}

      {cam === "tap" && !error && (
        <div data-ui className="absolute top-0 right-0 bottom-0 left-0 z-10 flex items-center justify-center bg-black/60 p-8">
          <button onClick={play} className="border border-white bg-white px-8 py-5 text-xs uppercase tracking-widest2 text-black">
            Tap to start the camera
          </button>
        </div>
      )}

      {raise && ready && cam === "on" && !error && (
        <div className="pointer-events-none absolute inset-x-6 top-24 mx-auto max-w-sm rounded-xl bg-black/50 px-4 py-3 text-center text-sm leading-snug backdrop-blur-md">
          Hold your phone up, facing the wall.
        </div>
      )}

      {hint && !raise && ready && cam === "on" && !error && (
        <div className="pointer-events-none absolute inset-x-6 top-24 mx-auto max-w-sm rounded-xl bg-black/50 px-4 py-3 text-center text-sm leading-snug backdrop-blur-md">
          Stand back and point your phone straight at the wall. Set how far away you are for true size.
          <br />Swipe for the next work. Drag it to move it. Twist two fingers to square it to the wall.
        </div>
      )}

      {/* bottom: title, thumbnails, shutter */}
      <div ref={bottomRef} className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent pt-10"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <div className="px-5 text-center">
          <div className="font-serif text-2xl leading-tight drop-shadow">{work.title}</div>
          <div className="mt-0.5 text-xs uppercase tracking-widest2 text-white/75">{sizeText(sizeOf(work))} · Oak shadow frame</div>
        </div>
        <div data-ui className="mt-3 flex overflow-x-auto px-5 pb-1" style={{ touchAction: "pan-x", scrollbarWidth: "none" }}>
          {works.map((w, i) => (
            <button key={w.slug} onClick={() => setIdx(i)} aria-label={w.title}
              className={`mr-2 h-12 w-12 flex-none overflow-hidden rounded-md border-2 transition ${i === idx ? "border-white" : "border-transparent opacity-70"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.thumb} alt="" className="h-full w-full object-cover" draggable={false} />
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between px-8">
          <button data-ui onClick={() => go(-1)} aria-label="Previous work" className={`${btn} h-11 w-11 text-xl`}>‹</button>
          <div className="flex items-center">
            <button data-ui onClick={anchor} className={`${btn} mr-6 h-11 px-4 text-xs uppercase tracking-widest2`}>Hang here</button>
            <button data-ui onClick={capture} aria-label="Take photo"
              className="h-[72px] w-[72px] rounded-full border-4 border-white bg-white/25 active:scale-95 transition" />
          </div>
          <button data-ui onClick={() => go(1)} aria-label="Next work" className={`${btn} h-11 w-11 text-xl`}>›</button>
        </div>
      </div>

      {flash && <div className="pointer-events-none absolute top-0 right-0 bottom-0 left-0 bg-white/80" />}

      {error && (
        <div data-ui className="absolute top-0 right-0 bottom-0 left-0 flex items-center justify-center bg-black/90 p-8 text-center">
          <div className="max-w-sm">
            <p className="font-serif text-2xl">Live view isn&rsquo;t available</p>
            <p className="mt-3 text-sm text-white/75">{error}</p>
            <a href={`/view-on-your-wall/?work=${encodeURIComponent(work.slug)}`}
              className="mt-6 block border border-white px-6 py-4 text-xs uppercase tracking-widest2">Use a photo of your wall instead</a>
            <button onClick={retry} className="mt-3 block w-full border border-white/50 px-6 py-4 text-xs uppercase tracking-widest2">Try again</button>
            <button onClick={onClose} className="mt-3 block w-full px-6 py-3 text-xs uppercase tracking-widest2 text-white/70">Close</button>
          </div>
        </div>
      )}

      {shot && (
        <div data-ui className="absolute top-0 right-0 bottom-0 left-0 flex flex-col bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shot.url} alt={`${work.title} on your wall`} className="min-h-0 flex-1 object-contain" />
          <div className="flex p-4" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
            <button onClick={closeShot} className="mr-3 flex-1 border border-white/60 px-4 py-4 text-xs uppercase tracking-widest2">Back</button>
            <button onClick={saveShot} className="flex-1 bg-white px-4 py-4 text-xs uppercase tracking-widest2 text-black">Save or share</button>
          </div>
          {!shot.share && <p className="-mt-1 pb-3 text-center text-xs text-white/60">Or press and hold the photo to save it.</p>}
          <a href={`/artworks/${work.slug}/`} className="pb-5 text-center text-xs uppercase tracking-widest2 text-white/70">
            View or enquire about this work
          </a>
        </div>
      )}
    </div>
  );
}
