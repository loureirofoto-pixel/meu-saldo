import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const px = row + 1 + x * 4;
      const nx = (x / size) * 2 - 1;
      const ny = (y / size) * 2 - 1;
      const inside = nx * nx + ny * ny < 0.72;
      const coin = (nx + 0.05) ** 2 + (ny - 0.02) ** 2 < 0.22;
      raw[px] = coin ? 255 : inside ? 12 : 243;
      raw[px + 1] = coin ? 255 : inside ? 143 : 246;
      raw[px + 2] = coin ? 255 : inside ? 98 : 244;
      raw[px + 3] = inside || coin ? 255 : 0;
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return crc ^ -1;
}

const icons = new URL("../icons/", import.meta.url);
mkdirSync(icons, { recursive: true });
writeFileSync(new URL("icon-192.png", icons), png(192));
writeFileSync(new URL("icon-512.png", icons), png(512));
