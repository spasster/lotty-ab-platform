import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import type { RequestWithUser } from '../decorators/current-user.decorator';

@Injectable()
export class ViewerBlockGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user;

    if (!user) {
      return false;
    }

    // Viewer can only read (GET)
    if (user.role === 'viewer' && request.method !== 'GET') {
      throw new ForbiddenException('Viewer role has read-only access');
    }

    return true;
  }
}
