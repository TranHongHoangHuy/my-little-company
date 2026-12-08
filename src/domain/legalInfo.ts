import pkg from '../../package.json';

export const APP_VERSION: string = pkg.version;

export interface OpenSourceLicenseEntry {
  name: string;
  version: string;
  license: string;
  author: string;
}

export const OPEN_SOURCE_LICENSES: OpenSourceLicenseEntry[] = [
  {
    name: 'React & React DOM',
    version: '18.x',
    license: 'MIT',
    author: 'Meta Platforms, Inc.',
  },
  {
    name: 'Three.js',
    version: '0.170.x',
    license: 'MIT',
    author: 'mrdoob & Three.js Authors',
  },
  {
    name: '@react-three/fiber',
    version: '8.x',
    license: 'MIT',
    author: 'Poimandres',
  },
  {
    name: 'Zustand',
    version: '5.x',
    license: 'MIT',
    author: 'Paul Henschel & Poimandres',
  },
  {
    name: 'Tailwind CSS',
    version: '3.x',
    license: 'MIT',
    author: 'Tailwind Labs, Inc.',
  },
  {
    name: 'Lucide Icons',
    version: '0.460.x',
    license: 'ISC',
    author: 'Lucide Contributors',
  },
  {
    name: 'Capacitor Core & Plugins (@capacitor/app, filesystem, share)',
    version: '7.x',
    license: 'MIT',
    author: 'Ionic / Outsystems',
  },
  {
    name: '@capacitor-community/sqlite',
    version: '7.x',
    license: 'MIT',
    author: 'Capacitor Community (JeepQ)',
  },
  {
    name: 'SQLCipher for Android',
    version: '4.x Community',
    license: 'BSD-3-Clause',
    author: 'Zetetic LLC',
  },
  {
    name: 'sql.js',
    version: '1.11.x',
    license: 'MIT',
    author: 'Ophir Lojkine & sql.js Contributors',
  },
  {
    name: 'Be Vietnam Pro (@fontsource/be-vietnam-pro)',
    version: '5.1.x',
    license: 'SIL OFL 1.1',
    author: 'Gabriel Lam & Fontsource',
  },
];
