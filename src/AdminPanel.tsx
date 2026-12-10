import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Activity, Building2, CreditCard, Headphones, LogOut, RefreshCw, ShieldCheck, Users, Radio, KeyRound } from "lucide-react";
import { supabase } from "./lib/supabase";

type Props = { session: Session; onSignOut: () => Promise<void> };
type Tab = "overview" | "stations" | "customers" | "licenses" | "devices";
type Row = Record<string, any>;

const date = (value?: string | null) => value ? new Date(value).toLocaleString("pt-BR") : "—";
const statusLabel = (value?: string | null) => value || "—";

export default function AdminPanel({ session, onSignOut }: Props) {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [stations, setStations] = useState<Row[]>([]);
  const [customers, setCustomers] = useState<Row[]>([]);
  const [licenses, setLicenses] = useState<Row[]>([]);
  const [devices, setDevices] = useState<Row[]>([]);
  const [subscriptions, setSubscriptions] = useState<Row[]>([]);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true); setError("");
    const gate = await supabase.rpc("is_playlist_cloud_admin");
    if (gate.error || gate.data !== true) {
      setAuthorized(false); setLoading(false);
      setError(gate.error?.message || "Esta conta não possui permissão de administrador.");
      return;
    }
    setAuthorized(true);
    const results = await Promise.all([
      supabase.from("stations").select("id,name,slug,owner_id,created_at").order("created_at", { ascending: false }),
      supabase.from("sp_users").select("id,auth_user_id,email,full_name,radio_name,role,active,status,access_level,trial_expires_at,full_expires_at,created_at").order("created_at", { ascending: false }).limit(250),
      supabase.from("licenses").select("id,station_id,subscription_id,status,max_devices,expires_at,created_at").order("created_at", { ascending: false }).limit(250),
      supabase.from("devices").select("id,station_id,label,app_version,last_seen_at,revoked_at,created_at").order("created_at", { ascending: false }).limit(250),
      supabase.from("subscriptions").select("id,station_id,plan_id,status,current_period_start,current_period_end,provider,created_at").order("created_at", { ascending: false }).limit(250),
    ]);
    const [s, c, l, d, sub] = results;
    const firstError = results.find(x => x.error)?.error;
    if (firstError) setError(firstError.message);
    setStations(s.data || []); setCustomers(c.data || []); setLicenses(l.data || []);
    setDevices(d.data || []); setSubscriptions(sub.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (authorized === false) return (
    <div className="admin-denied">
      <div className="admin-denied-card"><ShieldCheck size={38} /><span className="eyebrow">ÁREA RESTRITA</span>
        <h1>Acesso não autorizado</h1><p>{error || "Esta conta não é administradora do Playlist Digital Cloud."}</p>
        <button className="primary" onClick={() => void onSignOut()}><LogOut size={16}/> SAIR DA CONTA</button>
      </div>
    </div>
  );

  const nav: Array<{ id: Tab; label: string; icon: typeof Activity }> = [
    { id: "overview", label: "Visão geral", icon: Activity },
    { id: "stations", label: "Emissoras", icon: Radio },
    { id: "customers", label: "Clientes", icon: Users },
    { id: "licenses", label: "Licenças", icon: KeyRound },
    { id: "devices", label: "Dispositivos", icon: Headphones },
  ];
  const title = nav.find(x => x.id === tab)?.label || "Administração";
  const stationName = (id: string) => stations.find(s => s.id === id)?.name || id?.slice(0, 8) || "—";

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="brand-lockup"><div className="brand-mark"><ShieldCheck /></div><div><strong>PLAYLIST DIGITAL</strong><span>ADMIN CLOUD</span></div></div>
        <div className="admin-tag"><span className="dot"/> ADMINISTRADOR MASTER</div>
        <nav className="side-nav">{nav.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}><item.icon size={18}/>{item.label}</button>)}</nav>
        <div className="sidebar-bottom"><div className="user-row"><div className="avatar">A</div><div className="user-meta"><strong>{session.user.email}</strong><span>Conta administrativa</span></div><button className="icon-button" title="Sair" onClick={() => void onSignOut()}><LogOut size={17}/></button></div></div>
      </aside>
      <main className="admin-main">
        <header className="topbar"><div><span className="eyebrow">CENTRAL DE ADMINISTRAÇÃO</span><h1>{title}</h1></div><div className="top-actions"><span className="live-pill"><i/> ACESSO MASTER</span><button className="icon-button" title="Atualizar dados" onClick={() => void load()} disabled={loading}><RefreshCw size={18}/></button></div></header>
        {error && <div className="notice-bar">{error}</div>}
        {loading && <div className="admin-loading">Carregando dados administrativos...</div>}
        {!loading && tab === "overview" && <>
          <section className="stats-grid">
            <div className="stat-card"><div className="stat-icon green"><Radio/></div><span>EMISSORAS</span><strong>{stations.length}</strong><small>Registradas na plataforma Cloud</small></div>
            <div className="stat-card"><div className="stat-icon blue"><Users/></div><span>CADASTROS DE CLIENTES</span><strong>{customers.length}</strong><small>Registros do cadastro central</small></div>
            <div className="stat-card"><div className="stat-icon violet"><KeyRound/></div><span>LICENÇAS</span><strong>{licenses.length}</strong><small>Licenças emitidas</small></div>
            <div className="stat-card"><div className="stat-icon amber"><Headphones/></div><span>DISPOSITIVOS</span><strong>{devices.length}</strong><small>Dispositivos registrados</small></div>
          </section>
          <section className="admin-overview-grid">
            <div className="panel"><div className="panel-heading"><div><span className="eyebrow">OPERAÇÃO</span><h2>Emissoras recentes</h2></div><Building2/></div>
              {stations.length ? stations.slice(0,6).map(s => <div className="admin-row" key={s.id}><div className="station-icon"><Radio/></div><span><strong>{s.name}</strong><small>/{s.slug} · {date(s.created_at)}</small></span></div>) : <div className="empty-state">Nenhuma emissora cadastrada ainda.</div>}
            </div>
            <div className="panel"><div className="panel-heading"><div><span className="eyebrow">ASSINATURAS</span><h2>Situação dos planos</h2></div><CreditCard/></div>
              {subscriptions.length ? subscriptions.slice(0,7).map(s => <div className="admin-row" key={s.id}><div className="station-icon"><CreditCard/></div><span><strong>{stationName(s.station_id)}</strong><small>{statusLabel(s.status)} · vence {date(s.current_period_end)}</small></span></div>) : <div className="empty-state">Nenhuma assinatura registrada.</div>}
            </div>
          </section>
        </>}
        {!loading && tab === "stations" && <section className="panel"><div className="panel-heading"><div><span className="eyebrow">CADASTRO CLOUD</span><h2>Todas as emissoras</h2></div><span className="count-badge">{stations.length}</span></div>
          {stations.length ? stations.map(s => <div className="admin-row" key={s.id}><div className="station-icon"><Radio/></div><span><strong>{s.name}</strong><small>/{s.slug} · criada em {date(s.created_at)} · proprietário {s.owner_id?.slice(0,8)}</small></span><span className="status-tag">CADASTRADA</span></div>) : <div className="empty-state">Nenhuma emissora cadastrada.</div>}
        </section>}
        {!loading && tab === "customers" && <section className="panel"><div className="panel-heading"><div><span className="eyebrow">BASE DE CLIENTES</span><h2>Clientes e acessos</h2></div><span className="count-badge">{customers.length}</span></div>
          {customers.length ? customers.map(c => <div className="admin-row" key={c.id}><div className="avatar">{(c.full_name || c.email || "C").slice(0,1).toUpperCase()}</div><span><strong>{c.full_name || c.email || "Cliente"}</strong><small>{c.email || "Sem e-mail"} · {c.radio_name || "Emissora não informada"} · {c.access_level || "free"}</small></span><span className={c.active && !c.manual_blocked ? "status-tag" : "status-tag off"}>{c.manual_blocked ? "BLOQUEADO" : c.active ? c.status : "INATIVO"}</span></div>) : <div className="empty-state">Nenhum cadastro de cliente encontrado.</div>}
        </section>}
        {!loading && tab === "licenses" && <section className="panel"><div className="panel-heading"><div><span className="eyebrow">CONTROLE DE ACESSO</span><h2>Licenças da plataforma</h2></div><span className="count-badge">{licenses.length}</span></div>
          {licenses.length ? licenses.map(l => <div className="admin-row" key={l.id}><div className="station-icon"><KeyRound/></div><span><strong>{stationName(l.station_id)}</strong><small>{l.max_devices} dispositivo(s) · validade {date(l.expires_at)}</small></span><span className={l.status === "active" ? "status-tag" : "status-tag off"}>{l.status}</span></div>) : <div className="empty-state">Nenhuma licença registrada.</div>}
        </section>}
        {!loading && tab === "devices" && <section className="panel"><div className="panel-heading"><div><span className="eyebrow">EQUIPAMENTOS</span><h2>Dispositivos cadastrados</h2></div><span className="count-badge">{devices.length}</span></div>
          {devices.length ? devices.map(d => <div className="admin-row" key={d.id}><div className="station-icon"><Headphones/></div><span><strong>{d.label || "Dispositivo"}</strong><small>{stationName(d.station_id)} · {d.app_version || "versão não informada"} · visto {date(d.last_seen_at)}</small></span><span className={d.revoked_at ? "status-tag off" : "status-tag"}>{d.revoked_at ? "REVOGADO" : "ATIVO"}</span></div>) : <div className="empty-state">Nenhum dispositivo conectado.</div>}
        </section>}
        <footer className="page-footer"><span>© 2026 Playlist Digital Cloud</span><span>PAINEL ADMINISTRATIVO PRIVADO</span></footer>
      </main>
    </div>
  );
}
