// render <this folder> <scene> <wide|tall> <width> <height> <seconds> <out>
import Foundation
import simd
let a = CommandLine.arguments
setvbuf(stdout, nil, _IOLBF, 0)
if a[2] == "props" { shootProps(a[3], a.count > 4 ? a[4] : nil); exit(0) } // render <this folder> props <out folder> [name]
if a[2] == "quiet" { // render <this folder> quiet <in.raw> <out.raw> <width> <height> [strength]
  let d = try! Data(contentsOf: URL(fileURLWithPath: a[3])); let px = d.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }, w = Int(a[5])!, h = Int(a[6])!
  let q = quiet(px, w, h, a.count > 7 ? Float(a[7])! : 0.075); save(a[4], q); preview(a[4].replacingOccurrences(of: ".raw", with: ".png"), w, h, q, [WHITE, WHITE, WHITE, WHITE]); exit(0)
}
let wide = a[3] == "wide", w = Int(a[4])!, h = Int(a[5])!
var (scene, cam): (Scene, Camera)
let t0 = Date()
switch a[2] {
case "new-year": (scene, cam) = newYear(wide, 2027)
case "birthday": (scene, cam) = birthday(wide, 20)
default: (scene, cam) = christmas(wide)
}
print("built in \(Int(-t0.timeIntervalSinceNow)) s")
if let z = ProcessInfo.processInfo.environment["LOOK"]?.split(separator: ",").map({ Float($0)! }) { // x, y (-1 … 1), zoom: a closer look at one spot
  cam.shift = (cam.shift + V2(z[0], z[1])) * z[2]; cam.tall = atan(tan(cam.tall * .pi / 360) / z[2]) * 360 / .pi
}
let px = run(scene, cam, w, h, samples: 100_000, seconds: Double(a[6])!)
let mix = a.count > 8 ? a[8].split(separator: ",").map { V3(repeating: Float($0)!) } : [WHITE, WHITE, WHITE, WHITE]
preview(a[7] + ".png", w, h, px, mix)
save(a[7] + ".raw", px)

// Where the wicks are in the picture (0 … 1, from the top left), how tall one centimetre is there, and how far away.
if !wicks.isEmpty {
  let f = unit(cam.look - cam.eye), r = unit(simd_cross(f, V3(0, 1, 0))), up = simd_cross(r, f), k = tan(cam.tall * .pi / 360)
  let rows = wicks.map { p -> String in let q = p - cam.eye, z = simd_dot(q, f); let x = simd_dot(q, r) / (z * k * Float(w) / Float(h)) - cam.shift.x, y = simd_dot(q, up) / (z * k) - cam.shift.y; return String(format: "[%.4f, %.4f, %.5f, %.1f]", x / 2 + 0.5, 0.5 - y / 2, 1 / (2 * z * k), z) }
  try! "[\(rows.joined(separator: ", "))]".write(toFile: a[7] + ".wicks.json", atomically: true, encoding: .utf8)
}
