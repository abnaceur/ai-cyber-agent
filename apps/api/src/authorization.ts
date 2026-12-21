import {CanActivate,ExecutionContext,ForbiddenException,Injectable,SetMetadata} from '@nestjs/common';
import type {Request} from 'express';
import {requirePermission,who} from './store';

// Every route declares its access rule. The guard runs before validation and handler code.
// A route without a declaration is refused, so new endpoints fail closed.
export const ACCESS='aegis:access';
export type Access={kind:'public'}|{kind:'session'}|{kind:'permission',permission:string};
/** Unauthenticated route that performs its own credential check (login, setup, worker bearer, health). */
export const Public=()=>SetMetadata(ACCESS,{kind:'public'} satisfies Access);
/** Any signed-in member of the current organization. */
export const Session=()=>SetMetadata(ACCESS,{kind:'session'} satisfies Access);
/** A signed-in member whose role grants this permission. Handlers may apply stricter checks. */
export const Permit=(permission:string)=>SetMetadata(ACCESS,{kind:'permission',permission} satisfies Access);

export function declaredAccess(handler:Function,controller:Function):Access|undefined{
 return Reflect.getMetadata(ACCESS,handler)??Reflect.getMetadata(ACCESS,controller);
}
@Injectable()
export class AccessGuard implements CanActivate{
 async canActivate(context:ExecutionContext){
  const access=declaredAccess(context.getHandler(),context.getClass());
  if(!access)throw new ForbiddenException('Route access is not declared');
  if(access.kind==='public')return true;
  const identity=await who(context.switchToHttp().getRequest<Request>());
  if(access.kind==='permission')requirePermission(identity,access.permission);
  return true;
 }
}
