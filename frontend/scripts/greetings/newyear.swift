import Foundation
import simd

/// A mirror ball: rows of small flat mirrors, none set quite true.
func mirrorBall(_ s: Scene, _ at: V3, _ r: Float, _ tile: Float, turn: Float, seed: UInt64) {
  var d = Dice(seed), m = Mesh(); let rows = Int(.pi * r / tile)
  for i in 0..<rows { let la = (Float(i) + 0.5) / Float(rows) * .pi, rr = sin(la) * r, n = max(3, Int(TAU * rr / tile))
    for j in 0..<n { let a = Float(j) / Float(n) * TAU + turn; let nn = V3(cos(a) * sin(la), cos(la), sin(a) * sin(la)), u = V3(-sin(a), 0, cos(a)), v = simd_cross(nn, u); let off = d.ball() * 0.035
      let half = min(tile, TAU * rr / Float(n)) * 0.465; let k = unit(nn + off); m.add(quad(at + nn * r, unit(u - k * simd_dot(u, k)) * -half, unit(v - k * simd_dot(v, k)) * tile * 0.465)) } }
  s.add(m, .metal(V3(0.93, 0.94, 0.96), 0.035)); s.add(ball(r * 0.992, 60).moved(at), .paint(V3(0.03, 0.03, 0.035), coat: 0.5))
}
func flutter(_ d: inout Dice, _ at: V3, _ w: Float, _ h: Float, _ lie: Float) -> Mesh { // a bit of foil, bent as it landed
  var m = Mesh(); let bend = d.of(-0.5, 0.5); for i in 0...6 { let u = Float(i) / 6 - 0.5; for v: Float in [-0.5, 0.5] { m.p.append(V3(u * w, bend * (u * u - 0.08) * w * 1.2, v * h)); m.c.append(WHITE) } }
  for i in 0..<6 { let a = UInt32(i * 2); m.t += [.init(a, a + 1, a + 2), .init(a + 2, a + 1, a + 3)] }; m.smooth()
  return m.moved(at, turnY(d.of(0, TAU)) * turnX(d.of(-lie, lie)) * turnZ(d.of(-lie, lie)))
}
let GOLD = V3(1.0, 0.68, 0.29), ROSE = V3(0.96, 0.62, 0.50), SILVER = V3(0.93, 0.93, 0.95)

func digits(_ year: Int) -> [Mesh] {
  let ds = String(year).compactMap { $0.wholeNumberValue }; var out = [Mesh](repeating: Mesh(), count: ds.count); let lock = NSLock()
  DispatchQueue.concurrentPerform(iterations: ds.count) { i in let m = inflate(digitDistance(ds[i], 0.112), V2(0.36, 0.53), 0.0085, steps: 700, seed: UInt64(i + 3)); lock.lock(); out[i] = m; lock.unlock() }
  return out
}

func newYear(_ wide: Bool, _ year: Int) -> (Scene, Camera) {
  let s = Scene(); var d = Dice(11); s.far = 2400; s.clamp = 10
  s.top = V3(0.05, 0.045, 0.06); s.mid = V3(0.10, 0.065, 0.075); s.low = V3(0.004, 0.004, 0.008)
  let foil = Mat.metal(GOLD, 0.075, pattern: 8, 0.22, 0.05), t = digits(year)
  let tall: Float = 84
  if wide { let xs: [Float] = [-79, -27, 26, 78], yaw: [Float] = [0.16, 0.05, -0.06, -0.17], zs: [Float] = [4, -4, 0, 6]
    for i in 0..<4 { s.add(t[i].moved(V3(xs[i], tall * 0.5 + 2.5, zs[i]), turnY(yaw[i]) * turnZ([0.02, -0.015, 0.02, -0.02][i]), tall), foil) }
  } else { let at = [V3(-26, 141, -5), V3(27, 138, -8), V3(-27, 45, 4), V3(27, 44.5, 0)], yaw: [Float] = [0.12, -0.1, 0.1, -0.12]
    for i in 0..<4 { s.add(t[i].moved(at[i], turnY(yaw[i]) * turnZ([0.05, -0.04, 0.02, -0.02][i]), tall), foil) }
    for x: Float in [-26, 27] { s.add(tube(curve([V3(x, 99, -5), V3(x + 1, 60, -16), V3(x - 2, 20, -20), V3(x + 3, 0.2, -18)], 40), 6) { _ in 0.12 }, .metal(GOLD, 0.3)) } }
  // A dark polished floor.
  s.add(quad(V3(0, 0, -100), V3(1500, 0, 0), V3(0, 0, -900)), .paint(V3(0.006, 0.006, 0.010), coat: 0.7, rough: 0.2, pattern: 6, 0.12, 0.006))
  let spots: [(V3, Float, Float)] = wide ? [(V3(-128, 17, 20), 17, 2.5), (V3(124, 12.5, 34), 12.5, 2.2), (V3(148, 21, -26), 21, 2.7), (V3(-104, 7.5, 48), 7.5, 1.6)] : [(V3(-50, 11, 34), 11, 2.0), (V3(50, 15, 8), 15, 2.4)]
  for (i, b) in spots.enumerated() { mirrorBall(s, b.0, b.1, b.2, turn: Float(i), seed: UInt64(i + 40)) }
  typealias Spot = (V3, Float, V3)
  let pearlsWide: [Spot] = [(V3(-146, 10, 44), 10, ROSE), (V3(100, 6, 52), 6, GOLD), (V3(-54, 5, 40), 5, ROSE), (V3(52, 4, 46), 4, SILVER)], pearlsTall: [Spot] = [(V3(-30, 6, 46), 6, ROSE), (V3(34, 5, 44), 5, GOLD)]
  let pearls = wide ? pearlsWide : pearlsTall
  for (p, r, c) in pearls { s.add(ball(r, 60).moved(p), .metal(c, 0.13, coat: 1, coatRough: 0.03)) }
  for (k, c) in [GOLD, SILVER, ROSE].enumerated() { var m = Mesh(); for _ in 0..<(wide ? 420 : 300) { let r = pow(d.next(), 0.7); let a = d.of(0, TAU); m.add(flutter(&d, V3(cos(a) * r * (wide ? 230 : 120), 0.25 + d.next() * 0.5, 30 + sin(a) * r * 95), d.of(1.6, 3), d.of(0.8, 1.4), 0.35)) }; s.add(m, .metal(c, 0.16 + 0.03 * Float(k))) }
  for i in 0..<(wide ? 7 : 4) { // curled ribbon
    let x = wide ? d.of(-125, 125) : d.of(-50, 50), z = d.of(26, 62), a = d.of(-0.7, 0.7), r = d.of(2.2, 3.6), turns = d.of(3, 5.5); var m = Mesh(); let n = 160
    for k in 0...n { let u = Float(k) / Float(n), q = u * turns * TAU, rr = r * (1 - 0.35 * u); for e: Float in [-0.55, 0.55] { let p = V3(u * 30 - 15 + e, rr + sin(q) * rr + 0.15, cos(q) * rr); m.p.append(turnY(a) * p + V3(x, 0, z)); m.c.append(WHITE) } }
    for k in 0..<n { let b = UInt32(k * 2); m.t += [.init(b, b + 1, b + 2), .init(b + 2, b + 1, b + 3)] }; m.smooth(); s.add(m, .metal(i % 2 == 0 ? GOLD : ROSE, 0.2)) }
  // The studio: long soft lamps either side and above, so the foil has something to bend.
  let mid = V3(0, wide ? 45 : 90, 0)
  s.panel(V3(-300, 130, 250), to: mid, 190, 250, V3(1.0, 0.87, 0.72) * 2.3, 0, roll: 0.1)
  s.panel(V3(290, 110, 120), to: mid, 60, 260, V3(1.0, 0.74, 0.54) * 4.4, 0, roll: -0.1)
  s.panel(V3(150, 300, 420), to: mid, 200, 120, V3(0.92, 0.94, 1.0) * 1.7, 0)
  s.panel(V3(0, 330, 40), to: mid, 330, 60, V3(1.0, 0.92, 0.84) * 3.2, 0)
  // The city, for its light on the floor and in the foil.
  for _ in 0..<120 { let a = d.of(0, TAU), far = d.of(700, 1000), hue = d.next(); s.add(ball(d.of(4, 9), 6).moved(V3(cos(a) * far, d.of(4, 200) * d.next() + 6, sin(a) * far - 60)), .glow((hue < 0.6 ? V3(1, 0.55, 0.2) : hue < 0.8 ? V3(1, 0.25, 0.45) : V3(0.35, 0.55, 1)) * d.of(8, 34), 1, shy: true)) }
  // Two places fireworks go off. White here: the app tints them as each one bursts.
  for (k, x) in [Float(-1), 1].enumerated() { let w: Float = wide ? 190 : 95
    s.bulb(V3(x * w, wide ? 215 : 265, -150), 34, WHITE * 26, 2 + k, shown: false)
    s.panel(V3(x * (w + 120), 260, 210), to: mid, 90, 90, WHITE * 5.5, 2 + k) }
  let cam = wide
    ? Camera(eye: V3(0, 40, 640), look: V3(0, 38, 0), tall: 18.6, open: 5.5, focus: 632, shift: V2(0, -0.16))
    : Camera(eye: V3(0, 74, 660), look: V3(0, 72, 0), tall: 27.4, open: 5.5, focus: 654, shift: V2(0, -0.17))
  return (s, cam)
}
