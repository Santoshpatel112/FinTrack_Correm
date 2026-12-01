import type { NextFunction, Response } from "express";
import type { LoginInput, RefreshTokenInput, RegisterInput } from "@fintrack/shared-contracts";
import type { AuthenticatedRequest } from "../middleware/request-context";
import type { AuthService } from "../services/auth.service";
import { AppError } from "../utils/app-error";

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const registrationSession = await this.authService.registerUser(
        req.body as RegisterInput
      );
      res.status(201).json({
        success: true,
        data: registrationSession,
      });
    } catch (error) {
      next(error);
    }
  };

  login = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const loginSession = await this.authService.loginUser(req.body as LoginInput);
      res.status(200).json({
        success: true,
        data: loginSession,
      });
    } catch (error) {
      next(error);
    }
  };

  refresh = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { refreshToken } = req.body as RefreshTokenInput;
      const rotatedSession = await this.authService.rotateRefreshToken(refreshToken);
      res.status(200).json({
        success: true,
        data: rotatedSession,
      });
    } catch (error) {
      next(error);
    }
  };

  logout = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { refreshToken } = req.body as RefreshTokenInput;
      await this.authService.logoutUser(refreshToken);
      res.status(200).json({
        success: true,
        message: "Logged out successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  me = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.authenticatedUserId) {
        throw new AppError(401, "Authentication required");
      }
      const user = await this.authService.getUserProfile(req.authenticatedUserId);
      res.status(200).json({
        success: true,
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  };

  listUsers = async (
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminUsers = await this.authService.listUsersForAdmin();
      res.status(200).json({
        success: true,
        data: adminUsers,
      });
    } catch (error) {
      next(error);
    }
  };
}
