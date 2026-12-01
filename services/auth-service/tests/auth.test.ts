import { randomUUID } from "node:crypto";
import request from "supertest";
import type { UserRole } from "@fintrack/shared-contracts";
import { createAuthAppWithService } from "../src/app";
import { loadAuthEnv } from "../src/config/env";
import type {
  IAuthRepository,
  StoredRefreshToken,
  StoredUser,
} from "../src/repositories/auth.repository";

class InMemoryAuthRepository implements IAuthRepository {
  private readonly users = new Map<string, StoredUser>();
  private readonly refreshTokens = new Map<string, StoredRefreshToken>();

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === normalized) return user;
    }
    return null;
  }

  async findUserById(userId: string): Promise<StoredUser | null> {
    return this.users.get(userId) ?? null;
  }

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<StoredUser> {
    const user: StoredUser = {
      id: randomUUID(),
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? "USER",
      createdAt: new Date(),
    };
    this.users.set(user.id, user);
    return user;
  }

  async upsertAdminUser(input: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<StoredUser> {
    const existing = await this.findUserByEmail(input.email);
    const user: StoredUser = {
      id: existing?.id ?? randomUUID(),
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: "ADMIN",
      createdAt: existing?.createdAt ?? new Date(),
    };
    this.users.set(user.id, user);
    return user;
  }

  async listUsers(): Promise<StoredUser[]> {
    return Array.from(this.users.values());
  }

  async saveRefreshToken(input: {
    tokenId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<StoredRefreshToken> {
    const record: StoredRefreshToken = { ...input };
    this.refreshTokens.set(record.tokenId, record);
    return record;
  }

  async findRefreshTokenById(tokenId: string): Promise<StoredRefreshToken | null> {
    return this.refreshTokens.get(tokenId) ?? null;
  }

  async revokeRefreshToken(tokenId: string, replacedByTokenId?: string): Promise<void> {
    const existing = this.refreshTokens.get(tokenId);
    if (!existing) return;
    existing.revokedAt = new Date();
    if (replacedByTokenId) {
      existing.replacedByTokenId = replacedByTokenId;
    }
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    for (const token of this.refreshTokens.values()) {
      if (token.userId === userId && !token.revokedAt) {
        token.revokedAt = new Date();
      }
    }
  }
}

describe("Auth Service API", () => {
  const env = loadAuthEnv({
    NODE_ENV: "test",
    ADMIN_BOOTSTRAP_EMAIL: "admin@fintrack.in",
    ADMIN_BOOTSTRAP_PASSWORD: "AdminPassword@123",
  });

  function buildTestApp() {
    const repository = new InMemoryAuthRepository();
    return createAuthAppWithService({ env, repository });
  }

  it("GET /health returns service name and ok status", async () => {
    const { app } = buildTestApp();
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      service: "auth-service",
      status: "ok",
    });
  });

  it("POST /register validates input and returns consistent error shape", async () => {
    const { app } = buildTestApp();
    const res = await request(app).post("/register").send({
      name: "A",
      email: "invalid-email",
      password: "123",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe("Validation failed");
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("POST /register creates a user, hashes password, and rejects duplicate email", async () => {
    const { app } = buildTestApp();
    const payload = {
      name: "Priya Sharma",
      email: "priya@example.com",
      password: "StrongPassword@123",
    };

    const registerRes = await request(app).post("/register").send(payload);
    expect(registerRes.status).toBe(201);
    expect(registerRes.body.success).toBe(true);
    expect(registerRes.body.data.user.email).toBe("priya@example.com");
    expect(registerRes.body.data.user.role).toBe("USER");
    expect(registerRes.body.data.user.passwordHash).toBeUndefined();
    expect(registerRes.body.data.tokens.accessToken).toBeDefined();
    expect(registerRes.body.data.tokens.refreshToken).toBeDefined();

    const duplicateRes = await request(app).post("/register").send(payload);
    expect(duplicateRes.status).toBe(409);
    expect(duplicateRes.body.success).toBe(false);
  });

  it("POST /login succeeds with valid credentials and fails with invalid password", async () => {
    const { app } = buildTestApp();
    await request(app).post("/register").send({
      name: "Rohan Verma",
      email: "rohan@example.com",
      password: "ValidPassword@123",
    });

    const badLogin = await request(app).post("/login").send({
      email: "rohan@example.com",
      password: "WrongPassword",
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.success).toBe(false);

    const goodLogin = await request(app).post("/login").send({
      email: "rohan@example.com",
      password: "ValidPassword@123",
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.data.tokens.accessToken).toBeDefined();
  });

  it("POST /login validates missing fields", async () => {
    const { app } = buildTestApp();
    const res = await request(app).post("/login").send({
      email: "not-an-email",
      password: "",
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
  });

  it("POST /refresh rotates refresh tokens and revokes sessions on token reuse", async () => {
    const { app } = buildTestApp();
    const registerRes = await request(app).post("/register").send({
      name: "Kiran Nair",
      email: "kiran@example.com",
      password: "SecurePassword@123",
    });

    const firstRefreshToken = registerRes.body.data.tokens.refreshToken as string;

    const refreshRes = await request(app)
      .post("/refresh")
      .send({ refreshToken: firstRefreshToken });
    expect(refreshRes.status).toBe(200);
    const secondRefreshToken = refreshRes.body.data.tokens.refreshToken as string;
    expect(secondRefreshToken).not.toBe(firstRefreshToken);

    // Reusing the rotated first refresh token must trigger reuse detection
    const reuseRes = await request(app)
      .post("/refresh")
      .send({ refreshToken: firstRefreshToken });
    expect(reuseRes.status).toBe(401);

    // The second refresh token should now also be revoked
    const revokedSecondRes = await request(app)
      .post("/refresh")
      .send({ refreshToken: secondRefreshToken });
    expect(revokedSecondRes.status).toBe(401);
  });

  it("GET /me returns authenticated profile and rejects missing token", async () => {
    const { app } = buildTestApp();
    const unauthRes = await request(app).get("/me");
    expect(unauthRes.status).toBe(401);

    const registerRes = await request(app).post("/register").send({
      name: "Ananya Iyer",
      email: "ananya@example.com",
      password: "SecurePassword@123",
    });

    const accessToken = registerRes.body.data.tokens.accessToken as string;
    const meRes = await request(app)
      .get("/me")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe("ananya@example.com");
  });

  it("GET /admin/users enforces ADMIN role and omits passwordHash", async () => {
    const { app, authService } = buildTestApp();
    await authService.ensureBootstrapAdmin();

    const userReg = await request(app).post("/register").send({
      name: "Regular User",
      email: "user@example.com",
      password: "UserPassword@123",
    });
    const userToken = userReg.body.data.tokens.accessToken as string;

    const forbiddenRes = await request(app)
      .get("/admin/users")
      .set("Authorization", `Bearer ${userToken}`);
    expect(forbiddenRes.status).toBe(403);

    const adminLogin = await request(app).post("/login").send({
      email: "admin@fintrack.in",
      password: "AdminPassword@123",
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.user.role).toBe("ADMIN");

    const adminToken = adminLogin.body.data.tokens.accessToken as string;
    const adminUsersRes = await request(app)
      .get("/admin/users")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminUsersRes.status).toBe(200);
    expect(adminUsersRes.body.data.totalUsers).toBe(2);
    expect(adminUsersRes.body.data.users[0].passwordHash).toBeUndefined();
  });

  it("GET /metrics exposes Prometheus service availability and HTTP counters", async () => {
    const { app } = buildTestApp();
    await request(app).get("/health");

    const metricsRes = await request(app).get("/metrics");
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.text).toContain('fintrack_service_up{service="auth-service"} 1');
    expect(metricsRes.text).toContain('fintrack_dependency_up{service="auth-service",dependency="mongodb"} 1');
    expect(metricsRes.text).toContain('fintrack_http_requests_total{service="auth-service"');
  });
});
