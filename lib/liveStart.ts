// Starts the camera and motion sensors for the live wall view. This must run inside the tap on the button itself:
// iPhones only allow motion access, and some browsers only allow the camera, when asked during a tap.

export type LiveStart = { stream: Promise<MediaStream>; motion: Promise<boolean> };

type IOSOrientation = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

// Local testing only (`npm run dev`, page opened with ?livetest): a room photo stands in for the camera.
const devTest = () => process.env.NODE_ENV !== "production" && typeof location !== "undefined" && location.search.includes("livetest");

export function liveSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (devTest()) return true;
  return !!navigator.mediaDevices?.getUserMedia && window.matchMedia("(pointer: coarse)").matches;
}

function fakeCamera(): Promise<MediaStream> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
      c.style.cssText = "position:fixed;left:-9999px;top:0;width:10px;height:10px";
      document.body.appendChild(c);
      const x = c.getContext("2d")!;
      const draw = () => {
        const s = Math.max(c.width / img.width, c.height / img.height);
        x.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
      };
      draw();
      const stream = c.captureStream(15);
      const tick = () => { draw(); if (stream.active) requestAnimationFrame(tick); else c.remove(); };
      requestAnimationFrame(tick);
      res(stream);
    };
    img.onerror = rej;
    img.src = "/rooms/calm-living-room.jpg";
  });
}

export function startLive(): LiveStart {
  if (devTest()) return { stream: fakeCamera(), motion: Promise.resolve(false) };
  const DOE = (typeof DeviceOrientationEvent !== "undefined" ? DeviceOrientationEvent : undefined) as IOSOrientation | undefined;
  const motion: Promise<boolean> = !DOE
    ? Promise.resolve(false)
    : typeof DOE.requestPermission === "function"
      ? DOE.requestPermission().then((r) => r === "granted").catch(() => false)
      : Promise.resolve(true);
  return { stream: cameraStream(), motion };
}

/** The back camera. Also used by "Try again" in the live view, which runs inside that tap. */
export function cameraStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
}
