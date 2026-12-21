import { crearAleatorio } from "./aleatorio";

export interface RecursoReporte {
  id: string;
  cupo: number;
}

export interface FilaReporte {
  id: string;
  solicitadas: number;
  atendidas: number;
  rechazadas: number;
  diasSobredemanda: number;
}

export function calcularReporteA(
  sistema: string,
  n: number,
  recursos: RecursoReporte[],
): { registros: number; recursos: FilaReporte[] } {
  const r = crearAleatorio(sistema); // UNA vez por cálculo, no por día

  const filas: FilaReporte[] = recursos.map((x) => ({
    id: x.id,
    solicitadas: 0,
    atendidas: 0,
    rechazadas: 0,
    diasSobredemanda: 0,
  }));

  for (let dia = 0; dia < n; dia++) {
    for (let i = 0; i < recursos.length; i++) {
      // 1. solicitudes que llegaron ese día a ese recurso
      const k = Math.floor(r() * 8);

      // 2. unidades que pidió cada solicitud
      let demanda = 0;
      for (let s = 0; s < k; s++) {
        demanda += 1 + Math.floor(r() * 6);
      }

      // 3. comparar con el cupo inicial (cada día empieza lleno)
      const cupo = recursos[i].cupo;
      const atendidasHoy = Math.min(demanda, cupo);
      const rechazadasHoy = demanda - atendidasHoy;

      // 4. acumular
      filas[i].solicitadas += demanda;
      filas[i].atendidas += atendidasHoy;
      filas[i].rechazadas += rechazadasHoy;
      if (demanda > cupo) filas[i].diasSobredemanda++;
    }
  }

  return { registros: n, recursos: filas };
}