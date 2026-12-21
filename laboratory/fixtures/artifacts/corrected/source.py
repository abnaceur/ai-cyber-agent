# Synthetic laboratory source file, corrected revision.
import hashlib, os, subprocess
API_KEY = os.environ["ORDERS_API_KEY"]
def lookup(db, user):
    return db.execute("SELECT * FROM users WHERE name = %s", (user,))
def run(args):
    return subprocess.run(args, check=True)
def fingerprint(data):
    return hashlib.sha256(data).hexdigest()
