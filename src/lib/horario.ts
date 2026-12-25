/** Meia-noite de hoje no horário de Brasília, que é sempre UTC-3. */
export function inicioDoDia(agora: Date): string {
  const dia = agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return new Date(`${dia}T00:00:00-03:00`).toISOString();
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
