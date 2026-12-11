// Pakiet instalacyjny serwera głosu dla Cloud Shell (z telefonu): tar.gz → base64 → src/cloudbundle.js. Bez sekretów i bez próbek.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const files = ['server/voice/app.py', 'server/voice/app_chatterbox.py', 'server/voice/app_cloud.py', 'server/voice/Dockerfile.cloudrun', 'server/voice/requirements-cloud.lock.txt',
  'server/cloudrun/deploy.sh', 'server/cloudrun/killswitch/main.py', 'server/cloudrun/killswitch/requirements.txt'];
const tgz = execFileSync('tar', ['--sort=name', '--owner=0', '--group=0', '--numeric-owner', '--mtime=2026-12-11', '-czf', '-', ...files]);
const b64 = tgz.toString('base64'); const sha = createHash('sha256').update(tgz).digest('hex');
writeFileSync('src/cloudbundle.js', `// WYGENEROWANE przez scripts/make-cloud-bundle.mjs — nie edytuj ręcznie.\nexport const BUNDLE_SHA256 = '${sha}';\nexport const BUNDLE_FILES = ${JSON.stringify(files)};\nexport const BUNDLE_B64 = '${b64}';\n`);
console.log(`cloudbundle: ${files.length} plików, ${tgz.length} B (base64 ${b64.length}), sha256 ${sha.slice(0, 12)}`);
