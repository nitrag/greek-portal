import exifr from "exifr";
import { describe, expect, it } from "vitest";
import { normalizeLocalDateTime, parseDateFromFilename, partsToLocal } from "@/lib/photo-date";
import { galleryHref, originalMime, parseFilters, validateOriginal } from "@/lib/photos";
import { normalizeTagList, normalizeTagName, tagSlug } from "@/lib/tags";
import { TINY_JPEG, withExif } from "../fixtures/exif-jpeg";

const local = (name: string) => {
  const p = parseDateFromFilename(name);
  return p ? partsToLocal(p) : null;
};

describe("filename date parser", () => {
  it("reads phone and camera names with a time", () => {
    expect(local("IMG_20190412_153007.jpg")).toBe("2019-04-12T15:30");
    expect(local("PXL_20230101_123456789.jpg")).toBe("2023-01-01T12:34");
    expect(local("IMG-20190412-WA0001.jpg")).toBe("2019-04-12T12:00");
    expect(local("20181231_235959.heic")).toBe("2018-12-31T23:59");
  });
  it("reads dashed, screenshot and WhatsApp names", () => {
    expect(local("2019-04-12 15.30.00.jpg")).toBe("2019-04-12T15:30");
    expect(local("Screenshot 2020-05-03 at 4.15.22 PM.png")).toBe("2020-05-03T16:15");
    expect(local("Screenshot 2020-05-03 at 12.05.00 AM.png")).toBe("2020-05-03T00:05");
    expect(local("WhatsApp Image 2021-03-05 at 10.22.11.jpeg")).toBe("2021-03-05T10:22");
    expect(local("Spring formal 2017_04_08.jpg")).toBe("2017-04-08T12:00");
  });
  it("gives a date-only name noon", () => {
    expect(local("2019-04-12 reunion.jpg")).toBe("2019-04-12T12:00");
  });
  it("returns null when there is no plausible date", () => {
    expect(parseDateFromFilename("DSC_0042.jpg")).toBeNull();
    expect(parseDateFromFilename("members.png")).toBeNull();
    expect(parseDateFromFilename("IMG_20191345_101010.jpg")).toBeNull(); // month 13
    expect(parseDateFromFilename("IMG_20190230_101010.jpg")).toBeNull(); // Feb 30
    expect(parseDateFromFilename("photo-1234567890123.jpg")).toBeNull(); // epoch-ish id, not a date
    expect(parseDateFromFilename("scan_18991231.jpg")).toBeNull(); // before 1990
  });
});

describe("wall-clock date strings", () => {
  it("validates and normalises", () => {
    expect(normalizeLocalDateTime("2019-04-12T15:30")).toBe("2019-04-12T15:30:00");
    expect(normalizeLocalDateTime("2019-02-30T10:00")).toBeNull();
    expect(normalizeLocalDateTime("nope")).toBeNull();
  });
});

describe("tag normalisation", () => {
  it("trims, collapses whitespace, strips # and caps length", () => {
    expect(normalizeTagName("  Spring   Formal ")).toBe("Spring Formal");
    expect(normalizeTagName("#Rush")).toBe("Rush");
    expect(normalizeTagName("   ")).toBeNull();
    expect(normalizeTagName("x".repeat(80))).toHaveLength(30);
  });
  it("drops commas (they separate tags in the gallery URL)", () => {
    expect(normalizeTagName("Homecoming, 2025")).toBe("Homecoming 2025");
    expect(normalizeTagName(",")).toBeNull();
  });
  it("is case-insensitive unique and keeps the first spelling", () => {
    expect(normalizeTagList(["Event", "event", " EVENT ", "Game Day", "game day"])).toEqual(["Event", "Game Day"]);
    expect(tagSlug("Game Day")).toBe("game day");
  });
  it("caps tags per photo", () => {
    expect(normalizeTagList(Array.from({ length: 30 }, (_, i) => `t${i}`))).toHaveLength(10);
  });
});

describe("photo files and urls", () => {
  it("accepts jpeg/png/webp/heic only, by extension and declared type", () => {
    expect(validateOriginal({ name: "a.jpg", size: 10, type: "image/jpeg" })).toBeNull();
    expect(validateOriginal({ name: "a.HEIC", size: 10, type: "" })).toBeNull();
    expect(originalMime({ name: "a.heif", size: 1, type: "image/heic" })).toBe("image/heif");
    expect(validateOriginal({ name: "a.gif", size: 10, type: "image/gif" })).toMatch(/only JPEG/);
    expect(validateOriginal({ name: "a.jpg", size: 10, type: "text/html" })).toMatch(/only JPEG/);
    expect(validateOriginal({ name: "a.jpg", size: 51 * 1024 * 1024, type: "image/jpeg" })).toMatch(/larger than 50 MB/);
  });
  it("round-trips filters through the url", () => {
    const f = parseFilters({ tags: "Event, formal", year: "2019", by: "11111111-1111-1111-1111-111111111111", sort: "oldest" });
    expect(f).toEqual({ tags: ["event", "formal"], year: 2019, by: "11111111-1111-1111-1111-111111111111", sort: "oldest" });
    expect(galleryHref(f)).toBe("/gallery?tags=event%2Cformal&year=2019&by=11111111-1111-1111-1111-111111111111&sort=oldest");
    expect(galleryHref(parseFilters({ year: "abc", by: "x" }))).toBe("/gallery");
  });
});

describe("exif fixture", () => {
  it("is readable by exifr (date, make, model; no GPS)", async () => {
    const buf = withExif(TINY_JPEG, { dateTimeOriginal: "2019:04:12 15:30:07", make: "Canon", model: "EOS 5D" });
    const t = await exifr.parse(buf, { pick: ["DateTimeOriginal", "Make", "Model"], gps: false });
    expect(t.Make).toBe("Canon");
    expect(t.Model).toBe("EOS 5D");
    const d = t.DateTimeOriginal as Date;
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2019, 4, 12, 15, 30]);
  });
});
