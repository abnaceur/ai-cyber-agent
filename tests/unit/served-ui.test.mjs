import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assetsIn,compare} from '../integration/served-ui.mjs';

test('installed build check detects stale, missing and unexpected files without printing their contents',()=>{
 const current={'app.js':'current','layout.css':'also-current'};
 assert.deepEqual(compare('web',current,{...current}),{files:2,all_matched:true});
 for(const stale of [{},{'app.js':'current'},{...current,'extra.js':'private'},{...current,'app.js':'private'}])
  assert.throws(()=>compare('web',current,stale),e=>e.message.includes('web')&&!e.message.includes('private'));
 assert.throws(()=>compare('web',{},{}));
});

test('only local static bundle paths can reach the installed build comparison',()=>{
 const html='<script src="/_next/static/page.js"></script><link href="/_next/static/style.css?v=2">';
 assert.deepEqual(assetsIn(html+html),['/_next/static/page.js','/_next/static/style.css']);
 assert.throws(()=>assetsIn('<script src="/_next/static/page.js"></script>'));
 for(const invalid of ['../','%2e%2e/','%2E%2e%2F','bad%5c','bad%00'])
  assert.throws(()=>assetsIn(html+'<script src="/_next/static/'+invalid+'other.js"></script>'));
});
