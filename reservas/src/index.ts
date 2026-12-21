import express, {Request, Response} from "express";
import {randomUUID} from "node:crypto"; // ES PARA GENERAR VALORES ALEATOREOS
import {contarPrimos} from "./calculo"; ///
import {Worker} from "node:worker_threads"; // importar el uso de lworker 
import path from "node:path"
import { llamar, llamarConReintentos, aHttp } from "./tablas-grpc";
import type { FilaReporte } from "./reporte";

const PORT= Number(process.env.PORT?? 3000);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 2000);
const REPORTE_N = Number(process.env.REPORTE_N ?? 25_000_000); // el n por defecto de tu tarjeta

const RECURSOS_TARJETA = [
  { id: "MANANA", cupo: 20 },
  { id: "TARDE", cupo: 3 },
  { id: "ATARDECER", cupo: 0 },
];


interface Reserva {
    id: string;
    recurso: string;
    cantidad: number;
    creadoEn: string;
    solicitante: string;
    disponible: number;
}

interface EntradaIdem {
  huella: string;
  estado: "enCurso" | "listo";
  registro?: Reserva;
}

interface ResultadoReserva {
  id: string;
  recurso: string;
  cantidad: number;
  solicitante: string;
  disponible: number;
  repetida: boolean;
}

interface SalidaReporte {
  registros: number;
  recursos: FilaReporte[];
}

const reservas: Reserva []=[];
const idem = new Map<string, EntradaIdem>();


const app= express();
app.use(express.json());

// consulta salud del servicio
app.get ("/health",(_req: Request, res: Response) =>{

    res.json({ status: "ok", servicio: "reservas", sistema: "SantaMarianitaSurf" });
});

/// listado de reservas
app.get("/reservas",(_req: Request, res: Response) =>{

    res.json(reservas);

});

app.get("/turnos/:id", async (req: Request<{ id: string }>, res: Response) => {
  try {
    const cupo = await llamar<{ recurso: string; disponible: number }>(
      "ConsultarCupo",
      { recurso: req.params.id },
    );
    res.json({ id: cupo.recurso, disponible: cupo.disponible });
  } catch (error) {
    const { status, cuerpo } = aHttp(error);
    res.status(status).json(cuerpo);
  }
});

// saervicio de ingreso de reservas

app.post("/reservas", async (req: Request, res: Response) => {
  // 1. validar
  const { recurso, cantidad, solicitante } = req.body ?? {};
  if (
    typeof recurso !== "string" || recurso.trim() === "" ||
    !Number.isInteger(cantidad) || cantidad <= 0 ||
    typeof solicitante !== "string" || solicitante.trim() === ""
  ) {
    res.status(400).json({ error: "DATOS_INVALIDOS", motivo: "Los tipos de datos ingresados no son correctos" });
    return;
  }

  // 2. idempotencia
  const clave = req.header("Idempotency-Key") ?? randomUUID();
  const huella = JSON.stringify({ recurso, cantidad, solicitante });

  const previa = idem.get(clave);
  if (previa) {
    if (previa.huella !== huella) {
      res.status(422).json({ error: "CLAVE_REUTILIZADA", motivo: "la clave ya se usó con otros datos" });
      return;
    }
    if (previa.estado === "enCurso") {
      res.status(409).json({ error: "CLAVE_EN_CURSO", motivo: "la solicitud con esa clave sigue en proceso" });
      return;
    }
    res.setHeader("Idempotent-Replayed", "true");
    res.status(201).json(previa.registro);
    return;
    }
  
  if (recurso === "TARDE" && cantidad > 1) {
  res.status(422).json({
    error: "REGLA_NEGOCIO",
    motivo: "en el turno TARDE se permite máximo 1 tabla por reserva",
  });
  return;
  }

  idem.set(clave, { huella, estado: "enCurso" });   // antes del primer await

  // 3. operación nueva
  try {
    const resultado = await llamarConReintentos<ResultadoReserva>("Reservar", {
      recurso, cantidad, solicitante,
      clave_idempotencia: clave,          // ojo: la misma clave de arriba
    });

    const reserva: Reserva = {
      id: resultado.id,
      recurso: resultado.recurso,
      cantidad: resultado.cantidad,
      solicitante: resultado.solicitante,
      disponible: resultado.disponible,
      creadoEn: new Date().toISOString(),
    };

    reservas.push(reserva);
    idem.set(clave, { huella, estado: "listo", registro: reserva });
    res.status(201).json(reserva);
  } catch (error) {
    idem.delete(clave);
    const { status, cuerpo } = aHttp(error);
    res.status(status).json(cuerpo);
  }
});


/////
    function leerN(req: Request):number{
        const n = Number(req.query.n ?? REPORTE_N);
        return Number.isInteger(n) && n>0 && n<=50_000_000 ? n : REPORTE_N;
    };

app.get("/reporte/bloqueante",(req: Request, res: Response )=>{
    const n= leerN(req);
    const inicio= performance.now();
    const primos= contarPrimos(n);
    const duracionMs=Math.round(performance.now()-inicio);
    res.json({modo:"bloqueando",n, primos, duracionMs});
});

/// con el hilo del worker
// importar libreria de path y worker
//import {Worker} from "node:worker_threads"; // importar el uso de lworker 
//import path from "node:path"

function calcularReporteEnWorker(n: number): Promise<SalidaReporte> {
  return new Promise((resolve, reject) => {
    const archivo = path.join(__dirname, "worker-reporte.js");
    const w = new Worker(archivo, {
      workerData: { sistema: "SantaMarianitaSurf", n, recursos: RECURSOS_TARJETA },
    });
    w.once("message", resolve);
    w.once("error", reject);
  });
}

app.get("/reporte", async (req: Request, res: Response) => {
  const n = leerN(req);
  const inicio = performance.now();
  try {
    const salida = await calcularReporteEnWorker(n);
    const duracionMs = Math.round(performance.now() - inicio);
    res.json({ ...salida, duracionMs });
  } catch (e) {
    res.status(500).json({ error: "ERROR_INTERNO", motivo: String(e) });
  }
});

// puerto en el que escucha
app.listen(PORT,()=>{

console.log("servivio de reservas escuchando en el puerto: " + PORT + " timeout: " + TIMEOUT_MS + "ms");        


});







