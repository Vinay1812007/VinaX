/** Small pictures drawn once and stamped many times. Sizes in CSS pixels; `k` is the canvas' pixel ratio. */
export type Sprite = HTMLCanvasElement;

function sheet(w: number, h: number, k: number, draw: (g: CanvasRenderingContext2D) => void): Sprite {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * k);
  c.height = Math.ceil(h * k);
  const g = c.getContext('2d');
  if (g) {
    g.scale(k, k);
    draw(g);
  }
  return c;
}

/** A soft round flake; `edge` 0 … 1 is where it starts to fade. */
export const softDot = (rgb: string, k: number, edge = 0.4): Sprite =>
  sheet(24, 24, k, (g) => {
    const f = g.createRadialGradient(12, 12, 0, 12, 12, 12);
    f.addColorStop(0, `rgb(${rgb})`);
    f.addColorStop(edge, `rgb(${rgb} / 0.85)`);
    f.addColorStop(1, `rgb(${rgb} / 0)`);
    g.fillStyle = f;
    g.fillRect(0, 0, 24, 24);
  });

/** A six-armed crystal; `kind` picks how its arms branch. */
export const crystal = (rgb: string, k: number, kind: number): Sprite =>
  sheet(32, 32, k, (g) => {
    g.translate(16, 16);
    g.strokeStyle = `rgb(${rgb} / 0.95)`;
    g.lineCap = 'round';
    g.lineWidth = 1.3;
    const twigs = [[[6, 4], [10, 3]], [[5, 5], [9, 4], [12, 2]], [[8, 5]]][kind % 3];
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -14);
      for (const [at, long] of twigs) {
        g.moveTo(0, -at);
        g.lineTo(long * 0.8, -at - long * 0.62);
        g.moveTo(0, -at);
        g.lineTo(-long * 0.8, -at - long * 0.62);
      }
      g.stroke();
    }
  });

/** A glossy balloon with its knot, 44 × 58. */
export const balloon = (rgb: string, dark: string, k: number): Sprite =>
  sheet(44, 58, k, (g) => {
    const f = g.createRadialGradient(15, 15, 2, 21, 24, 30);
    f.addColorStop(0, 'rgb(255 255 255 / 0.95)');
    f.addColorStop(0.16, `rgb(${rgb})`);
    f.addColorStop(0.62, `rgb(${rgb})`);
    f.addColorStop(1, `rgb(${dark})`);
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(22, 52);
    g.bezierCurveTo(8, 44, 2, 34, 2, 22);
    g.bezierCurveTo(2, 9, 11, 1, 22, 1);
    g.bezierCurveTo(33, 1, 42, 9, 42, 22);
    g.bezierCurveTo(42, 34, 36, 44, 22, 52);
    g.fill();
    g.beginPath();
    g.moveTo(22, 51);
    g.lineTo(26, 57);
    g.lineTo(18, 57);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgb(255 255 255 / 0.35)';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(22, 22, 16, -0.35, 0.55);
    g.stroke();
  });
