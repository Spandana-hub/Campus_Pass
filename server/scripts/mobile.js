import 'dotenv/config'
import {networkInterfaces} from 'node:os'
import {createServer} from 'node:http'
import {createServer as httpsServer} from 'node:https'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import express from 'express'
import mongoose from 'mongoose'
import QRCode from 'qrcode'
import {randomUUID} from 'node:crypto'
import bcrypt from 'bcryptjs'

// Plain Wi-Fi demos get a separate temporary database, never the owner's data.
const addresses=Object.values(networkInterfaces()).flat().filter(n=>n.family==='IPv4'&&!n.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address)).map(n=>n.address)
const host=process.env.MOBILE_HOST||addresses[0]
if(host!=='127.0.0.1'&&!addresses.includes(host))throw Error('Connect to private Wi-Fi and set MOBILE_HOST to its IPv4 address.')
const tls=Boolean(process.env.MOBILE_CERT||process.env.MOBILE_KEY)
const origin=(tls?'https':'http')+'://'+host+':5443'
const db='campuspass_mobile_'+randomUUID()
if(!tls){
 Object.assign(process.env,{NODE_ENV:'development',EMAIL_MODE:'console',JWT_SECRET:randomUUID(),OTP_SECRET:randomUUID(),MONGO_URI:'mongodb://127.0.0.1:27017/'+db})
}
process.env.CLIENT_URL=origin
const {default:app}=await import('../app.js')
const {attachRealtime}=await import('../services/realtime.js')
const {validateConfig}=await import('../services/otp.js')
validateConfig()
const site=express()
const dist=resolve('../client/dist')
const html=readFileSync(resolve(dist,'index.html'),'utf8')
site.use((req,res,next)=>{
 if(req.headers.host!==host+':5443')return res.sendStatus(403)
 next()
})

site.get(['/sw.js', '/manifest.webmanifest'], express.static(dist))
site.use('/assets',express.static(resolve(dist,'assets'),{fallthrough:false}))
site.get(/^(?!\/api(?:\/|$)).*/,(_,res)=>res.type('html').send(tls?html:html.replace('<body>','<body><div style="padding:10px;background:#fff1ce;text-align:center">Temporary Wi-Fi demo · Register again with fictional details and a throwaway password. Codes appear only in the mobile server terminal. No email is sent.</div>')))
site.use(app)
const server=tls?httpsServer({cert:readFileSync(process.env.MOBILE_CERT),key:readFileSync(process.env.MOBILE_KEY)},site):createServer(site)
const io=attachRealtime(server,app)
await mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:5000})
if(!tls){
 const {staff}=await import('../config/staff.js')
 const {default:User}=await import('../models/User.js')
 const password=randomUUID().slice(0,16)
 const passwordHash=await bcrypt.hash(password,12)
 await User.insertMany(staff.map(({name,email,role,assignedHostels,employeeId})=>({name,email,role,assignedHostels,employeeId,passwordHash,isEmailVerified:true})))
 console.log('Disposable demo only. Temporary staff password for this session:',password)
}
server.listen(5443,host,async()=>{
 console.log('Open on both phone and PC:',origin)
 console.log(await QRCode.toString(origin,{type:'terminal',small:true}))
})
async function close(){
 await io.close()
 if(!tls&&mongoose.connection.name===db)await mongoose.connection.dropDatabase()
 await mongoose.disconnect()
}
if(process.send)process.once('message',close)
process.once('SIGINT',close)
process.once('SIGTERM',close)
