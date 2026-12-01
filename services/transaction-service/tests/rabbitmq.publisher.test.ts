import amqp from "amqplib";
import { EXPENSE_CREATED_ROUTING_KEY, RABBITMQ_EXCHANGE } from "@fintrack/shared-contracts";
import { RabbitMqEventPublisher } from "../src/messaging/rabbitmq.publisher";

jest.mock("amqplib");

describe("RabbitMqEventPublisher", () => {
  it("asserts durable topic exchange and publishes persistent expense.created events", async () => {
    const assertExchange = jest.fn().mockResolvedValue({});
    const publish = jest.fn().mockReturnValue(true);
    const channelClose = jest.fn().mockResolvedValue(undefined);
    const connectionClose = jest.fn().mockResolvedValue(undefined);

    const mockChannel = {
      assertExchange,
      publish,
      close: channelClose,
    };
    const mockConnection = {
      createChannel: jest.fn().mockResolvedValue(mockChannel),
      on: jest.fn(),
      close: connectionClose,
    };

    (amqp.connect as jest.Mock).mockResolvedValue(mockConnection);

    const publisher = new RabbitMqEventPublisher("amqp://localhost:5672");
    await publisher.connect();

    expect(publisher.isConnected()).toBe(true);
    expect(assertExchange).toHaveBeenCalledWith(RABBITMQ_EXCHANGE, "topic", { durable: true });

    const event = {
      eventId: "evt-123",
      eventType: "expense.created" as const,
      userId: "user-1",
      transactionId: "tx-456",
      amount: 15000,
      category: "Shopping",
      occurredAt: "2026-12-01T15:30:00.000Z",
    };

    await publisher.publishExpenseCreated(event, "req-999");

    expect(publish).toHaveBeenCalledTimes(1);
    const [exchange, routingKey, payload, options] = publish.mock.calls[0] as [
      string,
      string,
      Buffer,
      Record<string, unknown>,
    ];
    expect(exchange).toBe(RABBITMQ_EXCHANGE);
    expect(routingKey).toBe(EXPENSE_CREATED_ROUTING_KEY);
    expect(JSON.parse(payload.toString("utf-8"))).toEqual(event);
    expect(options).toMatchObject({
      persistent: true,
      contentType: "application/json",
      messageId: "evt-123",
      headers: { "x-request-id": "req-999" },
    });

    await publisher.close();
    expect(publisher.isConnected()).toBe(false);
  });

  it("skips publishing gracefully when RabbitMQ channel is unavailable", async () => {
    const publisher = new RabbitMqEventPublisher("amqp://localhost:5672");
    await expect(
      publisher.publishExpenseCreated({
        eventId: "evt-offline",
        eventType: "expense.created",
        userId: "user-1",
        transactionId: "tx-1",
        amount: 12000,
        category: "Travel",
        occurredAt: "2026-12-01T15:30:00.000Z",
      })
    ).resolves.toBeUndefined();
  });
});
