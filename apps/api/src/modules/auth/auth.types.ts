export interface AuthUser {
  id: string;
  email: string;
  passwordHash: string;
  mustChangePassword?: boolean;
}
export interface StoredSession {
  tokenHash: string;
  userId: string;
  activeOrganizationId: string | null;
  expiresAt: Date;
}
export interface Membership {
  organizationId: string;
  name: string;
  roleId: string;
  roleName: string;
  roleKey?: string | null;
}
export interface TenantContext extends Membership {
  enabled: string[];
  grants: string[];
}
export interface AuthStore {
  findUser(email: string): Promise<AuthUser | null>;
  getUser(id: string): Promise<AuthUser | null>;
  register(user: AuthUser, session: StoredSession): Promise<boolean>;
  insertSession(
    session: StoredSession,
    expectedPasswordHash?: string,
  ): Promise<void | boolean>;
  findSession(hash: string): Promise<StoredSession | null>;
  deleteSession(hash: string): Promise<void>;
  changePassword?(
    userId: string,
    oldHash: string,
    newHash: string,
    session: StoredSession,
  ): Promise<boolean>;
  requestRecovery?(email: string): Promise<void>;
  pendingRecoveries?(): Promise<
    { id: string; email: string; requestedAt: Date }[]
  >;
  resetRequested?(
    actor: { id: string; sessionHash: string },
    targetId: string,
    passwordHash: string,
  ): Promise<void>;
  listMemberships(userId: string): Promise<Membership[]>;
  listOrganizations?(): Promise<
    { organizationId: string; name: string; ownerEmail: string }[]
  >;
  getTenant(
    userId: string,
    organizationId: string,
  ): Promise<TenantContext | null>;
  createOrganization(
    userId: string,
    sessionHash: string,
    name: string,
    owner?: {
      email: string;
      passwordHash?: string;
      firstName?: string;
      lastName?: string;
    },
  ): Promise<Membership>;
  switchOrganization(
    userId: string,
    sessionHash: string,
    organizationId: string,
  ): Promise<boolean>;
}
