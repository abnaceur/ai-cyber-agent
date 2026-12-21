"""Evaluate the versioned deterministic control catalog on paired boolean fixtures."""
import datetime
import hashlib
import json
import sys
from pathlib import Path
sys.path.insert(0,'services/agent-runtime')
from controls import CONTROLS,evaluate
tp=fp=tn=fn=0
pairs=[]
for kind,rules in CONTROLS.items():
    good={r.field:r.expected for r in rules}
    for change in [None,*good.keys()]:
        sample=good.copy()
        if change:sample[change]=not sample[change]
        pairs.append([kind,sample,change])
        for observation in evaluate(kind,sample):
            target=observation['field']==change
            predicted=not observation['passed']
            tp+=int(target and predicted)
            fp+=int(not target and predicted)
            tn+=int(not target and not predicted)
            fn+=int(target and not predicted)
result={'runtime':'Python deterministic snapshot.v1','model':None,'dataset':'paired-boolean-v1',
        'dataset_sha256':hashlib.sha256(json.dumps(pairs,sort_keys=True).encode()).hexdigest(),'snapshots':len(pairs),
        'true_positive':tp,'false_positive':fp,'true_negative':tn,'false_negative':fn,'executed_at':datetime.datetime.now(datetime.timezone.utc).isoformat()}
Path('docs/testing/results/benchmark.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
