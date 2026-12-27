const QR_BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5];
const QR_CHECK_BYTES = [10, 16, 26, 18, 24, 16, 18, 22, 22];
const QR_TOTAL_BYTES = [26, 44, 70, 100, 134, 172, 196, 242, 292];
const QR_ALIGNMENT = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const QR_MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

function qrMultiply(a, b) {
  let result = 0;
  for (let i = 7; i >= 0; i -= 1) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((b >>> i) & 1) * a;
  }
  return result;
}

function qrCheckBytes(data, length) {
  const divisor = new Array(length).fill(0);
  divisor[length - 1] = 1;
  let root = 1;
  for (let i = 0; i < length; i += 1) {
    for (let j = 0; j < length; j += 1) {
      divisor[j] = qrMultiply(divisor[j], root) ^ (divisor[j + 1] ?? 0);
    }
    root = qrMultiply(root, 2);
  }
  const rest = new Array(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift();
    rest.push(0);
    divisor.forEach((value, i) => { rest[i] ^= qrMultiply(value, factor); });
  }
  return rest;
}

function qrBytes(text) {
  const content = [...new TextEncoder().encode(text)];
  const capacity = QR_TOTAL_BYTES.map((total, i) => total - QR_BLOCKS[i] * QR_CHECK_BYTES[i]);
  const index = capacity.findIndex((bytes) => content.length + 2 <= bytes);
  if (index === -1) throw new Error('The link is too long for a QR code.');

  const nibbles = [4, content.length >> 4, content.length & 15];
  for (const byte of content) nibbles.push(byte >> 4, byte & 15);
  nibbles.push(0);
  const data = [];
  for (let i = 0; i < nibbles.length; i += 2) data.push((nibbles[i] << 4) | nibbles[i + 1]);
  for (let pad = 0xec; data.length < capacity[index]; pad ^= 0xec ^ 0x11) data.push(pad);

  const blockCount = QR_BLOCKS[index];
  const shortLength = Math.floor(data.length / blockCount);
  const longBlocks = data.length % blockCount;
  const blocks = [];
  for (let i = 0, start = 0; i < blockCount; i += 1) {
    const length = shortLength + (i >= blockCount - longBlocks ? 1 : 0);
    blocks.push(data.slice(start, start + length));
    start += length;
  }
  const checks = blocks.map((block) => qrCheckBytes(block, QR_CHECK_BYTES[index]));
  const interleave = (lists) => Array.from({ length: Math.max(...lists.map((list) => list.length)) },
    (_, i) => lists.map((list) => list[i])).flat().filter((byte) => byte !== undefined);
  return { version: index + 1, bytes: [...interleave(blocks), ...interleave(checks)] };
}

function qrPenalty(grid) {
  const size = grid.length;
  let penalty = 0;
  let dark = 0;
  for (const lines of [grid, grid.map((_, i) => grid.map((row) => row[i]))]) {
    for (const line of lines) {
      const text = line.map(Number).join('');
      for (const [run] of text.matchAll(/0{5,}|1{5,}/g)) penalty += run.length - 2;
      for (const _ of text.matchAll(/(?=00001011101|10111010000)/g)) penalty += 40;
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      dark += grid[y][x];
      if (x && y && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1]
        && grid[y][x] === grid[y - 1][x - 1]) penalty += 3;
    }
  }
  return penalty + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
}

function qrGrid(version) {
  const size = version * 4 + 17;
  const makeRows = (value) => Array.from({ length: size }, () => new Array(size).fill(value));
  return { version, size, dark: makeRows(0), fixed: makeRows(false) };
}

function qrSet(grid, x, y, isDark) {
  if (x < 0 || y < 0 || x >= grid.size || y >= grid.size) return;
  grid.dark[y][x] = Number(isDark);
  grid.fixed[y][x] = true;
}

function qrDrawRings(grid, centreX, centreY, radius, lightRings) {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      qrSet(grid, centreX + dx, centreY + dy, !lightRings.includes(ring));
    }
  }
}

function qrDrawTiming(grid) {
  for (let i = 0; i < grid.size; i += 1) {
    qrSet(grid, 6, i, i % 2 === 0);
    qrSet(grid, i, 6, i % 2 === 0);
  }
}

function qrDrawCorners(grid) {
  const far = grid.size - 4;
  for (const [x, y] of [[3, 3], [far, 3], [3, far]]) qrDrawRings(grid, x, y, 4, [2, 4]);
}

function qrDrawAlignment(grid) {
  const centres = QR_ALIGNMENT[grid.version - 1];
  const last = centres.at(-1);
  const isCorner = (x, y) => (x === 6 && y === 6) || (x === 6 && y === last) || (x === last && y === 6);
  for (const x of centres) {
    for (const y of centres) {
      if (!isCorner(x, y)) qrDrawRings(grid, x, y, 2, [1]);
    }
  }
}

function qrWithCheckBits(value, length, divisor) {
  let rest = value;
  for (let i = 0; i < length; i += 1) rest = (rest << 1) ^ ((rest >>> (length - 1)) * divisor);
  return (value << length) | rest;
}

function qrDrawVersion(grid) {
  if (grid.version < 7) return;
  const bits = qrWithCheckBits(grid.version, 12, 0x1f25);
  for (let i = 0; i < 18; i += 1) {
    const far = grid.size - 11 + (i % 3);
    const near = Math.floor(i / 3);
    qrSet(grid, far, near, (bits >>> i) & 1);
    qrSet(grid, near, far, (bits >>> i) & 1);
  }
}

function qrDrawFormat(grid, mask) {
  const { size } = grid;
  const bits = qrWithCheckBits(mask, 10, 0x537) ^ 0x5412;
  for (let i = 0; i < 15; i += 1) {
    const bit = (bits >>> i) & 1;
    if (i < 6) qrSet(grid, 8, i, bit);
    else if (i < 8) qrSet(grid, 8, i + 1, bit);
    else if (i === 8) qrSet(grid, 7, 8, bit);
    else qrSet(grid, 14 - i, 8, bit);
    if (i < 8) qrSet(grid, size - 1 - i, 8, bit);
    else qrSet(grid, 8, size - 15 + i, bit);
  }
  qrSet(grid, 8, size - 8, true);
}

function qrDrawData({ size, dark, fixed }, bytes) {
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const isUpward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step += 1) {
      const y = isUpward ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (fixed[y][x]) continue;
        dark[y][x] = ((bytes[index >>> 3] ?? 0) >>> (7 - (index & 7))) & 1;
        index += 1;
      }
    }
  }
}

function qrBestMask(grid) {
  let best = null;
  QR_MASKS.forEach((mask, number) => {
    qrDrawFormat(grid, number);
    const masked = grid.dark.map((row, y) =>
      row.map((bit, x) => (grid.fixed[y][x] ? bit : bit ^ mask(x, y))));
    const penalty = qrPenalty(masked);
    if (!best || penalty < best.penalty) best = { penalty, masked };
  });
  return best.masked;
}

function qrCode(text) {
  const { version, bytes } = qrBytes(text);
  const grid = qrGrid(version);
  qrDrawTiming(grid);
  qrDrawCorners(grid);
  qrDrawAlignment(grid);
  qrDrawVersion(grid);
  qrDrawFormat(grid, 0);
  qrDrawData(grid, bytes);
  return qrBestMask(grid);
}
