import { createHash } from 'node:crypto';
import { devices } from './data';

// Preview fixtures only. There are deliberately no URLs or OTA requests here.
// These are hashes of the demo labels, never checksums for real Android images.
function sample(key: string, filename: string, size: string) {
  const hash = (type: 'sha256' | 'md5') =>
    createHash(type).update(`synkaeon-preview:${key}:${filename}`).digest('hex');
  return { filename, size, sha256: hash('sha256'), md5: hash('md5') };
}
export type DemoFile = ReturnType<typeof sample>;

const versions = [
  { version: '1.0', stamp: '20261228', date: 'Dec 28, 2026', notes: [
    'Added compact Quick Settings tiles to Synk Lab.',
    'Updated the lock screen clock and weather layout.',
    'Improved contrast for light themes.',
  ] },
  { version: '0.9', stamp: '20261212', date: 'Dec 12, 2026', notes: [
    'Added accent color presets.', 'Refined the volume panel layout.',
  ] },
  { version: '0.8', stamp: '20261124', date: 'Nov 24, 2026', notes: [
    'Introduced the first Synk Lab clock styles.',
  ] },
];

const profiles = {
  marble: { sizes: ['3.16', '3.12', '3.09'], images: ['recovery', 'vendor_boot', 'dtbo'] },
  raphael: { sizes: ['2.86', '2.83', '2.79'], images: ['recovery'] },
  venus: { sizes: ['3.22', '3.19', '3.11'], images: ['boot', 'vendor_boot', 'dtbo'] },
} as const;
const imageSize = { recovery: '96 MiB', vendor_boot: '64 MiB', boot: '96 MiB', dtbo: '24 MiB' };

export const catalogue = devices.map(device => {
  const profile = profiles[device.code];
  const builds = versions.map(({stamp, ...release}, i) => ({
    ...release,
    ...sample(device.code, `Synkaeon-17.0-${stamp}-${device.code}-${release.version}-Demo.zip`, profile.sizes[i] + ' GiB'),
  }));
  const recovery = profile.images.map(image =>
    sample(device.code, image + '.img', imageSize[image]));
  return { ...device, builds, recovery };
});
