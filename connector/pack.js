const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const here = (...p) => path.join(__dirname, ...p);
fs.copyFileSync(here('manifest.json'), here('bundle', 'manifest.json'));
fs.copyFileSync(here('..', 'build', 'icon.png'), here('bundle', 'icon.png'));
execFileSync(process.execPath, [here('..', 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js'), 'pack', here('bundle'), here('savepoint.mcpb')], { stdio: 'inherit' });
