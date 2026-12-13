import { useMemo } from "react";

// ISO/IEC 18004 Error Correction Level M parameters for Versions 1..15
// [totalCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
const QR_VERSION_M = [
  null,
  [26, 10, 1, 16, 0, 0],
  [44, 16, 1, 28, 0, 0],
  [70, 26, 1, 44, 0, 0],
  [100, 18, 2, 32, 0, 0],
  [134, 24, 2, 43, 0, 0],
  [172, 16, 4, 27, 0, 0],
  [196, 18, 4, 31, 0, 0],
  [242, 22, 2, 38, 2, 39],
  [292, 22, 3, 36, 2, 37],
  [346, 26, 4, 43, 1, 44],
  [404, 30, 1, 50, 4, 51],
  [466, 22, 6, 36, 2, 37],
  [532, 22, 8, 37, 1, 38],
  [581, 24, 4, 40, 5, 41],
  [655, 24, 5, 41, 5, 42],
];

const ALIGNMENT_POSITIONS = [
  null,
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncodeBlock(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data);
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return Array.from(res.slice(data.length));
}

function bchDigit(data) {
  let digit = 0;
  let d = data;
  while (d !== 0) {
    digit += 1;
    d >>>= 1;
  }
  return digit;
}

function getFormatBitsM(maskPattern) {
  // EC Level M = 0b00, combined with 3-bit maskPattern
  const data = (0 << 3) | maskPattern;
  let d = data << 10;
  const g15 = 0x537;
  while (bchDigit(d) - bchDigit(g15) >= 0) {
    d ^= g15 << (bchDigit(d) - bchDigit(g15));
  }
  return ((data << 10) | d) ^ 0x5412;
}

function getVersionBits(version) {
  let d = version << 12;
  const g18 = 0x1f25;
  while (bchDigit(d) - bchDigit(g18) >= 0) {
    d ^= g18 << (bchDigit(d) - bchDigit(g18));
  }
  return (version << 12) | d;
}

function maskBit(maskPattern, r, c) {
  switch (maskPattern) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function penaltyScore(grid) {
  const n = grid.length;
  let score = 0;

  // Rule 1: 5+ consecutive same-color modules in rows/cols
  for (let r = 0; r < n; r += 1) {
    let runColor = grid[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c += 1) {
      if (grid[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  for (let c = 0; c < n; c += 1) {
    let runColor = grid[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      if (grid[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 3: finder-like patterns
  const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c <= n - 11; c += 1) {
      let m1 = true;
      let m2 = true;
      for (let k = 0; k < 11; k += 1) {
        if (grid[r][c + k] !== p1[k]) m1 = false;
        if (grid[r][c + k] !== p2[k]) m2 = false;
      }
      if (m1 || m2) score += 40;
    }
  }
  for (let c = 0; c < n; c += 1) {
    for (let r = 0; r <= n - 11; r += 1) {
      let m1 = true;
      let m2 = true;
      for (let k = 0; k < 11; k += 1) {
        if (grid[r + k][c] !== p1[k]) m1 = false;
        if (grid[r + k][c] !== p2[k]) m2 = false;
      }
      if (m1 || m2) score += 40;
    }
  }

  // Rule 4: dark/light balance
  let dark = 0;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (grid[r][c] === 1) dark += 1;
    }
  }
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  let version = 0;
  let spec = null;

  for (let v = 1; v < QR_VERSION_M.length; v += 1) {
    const s = QR_VERSION_M[v];
    const dataCodewords = s[2] * s[3] + s[4] * s[5];
    const countBits = v <= 9 ? 8 : 16;
    const requiredBits = 4 + countBits + bytes.length * 8;
    if (requiredBits <= dataCodewords * 8) {
      version = v;
      spec = s;
      break;
    }
  }

  // Fallback: truncate cleanly if payload exceeds Version 15 capacity (412 bytes)
  const payloadBytes = spec ? bytes : bytes.slice(0, 412);
  if (!spec) {
    version = 15;
    spec = QR_VERSION_M[15];
  }

  const [, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] = spec;
  const totalDataCodewords = g1Blocks * g1Data + g2Blocks * g2Data;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(payloadBytes.length, version <= 9 ? 8 : 16);
  for (let i = 0; i < payloadBytes.length; i += 1) {
    pushBits(payloadBytes[i], 8);
  }

  const maxBits = totalDataCodewords * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    dataBytes.push(b);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < totalDataCodewords) {
    dataBytes.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1Blocks; i += 1) {
    const block = dataBytes.slice(offset, offset + g1Data);
    offset += g1Data;
    dataBlocks.push(block);
    ecBlocks.push(rsEncodeBlock(block, ecPerBlock));
  }
  for (let i = 0; i < g2Blocks; i += 1) {
    const block = dataBytes.slice(offset, offset + g2Data);
    offset += g2Data;
    dataBlocks.push(block);
    ecBlocks.push(rsEncodeBlock(block, ecPerBlock));
  }

  const interleaved = [];
  const maxDataLen = Math.max(g1Data, g2Data);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < dataBlocks.length; b += 1) {
      if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (let b = 0; b < ecBlocks.length; b += 1) {
      interleaved.push(ecBlocks[b][i]);
    }
  }

  const size = version * 4 + 17;
  const base = Array.from({ length: size }, () => new Array(size).fill(-1));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFunc = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      base[r][c] = val;
      isFunc[r][c] = true;
    }
  };

  const placeFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dark =
          dr >= 0 &&
          dr <= 6 &&
          dc >= 0 &&
          dc <= 6 &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark ? 1 : 0);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  const align = ALIGNMENT_POSITIONS[version] || [];
  for (let i = 0; i < align.length; i += 1) {
    for (let j = 0; j < align.length; j += 1) {
      const cr = align[i];
      const cc = align[j];
      if (isFunc[cr][cc]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setFunc(cr + dr, cc + dc, dark ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const val = i % 2 === 0 ? 1 : 0;
    if (!isFunc[6][i]) setFunc(6, i, val);
    if (!isFunc[i][6]) setFunc(i, 6, val);
  }

  // Dark module & reserved format info modules
  setFunc(size - 8, 8, 1);
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      isFunc[8][i] = true;
      isFunc[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    isFunc[8][size - 1 - i] = true;
    isFunc[size - 1 - i][8] = true;
  }

  // Reserved & filled version info for version >= 7
  if (version >= 7) {
    const verBits = getVersionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const bit = (verBits >>> i) & 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  // Place data & EC bits in zig-zag
  const bitStream = [];
  for (let i = 0; i < interleaved.length; i += 1) {
    for (let b = 7; b >= 0; b -= 1) {
      bitStream.push((interleaved[i] >>> b) & 1);
    }
  }

  let bitIdx = 0;
  let dir = -1;
  let col = size - 1;
  while (col > 0) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = dir === -1 ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (!isFunc[r][c]) {
          base[r][c] = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
          bitIdx += 1;
        }
      }
    }
    col -= 2;
    dir *= -1;
  }

  // Pick optimal mask pattern
  let bestGrid = null;
  let bestScore = Infinity;

  for (let m = 0; m < 8; m += 1) {
    const candidate = base.map((row) => row.slice());
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isFunc[r][c] && maskBit(m, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }

    const fmt = getFormatBitsM(m);
    for (let i = 0; i < 15; i += 1) {
      const bit = (fmt >>> i) & 1;
      if (i < 6) candidate[i][8] = bit;
      else if (i === 6) candidate[7][8] = bit;
      else if (i === 7) candidate[8][8] = bit;
      else if (i === 8) candidate[8][7] = bit;
      else candidate[8][14 - i] = bit;

      if (i < 8) candidate[8][size - 1 - i] = bit;
      else candidate[size - 15 + i][8] = bit;
    }

    const s = penaltyScore(candidate);
    if (s < bestScore) {
      bestScore = s;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

/**
 * Formats all booking pass details into concise structured text so scanning the
 * QR code on any mobile camera or scanner immediately reveals full pass info.
 */
function buildTokenQrPayload(token, customer = null) {
  if (!token) return "QueueLess Token Pass";
  const t = token;
  const raw = t.rawToken || {};
  const lines = [
    "QueueLess Digital Token Pass",
    `Token: ${t.tokenNumber || raw.token_number || "--"}`,
    t.id ? `Token ID: ${t.id}` : null,
    `Shop: ${t.shopName || raw.shop_name || "Store"}`,
    t.shopAddress || raw.shop_address || raw.address
      ? `Address: ${t.shopAddress || raw.shop_address || raw.address}`
      : null,
    `Service: ${t.service || raw.service_name || "General Service"}`,
    `Counter: ${t.counter || raw.counter_name || "Main Counter #01"}`,
    `Status: ${t.status || raw.status || "Waiting"}`,
    t.estWait && t.estWait !== "--"
      ? `Est. Wait: ${t.estWait}`
      : t.estWaitMins
      ? `Est. Wait: ~${t.estWaitMins} mins`
      : null,
    `Now Serving: ${t.currentServing || raw.current_serving || "--"}`,
    `People Ahead: ${t.peopleAhead ?? raw.people_ahead ?? 0}`,
    t.date ? `Date: ${t.date}` : null,
    t.bookedAt ? `Booked: ${t.bookedAt}` : null,
    customer?.name || customer?.fullname
      ? `Customer: ${customer.name || customer.fullname}`
      : null,
    customer?.phone ? `Phone: ${customer.phone}` : null,
    customer?.email ? `Email: ${customer.email}` : null,
  ].filter(Boolean);

  return lines.join("\n");
}

export function TokenQrCode({ token, customer = null, size = 156 }) {
  const payload = useMemo(() => buildTokenQrPayload(token, customer), [token, customer]);

  const { viewSize, pathData } = useMemo(() => {
    const matrix = encodeQrMatrix(payload);
    const n = matrix.length;
    const quiet = 2;
    const cmds = [];
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (matrix[r][c] === 1) {
          cmds.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
        }
      }
    }
    return {
      viewSize: n + quiet * 2,
      pathData: cmds.join(""),
    };
  }, [payload]);

  return (
    <svg
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      width={size}
      height={size}
      style={{ width: "100%", height: "100%", display: "block" }}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR code for token ${token?.tokenNumber || ""}`}
      data-qr-payload={payload}
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      <path d={pathData} fill="#0b192c" />
    </svg>
  );
}

export default TokenQrCode;
