/* 장르·악기 듣기: 공개 모델(AST, AudioSet)을 폰 안에서 돌린다. 소리는 밖으로 나가지 않는다 */
let P=null;
onmessage=async e=>{try{
  if(!P){const{pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3');env.allowLocalModels=false;const F={};
    P=await pipeline('audio-classification','Xenova/ast-finetuned-audioset-10-10-0.4593',{dtype:'q8',progress_callback:p=>{if(p.status==='progress'&&p.total){F[p.file]=[p.loaded,p.total];let a=0,b=0;for(const v of Object.values(F)){a+=v[0];b+=v[1]}postMessage({load:a,total:b})}}})}
  for(let i=0;i<e.data.clips.length;i++){postMessage({at:i,of:e.data.clips.length});const o=await P(e.data.clips[i],{top_k:80});postMessage({i,o:o.map(x=>[x.label,Math.round(x.score*1e5)/1e5])})}
  postMessage({done:1})}catch(x){P=null;postMessage({err:String(x?.message||x).slice(0,200)})}};
