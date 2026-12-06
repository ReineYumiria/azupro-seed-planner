import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../docs/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
export function createDevServer({basePath='/'}={}){return createServer(async(req,res)=>{try{let path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(basePath!=='/'){if(path===basePath.slice(0,-1)){res.writeHead(308,{Location:basePath}).end();return;}if(!path.startsWith(basePath)){res.writeHead(404).end();return;}path='/'+path.slice(basePath.length);}const file=resolve(root,'.'+(path==='/'?'/index.html':path));if(!file.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(403).end();return;}const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cache-Control':'no-store'});res.end(data);}catch{if(!res.headersSent)res.writeHead(404);res.end('Not found');}});}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const server=createDevServer();server.listen(4173,'127.0.0.1',()=>console.log('Azupro Seed Planner: http://127.0.0.1:4173'));}
