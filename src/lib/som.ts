const CHAVE = "som-pedidos";

// Um só para a aba inteira: ir ao Cardápio e voltar não pede para ativar de novo.
let audio: AudioContext | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());

function preferencia(): boolean {
  try {
    return localStorage.getItem(CHAVE) === "ligado";
  } catch {
    return false;
  }
}

function abrirAudio(): AudioContext {
  if (!audio) {
    audio = new AudioContext();
    audio.onstatechange = avisar; // o navegador pode bloquear de novo
  }
  return audio;
}

/** O navegador só libera som depois de um toque: "ligado" é o estado real. */
export function somLigado(): boolean {
  return audio?.state === "running";
}

export function ouvirSom(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  // Já ativou antes: tenta sem perguntar. Se vier bloqueado, o botão aparece.
  if (preferencia()) abrirAudio();
  return () => {
    ouvintes.delete(ouvinte);
  };
}

/** Chame dentro de um toque. Toca uma vez, para a pessoa conhecer o som. */
export async function ativarSom() {
  await abrirAudio().resume();
  try {
    localStorage.setItem(CHAVE, "ligado");
  } catch {
    // Só vai perguntar de novo na próxima vez.
  }
  tocarAviso();
  avisar();
}

/** Dois toques curtos, criados na hora. */
export function tocarAviso() {
  if (audio?.state !== "running") return;
  for (const [atraso, frequencia] of [
    [0, 880],
    [0.18, 1175],
  ]) {
    const inicio = audio.currentTime + atraso;
    const nota = audio.createOscillator();
    const volume = audio.createGain();
    nota.frequency.value = frequencia;
    // Sobe e desce aos poucos, para não estalar.
    volume.gain.setValueAtTime(0.0001, inicio);
    volume.gain.exponentialRampToValueAtTime(0.4, inicio + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.3);
    nota.connect(volume).connect(audio.destination);
    nota.start(inicio);
    nota.stop(inicio + 0.32);
  }
}
