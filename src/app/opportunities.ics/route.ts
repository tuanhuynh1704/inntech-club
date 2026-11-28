import { connection, NextResponse } from "next/server";

import {
  findCalendarItem,
  getCalendarItems,
} from "@/lib/calendar/calendar-items";
import { buildIcsCalendar } from "@/lib/calendar/ics";
import { absoluteUrl } from "@/lib/site";

function notFound(): Response {
  return new NextResponse("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

export async function GET(request: Request): Promise<Response> {
  /* DTSTAMP phải là thời điểm tạo thật, nên route luôn render theo request. */
  await connection();

  const url = new URL(request.url);
  const eventId = url.searchParams.get("event");

  let selected = getCalendarItems();
  if (eventId !== null) {
    const item = findCalendarItem(eventId);
    /* Không có id, item mẫu hoặc item thiếu ngày → 404 thay vì lịch rỗng. */
    if (!item) return notFound();
    selected = [item];
  }

  const body = buildIcsCalendar(
    selected.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      url: absoluteUrl(item.anchorUrl),
      calDate: item.calDate,
    })),
    { now: Date.now() },
  );

  return new NextResponse(body, {
    status: 200,
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
