import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  Activity, AudioLines, BadgeCheck, Cloud, CloudOff, Disc3, Headphones,
  ListMusic, LogOut, Pause, Play, Plus, Radio, RefreshCw, SkipBack,
  SkipForward, Square, Upload, Volume2, Waves, Wifi,
} from "lucide-react";
import { cloudConfigured, supabase } from "./lib/supabase";
import AdminPanel from "./AdminPanel";
import AutoProgramming from "./AutoProgramming";

type Station = { id: string; name: string; slug: string; created_at: string };
type Playlist = { id: string; name: string; created_at: string };
type Track = {
  id: string;
  title: string;
  duration_seconds: number | null;
  storage_path?: string | null;
  url: string;
  source: "cloud" | "local";
};

const formatTime = (value: number) => {
  if (!Number.isFinite(value) || value < 0) return "00:00";
  const total = Math.floor(value);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
const slugify = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
const safeFileName = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-100);

function audioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(file);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => { const duration = Number.isFinite(audio.duration) ? audio.duration : 0; URL.revokeObjectURL(url); resolve(duration); };
    audio.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    audio.src = url;
  });
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!cloudConfigured);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [stationName, setStationName] = useState("");
  const [stations, setStations] = useState<Station[]>([]);
  const [station, setStation] = useState<Station | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(82);
  const [activeTab, setActiveTab] = useState<"studio" | "stations" | "devices" | "automation">("automation");
  const [devices, setDevices] = useState<Array<{ id: string; label: string; last_seen_at: string | null; revoked_at: string | null }>>([]);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const demoMode = !cloudConfigured;
  const visibleTracks = demoMode ? localTracks : tracks;

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setAuthReady(true); } });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  const loadStations = useCallback(async () => {
    if (!supabase || !session) return;
    const { data, error } = await supabase.from("stations").select("id,name,slug,created_at").order("created_at", { ascending: true });
    if (error) { setNotice(error.message); return; }
    const rows = (data || []) as Station[];
    setStations(rows);
    setStation((current) => rows.find((item) => item.id === current?.id) || rows[0] || null);
  }, [session]);

  useEffect(() => { void loadStations(); }, [loadStations]);

  const loadStationContent = useCallback(async (stationId: string) => {
    if (!supabase) return;
    const [{ data: lists, error: listError }, { data: hardware, error: deviceError }] = await Promise.all([
      supabase.from("playlists").select("id,name,created_at").eq("station_id", stationId).order("created_at", { ascending: true }),
      supabase.from("devices").select("id,label,last_seen_at,revoked_at").eq("station_id", stationId).order("created_at", { ascending: false }),
    ]);
    if (listError) setNotice(listError.message);
    if (deviceError) setNotice(deviceError.message);
    const listRows = (lists || []) as Playlist[];
    setPlaylists(listRows);
    setPlaylist((current) => listRows.find((item) => item.id === current?.id) || listRows[0] || null);
    setDevices(hardware || []);
  }, []);

  useEffect(() => { if (station) void loadStationContent(station.id); else { setPlaylists([]); setPlaylist(null); setTracks([]); setDevices([]); } }, [station, loadStationContent]);

  const loadTracks = useCallback(async (playlistId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("playlist_items").select("id,title,duration_seconds,storage_path,position,media_type").eq("playlist_id", playlistId).eq("media_type", "music").order("position", { ascending: true });
    if (error) { setNotice(error.message); return; }
    const rows: Track[] = await Promise.all((data || []).map(async (item: any) => {
      const signed = item.storage_path ? await supabase!.storage.from("cloud-audio").createSignedUrl(item.storage_path, 3600) : { data: null };
      return { id: item.id, title: item.title, duration_seconds: item.duration_seconds, storage_path: item.storage_path, url: signed.data?.signedUrl || "", source: "cloud" as const };
    }));
    setTracks(rows);
  }, []);

  useEffect(() => { if (playlist && !demoMode) void loadTracks(playlist.id); else setTracks([]); }, [playlist, demoMode, loadTracks]);

  const doAuth = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setNotice("");
    try {
      const result = authMode === "login"
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (authMode === "signup" && !result.data.session) setNotice("Cadastro criado. Se o acesso não abrir automaticamente, verifique a configuração de confirmação de e-mail do projeto.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível autenticar."); }
    finally { setBusy(false); }
  };

  const signInWithGoogle = async () => {
    if (!supabase) return;
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin + window.location.pathname },
      });
      if (error) throw error;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível entrar com Google.");
      setBusy(false);
    }
  };

  const createStation = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !session || !stationName.trim()) return;
    setBusy(true); setNotice("");
    try {
      const slug = `${slugify(stationName)}-${crypto.randomUUID().slice(0, 6)}`;
      const { data, error } = await supabase.from("stations").insert({ name: stationName.trim(), slug, owner_id: session.user.id }).select("id,name,slug,created_at").single();
      if (error) throw error;
      const created = data as Station;
      setStations((current) => [...current, created]);
      setStation(created);
      setStationName("");
      setActiveTab("studio");
      setNotice("Emissora criada com sucesso.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao criar emissora."); }
    finally { setBusy(false); }
  };

  const createPlaylist = async () => {
    if (!supabase || !station) return;
    const name = window.prompt("Nome da nova playlist:", "Programação principal");
    if (!name?.trim()) return;
    setBusy(true);
    const { data, error } = await supabase.from("playlists").insert({ station_id: station.id, name: name.trim() }).select("id,name,created_at").single();
    setBusy(false);
    if (error) { setNotice(error.message); return; }
    const created = data as Playlist;
    setPlaylists((current) => [...current, created]);
    setPlaylist(created);
    setNotice("Playlist criada.");
  };

  const addFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;
    const audioFiles = selected.filter((file) => file.type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name));
    if (!audioFiles.length) { setNotice("Selecione arquivos de áudio compatíveis."); return; }
    setBusy(true); setNotice("");
    try {
      const added: Track[] = [];
      for (const file of audioFiles) {
        const seconds = await audioDuration(file);
        if (demoMode) {
          added.push({ id: crypto.randomUUID(), title: file.name, duration_seconds: seconds, url: URL.createObjectURL(file), source: "local" });
          continue;
        }
        if (!supabase || !station || !playlist) throw new Error("Crie ou selecione uma emissora e uma playlist primeiro.");
        const path = `${station.id}/${playlist.id}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
        const { error: uploadError } = await supabase.storage.from("cloud-audio").upload(path, file, { contentType: file.type || "audio/mpeg", upsert: false });
        if (uploadError) throw uploadError;
        const { data, error } = await supabase.from("playlist_items").insert({
          playlist_id: playlist.id, title: file.name, storage_path: path,
          duration_seconds: Math.round(seconds), position: tracks.length + added.length,
        }).select("id").single();
        if (error) throw error;
        const signed = await supabase.storage.from("cloud-audio").createSignedUrl(path, 3600);
        added.push({ id: data.id, title: file.name, duration_seconds: seconds, storage_path: path, url: signed.data?.signedUrl || "", source: "cloud" });
      }
      if (demoMode) setLocalTracks((current) => [...current, ...added]);
      else setTracks((current) => [...current, ...added]);
      setNotice(`${added.length} arquivo(s) adicionado(s) à playlist.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível enviar o áudio."); }
    finally { setBusy(false); }
  };

  const playTrack = async (track: Track) => {
    if (!track.url || !audioRef.current) { setNotice("O áudio ainda não está disponível. Atualize a playlist."); return; }
    setCurrentTrack(track);
    audioRef.current.src = track.url;
    audioRef.current.volume = volume / 100;
    try { await audioRef.current.play(); setIsPlaying(true); }
    catch { setIsPlaying(false); setNotice("O navegador bloqueou a reprodução. Clique em TOCAR novamente."); }
  };

  const nextTrack = () => {
    if (!visibleTracks.length) return;
    const index = currentTrack ? visibleTracks.findIndex((item) => item.id === currentTrack.id) : -1;
    const next = visibleTracks[(index + 1) % visibleTracks.length];
    if (next) void playTrack(next);
  };
  const previousTrack = () => {
    if (!visibleTracks.length) return;
    const index = currentTrack ? visibleTracks.findIndex((item) => item.id === currentTrack.id) : 0;
    const previous = visibleTracks[(index - 1 + visibleTracks.length) % visibleTracks.length];
    if (previous) void playTrack(previous);
  };
  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (!audio.src && visibleTracks[0]) await playTrack(visibleTracks[0]);
      else { try { await audio.play(); setIsPlaying(true); } catch { setNotice("Não foi possível iniciar a reprodução."); } }
    } else { audio.pause(); setIsPlaying(false); }
  };
  const stop = () => { if (audioRef.current) { audioRef.current.pause(); audioRef.current.currentTime = 0; } setCurrentTime(0); setIsPlaying(false); };
  const handleVolume = (value: number) => { setVolume(value); if (audioRef.current) audioRef.current.volume = value / 100; };
  const refresh = async () => { if (station) await loadStationContent(station.id); if (playlist) await loadTracks(playlist.id); setNotice("Dados atualizados."); };
  const signOut = async () => { if (supabase) await supabase.auth.signOut(); setSession(null); };

  const totalDuration = useMemo(() => visibleTracks.reduce((sum, item) => sum + (item.duration_seconds || 0), 0), [visibleTracks]);
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  if (!authReady) return <div className="boot-screen"><div className="brand-mark"><Waves /></div><span>Preparando seu estúdio...</span></div>;
  if (cloudConfigured && !session) return (
    <div className="auth-screen">
      <div className="auth-art"><div className="auth-glow" /><div className="brand-lockup"><div className="brand-mark"><Waves /></div><div><strong>PLAYLIST DIGITAL</strong><span>CLOUD</span></div></div><div className="auth-copy"><span className="eyebrow">RÁDIO SEM FRONTEIRAS</span><h1>Seu estúdio.<br /><em>Sua nuvem.</em></h1><p>Gerencie emissoras, playlists e dispositivos em um só lugar.</p></div><div className="auth-footer">PLAYLIST DIGITAL CLOUD <span>•</span> PLATAFORMA DE RÁDIO</div></div>
      <form className="auth-card" onSubmit={doAuth}>
        <span className="eyebrow">{authMode === "login" ? "BEM-VINDO DE VOLTA" : "COMECE AGORA"}</span>
        <h2>{authMode === "login" ? "Acesse sua conta" : "Crie sua conta"}</h2>
        <p>Entre para abrir o painel da sua emissora.</p>
        <button className="secondary wide google-button" type="button" onClick={() => void signInWithGoogle()} disabled={busy}>
          <span className="google-g">G</span> CONTINUAR COM GOOGLE
        </button>
        <div className="auth-divider"><span>OU ENTRE COM E-MAIL</span></div>
        <label>E-mail<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="voce@sua-radio.com.br" /></label>
        <label>Senha<input type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="Mínimo de 8 caracteres" /></label>
        {notice && <div className="notice">{notice}</div>}
        <button className="primary wide" disabled={busy}>{busy ? "AGUARDE..." : authMode === "login" ? "ENTRAR NO CLOUD" : "CRIAR CONTA"}</button>
        <button className="text-button wide" type="button" onClick={() => { setAuthMode(authMode === "login" ? "signup" : "login"); setNotice(""); }}>{authMode === "login" ? "Ainda não tem conta? Criar acesso" : "Já tem conta? Fazer login"}</button>
        <small>Conexão protegida pelo Supabase Auth.</small>
      </form>
    </div>
  );

  if (window.location.hash === "#/admin" && session) return <AdminPanel session={session} onSignOut={signOut} />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup"><div className="brand-mark"><Waves /></div><div><strong>PLAYLIST DIGITAL</strong><span>CLOUD</span></div></div>
        <div className="side-caption">ESPAÇO DA RÁDIO</div>
        {station ? <div className="station-picker"><Radio size={17} /><select value={station.id} onChange={(e) => setStation(stations.find((item) => item.id === e.target.value) || null)}>{stations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div> : <div className="empty-station">Nenhuma emissora cadastrada</div>}
        <nav className="side-nav">
          <button className={activeTab === "studio" ? "active" : ""} onClick={() => setActiveTab("studio")}><Activity size={18} /> Painel do estúdio</button>
          <button className={activeTab === "automation" ? "active" : ""} onClick={() => setActiveTab("automation")}><Waves size={18} /> Programação automática</button>
          <button className={activeTab === "stations" ? "active" : ""} onClick={() => setActiveTab("stations")}><Radio size={18} /> Emissoras</button>
          <button className={activeTab === "devices" ? "active" : ""} onClick={() => setActiveTab("devices")}><Headphones size={18} /> Dispositivos</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="connection"><span className={demoMode ? "dot amber" : "dot"} />{demoMode ? "MODO DE DEMONSTRAÇÃO" : "CLOUD CONECTADO"}</div>
          <div className="user-row"><div className="avatar">{session?.user.email?.slice(0, 1).toUpperCase() || "D"}</div><div className="user-meta"><strong>{session?.user.email || "Demonstração local"}</strong><span>{demoMode ? "Player local" : "Conta Playlist Digital"}</span></div>{session && <button className="icon-button" title="Sair" onClick={signOut}><LogOut size={17} /></button>}</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div><span className="eyebrow">CENTRAL DE CONTROLE</span><h1>{activeTab === "studio" ? "Estúdio Cloud" : activeTab === "stations" ? "Minhas emissoras" : activeTab === "devices" ? "Dispositivos conectados" : "Programação automática"}</h1></div><div className="top-actions"><span className="live-pill"><i /> SISTEMA ONLINE</span><button className="icon-button" onClick={() => void refresh()} title="Atualizar"><RefreshCw size={18} /></button></div></header>
        {demoMode && <div className="demo-banner"><CloudOff size={17} /><span><strong>Modo de demonstração.</strong> O player funciona neste navegador. Configure as variáveis Supabase para ativar login, emissoras e sincronização na nuvem.</span></div>}
        {notice && <div className="notice-bar" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}

        <div className="persistent-automation" style={{ display: activeTab === "automation" ? "block" : "none" }}>
          <AutoProgramming stationId={station?.id || ""} playlistId={playlist?.id || null} demoMode={demoMode} onCreatePlaylist={createPlaylist} />
        </div>

        {activeTab === "stations" && <section className="content-grid">
          <div className="panel form-panel"><div className="panel-heading"><div><span className="eyebrow">GESTÃO DE EMISSORAS</span><h2>Adicionar emissora</h2></div><Radio /></div>
            {demoMode ? <p className="muted">A criação de emissoras será habilitada após conectar o Supabase.</p> : <form onSubmit={createStation}><label>Nome da emissora<input value={stationName} onChange={(e) => setStationName(e.target.value)} placeholder="Ex.: Rádio Cidade FM" required /></label><button className="primary" disabled={busy}><Plus size={17} /> CRIAR EMISSORA</button></form>}
          </div>
          <div className="panel"><div className="panel-heading"><div><span className="eyebrow">CADASTRO</span><h2>Emissoras vinculadas</h2></div><span className="count-badge">{stations.length}</span></div>
            {stations.length ? stations.map((item) => <button className="station-row" key={item.id} onClick={() => { setStation(item); setActiveTab("studio"); }}><div className="station-icon"><Radio /></div><span><strong>{item.name}</strong><small>/{item.slug}</small></span><BadgeCheck className="verified" /></button>) : <div className="empty-state">Sua primeira emissora aparecerá aqui.</div>}
          </div>
        </section>}

        {activeTab === "devices" && <section className="panel devices-panel"><div className="panel-heading"><div><span className="eyebrow">CONTROLE DE ACESSO</span><h2>Dispositivos da emissora</h2></div><Headphones /></div>
          {devices.length ? devices.map((device) => <div className="device-row" key={device.id}><div className="station-icon"><Headphones /></div><span><strong>{device.label || "Dispositivo sem nome"}</strong><small>Último contato: {device.last_seen_at ? new Date(device.last_seen_at).toLocaleString("pt-BR") : "Ainda não conectado"}</small></span><span className={device.revoked_at ? "status-tag off" : "status-tag"}>{device.revoked_at ? "REVOGADO" : "CADASTRADO"}</span></div>) : <div className="empty-state">Nenhum dispositivo cadastrado. A ativação será feita pelo módulo de licença Cloud.</div>}
        </section>}

        {activeTab === "studio" && <>
          <section className="stats-grid">
            <div className="stat-card"><div className="stat-icon green"><Radio /></div><span>EMISSORA ATIVA</span><strong>{station?.name || "Nenhuma emissora"}</strong><small>{station ? "Espaço selecionado" : "Cadastre uma emissora para começar"}</small></div>
            <div className="stat-card"><div className="stat-icon blue"><ListMusic /></div><span>PLAYLISTS</span><strong>{demoMode ? "LOCAL" : playlists.length}</strong><small>{demoMode ? "Arquivos desta sessão" : "Listas da emissora"}</small></div>
            <div className="stat-card"><div className="stat-icon violet"><Headphones /></div><span>DISPOSITIVOS</span><strong>{devices.length}</strong><small>Vinculados à emissora</small></div>
            <div className="stat-card"><div className="stat-icon amber"><Cloud /></div><span>ARMAZENAMENTO</span><strong>{demoMode ? "NAVEGADOR" : "CLOUD"}</strong><small>{demoMode ? "Não sincronizado" : "Biblioteca remota"}</small></div>
          </section>
          <section className="studio-grid">
            <div className="panel on-air-panel">
              <div className="panel-heading"><div><span className="eyebrow">TRANSMISSÃO / PLAYER</span><h2>NO AR AGORA</h2></div><span className={isPlaying ? "live-pill playing" : "live-pill"}><i /> {isPlaying ? "TOCANDO" : "EM ESPERA"}</span></div>
              <div className="now-playing"><div className="album-art"><AudioLines size={48} /><span>PD</span></div><div className="track-info"><span className="eyebrow">FAIXA ATUAL</span><h3>{currentTrack?.title || "Nenhum áudio selecionado"}</h3><p>{station?.name || "Playlist Digital Cloud"} · {playlist?.name || "Player local"}</p></div></div>
              <div className="progress-wrap"><div className="progress-track" onClick={(e) => { if (audioRef.current && duration) { const rect = e.currentTarget.getBoundingClientRect(); audioRef.current.currentTime = ((e.clientX - rect.left) / rect.width) * duration; } }}><span style={{ width: `${progress}%` }} /></div><div className="time-row"><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div></div>
              <div className="transport"><button className="icon-button large" onClick={previousTrack} title="Anterior"><SkipBack /></button><button className="play-button" onClick={() => void togglePlay()} title={isPlaying ? "Pausar" : "Tocar"}>{isPlaying ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</button><button className="icon-button large" onClick={stop} title="Parar"><Square fill="currentColor" size={17} /></button><button className="icon-button large" onClick={nextTrack} title="Próxima"><SkipForward /></button></div>
              <div className="volume-row"><Volume2 size={18} /><input aria-label="Volume" type="range" min="0" max="100" value={volume} onChange={(e) => handleVolume(Number(e.target.value))} /><span>{volume}%</span></div>
              <audio ref={audioRef} onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)} onEnded={nextTrack} onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} />
            </div>
            <div className="panel queue-panel">
              <div className="panel-heading"><div><span className="eyebrow">BIBLIOTECA DE ÁUDIO</span><h2>PRÓXIMOS ÁUDIOS</h2></div><span className="count-badge">{visibleTracks.length}</span></div>
              <div className="queue-toolbar">
                {!demoMode && <select aria-label="Playlist ativa" value={playlist?.id || ""} onChange={(e) => setPlaylist(playlists.find((item) => item.id === e.target.value) || null)}><option value="">Selecione uma playlist</option>{playlists.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
                {!demoMode && <button className="icon-button" onClick={() => void createPlaylist()} title="Nova playlist"><Plus size={18} /></button>}
                <button className="secondary upload-button" onClick={() => fileRef.current?.click()} disabled={busy || (!demoMode && (!station || !playlist))}><Upload size={16} /> ADICIONAR ÁUDIO</button>
                <input ref={fileRef} type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple hidden onChange={(e) => void addFiles(e)} />
              </div>
              <div className="queue-list">{visibleTracks.length ? visibleTracks.map((item, index) => <button className={currentTrack?.id === item.id ? "queue-item selected" : "queue-item"} key={item.id} onClick={() => void playTrack(item)}><span className="queue-number">{currentTrack?.id === item.id && isPlaying ? <Waves size={16} /> : String(index + 1).padStart(2, "0")}</span><span className="queue-name"><strong>{item.title}</strong><small>{item.source === "cloud" ? "ARQUIVO NA NUVEM" : "ARQUIVO LOCAL"}</small></span><span className="queue-duration">{formatTime(item.duration_seconds || 0)}</span><Play className="queue-play" size={15} /></button>) : <div className="empty-state"><Disc3 size={28} /><strong>Sua playlist está vazia</strong><span>Adicione músicas, vinhetas e comerciais para começar.</span></div>}</div>
              <div className="queue-footer"><span><Wifi size={15} /> {demoMode ? "Reprodução local" : "Biblioteca sincronizada"}</span><strong>{formatTime(totalDuration)} TOTAL</strong></div>
            </div>
          </section>
          <section className="bottom-note"><div><Cloud size={19} /><span><strong>Seu áudio, sua programação.</strong> O player Cloud funciona separado do motor de áudio local do Playlist Digital Windows.</span></div><span className="version">CLOUD · V0.1.0</span></section>
        </>}
        <footer className="page-footer"><span>© 2026 Playlist Digital Cloud</span><span>ÁUDIO LOCAL E BIBLIOTECA EM NUVEM</span></footer>
      </main>
    </div>
  );
}
