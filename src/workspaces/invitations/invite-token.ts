import { createHash, randomBytes } from 'node:crypto';
import type { InvitationEntity } from './entities/invitation.entity';

const INVITE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashInviteToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/* The token goes to the inviter once; only its hash is stored. */
export function createInviteToken() {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    tokenHash: hashInviteToken(token),
    tokenExpiresAt: new Date(Date.now() + INVITE_LINK_TTL_MS),
  };
}

export function isInviteTokenValid(
  invitation: Pick<InvitationEntity, 'tokenHash' | 'tokenExpiresAt'>,
  token?: string,
) {
  return (
    !!token &&
    !!invitation.tokenExpiresAt &&
    invitation.tokenExpiresAt > new Date() &&
    invitation.tokenHash === hashInviteToken(token)
  );
}
