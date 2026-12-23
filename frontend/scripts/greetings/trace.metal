// The path tracer behind the greeting pictures: follows light through the scene and
// keeps each group of lamps in a picture of its own, so the app can dim and tint them live.
#include <metal_stdlib>
#include <metal_raytracing>
using namespace metal;
using namespace raytracing;

struct Uniforms {
  float4 eye, right, up, fwd;
  float4 lens;   // aperture radius, focus distance, tan(half height), aspect
  float4 shift;  // xy: lens shift, z: far distance, w: clamp for indirect light
  float4 envTop, envMid, envLow; // rgb; envTop.w = group
  uint4 size;    // w, h, first row, sample
  uint4 count;   // lights, bounces
};
struct Mat {
  float4 base;  // rgb, metal
  float4 how;   // roughness, coat, kind (0 solid 1 clear glass 2 thin glass 3 leaf/latex), see-through share
  float4 glow;  // rgb, light index (-1: none; group in tex.w)
  float4 tex;   // pattern, scale, strength, group
  float4 deep;  // scattering length (0: none), coat roughness, hidden from camera, unused
};
struct Light { float4 at; float4 u; float4 v; float4 e; float4 how; }; // at.w: 0 ball 1 panel; u.w radius; e.w group; how.x has a shape rays can hit

struct Rng { uint s; };
static uint pcg(thread Rng& r) { uint o = r.s; r.s = o * 747796405u + 2891336453u; uint w = ((o >> ((o >> 28u) + 4u)) ^ o) * 277803737u; return (w >> 22u) ^ w; }
static float rnd(thread Rng& r) { return float(pcg(r) >> 8) * (1.0 / 16777216.0); }
static uint mix32(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }

static float hash1(float3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
static float3 hash3(float3 p) { return float3(hash1(p), hash1(p + 19.19), hash1(p + 47.77)); }
static float noise(float3 p) {
  float3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6 - 15) + 10);
  return mix(mix(mix(hash1(i), hash1(i + float3(1,0,0)), f.x), mix(hash1(i + float3(0,1,0)), hash1(i + float3(1,1,0)), f.x), f.y),
             mix(mix(hash1(i + float3(0,0,1)), hash1(i + float3(1,0,1)), f.x), mix(hash1(i + float3(0,1,1)), hash1(i + float3(1,1,1)), f.x), f.y), f.z);
}
static float fbm(float3 p) { float a = 0.5, s = 0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.3; a *= 0.5; } return s; }

static void frame(float3 n, thread float3& t, thread float3& b) {
  float s = n.z >= 0 ? 1.0 : -1.0, a = -1.0 / (s + n.z), c = n.x * n.y * a;
  t = float3(1 + s * n.x * n.x * a, s * c, -s * n.x); b = float3(c, s + n.y * n.y * a, -n.y);
}
static float3 cosine(float3 n, thread Rng& r) {
  float a = 6.2831853 * rnd(r), z = rnd(r), q = sqrt(z); float3 t, b; frame(n, t, b);
  return normalize(t * (cos(a) * q) + b * (sin(a) * q) + n * sqrt(max(0.0, 1 - z)));
}
static float3 fresnel(float3 f0, float c) { float m = pow(saturate(1 - c), 5.0); return f0 + (1 - f0) * m; }
static float lum(float3 c) { return dot(c, float3(0.3, 0.6, 0.1)); }

// GGX with visible normals.
static float D(float a, float c) { float d = c * c * (a * a - 1) + 1; return a * a / (M_PI_F * d * d); }
static float G1(float a, float c) { return 2 * c / (c + sqrt(a * a + (1 - a * a) * c * c)); }
static float3 vndf(float3 wo, float a, float u1, float u2) {
  float3 v = normalize(float3(a * wo.x, a * wo.y, wo.z));
  float phi = 6.2831853 * u1, z = (1 - u2) * (1 + v.z) - v.z, s = sqrt(saturate(1 - z * z));
  float3 h = float3(s * cos(phi), s * sin(phi), z) + v;
  return normalize(float3(a * h.x, a * h.y, max(1e-5, h.z)));
}

struct Surf { float3 p, n, ng; float3 base; float metal, rough, coatRough, coat, thru, deep; };
/// One layer of a surface: 0 the clear coat or shine, 1 what is under it (paint or metal), 2 light leaking through.
static float3 layer(thread const Surf& s, int which, float3 wo, float3 wi, thread float& pdf) {
  float c = dot(s.n, wi), o = max(dot(s.n, wo), 1e-4); pdf = 0;
  if (which == 2) { if (c >= 0) return 0; pdf = -c / M_PI_F; return s.base * pdf; }
  if (c <= 0) return 0;
  if (which == 1 && s.metal < 0.5) { pdf = c / M_PI_F; return s.base * pdf; }
  float a = max(which == 0 ? s.coatRough : s.rough, 0.02f); a *= a; a = max(a, 0.0008f);
  float3 h = normalize(wo + wi); float nh = saturate(dot(s.n, h)), vh = max(dot(wo, h), 1e-4);
  float d = D(a, nh), g = G1(a, o);
  pdf = d * g / (4 * o);
  return fresnel(which == 0 ? float3(0.04) : s.base, vh) * d * g * G1(a, c) / (4 * o);
}
static float3 drawLayer(thread const Surf& s, int which, float3 wo, thread Rng& r) {
  if (which == 2) return cosine(-s.n, r);
  if (which == 1 && s.metal < 0.5) return cosine(s.n, r);
  float a = max(which == 0 ? s.coatRough : s.rough, 0.02f); a *= a; a = max(a, 0.0008f);
  float3 t, b; frame(s.n, t, b);
  float3 l = float3(dot(wo, t), dot(wo, b), max(dot(wo, s.n), 1e-4));
  float3 h = vndf(l, a, rnd(r), rnd(r)); float3 i = reflect(-l, h);
  return normalize(t * i.x + b * i.y + s.n * i.z);
}

static float weight(constant Light& l, float3 p) {
  float3 d = l.at.xyz - p; float r2 = max(dot(d, d), l.u.w * l.u.w);
  if (l.at.w > 0.5) { float3 n = cross(l.u.xyz, l.v.xyz); float area = 4 * length(n); return lum(l.e.rgb) * area * max(0.02, dot(normalize(n), -d) / sqrt(r2)) / r2; }
  return lum(l.e.rgb) * M_PI_F * l.u.w * l.u.w / r2;
}
static float lightPdf(constant Light& l, float3 p, float3 wi, float dist) {
  if (l.at.w > 0.5) { float3 n = cross(l.u.xyz, l.v.xyz); float area = 4 * length(n); float c = abs(dot(normalize(n), wi)); return dist * dist / max(1e-6, area * c); }
  float d2 = length_squared(l.at.xyz - p), k = saturate(l.u.w * l.u.w / d2);
  float cap = k < 1e-3 ? k * 0.5 : 1 - sqrt(max(0.0, 1 - k));
  return 1 / (6.2831853 * max(cap, 1e-8));
}

typedef intersector<triangle_data> Hitter;

kernel void trace(uint2 id [[thread_position_in_grid]],
  constant Uniforms& u [[buffer(0)]], primitive_acceleration_structure accel [[buffer(1)]],
  device const packed_float3* pos [[buffer(2)]], device const packed_float3* nor [[buffer(3)]],
  device const uchar4* col [[buffer(4)]], device const packed_uint3* tri [[buffer(5)]],
  device const uint* which [[buffer(6)]], constant Mat* mats [[buffer(7)]], constant Light* lights [[buffer(8)]],
  device float4* out [[buffer(9)]]) {
  uint2 px = uint2(id.x, id.y + u.size.z);
  if (px.y >= u.size.y) return;
  uint at = px.y * u.size.x + px.x;
  Rng r{mix32(at * 9781u + 77u) ^ mix32(u.size.w * 26699u + 1234567u)};
  Hitter hitter; hitter.assume_geometry_type(geometry_type::triangle); hitter.force_opacity(forced_opacity::opaque);
  

  // The camera: a real lens, so what is out of focus melts into discs.
  float2 j = float2(rnd(r), rnd(r)); float2 q = float2(rnd(r), rnd(r));
  float2 film = (float2(px) + 0.5 + (j + q - 1.0) * 0.75) / float2(u.size.xy) * 2 - 1; film.y = -film.y;
  film += u.shift.xy;
  float3 dir = u.fwd.xyz + u.right.xyz * film.x * u.lens.z * u.lens.w + u.up.xyz * film.y * u.lens.z;
  float3 focus = u.eye.xyz + dir * u.lens.y;
  float la = 6.2831853 * rnd(r), lr = pow(rnd(r), 0.46) * u.lens.x; // a touch brighter at the rim, like real glass
  float3 ro = u.eye.xyz + (u.right.xyz * cos(la) + u.up.xyz * sin(la)) * lr;
  float3 rd = normalize(focus - ro);

  float3 thr = 1; float3 sum[4] = {0, 0, 0, 0}; float depth = u.shift.z, solid = 0;
  float pdfWas = -1; float3 pWas = ro; bool first = true, straight = true; int skips = 0; // straight: so far only seen through clear glass
  float wide = 0; // how blurred the path already is: calms fireflies from chance caustics

  for (uint bounce = 0; bounce < u.count.y; bounce++) {
    ray rr(ro, rd, 1e-3, 1e6);
    auto hit = hitter.intersect(rr, accel);
    if (hit.type == intersection_type::none) {
      float3 e = rd.y > 0 ? mix(u.envMid.rgb, u.envTop.rgb, pow(rd.y, 0.6)) : mix(u.envMid.rgb, u.envLow.rgb, pow(-rd.y, 0.5));
      if (!straight) sum[uint(u.envTop.w)] += min(thr * e, u.shift.w);
      break;
    }
    uint3 t = tri[hit.primitive_id]; float2 bc = hit.triangle_barycentric_coord; float3 w = float3(1 - bc.x - bc.y, bc.x, bc.y);
    float3 a = pos[t.x], b = pos[t.y], c = pos[t.z];
    constant Mat& m = mats[which[hit.primitive_id]];
    Surf s; s.p = ro + rd * hit.distance;
    if (first && m.deep.z > 0.5) { ro = s.p; if (++skips > 8) break; bounce--; ro += rd * 2e-3; continue; }
    s.ng = normalize(cross(b - a, c - a));
    float3 vn = normalize(float3(nor[t.x]) * w.x + float3(nor[t.y]) * w.y + float3(nor[t.z]) * w.z);
    float3 vc = (float3(col[t.x].rgb) * w.x + float3(col[t.y].rgb) * w.y + float3(col[t.z].rgb) * w.z) / 255.0; vc *= vc;
    bool inside = dot(s.ng, rd) > 0; if (dot(s.ng, vn) < 0) { s.ng = -s.ng; inside = !inside; }
    if (first) depth = dot(s.p - u.eye.xyz, u.fwd.xyz);
    if (int(m.how.z) != 2) { if (straight) solid = 1; straight = false; }

    uint group = uint(m.tex.w);
    if (any(m.glow.rgb > 0)) {
      float3 e = m.glow.rgb * vc; int li = int(m.glow.w);
      float k = 1;
      if (li >= 0) {
        if (lights[li].at.w > 0.5 && dot(cross(lights[li].u.xyz, lights[li].v.xyz), rd) > 0) k = 0;
        else if (pdfWas > 0) {
          float total = 0; for (uint i = 0; i < u.count.x; i++) total += weight(lights[i], pWas);
          float lp = lightPdf(lights[li], pWas, rd, distance(s.p, pWas)) * weight(lights[li], pWas) / total;
          k = pdfWas * pdfWas / (pdfWas * pdfWas + lp * lp);
        }
      }
      float3 add = thr * e * k; if (!first && wide > 0.15) add = min(add, u.shift.w);
      sum[group] += add;
      if (m.how.z < 0.5) break;
    }
    s.base = m.base.rgb * vc; s.metal = m.base.w; s.rough = m.how.x; s.coat = m.how.y; s.coatRough = m.deep.y; s.thru = m.how.w; s.deep = m.deep.x;
    float3 n = inside ? -vn : vn; if (inside) s.ng = -s.ng;

    // Patterns: what makes a surface look handled rather than computed.
    int pat = int(m.tex.x); float sc = m.tex.y, st = m.tex.z;
    if (pat == 1) { // fine bumps
      float3 k = s.p * sc; float e = 0.08, f = fbm(k);
      n = normalize(n - st * (float3(fbm(k + float3(e,0,0)), fbm(k + float3(0,e,0)), fbm(k + float3(0,0,e))) - f) / e);
    } else if (pat == 2) { // glitter: every grain its own little mirror
      float3 q0 = s.p * sc, k = floor(q0), best = 0; float near2 = 9; // the nearest of a loose scatter of grains
      for (int i = 0; i < 27; i++) { float3 c0 = k + float3(i % 3, (i / 3) % 3, i / 9) - 1; float3 o0 = c0 + hash3(c0) - q0; float d0 = dot(o0, o0); if (d0 < near2) { near2 = d0; best = c0; } }
      float3 h = hash3(best + 3.3);
      n = normalize(n + st * (h * 2 - 1)); s.base *= 0.55 + 0.9 * h.x; s.rough = 0.16 + 0.3 * h.y;
    } else if (pat == 3) { // cream smoothed with a spatula: long streaks round the cake
      float3 k = float3(atan2(s.p.z, s.p.x) * 3.0, s.p.y * 5.5, length(s.p.xz) * 2.0) * sc; float e = 0.05, f = fbm(k);
      float fy = (fbm(k + float3(0, e, 0)) - f) / e, fx = (fbm(k + float3(e, 0, 0)) - f) / e;
      n = normalize(n - st * (float3(0, 1, 0) * fy + normalize(float3(-s.p.z, 1e-4, s.p.x)) * fx * 0.35));
      s.base *= 1 - 0.05 * f;
    } else if (pat == 4) { // walnut
      float3 k = float3(s.p.x * 0.09, s.p.y, s.p.z * 1.3) * sc; float ring = fbm(k * float3(1, 1, 0.55) + 3.7 * fbm(k * 0.35)); float grain = fbm(float3(s.p.x * 0.9, 3, s.p.z * 26) * sc);
      s.base *= mix(0.35, 1.5, smoothstep(0.3, 0.72, ring)) * mix(0.72, 1.12, grain); s.coatRough = 0.2 + 0.24 * grain;
      n = normalize(n + float3(0, 0, (grain - 0.5) * 0.09 * st));
    } else if (pat == 5) { // snow: grains, and here and there one that catches the light
      float3 k = s.p * sc; float3 h = hash3(floor(k));
      n = normalize(n + st * (float3(noise(k), noise(k + 9.1), noise(k + 23.7)) - 0.5) + 0.22 * (h - 0.5));
      if (h.x > 0.985) { s.coat = 1; s.coatRough = 0.12; n = normalize(n + 1.1 * (hash3(floor(k) + 5.5) - 0.5)); }
    } else if (pat == 6) { // a wet or polished floor, not quite even
      float f = fbm(s.p * sc); s.coatRough = m.deep.y * (0.45 + 1.4 * f);
      float e = 0.1; float3 k = s.p * sc * 0.6; float f0 = noise(k);
      n = normalize(n - st * float3(noise(k + float3(e,0,0)) - f0, 0, noise(k + float3(0,0,e)) - f0) / e);
    } else if (pat == 7) { // bloom on a blueberry, dust on a raspberry
      float f = fbm(s.p * sc); s.base = mix(s.base, float3(0.30, 0.36, 0.52), st * smoothstep(0.35, 0.7, f)); s.coatRough = mix(0.18, 0.55, f);
    } else if (pat == 8) { // foil: the faintest crinkle, and fingerprints
      float3 k = s.p * sc; float e = 0.05, f = fbm(k); n = normalize(n - st * (float3(fbm(k + float3(e,0,0)), fbm(k + float3(0,e,0)), fbm(k + float3(0,0,e))) - f) / e);
      s.rough = m.how.x * (0.7 + 0.9 * noise(s.p * sc * 0.23));
    }
    if (dot(n, -rd) < 0.02) n = normalize(n - rd * (0.03 + dot(n, rd)));
    s.n = n; first = false;
    float3 wo = -rd;

    if (int(m.how.z) == 1 || int(m.how.z) == 2) { // clear glass
      float co = saturate(dot(n, wo)); float eta = int(m.how.z) == 2 ? 1.0 : (inside ? 1.5 : 1 / 1.5);
      float f; { float ei = inside && int(m.how.z) == 1 ? 1.5 : 1.0, et = inside && int(m.how.z) == 1 ? 1.0 : 1.5; float s2 = ei * ei / (et * et) * (1 - co * co);
        if (s2 >= 1) f = 1; else { float ct = sqrt(1 - s2); float rs = (ei * co - et * ct) / (ei * co + et * ct), rp = (et * co - ei * ct) / (et * co + ei * ct); f = 0.5 * (rs * rs + rp * rp); } }
      if (int(m.how.z) == 2) f = 2 * f / (1 + f);
      if (rnd(r) < f) { rd = reflect(rd, n); if (straight) solid = 1; straight = false; }
      else { if (int(m.how.z) == 1) { rd = refract(rd, n, eta); if (inside) thr *= pow(s.base, float3(hit.distance * max(sc, 0.001f))); } else thr *= s.base; }
      rd = normalize(rd); ro = s.p + rd * 2e-3; pdfWas = pdfWas < 0 ? -1 : -1; continue;
    }

    // Which layer answers this time.
    float fc = s.coat * mix(0.04f, 1.0f, pow(saturate(1 - dot(n, wo)), 5.0));
    float pc = s.coat > 0 ? clamp(fc, 0.22f, 0.9f) : 0; int lay = 1; float gain = 1;
    if (rnd(r) < pc) { lay = 0; gain = s.coat / pc; }
    else { gain = (1 - fc) / (1 - pc); if (s.metal < 0.5 && s.thru > 0) { if (rnd(r) < s.thru) lay = 2; } }

    if (lay == 1 && s.metal < 0.5 && s.deep > 0) { // light wanders about inside wax, cream and snow, and comes out elsewhere
      float3 p = s.p - s.ng * 2e-3, d = cosine(-n, r); bool out2 = false; thr *= gain; gain = 1;
      float3 alb = 1 - exp(-5.09406 * s.base + 2.61188 * s.base * s.base - 4.31805 * s.base * s.base * s.base);
      for (int k = 0; k < 40; k++) {
        float far = -log(max(1e-6, 1 - rnd(r))) * s.deep;
        ray ir(p, d, 1e-4, far); auto ih = hitter.intersect(ir, accel);
        if (ih.type != intersection_type::none) {
          uint3 it = tri[ih.primitive_id]; float2 ib = ih.triangle_barycentric_coord; float3 iw = float3(1 - ib.x - ib.y, ib.x, ib.y);
          float3 in = normalize(float3(nor[it.x]) * iw.x + float3(nor[it.y]) * iw.y + float3(nor[it.z]) * iw.z); if (dot(in, d) < 0) in = -in;
          s.p = p + d * ih.distance; s.n = normalize(in + 0.0001); s.ng = s.n; out2 = true; break;
        }
        p += d * far; thr *= alb; float z = rnd(r) * 2 - 1, ph = 6.2831853 * rnd(r), q2 = sqrt(max(0.0, 1 - z * z)); d = float3(q2 * cos(ph), q2 * sin(ph), z);
        float keep = max(thr.x, max(thr.y, thr.z)); if (k > 6) { if (rnd(r) > keep) break; thr /= max(keep, 1e-4); }
      }
      if (!out2) break;
      s.base = 1; s.metal = 0; wo = s.n;
    }

    // Straight to one lamp.
    if (u.count.x > 0) {
      float total = 0; for (uint i = 0; i < u.count.x; i++) total += weight(lights[i], s.p);
      float pick = rnd(r) * total; uint li = 0; float wl = 0;
      for (uint i = 0; i < u.count.x; i++) { wl = weight(lights[i], s.p); li = i; pick -= wl; if (pick <= 0) break; }
      constant Light& l = lights[li]; float3 wi; float dist;
      if (l.at.w > 0.5) { float3 to = l.at.xyz + l.u.xyz * (rnd(r) * 2 - 1) + l.v.xyz * (rnd(r) * 2 - 1) - s.p; dist = length(to); wi = to / dist; if (dot(cross(l.u.xyz, l.v.xyz), wi) > 0) dist = -1; }
      else {
        float3 to = l.at.xyz - s.p; float d2 = dot(to, to), k = saturate(l.u.w * l.u.w / d2); float cap = k < 1e-3 ? k * 0.5 : 1 - sqrt(max(0.0, 1 - k));
        float z = 1 - rnd(r) * cap, q2 = sqrt(max(0.0, 1 - z * z)), ph = 6.2831853 * rnd(r); float3 n2 = to / sqrt(d2), t2, b2; frame(n2, t2, b2);
        wi = normalize(t2 * (cos(ph) * q2) + b2 * (sin(ph) * q2) + n2 * z); dist = sqrt(d2) - l.u.w * 1.02;
      }
      if (dist > 0) {
        float bp; float3 f = layer(s, lay, wo, wi, bp);
        bool ok = lay == 2 ? dot(s.ng, wi) < 0 : dot(s.ng, wi) > 0;
        if (ok && any(f > 0)) {
          float lp = lightPdf(l, s.p, wi, dist) * wl / total; float3 see = 1;
          float3 so = s.p + s.ng * (lay == 2 ? -3e-3 : 3e-3); float left = dist - 6e-3;
          for (int k = 0; k < 5; k++) { // clear glass lets lamps through
            if (left <= 0) break;
            ray sr(so, wi, 0, left); auto sh = hitter.intersect(sr, accel);
            if (sh.type == intersection_type::none) break;
            constant Mat& sm = mats[which[sh.primitive_id]];
            if (int(sm.how.z) == 1 || int(sm.how.z) == 2) { see *= sm.base.rgb * 0.92; so += wi * (sh.distance + 2e-3); left -= sh.distance + 2e-3; }
            else { see = 0; break; }
          }
          float k = l.how.x > 0.5 ? lp * lp / (lp * lp + bp * bp) : 1;
          float3 add = thr * gain * f * see * l.e.rgb * k / max(lp, 1e-9);
          if (bounce > 0) add = min(add, u.shift.w);
          sum[uint(l.e.w)] += add;
        }
      }
    }

    float3 wi = drawLayer(s, lay, wo, r); float bp; float3 f = layer(s, lay, wo, wi, bp);
    if (bp <= 0 || !any(f > 0)) break;
    if (lay == 2 ? dot(s.ng, wi) >= 0 : dot(s.ng, wi) <= 0) break;
    thr *= gain * f / bp; pWas = s.p; pdfWas = bp;
    wide += lay == 0 ? s.coatRough : (s.metal > 0.5 ? s.rough : 1.0);
    ro = s.p + s.ng * (lay == 2 ? -2e-3 : 2e-3); rd = wi;
    if (bounce > 2) { float keep = min(0.96, max(thr.x, max(thr.y, thr.z))); if (rnd(r) > keep) break; thr /= keep; }
  }
  uint px4 = at * 5;
  for (int g = 0; g < 4; g++) { float3 v = sum[g]; if (any(isnan(v)) || any(isinf(v))) v = 0; out[px4 + g] += float4(v, 0); }
  out[px4 + 4] += float4(solid, 1 / max(depth, 1.0), 0, 1);
}

/// Quiets what grain is left: each pixel becomes the average of the ones around it whose surroundings look the same.
kernel void quiet(uint2 id [[thread_position_in_grid]], constant uint4& size [[buffer(0)]], device const float4* from [[buffer(1)]], device float4* to [[buffer(2)]], constant float& strength [[buffer(3)]]) {
  int2 p = int2(id.x, id.y + size.z), most = int2(size.xy) - 1; if (p.y > most.y) return;
  int g = int(size.w); auto at = [&](int2 q) { q = clamp(q, int2(0), most); return log2(1 + 16 * from[(q.y * int(size.x) + q.x) * 5 + g].rgb); };
  float3 sum = 0; float all = 0;
  for (int y = -6; y <= 6; y++) for (int x = -6; x <= 6; x++) {
    float d = 0; for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { float3 e = at(p + int2(x + i, y + j)) - at(p + int2(i, j)); d += dot(e, e); }
    float w = exp(-d / (25 * 3 * strength * strength)); sum += at(p + int2(x, y)) * w; all += w;
  }
  to[(p.y * int(size.x) + p.x) * 5 + g] = float4((exp2(sum / all) - 1) / 16, 0);
}
