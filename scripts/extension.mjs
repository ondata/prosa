// A standalone, unpacked build. No Android SDK, Gradle or Rust toolchain required.
import { build } from 'vite';
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const outDir = resolve('extension/dist');
const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
// Chrome's error list can outlive an update and point to a script from an older tab.
const script = 'content-' + manifest.version + '.js';
manifest.content_scripts[0].js = [script];
await build({
  configFile: false, root: 'extension', base: './', publicDir: false,
  build: { outDir, emptyOutDir: true, rollupOptions: { input: [resolve('extension/reader.html'), resolve('extension/popup.html')] } },
});
await build({
  configFile: false, publicDir: false,
  build: {
    outDir, emptyOutDir: false, minify: false,
    lib: { entry: 'extension/content.js', formats: ['iife'], name: 'Prosa', fileName: () => script },
    rollupOptions: { treeshake: { moduleSideEffects: (id) => !id.includes('tldts') } },
  },
});
writeFileSync(outDir + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
copyFileSync('extension/background.js', outDir + '/background.js');
for (const size of [32, 64, 128]) {
  const name = size + 'x' + size + '.png';
  copyFileSync('src-tauri/icons/' + name, outDir + '/' + name);
}
for (const lang of ['en', 'it']) {
  const dir = outDir + '/_locales/' + lang;
  mkdirSync(dir, { recursive: true });
  const it = lang === 'it';
  writeFileSync(dir + '/messages.json', JSON.stringify({
    description: { message: it ? 'Apre gli articoli in modalità lettura, automaticamente.' : 'Opens articles in reading mode automatically.' },
    toggle: { message: it ? 'Prosa · Menu di lettura' : 'Prosa · Reading menu' },
    reading: { message: it ? 'Prosa · Lettura attiva · Menu' : 'Prosa · Reading mode on · Menu' },
    unavailable: { message: it ? 'Ricarica la pagina o verifica i permessi di Prosa' : 'Reload the page or check site access for Prosa' },
  }));
}
const licences = outDir + '/licenses';
mkdirSync(licences);
copyFileSync('LICENSE', licences + '/Prosa.txt');
for (const pkg of ['@mozilla/readability', 'dompurify', 'tldts', 'tldts-core', 'turndown', 'fonts']) {
  const dir = pkg === 'fonts' ? 'src/assets/fonts' : 'node_modules/' + pkg;
  for (const file of readdirSync(dir).filter((name) => /^(licen[cs]e|OFL-)/i.test(name))) {
    copyFileSync(dir + '/' + file, licences + '/' + pkg.split('/').pop() + '-' + file.replace(/\.txt$/i, '') + '.txt');
  }
}

// Firefox runs the same files. Its MV3 background is an event page, and AMO needs an id
// and a statement on data collection: Prosa collects none.
const firefox = resolve('extension/dist-firefox');
rmSync(firefox, { recursive: true, force: true });
cpSync(outDir, firefox, { recursive: true });
manifest.background = { scripts: ['background.js'] };
// Firefox puts a new extension's button in its extensions menu unless asked for the toolbar.
manifest.action.default_area = 'navbar';
manifest.browser_specific_settings = {
  gecko: { id: 'prosa@ondata.github.io', strict_min_version: '147.0', data_collection_permissions: { required: ['none'] } },
};
writeFileSync(firefox + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
