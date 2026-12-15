/**
 * The cover as fine dots: an ordered 8x8 Bayer dither that fades out towards
 * the controls. A new cover dissolves in from the thumbnail, and a press on
 * play sends one ring through the dots.
 */
export const DITHER_FRAG_SHADER = /* glsl */ `precision mediump float;

uniform vec2 u_resolution;
uniform float u_cell;
uniform vec3 u_color;
uniform float u_bias;
uniform float u_dissolve;
uniform float u_hasOld;
uniform float u_hasNew;
uniform float u_aspectOld;
uniform float u_aspectNew;
uniform vec2 u_thumbCenter;
uniform float u_shockProgress;
uniform float u_shockActive;
uniform vec2 u_shockOrigin;
uniform float u_shockWidth;
uniform float u_shockMaxRadius;

uniform sampler2D u_texOld;
uniform sampler2D u_texNew;

// Pure GLSL ES 1.00 8x8 Bayer matrix (no bitwise XOR, works in WebGL1 and WebGL2).
float bayer2(vec2 p) {
  vec2 c = floor(mod(p, 2.0));
  return mod(c.x * 2.0 + c.y * 3.0, 4.0);
}

float bayer8(vec2 p) {
  float b0 = bayer2(p);
  float b1 = bayer2(floor(p * 0.5));
  float b2 = bayer2(floor(p * 0.25));
  return (b2 * 16.0 + b1 * 4.0 + b0 + 0.5) / 64.0;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float luminance(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  l = pow(max(l, 0.0), 0.9);
  return clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0);
}

// Cover-fit UV anchored so the figure sits behind the header.
vec2 coverUv(vec2 uv, vec2 res, float texAspect) {
  float cardAspect = res.x / max(res.y, 1.0);
  vec2 scaled = uv;
  if (cardAspect > texAspect) {
    float ratio = texAspect / cardAspect;
    scaled.y = uv.y * ratio;
  } else {
    float ratio = cardAspect / max(texAspect, 0.01);
    scaled.x = (uv.x - 0.5) * ratio + 0.5;
  }
  return clamp(scaled, 0.0, 1.0);
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  vec2 cellIdx = floor(frag / u_cell);
  vec2 cellCenter = (cellIdx + 0.5) * u_cell;
  vec2 uv = clamp(cellCenter / u_resolution, 0.0, 1.0);

  // Vertical alpha mask: 1.0 at 0%, 0.85 at 30%, 0.25 at 55%, 0.0 at 70%.
  float vMask = 1.0;
  if (uv.y > 0.55) {
    vMask = mix(0.25, 0.0, smoothstep(0.55, 0.70, uv.y));
  } else if (uv.y > 0.30) {
    vMask = mix(0.85, 0.25, smoothstep(0.30, 0.55, uv.y));
  } else {
    vMask = mix(1.0, 0.85, smoothstep(0.0, 0.30, uv.y));
  }
  if (vMask <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float bayer = bayer8(cellIdx);
  float noiseL = 0.22 + 0.28 * hash12(cellIdx);

  vec2 uvOld = coverUv(uv, u_resolution, u_aspectOld);
  vec2 uvNew = coverUv(uv, u_resolution, u_aspectNew);

  vec3 rgbOld = u_hasOld > 0.5 ? texture2D(u_texOld, uvOld).rgb : u_color;
  vec3 rgbNew = u_hasNew > 0.5 ? texture2D(u_texNew, uvNew).rgb : u_color;

  float lumOld = u_hasOld > 0.5 ? luminance(rgbOld) : noiseL;
  float lumNew = u_hasNew > 0.5 ? luminance(rgbNew) : noiseL;

  float radial = length(cellCenter - u_thumbCenter) / max(length(u_resolution), 1.0);
  float threshold = 0.7 * clamp(radial * 1.15, 0.0, 1.0) + 0.3 * bayer;
  float mixFactor = smoothstep(threshold - 0.08, threshold + 0.08, u_dissolve);
  float L = mix(lumOld, lumNew, mixFactor);
  vec3 artRgb = mix(rgbOld, rgbNew, mixFactor);

  // Boost color richness slightly so colorful album art reads vividly in fine dots.
  float artGray = dot(artRgb, vec3(0.299, 0.587, 0.114));
  vec3 dotColor = clamp(mix(vec3(artGray), artRgb, 1.28), 0.0, 1.0);
  if (u_hasNew < 0.5 && u_hasOld < 0.5) {
    dotColor = u_color;
  }

  float shockBias = 0.0;
  if (u_shockActive > 0.5) {
    float dist = length(cellCenter - u_shockOrigin);
    float ringPos = u_shockProgress * u_shockMaxRadius;
    float ringDist = abs(dist - ringPos);
    float ring = exp(-(ringDist * ringDist) / (2.0 * u_shockWidth * u_shockWidth * 0.25));
    shockBias = 0.5 * ring * (1.0 - u_shockProgress);
  }

  float totalBias = u_bias + shockBias;
  float eps = 0.08;
  float radius = 0.46 * u_cell * smoothstep(-eps, eps, L + totalBias - bayer);

  float d = length(frag - cellCenter);
  float aa = 0.65;
  float circle = 1.0 - smoothstep(radius - aa, radius + aa, d);

  float maxAlpha = (u_hasNew < 0.5 && u_hasOld < 0.5) ? 0.08 : 0.42;
  float alpha = circle * vMask * maxAlpha;

  gl_FragColor = vec4(dotColor * alpha, alpha);
}
`;

export const DITHER_VERT_SHADER = /* glsl */ `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;
