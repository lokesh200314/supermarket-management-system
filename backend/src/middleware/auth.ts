import { NextFunction, Request, Response } from 'express';
import { count, eq } from 'drizzle-orm';
import { adminAuth } from '../config/firebaseAdmin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  getPermissionsForRole,
  hasPermission,
  PermissionKey,
  RoleKey,
} from '../rbac/permissions.ts';
import { ServiceError } from '../services/supermarketService.ts';
import {
  createLocalAuthToken,
  isLocalAuthToken,
  verifyLocalAuthToken,
  verifyPassword,
} from '../utils/localAuth.ts';

export interface AuthenticatedDbUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: RoleKey;
  status: string;
  permissions: PermissionKey[];
}

export interface AuthRequest extends Request {
  dbUser?: AuthenticatedDbUser;
}

function toAuthenticatedDbUser(
  row: typeof users.$inferSelect
): AuthenticatedDbUser {
  return {
    id: row.id,
    uid: row.uid,
    name: row.name,
    email: row.email,
    role: row.role as RoleKey,
    status: row.status,
    permissions: getPermissionsForRole(row.role),
  };
}

async function resolveInitialRole(): Promise<RoleKey> {
  const totalRes = await db.select({ total: count() }).from(users);
  const totalUsers = Number(totalRes[0]?.total ?? 0);
  return totalUsers === 0 ? 'owner' : 'cashier';
}

async function syncFirebaseUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<AuthenticatedDbUser> {
  const cleanEmail = email.toLowerCase().trim();
  const cleanName =
    displayName?.trim() ||
    cleanEmail.split('@')[0].replace(/[._-]/g, ' ') ||
    'Store Staff';

  try {
    // 1. Existing user matched by Firebase UID — PostgreSQL role is authoritative
    const existingByUid = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existingByUid.length > 0) {
      const current = existingByUid[0];
      const needsEmailSync = current.email !== cleanEmail;
      const needsNameSync = !current.name && Boolean(cleanName);

      const row =
        needsEmailSync || needsNameSync
          ? (
              await db
                .update(users)
                .set({
                  email: cleanEmail,
                  name: current.name || cleanName,
                })
                .where(eq(users.id, current.id))
                .returning()
            )[0]
          : current;

      return toAuthenticatedDbUser(row);
    }

    // 2. Pre-assigned staff account matched by email — bind Firebase UID and keep assigned role
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (existingByEmail.length > 0) {
      const invited = existingByEmail[0];
      const updated = await db
        .update(users)
        .set({
          uid,
          name: invited.name || cleanName,
        })
        .where(eq(users.id, invited.id))
        .returning();

      return toAuthenticatedDbUser(updated[0]);
    }

    // 3. Brand-new Google sign-in: first user bootstraps as Owner; others default to Cashier
    const initialRole = await resolveInitialRole();

    const inserted = await db
      .insert(users)
      .values({
        uid,
        name: cleanName,
        email: cleanEmail,
        role: initialRole,
        status: 'active',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: cleanEmail },
      })
      .returning();

    return toAuthenticatedDbUser(inserted[0]);
  } catch (error) {
    console.error('Failed to synchronize user profile:', error);
    throw new Error('Unable to synchronize account profile.', { cause: error });
  }
}

/** Authenticate an existing staff account using email and password. */
export async function loginWithEmailPassword(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AuthenticatedDbUser }> {
  const cleanEmail = input.email.toLowerCase().trim();

  const existingRows = await db
    .select()
    .from(users)
    .where(eq(users.email, cleanEmail))
    .limit(1);

  if (existingRows.length === 0) {
    throw new ServiceError('Invalid email or password.', 401);
  }

  const row = existingRows[0];
  if (!row.passwordHash) {
    throw new ServiceError(
      'This account uses Google Sign-In and has no password set. Please continue with Google.',
      401
    );
  }

  if (!verifyPassword(input.password, row.passwordHash)) {
    throw new ServiceError('Invalid email or password.', 401);
  }

  if (row.status !== 'active') {
    throw new ServiceError(
      'Account is deactivated. Contact the store owner.',
      403
    );
  }

  const user = toAuthenticatedDbUser(row);
  const token = createLocalAuthToken({
    userId: row.id,
    uid: row.uid,
    email: row.email,
  });
  return { token, user };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required. Please sign in.',
    });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Missing bearer token.',
    });
  }

  if (isLocalAuthToken(token)) {
    const payload = verifyLocalAuthToken(token);
    if (!payload) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired authentication session.',
      });
    }

    try {
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);

      if (rows.length === 0 || rows[0].uid !== payload.uid) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired authentication session.',
        });
      }

      const dbUser = toAuthenticatedDbUser(rows[0]);
      if (dbUser.status !== 'active') {
        return res.status(403).json({
          success: false,
          message: 'Account is deactivated. Contact the store owner.',
        });
      }

      req.dbUser = dbUser;
      return next();
    } catch (error) {
      console.error('Local auth verification failed:', error);
      return res.status(500).json({
        success: false,
        message: 'Unable to verify authentication session.',
      });
    }
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || `${decoded.uid}@store.local`;
    const dbUser = await syncFirebaseUser(decoded.uid, email, decoded.name);

    if (dbUser.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated. Contact the store owner.',
      });
    }

    req.dbUser = dbUser;
    return next();
  } catch (error) {
    console.error('Firebase token verification failed:', error);
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authentication session.',
    });
  }
};

export const requirePermission = (permission: PermissionKey) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!hasPermission(req.dbUser.role, permission)) {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions for this operation.',
      });
    }

    return next();
  };
};
