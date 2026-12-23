import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {createServer} from 'node:http';
import {join,extname} from 'node:path';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {onRequest} from '../functions/api/[[path]].js';
const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
// Test in-place migration with an existing historic row and existing inventory.
sql.prepare("INSERT INTO products(name,category,price_cents,stock,image,variant_group,variant_label,gallery) VALUES(?,?,?,?,?,?,?,?)").run('Legacy item','Shawl',4000,7,'/assets/logo.png','old-group','Platinum Grey / M','[]');
const old=sql.prepare('SELECT * FROM products WHERE id=1').get();
sql.exec(readFileSync(new URL('../migration-v3.sql',import.meta.url),'utf8'));
const migrated=sql.prepare('SELECT * FROM products WHERE id=1').get();
for(const [key,value] of Object.entries(old))assert.equal(migrated[key],value);
assert.equal(migrated.cover_image,'');
sql.prepare('DELETE FROM products WHERE id=1').run();
class Statement {constructor(q,args=[]){this.q=q;this.args=args} bind(...args){return new Statement(this.q,args)} first(){return sql.prepare(this.q).get(...this.args)||null} all(){return {results:sql.prepare(this.q).all(...this.args)}} run(){return {meta:sql.prepare(this.q).run(...this.args)}}}
const DB={prepare:q=>new Statement(q),batch:async stmts=>{sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}};
const env={DB,ADMIN_PASSWORD:'local-test-only',BILLPLZ_API_KEY:'mock-key',BILLPLZ_COLLECTION_ID:'local-collection',BILLPLZ_X_SIGNATURE_KEY:'local-secret'};
const nativeFetch=globalThis.fetch;let billCount=0,mode='ok',latestForm;
globalThis.fetch=async(url,opts)=>{if(String(url).startsWith('https://www.billplz-sandbox.com/api/v3/bills')){latestForm=Object.fromEntries(opts.body);if(mode==='reject')return new Response('{}',{status:422});if(mode==='uncertain')throw Error('Network');const id='local-bill-'+(++billCount);return Response.json({id,url:'https://www.billplz-sandbox.com/bills/'+id})}return nativeFetch(url,opts)};
const origin='http://127.0.0.1:8798';
let cookie='';
async function api(path,body,headers={}){const r=await onRequest({request:new Request(origin+'/api'+path,{method:body===undefined?'GET':'POST',headers:{cookie,...(body===undefined?{}:{'content-type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,params:{path:path.slice(1).split('/')}});return [r,await r.json()]}
let [r,j]=await api('/admin/login',{password:'local-test-only'});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];
assert.equal((await api('/products'))[1].products.length,0);
const product={name:'Local test shawl',category:'Shawl',price:40,stock:5,active:true,featured:true,variant_group:'test-group',variant_label:'Ivory / M',image:'/assets/logo.png',gallery:[]};
assert.equal((await api('/admin/products',product))[0].status,200);
assert.equal((await api('/admin/products',{...product,variant_label:'Mocha / L'}))[0].status,200);
assert.equal((await api('/admin/settings',{coupon_code:'LOCAL10',coupon_percent:10}))[0].status,200);
const id=(await api('/products'))[1].products[0].id;
const buyer={customer_name:'Local Tester',email:'local@example.invalid',phone:'0123456789',address:'Local address',postcode:'43000',city:'Kajang',region:'west',items:[{id,qty:2}],coupon:'LOCAL10'};
assert.equal((await api('/orders',{...buyer,items:[{id,qty:99}]}))[0].status,409);
assert.equal((await api('/orders',{...buyer,coupon:'BAD'}))[0].status,400);
[r,j]=await api('/orders',buyer);assert.equal(r.status,201);assert.equal(j.order.total,84);assert.equal(latestForm.amount,'8400');const oid=j.order.id;assert.equal(sql.prepare('SELECT stock FROM products WHERE id=?').get(id).stock,3);
const f={id:'local-bill-1',collection_id:'local-collection',paid:'true',amount:'8400',paid_amount:'8400',state:'paid'};
function signature(f){return createHmac('sha256',env.BILLPLZ_X_SIGNATURE_KEY).update(Object.entries(f).map(([k,v])=>k+v).sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase())).join('|')).digest('hex')}
async function callback(f,sig){return onRequest({request:new Request(origin+'/api/billplz/callback',{method:'POST',body:new URLSearchParams({...f,x_signature:sig})}),env,params:{path:['billplz','callback']}})}
assert.equal((await callback(f,'wrong')).status,403);
const wrong={...f,amount:'8500'};assert.equal((await callback(wrong,signature(wrong))).status,409);
assert.equal((await api('/orders/'+oid))[1].order.payment_status,'pending');
assert.equal((await callback(f,signature(f))).status,200);assert.equal((await callback(f,signature(f))).status,200);
assert.equal((await api('/orders/'+oid))[1].order.payment_status,'paid');
assert.equal(sql.prepare('SELECT COUNT(*) n FROM email_history').get().n,1);
assert.equal((await api('/admin/orders/status',{id:oid,fulfillment_status:'shipped',courier:'Local courier',tracking_number:'LOCAL123'}))[0].status,200);
mode='reject';assert.equal((await api('/orders',{...buyer,items:[{id,qty:1}]}))[0].status,502);assert.equal(sql.prepare('SELECT stock FROM products WHERE id=?').get(id).stock,3);
mode='uncertain';assert.equal((await api('/orders',{...buyer,items:[{id,qty:1}]}))[0].status,502);assert.equal(sql.prepare('SELECT stock FROM products WHERE id=?').get(id).stock,2);
mode='ok';assert.equal((await api('/admin/products',{...product,name:'Local set',variant_group:'',variant_label:'',components:[{id,qty:2}],stock:0}))[0].status,200);
const bundle=(await api('/products'))[1].products.find(p=>p.name==='Local set');
assert.equal((await api('/orders',{...buyer,items:[{id,qty:1},{id:bundle.id,qty:1}]}))[0].status,409);assert.equal(sql.prepare('SELECT stock FROM products WHERE id=?').get(id).stock,2);
const base={...product,name:'Cover test',variant_group:'cover-group',variant_label:'Platinum Grey / M',variant_colour:'Platinum Grey',variant_size:'M',image:'/assets/collections.webp',cover_image:'/assets/preview.webp',gallery:['/assets/logo.png'],stock:6};
assert.equal((await api('/admin/products',base))[0].status,200);
let saved=(await api('/admin/products'))[1].products.find(p=>p.variant_group==='cover-group');
assert.equal(saved.cover_image,base.cover_image);assert.equal(saved.image,base.image);assert.equal(saved.variant_colour,'Platinum Grey');assert.equal(saved.variant_size,'M');
assert.equal((await api('/admin/products',{...base,id:saved.id,cover_image:'/assets/logo.png',gallery:['/assets/preview.webp']}))[0].status,200);
saved=(await api('/products'))[1].products.find(p=>p.id===saved.id);
assert.equal(saved.cover_image,'/assets/logo.png');assert.equal(saved.image,base.image);assert.deepEqual(saved.gallery,['/assets/preview.webp']);assert.equal(saved.stock,6);
assert.equal((await api('/admin/products',{...base,id:saved.id,cover_image:'/assets/preview.webp',image:'',variant_colour:'Golden Yellow',variant_size:'L',variant_label:'Golden Yellow / L'}))[0].status,200);
saved=(await api('/admin/products'))[1].products.find(p=>p.id===saved.id);
assert.equal(saved.cover_image,'/assets/preview.webp');assert.equal(saved.image,'');assert.equal(saved.variant_colour,'Golden Yellow');assert.equal(saved.variant_size,'L');
assert.equal((await api('/admin/products',{...base,id:saved.id,variant_label:'BAD'}))[0].status,400);
console.log('PASS: additive migration preserved legacy data; cover, gallery, variant image, explicit colour and size survive update/reopen; invalid label rejected.');
console.log('PASS: fresh schema, admin login, variations, pricing/coupon, checkout, signed callback, wrong signature/amount, duplicate notification, shipping, stock rollback and linked bundle oversell prevention.');
if(process.argv.includes('--serve')){
 const pub=new URL('../public/',import.meta.url).pathname;
 createServer(async(req,res)=>{try{
 const u=new URL(req.url,origin);
 if(u.pathname.startsWith('/api/')){let body=undefined;if(req.method!=='GET'){const chunks=[];for await(const c of req)chunks.push(c);body=Buffer.concat(chunks)}const r=await onRequest({request:new Request(u,{method:req.method,headers:req.headers,body}),env,params:{path:u.pathname.slice(5).split('/')}});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));return;}
 let p=join(pub,u.pathname);if(existsSync(p)&&statSync(p).isDirectory())p=join(p,'index.html');if(!existsSync(p)){res.writeHead(404);res.end();return}
 res.setHeader('content-type',{'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp'}[extname(p)]||'application/octet-stream');res.end(readFileSync(p));
 }catch(e){res.writeHead(500);res.end(String(e))}}).listen(8798,()=>console.log('LOCAL browser test server: '+origin));
}
