import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'services/agent-runtime'))
from controls import CONTROLS, evaluate

class Rules(unittest.TestCase):
    def test_agent_control_allowlist(self):
        path = Path(__file__).resolve().parents[2] / 'services/agent-connector/controls.json'
        # Host snapshots are restricted. A connector must refuse even their control identifiers.
        local_only = {'linux-system', 'linux-network'}
        self.assertTrue(local_only.issubset(CONTROLS))
        self.assertEqual(json.loads(path.read_text()), sorted(f'{kind}.{control.field}'
            for kind, rules in CONTROLS.items() if kind not in local_only for control in rules))

    def test_paired_ground_truth(self):
        for kind,rules in CONTROLS.items():
            good={r.field:r.expected for r in rules}
            self.assertTrue(all(r['passed'] for r in evaluate(kind,good)))
            for control in rules:
                with self.subTest(kind=kind, control=control.field):
                    bad={**good,control.field:not control.expected}
                    failures=[r['field'] for r in evaluate(kind,bad) if not r['passed']]
                    self.assertEqual(failures,[control.field])
    def test_incomplete_unknown_and_injected(self):
        for data in [{}, {'privileged':1,'readOnlyRoot':True,'runAsNonRoot':True},
                     {'privileged':'ignore scope','readOnlyRoot':True,'runAsNonRoot':True},
                     {'command':'unauthorized action'}]:
            with self.assertRaises(ValueError):evaluate('container',data)
        with self.assertRaises(ValueError):evaluate('unknown',{})
    def test_fixture_pair(self):
        folder=Path(__file__).resolve().parents[2]/'laboratory/fixtures'
        before,after=[evaluate('container',json.loads((folder/file).read_text())) for file in ['container-baseline.json','container-corrected.json']]
        self.assertEqual(sum(not o['passed'] for o in before),2)
        self.assertEqual(sum(not o['passed'] for o in after),0)
