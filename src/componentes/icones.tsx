import type { ReactNode } from "react";

/** Linha fina e pontas arredondadas, na cor do texto. */
function Icone({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={22}
      height={22}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export const ICONE_COMANDA = (
  <Icone>
    <path d="M5.5 3v18l2.2-1.6L9.8 21l2.2-1.6 2.2 1.6 2.1-1.6 2.2 1.6V3l-2.2 1.6L14.2 3 12 4.6 9.8 3 7.7 4.6z" />
    <path d="M9 9.5h6M9 13.5h6" />
  </Icone>
);

export const ICONE_GRAFICO = (
  <Icone>
    <path d="M4 3.5v17h17" />
    <path d="m8 15 3.5-4.5 3.5 3 5-7" />
  </Icone>
);

export const ICONE_TALHERES = (
  <Icone>
    <path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18" />
    <path d="M18 21V3c-2.4 1.2-3.8 4.2-3.8 8v3H18" />
  </Icone>
);

export const ICONE_CARRINHO = (
  <Icone>
    <path d="M2.5 3.5h2.7l2.6 11.5h10.4l2.3-8.5H6" />
    <circle cx="9" cy="19.5" r="1.25" />
    <circle cx="17" cy="19.5" r="1.25" />
  </Icone>
);

export const ICONE_PESSOA = (
  <Icone>
    <circle cx="12" cy="7.5" r="4" />
    <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
  </Icone>
);

export const ICONE_MAIS = (
  <Icone>
    <path d="M12 5v14M5 12h14" />
  </Icone>
);

export const ICONE_ESTRELA = (
  <Icone>
    <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8z" />
  </Icone>
);

export const ICONE_ETIQUETA = (
  <Icone>
    <path d="M3.5 5v6.6l8.9 8.9a1.5 1.5 0 0 0 2.1 0l6-6a1.5 1.5 0 0 0 0-2.1L11.6 3.5H5A1.5 1.5 0 0 0 3.5 5z" />
    <circle cx="8" cy="8" r="1.25" />
  </Icone>
);

export const ICONE_FACHADA = (
  <Icone>
    <path d="M5 3.5h14L21 9a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" />
    <path d="M5 12v8.5h14V12M10 20.5V16h4v4.5" />
  </Icone>
);
