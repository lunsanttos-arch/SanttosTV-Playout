# Third-party notices / Avisos de terceiros

The MIT license in [`LICENSE`](LICENSE) covers the source code written for this
project. It does **not** cover the third-party components below, which keep
their own licenses.

A licenca MIT do arquivo `LICENSE` cobre o codigo-fonte escrito para este
projeto. Ela **nao** se aplica aos componentes de terceiros abaixo, que mantem
suas proprias licencas.

| Component | Where | License |
|-----------|-------|---------|
| FFmpeg / FFprobe (via `ffmpeg-static`, `@derhuerst/ffprobe-static`) | npm dependency; copied to `resources/runtime` in the installer | GPL / LGPL, depending on the build. License and source information is shipped next to the binaries (`LICENSE*`, `SOURCE*`). See https://ffmpeg.org/legal.html |
| NDI® SDK runtime (`Processing.NDI.Lib.x64.dll`) | `build-resources/ndi-runtime-windows-x64.zip`, `src/core/ndi/` (not in Git) | Proprietary, NDI SDK License Agreement. NDI® is a registered trademark of Vizrt NDI AB. See https://docs.ndi.video/all/developing-with-ndi/sdk/software-distribution |
| Open Media Transport (`libomt.dll`, `libvmx.dll`) | `src/core/omt/` | See the upstream OMT project license |
| Electron, React, Vite, ExcelJS and other npm packages | `node_modules/` | Their own licenses (mostly MIT); see each package |
