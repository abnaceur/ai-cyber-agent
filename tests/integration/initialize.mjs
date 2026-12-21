// Initializes a fresh disposable installation with the acceptance administrator, for focused browser runs.
import {Client,creds} from './helpers.mjs';
const admin=new Client();
if(!(await admin.ok('auth/status')).configured)await admin.ok('auth/setup',{...creds,organization:'Browser laboratory',token:process.env.BOOTSTRAP_TOKEN});
await admin.ok('auth/login',creds);console.log('Installation initialized');
