import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

const TABLAS_GRPC = process.env.TABLAS_GRPC ?? "localhost:50051";
const PLAZO_MS = Number(process.env.TIMEOUT_MS ?? 2000);

const definicion = protoLoader.loadSync(path.join(__dirname, "../proto/tablas.proto"), {
  keepCase: true,
  defaults: true,
});
const paquete = grpc.loadPackageDefinition(definicion) as any;
const tablas = new paquete.tablas.Tablas(TABLAS_GRPC, grpc.credentials.createInsecure());

export function llamar<T>(metodo: string, peticion: object): Promise<T> {
  return new Promise((resolve, reject) => {
    const plazo = new Date(Date.now() + PLAZO_MS);
    tablas[metodo](peticion, { deadline: plazo }, (err: grpc.ServiceError | null, respuesta: T) => {
      if (err) reject(err);
      else resolve(respuesta);
    });
  });
}

const MAX_INTENTOS = 3;
const ESPERA_BASE_MS = 100;

function reintentable(code: number): boolean {
  return code === grpc.status.UNAVAILABLE || code === grpc.status.DEADLINE_EXCEEDED;
}

export async function llamarConReintentos<T>(metodo: string, peticion: object): Promise<T> {
  let espera = ESPERA_BASE_MS;
  for (let intento = 1; intento <= MAX_INTENTOS; intento++) {
    try {
      return await llamar<T>(metodo, peticion);
    } catch (e) {
      const err = e as grpc.ServiceError;
      if (!reintentable(err.code) || intento === MAX_INTENTOS) throw e;
      await new Promise((r) => setTimeout(r, espera));
      espera *= 2;   // 100 → 200 → (ya no hay más)
    }
  }
  throw new Error("inalcanzable");
}

const HTTP_DE: Record<number, number> = {
  [grpc.status.NOT_FOUND]: 404,
  [grpc.status.UNAVAILABLE]: 503,
  [grpc.status.DEADLINE_EXCEEDED]: 504,
  [grpc.status.FAILED_PRECONDITION]: 409,
  [grpc.status.ALREADY_EXISTS]: 422,
  [grpc.status.INVALID_ARGUMENT]: 400,
};

export function aHttp(e: unknown) {
  const err = e as grpc.ServiceError;
  if (typeof err.code !== "number") {
    return { status: 500, cuerpo: { error: "ERROR_INTERNO", motivo: String(e) } };
  }
  return { status: HTTP_DE[err.code] ?? 502, cuerpo: { error: grpc.status[err.code], motivo: err.details } };
}
