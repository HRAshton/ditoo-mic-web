# Gallery integration

Official gallery: https://divoom.com/pages/divoom-gallery

The optional search adapter sends an explicit user-initiated request to the community-documented SearchGalleryV3 endpoint, with one-based pagination and no credentials. Reference: https://github.com/glaforge/jixoo/blob/main/SPECIFICATION.md#7-divoom-cloud--social-api-protocol

This is not a verified official browser API contract. Actual response fields, CORS, usage authorization and image formats must be checked from the deployed Pages origin. An API failure is surfaced; use the official gallery and import downloaded PNG/GIF files in Pixel Studio. Only compatible HTTPS image URLs are offered for direct import. Native binary assets are not assumed to be image files.

Account access, synced favorites, publishing, comments, follows, chat and private content require an authorized service integration. No vendor credentials, arbitrary proxy or CORS workaround is built in.
