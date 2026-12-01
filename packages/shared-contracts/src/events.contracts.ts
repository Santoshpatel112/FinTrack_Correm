import { z } from "zod";

export const RABBITMQ_EXCHANGE = "fintrack.events";
export const RABBITMQ_DLX = "fintrack.events.dlx";
export const EXPENSE_CREATED_ROUTING_KEY = "expense.created";
export const NOTIFICATION_EXPENSE_QUEUE = "notification.expense.created";
export const NOTIFICATION_EXPENSE_RETRY_QUEUE = "notification.expense.created.retry";
export const NOTIFICATION_EXPENSE_DLQ = "notification.expense.created.dlq";

export const expenseCreatedEventSchema = z.object({
  eventId: z.string().min(1),
  eventType: z.literal("expense.created"),
  userId: z.string().min(1),
  transactionId: z.string().min(1),
  amount: z.number().positive(),
  category: z.string().min(1),
  occurredAt: z.string().min(1),
});

export type ExpenseCreatedEvent = z.infer<typeof expenseCreatedEventSchema>;
