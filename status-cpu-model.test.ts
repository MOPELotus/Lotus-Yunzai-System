import { expect, test } from "bun:test";
import { statusCpuModel } from "./status-cpu-model.ts";

test("CPU display removes redundant trademark, processor and frequency suffixes", () => {
  expect(statusCpuModel("Intel(R) Xeon(R) CPU E5-2670 v2 CPU @ 2.50GHz extra")).toBe("Intel Xeon CPU E5-2670 v2");
  expect(statusCpuModel("AMD EPYC 7K62 48-Core Processor")).toBe("AMD EPYC 7K62");
  expect(statusCpuModel("AMD Ryzen(TM) 7 Processor")).toBe("AMD Ryzen 7");
  expect(statusCpuModel("Apple M4")).toBe("Apple M4");
  expect(statusCpuModel("" )).toBe("");
  expect(statusCpuModel("  Intel  Core(TM) Ultra 9  ")).toBe("Intel Core Ultra 9");
});
