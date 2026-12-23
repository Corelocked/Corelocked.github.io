// Small WebP copies of the raster images drawn into the world's picture frames (createVoxelWorld framedImage).
// The originals stay in src/assets/images for "View full image" links and SEO; these copies are only sized for the
// 768-px frame canvas (image area 672 x (h - 126)), so they decode faster and transfer far fewer bytes.
//
// Usage (createVoxelWorld.js):
//   import { worldImage } from './worldImages';
//   framedImage(worldImage(project.slug), project.title, ...);   // 'lakbay' | 'pitaka' | 'blogshark'
//   framedImage(worldImage('portrait'), 'Cedric Palapuz', ...);
//   framedImage(worldImage(['csharp', 'inabel', 'powerbi'][i]), ...); // same ids as data/certificates.js `image`
// worldImage() also accepts an original asset URL (e.g. project.image, the Hero-512.png import) and returns its WebP
// copy; anything unknown is returned unchanged, so it is always safe to wrap a src with it.
import portrait from '../../assets/images/Hero-512.png';
import award from '../../assets/images/inabel-awards-2026-innsight.jpg';
import csharp from '../../assets/images/certificates/dometrain-csharp-certificate.jpg';
import powerbi from '../../assets/images/certificates/simplilearn-powerbi-certificate.jpg';
import lakbay from '../../assets/images/lakbay-logo2.png';
import blogshark from '../../assets/images/blogshark-logo.png';
import pitaka from '../../assets/images/pitaka-logo.png';
import portraitWebp from '../../assets/images/world/portrait.webp';
import awardWebp from '../../assets/images/world/inabel.webp';
import csharpWebp from '../../assets/images/world/certificate-csharp.webp';
import powerbiWebp from '../../assets/images/world/certificate-powerbi.webp';
import lakbayWebp from '../../assets/images/world/lakbay.webp';
import blogsharkWebp from '../../assets/images/world/blogshark.webp';
import pitakaWebp from '../../assets/images/thumbs/pitaka.webp';

export const worldImages = {
  portrait: portraitWebp,
  inabel: awardWebp,
  csharp: csharpWebp,
  powerbi: powerbiWebp,
  lakbay: lakbayWebp,
  blogshark: blogsharkWebp,
  pitaka: pitakaWebp,
  [portrait]: portraitWebp,
  [award]: awardWebp,
  [csharp]: csharpWebp,
  [powerbi]: powerbiWebp,
  [lakbay]: lakbayWebp,
  [blogshark]: blogsharkWebp,
  [pitaka]: pitakaWebp,
};

export function worldImage(srcOrKey) {
  return Object.prototype.hasOwnProperty.call(worldImages, srcOrKey) ? worldImages[srcOrKey] : srcOrKey;
}
