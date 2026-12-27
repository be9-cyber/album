/* 분석실 계산: 소리 → 템포, 박, 조, 코드, 구간, 드럼. 워커로 돌고 폰 밖으로 아무것도 보내지 않는다 */
'use strict';
const SR=22050,HOP=441,FPS=SR/HOP; // 초당 50칸
const med=a=>{const b=Array.from(a).sort((x,y)=>x-y);return b.length?b[b.length>>1]:0},mean=a=>{let s=0;for(const v of a)s+=v;return a.length?s/a.length:0},clamp=(v,a,b)=>v<a?a:v>b?b:v;
const pct=(a,p)=>{const b=Array.from(a).sort((x,y)=>x-y);return b[Math.min(b.length-1,Math.floor(p*b.length))]||0};
function FFT(n){const c=new Float64Array(n/2),s=new Float64Array(n/2),r=new Uint32Array(n);for(let i=0;i<n/2;i++){c[i]=Math.cos(2*Math.PI*i/n);s[i]=Math.sin(2*Math.PI*i/n)}
  const lg=Math.log2(n);for(let i=0;i<n;i++){let x=i,y=0;for(let j=0;j<lg;j++){y=y<<1|x&1;x>>=1}r[i]=y}
  const re=new Float64Array(n),im=new Float64Array(n),w=new Float64Array(n);for(let i=0;i<n;i++)w[i]=.5-.5*Math.cos(2*Math.PI*i/n);
  return(x,o,mag)=>{for(let i=0;i<n;i++){const k=o+i,v=k>=0&&k<x.length?x[k]*w[i]:0;re[r[i]]=v}im.fill(0);
    for(let sz=2;sz<=n;sz<<=1){const h=sz>>1,st=n/sz;for(let i=0;i<n;i+=sz)for(let j=0,k=0;j<h;j++,k+=st){const a=i+j,b=a+h,tr=re[b]*c[k]+im[b]*s[k],ti=im[b]*c[k]-re[b]*s[k];re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti}}
    for(let i=0;i<mag.length;i++)mag[i]=Math.hypot(re[i],im[i])}}
/* 1. 짧은 창: 크기, 대역, 밝기, 타격 */
const EDGE=[20,60,150,400,2000,5000,11000]; // 서브, 저음, 중저음, 중음, 중고음, 고음
function frames(x,L,R){const N=2048,f=FFT(N),nb=N/2,T=Math.floor(x.length/HOP),mag=new Float64Array(nb),hz=SR/N,M=36,mel=h=>2595*Math.log10(1+h/700),inv=m=>700*(10**(m/2595)-1),lo=mel(30),hi=mel(11000),fb=[];
  for(let m=0;m<M;m++){const a=inv(lo+(hi-lo)*m/(M+1)),b=inv(lo+(hi-lo)*(m+1)/(M+1)),c=inv(lo+(hi-lo)*(m+2)/(M+1)),w=[];for(let k=1;k<nb;k++){const h=k*hz,v=h>a&&h<=b?(h-a)/(b-a):h>b&&h<c?(c-h)/(c-b):0;if(v>0)w.push([k,v])}if(!w.length)w.push([Math.max(1,Math.round(b/hz)),1]);fb.push(w)}
  const mels=[],bands=[],cen=new Float32Array(T),rms=new Float32Array(T),wid=new Float32Array(T),on=new Float32Array(T),kick=new Float32Array(T),snare=new Float32Array(T),hat=new Float32Array(T);let pm=null,pk=null;
  for(let t=0;t<T;t++){const o=t*HOP-N/2+HOP/2|0;f(x,o,mag);const m=new Float32Array(M),b=new Float32Array(6);let e=0,ce=0;
    for(let i=0;i<M;i++){let s=0;for(const[k,v]of fb[i])s+=mag[k]*v;m[i]=Math.log1p(s*2)}
    for(let k=1;k<nb;k++){const h=k*hz,p=mag[k]*mag[k];e+=p;ce+=p*h;for(let j=0;j<6;j++)if(h>=EDGE[j]&&h<EDGE[j+1]){b[j]+=p;break}}
    cen[t]=e>1e-6?ce/e:0;let s=0,mi=0,si=0;const z=t*HOP;for(let i=z;i<z+HOP&&i<x.length;i++){s+=x[i]*x[i];const a=(L[i]+R[i])/2,d=(L[i]-R[i])/2;mi+=a*a;si+=d*d}rms[t]=Math.sqrt(s/HOP);wid[t]=mi>1e-7?si/(mi+si):0;
    if(pm){let v=0;for(let i=0;i<M;i++)v+=Math.max(0,m[i]-pm[i]);on[t]=v/M}
    const lg=j=>Math.log1p(Math.sqrt(b[j]));if(pk){kick[t]=Math.max(0,lg(0)-pk[0])+Math.max(0,lg(1)-pk[1])*.8;snare[t]=Math.max(0,lg(3)-pk[3])*.25+Math.max(0,lg(4)-pk[4]);hat[t]=Math.max(0,lg(5)-pk[5])}pk=[lg(0),lg(1),lg(2),lg(3),lg(4),lg(5)];
    pm=m;mels.push(m);bands.push(b)}
  return{T,mels,bands,cen,rms,wid,on,kick,snare,hat}}
const flat=(o,w=20)=>{const n=o.length,r=new Float32Array(n);let s=0;const q=[];for(let i=0;i<n;i++){let a=0,c=0;for(let j=Math.max(0,i-w);j<=Math.min(n-1,i+w);j++){a+=o[j];c++}r[i]=Math.max(0,o[i]-a/c)}const sd=Math.sqrt(mean(r.map(v=>v*v)))||1;return r.map(v=>v/sd)};
/* 2. 템포와 박 */
const mean3=.35;
function tempo(on){const n=on.length,ac=l=>{const a=Math.floor(l),f=l-a;let s=0;for(let i=a+1;i<n;i++)s+=on[i]*(on[i-a]*(1-f)+on[i-a-1]*f);return s/(n-a)},z=mean(on.map(v=>v*v))||1,cand=[];
  for(let bpm=45;bpm<=220;bpm+=.5){const l=60*FPS/bpm;let s=0,w=0;for(const[k,g]of[[1,1],[2,.7],[3,.35],[4,.6]]){if(l*k<n*.6){s+=g*ac(l*k);w+=g}}const pr=Math.exp(-.5*(Math.log2(bpm/112)/.85)**2);cand.push([bpm,s/w/z*pr,s/w/z])}
  const pk=cand.filter((c,i)=>i>0&&i<cand.length-1&&c[1]>cand[i-1][1]&&c[1]>=cand[i+1][1]).sort((a,b)=>b[1]-a[1]);if(!pk.length)return[[110,0,0]];
  // 상위 후보마다 16분 격자를 대 보고, 타격이 격자에 얼마나 들어맞는지로 다시 줄 세운다
  const tot=on.reduce((a,v)=>a+v,0)||1;for(const c of pk.slice(0,10)){let best=0;for(let d=-1;d<=1;d+=.25){const st=60*FPS/(c[0]+d*c[0]/130)/4;for(let o=0;o<st;o+=1){let s=0,k=0;for(let t=o;t<n;t+=st){const i=Math.round(t);s+=Math.max(on[i]||0,on[i-1]||0,on[i+1]||0);k++}const v=s/tot-Math.min(1,3*k/n)*.9*mean3;if(v>best)best=v}}c[3]=best;c[1]*=.35+best*1.6}
  return pk.sort((a,b)=>(b[3]!=null)-(a[3]!=null)||b[1]-a[1])}
function beats(on,bpm){const n=on.length,P=60*FPS/bpm,sm=new Float32Array(n);for(let i=0;i<n;i++)sm[i]=.5*on[i]+.25*((on[i-1]||0)+(on[i+1]||0));const sc=new Float32Array(n),bk=new Int32Array(n).fill(-1);
  for(let i=0;i<n;i++){let b=-1e9,k=-1;for(let j=Math.max(0,Math.round(i-2*P));j<=i-P/2;j++){const v=sc[j]-110*Math.log((i-j)/P)**2;if(v>b){b=v;k=j}}if(k>=0&&b>0){sc[i]=sm[i]+b;bk[i]=k}else sc[i]=sm[i]}
  let e=n-1;for(let i=Math.max(0,Math.floor(n-P*1.2));i<n;i++)if(sc[i]>sc[e])e=i;const B=[];while(e>=0){B.push(e);e=bk[e]}B.reverse();
  // 조용한 앞뒤도 같은 간격으로 채운다
  while(B.length>1&&B[0]-P>-.35*P)B.unshift(Math.max(0,B[0]-P));while(B.at(-1)+P<n+.05*P)B.push(B.at(-1)+P);return B}
function fit(B){const n=B.length;if(n<4)return null;const mid=(n-1)/2,mb=mean(B);let a=0,b=0;for(let i=0;i<n;i++){a+=(i-mid)*(B[i]-mb);b+=(i-mid)**2}const p=a/b,r=B.map((v,i)=>v-(mb+p*(i-mid))),sd=Math.sqrt(mean(r.map(v=>v*v)));return{p,off:mb-p*mid,sd}}
/* 3. 음높이: 조율, 크로마, 베이스 */
function pitch(x){const N=8192,f=FFT(N),hop=2205,T=Math.floor(x.length/hop),hz=SR/N,mag=new Float64Array(1600),K=mag.length,all=[],dev=new Float64Array(20);
  for(let t=0;t<T;t++){f(x,t*hop-N/2+hop/2|0,mag);const pk=[];let mx=0;for(let k=8;k<K-1;k++)if(mag[k]>mx)mx=mag[k];
    for(let k=10;k<K-1;k++)if(mag[k]>mag[k-1]&&mag[k]>=mag[k+1]&&mag[k]>mx*.004+1e-3){const a=Math.log(mag[k-1]+1e-9),b=Math.log(mag[k]),c=Math.log(mag[k+1]+1e-9),d=(a-c)/(2*(a-2*b+c)||1);pk.push([69+12*Math.log2((k+clamp(d,-.5,.5))*hz/440),mag[k]])}
    all.push(pk);for(const[m,a]of pk)if(m>45&&m<88){const d=m-Math.round(m);dev[Math.floor((d+.5)*20)%20]+=Math.sqrt(a)}}
  let cs=0,sn=0;for(let i=0;i<20;i++){const g=2*Math.PI*((i+.5)/20-.5);cs+=dev[i]*Math.cos(g);sn+=dev[i]*Math.sin(g)}const tun=Math.atan2(sn,cs)/(2*Math.PI);
  const C=all.map(p=>{const c=new Float32Array(12),b=new Float32Array(12),lo=p.reduce((a,q)=>q[0]-tun>27&&q[0]-tun<52&&q[1]>a?q[1]:a,0);
    for(const[m0,a]of p){const m=m0-tun,r=Math.round(m),d=m-r,w=Math.exp(-(d*d)/(2*.13*.13));if(m>=43&&m<96){const g=Math.sqrt(a)*w*Math.exp(-.5*((m-64)/14)**2);for(const[h,q]of[[0,1],[12,.5],[19,.35],[28,.18]]){c[((r-h)%12+12)%12]+=h?g*q*.35:g}}if(m>=27&&m<53&&a>lo*.25)b[(r%12+12)%12]+=a*w*(m<48?1:.5)}return{c,b}});
  // 순간적인 타격을 누른다
  const S=C.map((_,t)=>{const c=new Float32Array(12);for(let k=0;k<12;k++)c[k]=med([C[Math.max(0,t-1)].c[k],C[t].c[k],C[Math.min(T-1,t+1)].c[k]]);return{c,b:C[t].b}});return{S,fps:SR/hop,tun:Math.round(tun*100)}}
const nrm=c=>{const n=Math.sqrt(c.reduce((a,v)=>a+v*v,0))||1;return Array.from(c,v=>v/n)};
const MAJ=[5,2,3.5,2,4.5,4,2,4.5,2,3.5,1.5,4],MIN=[5,2,3.5,4.5,2,4,2,4.5,3.5,2,1.5,4]; // Temperley 계열
function keyOf(c){const mc=mean(c),out=[];for(let r=0;r<12;r++)for(const[md,P]of[[0,MAJ],[1,MIN]]){const mp=mean(P);let a=0,b=0,d=0;for(let i=0;i<12;i++){const x=c[(i+r)%12]-mc,y=P[i]-mp;a+=x*y;b+=x*x;d+=y*y}out.push({r,md,s:a/Math.sqrt(b*d||1)})}return out.sort((a,b)=>b.s-a.s)}
/* 4. 코드 */
const Q=[['',[0,4,7],0],['m',[0,3,7],0],['7',[0,4,7,10],.045],['maj7',[0,4,7,11],.04],['m7',[0,3,7,10],.035],['sus4',[0,5,7],.085],['dim',[0,3,6],.06],['m7b5',[0,3,6,10],.07]];
const TPL=[];for(let r=0;r<12;r++)for(let q=0;q<Q.length;q++){const v=new Float32Array(12);Q[q][1].forEach((i,j)=>v[(r+i)%12]=j===0?1:j===1?.95:j===2?.85:.75);TPL.push({r,q,v:nrm(v)})}
const DIA=[[0,2,4,5,7,9,11],[0,2,3,5,7,8,10]];
function chords(bc,bb,key){const n=bc.length,S=TPL.length,sc=[];for(let t=0;t<n;t++){const m=mean(bc[t]),c=nrm(bc[t].map(v=>Math.max(0,v-m*.45))),b=nrm(bb[t]),e=new Float32Array(S);
    for(let s=0;s<S;s++){const p=TPL[s];let v=0,out=0;for(let i=0;i<12;i++)v+=c[i]*p.v[i];const deg=Q[p.q][1].map(i=>((p.r+i-key.r)%12+12)%12);out=deg.filter(d=>!DIA[key.md].includes(d)&&!(key.md&&d===11)).length;e[s]=v+.22*b[p.r]+.05*(b[(p.r+7)%12]+b[(p.r+4)%12])-Q[p.q][2]-out*.035}sc.push(e)}
  const D=new Float32Array(S),BP=[];for(let t=0;t<n;t++){let b=0;for(let s=1;s<S;s++)if(D[s]>D[b])b=s;const m=D[b],bp=new Int16Array(S),nd=new Float32Array(S);for(let s=0;s<S;s++){const sw=TPL[s].r===TPL[b].r?.17:.27;if(D[s]>=m-sw){bp[s]=s;nd[s]=D[s]+sc[t][s]}else{bp[s]=b;nd[s]=m-sw+sc[t][s]}}BP.push(bp);D.set(nd)}
  let s=0;for(let i=1;i<S;i++)if(D[i]>D[s])s=i;const P=new Array(n);for(let t=n-1;t>=0;t--){P[t]=s;s=BP[t][s]}return P.map((k,t)=>{const o=sc[t],v=o[k];let nx=-9;for(let i=0;i<S;i++)if(TPL[i].r!==TPL[k].r&&o[i]>nx)nx=o[i];return{r:TPL[k].r,q:TPL[k].q,c:clamp((v-nx)*4+.35,0,1)}})}
/* 5. 구간 */
function cutUp(F,phase,m,n){const L=n>=96?16:n>=36?8:4;if(n<L*2)return[0,n];const nov=new Float32Array(n+1),dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s};
  for(let c=L;c<=n-L;c++){let a=0,b=0,x=0,k=0;for(let i=0;i<L;i++)for(let j=0;j<L;j++){const w=Math.exp(-((i*i+j*j)/(L*L)));a+=w*dot(F[c-1-i],F[c-1-j]);b+=w*dot(F[c+i],F[c+j]);x+=w*2*dot(F[c-1-i],F[c+j]);k+=2*w}nov[c]=(a+b-x)/k}
  const th=mean(nov.slice(L,n-L+1))+.35*Math.sqrt(mean(nov.slice(L,n-L+1).map(v=>(v-mean(nov.slice(L,n-L+1)))**2))),mn=Math.max(m*2,n>=36?16:8),c=[];
  for(let i=phase;i<=n;i+=m){if(i<mn/2||i>n-mn/2)continue;let v=0;for(let d=-1;d<=1;d++)v=Math.max(v,(nov[i+d]||0)-.02*Math.abs(d));const four=((i-phase)/m)%4===0?1.15:((i-phase)/m)%2===0?1.05:1;c.push([i,v*four])}
  const pick=[];for(const[i,v]of c.sort((a,b)=>b[1]-a[1]))if(v>Math.max(th,n<96?.17:.1)&&pick.every(p=>Math.abs(p-i)>=mn))pick.push(i);return[0,...pick.sort((a,b)=>a-b),n]}
function analyze(L,R,say=()=>{},want=0,sh=0,wk=null){
  const n=L.length,x=new Float32Array(n);let mx=0;for(let i=0;i<n;i++){x[i]=(L[i]+R[i])/2;mx=Math.max(mx,Math.abs(x[i]))}if(mx<1e-4||n<SR*4)throw Error('short');const g=.9/mx;for(let i=0;i<n;i++)x[i]*=g;
  say('소리를 잘게 나누고 있어요');const f=frames(x,L,R),dur=n/SR;say('박을 찾고 있어요');
  const on=flat(f.on),cand=tempo(on);if(want){cand.sort((a,b)=>Math.abs(a[0]-want)-Math.abs(b[0]-want));if(Math.abs(cand[0][0]-want)>want*.03)cand.unshift([want,1,.3])}let bpm=cand[0][0],B=beats(on,bpm),q=fit(B);if(q){const lim=.04*bpm;const b2=60*FPS/q.p;if(Math.abs(b2-bpm)<lim)bpm=b2}
  // 박이 킥 사이(스네어)에 걸렸으면 반 박 옮긴다
  {const P=60*FPS/bpm,k=flat(f.kick),at2=(a,t)=>{const i=Math.round(t);return Math.max(a[i-1]||0,a[i]||0,a[i+1]||0)},k0=mean(B.map(t=>at2(k,t))),k1=mean(B.map(t=>at2(k,t+P/2))),o0=mean(B.map(t=>at2(on,t))),o1=mean(B.map(t=>at2(on,t+P/2)));if(k1>k0*1.35&&o1>o0*.7){B=B.map(t=>t+P/2).filter(t=>t<f.T);if(B[0]>P*.8)B.unshift(B[0]-P);q=fit(B)}}
  // 흔들림이 작으면 고른 격자로 맞춘다
  const steady=q&&q.sd<Math.max(1.6,q.p*.05);if(steady){let off=q.off,p=q.p;while(off-p>=-1)off-=p;while(off<-1)off+=p;B=[];for(let t=off;t<f.T-.2*p;t+=p)B.push(Math.max(0,t))}
  const alt=[...new Set([bpm/2,bpm*2].filter(v=>v>=50&&v<=200).map(v=>Math.round(v*10)/10))],nb=B.length,at=i=>i>=nb?Math.min(f.T,B[nb-1]+(B[nb-1]-B[nb-2])*(i-nb+1)):B[i];
  say('음높이와 조를 보고 있어요');const P=pitch(x),bc=[],bb=[];
  for(let i=0;i<nb;i++){const a=at(i)/FPS,b=at(i+1)/FPS,c=new Float32Array(12),l=new Float32Array(12);let k=0;for(let t=Math.floor((a+.03)*P.fps);t<Math.max(b*P.fps,a*P.fps+1)&&t<P.S.length;t++){for(let j=0;j<12;j++){c[j]+=P.S[t].c[j];l[j]+=P.S[t].b[j]}k++}bc.push(Array.from(c,v=>v/(k||1)));bb.push(Array.from(l,v=>v/(k||1)))}
  const sum=(a,s,e)=>{const c=new Array(12).fill(0);for(let i=s;i<e;i++){const v=nrm(a[i]);for(let j=0;j<12;j++)c[j]+=v[j]}return c};
  const mixK=(s,e)=>{const a=nrm(sum(bc,s,e)),b=nrm(sum(bb,s,e));return a.map((v,i)=>v+.25*b[i])};let ks=keyOf(mixK(0,nb)),key=ks[0];
  say('코드를 듣고 있어요');let ch=chords(bc,bb,key);
  // 음 구성이 비슷한 조끼리는, 어느 코드와 베이스에 오래 머무는지로 가른다
  if(wk){key=ks.find(k=>k.r===wk.r&&k.md===wk.md)||key;ch=chords(bc,bb,key)}else{const bh=nrm(sum(bb,0,nb)),w=k=>{let s=0;ch.forEach((c,i)=>{const mn=[1,4].includes(c.q)?1:[5].includes(c.q)?k.md:0;if(c.r===k.r&&mn===k.md)s+=1+(i<2)*3+(i>=nb-4)*.5});return s/nb},v=k=>k.s+.42*w(k)+.12*bh[k.r];let b=key;for(const k of ks.slice(0,7))if(ks[0].s-k.s<.3&&v(k)>v(b)+1e-6)b=k;if(b!==key){key=b;ch=chords(bc,bb,key)}ks.sort((a,b)=>v(b)-v(a))}
  // 마디: 킥과 코드 바뀜이 모이는 자리
  const pk=(a,t,w=2)=>{let v=0;for(let i=Math.max(0,Math.round(t)-w);i<=Math.min(a.length-1,Math.round(t)+w);i++)if(a[i]>v)v=a[i];return v},kk=flat(f.kick),sn=flat(f.snare),hh=flat(f.hat);
  const bk=B.map(t=>pk(kk,t)),bs=B.map(t=>pk(sn,t)),cg=ch.map((c,i)=>i&&(c.r!==ch[i-1].r)?1:0),score=m=>{let best=[-1e9,0];for(let p=0;p<m;p++){let s=0,k=0;for(let i=p;i<nb;i+=m){s+=cg[i]*2.2+Math.min(3,bk[i])*.5-Math.min(3,bs[i])*.35;k++}s/=k||1;if(s>best[0]+1e-6)best=[s,p]}const av=mean(cg)*2.2+mean(bk.map(v=>Math.min(3,v)))*.5-mean(bs.map(v=>Math.min(3,v)))*.35;return[best[0]-av,best[1]]};
  const lag=m=>{let s=0,k=0;for(let i=m;i<nb;i++){s+=(bk[i]-mean(bk))*(bk[i-m]-mean(bk))+(bs[i]-mean(bs))*(bs[i-m]-mean(bs));k++}return s/(k||1)};
  const s4=score(4),s3=score(3),meter=nb>=18&&s3[0]>s4[0]*1.35&&lag(3)>Math.max(lag(4),lag(2))*1.2?3:4,ph=((meter===3?s3:s4)[1]+sh)%meter;
  // 박마다 특징
  say('구간을 나누고 있어요');const cols=36,bf=B.map((_,i)=>{const a=Math.round(at(i)),b=Math.max(a+1,Math.round(at(i+1))),m=new Float32Array(cols),bd=new Float32Array(6);let r=0,c=0,w=0,o=0,k=0;for(let t=a;t<b&&t<f.T;t++){for(let j=0;j<cols;j++)m[j]+=f.mels[t][j];for(let j=0;j<6;j++)bd[j]+=f.bands[t][j];r+=f.rms[t]**2;c+=f.cen[t];w+=f.wid[t];o+=on[t]>1.1?1:0;k++}k=k||1;return{m:m.map(v=>v/k),bd:Array.from(bd,v=>10*Math.log10(v/k+1e-6)),db:10*Math.log10(r/k+1e-9),cen:c/k,wid:w/k,den:o}});
  const mm=new Float32Array(cols);bf.forEach(b=>b.m.forEach((v,j)=>mm[j]+=v/nb));const ms=new Float32Array(cols);bf.forEach(b=>b.m.forEach((v,j)=>ms[j]+=(v-mm[j])**2/nb));const Fv=bf.map((b,i)=>{const a=nrm(Array.from(b.m,(v,j)=>(v-mm[j])/(Math.sqrt(ms[j])+.05))),mc=mean(bc[i]),c=nrm(bc[i].map(v=>v-mc));return[...a.map(v=>v*.85),...c.map(v=>v*.32)]});
  const cut0=cutUp(Fv,ph,meter,nb),T=i=>Math.round(at(i)/FPS*100)/100;
  const avg=(k,s,e)=>mean(bf.slice(s,e).map(b=>b[k])),db=(s,e)=>10*Math.log10(mean(bf.slice(s,e).map(b=>10**(b.db/10)))+1e-9);
  // 드럼 격자: 한 마디를 16칸(3박은 12칸)으로 접어 평균
  const sb=meter*4,grid=(s,e)=>{const o={k:new Array(sb).fill(0),s:new Array(sb).fill(0),h:new Array(sb).fill(0)},st=s+((ph-s)%meter+meter)%meter;let bars=0;for(let i=st;i+meter<=e;i+=meter){bars++;for(let b=0;b<meter;b++)for(let u=0;u<4;u++){const t=at(i+b)+(at(i+b+1)-at(i+b))*u/4;o.k[b*4+u]+=Math.min(4,pk(kk,t,1));o.s[b*4+u]+=Math.min(4,pk(sn,t,1));o.h[b*4+u]+=Math.min(4,pk(hh,t,1))}}
    for(const k in o){const a=o[k].map(v=>v/(bars||1)),m=Math.max(...a);o[k]=a.map(v=>m<.9?0:Math.round(clamp((v-.25*m)/(.75*m),0,1)*9))}return{...o,bars}};
  const swing=()=>{const h=[];for(let i=0;i<nb-1;i++){const a=at(i),p=at(i+1)-a;for(let b=0;b<2;b++){let bi=-1,bv=1.2;for(let t=Math.round(a+p*(b*.5+.18));t<=Math.round(a+p*(b*.5+.40));t++)if(hh[t]+on[t]*.5>bv){bv=hh[t]+on[t]*.5;bi=t}if(bi>0)h.push(((bi-a)/p-b*.5)*2)}}const e=[];for(let i=0;i<nb-1;i++){const a=at(i),p=at(i+1)-a;let bi=-1,bv=1.2;for(let t=Math.round(a+p*.4);t<=Math.round(a+p*.76);t++)if(hh[t]+on[t]*.5>bv){bv=hh[t]+on[t]*.5;bi=t}if(bi>0)e.push((bi-a)/p)}return{s16:h.length>nb*.4&&pct(h,.75)-pct(h,.25)<.13?Math.round(med(h)*100):50,s8:e.length>nb*.35&&pct(e,.75)-pct(e,.25)<.13?Math.round(med(e)*100):50}};
  const nz=t=>{let b=0,s=-1;const m=bb[t];for(let i=0;i<12;i++)if(m[i]>s){s=m[i];b=i}return s>1e-3?b:-1};
  const seg=(s,e)=>{const o=[];for(let i=s;i<e;i++){const c=ch[i],l=o.at(-1);if(l&&l.r===c.r&&l.q===c.q)l.n++;else o.push({r:c.r,q:c.q,b:i,n:1,c:0})}o.forEach(z=>{z.c=Math.round(mean(ch.slice(z.b,z.b+z.n).map(v=>v.c))*100)/100;const bs=sum(bb,z.b,z.b+z.n);let m=0;for(let i=1;i<12;i++)if(bs[i]>bs[m])m=i;z.bass=m});return o};
  const V=[],sec=[],LB=[];let cut=cut0;const label=(s,e)=>{const v=nrm(Fv[0].map((_,j)=>mean(Fv.slice(s,e).map(a=>a[j])))),lv=db(s,e);let lab=-1,bst=.8;V.forEach((u,k)=>{const d=u.v.reduce((a,x,j)=>a+x*v[j],0)-Math.abs(u.lv-lv)*.03;if(d>bst){bst=d;lab=k}});if(lab<0){V.push({v,lv});lab=V.length-1}return lab};
  // 이웃한 같은 구간은 하나로 잇는다. 아주 길면 그대로 둔다
  {const c=[0];for(let i=0;i<cut0.length-1;i++){const l=label(cut0[i],cut0[i+1]);if(LB.length&&LB.at(-1)===l)c[c.length-1]=cut0[i+1];else{LB.push(l);c.push(cut0[i+1])}}cut=c}
  for(let i=0;i<cut.length-1;i++){const s=cut[i],e=cut[i+1],lv=db(s,e),lab=LB[i];
    const kk2=keyOf(mixK(s,e)),mod=kk2[0].s-(kk2.find(k=>k.r===key.r&&k.md===key.md)?.s||0)>.16&&e-s>=16?{r:kk2[0].r,md:kk2[0].md}:null;
    sec.push({a:T(s),b:i===cut.length-2?Math.round(dur*100)/100:T(e),s,e,lab,db:lv,bd:[0,1,2,3,4,5].map(j=>mean(bf.slice(s,e).map(b=>b.bd[j]))),cen:Math.round(avg('cen',s,e)),wid:avg('wid',s,e),den:avg('den',s,e),dr:grid(s,e),mod})}
  const tl=bf.map(b=>[b.db,...b.bd,b.cen,b.wid*100,b.den].map(v=>Math.round(v*10)/10)),wv=[],W=600;for(let i=0;i<W;i++){let m=0;for(let j=Math.floor(i*n/W);j<(i+1)*n/W;j+=7)m=Math.max(m,Math.abs(x[j]));wv.push(Math.round(m*100))}
  const all=f.rms,cr=20*Math.log10(1/ (Math.sqrt(mean(all.map(v=>v*v)))/.9+1e-9));let el=0,er=0;for(let i=0;i<n;i+=3){el+=L[i]*L[i];er+=R[i]*R[i]}
  return{v:1,dur:Math.round(dur*100)/100,bpm:Math.abs(bpm-Math.round(bpm))<.13?Math.round(bpm):Math.round(bpm*10)/10,alt,steady:!!steady,bs:clamp(cand[0][2],0,1),meter,ph,beats:B.map((_,i)=>T(i)),key:{r:key.r,md:key.md,s:Math.round(key.s*100)/100},key2:ks.filter(k=>k!==key).slice(0,2).map(k=>({r:k.r,md:k.md,s:Math.round(k.s*100)/100})),tun:P.tun,ch:seg(0,nb),bass:B.map((_,i)=>nz(i)),sec,sw:swing(),crest:Math.round(cr*10)/10,wid:Math.round(mean(f.wid)*1000)/10,tl,wv,grid:grid(0,nb)}}
if(typeof module!=='undefined')module.exports={analyze,SR,Q};
else onmessage=e=>{try{const r=analyze(e.data.L,e.data.R,m=>postMessage({say:m}),e.data.bpm||0,e.data.sh||0,e.data.key||null);postMessage({ok:r})}catch(x){postMessage({err:String(x.message||x)})}};
