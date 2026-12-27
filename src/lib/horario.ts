/** "2026-12-31", no horário de Brasília. */
export function diaEmBrasilia(agora: Date): string {
  return agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

/** Meia-noite de hoje no horário de Brasília, que é sempre UTC-3. */
export function inicioDoDia(agora: Date): string {
  return new Date(`${diaEmBrasilia(agora)}T00:00:00-03:00`).toISOString();
}

/** "25/12/2026, 19:30", no horário de Brasília. */
export function dataEHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** "agora", "há 5 min", "há 2 h" ou "há 3 dias". */
export function haQuantoTempo(desde: string, agora: number): string {
  const minutos = Math.floor((agora - Date.parse(desde)) / 60_000);
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}
