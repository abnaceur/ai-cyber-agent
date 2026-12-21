import {afterEach, expect, it, vi} from 'vitest';
import {api, keys, pages, pretty} from '../../apps/web/app/client';

afterEach(()=>vi.unstubAllGlobals());
it('reads the workspace using the same-origin session and bypasses cached responses',async()=>{
 const call=vi.fn().mockResolvedValue(Response.json({ok:true}));vi.stubGlobal('fetch',call);
 await expect(api('workspace')).resolves.toEqual({ok:true});
 expect(call).toHaveBeenCalledWith('/api/v1/workspace',expect.objectContaining({method:'GET',credentials:'same-origin',cache:'no-store'}));
});
it('posts only the supplied request body and surfaces a server denial',async()=>{
 const call=vi.fn().mockResolvedValue(Response.json({message:'Scope expired'},{status:403}));vi.stubGlobal('fetch',call);
 await expect(api('missions',{title:'Review'})).rejects.toThrow('Scope expired');
 expect(call.mock.calls[0][1]).toMatchObject({method:'POST',body:'{"title":"Review"}',headers:{'X-Aegis-Request':'1'}});
});
it('maps each navigable page to a data collection or a dedicated view',()=>{
 expect(new Set(pages).size).toBe(pages.length);
 for(const name of pages)expect(Object.hasOwn(keys,name)).toBe(true);
 expect(pretty('AWAITING_APPROVAL')).toBe('Awaiting approval');
});
