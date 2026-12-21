"""Join actual API, browser, disposable challenge and live device evidence."""
import argparse
import datetime
import json
from pathlib import Path
from uuid import UUID

RELEASE_FILES = ('acceptance.json', 'browser.json', 'responsive.json', 'navigation.json', 'accessibility.json', 'codex.json')
SUPPORTING = set("""
REPORT-001 SEC-OPA SEC-WORKER DEF-001 LAB-001 KB-001 SEC-CUSTOMER PLAN-001 MEM-001 STOP-001
SCHED-001 STOP-002 PAIR-001 PAIR-MIG AUDIT-001 AUDIT-RELAY APPROVAL-001 BOUNDARY-001 GOVERNANCE-001
OPS-001 ARTIFACT-001 INTEGRATION-001 INTEL-001 COMPLIANCE-001 SOC-001 LAB-002 COLLAB-001 PLANS-001
ACCOUNT-REVIEW-001 RECOVERY-001
""".split())

def write_index(folder, data):
    temporary = folder / '.checklist.tmp'
    temporary.write_text(json.dumps(data, indent=2)+'\n')
    temporary.replace(folder / 'checklist.json')

def begin(folder):
    folder.mkdir(parents=True, exist_ok=True)
    write_index(folder, dict(status='INCOMPLETE', started_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                            note='Full verification started. A result requires the browser, device challenge and recovery steps to finish.'))

def tests(suites):
    for suite in suites:
        yield from suite.get('specs', [])
        yield from tests(suite.get('suites', []))

def device_result(challenge, device):
    version = challenge.get('installedVersion')
    if (not version or challenge.get('status') != 'PASS' or challenge.get('genuineChallengeReturned') is not True
            or challenge.get('state') != 'AUTHENTICATION_REQUIRED' or challenge.get('accountAuthenticated') is not False
            or challenge.get('deviceState') != 'AUTHENTICATION_PENDING' or challenge.get('disconnected') != 'DISCONNECTED'):
        return dict(status='FAIL', note='The disposable challenge or cancellation check failed.', source='codex.json')
    valid = (device.get('version') == version and device.get('accountType') == 'ChatGPT'
             and device.get('accountAuthenticated') is True and device.get('completedDeviceSignIn') is True
             and device.get('audit_verified') is True and device.get('device_start_event')
             and device.get('organization') and device.get('source') in (
                 'Official account/login/completed and account/read', 'Installed official device-only connector before upgrade'))
    try:
        started, verified = [datetime.datetime.fromisoformat(device[k]) for k in ('device_started_at', 'checked_at')]
        valid = (valid and started.tzinfo and verified.tzinfo
                 and started <= verified <= datetime.datetime.now(datetime.timezone.utc)
                 and all(str(UUID(str(device[k]))) == device[k] for k in ('organization','device_start_event')))
        if device.get('source') == 'Installed official device-only connector before upgrade':
            valid = valid and device.get('initial_state') == 'AUTHENTICATION_REQUIRED' and datetime.datetime.fromisoformat(device['initial_check']) < started
    except (KeyError, ValueError, TypeError):
        valid = False
    if not valid:
        return dict(status='BLOCKED', note='Challenge and cancellation passed. A verified interactive ChatGPT sign-in is pending.', source='codex.json')
    return dict(status='PASS', source='codex-device.json', challenge='codex.json', verified_at=device['checked_at'],
                note='Official device challenge and cancellation on the disposable stack. An account holder completed device sign-in on the installed connector. Authenticated logout is a separate F-018 check.')

def assemble(folder, finish=False):
    def read(name):
        return json.loads((folder / name).read_text())
    previous = read('checklist.json') if (folder/'checklist.json').is_file() else {}
    if previous.get('status') == 'INCOMPLETE':
        if not finish:
            raise SystemExit('Full verification has not finished. Run make test-e2e before assembling the checklist.')
        started = datetime.datetime.fromisoformat(previous['started_at']).timestamp()
        for name in RELEASE_FILES:
            if not (folder/name).is_file() or (folder/name).stat().st_mtime < started:
                raise SystemExit('Missing or stale release result: ' + name)
    elif finish:
        raise SystemExit('No full verification in progress.')
    api, browser = read('acceptance.json'), read('browser.json')
    entries = {key: value for key, value in api.items() if key.startswith('AT-')}
    device = read('codex-device.json') if (folder/'codex-device.json').is_file() else {}
    entries['AT-004'] = device_result(read('codex.json'), device)

    specs = list(tests(browser['suites']))
    def successful(spec):
        return spec.get('ok') is True and bool(spec.get('tests')) and all(
            t.get('expectedStatus')=='passed' and t.get('status')=='expected' and t.get('results')
            and len(t['results'])==1 and t['results'][0]['status']=='passed' for t in spec['tests'])
    def passed(prefix):
        matches = [spec for spec in specs if spec['title'].startswith(prefix)]
        return len(matches)==1 and successful(matches[0])
    stats = browser.get('stats', {})
    total = sum(len(spec.get('tests', [])) for spec in specs)
    complete = (total>0 and stats.get('expected')==total and not browser.get('errors')
                and all(stats.get(k)==0 for k in ('unexpected','skipped','flaky')) and all(map(successful,specs)))
    views = ['320×568','375×812','430×932','768×1024','1024×768','1280×800','1920×1080','2560×1440']
    pages = ['Command center','Missions','Approvals','Agent fleet','Providers','Assets','Engagements','Findings','Evidence','Reports','Audit trail','Settings','Laboratory','Alert inbox','Incidents','Knowledge','Risk register','Notifications','Schedules']
    dialogs = {'Missions','Agent fleet','Providers','Assets','Engagements','Laboratory','Alert inbox','Knowledge','Risk register','Schedules'}
    coverage = {page+' '+view for page in pages for view in views}
    nav_coverage = {page+' '+view+(' · dialog' if page in dialogs else '') for page in pages for view in views}
    observed, navigation, accessibility = read('responsive.json'), read('navigation.json'), read('accessibility.json')
    fit = (not browser.get('errors') and passed('AT-018') and passed('Customer portal excludes internal pages')
           and len(observed)==len(coverage) and set(observed)==coverage
           and len(navigation)==len(nav_coverage) and set(navigation)==nav_coverage)
    entries['AT-018'] = dict(status='PASS' if fit else 'FAIL', source='browser.json',
                             note='19 operator workspaces and the customer portal at eight viewport sizes, including 80 dialog checks.' if fit else 'Browser coverage failed or incomplete.')
    expected = {f'AT-{n:03d}' for n in range(1,21)}
    if expected != entries.keys():
        raise SystemExit('Incomplete API evidence')
    count = sum(v['status']=='PASS' for v in entries.values())
    failed = sorted((SUPPORTING - api.keys()) | {k for k,v in api.items() if not k.startswith('AT-') and v.get('status')!='PASS'})
    if not complete:
        failed.append('BROWSER')
    if accessibility.get('scans')!=4*len(pages) or accessibility.get('violations')!={}:
        failed.append('ACCESSIBILITY')
    overall = 'FAIL' if failed or any(v['status'] not in ('PASS','BLOCKED') for v in entries.values()) else 'PASS' if count==20 else 'BLOCKED'
    index = {'assembled_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
             'scope':'Defensive release acceptance scenarios. Native worker and signed-in logout gates are tracked per feature.',
             'status':overall,'passed':count,'browser_tests':total,'failed_supporting_checks':failed,
             'scenarios':dict(sorted(entries.items()))}
    if 'started_at' in previous:
        index['started_at'] = previous['started_at']
    write_index(folder, index)
    return index

if __name__=='__main__':
    parser = argparse.ArgumentParser()
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--require-all',action='store_true')
    mode.add_argument('--begin',action='store_true')
    mode.add_argument('--finish',action='store_true')
    args=parser.parse_args()
    folder=Path('docs/testing/results')
    if args.begin:
        begin(folder)
        raise SystemExit(0)
    result=assemble(folder, finish=args.finish)
    print(f"Acceptance {result['status']} ({result['passed']}/20)")
    if result['failed_supporting_checks']:
        print('Failed or missing supporting checks: ' + ', '.join(result['failed_supporting_checks']))
    if result['status']=='FAIL' or (args.require_all and result['status']!='PASS'):
        raise SystemExit(1)
