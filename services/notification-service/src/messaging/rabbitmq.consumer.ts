import amqp, { type Channel, type ChannelModel, type ConsumeMessage } from "amqplib";
import {
  EXPENSE_CREATED_ROUTING_KEY,
  NOTIFICATION_EXPENSE_DLQ,
  NOTIFICATION_EXPENSE_QUEUE,
  NOTIFICATION_EXPENSE_RETRY_QUEUE,
  RABBITMQ_DLX,
  RABBITMQ_EXCHANGE,
  expenseCreatedEventSchema,
} from "@fintrack/shared-contracts";
import { logger } from "../config/logger";
import type { NotificationService } from "../services/notification.service";

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 5000;

export interface IEventConsumer {
  isConnected(): boolean;
  close(): Promise<void>;
}

export class RabbitMqExpenseConsumer implements IEventConsumer {
  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private isClosing = false;

  constructor(
    private readonly rabbitMqUrl: string,
    private readonly notificationService: NotificationService
  ) {}

  async connectAndConsume(): Promise<void> {
    if (this.isClosing) return;

    try {
      const connection = await amqp.connect(this.rabbitMqUrl);
      const channel = await connection.createChannel();
      await channel.prefetch(10);

      await channel.assertExchange(RABBITMQ_EXCHANGE, "topic", { durable: true });
      await channel.assertExchange(RABBITMQ_DLX, "direct", { durable: true });

      await channel.assertQueue(NOTIFICATION_EXPENSE_DLQ, { durable: true });
      await channel.bindQueue(NOTIFICATION_EXPENSE_DLQ, RABBITMQ_DLX, NOTIFICATION_EXPENSE_DLQ);

      await channel.assertQueue(NOTIFICATION_EXPENSE_RETRY_QUEUE, {
        durable: true,
        arguments: {
          "x-message-ttl": RETRY_DELAY_MS,
          "x-dead-letter-exchange": RABBITMQ_EXCHANGE,
          "x-dead-letter-routing-key": EXPENSE_CREATED_ROUTING_KEY,
        },
      });

      await channel.assertQueue(NOTIFICATION_EXPENSE_QUEUE, {
        durable: true,
        arguments: {
          "x-dead-letter-exchange": RABBITMQ_DLX,
          "x-dead-letter-routing-key": NOTIFICATION_EXPENSE_DLQ,
        },
      });
      await channel.bindQueue(
        NOTIFICATION_EXPENSE_QUEUE,
        RABBITMQ_EXCHANGE,
        EXPENSE_CREATED_ROUTING_KEY
      );

      await channel.consume(NOTIFICATION_EXPENSE_QUEUE, (msg) => {
        if (msg) {
          void this.handleMessage(channel, msg);
        }
      });

      connection.on("error", (err) => {
        logger.error({ err: err.message }, "RabbitMQ consumer connection error");
      });

      connection.on("close", () => {
        this.connection = null;
        this.channel = null;
        if (!this.isClosing) {
          logger.warn("RabbitMQ consumer connection closed, scheduling reconnect");
          this.scheduleReconnect();
        }
      });

      this.connection = connection;
      this.channel = channel;
      this.reconnectAttempt = 0;
      logger.info("Notification Service listening on RabbitMQ expense queue");
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : error },
        "Failed to connect RabbitMQ consumer, will retry"
      );
      this.scheduleReconnect();
    }
  }

  public async handleMessage(channel: Channel, msg: ConsumeMessage): Promise<void> {
    const requestId = msg.properties.headers?.["x-request-id"] as string | undefined;
    const retryCount = Number(msg.properties.headers?.["x-retry-count"] ?? 0);

    try {
      const rawJson = JSON.parse(msg.content.toString("utf-8")) as unknown;
      const parsed = expenseCreatedEventSchema.safeParse(rawJson);

      if (!parsed.success) {
        logger.warn(
          { requestId, issues: parsed.error.issues },
          "Invalid expense.created event payload; sending to DLQ"
        );
        channel.nack(msg, false, false);
        return;
      }

      await this.notificationService.processExpenseCreatedEvent(parsed.data, requestId);
      channel.ack(msg);
    } catch (error) {
      logger.error(
        {
          requestId,
          retryCount,
          err: error instanceof Error ? error.message : error,
        },
        "Failed processing expense.created event"
      );

      if (retryCount < MAX_RETRIES) {
        channel.sendToQueue(NOTIFICATION_EXPENSE_RETRY_QUEUE, msg.content, {
          persistent: true,
          contentType: "application/json",
          headers: {
            ...msg.properties.headers,
            "x-retry-count": retryCount + 1,
          },
        });
        channel.ack(msg);
      } else {
        // Exhausted retries; dead-letter for manual inspection
        channel.nack(msg, false, false);
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.isClosing) return;
    const delayMs = Math.min(30_000, 1000 * 2 ** this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectAndConsume();
    }, delayMs);
  }

  isConnected(): boolean {
    return this.connection !== null && this.channel !== null;
  }

  async close(): Promise<void> {
    this.isClosing = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      await this.channel?.close();
      await this.connection?.close();
    } catch {
      // Ignore errors during graceful shutdown
    } finally {
      this.channel = null;
      this.connection = null;
    }
  }
}
