/* Copy only the PWA app shell into Capacitor's web directory. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'www');
const files = ['index.html', 'style.css', 'manifest.json', 'sw.js'];
const directories = ['js', 'icons'];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const file of files) {
  fs.copyFileSync(path.join(root, file), path.join(output, file));
}
for (const directory of directories) {
  fs.cpSync(path.join(root, directory), path.join(output, directory), { recursive: true });
}
console.log(`Prepared ${files.length + directories.length} app shell entries in www/`);
