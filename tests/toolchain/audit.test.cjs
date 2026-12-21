const {createHmac,randomBytes,randomUUID} = require('node:crypto');
const {eventMac} = require('../../apps/api/dist/audit-format');

describe('audit record encoding',()=>{
 const key=randomBytes(32).toString('hex');
 const previous=process.env.AUDIT_KEY;
 beforeAll(()=>{process.env.AUDIT_KEY=key});
 afterAll(()=>{if(previous===undefined)delete process.env.AUDIT_KEY;else process.env.AUDIT_KEY=previous});
 const row={id:randomUUID(),seq:'9007199254740993',org:randomUUID(),actor:null,action:'mission.completed',
  subject:randomUUID(),created_at:new Date('2026-12-01T12:34:56.789Z'),previous:'genesis',hash_version:2,correlation_id:randomUUID()};
 test('legacy records retain the exact original encoding',()=>{
  const original=[row.org,null,row.action,row.subject,row.created_at.toISOString(),row.previous];
  expect(eventMac({...row,hash_version:1,correlation_id:null})).toBe(createHmac('sha256',key).update(JSON.stringify(original)).digest('hex'));
 });
 test.each([['id',randomUUID()],['seq','9007199254740992'],['correlation_id',randomUUID()]])('version two binds %s',(field,value)=>{
  expect(eventMac({...row,[field]:value})).not.toBe(eventMac(row));
 });
});
