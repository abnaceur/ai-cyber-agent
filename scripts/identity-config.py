import json
import os
from pathlib import Path
configured = dict(line.split("=", 1) for line in Path(".env").read_text().splitlines() if "=" in line and not line.startswith("#"))
port = os.environ.get("AEGIS_PORT") or configured.get("AEGIS_PORT") or "8743"
base=(os.environ.get("PUBLIC_ORIGIN") or configured.get("PUBLIC_ORIGIN") or "https://localhost:"+port).rstrip("/")
realm={"realm":"aegis","enabled":True,"sslRequired":"external","registrationAllowed":False,
 "bruteForceProtected":True,"clients":[{"clientId":"aegis-console","protocol":"openid-connect","publicClient":True,
 "standardFlowEnabled":True,"directAccessGrantsEnabled":False,"redirectUris":[base+"/api/v1/auth/oidc/callback"],
 "webOrigins":[base],"attributes":{"pkce.code.challenge.method":"S256"}}]}
file=Path(os.environ.get('IDP_REALM_FILE','.local/aegis-realm.json'))
file.write_text(json.dumps(realm))
os.chmod(file,0o644)
