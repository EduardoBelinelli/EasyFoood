// Textos guardados no navegador, uma chave para cada coisa.

// Cópia do que foi guardado nesta aba: mantém tudo funcionando mesmo se o
// navegador não deixar gravar.
const nestaAba = new Map<string, string>();
const ouvintes = new Set<() => void>();

export function ler(chave: string): string | null {
  const copia = nestaAba.get(chave);
  if (copia !== undefined) return copia;
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

export function guardar(chave: string, valor: unknown) {
  const texto = JSON.stringify(valor);
  nestaAba.set(chave, texto);
  try {
    localStorage.setItem(chave, texto);
  } catch {
    // Fica só nesta aba.
  }
  ouvintes.forEach((avisar) => avisar());
}

export function ouvir(avisar: () => void) {
  function mudouEmOutraAba(evento: StorageEvent) {
    if (evento.key) nestaAba.delete(evento.key);
    else nestaAba.clear();
    avisar();
  }
  ouvintes.add(avisar);
  window.addEventListener("storage", mudouEmOutraAba);
  return () => {
    ouvintes.delete(avisar);
    window.removeEventListener("storage", mudouEmOutraAba);
  };
}
