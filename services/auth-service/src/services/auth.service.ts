import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import type {
  AdminUsersResponse,
  AuthResponse,
  AuthTokenPair,
  LoginInput,
  RegisterInput,
  UserProfile,
} from "@fintrack/shared-contracts";
import type { AuthEnv } from "../config/env";
import type { IAuthRepository, StoredUser } from "../repositories/auth.repository";
import { AppError } from "../utils/app-error";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../utils/jwt";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function toUserProfile(user: StoredUser): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

export class AuthService {
  constructor(
    private readonly authRepository: IAuthRepository,
    private readonly env: AuthEnv
  ) {}

  async registerUser(input: RegisterInput): Promise<AuthResponse> {
    const existingUser = await this.authRepository.findUserByEmail(input.email);
    if (existingUser) {
      throw new AppError(409, "An account with this email already exists", [
        { field: "email", message: "Email is already registered" },
      ]);
    }

    const passwordHash = await bcrypt.hash(input.password, this.env.BCRYPT_SALT_ROUNDS);
    const createdUser = await this.authRepository.createUser({
      name: input.name,
      email: input.email,
      passwordHash,
      role: "USER",
    });

    const tokens = await this.issueTokenPair(createdUser);
    return {
      user: toUserProfile(createdUser),
      tokens,
    };
  }

  async loginUser(input: LoginInput): Promise<AuthResponse> {
    const user = await this.authRepository.findUserByEmail(input.email);
    if (!user) {
      throw new AppError(401, "Invalid email or password");
    }

    const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new AppError(401, "Invalid email or password");
    }

    const tokens = await this.issueTokenPair(user);
    return {
      user: toUserProfile(user),
      tokens,
    };
  }

  async rotateRefreshToken(rawRefreshToken: string): Promise<AuthResponse> {
    const claims = verifyRefreshToken(rawRefreshToken, this.env.JWT_REFRESH_SECRET);
    const storedToken = await this.authRepository.findRefreshTokenById(claims.jti);

    if (!storedToken) {
      throw new AppError(401, "Refresh token is invalid or has expired");
    }

    // Reuse detection: if an already-revoked refresh token is presented,
    // revoke all active sessions for this user to protect the account.
    if (storedToken.revokedAt) {
      await this.authRepository.revokeAllUserRefreshTokens(storedToken.userId);
      throw new AppError(401, "Refresh token reuse detected. Please log in again.");
    }

    if (storedToken.expiresAt.getTime() <= Date.now()) {
      await this.authRepository.revokeRefreshToken(storedToken.tokenId);
      throw new AppError(401, "Refresh token has expired");
    }

    if (storedToken.tokenHash !== hashToken(rawRefreshToken)) {
      throw new AppError(401, "Refresh token is invalid");
    }

    const user = await this.authRepository.findUserById(storedToken.userId);
    if (!user) {
      throw new AppError(401, "Account no longer exists");
    }

    const nextTokens = await this.issueTokenPair(user, storedToken.tokenId);
    return {
      user: toUserProfile(user),
      tokens: nextTokens,
    };
  }

  async logoutUser(rawRefreshToken: string): Promise<void> {
    try {
      const claims = verifyRefreshToken(rawRefreshToken, this.env.JWT_REFRESH_SECRET);
      await this.authRepository.revokeRefreshToken(claims.jti);
    } catch {
      // Logout remains idempotent even if token is already expired or invalid
    }
  }

  async getUserProfile(userId: string): Promise<UserProfile> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new AppError(404, "User profile not found");
    }
    return toUserProfile(user);
  }

  async listUsersForAdmin(): Promise<AdminUsersResponse> {
    const storedUsers = await this.authRepository.listUsers();
    const users = storedUsers.map((user) => toUserProfile(user));
    return {
      users,
      totalUsers: users.length,
    };
  }

  async ensureBootstrapAdmin(): Promise<void> {
    if (!this.env.ADMIN_BOOTSTRAP_EMAIL || !this.env.ADMIN_BOOTSTRAP_PASSWORD) {
      return;
    }
    const passwordHash = await bcrypt.hash(
      this.env.ADMIN_BOOTSTRAP_PASSWORD,
      this.env.BCRYPT_SALT_ROUNDS
    );
    await this.authRepository.upsertAdminUser({
      name: this.env.ADMIN_BOOTSTRAP_NAME,
      email: this.env.ADMIN_BOOTSTRAP_EMAIL,
      passwordHash,
    });
  }

  private async issueTokenPair(
    user: StoredUser,
    previousTokenId?: string
  ): Promise<AuthTokenPair> {
    const accessToken = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
      this.env.JWT_ACCESS_SECRET,
      this.env.JWT_ACCESS_EXPIRES_IN
    );

    const { token: refreshToken, tokenId, expiresAt } = signRefreshToken(
      user.id,
      this.env.JWT_REFRESH_SECRET,
      this.env.JWT_REFRESH_EXPIRES_IN
    );

    if (previousTokenId) {
      await this.authRepository.revokeRefreshToken(previousTokenId, tokenId);
    }

    await this.authRepository.saveRefreshToken({
      tokenId,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt,
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.env.JWT_ACCESS_EXPIRES_IN,
    };
  }
}
