import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { formatBytes, formatBytesOf } from "./formatBytes";

const runtime = vi.hoisted(() => ({ formattingLocale: "en" as string | undefined }));
vi.mock("../i18n/runtime", () => ({ getFormattingLocale: () => runtime.formattingLocale }));

afterEach(() => {
  runtime.formattingLocale = "en";
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [1_536, "1.50 KB"],
    [1_048_576, "1.00 MB"],
  ])("formats %d bytes as %s", (value, label) => {
    expect(formatBytes(value)).toBe(label);
  });

  it("uses locale digits below one kilobyte", () => {
    runtime.formattingLocale = "ar-EG";
    expect(formatBytes(512)).toBe("٥١٢ B");
  });
});

describe("formatBytesOf", () => {
  const GB = 1_024 ** 3;
  it.each([
    [10.5 * GB, 16 * GB, "10.5/16 GB"],
    [380 * GB, 460 * GB, "380/460 GB"],
    [0.4 * GB, 15.4 * GB, "0.4/15.4 GB"],
    [512 * GB, 1_843 * GB, "0.5/1.8 TB"],
  ])("formats %d of %d bytes as %s", (part, whole, label) => {
    expect(formatBytesOf(part, whole)).toBe(label);
  });
});
