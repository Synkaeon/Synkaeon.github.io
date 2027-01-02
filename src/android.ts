// The OTA version field describes Synkaeon. The Android release precedes the build date.
export function androidVersion(filename: string): string | undefined {
  const version = /^Synkaeon-(\d+(?:\.\d+)*)-\d{8}-/i.exec(filename)?.[1];
  return version?.replace(/(?:\.0)+$/, '');
}
