# Vendored files

`htmx.min.js` is htmx 4.0.2, copied unchanged from `package/dist/htmx.min.js` in the npm package `htmx.org@4.0.2`
(<https://registry.npmjs.org/htmx.org/-/htmx.org-4.0.2.tgz>) on 2026-12-13.

- sha256: `fd25ba3fe5e44768756f23862a6daa4f928192199a121e825e882e719bc8aabd`
- licence: Zero-Clause BSD, from the `LICENSE` file in the same package (its `package.json` says `BSD-0-Clause`)
- source: <https://github.com/bigskysoftware/htmx>

`webmcp-polyfill.js` is the W3C WebMCP polyfill 0.2.2, copied unchanged from `package/dist/polyfill.js` in the npm
package `@w3c/webmcp-polyfill@0.2.2` (<https://registry.npmjs.org/@w3c/webmcp-polyfill/-/webmcp-polyfill-0.2.2.tgz>)
on 2026-12-15. Only the demo page (`GET /demo`) loads it. 0.2.2, published 2026-12-10, was the latest version that day.

- sha256: `cf44219f1a657e20ae2b6d765b95679293c56936c2ab46976963a106c62bbab7`
- the tarball matched the registry's `dist.integrity`,
  `sha512-mlhBFVDF78JQmcuRcBe7MzCZcKmtrvA+IsPHv3KJGEzHD8PAZBBuE1LMDWhdDFy2uag1wT2mv7kAHxVjxhueYQ==`
- licence: Apache-2.0, © 2026 World Wide Web Consortium. `webmcp-polyfill.LICENSE` is the `LICENSE` file from the
  same package, unchanged. The package has no `NOTICE` file.
- source: <https://github.com/w3c-oss/webmcp-polyfill>

The polyfill gives a page `document.modelContext` where the browser has none, so that a script in the page can list
and call its tools. It is not browser support: no browser's own agent can reach tools through it.

Tests in `examples/issues` check both files against the sha256 values above. To update one, replace the file and the
values here.
