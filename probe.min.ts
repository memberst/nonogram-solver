import fs from'node:fs';
function U(t){
const L=t.split(/\r?\n/);let i=0;
while(i<L.length&&!L[i].trim())i++;
const[w,h]=L[i++].trim().split(/\s+/).map(Number);
const c=s=>{s=(s||'').trim();return s===''||s==='0'||s==='-'?[]:s.split(/[\s,]+/).map(Number);};
const R=[],C=[];
for(let r=0;r<h;r++)R.push(c(L[i++]));
for(let q=0;q<w;q++)C.push(c(L[i++]));
return{w,h,R,C};
}
function F(cl,n,kn,cap){
const o=[];
const r=(b,s)=>{
if(o.length>=cap)return false;
if(b===cl.length){
for(let k=s.length;k<n;k++)if(kn[k]===1)return true;
o.push(s+'0'.repeat(n-s.length));
return true;
}
const l=cl[b],rs=cl.slice(b+1),nd=rs.reduce((a,x)=>a+x+1,0);
for(let st=s.length;st+l+nd<=n;st++){
let ok=true;
for(let k=s.length;k<st;k++)if(kn[k]===1){ok=false;break;}
if(!ok)break;
for(let k=st;k<st+l;k++)if(kn[k]===0){ok=false;break;}
if(!ok)continue;
if(b+1<cl.length&&kn[st+l]===1)continue;
if(!r(b+1,s+'0'.repeat(st-s.length)+'1'.repeat(l)+(b+1<cl.length?'0':'')))return false;
if(o.length>=cap)return false;
}
return true;
};
if(!r(0,''))return null;
return o;
}
function B(g,p,i,r){
const n=r?p.w:p.h,o=[];
for(let k=0;k<n;k++)o.push(g[r?i*p.w+k:k*p.w+i]);
return o;
}
function L(cl,n){
const o=new Array(n).fill(0);let p=0;
for(const l of cl){for(let k=0;k<l;k++)o[p+k]=1;p+=l+1;}
return o;
}
function S(p){
const g=new Int8Array(p.w*p.h).fill(-1);
const one=(i,r)=>{
const n=r?p.w:p.h,kn=B(g,p,i,r);
if(!kn.includes(-1))return false;
const q=F(r?p.R[i]:p.C[i],n,kn,2000);
if(!q||!q.length)return false;
let ch=false;
for(let k=0;k<n;k++){
const idx=r?i*p.w+k:k*p.w+i;
if(g[idx]>=0)continue;
const a=q[0][k];let al=true;
for(const pl of q)if(pl[k]!==a){al=false;break;}
if(al){g[idx]=a==='1'?1:0;ch=true;}
}
return ch;
};
let ch=true;
while(ch){
ch=false;
for(let r=0;r<p.h;r++){const d=one(r,true);ch=ch||d;}
for(let c=0;c<p.w;c++){const d=one(c,false);ch=ch||d;}
}
const o=[];
for(let r=0;r<p.h;r++){
const q=F(p.R[r],p.w,B(g,p,r,true),2000);
o.push(q&&q.length?q[0]:L(p.R[r],p.w).join(''));
}
return o.join('\n')+'\n';
}
function main(){
const I=process.env.MAKEFUN_INPUT_DIR||'/input';
const O=process.env.MAKEFUN_OUTPUT_DIR||'/output';
for(let k=1;k<=10;k++){
const id='i'+String(k).padStart(3,'0');
try{
const t=fs.readFileSync(I+'/'+id+'/puzzle.txt','utf8');
const P=U(t),d=O+'/'+id;
fs.mkdirSync(d,{recursive:true});
const f=d+'/solution.txt';
fs.writeFileSync(f,S(P),'utf8');
try{fs.chmodSync(d,0o755);}catch{}
try{fs.chmodSync(f,0o644);}catch{}
}catch(e){try{console.error(id+': '+(e instanceof Error?e.message:String(e)));}catch{}}
}
}
main();
