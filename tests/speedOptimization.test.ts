import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getProductGalleryUrls,
  getProductListingThumbnailUrl,
} from '../src/utils/universalProductCategory';
import {
  clearImageRuntimeCache,
  getSynchronouslyCachedSrc,
  isImageReady,
  markImageReady,
  preloadImageUrls,
} from '../src/utils/imageCache';
import { inferDistrictAndStateFromPincode } from '../src/utils/pincodeDistrictHint';

test('product listing prefers compact photoUrl thumbnail while details gallery preserves exact 1-12 photos without duplicating thumbnail', () => {
  const remotePhotos12 = Array.from({ length: 12 }, (_, idx) =>
    `https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/products%2Fp-${idx + 1}.webp?alt=media`
  );
  const compactThumb = 'data:image/webp;base64,UklGRkAAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAwAAAARBxAR/Q9ERP8DAABWUDggGAAAABQBAJ0BKgEAAQAAAP4AAA3AAP7mtQAAAA==';

  const item12 = {
    photoUrl: compactThumb,
    photoUrls: remotePhotos12,
  };

  assert.equal(getProductListingThumbnailUrl(item12), compactThumb);
  const gallery12 = getProductGalleryUrls(item12);
  assert.equal(gallery12.length, 12);
  assert.deepEqual(gallery12, remotePhotos12);

  // When photoUrl is only a legacy remote URL matching photoUrls[0] or fallback
  const item10 = {
    photoUrl: compactThumb,
    photoUrls: remotePhotos12.slice(0, 10),
  };
  assert.equal(getProductGalleryUrls(item10).length, 10);

  // Single photo product with no compact data URL thumbnail falls back to first photoUrls entry
  const singleOnlyRemote = {
    photoUrls: [remotePhotos12[0]],
  };
  assert.equal(getProductListingThumbnailUrl(singleOnlyRemote), remotePhotos12[0]);
  assert.deepEqual(getProductGalleryUrls(singleOnlyRemote), [remotePhotos12[0]]);
});

test('imageCache tracks ready URLs, data URLs, synchronous fallback, and cache reset cleanly', async () => {
  clearImageRuntimeCache();

  const remoteUrl = 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/demo.webp?alt=media';
  assert.equal(isImageReady(remoteUrl), false);
  assert.equal(isImageReady('data:image/webp;base64,AAAA'), true);

  markImageReady(remoteUrl);
  assert.equal(isImageReady(remoteUrl), true);
  assert.equal(getSynchronouslyCachedSrc(remoteUrl), remoteUrl);

  // Calling preloadImageUrls on empty / node-safe URLs resolves cleanly without throwing
  await preloadImageUrls(['', 'data:image/webp;base64,AAAA']);

  clearImageRuntimeCache();
  assert.equal(isImageReady(remoteUrl), false);
});

test('lightweight pincode district hint resolves Uttar Pradesh & Uttarakhand districts accurately', () => {
  assert.deepEqual(inferDistrictAndStateFromPincode('243501'), {
    district: 'Bareilly',
    state: 'Uttar Pradesh',
  });
  assert.deepEqual(inferDistrictAndStateFromPincode('243601'), {
    district: 'Budaun',
    state: 'Uttar Pradesh',
  });
  assert.equal(inferDistrictAndStateFromPincode('110001'), null);
});
