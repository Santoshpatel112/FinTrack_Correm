import amqp, { type Channel, type ChannelModel } from "amqplib";
import {
  EXPENSE_CREATED_ROUTING_KEY,
  RABBITMQ_EXCHANGE,
  type ExpenseCreatedEvent,
} from "@fintrack/shared-contracts";
import { logger } from "../config/logger";

export interface IEventPublisher {
  publishExpenseCreated(event: ExpenseCreatedEvent, requestId?: string): Promise<void>;
  isConnected(): boolean;
  close(): Promise<void>;
}

export class RabbitMqEventPublisher implements IEventPublisher {
  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private isClosing = false;

  constructor(private readonly rabbitMqUrl: string) {}

  async connect(): Promise<void> {
    if (this.isClosing) return;
    try {
      const connection = await amqp.connect(this.rabbitMqUrl);
      const channel = await connection.createChannel();
      await channel.assertExchange(RABBITMQ_EXCHANGE, "topic", { durable: true });

      connection.on("error", (err) => {
        logger.error({ err: err.message }, "RabbitMQ publisher connection error");
      });

      connection.on("close", () => {
        this.connection = null;
        this.channel = null;
        if (!this.isClosing) {
          logger.warn("RabbitMQ publisher connection closed, scheduling reconnect");
          this.scheduleReconnect();
        }
      });

      this.connection = connection;
      this.channel = channel;
      this.reconnectAttempt = 0;
      logger.info("Transaction Service connected to RabbitMQ publisher");
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : error },
        "Failed to connect RabbitMQ publisher, will retry"
      );
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.isClosing) return;
    const delayMs = Math.min(30_000, 1000 * 2 ** this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delayMs);
  }

  isConnected(): boolean {
    return this.connection !== null && this.channel !== null;
  }

  async publishExpenseCreated(event: ExpenseCreatedEvent, requestId?: string): Promise<void> {
    if (!this.channel) {
      logger.warn(
        { requestId, eventId: event.eventId, transactionId: event.transactionId },
        "RabbitMQ channel unavailable; skipping expense event publish"
      );
      return;
    }

    const payloadBuffer = Buffer.from(JSON.stringify(event), "utf-8");
    const published = this.channel.publish(
      RABBITMQ_EXCHANGE,
      EXPENSE_CREATED_ROUTING_KEY,
      payloadBuffer,
      {
        persistent: true,
        contentType: "application/json",
        messageId: event.eventId,
        headers: requestId ? { "x-request-id": requestId } : undefined,
      }
    );

    logger.info(
      {
        requestId,
        eventId: event.eventId,
        eventType: event.eventType,
        transactionId: event.transactionId,
        amount: event.amount,
        published,
      },
      "Published expense.created event to RabbitMQ"
    );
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
