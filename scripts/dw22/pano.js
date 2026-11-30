// Builds public/dw22/pano.js, the 360° viewer of the DW22 picker, from the app's own viewer (lib/pano.ts).
//   node scripts/dw22/pano.js
const fs = require("fs"), path = require("path"), ts = require("typescript");
const root = path.join(__dirname, "../..");
const src = fs.readFileSync(path.join(root, "lib/pano.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { target: "ES2019", module: "ESNext" } }).outputText.replace(/^export /gm, "");
fs.writeFileSync(path.join(root, "public/dw22/pano.js"), `// Generated from lib/pano.ts by scripts/dw22/pano.js. Do not edit.\n(() => {\n${js}\nwindow.PanoView = PanoView; window.loadPano = loadPano;\n})();\n`);
