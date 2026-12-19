// The only place a release is described: the download page reads everything from here.
// Per release, change `version`, `stage` and `releaseDate`.
export const version = '2026.12.0-alpha.1';
export const stage = 'alpha';
export const tag = `v${version}`;
// ISO date. The maintainer updates it at publish time.
export const releaseDate = '2026-12-19';

const repo = 'https://github.com/fogondev/homebrew-tap';

export function releaseUrl(): string {
  return `${repo}/releases/tag/${tag}`;
}

export function assetUrl(file: string): string {
  return `${repo}/releases/download/${tag}/${file}`;
}

export interface Asset {
  file: string;
  url: string;
}

export interface CliArchive extends Asset {
  os: 'macOS' | 'Linux';
  cpu: 'arm64' | 'x86_64';
  label: string;
}

function asset(file: string): Asset {
  return { file, url: assetUrl(file) };
}

function cli(os: CliArchive['os'], cpu: CliArchive['cpu'], target: string, label: string): CliArchive {
  return { ...asset(`fogon-${version}-${target}.tar.gz`), os, cpu, label };
}

export const dmg = asset(`Fogon-${version}-universal.dmg`);
export const checksums = asset('SHA256SUMS');

export const cliArchives: CliArchive[] = [
  cli('macOS', 'arm64', 'aarch64-apple-darwin', 'macOS, Apple silicon'),
  cli('macOS', 'x86_64', 'x86_64-apple-darwin', 'macOS, Intel'),
  cli('Linux', 'arm64', 'aarch64-unknown-linux-musl', 'Linux, arm64'),
  cli('Linux', 'x86_64', 'x86_64-unknown-linux-musl', 'Linux, x86_64'),
];

export const assets: Asset[] = [dmg, ...cliArchives, checksums];
