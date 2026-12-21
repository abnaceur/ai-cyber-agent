"""Outbound agent for the fixed synthetic evidence-integrity connection test."""
import argparse
import hashlib
import json
import os
import platform
from http.client import HTTPException
import ssl
import time
from urllib.request import Request, build_opener, HTTPRedirectHandler, HTTPSHandler
from urllib.error import HTTPError, URLError
from uuid import UUID
from identity import code, origin, prepare, read_identity
from inventory import inventory


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, status, msg, headers, newurl):
        return None


def read_reply(response):
    data = response.read(4097)
    if len(data) > 4096:
        raise ValueError("Worker response too large")
    result = json.loads(data)
    if not isinstance(result, dict):
        raise ValueError("Invalid worker response")
    return result


def review_task(task):
    if (not isinstance(task, dict) or set(task) != {"id", "lease", "type", "text"}
            or not all(isinstance(v, str) for v in task.values())
            or task["type"] != "verify-fixture-digest"
            or not task["text"].startswith("AEGIS fixture ")
            or "AEGIS fixture " + str(UUID(task["text"].removeprefix("AEGIS fixture "))) != task["text"]
            or any(str(UUID(task[k])) != task[k] for k in ("id", "lease"))):
        raise ValueError("Unsupported review")
    return {"id": task["id"], "lease": task["lease"],
            "sha256": hashlib.sha256(task["text"].encode()).hexdigest()}


def run(base, token, ca, once, gpu_count=None):
    base = origin(base)
    ctx = ssl.create_default_context(cafile=ca)
    opener = build_opener(HTTPSHandler(context=ctx), NoRedirect())
    def call(path, value):
        req = Request(base.rstrip('/')+'/api/v1/worker-channel/'+path, data=json.dumps(value).encode(),
                      headers={'Authorization':'Bearer '+token,'Content-Type':'application/json','X-Aegis-Request':'1'})
        with opener.open(req,timeout=10) as response:
            return read_reply(response)
    heartbeat = {'platform': platform.system()+' '+platform.machine(), 'inventory': inventory()}
    if gpu_count is not None:
        heartbeat['inventory']['declared_gpus'] = gpu_count
    delay = 1
    while True:
        try:
            try:
                task = call('poll', heartbeat)['task']
            except HTTPError as exc:
                if exc.code != 400 or 'inventory' not in heartbeat:
                    raise
                # Earlier control planes validate the original heartbeat schema strictly.
                heartbeat = {'platform': heartbeat['platform']}
                task = call('poll', heartbeat)['task']
            if task is not None:
                try:
                    reply = call('result', review_task(task))
                    if reply.get('state') != 'COMPLETED':
                        raise ValueError('Review was not acknowledged')
                except HTTPError as exc:
                    # A lease can be invalidated by a suspension, expiry or recovery.
                    # Never resubmit it. Reauthenticate on the next poll.
                    if once or exc.code not in (400, 404, 409):
                        raise
        except (URLError, TimeoutError, ConnectionError, HTTPException) as exc:
            if once or (isinstance(exc, HTTPError) and exc.code < 500 and exc.code != 429):
                raise
            time.sleep(delay)
            delay = min(30, delay * 2)
            continue
        delay = 1
        if once: break
        time.sleep(5)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--prepare', metavar='NEW_FILE')
    mode.add_argument('--show-pairing', metavar='FILE')
    mode.add_argument('--identity', metavar='FILE')
    parser.add_argument('--organization', type=UUID)
    parser.add_argument('--worker', type=UUID)
    parser.add_argument('--url')
    parser.add_argument('--ca')
    parser.add_argument('--once', action='store_true')
    parser.add_argument('--gpu-count', type=int, help='Optional operator-declared accelerator count')
    args = parser.parse_args()
    if args.gpu_count is not None and not 0 <= args.gpu_count <= 1024:
        parser.error('--gpu-count must be between 0 and 1024')
    try:
        if args.prepare:
            if not args.organization or not args.url:
                parser.error('--prepare requires --organization and --url')
            print(prepare(args.prepare, str(args.organization), args.url))
        elif args.show_pairing:
            print(code(read_identity(args.show_pairing)))
        elif args.identity:
            identity = read_identity(args.identity)
            if not args.worker:
                parser.error('--identity requires --worker')
            if args.url and origin(args.url) != identity['origin']:
                parser.error('Identity belongs to a different control plane')
            token = '.'.join([identity['org'], str(args.worker), identity['secret']])
            run(identity['origin'], token, args.ca, args.once, args.gpu_count)
        else:
            if not args.url:
                parser.error('Provide --url for an existing environment credential')
            run(args.url, os.environ['AEGIS_WORKER_TOKEN'], args.ca, args.once, args.gpu_count)
    except HTTPError as exc:
        parser.exit(1, 'Worker request failed (HTTP ' + str(exc.code) + ')\n')
    except (ValueError, KeyError, OSError, HTTPException, RecursionError) as exc:
        parser.exit(1, 'Worker operation failed (' + type(exc).__name__ + ')\n')
