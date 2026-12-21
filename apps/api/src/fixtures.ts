// Public, inert settings shipped as the reproducible training corpus. Granting lab
// scope authorizes analysis of these boolean values only, never a named endpoint.
const lab:Record<string,Record<string,boolean>[]>={
 container:[{privileged:true,readOnlyRoot:false,runAsNonRoot:true},{privileged:false,readOnlyRoot:true,runAsNonRoot:true}],
 identity:[{mfaRequired:true,sharedAccounts:false}],
 storage:[{publicRead:true,encrypted:true,versioning:true}],
 database:[{tlsRequired:true,auditLogging:false}]
};
export function matchesFixture(kind:string,settings:Record<string,boolean>){
 return lab[kind]?.some(sample=>Object.keys(settings).length===Object.keys(sample).length&&Object.entries(sample).every(([k,v])=>settings[k]===v))??false
}
