import express,{Request, Response} from "express";
import { iniciarGrpc } from "./grpc";

const PORT= Number(process.env.PORT??3001);

const RETARDO_MS=Number(process.env.RETARDO_MS??1000);
const cupos= new Map<string,number>([
["Laptop-14",5],
["MOUSE-USB",40],
["TECLADO-ES",12],
["MONITOR-24",0]

]);
const esperar = (ms:number)=> new Promise <void>((r)=> setTimeout(r,ms));
const app= express();

app.get("/health",(_req: Request, res: Response) =>{

    res.json({status:"ok",servicio: "tablas"});
});


app.get("/cupos/:recurso", async (req: Request<{recurso: string}>,res: Response) =>{

    if(RETARDO_MS>0) await esperar ( RETARDO_MS);
    
    const disponible= cupos.get(req.params.recurso);

    if(disponible===undefined){
        res.status(404).json({error: "recurso no encontrado "+req.params.recurso});
        return;
    }
    res.json({recurso: req.params.recurso, disponible});

    });


app.listen(PORT,()=>{

    console.log("servicios de tablas escuchando en el puerto: "+PORT+ " retraso: "+RETARDO_MS+"ms");
});

iniciarGrpc(cupos, RETARDO_MS);
