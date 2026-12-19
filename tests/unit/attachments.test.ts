import { describe, expect, it } from "vitest";
import { cleanFilename, MAX_FILE_BYTES, MAX_FILES_PER_POST, safeKeyName, validateCount, validateFile } from "@/lib/attachments";

const f = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("attachment validation", () => {
  it("caps files per post at 10", () => {
    expect(validateCount(0, MAX_FILES_PER_POST)).toBeNull();
    expect(validateCount(9, 1)).toBeNull();
    expect(validateCount(10, 1)).toMatch(/at most 10/);
    expect(validateCount(0, 11)).toMatch(/at most 10/);
  });
  it("caps file size at 25 MB and rejects empty files", () => {
    expect(validateFile(f("a.pdf", "application/pdf", MAX_FILE_BYTES))).toBeNull();
    expect(validateFile(f("a.pdf", "application/pdf", MAX_FILE_BYTES + 1))).toMatch(/larger than/);
    expect(validateFile(f("a.pdf", "application/pdf", 0))).toMatch(/empty/);
  });
  it("allows images, documents and zips", () => {
    for (const [n, t] of [
      ["p.jpg", "image/jpeg"], ["p.PNG", "image/png"], ["p.gif", "image/gif"], ["p.webp", "image/webp"],
      ["p.heic", "image/heic"], ["p.heic", ""], ["d.pdf", "application/pdf"], ["n.txt", "text/plain"],
      ["t.csv", "application/vnd.ms-excel"], ["w.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
      ["s.xls", "application/vnd.ms-excel"], ["z.zip", "application/x-zip-compressed"],
    ]) expect(validateFile(f(n, t)), n).toBeNull();
  });
  it("rejects html, svg, scripts, executables and mismatched mime", () => {
    for (const [n, t] of [
      ["x.html", "text/html"], ["x.svg", "image/svg+xml"], ["x.js", "text/javascript"], ["x.exe", "application/x-msdownload"],
      ["x.sh", "text/x-sh"], ["noext", "text/plain"], ["x.pdf", "text/html"], ["x.png.html", "image/png"], ["x.jpg", "application/pdf"],
    ]) expect(validateFile(f(n, t)), n).not.toBeNull();
  });
  it("sanitizes names", () => {
    expect(cleanFilename("../../etc/pass\"wd.txt")).toBe("passwd.txt");
    expect(safeKeyName("My Résumé (final).PDF")).toBe("My-Resume-final.pdf");
    expect(safeKeyName("###.txt")).toBe("file.txt");
  });
});
