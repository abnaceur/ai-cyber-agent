const {permits, passwordHash, equal, cookie} = require('../../apps/api/dist/store');
const {executive, compliance} = require('../../apps/api/dist/report-sections');
const identity = role => ({role});

test.each(['CUSTOMER_VIEWER','CUSTOMER_ADMIN','AGENT_OPERATOR','SECURITY_ANALYST'])(
  '%s cannot authorize mission execution or global recovery', role => {
    expect(permits(identity(role),'mission.approve')).toBe(false);
    expect(permits(identity(role),'system.emergency_stop')).toBe(false);
  });
test('customer authority and analyst evidence review use distinct permission checks', () => {
  expect(permits(identity('CUSTOMER_ADMIN'),'grant.issue')).toBe(true);
  expect(permits(identity('SECURITY_REVIEWER'),'finding.review')).toBe(true);
  expect(permits(identity('SECURITY_REVIEWER'),'grant.issue')).toBe(false);
  expect(permits(identity('SUPER_ADMIN'),'unknown')).toBe(false);
});
test('password storage uses fresh salts and session cookies have browser protections', async () => {
  const first=await passwordHash('example test password'), second=await passwordHash('example test password');
  expect(first).not.toBe(second);
  expect(equal(first,await passwordHash('example test password', first.split('.')[0]))).toBe(true);
  expect(cookie('0'.repeat(64))).toMatch(/HttpOnly; Secure; SameSite=Strict/);
});
test('an unreviewed observation never enters confirmed executive priorities', () => {
  const result=executive([{rule:'a.x',passed:false,state:'PENDING_REVIEW',severity:'HIGH'}]);
  expect(result.confirmed_gaps).toBe(0);expect(result.awaiting_review).toBe(1);expect(result.priorities).toEqual([]);
});
test('an unassessed control carries no invented evidence', () => {
  const result=compliance({observations:[],evidence_id:'current'}, {network:[{field:'defaultDenyIngress',expected:true}]});
  expect(result.controls).toEqual([{rule:'network.defaultDenyIngress',result:'UNASSESSED',expected:true,evidence_id:null}]);
});

test('evidence takes precedence when a local model recommends reviewing only passing controls',()=>{
  const {reviewMessage}=require('../../apps/api/dist/intelligence');
  expect(reviewMessage('review_passes',[{passed:true},{passed:false}])).toContain('Recommendation rejected');
  expect(reviewMessage('review_gaps',[{passed:true}])).toContain('0 of 1 observed settings have gaps');
  expect(reviewMessage('review_gaps',[{passed:false}])).toContain('Review observed gaps');
});
