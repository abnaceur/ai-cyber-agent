"""Initialize the private local OpenBao instance; keep recovery material operator-only."""
import json
import os
import subprocess
import time
from pathlib import Path
os.umask(0o077)
base=Path(os.environ.get('AEGIS_VAULT_DIR','.local'))
base.mkdir(exist_ok=True,parents=True)
recovery=base/'bao-recovery.json'
service=base/'bao-token'
def command(args,stdin=b'',allow=(0,)):
    p=subprocess.run(['docker','compose','exec','-T','openbao',*args],input=stdin,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    if p.returncode not in allow:raise SystemExit('OpenBao command failed: '+args[0]+' (code '+str(p.returncode)+')')
    return p.stdout
for _ in range(25):
    try:
        status=json.loads(command(['bao','status','-format=json'],allow=(0,2)))
        break
    except (json.JSONDecodeError,SystemExit):time.sleep(1)
else:raise SystemExit('OpenBao did not start')
if not status['initialized']:
    if recovery.exists():raise SystemExit('Existing recovery record belongs to another store. Select the matching vault directory.')
    raw=command(['bao','operator','init','-key-shares=1','-key-threshold=1','-format=json'])
    with recovery.open('xb') as out:out.write(raw)
if not recovery.exists():raise SystemExit('Restore the matching OpenBao recovery material before continuing.')
keys=json.loads(recovery.read_bytes())
if status['sealed']:
    command(['sh','-c','read -r key; bao operator unseal "$key" >/dev/null'],(keys['unseal_keys_b64'][0]+'\n').encode())
def admin(script):
    return command(['sh','-c','read -r BAO_TOKEN; export BAO_TOKEN; '+script],(keys['root_token']+'\n').encode())
if 'aegis/' not in json.loads(admin('bao secrets list -format=json')):
    admin('bao secrets enable -path=aegis kv-v2')
policy='path "aegis/data/providers/*" { capabilities = ["create","update","read","delete"] }'
admin("echo '"+policy+"' | bao policy write aegis-providers -")
# Preserve the bind-mounted inode across rotation. A short failed read fails closed.
valid=False
if service.exists() and service.read_text().strip():
    p=subprocess.run(['docker','compose','exec','-T','openbao','sh','-c','read -r BAO_TOKEN; export BAO_TOKEN; bao token lookup >/dev/null'],input=service.read_bytes()+b'\n',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    valid=p.returncode==0
if not valid:
    token=json.loads(admin('bao token create -policy=aegis-providers -no-default-policy=false -period=24h -format=json'))['auth']['client_token']
    service.write_text(token)
print('OpenBao initialized and unsealed. Provider KV access is restricted to the service policy.')
