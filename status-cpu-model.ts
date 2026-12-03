export function statusCpuModel(value: string) {
  return value.replace(/\(R\)|\(TM\)/giu, "")
    .replace(/\s+CPU\s+@\s+[\d.]+\s*GHz.*$/iu, "")
    .replace(/\s+\d+-Core\s+Processor$/iu, "")
    .replace(/\s+Processor$/iu, "")
    .replace(/\s+/gu, " ").trim();
}
