# Image Desk

Browser-based PDF and image compression, deployed at https://kavitha.cloud/compressor/.

- Three output options, in order: Image (JPEG) below 200,000 bytes, PDF below 200,000 bytes (the default), and Deed copy below 498,000 bytes (only for deed copies). The deed limit leaves a margin below 500 KB.
- Automatic deed mode preserves continuous grayscale tones for neutral scans and colors where detected. It never automatically thresholds a deed to black and white. Grayscale (handwriting), Original colors, and Black & white (printed scans) are also selectable. Standard PDF Automatic retains its existing scan optimization.
- Deed PDFs now try JPEG 2000 encoding in a local Web Worker: one file first, then two. Page budgets are weighted by scan complexity at 200 dpi. Every compact candidate passes the existing decoded detail checks (the threshold is unchanged). Compact output can soften fine handwriting; preview before use. If both compact attempts fail, the clearer split search below remains available. Browser cancellation terminates the encoder. No files are uploaded.
- Tries original PDF optimization first, then raster profiles down to 150 dpi for standard PDFs. Automatic, grayscale and color deed copies keep at least 200 dpi regardless of heuristic handwriting classification. Explicit Black & white can try 100–140 dpi for confidently printed pages where estimated text remains at least 10 pixels high; unknown handwriting retains a 200 dpi floor. Every candidate must pass the same detail checks. For grayscale/color deeds, clarity takes priority: JPEG encoding starts at high quality and adjusts each page independently only when needed to fit a single PDF below 498 KB (bounded at quality 0.6). This fallback keeps the first complete checked candidate rather than reducing all pages further. Standard PDFs and explicitly selected black & white retain the existing fewest-parts search.
- Combines consecutive pages using actual encoded PDF sizes, including PDF overhead. Up to four numbered parts are made available automatically for standard PDFs. Deed copies aim for one or two parts, and require approval above two. If more are needed, the checked proposal shows the exact count, page ranges and sizes, with Proceed and Cancel buttons. No download links appear until it is accepted.
- Every PDF is reopened and every page rendered before download links appear. Checks cover size, page count, order, layout and source-edge retention. Original fractional page dimensions are preserved. A one-pixel rendered boundary difference is compared on the shared pixel grid; larger changes and missing detail are still rejected. Logs include source and output render dimensions. This is an automated detail check, not a guarantee of semantic legibility; preview handwriting and stamps.
- If no candidate passes the per-file size and quality limits, stops with an explanation. No oversized fallback is offered.
- JPEG output keeps the existing per-page conversion below 200,000 bytes. Bulk upload and ZIP downloads are supported.

## Diagnostics

Download logs exports JSON from the current browser. Recent jobs are stored locally (up to 20 jobs, 1,000 events per job, with older history pruned). Logs include input names and sizes, page analysis, compression settings, quality metrics, output ranges, approval decisions and failure reasons. They contain no document text or page images and are not sent to a server. When local storage is unavailable, logs remain available in memory until the page closes.

## Development and deployment

Serve this directory with a static HTTP server. All assets and PDF libraries are local, and links are relative so the app works at `/compressor/`. No build or backend is required. Deploy the app modules, HTML, CSS, fonts and vendor directories together; do not deploy test documents.

Run the partition regression checks with:

```sh
node --test tests/*.test.mjs
```

## JPEG 2000 dependency

`vendor/openjpeg-1.3.6` contains the pinned `@cornerstonejs/codec-openjpeg` 1.3.6 encoder (OpenJPEG 2.5.4), its WASM binary, and upstream licenses. `openjpeg.mjs` has an appended ESM export adapter; the factory is otherwise unchanged. Encoding happens in `jpx-worker.mjs`; the existing PDF.js library decodes outputs for verification.
