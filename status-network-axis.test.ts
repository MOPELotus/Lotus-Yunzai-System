import { expect, test } from "bun:test";
import { statusNetworkAxis } from "./status-network-axis.ts";

test("network axis shares a peak-selected unit across upload and download", () => {
  const format = statusNetworkAxis([0, 1024 ** 3 * 2, 1024 ** 2]);
  expect(format(1024 ** 3 * 2)).toBe("2.0 GiB/s");
  expect(format(1024 ** 3)).toBe("1.0 GiB/s");
  expect(format(0)).toBe("0.0 GiB/s");
  expect(statusNetworkAxis([1023])(1023)).toBe("1023 B/s");
  expect(statusNetworkAxis([1024])(1024)).toBe("1.0 KiB/s");
  expect(statusNetworkAxis([1024 ** 2])(1024 ** 2)).toBe("1.0 MiB/s");
});

test("invalid samples cannot poison scaling and empty histories remain finite", () => {
  const format = statusNetworkAxis([Infinity, NaN, -1, 256]);
  expect(format(256)).toBe("256 B/s");
  expect(format(NaN)).toBe("");
  expect(format(-1)).toBe("");
  expect(statusNetworkAxis([])(0)).toBe("0 B/s");
});
