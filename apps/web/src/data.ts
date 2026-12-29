import { argbFromHex, hexFromArgb, TonalPalette } from '@material/material-color-utilities';

// Generate the site and preview colors together, without shipping the color library.
const seeds = [
  { name: 'Violet', seed: '#9d89ff', rotation: 0 },
  { name: 'Sky', seed: '#79bfff', rotation: -49 },
  { name: 'Mint', seed: '#81d9bd', rotation: -108 },
  { name: 'Peach', seed: '#ffab78', rotation: 131 },
  { name: 'Rose', seed: '#ff97b5', rotation: 71 },
];

export const palettes = seeds.map(({ name, seed, rotation }) => {
  const palette = TonalPalette.fromInt(argbFromHex(seed));
  const tone = (level: number) => hexFromArgb(palette.tone(level));
  return {
    name,
    swatch: tone(80),
    rules: `html[data-color="${name}"]{
      --key:${tone(76)}; --bright:${tone(80)}; --pale:${tone(89)};
      --deep:${tone(35)}; --ink:${tone(10)}; --tint:${rotation}deg;
    }`,
  };
});

export const github = 'https://github.com/Synkaeon';
export const community = [
  { name: 'Telegram', href: 'https://t.me/SynkaeonChat' },
  { name: 'Discord', href: 'https://discord.gg/kRJuWw3cHW' },
  { name: 'X / Twitter', href: 'https://x.com/synkaeon' },
];
export const devices = [
  { name: 'POCO F5', alias: 'Redmi Note 12 Turbo', code: 'marble' },
  { name: 'Redmi K20 Pro', alias: 'Mi 9T Pro', code: 'raphael' },
  { name: 'Mi 11', alias: '', code: 'venus' },
] as const;
