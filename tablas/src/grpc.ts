import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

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

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function iniciarGrpc(cupos: Map<string, number>, retardoMs: number) {
  async function consultarCupo(
    call: grpc.ServerUnaryCall<SolicitudCupo, Cupo>,
    callback: grpc.sendUnaryData<Cupo>,
  ) {
    if (retardoMs > 0) await esperar(retardoMs);
    const recurso = call.request.recurso;
    const disponible = cupos.get(recurso);
    if (disponible === undefined) {
      callback({ code: grpc.status.NOT_FOUND, details: "recurso no encontrado " + recurso });
      return;
    }
    callback(null, { recurso, disponible });
  }

  const servidor = new grpc.Server();
  servidor.addService(paquete.tablas.Tablas.service, {
    ConsultarCupo: consultarCupo,
  });
  servidor.bindAsync(`0.0.0.0:${GRPC_PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
    if (err) throw err;
    console.log("gRPC de tablas escuchando en el puerto: " + GRPC_PORT);
  });
}
