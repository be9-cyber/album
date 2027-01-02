// 기기끼리 기록 맞추기: 구글 로그인 + Firestore
// 아래 값은 비밀번호가 아니라 저장소 주소다. 기록은 저장소의 보안 규칙(본인 계정만 허용)이 지킨다.
const CFG=null;
const SDK='https://www.gstatic.com/firebasejs/13.5.1/firebase-';
export const on=!!CFG;

const canon=v=>Array.isArray(v)?'['+v.map(x=>canon(x??null)).join()+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join()+'}':JSON.stringify(v??null);
const h53=(s,seed=0)=>{let a=0xdeadbeef^seed,b=0x41c6ce57^seed;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}
  a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);return(4294967296*(2097151&b)+(a>>>0)).toString(36)};
const docId=k=>h53(k,1)+'-'+h53(k,2);
const MAX=900000;

/* api: snap() 지금 기록 전부, apply([[키,값|null]]) 받은 기록 쓰기, refs() 쓰는 사진 번호, cover(id), setCover(id,blob),
   state() / save(v) 맞춤 기억, reload(), busy() 입력 중인지, show({...}) 상태 표시 */
export const make=api=>{
  let F=null,auth=null,fs=null,user=null,S=null,active=false,stop=null,first=false,timer=0,pushing=false,again=false,inbox=new Map,seen=0,drain=0,draining=false,lost=null,bad='',run=0;
  const fresh=u=>({uid:u,since:0,m:{},d:{},cv:{}});
  const show=(st,msg)=>api.show({st,msg,name:user?.email||''});
  const fail=e=>{const c=String(e?.code||e);console.warn('sync',c);bad=/permission/.test(c)?'이 계정은 저장소에 들어갈 수 없어요. 저장소를 만든 구글 계정으로 로그인했는지 봐 주세요.':/exhausted/.test(c)?'오늘 쓸 수 있는 무료 양을 다 썼어요. 내일 다시 저절로 맞춰져요. 기록은 이 기기에 그대로 있어요.':'지금은 맞출 수 없어요. 기록은 이 기기에 그대로 있고, 앱을 다시 열면 이어서 맞춰요.';show('err',bad)};

  const open=async()=>{if(F)return;const[a,b,c]=await Promise.all(['app','auth','firestore'].map(n=>import(SDK+n+'.js')));
    const app=a.initializeApp(CFG);auth=b.getAuth(app);auth.languageCode='ko';fs=c.getFirestore(app);F={...b,...c};
    F.onAuthStateChanged(auth,u=>{user=u;if(u)begin();else{halt();show('out')}})};

  const halt=()=>{run++;active=false;stop?.();stop=null;lost?.();lost=null;first=false;inbox.clear();clearTimeout(timer);clearTimeout(drain)};
  // 같은 브라우저에 탭이 여러 개면 지금 보는 탭 하나만 맞춘다
  const claim=()=>new Promise(ok=>{if(!navigator.locks)return ok();navigator.locks.request('pankkoji-sync',{steal:true},()=>new Promise(r=>{lost=r;ok()})).catch(()=>{lost=null;if(active){halt();show('idle','다른 탭에서 맞추고 있어요')}})});
  const begin=async again1=>{
    if(active||!user)return;active=true;const me=++run;bad='';show('busy','맞추는 중이에요');await claim();if(me!==run)return;
    if(again1)await api.reload();
    S=await api.state();
    if(S&&S.uid!==user.uid){if(!confirm('이 기기에는 다른 계정과 맞춘 기록이 있어요. 지금 로그인한 계정에 합칠까요?')){halt();return F.signOut(auth)}S=null}
    S||=fresh(user.uid);S.cv||={};S.d||={};listen(me)};
  const col=n=>F.collection(fs,'users',user.uid,n);
  const listen=me=>{
    const q=F.query(col('rows'),F.where('t','>',F.Timestamp.fromMillis(Math.max(0,S.since-120000))),F.orderBy('t'));
    stop=F.onSnapshot(q,{includeMetadataChanges:true},s=>{if(me!==run)return;
      for(const c of s.docChanges()){if(c.type==='removed'||c.doc.metadata.hasPendingWrites)continue;const d=c.doc.data();if(typeof d.k!=='string')continue;inbox.set(d.k,d);seen=Math.max(seen,d.t?.toMillis?.()||0)}
      if(!s.metadata.fromCache)first=true;
      take()},fail)};

  const look=()=>{const m=new Map;for(const[k,v]of api.snap())m.set(k,{v,h:h53(canon(v))});return m};
  // 내가 고친 것에 고친 때를 적어 둔다
  const scan=m=>{let ch=false;const now=Date.now();
    for(const[k,x]of m){const s=S.m[k];if(s&&s.l===x.h){if(S.d[k]){delete S.d[k];ch=true}}else if(S.d[k]?.h!==x.h){S.d[k]={h:x.h,t:s?now:api.when(k,x.v)||now};ch=true}}
    for(const k in S.m)if(S.m[k].l!==null&&!m.has(k)&&S.d[k]?.h!==null){S.d[k]={h:null,t:now};ch=true}
    return ch};

  const take=async()=>{
    if(!first||draining)return;if(api.busy()){clearTimeout(drain);drain=setTimeout(take,1200);return}
    draining=true;const me=run;try{
      const box=inbox,top=seen;inbox=new Map;const m=look();scan(m);const go=[];
      for(const[k,d]of box){const h=d.v===null?'x':h53(d.v),s=S.m[k],L=m.get(k)?.h??null;
        if(s&&s.r===h)continue;
        if(L===h||L===null&&h==='x'){S.m[k]={l:L,r:h};delete S.d[k];continue}
        const mine=s?L!==s.l:L!==null;
        if(mine&&(!s&&h==='x'||(S.d[k]?.t||0)>d.c)){S.m[k]={l:s?s.l:'',r:h};continue}
        let v=null;if(d.v!==null)try{v=JSON.parse(d.v)}catch{continue}
        go.push([k,v,h])}
      if(go.length){await api.apply(go.map(x=>[x[0],x[1]]));const n=look();for(const[k,,h]of go){S.m[k]={l:n.get(k)?.h??null,r:h};delete S.d[k]}}
      if(me!==run)return;
      S.since=Math.max(S.since,top);if(box.size)await api.save(S);
      poke(go.length||box.size?50:0)
    }catch(e){fail(e)}finally{draining=false;if(inbox.size)take()}};

  const poke=(ms=1200)=>{if(!active||!first)return;clearTimeout(timer);timer=setTimeout(push,ms)};
  const push=async()=>{
    if(!active||!first)return;if(draining)return poke(300);if(pushing){again=true;return}pushing=true;const me=run;try{
      const m=look(),ch=scan(m),ks=Object.keys(S.d),known=Object.values(S.m).filter(s=>s.l!==null).length,gone=ks.filter(k=>S.d[k].h===null).length;
      // 기록이 한꺼번에 사라져 보이면 지우지 않고 저장소에서 다시 받는다
      if(gone>=20&&gone>known/2){S=fresh(user.uid);await api.save(S);stop?.();first=false;listen(me);return}
      if(ch)await api.save(S);
      await sendCovers(me);if(me!==run)return;
      let bt=null,n=0,sz=0,part=[],big=0;
      const flush=async()=>{if(!n)return;show('busy',`올리는 중이에요 (남은 기록 ${left}개)`);await bt.commit();if(me!==run)throw'halt';for(const[k,h,r]of part){S.m[k]={l:h,r};if(S.d[k]?.h===h)delete S.d[k]}await api.save(S);bt=null;n=sz=0;part=[]};
      let left=ks.length;
      for(const k of ks){left--;const x=m.get(k),v=x?canon(x.v):null,h=x?x.h:null;if(v&&v.length*3>MAX&&new Blob([v]).size>MAX){big++;continue}
        if(!x&&!S.m[k]){delete S.d[k];continue}
        const len=(v?.length||0)*2+600;if(n>=200||sz+len>4e6)await flush();
        bt||=F.writeBatch(fs);bt.set(F.doc(col('rows'),docId(k)),{k,v,c:S.d[k].t,t:F.serverTimestamp()});part.push([k,h,x?h:'x']);n++;sz+=len}
      await flush();await getCovers(me);if(me!==run)return;
      bad='';show('ok',big?`맞춰졌어요. 너무 큰 기록 ${big}개는 이 기기에만 있어요.`:'모두 맞춰졌어요')
    }catch(e){if(e!=='halt'&&me===run)fail(e)}finally{pushing=false;if(again){again=false;poke(300)}}};

  const shrink=async b=>{let q=.86,w=1600;const bm=await createImageBitmap(b);for(;;){const s=Math.min(1,w/Math.max(bm.width,bm.height)),c=document.createElement('canvas');c.width=Math.round(bm.width*s);c.height=Math.round(bm.height*s);c.getContext('2d').drawImage(bm,0,0,c.width,c.height);b=await new Promise(r=>c.toBlob(r,'image/jpeg',q));if(b.size<MAX||w<500)return b;w*=.8;q=.8}};
  const sendCovers=async me=>{const R=api.refs();for(const id of R){if(S.cv[id])continue;let b=await api.cover(id);if(!b)continue;if(b.size>=MAX)b=await shrink(b);
      show('busy','사진을 올리는 중이에요');await F.setDoc(F.doc(col('covers'),docId(id)),{id,type:b.type||'image/jpeg',b:F.Bytes.fromUint8Array(new Uint8Array(await b.arrayBuffer()))});if(me!==run)return;S.cv[id]=1;await api.save(S)}
    for(const id of Object.keys(S.cv))if(!R.has(id)&&!await api.cover(id)){await F.deleteDoc(F.doc(col('covers'),docId(id)));if(me!==run)return;delete S.cv[id];await api.save(S)}};
  const getCovers=async me=>{let n=0;for(const id of api.refs()){if(await api.cover(id))continue;const d=await F.getDoc(F.doc(col('covers'),docId(id)));if(me!==run)return;if(!d.exists())continue;const x=d.data();
      await api.setCover(id,new Blob([x.b.toUint8Array()],{type:/^image\/(jpeg|png|webp)$/.test(x.type)?x.type:'image/jpeg'}));S.cv[id]=1;n++;show('busy',`사진을 받는 중이에요 (${n})`)}
    if(n){await api.save(S);api.draw()}};

  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(active)poke(0)}else if(user&&!active)begin(true)});
  addEventListener('online',()=>poke(500));
  return{open,poke,
    login:async()=>{await open();const p=new F.GoogleAuthProvider;p.setCustomParameters({prompt:'select_account'});
      try{await F.signInWithPopup(auth,p)}catch(e){const c=String(e?.code||e);if(/closed-by-user|cancelled-popup/.test(c))return show('out');
        show('out',/popup-blocked/.test(c)?'로그인 창이 막혔어요. 브라우저에서 이 주소의 팝업을 허용하고 다시 눌러 주세요.':/unauthorized-domain/.test(c)?'저장소 설정의 승인된 도메인에 be9-cyber.github.io 를 추가해야 해요.':/operation-not-allowed|configuration-not-found/.test(c)?'저장소 설정에서 Google 로그인을 아직 켜지 않았어요.':'로그인하지 못했어요. 카톡 안에서 열었다면 삼성 인터넷이나 크롬으로 열어 주세요.')}},
    logout:async()=>{halt();await F.signOut(auth)}}};
