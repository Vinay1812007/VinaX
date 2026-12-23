import Foundation
import simd

/// Small things the app hangs up, drops or floats over its pages all day, each on a clear background.
/// A strip is one tile wide and joins up with itself.
struct Prop { let name: String, w: Int, h: Int, seconds: Double, frames: Int, build: (Int) -> (Scene, Camera) }
let TILE: Float = 48

func studio(_ s: Scene, _ k: Float = 1) { // soft light from the upper left, a warmer one from the right
  s.top = V3(0.20, 0.22, 0.26) * k; s.mid = V3(0.10, 0.095, 0.10) * k; s.low = V3(0.05, 0.04, 0.04) * k; s.far = 900
  s.panel(V3(-90, 120, 150), to: .zero, 100, 100, V3(1, 0.97, 0.93) * 5.4 * k, 0); s.panel(V3(140, 30, 90), to: .zero, 34, 130, V3(1, 0.82, 0.62) * 3.4 * k, 0); s.panel(V3(20, -30, -160), to: .zero, 120, 60, V3(1, 0.9, 0.85) * 3 * k, 0)
}
/// A long lens: `tall` is how many units the picture is high.
func flat(_ tall: Float, at: V2 = .zero) -> Camera { Camera(eye: V3(at.x, at.y, 420), look: V3(at.x, at.y, 0), tall: 2 * atan(tall / 2 / 420) * 180 / .pi, open: 0, focus: 420) }
func tiled(_ m: Mesh) -> Mesh { var o = Mesh(); for k: Float in [-1, 0, 1] { o.add(m.moved(V3(k * TILE, 0, 0))) }; return o }

func garland() -> Scene { let s = Scene(); studio(s, 0.62); var d = Dice(61)
  var needles = Mesh(), wood = Mesh(), tops: [(V3, V3)] = []
  // Three stems plaited together; sprigs every which way.
  for k in 0..<3 { let ph = Float(k) / 3 * TAU; let path = (0...48).map { i -> V3 in let u = Float(i) / 48; return V3((u - 0.5) * TILE, 0.5 * sin(u * TAU * 3 + ph) - 0.6 * sin(u * .pi) * sin(u * .pi) * 2, 0.5 * cos(u * TAU * 3 + ph)) }
    let t = twig(path, 1.9, 0.2, &d, dense: 15); needles.add(t.needles); wood.add(t.wood)
    for i in stride(from: 1, to: 48, by: 3) { let p = path[i]; let go = unit(V3(d.of(-0.8, 0.8), d.of(-0.9, 0.5), d.of(-0.3, 1))), l = d.of(1.6, 3.0); let q = curve([p, p + go * l * 0.5, p + go * l + V3(0, -0.4, 0)], 6); let t = twig(q, 1.6, 0.19, &d, dense: 16); needles.add(t.needles); wood.add(t.wood); if go.y > -0.4 { for v in q { tops.append((v, go)) } } } }
  s.add(tiled(needles), .paint(WHITE, coat: 0.7, rough: 0.35, through: 0.12)); s.add(tiled(wood), .paint(V3(0.13, 0.075, 0.04), rough: 0.6))
  var b = Branch(); b.tops = tops; s.add(tiled(snow(on: b, amount: 0.42, size: 0.5, cell: 0.1, seed: 4)), SNOW)
  for i in 0..<12 { let x = (Float(i) + 0.5) / 12 * TILE - TILE / 2, sag = -1.2 * pow(sin((x / TILE + 0.5) * .pi), 2); let at = V3(x + d.of(-0.8, 0.8), sag + d.of(-3.0, -1.3), d.of(2.1, 2.9)); let e = V3(1, 0.52, 0.18) * 52
    for k: Float in [-1, 0, 1] { s.bulb(at + V3(k * TILE, 0, 0), 0.34, e, 1 + i % 2, look: V3(5.2, 1.9, 0.42)); s.add(tube([at + V3(k * TILE, 0.3, 0), at + V3(k * TILE, 0.95, -0.2)], 8) { _ in 0.2 }, .paint(V3(0.03, 0.09, 0.05), coat: 0.8)) } }
  return s }
func festoon() -> Scene { let s = Scene(); studio(s, 0.8); let black = Mat.paint(V3(0.02, 0.018, 0.017), coat: 0.7, rough: 0.35)
  let line = (0...96).map { i -> V3 in let u = Float(i) / 96; return V3((u - 0.5) * TILE, 3.0 - 3.4 * pow(sin(u * .pi), 2), 0) }; s.add(tiled(tube(line, 10) { _ in 0.17 }), black)
  for i in 0..<6 { let u = (Float(i) + 0.5) / 6, p = V3((u - 0.5) * TILE, 3.0 - 3.4 * pow(sin(u * .pi), 2), 0)
    for k: Float in [-1, 0, 1] { let q = p + V3(k * TILE, 0, 0); s.add(tube([q + V3(0, 0.1, 0), q - V3(0, 1.25, 0)], 18) { _ in 0.42 }, black)
      let glass = (0...30).map { j -> V2 in let a = Float(j) / 30; let y = -a * 2.7; let r = a < 0.32 ? 0.36 + 0.75 * pow(a / 0.32, 1.4) : 1.11 * sqrt(max(0, 1 - pow((a - 0.42) / 0.58, 2))); return V2(max(1e-4, r), y) }
      s.add(lathe(glass.reversed(), 48).moved(q - V3(0, 1.2, 0)), .glass(V3(1, 0.95, 0.86), thin: true))
      s.bulb(q - V3(0, 2.4, 0), 0.30, V3(1, 0.55, 0.2) * 60, 1 + i % 2, rows: 12, look: V3(9, 4.0, 1.1))
      s.add(tube([q - V3(0, 1.2, 0), q - V3(0, 2.2, 0)], 6) { _ in 0.05 }, .metal(GOLD, 0.3)) } }
  return s }
func snowbank() -> Scene { let s = Scene(); var d = Dice(77), balls: [(V3, Float)] = []
  // Cold sky above, so the undersides go blue; one soft lamp, high and to the left.
  s.top = V3(0.62, 0.74, 0.95); s.mid = V3(0.34, 0.44, 0.64); s.low = V3(0.14, 0.20, 0.34); s.far = 900; s.panel(V3(-120, 190, 120), to: .zero, 90, 90, V3(1, 0.96, 0.90) * 9, 0)
  func wave(_ u: Float) -> Float { 1.05 + 0.5 * sin(u * TAU * 2 + 1) + 0.3 * sin(u * TAU * 3 + 4) + 0.16 * sin(u * TAU * 7 + 2) }
  func put(_ at: V3, _ r: Float) { for k: Float in [-1, 0, 1] where abs(at.x + k * TILE) < TILE * 0.62 { balls.append((at + V3(k * TILE, 0, 0), r)) } }
  for i in 0..<230 { let u = (Float(i) + d.next()) / 230, h = wave(u); put(V3((u - 0.5) * TILE, d.next() * max(0.15, h - 0.5), d.of(-1.4, 0.9)), d.of(0.85, 1.35)) }
  // Where it is heaviest it sags over the edge.
  for i in 0..<34 { let u = (Float(i) + d.of(0.1, 0.9)) / 34, l = d.of(0.1, 1.0) * wave(u + 0.13); for k in 0..<4 { put(V3((u - 0.5) * TILE + d.of(-0.3, 0.3), -Float(k) / 3 * l, 1.5), 0.95 - 0.13 * Float(k)) } }
  s.add(lump(balls, 0.11, rough: 0.07, grain: 1.4), .paint(V3(0.95, 0.96, 0.985), pattern: 5, 14, 0.22, deep: 0.12)); return s }
let PARTY: [(String, V3)] = [("wine", V3(0.50, 0.015, 0.05)), ("gold", V3(0.95, 0.52, 0.10)), ("blush", V3(0.95, 0.42, 0.42)), ("plum", V3(0.22, 0.06, 0.55)), ("teal", V3(0.02, 0.34, 0.36))]

func props() -> [Prop] {
  var out = [
    Prop(name: "garland", w: 1152, h: 192, seconds: 12, frames: 1) { _ in (garland(), flat(8, at: V2(0, -0.9))) },
    Prop(name: "festoon", w: 1152, h: 192, seconds: 8, frames: 1) { _ in (festoon(), flat(8, at: V2(0, -0.6))) },
    Prop(name: "snowbank", w: 1152, h: 120, seconds: 9, frames: 1) { _ in (snowbank(), flat(5, at: V2(0, 0.7))) } // its ledge is 0.64 of the way down,
  ]
  for (n, c) in PARTY { out.append(Prop(name: "balloon-" + n, w: 150, h: 192, seconds: 4, frames: 1) { _ in let s = Scene(); studio(s); s.add(balloon(10).moved(V3(0, 1.2, 0)), latex(c)); return (s, flat(25.6)) }) }
  let star = inflate(starDistance(0.5, 0.5), V2(0.55, 0.55), 0.011, steps: 500)
  out.append(Prop(name: "star", w: 80, h: 80, seconds: 1.2, frames: 12) { i in let s = Scene(); studio(s); s.add(star.moved(.zero, turnY(Float(i) / 12 * .pi), 20), .metal(GOLD, 0.09)); return (s, flat(21)) })
  out.append(Prop(name: "mirror", w: 80, h: 80, seconds: 1.2, frames: 16) { i in let s = Scene(); studio(s, 0.9); var d = Dice(3); for _ in 0..<90 { let v = unit(d.ball()); s.add(ball(9, 6).moved(v * 300), .glow((d.next() < 0.6 ? V3(1, 0.7, 0.4) : V3(0.5, 0.7, 1)) * d.of(8, 46), 0, shy: true)) }; mirrorBall(s, .zero, 9.6, 1.75, turn: Float(i) * 0.05, seed: 9); return (s, flat(21)) })
  return out
}
/// `<name>.png`, or `<name>-a.png` and `-b.png` when its lamps take turns.
func shootProps(_ dir: String, _ only: String?) {
  for p in props() where only == nil || p.name.hasPrefix(only!) {
    let two = p.name == "garland" || p.name == "festoon"; var sheets = [[UInt8]](repeating: [UInt8](repeating: 0, count: p.w * p.frames * p.h * 4), count: two ? 2 : 1)
    for f in 0..<p.frames { let (s, cam) = p.build(f), px = run(s, cam, p.w, p.h, samples: 100_000, seconds: p.seconds)
      for k in 0..<sheets.count { for i in 0..<(p.w * p.h) { let a = min(1, px[i * 20 + 16]); var c = V3.zero; for g in 0..<4 { let on: Float = g == 0 || !two ? 1 : (g == 1 + k ? 1.25 : 0.35); c += V3(px[i * 20 + g * 4], px[i * 20 + g * 4 + 1], px[i * 20 + g * 4 + 2]) * on }
        let j = ((i / p.w) * p.w * p.frames + f * p.w + i % p.w) * 4; if a > 0.002 { c /= a }; sheets[k][j] = tone(c.x); sheets[k][j + 1] = tone(c.y); sheets[k][j + 2] = tone(c.z); sheets[k][j + 3] = UInt8(a * 255) } } }
    for k in 0..<sheets.count { png("\(dir)/\(p.name)\(two ? (k == 0 ? "-a" : "-b") : "").png", p.w * p.frames, p.h, sheets[k]) }
    print("prop", p.name)
  }
}
