const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function midnight(day: string) {
  const wall = Date.parse(`${day}T00:00:00Z`);
  let instant = wall;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(p => [p.type, p.value]));
    const rendered = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
    instant += wall - rendered;
  }
  return new Date(instant);
}

/** Intervalo semiaberto do dia selecionado, no fuso da operação. */
export function suitableInboxDay(value?: string | null) {
  const today = Object.fromEntries(formatter.formatToParts(new Date()).map(p => [p.type, p.value]));
  const day = value ?? `${today.year}-${today.month}-${today.day}`;
  const utc = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(utc.getTime()) || utc.toISOString().slice(0, 10) !== day)
    throw new Error("Data inválida. Use AAAA-MM-DD.");
  const next = new Date(utc.getTime() + 86400000).toISOString().slice(0, 10);
  return { day, createdAt: { gte: midnight(day), lt: midnight(next) } };
}
