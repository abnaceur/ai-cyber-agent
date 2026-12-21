import type {Usage} from './providers';
import type {Tx} from './store';

// Abort in-process requests immediately. Publication also checks durable generations across replicas.
const reviews = new Map<AbortController, {org:string, mission:string|null, provider:string}>();
export function trackReview(controller:AbortController, org:string, mission:string|null, provider:string) {
 reviews.set(controller, {org, mission, provider});
}
export function forgetReview(controller:AbortController) { reviews.delete(controller); }
export function activeReviews(org:string, mission?:string) {
 return [...reviews].filter(([,r]) => r.org === org && (!mission || r.mission === mission));
}
export function interruptProviders(org:string,ids:string[]){
 for(const [controller,r] of activeReviews(org))if(ids.includes(r.provider))controller.abort();
}

type Outcome='COMPLETED'|'REFUSED'|'FAILED'|'CANCELLED';
export async function finishReview(c:Tx,id:string,outcome:Outcome,u?:Usage){
 const r=await c.query(`WITH done AS (
   DELETE FROM review_request WHERE id=$1 AND ($2<>'COMPLETED' OR created_at>clock_timestamp()-interval '2 minutes') RETURNING *
  ) INSERT INTO agent_usage(id,org,provider_id,provider_name,agent_kind,location,mission_id,model,outcome,input_tokens,output_tokens,cost_usd,duration_ms)
  SELECT id,org,provider_id,provider_name,agent_kind,location,mission_id,model,$2,$3,$4,$5,
    COALESCE($6::int,GREATEST(0,LEAST(2147483647,extract(epoch FROM clock_timestamp()-created_at)*1000))::int) FROM done`,
   [id,outcome,u?.input_tokens??null,u?.output_tokens??null,u?.cost_usd??null,u?.duration_ms??null]);
 return r.rowCount===1;
}

// The connector and API both time out before this point. Never retry a model call after a crash.
export async function expireReviews(c:Tx) {
 const stale=await c.query("SELECT id FROM review_request WHERE created_at<=now()-interval '2 minutes' ORDER BY created_at LIMIT 32");
 for(const {id} of stale.rows)await finishReview(c,id,'CANCELLED');
}
