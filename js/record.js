// Video with the stamp: every camera frame is drawn on a canvas with the stamp on top, and that canvas is recorded.
import { drawStamp } from './stamp.js';

/** The part of the camera picture that is shown and saved: the centre 3:4, then zoomed in. */
export const isLandscape = () => matchMedia('(orientation: landscape)').matches;

export function cropFor(vw, vh, zoom, landscape = false) {
  const aspect = landscape ? 4 / 3 : 3 / 4;
  let cw = vw / vh > aspect ? vh * aspect : vw, ch = vw / vh > aspect ? vh : vw / aspect;
  cw /= zoom; ch /= zoom;
  return { sx: (vw - cw) / 2, sy: (vh - ch) / 2, cw, ch };
}

const MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export const pickMime = () => (typeof MediaRecorder === 'undefined' ? null : MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || '');
export const extensionFor = (mime) => (mime.includes('mp4') ? 'mp4' : 'webm');

export class Recorder {
  /** getModel(now) -> the stamp model for that moment. getZoom() -> current zoom. */
  constructor({ video, getZoom, getModel, getTilt = () => 0 }) {
    Object.assign(this, { video, getZoom, getModel, getTilt });
    this.active = false;
    this.dirty = true;
  }

  get elapsed() { return this.active ? (performance.now() - this.t0) / 1000 : 0; }
  invalidate() { this.dirty = true; }

  async start() {
    const v = this.video;
    if (!v.videoWidth) throw new Error('The camera is not ready');
    const mime = pickMime();
    if (mime === null || !window.MediaRecorder) throw new Error('This browser cannot record video');

    // 3:4, at most 1080 wide, even numbers for the encoder
    // The shape follows how the phone is held when recording starts: 3:4 upright, 4:3 on its side.
    this.landscape = isLandscape();
    const crop = cropFor(v.videoWidth, v.videoHeight, 1, this.landscape);
    const long = Math.min(1440, Math.floor(Math.max(crop.cw, crop.ch) / 2) * 2);
    const short = Math.round((long * 3) / 4 / 2) * 2;
    this.bw = this.landscape ? long : short; this.bh = this.landscape ? short : long;
    // If the phone is turned a quarter when recording starts, the video is on its side (fixed for the whole video).
    this.tilt = this.getTilt();
    const W = this.tilt % 180 ? this.bh : this.bw, H = this.tilt % 180 ? this.bw : this.bh;
    this.W = W; this.H = H;
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = H;
    // Safari only records a canvas that is part of the page
    Object.assign(this.canvas.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none', zIndex: '-1' });
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.layer = document.createElement('canvas'); this.layer.width = W; this.layer.height = H;
    this.layerTime = 0; this.dirty = true;

    const stream = this.canvas.captureStream(30);
    this.audio = null;
    try {
      this.audio = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audio.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch { this.noAudio = true; }   // no microphone permission: silent video

    this.chunks = [];
    this.mime = mime || 'video/mp4';
    this.recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
    if (!mime) this.mime = this.recorder.mimeType || 'video/mp4';
    this.recorder.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.t0 = performance.now();
    this.active = true;
    this.thumbBlob = null;
    this.recorder.start(1000);
    this.frame();
  }

  frame() {
    if (!this.active) return;
    const v = this.video;
    if (v.videoWidth) {
      const { sx, sy, cw, ch } = cropFor(v.videoWidth, v.videoHeight, this.getZoom(), this.landscape);
      const c = this.ctx;
      c.save(); c.translate(this.W / 2, this.H / 2); c.rotate((this.tilt * Math.PI) / 180);
      c.drawImage(v, sx, sy, cw, ch, -this.bw / 2, -this.bh / 2, this.bw, this.bh);
      c.restore();
      const now = performance.now();
      if (this.dirty || now - this.layerTime > 500) {
        const l = this.layer.getContext('2d');
        l.clearRect(0, 0, this.W, this.H);
        drawStamp(l, this.getModel(new Date()), this.W, this.H);
        this.layerTime = now; this.dirty = false;
      }
      this.ctx.drawImage(this.layer, 0, 0);
    }
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => this.frame());
    else requestAnimationFrame(() => this.frame());
  }

  /** The picture on screen right now, with the stamp, as a JPEG blob. */
  still() { return new Promise((r) => this.canvas.toBlob(r, 'image/jpeg', 0.92)); }

  stop() {
    return new Promise((resolve) => {
      const duration = this.elapsed;
      this.active = false;
      this.recorder.onstop = () => {
        this.audio?.getTracks().forEach((t) => t.stop());
        const blob = new Blob(this.chunks, { type: this.mime.split(';')[0] });
        this.layer.width = this.layer.height = 0;
        const frame = this.canvas;
        resolve({ blob, mime: this.mime.split(';')[0], duration, w: this.W, h: this.H, frame, cleanup: () => frame.remove() });
      };
      if (this.recorder.state !== 'inactive') this.recorder.stop(); else this.recorder.onstop();
    });
  }
}
