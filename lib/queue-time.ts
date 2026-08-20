const QUEUE_TIME_ZONE = "Asia/Singapore";

function parseQueueTimestamp(value: string) {
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const hasTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized);

  return new Date(hasTimeZone ? normalized : `${normalized}Z`);
}

export function formatQueueTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: QUEUE_TIME_ZONE,
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(parseQueueTimestamp(value));
}
