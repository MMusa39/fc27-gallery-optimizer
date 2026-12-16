# GLPK (GNU Linear Programming Kit), WebAssembly build

`glpk.js` and `glpk.wasm` are copied unchanged from [jvail/glpk.js](https://github.com/jvail/glpk.js) version 5.0.0 (`dist/glpk.js`, `dist/glpk.wasm`), which compiles [GLPK](https://www.gnu.org/software/glpk/) to WebAssembly. Both are licensed under the GNU General Public License v3; see `LICENSE`. Source: https://github.com/jvail/glpk.js and https://www.gnu.org/software/glpk/.

The extension runs it in its background worker (`src/background.js`) to solve SBC squads exactly.
