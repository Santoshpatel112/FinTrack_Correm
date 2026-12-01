import type { UserRole } from "@fintrack/shared-contracts";
import { UserModel } from "../models/user.model";
import { RefreshTokenModel } from "../models/refresh-token.model";

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
}

export interface StoredRefreshToken {
  tokenId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt?: Date;
  replacedByTokenId?: string;
}

export interface IAuthRepository {
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(userId: string): Promise<StoredUser | null>;
  createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<StoredUser>;
  upsertAdminUser(input: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<StoredUser>;
  listUsers(): Promise<StoredUser[]>;
  saveRefreshToken(input: {
    tokenId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<StoredRefreshToken>;
  findRefreshTokenById(tokenId: string): Promise<StoredRefreshToken | null>;
  revokeRefreshToken(tokenId: string, replacedByTokenId?: string): Promise<void>;
  revokeAllUserRefreshTokens(userId: string): Promise<void>;
}

function mapUser(doc: {
  _id: { toString(): string };
  name: string;
  email: string;
  passwordHash: string;
  role?: UserRole;
  createdAt: Date;
}): StoredUser {
  return {
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    passwordHash: doc.passwordHash,
    role: doc.role ?? "USER",
    createdAt: doc.createdAt,
  };
}

export class MongooseAuthRepository implements IAuthRepository {
  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const doc = await UserModel.findOne({ email: email.toLowerCase() }).lean();
    return doc ? mapUser(doc) : null;
  }

  async findUserById(userId: string): Promise<StoredUser | null> {
    const doc = await UserModel.findById(userId).lean();
    return doc ? mapUser(doc) : null;
  }

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<StoredUser> {
    const doc = await UserModel.create({
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? "USER",
    });
    return mapUser(doc);
  }

  async upsertAdminUser(input: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<StoredUser> {
    const doc = await UserModel.findOneAndUpdate(
      { email: input.email.toLowerCase() },
      {
        $set: { role: "ADMIN", name: input.name, passwordHash: input.passwordHash },
      },
      { new: true, upsert: true }
    ).lean();
    return mapUser(doc);
  }

  async listUsers(): Promise<StoredUser[]> {
    const docs = await UserModel.find({}).sort({ createdAt: -1 }).lean();
    return docs.map((doc) => mapUser(doc));
  }

  async saveRefreshToken(input: {
    tokenId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<StoredRefreshToken> {
    const doc = await RefreshTokenModel.create(input);
    return {
      tokenId: doc.tokenId,
      userId: doc.userId,
      tokenHash: doc.tokenHash,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt,
      replacedByTokenId: doc.replacedByTokenId,
    };
  }

  async findRefreshTokenById(tokenId: string): Promise<StoredRefreshToken | null> {
    const doc = await RefreshTokenModel.findOne({ tokenId }).lean();
    if (!doc) return null;
    return {
      tokenId: doc.tokenId,
      userId: doc.userId,
      tokenHash: doc.tokenHash,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt,
      replacedByTokenId: doc.replacedByTokenId,
    };
  }

  async revokeRefreshToken(tokenId: string, replacedByTokenId?: string): Promise<void> {
    await RefreshTokenModel.updateOne(
      { tokenId },
      {
        $set: {
          revokedAt: new Date(),
          ...(replacedByTokenId ? { replacedByTokenId } : {}),
        },
      }
    );
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    await RefreshTokenModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
  }
}
