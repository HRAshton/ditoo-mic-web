# Gallery

The gallery opens with four built-in, original 16×16 artworks. Edit any of them without a network request. The community section automatically requests recommended 16×16 artwork; choose a category or search by title.

## Community API

The anonymous read-only mobile API uses command-specific paths on https://appin.divoom-gz.com:

| Operation | Path | Payload fields |
| --- | --- | --- |
| Browse | /GetCategoryFileListV2 | Command, Classify (18 recommended, 0 new, 3 cartoons, 4 emoji, 6 nature, 8 patterns) |
| Search | /SearchGalleryV3 | Command, Keywords, KeywordsEn |

Both use one-based StartNum/EndNum, FileSize=1 for 16×16, FileType=5, FileSort=1, RefreshIndex=0, Version=19. Anonymous account and device values are zero. The original keyword is also supplied as KeywordsEn; no translation service is assumed.

This is an unofficial browser integration, not a guaranteed vendor contract. Error codes are preserved. A failed API request, unavailable CORS, or an authentication requirement leaves the starter artwork usable. No credentials are fabricated or collected.

Only recognized HTTPS image URLs can be previewed and imported directly. Native binary files are not assumed to be images; use the artwork link to the [official Divoom gallery](https://divoom.com/pages/divoom-gallery) and download a compatible image there. Actual server compatibility and cross-origin image access require live verification. The automated tests use mocked responses.

Artwork remains subject to its creator's terms. The project does not redistribute community images. Account access, publishing, synced favorites, comments and chat require an authorized service integration.
