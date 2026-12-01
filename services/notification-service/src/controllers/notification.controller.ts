import type { NextFunction, Response } from "express";
import type { NotificationQuery, UpdateThresholdInput } from "@fintrack/shared-contracts";
import type { AuthenticatedRequest } from "../middleware/request-context";
import type { NotificationService } from "../services/notification.service";
import { AppError } from "../utils/app-error";

export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  private requireUserId(req: AuthenticatedRequest): string {
    if (!req.authenticatedUserId) {
      throw new AppError(401, "Authentication required");
    }
    return req.authenticatedUserId;
  }

  listNotifications = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const notificationQuery = req.validatedQuery as NotificationQuery;
      const notificationsPage = await this.notificationService.listNotifications(
        userId,
        notificationQuery
      );
      res.status(200).json({
        success: true,
        data: notificationsPage,
      });
    } catch (error) {
      next(error);
    }
  };

  markRead = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const notificationId = req.params.id;
      if (typeof notificationId !== "string" || !notificationId) {
        throw new AppError(400, "Notification ID is required");
      }
      const updatedNotification = await this.notificationService.markNotificationRead(
        userId,
        notificationId
      );
      res.status(200).json({
        success: true,
        data: { notification: updatedNotification },
      });
    } catch (error) {
      next(error);
    }
  };

  getThreshold = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const thresholdSettings = await this.notificationService.getThreshold(userId);
      res.status(200).json({
        success: true,
        data: { settings: thresholdSettings },
      });
    } catch (error) {
      next(error);
    }
  };

  updateThreshold = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const { expenseAlertThreshold } = req.body as UpdateThresholdInput;
      const thresholdSettings = await this.notificationService.updateThreshold(
        userId,
        expenseAlertThreshold
      );
      res.status(200).json({
        success: true,
        data: { settings: thresholdSettings },
      });
    } catch (error) {
      next(error);
    }
  };

  adminStats = async (
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const stats = await this.notificationService.getAdminStats();
      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  };
}
