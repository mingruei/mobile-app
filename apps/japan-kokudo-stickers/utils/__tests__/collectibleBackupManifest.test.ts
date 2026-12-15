import { strToU8 } from 'fflate';

import {
  COLLECTIBLE_BACKUP_MANIFEST_NAME,
  COLLECTIBLE_BACKUP_PROGRESS_NAME,
  COLLECTIBLE_BACKUP_VERSION,
} from '../../types/collectibleBackup';
import {
  buildManifestFromArchive,
  isZipArchive,
  parseCollectibleZipPath,
  parseManifestBytes,
  parseManifestEntry,
  resolveImportManifest,
  validateManifest,
} from '../collectibleBackupManifest';

describe('collectibleBackupManifest', () => {
  describe('parseManifestBytes', () => {
    it('parses valid JSON manifest bytes', () => {
      const raw = parseManifestBytes(
        strToU8(JSON.stringify({ version: COLLECTIBLE_BACKUP_VERSION, collectibles: [] })),
      );

      expect(raw).toEqual({ version: COLLECTIBLE_BACKUP_VERSION, collectibles: [] });
    });

    it('throws for invalid JSON', () => {
      expect(() => parseManifestBytes(strToU8('{not-json'))).toThrow(
        'collectible-backup-invalid-manifest',
      );
    });
  });

  describe('parseCollectibleZipPath', () => {
    it('parses archive entry paths', () => {
      expect(
        parseCollectibleZipPath('route-collectibles/12/kokudo-sticker/stamp.jpg'),
      ).toEqual({
        routeId: 12,
        kind: 'kokudo-sticker',
        filename: 'stamp.jpg',
      });
    });

    it('normalizes legacy kinds into kokudo-sticker', () => {
      expect(
        parseCollectibleZipPath('route-collectibles/3/other-road-sign/page-1.jpg'),
      ).toEqual({
        routeId: 3,
        kind: 'kokudo-sticker',
        filename: 'page-1.jpg',
      });
      expect(
        parseCollectibleZipPath('route-collectibles/5/hokkaido-kokudo-sticker/card.jpg'),
      ).toEqual({
        routeId: 5,
        kind: 'kokudo-sticker',
        filename: 'card.jpg',
      });
    });

    it('rejects invalid paths', () => {
      expect(parseCollectibleZipPath('manifest.json')).toBeNull();
      expect(parseCollectibleZipPath('route-collectibles/0/kokudo-sticker/a.jpg')).toBeNull();
    });
  });

  describe('parseManifestEntry', () => {
    it('parses zipPath-based entries and keeps archive path', () => {
      expect(
        parseManifestEntry({
          zipPath: 'route-collectibles/3/other-road-sign/page-1.jpg',
        }),
      ).toEqual({
        routeId: 3,
        kind: 'kokudo-sticker',
        filename: 'page-1.jpg',
        zipPath: 'route-collectibles/3/other-road-sign/page-1.jpg',
      });
    });

    it('parses explicit routeId/kind/filename entries', () => {
      expect(
        parseManifestEntry({
          routeId: 5,
          kind: 'hokkaido-kokudo-sticker',
          filename: 'card.jpg',
        }),
      ).toEqual({
        routeId: 5,
        kind: 'kokudo-sticker',
        filename: 'card.jpg',
        zipPath: 'route-collectibles/5/hokkaido-kokudo-sticker/card.jpg',
      });
    });
  });

  describe('validateManifest', () => {
    it('accepts a valid manifest', () => {
      const manifest = validateManifest({
        version: COLLECTIBLE_BACKUP_VERSION,
        exportedAt: 100,
        collectibles: [
          {
            routeId: 1,
            kind: 'kokudo-sticker',
            filename: 'a.jpg',
            mimeType: 'image/jpeg',
            createdAt: 1,
            zipPath: 'route-collectibles/1/kokudo-sticker/a.jpg',
          },
        ],
      });

      expect(manifest.collectibles).toHaveLength(1);
      expect(manifest.collectibles[0]?.routeId).toBe(1);
    });

    it('allows empty collectibles when requested', () => {
      expect(
        validateManifest(
          { version: COLLECTIBLE_BACKUP_VERSION, exportedAt: 1, collectibles: [] },
          { allowEmptyCollectibles: true },
        ).collectibles,
      ).toEqual([]);
    });
  });

  describe('buildManifestFromArchive / resolveImportManifest', () => {
    it('rebuilds a manifest from archive paths', () => {
      const rebuilt = buildManifestFromArchive({
        [COLLECTIBLE_BACKUP_MANIFEST_NAME]: strToU8('{}'),
        'route-collectibles/9/kokudo-sticker/shot.jpg': strToU8('img'),
      });

      expect(rebuilt?.collectibles).toEqual([
        expect.objectContaining({
          routeId: 9,
          kind: 'kokudo-sticker',
          filename: 'shot.jpg',
        }),
      ]);
    });

    it('resolves progress-only archives', () => {
      const manifest = resolveImportManifest(
        {
          [COLLECTIBLE_BACKUP_PROGRESS_NAME]: strToU8('{"1":{"kokudoSticker":true}}'),
        },
        { allowEmptyCollectibles: true },
      );

      expect(manifest.collectibles).toEqual([]);
    });
  });

  describe('isZipArchive', () => {
    it('detects zip signatures', () => {
      expect(isZipArchive(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
      expect(isZipArchive(new Uint8Array([0x00, 0x00, 0x00, 0x00]))).toBe(false);
    });
  });
});
