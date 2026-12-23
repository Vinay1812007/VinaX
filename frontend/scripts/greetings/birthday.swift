import Foundation
import simd

func melt(_ a: Float, _ b: Float, _ k: Float) -> Float { let h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25 }
func disc(_ p: V3, _ r: Float, _ h: Float, _ round: Float) -> Float { let q = V2(simd_length(V2(p.x, p.z)) - r + round, abs(p.y) - h + round); return min(max(q.x, q.y), 0) + simd_length(simd_max(q, V2.zero)) - round }

func rosette() -> Mesh { skin(V3(-1.7, -0.2, -1.7), V3(1.7, 2.5, 1.7), 0.035) { p in // cream piped through a star nozzle, one turn and a half
  let y = max(0, min(2.25, p.y)), a = atan2(p.z, p.x), u = y / 2.25
  var m: Float = 10; let turn = a / TAU
  for k in 0..<5 { let h = (Float(k) + turn) * 0.52, uu = h / 2.3; if uu < -0.1 || uu > 1.02 { continue }; let r = 0.92 * pow(max(0, 1 - uu), 0.85), t = 0.47 * (1 - 0.62 * uu); let q = V2(simd_length(V2(p.x, p.z)) - r, p.y - h - 0.12); let b = atan2(q.y, q.x) + a * 1.2; m = melt(m, simd_length(q) - t * (1 + 0.17 * cos(b * 7)), 0.07) }
  return melt(m, simd_length(V3(p.x, (p.y - 0.4) * 1.1, p.z)) - 0.8 * (1 - u), 0.15) } }
func raspberry(_ seed: UInt64) -> Mesh { var d = Dice(seed), c: [(V3, Float)] = []
  for i in 0..<9 { let u = Float(i) / 8.4, la = 0.35 + u * 2.55, r = sin(la) * 0.62 * (1 + 0.12 * u), y = cos(la) * 0.82, n = max(1, Int(TAU * r / 0.34)); for j in 0..<n { let a = (Float(j) + (i % 2 == 0 ? 0.5 : 0) + d.of(-0.12, 0.12)) / Float(n) * TAU; c.append((V3(cos(a) * r, y, sin(a) * r), d.of(0.185, 0.225))) } }
  return skin(V3(-1.05, -1.2, -1.05), V3(1.05, 1.2, 1.05), 0.032) { p in var m = simd_length(p / V3(0.62, 0.82, 0.62)) * 0.62 - 0.6; for (q, r) in c { m = melt(m, simd_distance(p, q) - r, 0.035) }; return m } }
func blueberry() -> Mesh { skin(V3(-0.85, -0.85, -0.85), V3(0.85, 0.95, 0.85), 0.032) { p in let r = simd_length(V2(p.x, p.z)), a = atan2(p.z, p.x)
  var m = simd_length(p * V3(1, 1.1, 1)) - 0.68; m = max(m, 0.19 - simd_length(p - V3(0, 0.72, 0))); let crown = simd_length(V2(r - 0.25, p.y - 0.62 - 0.05 * cos(a * 5))) - 0.055; return melt(m, crown, 0.07) } }
/// A rubber balloon, knot down.
func balloon(_ r: Float) -> Mesh { let k = (0...70).map { i -> V2 in let t = Float(i) / 70 * .pi; let y = -cos(t); let w = sin(t) * (1 + 0.12 * y) ; return V2(max(1e-4, w * r), (y < 0 ? y * 1.24 : y * 1.06) * r) }; var m = lathe(k, 110); m.add(lathe([V2(0.05, 0), V2(0.03, 0.03), V2(0.055, 0.075), V2(0.02, 0.09), V2(1e-4, 0.09)].map { V2($0.x * r, -$0.y * r - 1.225 * r) }.reversed(), 30)); return m }
func latex(_ c: V3) -> Mat { .paint(c, coat: 1, rough: 0.10, through: 0.42) }

/// Where each candle burns, for the app to draw its flame.
nonisolated(unsafe) var wicks: [V3] = []

func birthday(_ wide: Bool, _ age: Int) -> (Scene, Camera) {
  let s = Scene(); var d = Dice(23); s.far = 260; s.clamp = 8
  s.top = V3(0.030, 0.022, 0.022); s.mid = V3(0.045, 0.028, 0.024); s.low = V3(0.010, 0.006, 0.005)
  let cream = Mat.paint(V3(0.94, 0.86, 0.75), coat: 0.35, rough: 0.42, pattern: 3, 1.0, 0.055, deep: 0.10), piped = Mat.paint(V3(0.95, 0.88, 0.78), coat: 0.4, rough: 0.36, deep: 0.08)
  let choc = Mat.paint(V3(0.060, 0.022, 0.011), coat: 1, rough: 0.11, pattern: 1, 0.7, 0.03), gold = Mat.metal(GOLD, 0.2, pattern: 1, 3, 0.05)
  // Walnut table, a stoneware stand with a gilt rim.
  s.add(quad(V3(0, 0, -20), V3(160, 0, 0), V3(0, 0, -90)), .paint(V3(0.19, 0.095, 0.048), coat: 0.8, rough: 0.3, pattern: 4, 0.16, 1))
  let stone = Mat.paint(V3(0.80, 0.77, 0.73), coat: 1, rough: 0.09)
  s.add(lathe([V2(1e-4, 5.6), V2(2, 5.6), V2(2.2, 4), V2(2.0, 2.6), V2(2.8, 1.3), V2(5.4, 0.55), V2(6, 0.3), V2(6, 0), V2(1e-4, 0)].reversed(), 128), stone)
  s.add(lathe([V2(1e-4, 5.6), V2(4, 5.7), V2(12.2, 6.35), V2(12.75, 6.6), V2(12.72, 6.75), V2(12.2, 6.62), V2(11.6, 6.6), V2(1e-4, 6.6)], 160), stone); s.add(lathe((0...16).map { let a = Float($0) / 16 * TAU; return V2(12.75 + cos(a) * 0.09, 6.69 + sin(a) * 0.09) }, 200), gold)
  let base: Float = 6.6, tall: Float = 10.4, top = base + tall, R: Float = 8.4
  s.add(skin(V3(-9.4, base - 0.4, -9.4), V3(9.4, top + 0.6, 9.4), 0.085) { p in let a = atan2(p.z, p.x); return disc(p - V3(0, base + tall / 2, 0), R + 0.05 * sin(p.y * 2.3 + a * 2 + 1.5 * noise(V3(a, p.y * 0.5, 1))) + 0.09 * (noise(V3(cos(a) * 3, p.y * 0.9, sin(a) * 3)) - 0.5), tall / 2, 0.5) }, cream)
  // Ganache, poured over the top and left to run.
  let runs = (0..<34).map { i -> (Float, Float, Float) in ((Float(i) + d.of(-0.28, 0.28)) / 34 * TAU, d.of(1.0, 4.9) * (i % 3 == 0 ? 1 : 0.72), d.of(0.33, 0.47)) }
  s.add(skin(V3(-9.6, top - 6, -9.6), V3(9.6, top + 1, 9.6), 0.08) { p in
    var m = disc(p - V3(0, top + 0.02, 0), R + 0.22, 0.27, 0.25) - 0.03 * noise(p * 0.8); let q = V2(p.x, p.z), rad = simd_length(q); if rad > 7 && p.y < top + 0.4 { let a = atan2(p.z, p.x)
      for (b, l, w) in runs { var e = abs(a - b); e = min(e, TAU - e); if e > 0.35 { continue }; let end = top - l, y = min(top, max(end, p.y)); let u = (top - y) / l; let c = V3(cos(b) * (R + 0.08), y, sin(b) * (R + 0.08)); let dd = simd_distance(p, c) - w * (0.82 + 0.42 * u * u * u); m = melt(m, dd, 0.42) } }
    return m }, choc)
  // Round the top: piped cream, berries between.
  let ros = rosette(), berries = (0..<3).map { raspberry(UInt64($0 + 3)) }, blue = blueberry()
  let red = Mat.paint(V3(0.40, 0.012, 0.022), coat: 0.9, rough: 0.2, deep: 0.05), navy = Mat.paint(V3(0.028, 0.035, 0.085), coat: 0.7, rough: 0.35, pattern: 7, 2.2, 0.7)
  let n = 12; for i in 0..<n { let a = (Float(i) + 0.5) / Float(n) * TAU, at = V3(cos(a) * 6.75, top + 0.28, sin(a) * 6.75); s.add(ros.moved(at, turnY(d.of(0, TAU)), 0.98), piped)
    if i % 2 == 0 { s.add(berries[i % 3].moved(at + V3(0, 2.45, 0), turnY(d.of(0, 6)) * turnX(d.of(-0.4, 0.4)) * turnZ(.pi), 0.95), red) } }
  for i in 0..<30 { let a = d.of(0, TAU), r = d.of(3.6, 5.2); if sin(a) > 0.55 && i % 3 != 0 { continue }; let at = V3(cos(a) * r, top + 0.85, sin(a) * r); i % 3 == 0 ? s.add(berries[i % 3].moved(at + V3(0, 0.05, 0), turnY(d.of(0, 6)) * turnX(d.of(1, 2.2)), 0.95), red) : s.add(blue.moved(at, turnY(d.of(0, 6)) * turnX(d.of(-1.2, 1.2)) * turnZ(d.of(-1, 1)), d.of(0.88, 1.1)), navy) }
  // A string of cream pearls round the foot, and torn gold leaf on the side.
  for i in 0..<52 { let a = Float(i) / 52 * TAU; s.add(ball(0.56, 20).moved(V3(cos(a) * 8.75, base + 0.42, sin(a) * 8.75)), piped) }
  for _ in 0..<15 { let a = d.of(0.1, 3.0), y = d.of(base + 1.4, top - 3.2), w = d.of(0.3, 1.5); var m = Mesh(); let g = 14, sd = d.of(0, 90)
    for i in 0...g { for j in 0...g { let u = (Float(i) / Float(g) - 0.5) * 2 * w, v = (Float(j) / Float(g) - 0.5) * 2 * w; let b = a + u / 8.5; m.p.append(V3(cos(b), 0, sin(b)) * (R + 0.16 + 0.12 * noise(V3(u * 5, v * 5, sd))) + V3(0, y + v, 0)); m.c.append(WHITE) } }
    for i in 0..<g { for j in 0..<g { let u = Float(i) / Float(g) - 0.5, v = Float(j) / Float(g) - 0.5; if simd_length(V2(u, v)) + 1.5 * (fbm(V3(u * 5, v * 5, sd)) - 0.5) > 0.3 { continue }; let k = UInt32(i * (g + 1) + j), o = UInt32(g + 1); m.t += [.init(k, k + 1, k + o), .init(k + o, k + 1, k + o + 1)] } }; m.smooth(); s.add(m, .metal(GOLD, 0.24)) }
  // Candles: the age in gilded wax, slim tapers behind.
  wicks = []; let wick = Mat.paint(V3(0.02, 0.015, 0.012), coat: 0, rough: 0.8), flame = V3(1, 0.50, 0.17) * 120
  let ds = String(age).compactMap { $0.wholeNumberValue }; for (i, k) in ds.enumerated() { let f = digitDistance(k, 0.088), size: Float = 6.6, x = (Float(i) - Float(ds.count - 1) / 2) * 4.15, at = V3(x, top + 0.2 + size * 0.5, 2.1)
    s.add(skin(V3(-0.4, -0.54, -0.13), V3(0.4, 0.54, 0.13), 0.0072) { p in let q = V2(f(V2(p.x, p.y)) + 0.03, abs(p.z) - 0.045); return min(max(q.x, q.y), 0) + simd_length(simd_max(q, V2.zero)) - 0.03 }.moved(at, turnY(x > 0 ? -0.08 : 0.08), size), .metal(GOLD, 0.24, coat: 0.6, coatRough: 0.08, pattern: 2, 11, 0.42))
    let tip = at + V3(0, size * 0.468, 0); s.add(tube([tip - V3(0, 0.2, 0), tip + V3(0.02, 0.3, 0), tip + V3(0.1, 0.55, 0.02)], 8) { _ in 0.055 }, wick); wicks.append(tip + V3(0.1, 0.5, 0.02)) }
  let wax = Mat.paint(V3(0.95, 0.88, 0.80), coat: 0.5, rough: 0.28, deep: 0.16)
  for (i, q) in [V2(-5.0, -0.6), V2(-4.1, -3.1), V2(-1.6, -4.6), V2(1.5, -4.7), V2(4.0, -3.2), V2(5.1, -0.8)].enumerated() { let h = [6.4, 8.2, 9.6, 9.1, 8.6, 6.8][i] + d.of(-0.2, 0.2), at = V3(q.x, top + 0.1, q.y), lean = V3(d.of(-0.2, 0.2), 0, d.of(-0.1, 0.1))
    let path = (0...30).map { at + (V3(0, h, 0) + lean) * (Float($0) / 30) }; s.add(tube(path, 24) { $0 > 0.985 ? 0.17 : 0.215 }, wax); let tip = path[30]; s.add(ball(0.19, 12).moved(tip - V3(0, 0.1, 0)), wax)
    s.add(tube([tip, tip + V3(0.01, 0.25, 0), tip + V3(0.06, 0.45, 0)], 7) { _ in 0.04 }, wick); wicks.append(tip + V3(0.06, 0.42, 0)) }
  for w in wicks { s.bulb(w + V3(0, 0.75, 0), 0.34, flame, 1, shown: false) }
  // On the table: berries that rolled off, a scatter of foil.
  for i in 0..<9 { let x = d.of(-17, 19), z = d.of(9, 19); i % 2 == 0 ? s.add(berries[i % 3].moved(V3(x, 0.62, z), turnY(d.of(0, 6)) * turnX(1.45), 0.95), red) : s.add(blue.moved(V3(x, 0.62, z), turnX(d.of(-1, 1)), 0.95), navy) }
  for c in [GOLD, ROSE] { var m = Mesh(); for _ in 0..<150 { m.add(flutter(&d, V3(d.of(-60, 60), 0.12, d.of(-50, 26)), d.of(0.6, 1.0), d.of(0.4, 0.6), 0.3)) }; s.add(m, .metal(c, 0.18)) }
  // Balloons behind, out of focus.
  let wine = V3(0.42, 0.018, 0.045), blush = V3(0.90, 0.50, 0.42), ivory = V3(0.90, 0.80, 0.66)
  typealias Spot = (V3, Float, V3)
  let setWide: [Spot] = [(V3(27, 33, -30), 9.5, wine), (V3(41, 25, -38), 10, blush), (V3(34, 47, -44), 10, ivory), (V3(-13, 41, -52), 10, blush), (V3(53, 42, -46), 10, wine), (V3(-27, 36, -62), 10, wine)]
  let setTall: [Spot] = [(V3(15, 45, -30), 8.5, wine), (V3(-15, 41, -36), 9, blush), (V3(2, 56, -44), 9.5, ivory), (V3(24, 60, -50), 9.5, blush), (V3(-22, 60, -52), 9, wine)]
  let set = wide ? setWide : setTall
  for (p, r, c) in set { s.add(balloon(r).moved(p, turnZ(d.of(-0.16, 0.16))), latex(c)) }
  // A big window to the left, a warm lamp to the right, a rim from behind.
  s.panel(V3(-48, 46, 34), to: V3(0, 13, 0), 34, 44, V3(1.0, 0.90, 0.82) * 6.4, 0); s.panel(V3(56, 30, 14), to: V3(0, 14, 0), 14, 44, V3(1.0, 0.62, 0.36) * 6, 0); s.panel(V3(16, 62, -42), to: V3(0, 14, 0), 44, 16, V3(1.0, 0.74, 0.52) * 7, 0)
  for _ in 0..<60 { let a = d.of(0, TAU); s.add(ball(0.6, 6).moved(V3(cos(a) * 110, d.of(6, 70), sin(a) * 110)), .glow(V3(1, 0.5, 0.18) * 60, 2, shy: true)) }
  let cam = wide
    ? Camera(eye: V3(-3, 27, 82), look: V3(0, 17.6, 0), tall: 23.6, open: 1.7, focus: 79.5, shift: V2(-0.36, 0))
    : Camera(eye: V3(-2, 28, 92), look: V3(0, 17, 0), tall: 40, open: 1.8, focus: 89.5, shift: V2(0, -0.31))
  return (s, cam)
}
