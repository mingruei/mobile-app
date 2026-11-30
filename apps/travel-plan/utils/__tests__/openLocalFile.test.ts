import { isLikelyImageFile, mimeTypeFromFileName } from '../openLocalFile';

describe('openLocalFile helpers', () => {
  it('detects images from mime and file names', () => {
    expect(isLikelyImageFile({ mimeType: 'image/jpeg' })).toBe(true);
    expect(isLikelyImageFile({ mimeType: 'application/pdf' })).toBe(false);
    expect(isLikelyImageFile({ fileName: 'checklist-visa-x.png' })).toBe(true);
    expect(isLikelyImageFile({ uri: 'file:///docs/qr.HEIC' })).toBe(true);
    expect(isLikelyImageFile({ fileName: 'visa.pdf' })).toBe(false);
  });

  it('maps file names to mime types', () => {
    expect(mimeTypeFromFileName('a.JPG')).toBe('image/jpeg');
    expect(mimeTypeFromFileName('b.png')).toBe('image/png');
    expect(mimeTypeFromFileName('c.pdf')).toBe('application/pdf');
    expect(mimeTypeFromFileName('d.bin')).toBeNull();
  });
});
