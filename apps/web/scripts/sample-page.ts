// Runs in the browser for make-sample.ts: draws a 4000 × 3000 stand-in for a phone photo, makes the
// Lok Sewa photo from it with the site's own compressImage, and cuts the same region from the
// original for the "Original" side of the home page's compare card.
import { compressImage } from "@tools/image/compress";
import { presets } from "@tools/presets";

const W = 4000;
const H = 3000;
/** Width of the original's preview; height follows the output's shape. */
const PREVIEW_W = 900;

/**
 * A plaster bust against a plain wall, ray-marched in WebGL: soft light from the upper left, a
 * soft shadow on the wall and a little sensor grain. A calm stand-in for a passport-style photo
 * with no real person in it.
 */
const FRAGMENT = `#version 300 es
precision highp float;
out vec4 color;
const vec3 L = normalize(vec3(-0.55, 0.6, 0.62));

float ellipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / k1;
}
float capsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float bust(vec3 p) {
  float head = ellipsoid(p - vec3(2000.0, 1780.0, 0.0), vec3(410.0, 530.0, 450.0));
  float neck = capsule(p, vec3(2000.0, 700.0, -40.0), vec3(2000.0, 1450.0, 0.0), 200.0);
  float body = ellipsoid(p - vec3(2000.0, 0.0, -80.0), vec3(1360.0, 720.0, 500.0));
  return smin(smin(head, neck, 50.0), body, 170.0);
}
vec3 normalAt(vec3 p) {
  vec2 e = vec2(1.5, 0.0);
  return normalize(vec3(
    bust(p + e.xyy) - bust(p - e.xyy),
    bust(p + e.yxy) - bust(p - e.yxy),
    bust(p + e.yyx) - bust(p - e.yyx)));
}
float softShadow(vec3 p) {
  float res = 1.0;
  float t = 8.0;
  for (int i = 0; i < 64; i++) {
    float h = bust(p + L * t);
    res = min(res, 6.0 * h / t);
    t += clamp(h, 6.0, 120.0);
    if (res < 0.001 || t > 4000.0) break;
  }
  return clamp(res, 0.0, 1.0);
}
float grain(vec2 q) {
  return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, gl_FragCoord.y);
  vec3 ro = vec3(px, 1200.0);
  float z = 1200.0;
  bool hit = false;
  for (int i = 0; i < 160; i++) {
    float d = bust(vec3(px, z));
    if (d < 0.5) { hit = true; break; }
    z -= max(d, 1.0);
    if (z < -700.0) break;
  }
  vec3 c;
  if (hit) {
    vec3 p = vec3(px, z);
    vec3 n = normalAt(p);
    float diff = max(dot(n, L), 0.0) * softShadow(p + n * 2.0);
    float wrap = 0.36 + 0.14 * n.y + 0.08 * max(-n.x, 0.0);
    c = vec3(0.84, 0.785, 0.715) * (wrap + 0.72 * diff);
  } else {
    vec3 p = vec3(px, -700.0);
    float t = px.x / 4000.0 * 0.6 + (1.0 - px.y / 3000.0) * 0.4;
    vec3 wall = mix(vec3(0.95, 0.937, 0.913), vec3(0.84, 0.816, 0.776), t);
    c = wall * (0.82 + 0.18 * softShadow(p));
  }
  c += grain(px) * 0.05;
  color = vec4(c, 1.0);
}`;

function drawPortrait(canvas: OffscreenCanvas) {
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
  if (!gl) throw new Error("sample: no WebGL2");
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const program = gl.createProgram()!;
  gl.attachShader(
    program,
    shader(
      gl.VERTEX_SHADER,
      `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`,
    ),
  );
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, W, H);
  // Drawn in bands, so a slow software renderer never hits the GPU watchdog.
  gl.enable(gl.SCISSOR_TEST);
  for (let y = 0; y < H; y += 250) {
    gl.scissor(0, y, W, 250);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function makeSample() {
  const preset = presets.find(
    (p) => p.id === "np-psc-lok-sewa-application-photo",
  );
  if (!preset?.rule.width || !preset.rule.height)
    throw new Error("sample: Lok Sewa photo preset missing");
  const canvas = new OffscreenCanvas(W, H);
  drawPortrait(canvas);
  const original = await canvas.convertToBlob({
    type: "image/jpeg",
    quality: 0.95,
  });

  const result = await compressImage(original, {
    maxBytes: preset.rule.maxBytes,
    ...(preset.rule.minBytes !== undefined && {
      minBytes: preset.rule.minBytes,
    }),
    width: preset.rule.width,
    height: preset.rule.height,
    fit: "cover",
  });

  // The same part of the original that the output shows, drawn from the decoded original.
  const { src } = result.region;
  const bitmap = await createImageBitmap(original);
  const pw = PREVIEW_W;
  const ph = Math.round((PREVIEW_W * result.height) / result.width);
  const preview = new OffscreenCanvas(pw, ph);
  const pctx = preview.getContext("2d")!;
  pctx.imageSmoothingQuality = "high";
  pctx.drawImage(
    bitmap,
    src.x * W,
    src.y * H,
    src.w * W,
    src.h * H,
    0,
    0,
    pw,
    ph,
  );
  const previewBlob = await preview.convertToBlob({
    type: "image/jpeg",
    quality: 0.9,
  });

  return {
    presetId: preset.id,
    original: { bytes: original.size, width: W, height: H },
    preview: { base64: await toBase64(previewBlob), width: pw, height: ph },
    ours: {
      base64: await toBase64(result.blob),
      bytes: result.bytes,
      width: result.width,
      height: result.height,
      fitsBytes: result.fitsBytes,
    },
  };
}

(globalThis as unknown as { makeSample: typeof makeSample }).makeSample =
  makeSample;
