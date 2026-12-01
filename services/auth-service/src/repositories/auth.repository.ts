import { UserModel } from "../models/user.model";
import { RefreshTokenModel } from "../models/refresh-token.model";

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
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
  createUser(input: { name: string; email: string; passwordHash: string }): Promise<StoredUser>;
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

export class MongooseAuthRepository implements IAuthRepository {
  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const doc = await UserModel.findOne({ email: email.toLowerCase() }).lean();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      name: doc.name,
      email: doc.email,
      passwordHash: doc.passwordHash,
      createdAt: doc.createdAt,
    };
  }

  async findUserById(userId: string): Promise<StoredUser | null> {
    const doc = await UserModel.findById(userId).lean();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      name: doc.name,
      email: doc.email,
      passwordHash: doc.passwordHash,
      createdAt: doc.createdAt,
    };
  }

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<StoredUser> {
    const doc = await UserModel.create({
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
    });
    return {
      id: doc._id.toString(),
      name: doc.name,
      email: doc.email,
      passwordHash: doc.passwordHash,
      createdAt: doc.createdAt,
    };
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
