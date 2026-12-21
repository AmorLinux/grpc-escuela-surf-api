import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import { randomUUID } from "node:crypto";

const GRPC_PORT = Number(process.env.GRPC_PORT ?? 50051);

const definicion = protoLoader.loadSync(path.join(__dirname, "../proto/tablas.proto"), {
  keepCase: true,
  defaults: true,
});
const paquete = grpc.loadPackageDefinition(definicion) as any;

interface SolicitudCupo {
  recurso: string;
}

interface Cupo {
  recurso: string;
  disponible: number;
}

interface SolicitudReserva {
  recurso: string;
  cantidad: number;
  solicitante: string;
  clave_idempotencia: string;
}


interface ResultadoReserva {
  id: string;
  recurso: string ;
  cantidad: number;
  solicitante: string;
  disponible: number;
  repetida: boolean;
}

interface EntradaIdem {
  huella: string;
  resultado: ResultadoReserva;
}


const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function iniciarGrpc(cupos: Map<string, number>, retardoMs: number) {
  const idem = new Map<string, EntradaIdem>();
  async function consultarCupo(
    call: grpc.ServerUnaryCall<SolicitudCupo, Cupo>,
    callback: grpc.sendUnaryData<Cupo>,
  ) {
    const recurso = call.request.recurso;
    const disponible = cupos.get(recurso);
    if (disponible === undefined) {
      callback({ code: grpc.status.NOT_FOUND, details: "recurso no encontrado " + recurso });
      return;
    }
    callback(null, { recurso, disponible });
  }

  async function reservar(
  call: grpc.ServerUnaryCall<SolicitudReserva, ResultadoReserva>,
  callback: grpc.sendUnaryData<ResultadoReserva>,
) {
  const { recurso, cantidad, solicitante, clave_idempotencia } = call.request;

  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    callback({ code: grpc.status.INVALID_ARGUMENT, details: "cantidad inválida" });
    return;
  }

  const huella = JSON.stringify({ recurso, cantidad, solicitante });

  // (a) atajo: si ya está, ni esperamos el retardo
  const ya = idem.get(clave_idempotencia);
  if (ya) {
    if (ya.huella !== huella) {
      callback({ code: grpc.status.ALREADY_EXISTS, details: "clave reutilizada con otros datos" });
      return;
    }
    callback(null, { ...ya.resultado, repetida: true });
    return;
  }

  if (retardoMs > 0) await esperar(retardoMs);   // el retardo SOLO antes de descontar

  const otra = idem.get(clave_idempotencia);
  if (otra) {
    if (otra.huella !== huella) {
      callback({ code: grpc.status.ALREADY_EXISTS, details: "clave reutilizada con otros datos" });
      return;
    }
    callback(null, { ...otra.resultado, repetida: true });
    return;
  }

  const disponible = cupos.get(recurso);
  if (disponible === undefined) {
    callback({ code: grpc.status.NOT_FOUND, details: "recurso no encontrado " + recurso });
    return;
  }
  if (disponible < cantidad) {
    callback({ code: grpc.status.FAILED_PRECONDITION, details: "cupo insuficiente, disponible " + disponible });
    return;
  }


   cupos.set(recurso, disponible - cantidad);

  const resultado: ResultadoReserva = {
    id: randomUUID(),
    recurso,
    cantidad,
    solicitante,
    disponible: disponible - cantidad,
    repetida: false,
  };
  idem.set(clave_idempotencia, { huella, resultado });
  callback(null, resultado);
}


  const servidor = new grpc.Server();
  servidor.addService(paquete.tablas.Tablas.service, {
    ConsultarCupo: consultarCupo,
    Reservar: reservar,
  });
  servidor.bindAsync(`0.0.0.0:${GRPC_PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
    if (err) throw err;
    console.log("gRPC de tablas escuchando en el puerto: " + GRPC_PORT);
  });
}
