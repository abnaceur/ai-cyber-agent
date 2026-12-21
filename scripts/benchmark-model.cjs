// Pipe into the API container. The fixed synthetic dataset contains no tenant records.
const {summarizeControls} = require('./apps/api/dist/providers');
const {createHash} = require('node:crypto');
const timer = require('node:perf_hooks').performance;

async function main(){
  const model=process.argv[2];
  if(!model)throw Error('Select an installed Ollama model');
  const origin=process.env.LOCAL_MODEL_URL;
  const available=await (await fetch(origin+'/api/tags')).json();
  const selected=available.models.find(candidate=>candidate.name===model);
  if(!selected)throw Error('Model must already be installed');
  const version=await (await fetch(origin+'/api/version')).json();
  const catalog=await (await fetch(process.env.RUNTIME_URL+'/catalog')).json();
  const groups=Object.entries(catalog).sort(([a],[b])=>a.localeCompare(b));
  const dataset=Array.from({length:100},(_,i)=>{
    const [group,rules]=groups[Math.floor(i/2)%groups.length];
    const gap=i%2 ? Math.floor(i/(2*groups.length))%rules.length : -1;
    const rows=rules.map((rule,index)=>({rule:group+'.'+rule.field,passed:index!==gap}));
    if(i%4>=2)rows.reverse();
    return rows;
  });
  const started=new Date().toISOString();
  const latency=[];let valid=0,correct=0,failed=0;
  for(const rows of dataset){
    const before=timer.now();
    try {
      const output=await summarizeControls('local-ollama',model,rows);
      valid++;
      if(output.next_step===(rows.some(r=>!r.passed)?'review_gaps':'review_passes'))correct++;
    } catch {failed++}
    latency.push(Math.round(timer.now()-before));
  }
  latency.sort((a,b)=>a-b);
  console.log(JSON.stringify({model,digest:selected.digest,ollama_version:version.version,started_at:started,
    completed_at:new Date().toISOString(),dataset:'balanced-snapshot-outcomes-v1',dataset_sha256:createHash('sha256').update(JSON.stringify(dataset)).digest('hex'),
    settings:{temperature:0,num_ctx:1024,num_predict:48,num_thread:2},attempts:dataset.length,
    schema_valid:valid,expected_recommendation:correct,failed_calls:failed,latency_ms:{p50:latency[49],p95:latency[94],max:latency[99]}},null,2));
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
