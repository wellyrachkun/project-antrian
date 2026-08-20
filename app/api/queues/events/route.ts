import { NextResponse } from "next/server";
import { getQueueSnapshot } from "@/lib/db";
import { queueEvents } from "@/lib/queue-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function encodeEvent(data: unknown) {
  return `data: ${JSON.stringify(data)}\n\n`;
}

export async function GET() {
  const encoder = new TextEncoder();
  let sendSnapshot: ((data: unknown) => void) | null = null;
  let keepAlive: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (data: unknown) => {
        controller.enqueue(encoder.encode(encodeEvent(data)));
      };
      sendSnapshot = send;
      keepAlive = setInterval(() => {
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 15000);

      send(getQueueSnapshot());
      queueEvents().on("snapshot", send);
    },
    cancel() {
      if (keepAlive) clearInterval(keepAlive);
      if (sendSnapshot) queueEvents().off("snapshot", sendSnapshot);
    }
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}
