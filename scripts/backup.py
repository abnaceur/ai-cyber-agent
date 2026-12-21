"""Authenticated encrypted backups. Restore always targets a fresh database."""
import argparse
import datetime
import hashlib
import json
import os
import re
import secrets
import subprocess
import uuid
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def pg(*args, data=None):
    return subprocess.run(['docker','compose','exec','-T','postgres',*args],input=data,stdout=subprocess.PIPE,check=True).stdout

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('mode',choices=['backup','restore'])
    parser.add_argument('--file',type=Path)
    parser.add_argument('--database',default='aegis_recovery_'+uuid.uuid4().hex[:12])
    args=parser.parse_args()
    os.umask(0o077)
    key=Path(os.environ.get('AEGIS_BACKUP_KEY','.local/backup.key'))
    if not key.exists():
        if args.mode=='restore': raise SystemExit('Backup key unavailable')
        with key.open('xb') as out: out.write(secrets.token_bytes(32))
    aes=AESGCM(key.read_bytes())
    magic=b'AEGIS-BACKUP-1\0'
    if args.mode=='backup':
        data=pg('pg_dump','--format=custom','--no-owner','-U','postgres','aegis')
        nonce=secrets.token_bytes(12)
        dst=args.file or Path('.local/backups')/(datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')+'.aegis')
        dst.parent.mkdir(parents=True,exist_ok=True)
        encrypted=magic+nonce+aes.encrypt(nonce,data,magic)
        with dst.open('xb') as out: out.write(encrypted)
        print(dst)
    else:
        if not args.file or not re.fullmatch(r'aegis_recovery_[a-z0-9_]{1,44}',args.database):raise SystemExit('Specify a backup file and a fresh aegis_recovery_ database name')
        raw=args.file.read_bytes()
        if not raw.startswith(magic):raise SystemExit('Invalid backup format')
        n=len(magic);data=aes.decrypt(raw[n:n+12],raw[n+12:],magic)
        pg('createdb','-U','postgres',args.database)
        try: pg('pg_restore','--exit-on-error','--single-transaction','--no-owner','-U','postgres','-d',args.database,data=data)
        except Exception:
            pg('dropdb','-U','postgres',args.database)
            raise
        print(args.database)
if __name__=='__main__': main()
