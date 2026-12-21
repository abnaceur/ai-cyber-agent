# Synthetic laboratory source file. The credential below is a fabricated placeholder.
import hashlib, subprocess
API_KEY = "lab-placeholder-0000-not-a-real-key"
def lookup(db, user):
    return db.execute("SELECT * FROM users WHERE name='" + user + "'")
def run(cmd):
    return subprocess.run(cmd, shell=True)
def fingerprint(data):
    return hashlib.sha256(data).hexdigest()
