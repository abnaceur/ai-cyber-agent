"""Full-installation backup and recovery (F-085).

backup  --file F           one encrypted bundle: database, provider credentials, configuration, TLS identity
config  --file F           print the bundle's configuration for a new host's .env (owner-only redirect advised)
restore --file F           restore the bundle into a fresh, running installation and verify the result

The bundle never contains OpenBao unseal or root material, agent account sign-ins or model weights.
"""
import argparse
import hashlib
import io
import json
import os
import secrets
import subprocess
import sys
import tarfile
import time
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b'AEGIS-INSTALL-1\0'
CONFIG_KEYS = ('DB_ADMIN_PASSWORD', 'DB_APP_PASSWORD', 'BOOTSTRAP_TOKEN', 'RUNTIME_TOKEN', 'AUDIT_KEY', 'CONNECTOR_TOKEN',
               'METRICS_TOKEN', 'IDP_ADMIN_PASSWORD', 'IDP_DB_PASSWORD', 'AMQP_PASSWORD', 'OBJECT_PASSWORD', 'CACHE_PASSWORD', 'WEBHOOK_KEY',
               'AEGIS_PORT', 'AEGIS_BIND', 'PUBLIC_ORIGIN', 'COMPOSE_PROFILES', 'PROVIDER_ENDPOINTS', 'OIDC_ENABLED', 'OWNERSHIP_DNS_SERVERS')
DATABASE_CLIENTS = ('api', 'event-relay', 'webhook-dispatcher')


class Refused(Exception):
    pass


def compose(*args, data=None, check=True):
    p = subprocess.run(['docker', 'compose', *args], input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if check and p.returncode != 0:
        # Name the operation only: command lines and output can carry secrets.
        raise Refused('Step failed: docker compose ' + ' '.join(args[:3]))
    return p.stdout


def psql(sql, database='aegis'):
    return compose('exec', '-T', 'postgres', 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database, '-Atc', sql).decode().strip()


def vault_dir():
    return Path(os.environ.get('AEGIS_VAULT_DIR', '.local'))


def bao(script, stdin=b''):
    """Runs a bao command with the root token, which is read from the operator-only recovery record via stdin."""
    keys = json.loads((vault_dir() / 'bao-recovery.json').read_bytes())
    return compose('exec', '-T', 'openbao', 'sh', '-c', 'read -r BAO_TOKEN; export BAO_TOKEN; ' + script,
                   data=(keys['root_token'] + '\n').encode() + stdin)


def cipher(create=False):
    """The same separately held key as make backup. A backup creates it once; a restore requires it."""
    key = Path(os.environ.get('AEGIS_BACKUP_KEY', '.local/backup.key'))
    if not key.exists():
        if not create:
            raise Refused('Backup key unavailable at ' + str(key))
        with key.open('xb') as out:
            out.write(secrets.token_bytes(32))
    return AESGCM(key.read_bytes())


def configuration():
    """The values Compose uses: the environment overrides .env, as it does for docker compose."""
    values = {}
    env = Path('.env')
    if env.exists():
        for line in env.read_text().splitlines():
            key, sep, value = line.partition('=')
            if sep and key in CONFIG_KEYS:
                values[key] = value
    for key in CONFIG_KEYS:
        if key in os.environ:
            values[key] = os.environ[key]
    return values


# Both the exporting transaction and the restored database use the same comparison.
FACTS_SQL = """SELECT jsonb_build_object(
      'organizations',(SELECT count(*) FROM organization),
      'accounts',(SELECT count(*) FROM account),
      'memberships',(SELECT count(*) FROM membership),
      'assets',(SELECT count(*) FROM asset),
      'snapshots',(SELECT count(*) FROM snapshot),
      'evidence',(SELECT count(*) FROM evidence),
      'missions',(SELECT count(*) FROM mission),
      'audit_events',(SELECT count(*) FROM audit_event),
      'audit_heads',(SELECT COALESCE(json_object_agg(org,hash),'{}') FROM (SELECT DISTINCT ON (org) org,hash FROM audit_event ORDER BY org,seq DESC) h),
      'credentials',(SELECT count(*) FROM provider WHERE credential_ref IS NOT NULL))"""


def database_backup():
    """Keep the exporting transaction open until pg_dump has read its snapshot."""
    query = f"""BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
    SELECT jsonb_build_object(
      'snapshot',pg_export_snapshot(),
      'facts',({FACTS_SQL}),
      'migrations',(SELECT jsonb_agg(migration_name ORDER BY migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL),
      'refs',(SELECT COALESCE(jsonb_agg(org::text||'/'||id::text ORDER BY org,id),'[]') FROM provider WHERE credential_ref IS NOT NULL));
    """
    command = ['docker', 'compose', 'exec', '-T', 'postgres', 'psql', '-XqAtw',
               '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'aegis']
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as session:
        try:
            session.stdin.write(query.encode())
            session.stdin.flush()
            metadata = json.loads(session.stdout.readline())
            dump = compose('exec', '-T', 'postgres', 'pg_dump', '--format=custom', '--no-owner',
                           '--snapshot=' + metadata['snapshot'], '-U', 'postgres', 'aegis')
        except (BrokenPipeError, ValueError, KeyError):
            raise Refused('Could not export the database snapshot for backup') from None
        finally:
            # EOF ends the read-only transaction even if the dump failed.
            session.stdin.close()
    if session.returncode or not dump or not metadata['migrations']:
        raise Refused('Database snapshot export did not complete')
    return dump, metadata


def digest(data):
    return hashlib.sha256(data).hexdigest()


def backup(path):
    dump, metadata = database_backup()
    members = {'database.dump': dump}
    credentials = {}
    for ref in metadata['refs']:
        credentials[ref] = bao('bao kv get -field=value aegis/providers/' + ref).decode()
    members['credentials.json'] = json.dumps(credentials, sort_keys=True).encode()
    members['config.env'] = ''.join(k + '=' + v + '\n' for k, v in sorted(configuration().items())).encode()
    for name in ('tls.crt', 'tls.key'):
        source = Path('.local') / name
        if source.exists():
            members[name] = source.read_bytes()
    manifest = {'format': 1, 'created_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                'migrations': metadata['migrations'],
                'facts': metadata['facts'], 'members': {k: digest(v) for k, v in members.items()}}
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode='w') as tar:
        for name, data in [('manifest.json', json.dumps(manifest, indent=1).encode()), *members.items()]:
            info = tarfile.TarInfo(name)
            info.size, info.mode, info.mtime = len(data), 0o600, 0
            tar.addfile(info, io.BytesIO(data))
    nonce = secrets.token_bytes(12)
    sealed = MAGIC + nonce + cipher(create=True).encrypt(nonce, buffer.getvalue(), MAGIC)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as out:
        out.write(sealed)
    return {'bundle': str(path), 'facts': manifest['facts']}


def unpack(path):
    raw = path.read_bytes()
    if not raw.startswith(MAGIC):
        raise Refused('Not an installation bundle')
    n = len(MAGIC)
    try:
        plain = cipher().decrypt(raw[n:n + 12], raw[n + 12:], MAGIC)
    except Exception:
        raise Refused('The bundle failed authentication: wrong key or modified file')
    with tarfile.open(fileobj=io.BytesIO(plain), mode='r') as tar:
        files = {m.name: tar.extractfile(m).read() for m in tar.getmembers() if m.isfile()}
    manifest = json.loads(files.pop('manifest.json'))
    if set(files) != set(manifest['members']) or any(digest(files[k]) != v for k, v in manifest['members'].items()):
        raise Refused('Bundle members do not match the manifest')
    return manifest, files


def wait_for_api():
    probe = "fetch('http://127.0.0.1:4000/api/v1/system/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
    for _ in range(90):
        if subprocess.run(['docker', 'compose', 'exec', '-T', 'api', 'node', '-e', probe], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
            return
        time.sleep(2)
    raise Refused('The API did not become healthy after restore')


def check_fresh_target():
    empty = psql("SELECT count(*) FROM pg_tables WHERE schemaname='public'") == '0'
    if not empty and int(psql('SELECT count(*) FROM organization')) != 0:
        raise Refused('The target installation already holds organizations; restore only into a fresh installation')
    return empty


def restore(path):
    manifest, files = unpack(path)
    # Preconditions are all checked before anything changes.
    # An empty database (an interrupted earlier restore) is as fresh as a newly migrated one.
    empty = check_fresh_target()
    bundled = dict(line.split('=', 1) for line in files['config.env'].decode().splitlines() if '=' in line)
    running = compose('exec', '-T', 'api', 'printenv', 'AUDIT_KEY').strip()
    if digest(running) != digest(bundled.get('AUDIT_KEY', '').encode()):
        raise Refused('The running configuration differs from the bundle. Write it with recovery.py config, restart, then restore')
    if not (vault_dir() / 'bao-recovery.json').exists():
        raise Refused('Initialize the new credential store first (make start runs scripts/vault.py)')
    applied = [] if empty else psql('SELECT string_agg(migration_name,\',\' ORDER BY migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL').split(',')
    if not empty and not set(manifest['migrations']) <= set(applied):
        raise Refused('This installation is older than the bundle; update the software first')
    compose('stop', *DATABASE_CLIENTS)
    resume = True
    try:
        # A setup request may have committed between preflight and the stop.
        check_fresh_target()
        psql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='aegis' AND pid<>pg_backend_pid()", 'postgres')
        psql('DROP DATABASE aegis', 'postgres')
        psql('CREATE DATABASE aegis', 'postgres')
        if os.environ.get('AEGIS_RECOVERY_INTERRUPT') == 'after-drop':  # interruption test hook
            raise Refused('Restore interrupted after the database was replaced; run the restore again')
        compose('exec', '-T', 'postgres', 'pg_restore', '--exit-on-error', '--single-transaction', '--no-owner', '-U', 'postgres', '-d', 'aegis', data=files['database.dump'])
        # A worker may append an event immediately on startup. Check the exact
        # restored heads before any of the application writers can reconnect.
        resume = False
        credentials = json.loads(files['credentials.json'])
        for ref, value in credentials.items():
            bao('bao kv put aegis/providers/' + ref + ' value=- >/dev/null', value.encode())
        recovered = json.loads(compose('run', '--rm', '--no-deps', '-T', 'api', 'node', '-', 'aegis', '--restore-missing',
                                       data=Path('scripts/recover-artifacts.cjs').read_bytes()))
        result = verify(manifest, credentials, recovered)
        resume = result['verified']
    finally:
        if resume:
            compose('start', *DATABASE_CLIENTS)
    if resume:
        wait_for_api()
    result['clients_resumed'] = resume
    return result


def verify(manifest, credentials, recovered):
    now = json.loads(psql(FACTS_SQL))
    expected = manifest['facts']
    mismatched = [k for k in expected if now.get(k) != expected[k]]
    unreadable = [ref for ref, value in credentials.items()
                  if bao('bao kv get -field=value aegis/providers/' + ref).decode() != value]
    if len(credentials) != expected['credentials']:
        mismatched.append('credential_entries')
    if recovered.get('checked') != expected['evidence']:
        mismatched.append('evidence_objects')
    ok = not mismatched and not unreadable
    return {'verified': ok, 'facts': now, 'mismatched': mismatched, 'unreadable_credentials': len(unreadable),
            'evidence_objects': recovered, 'excluded': ['OpenBao unseal and root material', 'agent account sign-ins', 'model weights']}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('mode', choices=['backup', 'config', 'restore'])
    parser.add_argument('--file', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    try:
        if args.mode == 'backup':
            path = args.file or Path('.local/backups') / time.strftime('installation-%Y%m%dT%H%M%SZ.aegis', time.gmtime())
            print(json.dumps(backup(path), indent=1))
        elif not args.file:
            raise Refused('Specify the bundle with --file')
        elif args.mode == 'config':
            sys.stdout.write(unpack(args.file)[1]['config.env'].decode())
        else:
            result = restore(args.file)
            print(json.dumps(result, indent=1))
            if not result['verified']:
                sys.exit(3)
    except Refused as e:
        print(json.dumps({'verified': False, 'error': str(e)}), file=sys.stderr)
        sys.exit(2)


if __name__ == '__main__':
    main()
