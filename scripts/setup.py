import fcntl
import os
import tempfile
import secrets
import subprocess
from pathlib import Path

os.umask(0o077)
local = Path('.local')
local.mkdir(exist_ok=True)
setup_lock = (local/'setup.lock').open('a')
fcntl.flock(setup_lock, fcntl.LOCK_EX)
env_file = Path('.env')
original = env_file.read_text() if env_file.exists() else 'AEGIS_PORT=8743\n'
lines = original.splitlines()
required = ('DB_ADMIN_PASSWORD','DB_APP_PASSWORD','BOOTSTRAP_TOKEN','RUNTIME_TOKEN','AUDIT_KEY',
            'CONNECTOR_TOKEN','METRICS_TOKEN','IDP_ADMIN_PASSWORD','IDP_DB_PASSWORD','AMQP_PASSWORD','OBJECT_PASSWORD','CACHE_PASSWORD','WEBHOOK_KEY')
for key in required:
    positions = [i for i, line in enumerate(lines) if line.startswith(key+'=')]
    if not positions:
        lines.append(key+'='+secrets.token_hex(32))
    elif not lines[positions[-1]].partition('=')[2].strip():
        lines[positions[-1]] = key+'='+secrets.token_hex(32)
configured = '\n'.join(lines)+'\n'
if not env_file.exists() or configured != original:
    with tempfile.NamedTemporaryFile(mode='w', dir=env_file.parent, delete=False) as tmp:
        tmp.write(configured)
    os.replace(tmp.name, env_file)
env_file.chmod(0o600)
(local/'bao-token').touch(mode=0o600,exist_ok=True)
if not (local/'tls.key').exists():
    subprocess.run(['openssl','req','-x509','-newkey','rsa:3072','-nodes','-days','365',
        '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1',
        '-keyout',str(local/'tls.key'),'-out',str(local/'tls.crt')],check=True,stderr=subprocess.DEVNULL)
subprocess.run(['python3','scripts/identity-config.py'],check=True)
print('Local settings ready. The setup token is available with make setup-token.')
