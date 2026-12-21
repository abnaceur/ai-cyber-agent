#!/bin/sh
set -eu
umask 077
case "$AWS_SECRET_ACCESS_KEY" in ''|*[!0-9a-f]*) echo "Expected generated hexadecimal storage credential" >&2; exit 1;; esac
printf '{"identities":[{"name":"evidence-service","credentials":[{"accessKey":"aegis-storage","secretKey":"%s"}],"actions":["Admin","Read","Write","List","Tagging"]}]}\n' "$AWS_SECRET_ACCESS_KEY" > /tmp/credentials.json
exec weed server -dir=/data -ip=object-storage -ip.bind=0.0.0.0 -filer -s3 -s3.config=/tmp/credentials.json -master.telemetry=false -master.volumeSizeLimitMB=16 -volume.max=64 -volume.minFreeSpace=2GiB -filer.saveToFilerLimit=16384
