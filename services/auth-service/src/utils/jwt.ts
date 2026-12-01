import { randomUUID } from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import { AppError } from "./app-error";

export interface AccessTokenClaims {
  sub: string;
  email: string;
  name: string;
  tokenType: "access";
}

export interface RefreshTokenClaims {
  sub: string;
  jti: string;
  tokenType: "refresh";
}

export function signAccessToken(
  payload: Omit<AccessTokenClaims, "tokenType">,
  secret: string,
  expiresIn: string
): string {
  const options: SignOptions = {
    expiresIn: expiresIn as SignOptions["expiresIn"],
  };
  return jwt.sign({ ...payload, tokenType: "access" }, secret, options);
}

export function signRefreshToken(
  userId: string,
  secret: string,
  expiresIn: string
): { token: string; tokenId: string; expiresAt: Date } {
  const tokenId = randomUUID();
  const options: SignOptions = {
    expiresIn: expiresIn as SignOptions["expiresIn"],
  };
  const token = jwt.sign(
    { sub: userId, jti: tokenId, tokenType: "refresh" } satisfies RefreshTokenClaims,
    secret,
    options
  );

  const decoded = jwt.decode(token) as { exp?: number } | null;
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  return { token, tokenId, expiresAt };
}

export function verifyAccessToken(token: string, secret: string): AccessTokenClaims {
  try {
    const decoded = jwt.verify(token, secret) as AccessTokenClaims;
    if (decoded.tokenType !== "access" || !decoded.sub) {
      throw new AppError(401, "Invalid access token");
    }
    return decoded;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(401, "Invalid or expired access token");
  }
}

export function verifyRefreshToken(token: string, secret: string): RefreshTokenClaims {
  try {
    const decoded = jwt.verify(token, secret) as RefreshTokenClaims;
    if (decoded.tokenType !== "refresh" || !decoded.sub || !decoded.jti) {
      throw new AppError(401, "Invalid refresh token");
    }
    return decoded;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(401, "Invalid or expired refresh token");
  }
}
