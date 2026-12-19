/** Test helpers: build JPEG bytes with a minimal EXIF block (no real photos, no GPS). */

/** A valid 1x1 baseline JPEG. */
export const TINY_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

const ascii = (s: string) => Buffer.from(s + "\0", "latin1");

/** EXIF APP1 segment (marker + length + payload) holding Make, Model and DateTimeOriginal ("YYYY:MM:DD HH:MM:SS"). */
export function exifSegment(opts: { dateTimeOriginal: string; make?: string; model?: string }): Buffer {
  const make = ascii(opts.make ?? "TestCam");
  const model = ascii(opts.model ?? "Model 1");
  const date = ascii(opts.dateTimeOriginal);
  const ifd0Entries = 3;
  const ifd0Size = 2 + ifd0Entries * 12 + 4;
  const makeOff = 8 + ifd0Size;
  const modelOff = makeOff + make.length + (make.length % 2);
  const exifIfdOff = modelOff + model.length + (model.length % 2);
  const dateOff = exifIfdOff + 2 + 12 + 4;
  const tiff = Buffer.alloc(dateOff + date.length);
  tiff.write("II", 0, "latin1");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    tiff.writeUInt16LE(tag, at);
    tiff.writeUInt16LE(type, at + 2);
    tiff.writeUInt32LE(count, at + 4);
    tiff.writeUInt32LE(value, at + 8);
  };
  tiff.writeUInt16LE(ifd0Entries, 8);
  entry(10, 0x010f, 2, make.length, makeOff);
  entry(22, 0x0110, 2, model.length, modelOff);
  entry(34, 0x8769, 4, 1, exifIfdOff);
  make.copy(tiff, makeOff);
  model.copy(tiff, modelOff);
  tiff.writeUInt16LE(1, exifIfdOff);
  entry(exifIfdOff + 2, 0x9003, 2, date.length, dateOff);
  date.copy(tiff, dateOff);
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

/** Insert an EXIF block right after the JPEG's SOI marker. */
export function withExif(jpeg: Buffer, opts: Parameters<typeof exifSegment>[0]): Buffer {
  return Buffer.concat([jpeg.subarray(0, 2), exifSegment(opts), jpeg.subarray(2)]);
}
