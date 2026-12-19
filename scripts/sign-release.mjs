import { readFileSync, writeFileSync } from 'node:fs';
import { createHash, verify } from 'node:crypto';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json'));
const version = config.version;
const root = process.argv[2] || 'release-assets/upload';
const tag = 'v' + version;
if (process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_NAME !== tag) throw Error('Unexpected release tag');
const targets = {
  'windows-x86_64': 'Windows-x64-Setup.exe',
  'windows-x86_64-msi': 'Windows-x64-MSI.msi',
  'darwin-aarch64': 'macOS-Apple-Silicon.app.tar.gz',
  'darwin-x86_64': 'macOS-Intel-x64.app.tar.gz',
  'linux-x86_64': 'Linux-x86_64.AppImage',
  'linux-x86_64-deb': 'Linux-Debian-Ubuntu-x86_64.deb'
};
function packet(value) {
  return Buffer.from(Buffer.from(value, 'base64').toString().split('\n')[1], 'base64');
}
const key = packet(config.plugins.updater.pubkey);
const publicKey = { format: 'der', type: 'spki', key: Buffer.concat([
  Buffer.from('302a300506032b6570032100','hex'), key.subarray(10)
]) };
for (const name of ['TAURI_SIGNING_PRIVATE_KEY', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD']) {
  if (process.env[name]) process.env[name] = process.env[name].trim();
}
const platforms = {};
for (const [platform, suffix] of Object.entries(targets)) {
  const name = 'Discord-Status-Companion-' + suffix;
  const path = join(root, name);
  if (!process.argv.includes('--verify-only')) {
    if (!process.env.TAURI_SIGNING_PRIVATE_KEY) throw Error('Missing release key');
    execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'signer', 'sign', path], {stdio:'ignore'});
  }
  const signature = readFileSync(path + '.sig','utf8').trim();
  const sig = packet(signature);
  const digest = createHash('blake2b512').update(readFileSync(path)).digest();
  if (sig.subarray(0,2).toString() !== 'ED' || !key.subarray(2,10).equals(sig.subarray(2,10)) ||
      !verify(null, digest, publicKey, sig.subarray(10))) throw Error('Invalid signature for ' + name);
  platforms[platform] = { signature, url: 'https://github.com/GSUS2K/discord-status/releases/download/' + tag + '/' + name };
}
const manifest = {version, notes:readFileSync('RELEASE_NOTES.md','utf8'), pub_date:new Date().toISOString(), platforms};
writeFileSync(join(root,'latest.json'), JSON.stringify(manifest, null, 2));
console.log('Verified all six signed packages for ' + tag);
