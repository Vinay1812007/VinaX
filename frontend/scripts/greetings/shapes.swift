// Shapes for the greeting pictures: turned and piped forms, melted snow, fir twigs, foil that is really inflated.
import Foundation
import simd

typealias V3 = SIMD3<Float>
typealias V2 = SIMD2<Float>
let TAU = Float.pi * 2

struct Dice { // the same picture every time
  var s: UInt64
  init(_ seed: UInt64) { s = seed &* 0x9E3779B97F4A7C15 | 1 }
  mutating func next() -> Float { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return Float(s >> 40) / Float(1 << 24) }
  mutating func of(_ a: Float, _ b: Float) -> Float { a + (b - a) * next() }
  mutating func ball() -> V3 { while true { let v = V3(of(-1, 1), of(-1, 1), of(-1, 1)); if simd_length_squared(v) < 1 { return v } } }
}
func unit(_ v: V3) -> V3 { let l = simd_length(v); return l > 1e-9 ? v / l : V3(0, 1, 0) }
func frac(_ x: Float) -> Float { x - floor(x) }
func hash(_ p: V3) -> Float { var q = V3(frac(p.x * 0.1031), frac(p.y * 0.1031), frac(p.z * 0.1031)); q += simd_dot(q, V3(q.z, q.y, q.x) + 31.32); return frac((q.x + q.y) * q.z) }
func noise(_ p: V3) -> Float {
  let i = V3(floor(p.x), floor(p.y), floor(p.z)); var f = p - i; f = f * f * (3 - 2 * f)
  func h(_ x: Float, _ y: Float, _ z: Float) -> Float { hash(i + V3(x, y, z)) }
  func l(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }
  return l(l(l(h(0,0,0), h(1,0,0), f.x), l(h(0,1,0), h(1,1,0), f.x), f.y), l(l(h(0,0,1), h(1,0,1), f.x), l(h(0,1,1), h(1,1,1), f.x), f.y), f.z)
}
func fbm(_ p: V3) -> Float { noise(p) * 0.55 + noise(p * 2.1 + 7) * 0.3 + noise(p * 4.3 + 13) * 0.15 }
func turnY(_ a: Float) -> simd_float3x3 { simd_float3x3(simd_quatf(angle: a, axis: V3(0, 1, 0))) }
func turnX(_ a: Float) -> simd_float3x3 { simd_float3x3(simd_quatf(angle: a, axis: V3(1, 0, 0))) }
func turnZ(_ a: Float) -> simd_float3x3 { simd_float3x3(simd_quatf(angle: a, axis: V3(0, 0, 1))) }
func toward(_ y: V3) -> simd_float3x3 { simd_float3x3(simd_quatf(from: V3(0, 1, 0), to: unit(y))) }
let one = matrix_identity_float3x3

struct Mesh {
  var p: [V3] = [], n: [V3] = [], c: [V3] = [], t: [SIMD3<UInt32>] = []
  mutating func add(_ o: Mesh) { let k = UInt32(p.count); p += o.p; n += o.n; c += o.c; t += o.t.map { $0 &+ k } }
  func moved(_ at: V3, _ m: simd_float3x3 = one, _ s: Float = 1) -> Mesh { var o = self; o.p = p.map { m * ($0 * s) + at }; o.n = n.map { unit(m * $0) }; return o }
  func painted(_ f: (V3) -> V3) -> Mesh { var o = self; o.c = p.map(f); return o }
  mutating func smooth() {
    n = Array(repeating: .zero, count: p.count)
    for f in t { let a = p[Int(f.x)], k = simd_cross(p[Int(f.y)] - a, p[Int(f.z)] - a); n[Int(f.x)] += k; n[Int(f.y)] += k; n[Int(f.z)] += k }
    n = n.map(unit)
  }
}
let WHITE = V3(1, 1, 1)

/// A profile (radius, height) turned round the y axis.
func lathe(_ prof: [V2], _ seg: Int = 96) -> Mesh {
  var m = Mesh()
  for i in 0...seg { let a = Float(i) / Float(seg) * TAU
    for (j, q) in prof.enumerated() {
      let d = prof[min(j + 1, prof.count - 1)] - prof[max(j - 1, 0)]
      m.p.append(V3(cos(a) * q.x, q.y, sin(a) * q.x)); m.n.append(unit(V3(cos(a) * d.y, -d.x, sin(a) * d.y))); m.c.append(WHITE)
    } }
  let k = prof.count
  for i in 0..<seg { for j in 0..<(k - 1) { let a = UInt32(i * k + j), b = UInt32((i + 1) * k + j); m.t.append(.init(a, a + 1, b)); m.t.append(.init(b, a + 1, b + 1)) } }
  return m
}
func ball(_ r: Float, _ rows: Int = 48) -> Mesh { lathe((0...rows).map { let a = Float($0) / Float(rows) * .pi; return V2(max(1e-5, sin(a) * r), -cos(a) * r) }, rows * 2) }
/// Catmull-Rom through the points.
func curve(_ k: [V3], _ n: Int) -> [V3] {
  (0...n).map { i in
    let u = Float(i) / Float(n) * Float(k.count - 1), s = min(Int(u), k.count - 2), t = u - Float(s)
    let a = k[max(s - 1, 0)], b = k[s], c = k[s + 1], d = k[min(s + 2, k.count - 1)]
    let q0 = 2 * b, q1 = (c - a) * t, q2 = (2 * a - 5 * b + 4 * c - d) * t * t, q3 = (3 * b - a - 3 * c + d) * t * t * t
    return 0.5 * (q0 + q1 + q2 + q3)
  }
}
func tube(_ path: [V3], _ sides: Int = 10, _ r: (Float) -> Float) -> Mesh {
  var m = Mesh(); var up = unit(simd_cross(path[1] - path[0], V3(0.31, 0.77, 0.55)))
  for (i, q) in path.enumerated() {
    let d = unit(path[min(i + 1, path.count - 1)] - path[max(i - 1, 0)]); up = unit(up - d * simd_dot(up, d)); let b = simd_cross(d, up)
    let rad = r(Float(i) / Float(path.count - 1))
    for j in 0..<sides { let a = Float(j) / Float(sides) * TAU; let k = up * cos(a) + b * sin(a); m.p.append(q + k * rad); m.n.append(k); m.c.append(WHITE) }
  }
  for i in 0..<(path.count - 1) { for j in 0..<sides { let a = UInt32(i * sides + j), b = UInt32(i * sides + (j + 1) % sides), k = UInt32(sides); m.t.append(.init(a, b, a + k)); m.t.append(.init(b, b + k, a + k)) } }
  return m
}
func quad(_ c: V3, _ u: V3, _ v: V3) -> Mesh { var m = Mesh(); let n = unit(simd_cross(u, v)); m.p = [c - u - v, c + u - v, c + u + v, c - u + v]; m.n = [n, n, n, n]; m.c = [WHITE, WHITE, WHITE, WHITE]; m.t = [.init(0, 1, 2), .init(0, 2, 3)]; return m }
func box(_ h: V3) -> Mesh { var m = Mesh(); for (n, u, v) in [(V3(1,0,0), V3(0,1,0), V3(0,0,1)), (V3(0,1,0), V3(0,0,1), V3(1,0,0)), (V3(0,0,1), V3(1,0,0), V3(0,1,0))] { m.add(quad(n * h, u * h, v * h)); m.add(quad(-n * h, v * h, u * h)) }; return m }

/// Surface nets: the skin of anything described by a distance (inside < 0).
func skin(_ lo: V3, _ hi: V3, _ cell: Float, _ f: @escaping (V3) -> Float) -> Mesh {
  let nx = Int(ceil((hi.x - lo.x) / cell)) + 1, ny = Int(ceil((hi.y - lo.y) / cell)) + 1, nz = Int(ceil((hi.z - lo.z) / cell)) + 1
  var v = [Float](repeating: 1, count: nx * ny * nz)
  v.withUnsafeMutableBufferPointer { b in let q = UncheckedSendableBox(b); DispatchQueue.concurrentPerform(iterations: nz) { z in for y in 0..<ny { for x in 0..<nx { q.b[(z * ny + y) * nx + x] = f(lo + V3(Float(x), Float(y), Float(z)) * cell) } } } }
  return net(v, nx, ny, nz, lo, cell)
}
struct UncheckedSendableBox<T>: @unchecked Sendable { let b: UnsafeMutableBufferPointer<T>; init(_ b: UnsafeMutableBufferPointer<T>) { self.b = b } }
func net(_ v: [Float], _ nx: Int, _ ny: Int, _ nz: Int, _ lo: V3, _ cell: Float) -> Mesh {
  var m = Mesh(); var id = [UInt32](repeating: .max, count: v.count)
  let sx = 1, sy = nx, sz = nx * ny
  let corner = (0..<8).map { ($0 & 1) * sx + (($0 >> 1) & 1) * sy + (($0 >> 2) & 1) * sz }
  let edges = [(0,1),(2,3),(4,5),(6,7),(0,2),(1,3),(4,6),(5,7),(0,4),(1,5),(2,6),(3,7)]
  v.withUnsafeBufferPointer { v in
    for z in 0..<(nz - 1) { for y in 0..<(ny - 1) { for x in 0..<(nx - 1) {
      let at = z * sz + y * sy + x; var mask = 0; for k in 0..<8 where v[at + corner[k]] < 0 { mask |= 1 << k }
      if mask == 0 || mask == 255 { continue }
      var s = V3.zero, n: Float = 0
      for (a, b) in edges where ((mask >> a) & 1) != ((mask >> b) & 1) {
        let va = v[at + corner[a]], vb = v[at + corner[b]], t = va / (va - vb)
        let pa = V3(Float(a & 1), Float((a >> 1) & 1), Float((a >> 2) & 1)), pb = V3(Float(b & 1), Float((b >> 1) & 1), Float((b >> 2) & 1)); s += pa + (pb - pa) * t; n += 1
      }
      id[at] = UInt32(m.p.count); m.p.append(lo + (V3(Float(x), Float(y), Float(z)) + s / n) * cell)
    } } }
    for z in 1..<(nz - 1) { for y in 1..<(ny - 1) { for x in 1..<(nx - 1) {
      let at = z * sz + y * sy + x, a = v[at] < 0
      func face(_ d: Int, _ u: Int, _ w: Int) {
        if a == (v[at + d] < 0) { return }
        let q = [id[at - u - w], id[at - w], id[at], id[at - u]]; if q.contains(.max) { return }
        if a { m.t.append(.init(q[0], q[1], q[2])); m.t.append(.init(q[0], q[2], q[3])) } else { m.t.append(.init(q[0], q[2], q[1])); m.t.append(.init(q[0], q[3], q[2])) }
      }
      face(sx, sy, sz); face(sy, sz, sx); face(sz, sx, sy)
    } } }
  }
  m.c = Array(repeating: WHITE, count: m.p.count); m.smooth(); return m
}
/// Balls that melt into one lump: snow, cream. Splatted, so thousands are quick.
func lump(_ balls: [(V3, Float)], _ cell: Float, rough: Float = 0, grain: Float = 1, flat: Float = 1) -> Mesh {
  guard !balls.isEmpty else { return Mesh() }
  var lo = V3(repeating: .infinity), hi = V3(repeating: -.infinity)
  for (p, r) in balls { lo = simd_min(lo, p - r * 1.8); hi = simd_max(hi, p + r * 1.8) }
  lo -= cell * 2; hi += cell * 2
  let nx = Int((hi.x - lo.x) / cell) + 2, ny = Int((hi.y - lo.y) / cell) + 2, nz = Int((hi.z - lo.z) / cell) + 2
  var v = [Float](repeating: 0.34, count: nx * ny * nz)
  for (p, r0) in balls { let r = r0 * 1.6; let a = (p - r - lo) / cell, b = (p + r - lo) / cell
    for z in max(0, Int(a.z))...min(nz - 1, Int(b.z) + 1) { for y in max(0, Int(a.y))...min(ny - 1, Int(b.y) + 1) { for x in max(0, Int(a.x))...min(nx - 1, Int(b.x) + 1) {
      var d = lo + V3(Float(x), Float(y), Float(z)) * cell - p; if d.y < 0 { d.y *= flat }
      let k = 1 - simd_length_squared(d) / (r * r); if k > 0 { v[(z * ny + y) * nx + x] -= k * k * k * 0.95 } } } } }
  if rough > 0 { v.withUnsafeMutableBufferPointer { b in let q = UncheckedSendableBox(b); let l = lo; DispatchQueue.concurrentPerform(iterations: nz) { z in for y in 0..<ny { for x in 0..<nx { let i = (z * ny + y) * nx + x; if q.b[i] < 0.33 { q.b[i] += (fbm((l + V3(Float(x), Float(y), Float(z)) * cell) * grain) - 0.5) * rough } } } } } }
  return net(v, nx, ny, nz, lo, cell)
}

/* ---------------------------------------------------------------- Foil -- */

func seg2(_ p: V2, _ a: V2, _ b: V2) -> Float { let q = p - a, d = b - a; return simd_length(q - d * max(0, min(1, simd_dot(q, d) / simd_dot(d, d)))) }
func arcPts(_ c: V2, _ rx: Float, _ ry: Float, _ a: Float, _ b: Float, _ n: Int = 24) -> [V2] { (0...n).map { let t = (a + (b - a) * Float($0) / Float(n)) * .pi / 180; return c + V2(cos(t) * rx, sin(t) * ry) } }
/// Digits as one stroke, 1 tall (−0.5 … 0.5).
func stroke(_ d: Int) -> [[V2]] {
  switch d {
  case 0: return [arcPts(V2(0, 0), 0.205, 0.375, 0, 360, 72)]
  case 1: return [[V2(-0.14, 0.24), V2(0.02, 0.375), V2(0.02, -0.375)]]
  case 2: return [arcPts(V2(0, 0.17), 0.2, 0.205, 165, -28, 30) + [V2(0.1, -0.05), V2(-0.19, -0.365), V2(0.215, -0.375)]]
  case 3: return [arcPts(V2(-0.01, 0.19), 0.19, 0.185, 150, -90, 30), arcPts(V2(-0.01, -0.185), 0.21, 0.19, 90, -150, 30)]
  case 4: return [[V2(0.09, -0.375), V2(0.09, 0.375), V2(-0.22, -0.13), V2(0.22, -0.13)]]
  case 5: return [[V2(0.18, 0.375), V2(-0.16, 0.375), V2(-0.18, 0.05)] + arcPts(V2(-0.01, -0.13), 0.21, 0.24, 125, -145, 30)]
  case 6: return [arcPts(V2(0, -0.15), 0.2, 0.225, 0, 360, 48), [V2(-0.2, -0.13), V2(-0.15, 0.15), V2(0.1, 0.38)]]
  case 7: return [[V2(-0.2, 0.37), V2(0.21, 0.37), V2(0.12, 0.12), V2(-0.03, -0.375)]]
  case 8: return [arcPts(V2(0, 0.19), 0.17, 0.18, 0, 360, 40), arcPts(V2(0, -0.18), 0.2, 0.2, 0, 360, 40)]
  default: return [arcPts(V2(0, 0.15), 0.2, 0.225, 0, 360, 48), [V2(0.2, 0.13), V2(0.15, -0.15), V2(-0.1, -0.38)]]
  }
}
func digitDistance(_ d: Int, _ half: Float) -> (V2) -> Float {
  let s = stroke(d); return { p in var m = Float.infinity; for l in s { for i in 0..<(l.count - 1) { m = min(m, seg2(p, l[i], l[i + 1])) } }; return m - half }
}
func starDistance(_ r: Float, _ inner: Float) -> (V2) -> Float { // five points, soft corners
  let pts = (0..<10).map { i -> V2 in let a = Float(i) / 10 * TAU + .pi / 2, q = i % 2 == 0 ? r : r * inner; return V2(cos(a) * q, sin(a) * q) }
  return { p in var d = Float.infinity, s: Float = 1; var j = 9
    for i in 0..<10 { let e = pts[j] - pts[i], w = p - pts[i], b = w - e * max(0, min(1, simd_dot(w, e) / simd_dot(e, e))); d = min(d, simd_length_squared(b)); let c = (p.y >= pts[i].y, p.y < pts[j].y, e.x * w.y > e.y * w.x); if (c.0 && c.1 && c.2) || (!c.0 && !c.1 && !c.2) { s = -s }; j = i }
    return s * sqrt(d) }
}
/**
 Two flat sheets of foil welded along an outline, then blown up. Foil bends but does not stretch,
 so the seam gathers into the puckers a real balloon has; nothing here is drawn by hand.
 */
func inflate(_ sdf: @escaping (V2) -> Float, _ half: V2, _ h: Float, steps: Int = 900, seed: UInt64 = 1) -> Mesh {
  var id: [Int: Int] = [:], q: [V2] = [], rim: [Bool] = []
  let rows = Int(half.y * 2 / (h * 0.866)) + 2, cols = Int(half.x * 2 / h) + 3
  func spot(_ r: Int, _ c: Int) -> V2 { V2(-half.x + (Float(c) + (r % 2 == 0 ? 0 : 0.5)) * h, -half.y + Float(r) * h * 0.866) }
  func grad(_ p: V2) -> V2 { let e: Float = h * 0.2; let g = V2(sdf(p + V2(e, 0)) - sdf(p - V2(e, 0)), sdf(p + V2(0, e)) - sdf(p - V2(0, e))); return g / max(1e-9, simd_length(g)) }
  for r in 0..<rows { for c in 0..<cols { var p = spot(r, c); let d = sdf(p); if d < h * 0.45 { let edge = d > -h * 0.5; if edge { p -= grad(p) * d; p -= grad(p) * sdf(p) }; id[r * 4096 + c] = q.count; q.append(p); rim.append(edge) } } }
  var tris: [SIMD3<Int>] = []
  for r in 0..<(rows - 1) { for c in 0..<(cols - 1) {
    func g(_ a: Int, _ b: Int) -> Int? { id[a * 4096 + b] }
    let s = r % 2 == 0 ? [[(r, c), (r, c + 1), (r + 1, c)], [(r, c + 1), (r + 1, c + 1), (r + 1, c)]] : [[(r, c), (r, c + 1), (r + 1, c + 1)], [(r, c), (r + 1, c + 1), (r + 1, c)]]
    for t in s { if let a = g(t[0].0, t[0].1), let b = g(t[1].0, t[1].1), let d = g(t[2].0, t[2].1) { let ar = (q[b].x - q[a].x) * (q[d].y - q[a].y) - (q[d].x - q[a].x) * (q[b].y - q[a].y); if ar > h * h * 0.02 && sdf((q[a] + q[b] + q[d]) / 3) < h * 0.1 { tris.append(.init(a, b, d)) } } }
  } }
  let n = q.count; var back = [Int](repeating: 0, count: n), total = n
  for i in 0..<n { if rim[i] { back[i] = i } else { back[i] = total; total += 1 } }
  var x = [V3](repeating: .zero, count: total), rest = [V2](repeating: .zero, count: total); var dice = Dice(seed)
  for i in 0..<n { x[i] = V3(q[i].x, q[i].y, rim[i] ? dice.of(-1, 1) * h * 0.06 : h * 0.3 + dice.of(-1, 1) * h * 0.05); rest[i] = q[i]; if !rim[i] { x[back[i]] = V3(q[i].x, q[i].y, -h * 0.3 + dice.of(-1, 1) * h * 0.05); rest[back[i]] = q[i] } }
  var all: [SIMD3<Int>] = tris; for t in tris { all.append(.init(back[t.x], back[t.z], back[t.y])) }
  var seen = Set<Int>(), links: [(Int, Int, Float)] = []; var opp: [Int: Int] = [:], bends: [(Int, Int, Float)] = []
  for t in all { for (a, b, o) in [(t.x, t.y, t.z), (t.y, t.z, t.x), (t.z, t.x, t.y)] { let k = min(a, b) * 1_000_003 + max(a, b); if seen.insert(k).inserted { links.append((a, b, simd_length(rest[a] - rest[b]))) }; if let p = opp[k] { let l = simd_length(rest[p] - rest[o]); if l > h * 0.5 { bends.append((p, o, l)) } } else { opp[k] = o } } }
  var seedOrder = dice; for i in stride(from: links.count - 1, to: 0, by: -1) { links.swapAt(i, Int(seedOrder.next() * Float(i))) }
  var was = x; let dt: Float = 1
  for s in 0..<steps {
    var push = [V3](repeating: .zero, count: total); for t in all { let k = simd_cross(x[t.y] - x[t.x], x[t.z] - x[t.x]); push[t.x] += k; push[t.y] += k; push[t.z] += k }
    let blow = min(1, Float(s) / Float(steps) * 2.5) * 0.028 / h
    for i in 0..<total { let v = (x[i] - was[i]) * 0.965; was[i] = x[i]; x[i] += v + push[i] * blow * dt }
    for _ in 0..<7 {
      for (a, b, l) in links { let d = x[b] - x[a], k = simd_length(d); let stiff: Float = k > l ? 0.5 : 0.09; let c = d * ((k - l) / max(k, 1e-9) * stiff); x[a] += c; x[b] -= c }
      for (a, b, l) in bends { let d = x[b] - x[a], k = simd_length(d); if k < l * 0.985 { let c = d * ((k - l * 0.985) / max(k, 1e-9) * 0.3); x[a] += c; x[b] -= c } }
    }
  }
  // Iron out what is finer than the mesh can show; the folds stay (Taubin: smooth, then swell back).
  for pass in 0..<16 { var sum = [V3](repeating: .zero, count: total), n = [Float](repeating: 0, count: total); for (a, b, _) in links { if a < n.count && b < n.count { let ra = a < rim.count && rim[a], rb = b < rim.count && rim[b]; if !ra || rb { sum[a] += x[b]; n[a] += 1 }; if !rb || ra { sum[b] += x[a]; n[b] += 1 } } }
    let k: Float = pass % 2 == 0 ? 0.6 : -0.62; for i in 0..<total where n[i] > 0 { x[i] += (sum[i] / n[i] - x[i]) * k } }
  // Close to the weld the crumple is finer than this mesh: soften it there, less and less further in.
  let near = (0..<total).map { max(0, 1 + sdf(rest[$0]) / (h * 5)) }
  for _ in 0..<14 { var sum = [V3](repeating: .zero, count: total), n = [Float](repeating: 0, count: total); for (a, b, _) in links { sum[a] += x[b]; n[a] += 1; sum[b] += x[a]; n[b] += 1 }
    for i in 0..<total where n[i] > 0 && near[i] > 0 { let d = sum[i] / n[i] - x[i]; x[i] += (i < rim.count && rim[i] ? V3(0, 0, d.z) : d) * near[i] * 0.45 } }
  var m = Mesh(); m.p = x; m.c = Array(repeating: WHITE, count: total); m.t = all.map { .init(UInt32($0.x), UInt32($0.y), UInt32($0.z)) }; m.smooth()
  // The weld: a thin flat lip all round.
  var owner: [Int: (Int, Int)] = [:]; for t in tris { for (a, b) in [(t.x, t.y), (t.y, t.z), (t.z, t.x)] { let k = min(a, b) * 1_000_003 + max(a, b); if owner[k] != nil { owner[k] = (-1, -1) } else { owner[k] = (a, b) } } }
  var lip = Mesh(); var outer: [Int: UInt32] = [:]
  func edge(_ i: Int) -> UInt32 { if let o = outer[i] { return o }; let k = UInt32(lip.p.count); let g = grad(rest[i]); lip.p.append(x[i]); lip.p.append(x[i] + unit(V3(g.x, g.y, 0)) * h * 1.1); let nn = V3(0, 0, 1); lip.n += [nn, nn]; lip.c += [WHITE, WHITE]; outer[i] = k; return k }
  for (_, e) in owner where e.0 >= 0 { let a = edge(e.0), b = edge(e.1); lip.t.append(.init(a, a + 1, b)); lip.t.append(.init(b, a + 1, b + 1)) }
  m.add(lip); return m
}

/* ----------------------------------------------------------------- Fir -- */

/// One fir twig: a woody stem with flat needles combed forward and up.
func twig(_ path: [V3], _ long: Float, _ thick: Float, _ d: inout Dice, dense: Float = 13, shade: Float = 1) -> (needles: Mesh, wood: Mesh) {
  var m = Mesh(); var total: Float = 0; for i in 1..<path.count { total += simd_distance(path[i], path[i - 1]) }
  let count = Int(total * dense)
  for k in 0..<count {
    let u = (Float(k) + d.next()) / Float(count) * Float(path.count - 1), i = min(Int(u), path.count - 2), f = u - Float(i)
    let p = path[i] + (path[i + 1] - path[i]) * f, dir = unit(path[i + 1] - path[i]); let along = u / Float(path.count - 1)
    var up = unit(V3(0, 1, 0) - dir * dir.y); let side = simd_cross(dir, up); up = simd_cross(side, dir)
    // Mostly to the sides and over the top, few below.
    var a = d.of(-1, 1); a = (a < 0 ? -1 : 1) * pow(abs(a), 0.8) * 2.35
    let radial = up * cos(a) + side * sin(a); let lean = d.of(0.55, 1.0) + along * along * 0.8
    let go = unit(radial + dir * lean + d.ball() * 0.12), len = long * d.of(0.72, 1.12) * (1 - 0.35 * pow(along, 6)), w = thick * d.of(0.85, 1.15)
    let flat = unit(simd_cross(go, simd_cross(dir, radial) + d.ball() * 0.3)), nn = simd_cross(flat, go), curl = radial * d.of(-0.05, 0.13) - V3(0, 0.05, 0)
    let tone = d.next(), fresh = pow(along, 5) * 0.5
    let col = (V3(0.17, 0.36, 0.20) * (0.72 + 0.6 * tone) + V3(0.16, 0.16, 0.02) * fresh + (tone > 0.93 ? V3(0.16, 0.06, 0) : .zero)) * shade
    let base = UInt32(m.p.count)
    let prof: [(Float, Float)] = [(0, 0.35), (0.12, 0.9), (0.5, 1), (0.85, 0.8), (1, 0.12)]
    for (t, ww) in prof { let c = p + go * (len * t) + curl * (len * t * t), hw = flat * (w * ww * 0.5), th = nn * (w * ww * 0.16)
      m.p += [c - hw, c + th, c + hw, c - th]; m.n += [unit(-flat + nn * 0.2), unit(nn), unit(flat + nn * 0.2), unit(-nn)]
      let sc = col * (0.75 + 0.35 * t); m.c += [sc, sc, sc, sc * V3(1.35, 1.35, 1.5)] }
    for s in 0..<4 { for j in 0..<4 { let a = base + UInt32(s * 4 + j), b = base + UInt32(s * 4 + (j + 1) % 4); m.t += [.init(a, b, a + 4), .init(b, b + 4, a + 4)] } }
  }
  let r0 = 0.05 + total * 0.0075
  return (m, tube(path, 7) { r0 * (1.15 - 0.75 * $0) })
}
struct Branch { var needles = Mesh(), wood = Mesh(); var tops: [(V3, V3)] = [] } // where snow can lie, and which way the twig runs
func branch(_ keys: [V3], long: Float = 1.75, thick: Float = 0.17, side: Float = 9, seed: UInt64, dense: Float = 13, shade: Float = 1) -> Branch {
  var d = Dice(seed), b = Branch(); let main = curve(keys, 40)
  func put(_ path: [V3]) { let t = twig(path, long, thick, &d, dense: dense, shade: shade); b.needles.add(t.needles); b.wood.add(t.wood); for i in 1..<path.count { b.tops.append((path[i], unit(path[i] - path[i - 1]))) } }
  put(main); var total: Float = 0; for i in 1..<main.count { total += simd_distance(main[i], main[i - 1]) }
  let n = max(3, Int(total / 2.5)); var s: Float = 1
  for k in 1..<n { let u = Float(k) / Float(n), i = min(Int(u * 40), 39), p = main[i], dir = unit(main[i + 1] - main[i]); s = -s
    let flat = unit(simd_cross(dir, V3(0, 1, 0))); let len = side * (1 - u * 0.72) * d.of(0.75, 1.1) * min(1, 0.45 + u * 2)
    let go = unit(dir * 0.85 + flat * s * d.of(0.75, 1) + V3(0, d.of(-0.12, 0.16), 0)); let e = p + go * len
    let path = curve([p, p + go * len * 0.5 + V3(0, len * 0.03, 0), e + dir * len * 0.12 - V3(0, len * 0.07, 0)], max(8, Int(len * 2))); put(path)
    if len > 5 { for z: Float in [-1, 1] { let q = path[path.count / 2], g2 = unit(go + unit(simd_cross(go, V3(0, 1, 0))) * z * 0.9); put(curve([q, q + g2 * len * 0.2, q + g2 * len * 0.4 - V3(0, len * 0.03, 0)], 8)) } } }
  return b
}
/// Snow that has come to rest along a branch: heavier where twigs cross, none under them.
func snow(on b: Branch, amount: Float, size: Float, cell: Float, seed: UInt64) -> Mesh {
  var d = Dice(seed), balls: [(V3, Float)] = []
  for (p, dir) in b.tops { let patch = noise(p * 0.42 + Float(seed)); if patch < 1 - amount { continue }
    let heavy = (patch - 1 + amount) / amount
    for _ in 0..<5 { let side = unit(simd_cross(dir, V3(0, 1, 0))); let r = size * d.of(0.35, 1) * (0.55 + 0.6 * heavy); balls.append((p + side * d.of(-0.75, 0.75) + V3(0, 0.32 + size * 0.25 + d.of(0, 0.3) * heavy, 0) + dir * d.of(-0.3, 0.3), r)) }
    if d.next() < 0.5 { balls.append((p + d.ball() * V3(1.5, 0.5, 1.5) + V3(0, 0.45, 0), size * d.of(0.12, 0.3))) } }
  return lump(balls, cell, rough: 0.34, grain: 3.2, flat: 1.5)
}
