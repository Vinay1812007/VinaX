// Runs trace.metal over a scene and saves one picture per group of lamps, plus the cut-out and the depth.
import Foundation
import Metal
import ImageIO
import UniformTypeIdentifiers
import simd

typealias V4 = SIMD4<Float>
struct Mat { // same layout as trace.metal
  var base = V4(0.8, 0.8, 0.8, 0), how = V4(0.5, 0, 0, 0), glow = V4(0, 0, 0, -1), tex = V4(0, 1, 0, 0), deep = V4(0, 0.05, 0, 0)
  static func paint(_ c: V3, coat: Float = 0, rough: Float = 0.3, pattern: Int = 0, _ scale: Float = 1, _ strength: Float = 0, deep: Float = 0, through: Float = 0) -> Mat { Mat(base: V4(c, 0), how: V4(0.5, coat, 0, through), tex: V4(Float(pattern), scale, strength, 0), deep: V4(deep, rough, 0, 0)) }
  static func metal(_ c: V3, _ rough: Float, coat: Float = 0, coatRough: Float = 0.03, pattern: Int = 0, _ scale: Float = 1, _ strength: Float = 0) -> Mat { Mat(base: V4(c, 1), how: V4(rough, coat, 0, 0), tex: V4(Float(pattern), scale, strength, 0), deep: V4(0, coatRough, 0, 0)) }
  static func glass(_ c: V3 = V3(1, 1, 1), thin: Bool = false) -> Mat { Mat(base: V4(c, 0), how: V4(0, 0, thin ? 2 : 1, 0)) }
  /// `shy`: seen in reflections only, never by the camera. The app draws the far lights itself, so that each can twinkle.
  static func glow(_ c: V3, _ group: Int, shy: Bool = false) -> Mat { Mat(glow: V4(c, -1), tex: V4(0, 1, 0, Float(group)), deep: V4(0, 0, shy ? 1 : 0, 0)) }
}
struct Light { var at: V4, u: V4, v: V4 = .zero, e: V4, how: V4 = .zero }
struct Uniforms { var eye = V4.zero, right = V4.zero, up = V4.zero, fwd = V4.zero, lens = V4.zero, shift = V4.zero, envTop = V4.zero, envMid = V4.zero, envLow = V4.zero; var size = SIMD4<UInt32>.zero, count = SIMD4<UInt32>.zero }
struct Camera { var eye: V3, look: V3, tall: Float /* degrees */, open: Float, focus: Float?, shift = V2(0, 0) }

final class Scene {
  var mesh = Mesh(), which: [UInt32] = [], mats: [Mat] = [], lights: [Light] = []
  var top = V3.zero, mid = V3.zero, low = V3.zero, envGroup = 0
  var far: Float = 400
  var clamp: Float = 12
  func add(_ m: Mesh, _ mat: Mat) { which += Array(repeating: UInt32(mats.count), count: m.t.count); mats.append(mat); mesh.add(m) }
  /// A panel lamp facing `to`; the camera never sees it, reflections do.
  func panel(_ at: V3, to: V3, _ w: Float, _ h: Float, _ e: V3, _ group: Int, roll: Float = 0) {
    let n = unit(to - at); var u = unit(simd_cross(abs(n.y) > 0.95 ? V3(0, 0, -1) : V3(0, 1, 0), n)); var v = simd_cross(n, u); let c = cos(roll), s = sin(roll); (u, v) = (u * c + v * s, v * c - u * s)
    var m = Mat(glow: V4(e, Float(lights.count)), tex: V4(0, 1, 0, Float(group))); m.deep.z = 1
    lights.append(Light(at: V4(at, 1), u: V4(u * w / 2, 0), v: V4(v * h / 2, 0), e: V4(e, Float(group)), how: V4(1, 0, 0, 0))); add(quad(at, u * w / 2, v * h / 2), m)
  }
  /// `look`: how bright the glass itself seems, when that should be less than the light it gives.
  func bulb(_ at: V3, _ r: Float, _ e: V3, _ group: Int, shown: Bool = true, rows: Int = 8, look: V3? = nil) {
    if shown { add(ball(r, rows).moved(at), Mat(glow: V4(look ?? e, Float(lights.count)), tex: V4(0, 1, 0, Float(group)))) }
    lights.append(Light(at: V4(at, 0), u: V4(0, 0, 0, r), e: V4(e, Float(group)), how: V4(shown ? 1 : 0, 0, 0, 0)))
  }
}

let device = MTLCreateSystemDefaultDevice()!, queue = device.makeCommandQueue()!
func run(_ s: Scene, _ cam: Camera, _ w: Int, _ h: Int, samples: Int, bounces: Int = 10, seconds: Double = 1e9) -> [Float] {
  let here = URL(fileURLWithPath: CommandLine.arguments[1])
  let lib = try! device.makeLibrary(source: String(contentsOf: here.appendingPathComponent("trace.metal"), encoding: .utf8), options: nil)
  let pipe = try! device.makeComputePipelineState(function: lib.makeFunction(name: "trace")!)
  func buf<T>(_ a: [T]) -> MTLBuffer { a.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: max(16, $0.count), options: .storageModeShared)! } }
  func packed(_ a: [V3]) -> MTLBuffer { var f = [Float](); f.reserveCapacity(a.count * 3); for v in a { f.append(v.x); f.append(v.y); f.append(v.z) }; return buf(f) }
  let pos = packed(s.mesh.p), nor = packed(s.mesh.n)
  let col = buf(s.mesh.c.map { c -> SIMD4<UInt8> in let k = simd_clamp(c, V3.zero, WHITE); return SIMD4<UInt8>(UInt8(sqrt(k.x) * 255), UInt8(sqrt(k.y) * 255), UInt8(sqrt(k.z) * 255), 255) })
  var ti = [UInt32](); ti.reserveCapacity(s.mesh.t.count * 3); for t in s.mesh.t { ti.append(t.x); ti.append(t.y); ti.append(t.z) }
  let tri = buf(ti), which = buf(s.which), mats = buf(s.mats), lights = buf(s.lights.isEmpty ? [Light(at: .zero, u: .zero, e: .zero)] : s.lights)
  let geo = MTLAccelerationStructureTriangleGeometryDescriptor(); geo.vertexBuffer = pos; geo.vertexStride = 12; geo.vertexFormat = .float3; geo.indexBuffer = tri; geo.indexType = .uint32; geo.triangleCount = s.mesh.t.count; geo.opaque = true
  let desc = MTLPrimitiveAccelerationStructureDescriptor(); desc.geometryDescriptors = [geo]
  let sz = device.accelerationStructureSizes(descriptor: desc), accel = device.makeAccelerationStructure(size: sz.accelerationStructureSize)!, tmp = device.makeBuffer(length: sz.buildScratchBufferSize, options: .storageModePrivate)!
  do { let c = queue.makeCommandBuffer()!, e = c.makeAccelerationStructureCommandEncoder()!; e.build(accelerationStructure: accel, descriptor: desc, scratchBuffer: tmp, scratchBufferOffset: 0); e.endEncoding(); c.commit(); c.waitUntilCompleted() }
  let out = device.makeBuffer(length: w * h * 5 * 16, options: .storageModeShared)!; memset(out.contents(), 0, out.length)
  let f = unit(cam.look - cam.eye), r = unit(simd_cross(f, V3(0, 1, 0))), up = simd_cross(r, f)
  var u = Uniforms(); u.eye = V4(cam.eye, 0); u.right = V4(r, 0); u.up = V4(up, 0); u.fwd = V4(f, 0)
  u.lens = V4(cam.open, cam.focus ?? simd_distance(cam.eye, cam.look), tan(cam.tall * .pi / 360), Float(w) / Float(h)); u.shift = V4(cam.shift.x, cam.shift.y, s.far, s.clamp)
  u.envTop = V4(s.top, Float(s.envGroup)); u.envMid = V4(s.mid, 0); u.envLow = V4(s.low, 0); u.count = .init(UInt32(s.lights.count), UInt32(bounces), 0, 0)
  let strips = max(1, w * h / 260_000), rows = (h + strips - 1) / strips, began = Date(); var done = 0
  let gate = DispatchSemaphore(value: 2) // short turns, so the rest of the computer stays usable
  print("\(s.mesh.t.count) triangles, \(s.lights.count) lamps, \(w)x\(h)"); fflush(stdout)
  for i in 0..<samples {
    for k in 0..<strips { gate.wait(); u.size = .init(UInt32(w), UInt32(h), UInt32(k * rows), UInt32(i)); let c = queue.makeCommandBuffer()!, e = c.makeComputeCommandEncoder()!
      e.setComputePipelineState(pipe); e.setBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 0); e.setAccelerationStructure(accel, bufferIndex: 1)
      for (n, b) in [pos, nor, col, tri, which, mats, lights, out].enumerated() { e.setBuffer(b, offset: 0, index: n + 2) }
      e.dispatchThreads(MTLSize(width: w, height: rows, depth: 1), threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 1)); e.endEncoding()
      c.addCompletedHandler { b in if let x = b.error { print("gpu:", x) }; gate.signal() }; c.commit() }
    done = i + 1; if -began.timeIntervalSinceNow > seconds { break }
  }
  gate.wait(); gate.wait(); gate.signal(); gate.signal()
  print("\(done) samples in \(Int(-began.timeIntervalSinceNow)) s"); fflush(stdout)
  let p = out.contents().bindMemory(to: Float.self, capacity: w * h * 20); return (0..<(w * h * 20)).map { p[$0] / Float(done) }
}

func quiet(_ px: [Float], _ w: Int, _ h: Int, _ strength: Float) -> [Float] {
  let lib = try! device.makeLibrary(source: String(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("trace.metal"), encoding: .utf8), options: nil), pipe = try! device.makeComputePipelineState(function: lib.makeFunction(name: "quiet")!)
  let a = px.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared)! }, b = px.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared)! }; var k = strength
  for g in 0..<4 { for y in stride(from: 0, to: h, by: 40) { var s = SIMD4<UInt32>(UInt32(w), UInt32(h), UInt32(y), UInt32(g)); let c = queue.makeCommandBuffer()!, e = c.makeComputeCommandEncoder()!; e.setComputePipelineState(pipe); e.setBytes(&s, length: 16, index: 0); e.setBuffer(a, offset: 0, index: 1); e.setBuffer(b, offset: 0, index: 2); e.setBytes(&k, length: 4, index: 3)
    e.dispatchThreads(MTLSize(width: w, height: 40, depth: 1), threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 1)); e.endEncoding(); c.commit(); c.waitUntilCompleted(); if let x = c.error { print("gpu:", x) } } }
  let p = b.contents().bindMemory(to: Float.self, capacity: px.count); return (0..<px.count).map { p[$0] }
}

func png(_ path: String, _ w: Int, _ h: Int, _ px: [UInt8]) {
  let d = CGDataProvider(data: Data(px) as CFData)!
  let i = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue), provider: d, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
  let o = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)!; CGImageDestinationAddImage(o, i, nil); CGImageDestinationFinalize(o)
}
func tone(_ x: Float) -> UInt8 { let v = max(0, x), y = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14); return UInt8(min(1, pow(min(1, y), 1 / 2.2)) * 255) }
/// What it adds up to, for looking at.
func preview(_ path: String, _ w: Int, _ h: Int, _ px: [Float], _ mix: [V3]) {
  var o = [UInt8](repeating: 255, count: w * h * 4)
  for i in 0..<(w * h) { var c = V3.zero; for g in 0..<4 { c += V3(px[i * 20 + g * 4], px[i * 20 + g * 4 + 1], px[i * 20 + g * 4 + 2]) * mix[g] }; o[i * 4] = tone(c.x); o[i * 4 + 1] = tone(c.y); o[i * 4 + 2] = tone(c.z) }
  png(path, w, h, o)
}
func save(_ path: String, _ px: [Float]) { px.withUnsafeBytes { try! Data($0).write(to: URL(fileURLWithPath: path)) } }
