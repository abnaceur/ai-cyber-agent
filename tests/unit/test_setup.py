"""Fresh environments and template-based installs must agree on secret handling."""
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]


def test_template_values_are_populated_once_and_custom_port_is_preserved(tmp_path):
    (tmp_path / 'scripts').mkdir()
    for script in ('setup.py', 'identity-config.py'):
        shutil.copyfile(ROOT / 'scripts' / script, tmp_path / 'scripts' / script)
    template = (ROOT / '.env.example').read_text().replace('AEGIS_PORT=8743', 'AEGIS_PORT=8888')
    env_file = tmp_path / '.env'
    env_file.write_text(template)
    cmd = [sys.executable, 'scripts/setup.py']
    # The test checks the template-selected port independently of shell overrides.
    import os
    env = {k: v for k, v in os.environ.items() if k not in {'IDP_REALM_FILE', 'AEGIS_PORT'}}
    subprocess.run(cmd, cwd=tmp_path, env=env, check=True, capture_output=True)
    first = env_file.read_text()
    config = dict(line.split('=', 1) for line in first.splitlines() if line and not line.startswith('#'))
    for key, value in config.items():
        if key.endswith(('_PASSWORD', '_TOKEN', '_KEY')):
            assert len(value) >= 32
    assert env_file.stat().st_mode & 0o777 == 0o600
    realm = json.loads((tmp_path / '.local/aegis-realm.json').read_text())
    assert 'https://localhost:8888/api/v1/auth/oidc/callback' in realm['clients'][0]['redirectUris']
    subprocess.run(cmd, cwd=tmp_path, env=env, check=True, capture_output=True)
    assert env_file.read_text() == first
