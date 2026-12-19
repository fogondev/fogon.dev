import { describe, expect, it } from 'vitest';
import {
  assets,
  assetUrl,
  checksums,
  cliArchives,
  dmg,
  releaseDate,
  releaseUrl,
  stage,
  tag,
  version,
} from '../src/release';

const base = `https://github.com/fogondev/homebrew-tap/releases/download/${tag}`;

describe('release', () => {
  it('describes the alpha release', () => {
    expect(version).toBe('2026.12.0-alpha.1');
    expect(tag).toBe('v2026.12.0-alpha.1');
    expect(releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('has a version in the CalVer format and a stage matching its pre-release label', () => {
    expect(version).toMatch(/^\d{4}\.\d{1,2}\.\d+(-(alpha|beta|rc)\.\d+)?$/);
    expect(stage).toBe(version.match(/-(alpha|beta|rc)\./)?.[1]);
  });

  it('builds the release page and asset URLs from the tag and file names', () => {
    expect(releaseUrl()).toBe(`https://github.com/fogondev/homebrew-tap/releases/tag/${tag}`);
    expect(assetUrl('x.tar.gz')).toBe(`${base}/x.tar.gz`);
    expect(dmg.url).toBe(`${base}/Fogon-${version}-universal.dmg`);
    expect(checksums.url).toBe(`${base}/SHA256SUMS`);
  });

  it('has exactly 4 CLI archives covering both OSes and both CPUs', () => {
    expect(cliArchives.map((a) => a.file)).toEqual([
      `fogon-${version}-aarch64-apple-darwin.tar.gz`,
      `fogon-${version}-x86_64-apple-darwin.tar.gz`,
      `fogon-${version}-aarch64-unknown-linux-musl.tar.gz`,
      `fogon-${version}-x86_64-unknown-linux-musl.tar.gz`,
    ]);
    expect(new Set(cliArchives.map((a) => a.os))).toEqual(new Set(['macOS', 'Linux']));
    expect(new Set(cliArchives.map((a) => a.cpu))).toEqual(new Set(['arm64', 'x86_64']));
    for (const a of cliArchives) expect(a.url).toBe(`${base}/${a.file}`);
  });

  it('lists the dmg and SHA256SUMS among the assets', () => {
    expect(assets.map((a) => a.file)).toContain(`Fogon-${version}-universal.dmg`);
    expect(assets.map((a) => a.file)).toContain('SHA256SUMS');
    expect(assets).toHaveLength(6);
  });
});
