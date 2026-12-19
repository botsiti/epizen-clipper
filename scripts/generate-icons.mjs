import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

const SIZES = [16, 32, 48, 128];
const OUT_DIR = resolve(process.cwd(), "public/icons");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Signed distance to the Epizen sage open ensō arc (300° sweep starting at top clockwise
 * with rounded caps, matching botsiti/epiZen app-icon.svg).
 */
function sdEnsoArc(nx, ny, radius, halfStroke) {
  const distToOrigin = Math.hypot(nx, ny);
  // Angles in standard math radians: top = -PI/2; open gap sits in upper-left (-5*PI/6 .. -PI/2)
  const angle = Math.atan2(ny, nx);
  const gapStart = (-5 * Math.PI) / 6; // ~ -150 deg (10 o'clock)
  const gapEnd = -Math.PI / 2; // -90 deg (12 o'clock)

  if (angle > gapStart && angle < gapEnd) {
    const cap1 = Math.hypot(nx - Math.cos(gapStart) * radius, ny - Math.sin(gapStart) * radius);
    const cap2 = Math.hypot(nx - Math.cos(gapEnd) * radius, ny - Math.sin(gapEnd) * radius);
    return Math.min(cap1, cap2) - halfStroke;
  }
  return Math.abs(distToOrigin - radius) - halfStroke;
}

/**
 * Clean minimalist bookmark ribbon centered inside the ensō, slightly inset for optical balance.
 */
function insideBookmark(nx, ny) {
  const left = -0.115;
  const right = 0.115;
  const top = -0.165;
  const bottom = 0.21;
  const notchY = 0.11;
  if (nx < left || nx > right || ny < top || ny > bottom) return false;
  if (ny <= notchY) return true;
  // V-notch rising to (0, notchY)
  const t = Math.abs(nx) / right;
  const cutY = notchY + (bottom - notchY) * t;
  return ny <= cutY;
}

function blendOver(dst, sr, sg, sb, sa) {
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  dst[0] = (sr * sa + dst[0] * da * (1 - sa)) / outA;
  dst[1] = (sg * sa + dst[1] * da * (1 - sa)) / outA;
  dst[2] = (sb * sa + dst[2] * da * (1 - sa)) / outA;
  dst[3] = outA;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 32 ? 8 : 4;
  const invSamples = 1 / (samples * samples);
  const strokeBoost = size <= 16 ? 0.088 : size <= 32 ? 0.075 : 0.066;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let ar = 0;
      let ag = 0;
      let ab = 0;
      let aa = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const ux = (x + (sx + 0.5) / samples) / size;
          const uy = (y + (sy + 0.5) / samples) / size;
          const nx = (ux - 0.5) * 2;
          const ny = (uy - 0.5) * 2;

          const px = [0, 0, 0, 0];

          // Outer dark matte charcoal squircle (#1a1e22 -> #101214 vertical gradient)
          const boxDist = sdRoundedBox(nx, ny, 0.88, 0.88, 0.41);
          if (boxDist <= 0) {
            const gradT = Math.max(0, Math.min(1, uy));
            const bgR = 26 + (16 - 26) * gradT;
            const bgG = 30 + (18 - 30) * gradT;
            const bgB = 34 + (20 - 34) * gradT;
            blendOver(px, bgR, bgG, bgB, 1);

            // Subtle specular rim hairline along top and outer border
            if (boxDist > -0.045) {
              const rimAlpha = 0.14 * (1 - gradT * 0.72);
              blendOver(px, 255, 255, 255, rimAlpha);
            }

            // Sage ensō arc (#8fbcaa = 143, 188, 170)
            const arcDist = sdEnsoArc(nx, ny, 0.51, strokeBoost);
            if (arcDist <= 0) {
              blendOver(px, 143, 188, 170, 1);
            }

            // Warm ivory bookmark jewel (#e7e5e0 = 231, 229, 224)
            if (size <= 16) {
              // At 16px, crisp center dot stays razor-legible
              if (Math.hypot(nx, ny) <= 0.17) {
                blendOver(px, 231, 229, 224, 1);
              }
            } else if (insideBookmark(nx, ny)) {
              blendOver(px, 231, 229, 224, 1);
            } else {
              // Subtle optical smoothing near bookmark top corners
              const topEdge = sdSegment(nx, ny, -0.09, -0.14, 0.09, -0.14);
              if (topEdge <= 0.025) {
                blendOver(px, 231, 229, 224, 1);
              }
            }
          }

          ar += px[0] * px[3];
          ag += px[1] * px[3];
          ab += px[2] * px[3];
          aa += px[3];
        }
      }

      const outA = aa * invSamples;
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        rgba[idx] = Math.round(Math.min(255, (ar * invSamples) / outA));
        rgba[idx + 1] = Math.round(Math.min(255, (ag * invSamples) / outA));
        rgba[idx + 2] = Math.round(Math.min(255, (ab * invSamples) / outA));
        rgba[idx + 3] = Math.round(Math.min(255, outA * 255));
      }
    }
  }

  return encodePng(size, size, rgba);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const png = renderIcon(size);
  const filePath = resolve(OUT_DIR, `icon-${size}.png`);
  writeFileSync(filePath, png);
  console.log(`Generated ${filePath} (${png.length} B)`);
}
