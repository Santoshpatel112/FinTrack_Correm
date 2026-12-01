import type { Channel, ConsumeMessage } from "amqplib";
import { NOTIFICATION_EXPENSE_RETRY_QUEUE } from "@fintrack/shared-contracts";
import { RabbitMqExpenseConsumer } from "../src/messaging/rabbitmq.consumer";
import type { NotificationService } from "../src/services/notification.service";

function createMockMessage(payload: unknown, headers: Record<string, unknown> = {}): ConsumeMessage {
  return {
    content: Buffer.from(typeof payload === "string" ? payload : JSON.stringify(payload), "utf-8"),
    fields: {
      deliveryTag: 1,
      redelivered: false,
      exchange: "fintrack.events",
      routingKey: "expense.created",
      consumerTag: "ctag-1",
    },
    properties: {
      contentType: "application/json",
      contentEncoding: undefined,
      headers,
      deliveryMode: 2,
      priority: undefined,
      correlationId: undefined,
      replyTo: undefined,
      expiration: undefined,
      messageId: "msg-1",
      timestamp: undefined,
      type: undefined,
      userId: undefined,
      appId: undefined,
      clusterId: undefined,
    },
  };
}

describe("RabbitMqExpenseConsumer", () => {
  function createMockChannel() {
    return {
      ack: jest.fn(),
      nack: jest.fn(),
      sendToQueue: jest.fn(),
    } as unknown as Channel & {
      ack: jest.Mock;
      nack: jest.Mock;
      sendToQueue: jest.Mock;
    };
  }

  it("acknowledges valid expense.created events after processing", async () => {
    const processExpenseCreatedEvent = jest
      .fn()
      .mockResolvedValue({ alerted: true, duplicate: false });
    const service = { processExpenseCreatedEvent } as unknown as NotificationService;
    const consumer = new RabbitMqExpenseConsumer("amqp://localhost:5672", service);
    const channel = createMockChannel();

    const event = {
      eventId: "evt-100",
      eventType: "expense.created",
      userId: "user-1",
      transactionId: "tx-1",
      amount: 15000,
      category: "Shopping",
      occurredAt: "2026-12-01T15:30:00.000Z",
    };

    await consumer.handleMessage(channel, createMockMessage(event, { "x-request-id": "req-1" }));

    expect(processExpenseCreatedEvent).toHaveBeenCalledWith(event, "req-1");
    expect(channel.ack).toHaveBeenCalledTimes(1);
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it("sends malformed events directly to DLQ without retrying", async () => {
    const processExpenseCreatedEvent = jest.fn();
    const service = { processExpenseCreatedEvent } as unknown as NotificationService;
    const consumer = new RabbitMqExpenseConsumer("amqp://localhost:5672", service);
    const channel = createMockChannel();

    const invalidPayload = { eventId: "evt-bad", amount: -10 };
    const msg = createMockMessage(invalidPayload);

    await consumer.handleMessage(channel, msg);

    expect(processExpenseCreatedEvent).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(channel.sendToQueue).not.toHaveBeenCalled();
  });

  it("routes failed events to retry queue before dead-lettering after max retries", async () => {
    const processExpenseCreatedEvent = jest.fn().mockRejectedValue(new Error("Temporary DB error"));
    const service = { processExpenseCreatedEvent } as unknown as NotificationService;
    const consumer = new RabbitMqExpenseConsumer("amqp://localhost:5672", service);
    const channel = createMockChannel();

    const event = {
      eventId: "evt-retry",
      eventType: "expense.created",
      userId: "user-1",
      transactionId: "tx-2",
      amount: 20000,
      category: "Travel",
      occurredAt: "2026-12-01T15:30:00.000Z",
    };

    const firstMsg = createMockMessage(event, { "x-retry-count": 1 });
    await consumer.handleMessage(channel, firstMsg);

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      NOTIFICATION_EXPENSE_RETRY_QUEUE,
      firstMsg.content,
      expect.objectContaining({
        persistent: true,
        headers: expect.objectContaining({ "x-retry-count": 2 }),
      })
    );
    expect(channel.ack).toHaveBeenCalledWith(firstMsg);

    const exhaustedMsg = createMockMessage(event, { "x-retry-count": 3 });
    await consumer.handleMessage(channel, exhaustedMsg);

    expect(channel.nack).toHaveBeenCalledWith(exhaustedMsg, false, false);
  });
});
