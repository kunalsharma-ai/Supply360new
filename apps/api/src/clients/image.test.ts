import { describe, expect, it } from 'vitest';
import { imageType, MAX_LOGO_BYTES } from './image.js';

const pad = Buffer.alloc(32);
const svg = (body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`);

describe('imageType', () => {
  it('knows a picture by its bytes', () => {
    expect(imageType(Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), pad]))).toBe('image/png');
    expect(imageType(Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), pad]))).toBe('image/jpeg');
    expect(imageType(Buffer.concat([Buffer.from('RIFF1234WEBP'), pad]))).toBe('image/webp');
    expect(imageType(svg('<path d="M0 0h9"/>'))).toBe('image/svg+xml');
  });
  it('refuses active SVG, other files and pictures that are too big', () => {
    expect(imageType(svg('<script>1</script>'))).toBeNull();
    expect(imageType(svg('<path onload="x()"/>'))).toBeNull();
    expect(imageType(Buffer.from('<html><body>hello there</body></html>'))).toBeNull();
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(MAX_LOGO_BYTES)]);
    expect(imageType(png)).toBeNull();
  });
});
