import Foundation
import simd

/// A glass bauble with its crimped cap, ring and thread. `top` is where the thread is tied.
func bauble(_ s: Scene, _ at: V3, _ r: Float, _ glass: Mat, top: V3, dust: UInt64? = nil) {
  s.add(ball(r, 90).moved(at), glass)
  let gold = Mat.metal(V3(0.86, 0.62, 0.28), 0.22, pattern: 1, 6, 0.05)
  var prof: [V2] = [V2(r * 0.21, 0)]; for i in 0...8 { let k = Float(i) / 8; prof.append(V2(r * (0.215 - 0.02 * k * k), r * 0.17 * k)) }; prof += [V2(r * 0.14, r * 0.2), V2(1e-4, r * 0.205)]
  var cap = lathe(prof, 120); cap.p = cap.p.map { q in let a = atan2(q.z, q.x), k = 1 + 0.045 * sin(a * 22) * (1 - min(1, q.y / (r * 0.17))); return V3(q.x * k, q.y, q.z * k) }; cap.smooth()
  s.add(cap.moved(at + V3(0, r * 0.965, 0)), gold)
  let ring = (0...40).map { i -> V3 in let a = Float(i) / 40 * TAU; return at + V3(cos(a) * r * 0.1, r * 1.245 + sin(a) * r * 0.1, 0) }
  s.add(tube(ring, 10) { _ in r * 0.013 }, gold)
  s.add(tube([at + V3(0, r * 1.33, 0), (at + V3(0, r * 1.33, 0) + top) / 2, top], 6) { _ in 0.025 }, .paint(V3(0.75, 0.6, 0.35), coat: 0.6, rough: 0.4))
  if let dust { var d = Dice(dust), b: [(V3, Float)] = []
    for _ in 0..<Int(260 * r / 4) { let a = d.of(0, TAU), k = pow(d.next(), 0.6) * 0.62; let n = V3(cos(a) * sin(k), cos(k), sin(a) * sin(k)); if k < 0.24 { continue }; b.append((at + n * (r + 0.01), d.of(0.2, 0.44) * (1.12 - k))) }
    s.add(lump(b, 0.045, rough: 0.3, grain: 5), SNOW) }
}
let SNOW = Mat.paint(V3(0.93, 0.95, 0.985), coat: 0, rough: 0.5, pattern: 5, 26, 0.5, deep: 0.09)

func christmas(_ wide: Bool) -> (Scene, Camera) {
  let s = Scene(); var d = Dice(5)
  s.top = V3(0.010, 0.020, 0.040); s.mid = V3(0.014, 0.020, 0.032); s.low = V3(0.010, 0.010, 0.012); s.far = 220
  let leaf = Mat.paint(WHITE, coat: 0.75, rough: 0.34, through: 0.12), bark = Mat.paint(V3(0.13, 0.075, 0.04), coat: 0.15, rough: 0.6, pattern: 1, 5, 0.3)
  // Boughs. Near ones carry the snow; the ones behind fall out of focus.
  let near: [Branch] = [
    branch([V3(27, 13.5, -5), V3(17, 11.4, -2), V3(7, 9.6, 0.4), V3(-3.5, 6.4, 1.6)], seed: 3, dense: 21),
    branch([V3(26, 17, 4), V3(18, 13.6, 4.2), V3(11.5, 11.2, 4.6)], side: 7, seed: 8, dense: 20),
  ]
  let back: [Branch] = [
    branch([V3(30, 7, -14), V3(18, 4.5, -13), V3(8, 1, -12)], side: 10, seed: 21, shade: 0.8),
    branch([V3(8, 19, -14), V3(-4, 15, -13), V3(-15, 13.4, -13)], side: 9, seed: 34, shade: 0.8),
    branch([V3(-26, 20, -22), V3(-14, 17.5, -21), V3(-3, 17, -20)], side: 10, seed: 89, shade: 0.7),
    branch([V3(33, -5, -20), V3(20, -7, -18), V3(10, -11, -17)], side: 11, seed: 55, shade: 0.7),
  ]
  for (i, b) in (near + back).enumerated() {
    s.add(b.needles, leaf); s.add(b.wood, bark)
    s.add(snow(on: b, amount: i < near.count ? 0.6 : 0.66, size: 0.62, cell: i < near.count ? 0.075 : 0.13, seed: UInt64(i + 2)), SNOW)
  }
  // Baubles: mirrored glass under clear lacquer.
  bauble(s, V3(6.6, -1.6, 1.0), 4.5, .metal(V3(0.78, 0.016, 0.02), 0.07, coat: 1, coatRough: 0.02), top: V3(6.6, 9.5, 0.6), dust: 4)
  bauble(s, V3(15.6, -3.9, -3.2), 3.7, .metal(V3(0.90, 0.60, 0.25), 0.27, coat: 1, coatRough: 0.06, pattern: 8, 1.2, 0.02), top: V3(15.6, 11, -2), dust: 9)
  bauble(s, V3(-0.6, 0.6, -2.2), 2.5, .metal(V3(0.90, 0.60, 0.26), 0.2, pattern: 2, 15, 0.55), top: V3(-0.6, 7.6, 1), dust: nil)
  bauble(s, V3(19.8, 2.4, -9), 3.2, .metal(V3(0.55, 0.012, 0.016), 0.12, coat: 1, coatRough: 0.03), top: V3(19.8, 11, -5))

  // Lamps on a thin wire, wound through the boughs.
  let wire = Mat.paint(V3(0.02, 0.05, 0.03), coat: 0.6, rough: 0.3); var n = 0
  for (k, b) in near.enumerated() { var line: [V3] = []; let path = b.tops.prefix(40).map { $0.0 }
    for i in stride(from: 1, to: path.count, by: 3) { let a = Float(i) * 0.9; line.append(path[i] + V3(0.2, cos(a) * 1.05 + 0.1, sin(a) * 1.25)) }
    s.add(tube(curve(line, line.count * 8), 6) { _ in 0.045 }, wire)
    for i in stride(from: k, to: line.count, by: 1) { let at = line[i] + V3(d.of(-0.3, 0.3), d.of(-0.75, 0.1), d.of(0.2, 0.8)); n += 1
      s.bulb(at, 0.13, V3(1, 0.50, 0.16) * 170, 1 + n % 2)
      s.add(lathe([V2(0.2, -0.32), V2(0.21, 0.05), V2(0.15, 0.24), V2(0.05, 0.33), V2(1e-4, 0.35)], 20).moved(at), .glass(V3(1, 0.96, 0.9), thin: true))
      s.add(lathe([V2(1e-4, -0.62), V2(0.13, -0.6), V2(0.2, -0.3)], 14).moved(at), wire) }
  }
  for (k, b) in back.enumerated() { for (i, t) in b.tops.enumerated() where i % 9 == 4 { n += 1; s.bulb(t.0 + V3(d.of(-1, 1), d.of(-1.2, 0.4), d.of(0.5, 1.6)), 0.12, V3(1, 0.50, 0.16) * 120, 1 + (n + k) % 2) } }
  // What the glass sees: a tall window with bars, a warm room, and more lights behind the camera.
  let win = V3(-46, 26, 52); for r in 0..<3 { for c in 0..<2 { let u = V3(0.75, 0, 0.66), at = win + u * (Float(c) - 0.5) * 14.5 + V3(0, Float(r - 1) * 14.5, 0); s.panel(at, to: at + unit(V3(5, 0, 0) - win) * 10, 12.8, 12.8, V3(0.70, 0.84, 1.10) * 8, 0) } }
  s.panel(V3(60, 34, -10), to: V3(8, 2, 0), 22, 40, V3(1.0, 0.72, 0.45) * 2.6, 0)
  for i in 0..<44 { let a = d.of(0.05, 3.1), y = d.of(-34, 90); s.add(ball(0.35, 6).moved(V3(cos(a) * d.of(50, 90), y, 30 + sin(a) * d.of(40, 80))), .glow(V3(1, 0.5, 0.17) * 60, 1 + i % 2)) }
  var ground = Mat.paint(V3(0.35, 0.38, 0.45)); ground.deep.z = 1; s.add(quad(V3(0, -40, 20), V3(200, 0, 0), V3(0, 0, -200)), ground)
  let cam = wide
    ? Camera(eye: V3(-1.5, 1.2, 74), look: V3(1.6, 1.6, 0), tall: 18.6, open: 2.3, focus: 73)
    : Camera(eye: V3(5.2, -2, 86), look: V3(6.0, -4.4, 0), tall: 27, open: 2.5, focus: 85)
  return (s, cam)
}
