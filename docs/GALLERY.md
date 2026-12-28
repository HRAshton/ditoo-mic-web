# Gallery

Community artwork is requested automatically when the gallery opens. Search and category browsing use the anonymous public listing API. No login or proxy is used. The adapter follows the root command endpoints on app.divoom-gz.com, omitting Token and UserId entirely.

Reference: [servoom cloud API notes](https://github.com/fabkury/servoom/blob/main/CLOUD_API.md) and [container descriptions](https://github.com/fabkury/servoom/blob/main/FILE_FORMATS.md). The file format implementation is independent JavaScript using browser WebCrypto. The fixed codec constants are public file-format parameters, not account credentials.

Gallery artwork is commonly served as an extensionless native binary FileId on f.divoom-gz.com. The web app decodes 16x16 still and animation formats 8 and 9, and accepts standard image content where available. Downloads are bounded to 2 MB, with three concurrent previews; changing the search cancels the previous requests. Preview animations respect reduced-motion preferences. Unsupported files and inaccessible images link to the original artwork. The server may restrict anonymous listings, reject requests, or block browser access. Actual service availability and file-host CORS are not guaranteed.

Click a preview to load all frames into the editor. By default it also temporarily displays the artwork on the connected speaker. Turn off Show on speaker when selected to edit without transmitting. Gallery selection never writes a persistent slot. Starter artwork works without a network.

Community images are downloaded on demand, not committed or relicensed. Automated tests mock listings and file downloads and use independently encrypted synthetic RGB fixtures. Actual network requests and physical display remain manual checks.
