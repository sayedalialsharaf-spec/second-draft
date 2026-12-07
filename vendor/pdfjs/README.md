# PDF.js

These two files are Mozilla's [PDF.js](https://github.com/mozilla/pdf.js), version 6.5.438, from
the [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) package on npm. AI313 uses it to get
the text out of PDFs. It's only loaded when someone adds a PDF.

| File | Size | SHA-256, as published by npm |
| --- | --- | --- |
| `pdf.min.mjs` | 474,284 bytes | OohAKILPo+fnLCybUUn1Lw+IuvHFtiqhGkGr28IHJEA= |
| `pdf.worker.min.mjs` | 1,271,915 bytes | HmTIJA5Uc17FkTs3rNUTR0d5nLjGuzd3xwrbwBIy0qo= |

PDF.js is licensed under the [Apache License 2.0](http://www.apache.org/licenses/LICENSE-2.0).
A copy of the license is in [LICENSE](LICENSE), from the same npm package, and the notice is
also at the top of each file. The two `.mjs` files haven't been changed.

## Updating

PDF.js gets security fixes, so update these files now and then. Download `build/pdf.min.mjs`
and `build/pdf.worker.min.mjs` from the newest pdfjs-dist release, check them against the
fingerprints npm publishes, replace these two files, update the version above, then add a PDF on
the website to check that it still works. Versions before 4.2.67 have a known security flaw
(CVE-2024-4367), so never go back to one.
