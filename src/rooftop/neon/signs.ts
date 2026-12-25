// Shop signs and advertising screens, drawn here with original names. No real brands.
import * as THREE from 'three';

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Helvetica Neue", sans-serif';

function canvas(w: number, h: number, draw: Draw): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The largest letter size, up to `size`, at which the text fits. */
const fit = (g: CanvasRenderingContext2D, weight: number, size: number, text: string, room: number): number => {
  g.font = `${weight} ${size}px ${FONT}`;
  const k = Math.min(1, room / g.measureText(text).width);
  g.font = `${weight} ${size * k}px ${FONT}`;
  return size * k;
};

/** Bent glass tube lettering: a colored glow, a colored tube, a nearly white core. */
export const neon = (text: string, col: string, size: number, vertical = false): Draw => (g, w, h) => {
  size = fit(g, 600, size, vertical ? '電' : text, w * 0.8);
  g.lineJoin = 'round';
  const chars = vertical ? [...text] : [text];
  const step = h / (chars.length + 0.25);
  chars.forEach((s, i) => {
    const y = vertical ? step * (i + 0.62) : h / 2;
    for (const [lw, a, c, blur] of [[size * 0.2, 0.22, col, size * 0.35], [size * 0.085, 1, col, size * 0.12], [size * 0.03, 0.9, '#fff', 0]] as const) {
      g.globalAlpha = a;
      g.shadowColor = col;
      g.shadowBlur = blur;
      g.strokeStyle = c;
      g.lineWidth = lw;
      g.strokeText(s, w / 2, y);
    }
  });
  g.globalAlpha = 1;
  g.shadowBlur = 0;
};

/** A lit plastic box with printed letters, slightly uneven and dirty. */
export const lightbox = (text: string, back: string, ink: string, size: number, vertical = false, sub = ''): Draw => (g, w, h) => {
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  const n = Math.max(1, Math.round((vertical ? h : w) / 130));
  for (let i = 0; i < n; i++) {
    const x = vertical ? w / 2 : ((i + 0.5) * w) / n;
    const y = vertical ? ((i + 0.5) * h) / n : h / 2;
    const r = g.createRadialGradient(x, y, 0, x, y, 120);
    r.addColorStop(0, 'rgba(255,255,255,0.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  }
  g.fillStyle = ink;
  const sz = fit(g, 800, size, vertical ? '電' : text, w * 0.86);
  if (vertical) {
    const ch = [...text];
    const step = h / (ch.length + 0.2);
    ch.forEach((s, i) => g.fillText(s, w / 2, step * (i + 0.6)));
  } else {
    g.fillText(text, w / 2, sub ? h * 0.40 : h * 0.52);
    if (sub) {
      g.font = `600 ${sz * 0.3}px ${FONT}`;
      g.fillText(sub, w / 2, h * 0.82);
    }
  }
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(20,14,8,${Math.random() * 0.16})`;
    g.fillRect(Math.random() * w, 0, 1 + Math.random() * 5, h * (0.2 + Math.random() * 0.8));
  }
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.lineWidth = 10;
  g.strokeRect(0, 0, w, h);
};

/** Large screen pictures. */
export const AD_EYE: Draw = (g, w, h) => {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#04303c'); bg.addColorStop(0.5, '#0a8a98'); bg.addColorStop(1, '#052028');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  for (let r = 0.46; r > 0.05; r -= 0.012) {
    g.strokeStyle = `hsla(${182 + r * 60},90%,${76 - r * 100}%,0.75)`;
    g.lineWidth = 1 + Math.random() * 4;
    const a = Math.random() * 6;
    g.beginPath();
    g.arc(w / 2, h * 0.4, r * w, a, a + 1.2 + Math.random() * 4.5);
    g.stroke();
  }
  g.fillStyle = '#eaffff';
  g.beginPath(); g.arc(w / 2, h * 0.4, w * 0.07, 0, 7); g.fill();
  g.font = `200 ${w * 0.17}px ${FONT}`;
  g.fillText('ORBITA', w / 2, h * 0.8);
  g.font = `500 ${w * 0.05}px ${FONT}`;
  g.fillText('視界を、更新する。', w / 2, h * 0.9);
};
export const AD_DRINK: Draw = (g, w, h) => {
  const bg = g.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, h * 0.7);
  bg.addColorStop(0, '#ffb067'); bg.addColorStop(0.4, '#e6384f'); bg.addColorStop(1, '#3a0620');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // A can with a highlight, and drops around it.
  const cw = w * 0.34; const cx = w / 2 - cw / 2; const cy = h * 0.16; const ch = h * 0.5;
  const m = g.createLinearGradient(cx, 0, cx + cw, 0);
  m.addColorStop(0, '#40030f'); m.addColorStop(0.22, '#ffe7da'); m.addColorStop(0.36, '#d81f3c'); m.addColorStop(0.75, '#8e0b24'); m.addColorStop(1, '#ff9a7a');
  g.fillStyle = m;
  g.beginPath(); g.roundRect(cx, cy, cw, ch, cw * 0.16); g.fill();
  g.save(); g.translate(w / 2, cy + ch / 2); g.rotate(-Math.PI / 2); g.fillStyle = '#fff'; g.font = `900 ${cw * 0.5}px ${FONT}`; g.fillText('KAZE', 0, 0); g.restore();
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,240,225,${Math.random() * 0.8})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h * 0.8, Math.random() * w * 0.012, 0, 7); g.fill(); }
  g.fillStyle = '#fff'; g.font = `800 ${w * 0.15}px ${FONT}`; g.fillText('風サイダー', w / 2, h * 0.79);
  g.font = `500 ${w * 0.05}px ${FONT}`; g.fillText('COLD SINCE 2061', w / 2, h * 0.9);
};
export const AD_LINES: Draw = (g, w, h) => {
  g.fillStyle = '#05070c';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'left';
  ['HALCYON', 'TRANSIT', '環状線'].forEach((s, i) => { g.fillStyle = ['#f4f6ff', '#ffb11f', '#f4f6ff'][i]; g.font = `800 ${h * 0.2}px ${FONT}`; g.fillText(s, w * 0.06, h * (0.2 + i * 0.25)); });
  for (let i = 0; i < 9; i++) { g.fillStyle = `hsl(${30 + i * 3},100%,${50 + i * 3}%)`; g.fillRect(w * 0.06 + (i * w * 0.88) / 9, h * 0.88, w * 0.07, h * 0.05); }
};

export interface Sign { mesh: THREE.Mesh; base: number; flicker: number }
/** A flat lit panel. `power` over 1 makes it glow. */
export function panel(w: number, h: number, draw: Draw, power: number, px = 14, flicker = 0): Sign {
  const t = canvas(Math.round(w * px), Math.round(h * px), draw);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  m.material.color.setScalar(power);
  return { mesh: m, base: power, flicker };
}
