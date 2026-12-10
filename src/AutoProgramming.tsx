import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Clock3, Music2, Radio, Megaphone, Mic2, Play, Pause, Square, Upload, Wand2, RefreshCw, Volume2, SkipForward } from "lucide-react";
import { supabase } from "./lib/supabase";

type Kind = "music" | "jingle" | "commercial";
type Media = { id: string; title: string; url: string; duration_seconds: number; storage_path?: string | null; kind: Kind };
type SharedMedia = Media & { genre: string; uploaded_by: string };
type SpeakerStyle = "talita" | "caipira";
type QueueItem = Media | { id: string; title: string; url: string; duration_seconds: number; kind: "talita"; speechText: string } | { id: string; title: string; url: string; duration_seconds: number; kind: "youtube"; videoId: string; playlistIndex: number };
declare global { interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void } }
const GENRES = ["Gospel","Sertanejo","Funk","Pagode","Samba","Forró","Arrocha","Axé","Pop Nacional","Pop Internacional","Rock Nacional","Rock Internacional","MPB","Gaúcha/Regional","Eletrônica","Dance","Hip-Hop/Rap","Reggae","Brega","Flashback"];
type Props = { stationId: string; playlistId: string | null; demoMode: boolean; onCreatePlaylist: () => Promise<void> };
const labels: Record<Kind | "talita" | "youtube",string> = { music: "Músicas", jingle: "Vinhetas", commercial: "Comerciais", talita: "Locução Talita", youtube: "YouTube" };
const icons = { music: Music2, jingle: Radio, commercial: Megaphone };
const shuffle = <T,>(items:T[]) => [...items].sort(()=>Math.random()-0.5);
const fmt = (v:number) => { const s=Math.max(0,Math.floor(v||0)); return `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`; };
const safeName = (v:string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9._-]+/g,"-").slice(-100);
const durationOf = (file:File) => new Promise<number>(resolve => { const a=document.createElement("audio"); const u=URL.createObjectURL(file); let settled=false; const finish=(d:number)=>{if(settled)return;settled=true;window.clearTimeout(timer);URL.revokeObjectURL(u);resolve(d)}; const timer=window.setTimeout(()=>finish(0),8000); a.preload="metadata";a.onloadedmetadata=()=>finish(Number.isFinite(a.duration)?a.duration:0);a.onerror=()=>finish(0);a.src=u; });

export default function AutoProgramming({ stationId, playlistId, demoMode, onCreatePlaylist }: Props) {
  const [library,setLibrary]=useState<Record<Kind,Media[]>>({music:[],jingle:[],commercial:[]});
  const [sharedCatalog,setSharedCatalog]=useState<SharedMedia[]>([]);
  const [selectedGenre,setSelectedGenre]=useState("Gospel");
  const [interval,setIntervalMinutes]=useState(15);
  const [generated,setGenerated]=useState(false);
  const generatedRef=useRef(false);
  const [youtubePlayerReady,setYoutubePlayerReady]=useState(false);
  const [playing,setPlaying]=useState(false);
  const [index,setIndex]=useState(0);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [uploadProgress,setUploadProgress]=useState<{done:number;total:number;file:string;phase:string}|null>(null);
  const [now,setNow]=useState(new Date());
  const [clockVoice,setClockVoice]=useState("");
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]);
  const [elapsed,setElapsed]=useState(0);
  const [youtubeUrl,setYoutubeUrl]=useState("");
  const [youtubePlaylistId,setYoutubePlaylistId]=useState("");
  const [youtubeEnabled,setYoutubeEnabled]=useState(true);
  const [youtubeMixEvery,setYoutubeMixEvery]=useState(2);
  const [speakerStyle,setSpeakerStyle]=useState<SpeakerStyle>("talita");
  const [activeYoutubeTitle,setActiveYoutubeTitle]=useState("");
  const [youtubeVideos,setYoutubeVideos]=useState<Array<{id:string;title:string;videoId:string}>>([]);
  const [youtubeReady,setYoutubeReady]=useState(false);
  const youtubeHost=useRef<HTMLDivElement>(null);
  const youtubePlayer=useRef<any>(null);
  const audio=useRef<HTMLAudioElement>(null);
  const queueRef=useRef<QueueItem[]>([]);
  const indexRef=useRef(0);
  const startAt=useRef(0);
  const spokenMinute=useRef("");
  const hourlyPending=useRef(false);
  const lastAd=useRef(0);
  const pausedForSpeech=useRef(false);
  const localUrls=useRef<string[]>([]);

  useEffect(()=>{
    if(window.YT?.Player){setYoutubeReady(true);return;}
    window.onYouTubeIframeAPIReady=()=>setYoutubeReady(true);
    if(!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')){const script=document.createElement("script");script.src="https://www.youtube.com/iframe_api";document.head.appendChild(script);}
  },[]);
  useEffect(()=>{
    if(!youtubeReady||!youtubeHost.current||youtubePlayer.current)return;
    youtubePlayer.current=new window.YT.Player(youtubeHost.current,{height:"200",width:"320",videoId:"",playerVars:{controls:1,rel:0,playsinline:1},events:{onStateChange:(event:any)=>{if(event.data===window.YT.PlayerState.ENDED&&generatedRef.current)void playIndex(indexRef.current+1);if(event.data===window.YT.PlayerState.PLAYING){setPlaying(true);const data=youtubePlayer.current?.getVideoData?.();if(data?.title){setActiveYoutubeTitle(data.title);const current=queueRef.current[indexRef.current];if(current?.kind==="youtube")current.title=data.title;}}if(event.data===window.YT.PlayerState.PAUSED)setPlaying(false);},onReady:()=>setYoutubePlayerReady(true)}});
  },[youtubeReady]);
  useEffect(()=>{
    if(!youtubePlaylistId||!youtubePlayer.current||!youtubePlayerReady)return;
    setYoutubeVideos([]);setNotice("MiniNet: lendo a playlist do YouTube e montando a lista de faixas...");
    youtubePlayer.current.cuePlaylist({listType:"playlist",list:youtubePlaylistId,index:0});
    let lastLength=0,stableReads=0,reads=0;
    const check=window.setInterval(()=>{reads++;const ids=(youtubePlayer.current?.getPlaylist?.()||[]) as string[];if(ids.length){setYoutubeVideos(ids.map((videoId:string,i:number)=>({id:`yt-${i}-${videoId}`,title:`Faixa ${String(i+1).padStart(3,"0")} · YouTube`,videoId})));if(ids.length===lastLength)stableReads++;else stableReads=0;lastLength=ids.length;if(stableReads>=4||reads>=120){window.clearInterval(check);setNotice(`MiniNet carregado: ${ids.length} faixa(s) na lista separada. Gere a programação para misturar com a rádio.`);}}else if(reads>=120){window.clearInterval(check);setNotice("O YouTube não disponibilizou a lista. Confira se o link é público e se a playlist permite incorporação.");}},500);
    return()=>window.clearInterval(check);
  },[youtubePlaylistId,youtubeReady,youtubePlayerReady]);

  const load=useCallback(async()=>{
    if(demoMode||!supabase){setSharedCatalog([]);setLibrary({music:[],jingle:[],commercial:[]});return;}
    const {data:catalog,error:catalogError}=await supabase.from("pdcloud_shared_music").select("id,title,genre,storage_path,duration_seconds,uploaded_by").order("title",{ascending:true});
    if(catalogError){setNotice(catalogError.message);return;}
    setSharedCatalog((catalog||[]).map((row:any)=>({...row,url:"",kind:"music"})) as SharedMedia[]);
    if(!stationId){setLibrary({music:[],jingle:[],commercial:[]});return;}
    const {data:selections,error:selectionError}=await supabase.from("pdcloud_station_music").select("music_id").eq("station_id",stationId);
    if(selectionError){setNotice(selectionError.message);return;}
    const selectedIds=(selections||[]).map((x:any)=>x.music_id);
    const selected=(catalog||[]).filter((x:any)=>selectedIds.includes(x.id));
    const selectedRows:Media[]=await Promise.all(selected.map(async(row:any)=>{
      const signed=await supabase!.storage.from("shared-music").createSignedUrl(row.storage_path,3600);
      return {id:row.id,title:row.title,duration_seconds:row.duration_seconds||0,storage_path:row.storage_path,url:signed.data?.signedUrl||"",kind:"music"};
    }));
    const {data:lists,error:listError}=await supabase.from("playlists").select("id").eq("station_id",stationId);
    if(listError){setNotice(listError.message);return;}
    const ids=(lists||[]).map((x:any)=>x.id);
    let privateRows:Media[]=[];
    if(ids.length){
      const {data,error}=await supabase.from("playlist_items").select("id,title,duration_seconds,storage_path,position,media_type").in("playlist_id",ids).in("media_type",["jingle","commercial"]).order("position",{ascending:true});
      if(error){setNotice(error.message);return;}
      privateRows=await Promise.all((data||[]).map(async(row:any)=>{
        const signed=row.storage_path?await supabase!.storage.from("cloud-audio").createSignedUrl(row.storage_path,3600):{data:null};
        return {id:row.id,title:row.title,duration_seconds:row.duration_seconds||0,storage_path:row.storage_path,url:signed.data?.signedUrl||"",kind:(row.media_type||"jingle") as Kind};
      }));
    }
    setLibrary({music:selectedRows,jingle:privateRows.filter(x=>x.kind==="jingle"),commercial:privateRows.filter(x=>x.kind==="commercial")});
  },[demoMode,stationId]);

  useEffect(()=>{void load();},[load]);
  useEffect(()=>{const update=()=>setNow(new Date());const t=window.setInterval(update,1000);return()=>window.clearInterval(t);},[]);
  useEffect(()=>{if(!("speechSynthesis" in window))return;const refresh=()=>setVoices(window.speechSynthesis.getVoices().filter(v=>/pt[-_]BR/i.test(v.lang)));refresh();window.speechSynthesis.onvoiceschanged=refresh;return()=>{window.speechSynthesis.onvoiceschanged=null;};},[]);
  useEffect(()=>()=>{localUrls.current.forEach(URL.revokeObjectURL);window.speechSynthesis?.cancel();},[]);

  const addFiles=async(kind:Kind,event:ChangeEvent<HTMLInputElement>)=>{
    const input=event.currentTarget;const files=Array.from(input.files||[]);input.value="";if(!files.length){setNotice("Nenhum arquivo foi selecionado. No Windows, abra a pasta e confirme a seleção dos arquivos de áudio.");return;}
    const valid=files.filter(file=>file.type.startsWith("audio/")||/\.(mp3|wav|ogg|m4a|aac|flac|opus|wma)$/i.test(file.name));
    if(!valid.length){setNotice("A seleção não contém áudio compatível. Formatos aceitos: MP3, WAV, OGG, M4A, AAC, FLAC, OPUS e WMA.");return;}
    const limits:Record<Kind,number>={music:1000,jingle:30,commercial:100};
    const remaining=limits[kind]-library[kind].length;
    if(valid.length>remaining){setNotice("Limite da pasta "+labels[kind]+": "+limits[kind]+" arquivos. Restam "+Math.max(0,remaining)+" vaga(s).");return;}
    const tooLarge=valid.find(file=>file.size>100*1024*1024);if(tooLarge){setNotice("O arquivo "+tooLarge.name+" ultrapassa o limite de 100 MB. Divida ou comprima esse áudio e tente novamente.");return;}
    if(!demoMode&&(!supabase||!stationId)){setNotice("Selecione uma emissora antes de enviar os arquivos.");return;}
    if(!demoMode&&kind!=="music"&&!playlistId){setNotice("Crie ou selecione uma playlist para guardar vinhetas e comerciais.");return;}
    setBusy(true);setNotice("");
    if(kind==="music")setUploadProgress({done:0,total:valid.length,file:valid[0]?.name||"",phase:"Preparando envio"});
    let uploadStage="Preparando arquivos";
    const added:Media[]=[];const newCatalog:SharedMedia[]=[];
    try{
      for(const [fileIndex,file] of valid.entries()){
        if(kind==="music")setUploadProgress({done:fileIndex,total:valid.length,file:file.name,phase:"Enviando para a biblioteca compartilhada"});
        uploadStage="Lendo duração de "+file.name;
        if(kind==="music")setUploadProgress({done:fileIndex,total:valid.length,file:file.name,phase:"Preparando arquivo (leitura de duração)"});
        const seconds=await durationOf(file);
        if(demoMode){const url=URL.createObjectURL(file);localUrls.current.push(url);const item:Media={id:crypto.randomUUID(),title:file.name,url,duration_seconds:seconds,kind};added.push(item);if(kind==="music")newCatalog.push({...item,genre:selectedGenre,uploaded_by:"demo"});continue;}
        if(!supabase)throw new Error("Conexão com a nuvem indisponível.");
        if(kind==="music"){
          const {data:{user},error:userError}=await supabase.auth.getUser();
          if(userError||!user)throw new Error("Entre na sua conta para enviar músicas à biblioteca compartilhada.");
          const path=user.id+"/"+crypto.randomUUID()+"-"+safeName(file.name);
          uploadStage="Enviando arquivo para a nuvem: "+file.name;
          setUploadProgress({done:fileIndex,total:valid.length,file:file.name,phase:"Transferindo para a biblioteca compartilhada"});
          const up=await supabase.storage.from("shared-music").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});
          if(up.error)throw up.error;
          uploadStage="Registrando música no catálogo compartilhado: "+file.name;
          const inserted=await supabase.from("pdcloud_shared_music").insert({title:file.name,genre:selectedGenre,storage_path:path,duration_seconds:Math.round(seconds),uploaded_by:user.id}).select("id,title,genre,storage_path,duration_seconds,uploaded_by").single();
          if(inserted.error){await supabase.storage.from("shared-music").remove([path]);throw inserted.error;}
          uploadStage="Vinculando música à sua emissora: "+file.name;
          const selection=await supabase.from("pdcloud_station_music").insert({station_id:stationId,music_id:inserted.data.id,added_by:user.id});
          if(selection.error){await supabase.from("pdcloud_shared_music").delete().eq("id",inserted.data.id);await supabase.storage.from("shared-music").remove([path]);throw selection.error;}
          const signed=await supabase.storage.from("shared-music").createSignedUrl(path,3600);
          const item:Media={id:inserted.data.id,title:file.name,url:signed.data?.signedUrl||"",storage_path:path,duration_seconds:seconds,kind:"music"};
          added.push(item);newCatalog.push({...item,genre:selectedGenre,uploaded_by:user.id});
          setUploadProgress({done:fileIndex+1,total:valid.length,file:file.name,phase:"Enviado com sucesso"});
        }else{
          if(!playlistId)throw new Error("Crie ou selecione uma playlist.");
          const folder:Record<Kind,string>={music:"Musicas",jingle:"Vinhetas",commercial:"Comerciais"};
          const path=stationId+"/"+folder[kind]+"/"+crypto.randomUUID()+"-"+safeName(file.name);
          const up=await supabase.storage.from("cloud-audio").upload(path,file,{contentType:file.type||"audio/mpeg",upsert:false});
          if(up.error)throw up.error;
          const row=await supabase.from("playlist_items").insert({playlist_id:playlistId,title:file.name,storage_path:path,duration_seconds:Math.round(seconds),position:library[kind].length+added.length,media_type:kind}).select("id").single();
          if(row.error){await supabase.storage.from("cloud-audio").remove([path]);throw row.error;}
          const signed=await supabase.storage.from("cloud-audio").createSignedUrl(path,3600);
          added.push({id:row.data.id,title:file.name,url:signed.data?.signedUrl||"",storage_path:path,duration_seconds:seconds,kind});
        }
      }
      setLibrary(prev=>({...prev,[kind]:[...prev[kind],...added]}));
      if(newCatalog.length)setSharedCatalog(prev=>[...newCatalog,...prev]);
      setNotice(kind==="music"?added.length+" música(s) enviadas para a biblioteca compartilhada e adicionadas à sua rádio.":added.length+" arquivo(s) adicionados à pasta "+labels[kind]+".");
    }catch(e){const message=e instanceof Error?e.message:"Falha ao adicionar arquivos.";
      for(const file of valid){if(!added.some(item=>item.title===file.name)){const url=URL.createObjectURL(file);localUrls.current.push(url);added.push({id:crypto.randomUUID(),title:file.name,url,duration_seconds:0,kind});}}
      if(added.length){setLibrary(prev=>({...prev,[kind]:[...prev[kind],...added]}));setNotice("A nuvem não recebeu todos os arquivos ("+uploadStage+": "+message+"). Os arquivos selecionados foram mantidos para tocar localmente enquanto esta página permanecer aberta.");}else setNotice(uploadStage+": "+message);}
    finally{setBusy(false);if(kind==="music")setUploadProgress(null);}
  };

  const addSharedTrack=async(track:SharedMedia)=>{
    if(library.music.some(item=>item.id===track.id)){setNotice("Esta música já está na biblioteca da sua emissora.");return;}
    if(library.music.length>=1000){setNotice("Sua emissora já atingiu o limite de 1.000 músicas.");return;}
    if(demoMode){setLibrary(prev=>({...prev,music:[...prev.music,{...track,kind:"music"}]}));return;}
    if(!supabase||!stationId){setNotice("Selecione uma emissora primeiro.");return;}
    setBusy(true);
    try{
      const {data:{user},error:userError}=await supabase.auth.getUser();
      if(userError||!user)throw new Error("Entre na sua conta para adicionar músicas.");
      const {error}=await supabase.from("pdcloud_station_music").insert({station_id:stationId,music_id:track.id,added_by:user.id});
      if(error)throw error;
      const signed=await supabase.storage.from("shared-music").createSignedUrl(track.storage_path||"",3600);
      setLibrary(prev=>({...prev,music:[...prev.music,{id:track.id,title:track.title,url:signed.data?.signedUrl||"",storage_path:track.storage_path,duration_seconds:track.duration_seconds,kind:"music"}]}));
      setNotice("Música adicionada à biblioteca da sua emissora.");
    }catch(e){setNotice(e instanceof Error?e.message:"Não foi possível adicionar a música.");}
    finally{setBusy(false);}
  };
  const buildQueue=()=>{
    if(youtubeEnabled&&youtubePlaylistId&&!youtubeVideos.length)throw new Error("Aguarde o MiniNet terminar de carregar a playlist do YouTube antes de gerar a programação.");
    const localMusic:QueueItem[]=shuffle([...library.music]);
    const netMusic:QueueItem[]=youtubeEnabled?youtubeVideos.map((v,playlistIndex)=>({id:v.id,title:v.title,url:"",duration_seconds:0,kind:"youtube" as const,videoId:v.videoId,playlistIndex})):[];
    const music:QueueItem[]=[];let localIndex=0,netIndex=0;
    while(localIndex<localMusic.length){
      for(let n=0;n<youtubeMixEvery&&localIndex<localMusic.length;n++)music.push(localMusic[localIndex++]);
      if(netIndex<netMusic.length)music.push(netMusic[netIndex++]);
    }
    while(netIndex<netMusic.length)music.push(netMusic[netIndex++]);
    const jingle=shuffle(library.jingle),commercial=shuffle(library.commercial);
    if(!music.length)throw new Error("Adicione músicas à biblioteca ou carregue e ative o MiniNet do YouTube.");
    if(!jingle.length)throw new Error("Adicione pelo menos uma vinheta para gerar a sequência de música + vinheta + locução.");
    const q:QueueItem[]=[];let musicSeconds=0;let adAt=interval*60;let mi=0,ji=0,ci=0;
    const cycles=music.length;
    for(let n=0;n<cycles;n++){
      const m=music[mi++%music.length];q.push(m);musicSeconds+=m.duration_seconds||180;
      q.push(jingle[ji++%jingle.length]);
      q.push({id:`locutor-${n}`,title:speakerStyle==="caipira"?"Caipira Louco — chamada da programação":"Talita — chamada da programação",url:"",duration_seconds:0,kind:"talita",speechText:speakerStyle==="caipira"?"Ô trem bão, minha gente! Cê tá ligado na Playlist Digital Cloud, a rádio que não deixa ninguém parado! Segura essa próxima moda boa e fica com a gente, sô!":"Você está ouvindo a Playlist Digital Cloud. Música boa e programação feita para você. Fique ligado!"});
      if(commercial.length&&musicSeconds>=adAt){q.push(commercial[ci++%commercial.length]);adAt+=interval*60;}
    }
    return q;
  };
  const playIndex=async(next:number)=>{
    const q=queueRef.current;if(!q.length)return;
    const normalized=next%q.length;indexRef.current=normalized;setIndex(normalized);
    if(hourlyPending.current){hourlyPending.current=false;speakClock(()=>void playIndex(normalized));return;}
    const item=q[normalized];
    if(item.kind!=="youtube")setActiveYoutubeTitle("");
    if(item.kind==="youtube"){
      audio.current?.pause();window.speechSynthesis?.cancel();
      if(!youtubePlayer.current){setNotice("O player oficial do YouTube ainda está carregando. Aguarde alguns segundos e tente novamente.");return;}
      setActiveYoutubeTitle(item.title);youtubePlayer.current.playVideoAt(item.playlistIndex);setPlaying(true);return;
    }
    youtubePlayer.current?.stopVideo?.();
    if(item.kind==="talita"){
      if(!("speechSynthesis" in window)){setNotice("A locução precisa de um mecanismo de voz em português neste navegador.");void playIndex(normalized+1);return;}
      const utter=new SpeechSynthesisUtterance(item.speechText);
      utter.lang="pt-BR";utter.rate=speakerStyle==="caipira"?0.88:0.94;utter.pitch=speakerStyle==="caipira"?0.78:1.04;
      const talitaVoice=speakerStyle==="caipira"?(voices.find(v=>/antonio|daniel|felipe|paulo|male|mascul/i.test(v.name))||voices.find(v=>v.name===clockVoice)||voices.find(v=>/pt[-_]BR/i.test(v.lang))):(voices.find(v=>/talita/i.test(v.name))||voices.find(v=>v.name===clockVoice)||voices.find(v=>/pt[-_]BR/i.test(v.lang)));
      if(talitaVoice)utter.voice=talitaVoice;
      utter.onstart=()=>setPlaying(true);
      utter.onend=()=>{setPlaying(false);void playIndex(indexRef.current+1);};
      utter.onerror=()=>{setPlaying(false);setNotice("Não foi possível reproduzir a locução neste navegador.");void playIndex(indexRef.current+1);};
      window.speechSynthesis.cancel();window.speechSynthesis.speak(utter);return;
    }
    if(!audio.current)return;
    window.speechSynthesis?.cancel();audio.current.src=item.url;audio.current.load();
    try{await audio.current.play();setPlaying(true);}catch{setPlaying(false);setNotice("O navegador bloqueou o áudio. Clique em INICIAR PROGRAMAÇÃO para liberar a reprodução.");}
  };
  const addYoutubePlaylist=()=>{
    const match=youtubeUrl.match(/[?&]list=([a-zA-Z0-9_-]+)/)||youtubeUrl.match(/youtu\\.be\\/[^?]+\\?.*list=([a-zA-Z0-9_-]+)/);
    if(!match){setNotice("Cole o link de uma playlist do YouTube que contenha o código list=...");return;}
    youtubePlayer.current?.stopVideo?.();setYoutubeVideos([]);setYoutubePlaylistId(match[1]);setNotice("Carregando a playlist completa no MiniNet...");
  };
  const generate=()=>{
    try{
      const q=buildQueue();queueRef.current=q;indexRef.current=0;startAt.current=Date.now();lastAd.current=0;spokenMinute.current="";setElapsed(0);setIndex(0);generatedRef.current=true;setGenerated(true);setNotice("Programação gerada. Clique em INICIAR para liberar o áudio e a Hora Certa."); 
    }catch(e){setNotice(e instanceof Error?e.message:"Não foi possível gerar a programação.");}
  };
  const start=async()=>{
    if(!generated){generate();return;}
    const currentItem=queueRef.current[indexRef.current];
    if(currentItem?.kind==="youtube"||currentItem?.kind==="talita"||!audio.current?.src){await playIndex(indexRef.current);return;}
    if(audio.current.paused){try{await audio.current.play();setPlaying(true);}catch{setNotice("Clique novamente para iniciar o áudio.");}}
  };
  const stop=()=>{audio.current?.pause();if(audio.current)audio.current.currentTime=0;youtubePlayer.current?.stopVideo?.();window.speechSynthesis?.cancel();generatedRef.current=false;setPlaying(false);setGenerated(false);queueRef.current=[];setElapsed(0);setIndex(0);};
  const advance=()=>{if(!generated||!queueRef.current.length){setNotice("Gere a programação antes de avançar.");return;}void playIndex(indexRef.current+1);};
  const speakClock=(after?:()=>void)=>{
    if(!("speechSynthesis" in window)){setNotice("Este navegador não oferece voz sintetizada.");return;}
    const d=new Date();const hh=String(d.getHours()).padStart(2,"0"),mm=String(d.getMinutes()).padStart(2,"0");
    const clockText=speakerStyle==="caipira"?`Ô cumpadi, presta atenção! O relógio tá marcando ${hh} horas${mm==="00"?" em ponto":` e ${mm} minutos`}. Agora simbora pra mais música boa, sô!`:`Atenção. A Talita informa: agora são ${hh} horas${mm==="00"?" em ponto":` e ${mm} minutos`}.`;
    const utter=new SpeechSynthesisUtterance(clockText);
    utter.lang="pt-BR";utter.rate=speakerStyle==="caipira"?0.88:0.92;utter.pitch=speakerStyle==="caipira"?0.78:1.04;
    const voice=speakerStyle==="caipira"?(voices.find(v=>/antonio|daniel|felipe|paulo|male|mascul/i.test(v.name))||voices.find(v=>v.name===clockVoice)||voices.find(v=>/pt[-_]BR/i.test(v.lang))):(voices.find(v=>/talita/i.test(v.name))||voices.find(v=>v.name===clockVoice)||voices.find(v=>/pt[-_]BR/i.test(v.lang)));if(voice)utter.voice=voice;
    const wasPlaying=!!audio.current&&!audio.current.paused;
    if(wasPlaying){audio.current!.pause();pausedForSpeech.current=true;}
    utter.onend=()=>{if(pausedForSpeech.current&&audio.current){pausedForSpeech.current=false;void audio.current.play().then(()=>setPlaying(true)).catch(()=>setPlaying(false));}after?.();};
    window.speechSynthesis.cancel();window.speechSynthesis.speak(utter);
  };
  useEffect(()=>{
    if(!generated)return;
    const t=window.setInterval(()=>{
      const d=new Date();setNow(d);setElapsed(Math.floor((Date.now()-startAt.current)/1000));
      const key=`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}-${d.getMinutes()}`;
      if(d.getMinutes()===0&&spokenMinute.current!==key){spokenMinute.current=key;hourlyPending.current=true;}
    },500);
    return()=>window.clearInterval(t);
  },[generated,clockVoice,voices,speakerStyle]);
  const current=queueRef.current[index]||null;
  const currentTitle=current?.kind==="youtube"?(activeYoutubeTitle||current.title):(current?.title||"");
  const onEnded=()=>{if(!generated)return;void playIndex(indexRef.current+1);};
  const renderLibrary=(kind:Kind)=>{
    const Icon=icons[kind];const limits:Record<Kind,number>={music:1000,jingle:30,commercial:100};
    if(kind==="music"){
      const available=sharedCatalog.filter(track=>track.genre===selectedGenre);
      return <div className="auto-library-card" key={kind}>
        <div className="auto-library-head"><div className="auto-kind-icon"><Icon size={19}/></div><div><strong>Biblioteca compartilhada de músicas</strong><small>{library.music.length} de 1.000 selecionadas para esta rádio · {sharedCatalog.length} no catálogo geral</small></div></div>
        <div className="auto-genre-tools"><label>Gênero musical<select className="auto-genre-select" value={selectedGenre} onChange={e=>setSelectedGenre(e.target.value)}>{GENRES.map(genre=><option key={genre} value={genre}>{genre}</option>)}</select></label>
        <div className="auto-upload-actions"><label className="auto-upload"><Upload size={15}/>{busy?"ENVIANDO...":"ENVIAR MÚSICAS"}<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.wma" multiple disabled={busy||library.music.length>=limits.music} onChange={e=>void addFiles("music",e)}/></label><label className="auto-upload"><Upload size={15}/>{busy?"AGUARDE...":"ENVIAR PASTA"}<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple disabled={busy||library.music.length>=limits.music} {...({webkitdirectory:true,directory:true} as any)} onChange={e=>void addFiles("music",e)}/></label></div></div>
        {uploadProgress&&<div className="auto-upload-progress" role="status"><div className="auto-upload-progress-top"><strong>{uploadProgress.phase}</strong><span>{uploadProgress.done} de {uploadProgress.total} músicas · {Math.round(uploadProgress.done/uploadProgress.total*100)}%</span></div><div className="auto-upload-progress-track"><span style={{width:`${uploadProgress.done/uploadProgress.total*100}%`}} /></div><small>{uploadProgress.file}</small></div>}
        <div className="auto-file-list">{available.length?available.map(track=><div className="auto-catalog-row" key={track.id}><div><strong title={track.title}>{track.title}</strong><small>{fmt(track.duration_seconds)} · compartilhada com todas as rádios</small></div><button className="auto-catalog-add" disabled={busy||library.music.some(item=>item.id===track.id)||library.music.length>=1000} onClick={()=>void addSharedTrack(track)}>{library.music.some(item=>item.id===track.id)?"ADICIONADA":"+ ADICIONAR"}</button></div>):<div className="auto-empty">Ainda não há músicas deste gênero. Envie a primeira e compartilhe com todas as rádios.</div>}</div>
        <div className="auto-selected-list"><strong>Músicas selecionadas para esta emissora</strong>{library.music.length?library.music.map((track,i)=><div className="auto-file" key={track.id}><span>{String(i+1).padStart(2,"0")}</span><strong title={track.title}>{track.title}</strong><small>{fmt(track.duration_seconds)}</small></div>):<div className="auto-empty">Escolha músicas do catálogo para montar sua programação.</div>}</div>
      </div>;
    }
    return <div className="auto-library-card" key={kind}>
      <div className="auto-library-head"><div className="auto-kind-icon"><Icon size={19}/></div><div><strong>{labels[kind]} · PRIVADAS</strong><small>{library[kind].length} de {limits[kind]} arquivo(s) da sua emissora</small></div></div>
      <label className="auto-upload"><Upload size={15}/>{busy?"ENVIANDO...":"ADICIONAR ARQUIVOS"}<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple disabled={busy||library[kind].length>=limits[kind]} onChange={e=>void addFiles(kind,e)}/></label>
      <div className="auto-file-list">{library[kind].length?library[kind].map((f,i)=><div className="auto-file" key={f.id}><span>{String(i+1).padStart(2,"0")}</span><strong title={f.title}>{f.title}</strong><small>{fmt(f.duration_seconds)}</small></div>):<div className="auto-empty">Nenhum arquivo adicionado.</div>}</div>
    </div>;
  };

  return <section className="auto-program">
    <div className="auto-intro"><div><span className="eyebrow">AUTOMAÇÃO DE RÁDIO</span><h2>Programação Automática</h2><p>A IA organiza a sequência: músicas locais e do MiniNet, vinhetas e locução. Escolha a personalidade Talita ou Caipira Louco.</p><button className="primary auto-generate-top" onClick={generate} disabled={busy}><Wand2 size={17}/> GERAR PROGRAMAÇÃO COM IA</button></div><div className="auto-clock"><Clock3 size={19}/><strong>{now.toLocaleTimeString("pt-BR")}</strong><small>HORÁRIO AUTOMÁTICO DO COMPUTADOR</small></div></div>
    {notice&&<div className="notice-bar">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
    <div className="auto-home-player">
      <div className="auto-home-player-head"><span className="eyebrow">PLAYER DA PROGRAMAÇÃO</span><span className={playing?"live-pill playing":"live-pill"}><i/>{playing?"NO AR":"AGUARDANDO"}</span></div>
      <div className="auto-marquee" aria-label={currentTitle||"A programação aparecerá aqui"}><span>{current?("♫ "+currentTitle+"  •  "+labels[current.kind]+"  •  PLAYLIST DIGITAL CLOUD     "):"♫ GERE A PROGRAMAÇÃO PARA EXIBIR A PRÓXIMA MÚSICA OU VINHETA     "}</span></div>
      <div className="auto-home-track"><strong>{currentTitle||"Nenhuma faixa no ar"}</strong><small>{current?labels[current.kind]:"Aguardando a geração da sequência"}</small></div>
        <button className="auto-start" onClick={()=>void start()} disabled={!generated&&!library.music.length}><Play size={17}/> PLAY</button>
        <button className="secondary" onClick={stop}><Square size={15}/> STOP</button>
        <button className="secondary" onClick={advance} disabled={!generated||!queueRef.current.length}><SkipForward size={17}/> AVANÇAR</button>
      </div>
      <label className="auto-upload"><Upload size={15}/> ADICIONAR MÚSICAS<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.wma" multiple disabled={busy||library.music.length>=1000} onChange={e=>void addFiles("music",e)}/></label>
      <label className="auto-upload"><Upload size={15}/> ADICIONAR VINHETAS<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple disabled={busy||library.jingle.length>=30} onChange={e=>void addFiles("jingle",e)}/></label>
    </div>
    {!demoMode && !playlistId && <div className="notice-bar">Crie ou selecione uma playlist da emissora antes de adicionar os arquivos. <button onClick={() => void onCreatePlaylist()}>CRIAR PLAYLIST</button></div>}
     <div className="auto-youtube-box"><div><span className="eyebrow">MINI NET · LISTA INDEPENDENTE DO YOUTUBE</span><strong>Playlist do YouTube separada da biblioteca local</strong><small>Cole o link de uma playlist pública. O MiniNet lê as faixas em ordem e disponibiliza cada uma para entrar na grade da programação.</small></div><div className="auto-youtube-input"><input value={youtubeUrl} onChange={e=>setYoutubeUrl(e.target.value)} placeholder="https://www.youtube.com/playlist?list=..." /><button className="secondary" onClick={addYoutubePlaylist} disabled={!youtubeUrl.trim()}>CARREGAR PLAYLIST NO MINI NET</button></div><div className="auto-mini-net-controls"><label className="auto-mini-net-toggle"><input type="checkbox" checked={youtubeEnabled} onChange={e=>setYoutubeEnabled(e.target.checked)} /> INCLUIR MINI NET NA PROGRAMAÇÃO</label><label className="auto-mini-net-ratio">MISTURAR DEPOIS DE<select value={youtubeMixEvery} onChange={e=>setYoutubeMixEvery(Number(e.target.value))}><option value={1}>1 música local</option><option value={2}>2 músicas locais</option><option value={3}>3 músicas locais</option><option value={4}>4 músicas locais</option></select></label><span className="auto-mini-net-count">{youtubeVideos.length} faixa(s) na lista · {youtubeEnabled?"MiniNet ativado":"MiniNet desativado"}</span></div><details className="auto-mini-net-list"><summary>VER LISTA DO MINI NET ({youtubeVideos.length} FAIXAS)</summary><div className="auto-mini-net-tracklist">{youtubeVideos.map((track,i)=><div className="auto-mini-net-track" key={track.id}><span>{String(i+1).padStart(3,"0")}</span><strong>{track.title}</strong><small>YouTube</small></div>)}</div><p className="auto-mini-net-note">A lista mantém a ordem original da playlist. O título real de cada vídeo aparece no player quando a faixa começa a tocar.</p></details><div className="youtube-player-frame"><div ref={youtubeHost}/></div></div>
    <details className="auto-library-details"><summary>ABRIR BIBLIOTECA DE MÚSICAS, VINHETAS E COMERCIAIS</summary><div className="auto-library-grid">{(["music","jingle","commercial"] as Kind[]).map(renderLibrary)}</div></details>
    <div className="auto-settings">
      <div><span className="eyebrow">INTERVALO COMERCIAL</span><h3>Quando inserir os comerciais?</h3><p>O comercial entra ao final da faixa em andamento, seguido de uma vinheta.</p></div>
      <div className="auto-controls">
        <select value={interval} onChange={e=>setIntervalMinutes(Number(e.target.value))}><option value={15}>A cada 15 minutos</option><option value={30}>A cada 30 minutos</option><option value={45}>A cada 45 minutos</option></select>
        <select aria-label="Personalidade do locutor" value={speakerStyle} onChange={e=>setSpeakerStyle(e.target.value as SpeakerStyle)}><option value="talita">Locutora Talita</option><option value="caipira">Locutor Caipira Louco</option></select><select value={clockVoice} onChange={e=>setClockVoice(e.target.value)}><option value="">Voz do navegador (automática)</option>{voices.map(v=><option key={v.voiceURI} value={v.name}>{v.name}</option>)}</select>
      </div>
    </div>
    <div className="auto-defaults"><span><Megaphone size={16}/> 1 comercial por intervalo</span><span><Radio size={16}/> 1 vinheta após cada música</span><span><Clock3 size={16}/> Hora Certa a cada hora</span><span><Mic2 size={16}/> Locução selecionável · Talita ou Caipira Louco</span></div>
    <div className="auto-actions"><button className="primary" onClick={generate} disabled={busy}><Wand2 size={17}/> GERAR PROGRAMAÇÃO COM IA</button><button className="auto-start" onClick={()=>void start()} disabled={!generated&&!library.music.length}><Play size={17}/> INICIAR PROGRAMAÇÃO</button><button className="secondary" onClick={()=>{audio.current?.pause();youtubePlayer.current?.pauseVideo?.();window.speechSynthesis?.pause();setPlaying(false);}} disabled={!playing}><Pause size={16}/> PAUSAR</button><button className="secondary" onClick={stop}><Square size={15}/> PARAR</button><button className="icon-button" onClick={()=>void load()} title="Atualizar biblioteca"><RefreshCw size={17}/></button></div>
    <div className="auto-now"><div><span className="eyebrow">NO AR NA AUTOMAÇÃO</span><strong>{currentTitle||"Aguardando programação"}</strong><small>{current?labels[current.kind]:"Gere uma programação para começar"}</small></div><div className="auto-now-status"><span className={playing?"live-pill playing":"live-pill"}><i/>{playing?"EXECUTANDO":"EM ESPERA"}</span><span>{fmt(elapsed)} DE PROGRAMAÇÃO</span></div></div>
    <div className="auto-queue"><div className="panel-heading"><div><span className="eyebrow">SEQUÊNCIA GERADA</span><h3>Ordem de execução</h3></div><span className="count-badge">{queueRef.current.length} itens</span></div>
      {queueRef.current.length?queueRef.current.slice(index,index+12).concat(queueRef.current.slice(0,Math.max(0,index+12-queueRef.current.length))).map((item,i)=><div className="auto-queue-row" key={`${item.id}-${i}`}><span>{String(i+1).padStart(2,"0")}</span><strong>{item.title}</strong><small>{labels[item.kind]}</small></div>):<div className="auto-empty">A sequência embaralhada de músicas e vinhetas aparecerá aqui após gerar a programação.</div>}
    </div>
    <audio ref={audio} onEnded={onEnded} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} />
    <p className="auto-footnote"><Volume2 size={15}/> A sequência inclui locução entre os blocos e Hora Certa a cada hora. Talita e Caipira Louco usam a voz sintetizada disponível no navegador; a personalidade caipira ajusta o texto, o ritmo e o tom, mas não é uma voz de IA clonada.</p>
  </section>;
}
