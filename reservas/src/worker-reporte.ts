import { parentPort, workerData } from "node:worker_threads";
import { calcularReporteA, type RecursoReporte } from "./reporte";

const { sistema, n, recursos } = workerData as {
  sistema: string;
  n: number;
  recursos: RecursoReporte[];
};

parentPort?.postMessage(calcularReporteA(sistema, n, recursos));