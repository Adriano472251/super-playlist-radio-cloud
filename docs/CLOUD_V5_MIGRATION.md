# Super Playlist Digital V5 Cloud — plano de migração

## Objetivo

Transformar este repositório no cliente web do Super Playlist Digital V5 Cloud. O aplicativo Electron original permanece no repositório privado `Adriano472251/radio-studio-hub` e não deve ser alterado por esta migração.

## Regra de segurança

- Trabalhar inicialmente na branch `v5-cloud-migration`.
- Não apagar nem sobrescrever a branch `main` antes de validar build, autenticação, uploads e isolamento multiusuário.
- Não executar migrations destrutivas no Supabase.
- Não apagar tabelas, buckets, usuários, licenças, playlists ou arquivos existentes.
- Manter o histórico Git do Cloud; a substituição do produto é feita por commits, não por exclusão irreversível.
- Nunca expor `service_role`, chaves privadas, tokens ou segredos no navegador.

## Arquitetura-alvo

1. **Web app**: React/Vite, responsivo, login, painel de operação, programação, biblioteca, playlists, YouTube separado, MiniNet, locução IA, administração e configurações.
2. **Supabase**: Auth, Postgres, Storage privado, Realtime e Edge Functions. Toda consulta de dados deve respeitar `station_id`/proprietário e RLS.
3. **Cloud automation worker**: serviço persistente para programação 24/7, filas, agendamento, codificação e publicação do stream.
4. **Windows Agent opcional**: instalador assinado/atualizável para acesso a pastas locais, FFmpeg, Piper, dispositivos de áudio, mixer físico e encoder local.
5. **Streaming**: Icecast existente é apenas o servidor de distribuição; ainda precisa de um motor de automação/codificação e health checks.

## Mapeamento inicial da V5

A V5 atual usa Electron e contém:
- Electron main/preload/IPC e servidor Nitro local.
- Runtime Node empacotado.
- FFmpeg e runtime Piper/vozes.
- Encoders locais, segundo encoder e public stream.
- Players principal, programete, manual, MiniNet e barramento YouTube.
- Integrações Supabase, licenciamento e perfis de encoder.
- Interface React/TanStack e componentes de programação/locução.

### Tratamento por componente

| Componente atual | Destino |
|---|---|
| Interface React e painéis | Web app; revisar APIs exclusivas do Electron |
| Login, clientes e licenças | Supabase Auth/Edge Functions; revisar permissões |
| Grade e listas | Postgres + Realtime |
| Músicas, vinhetas e comerciais | Supabase Storage privado; metadados no Postgres |
| Upload de pastas | Web upload com progresso, retomada e validação |
| Player de navegador | Web Audio/HTMLMediaElement |
| Mixer de hardware e seleção avançada de saída | Windows Agent |
| Acesso a pastas locais | Windows Agent; File System Access API como alternativa limitada |
| FFmpeg/encoder | Worker cloud ou Windows Agent |
| Piper local e vozes | Windows Agent; alternativa de TTS hospedado |
| YouTube | Player oficial separado; respeitar políticas da plataforma |
| MiniNet | Player/deck separado e sincronizado |
| Programação 24/7 | Worker persistente, não uma aba do navegador |
| Atualizador Electron | Atualizador próprio do Windows Agent |

## Modelo de dados proposto

Entidades lógicas: `stations`, `station_members`, `devices`, `media_assets`, `media_categories`, `playlists`, `playlist_items`, `schedule_rules`, `schedule_items`, `voice_jobs`, `stream_profiles`, `stream_sessions`, `agent_heartbeats`, `audit_events`.

Antes de criar tabelas novas, comparar com as tabelas existentes no projeto Supabase: `stations`, `station_members`, `playlists`, `playlist_items`, `devices`, `licenses`, `subscriptions`, `sp_encoder_profiles` e tabelas `pdcloud_*`. Reutilizar somente após validar esquema, ownership e políticas; não presumir compatibilidade.

## Segurança obrigatória

- Ativar e revisar RLS em todas as tabelas expostas.
- Corrigir funções SECURITY DEFINER executáveis por anon/authenticated sem necessidade.
- Revisar políticas permissivas duplicadas e escopo por estação.
- Habilitar proteção de senha comprometida no Auth.
- URLs assinadas e temporárias para arquivos privados.
- Upload validado por MIME, extensão, tamanho e checksum.
- Limites de requisição, quotas, logs sem segredos e auditoria administrativa.
- Agente autenticado por dispositivo, com tokens rotativos e escopo mínimo.

## Critérios de aceite antes de publicar

- Build de produção passa.
- Login, logout, recuperação de senha e renovação de sessão passam.
- Dois usuários de teste não conseguem ler ou alterar dados um do outro.
- Upload de arquivo único e pasta mostra progresso real e persiste no Storage.
- Player principal, MiniNet e YouTube são independentes.
- Programação continua no servidor sem navegador aberto (quando modo cloud 24/7 estiver habilitado).
- Reconexão, retomada e logs são testados.
- Agente Windows conecta, autentica e executa apenas capacidades autorizadas.
- Nenhum segredo privilegiado está no bundle web.
- Deploy Pages/hosting validado com URL real e smoke tests.

## Etapas de execução

1. Inventariar todos os arquivos e dependências da V5 e do Cloud.
2. Criar shell web V5 e rotas sem dependência do Electron.
3. Integrar autenticação e isolamento por estação.
4. Migrar biblioteca e upload para Storage.
5. Migrar programação e players web.
6. Separar MiniNet e YouTube.
7. Migrar IA e serviços de voz.
8. Implementar worker cloud e streaming.
9. Implementar Windows Agent e instalador.
10. Segurança, testes, observabilidade e publicação gradual.

## Estado inicial

Esta branch inicia a transformação e registra os requisitos. Ainda não representa uma migração funcional nem autoriza anunciar o produto como pronto.


## Autenticação do Cloud

A tela de entrada oferece e-mail/senha e OAuth com Google (`signInWithOAuth({ provider: "google" })`).

Configuração obrigatória no projeto Supabase associado:

1. Em **Authentication → Providers → Email**, desativar **Confirm email** para que novos cadastros com e-mail e senha possam entrar sem clicar em link de confirmação.
2. Em **Authentication → Providers → Google**, habilitar o provedor e inserir o OAuth Client ID e Client Secret criados no Google Cloud Console.
3. Em **Authentication → URL Configuration**, incluir a URL pública do Cloud na lista de Redirect URLs. Para OAuth, o URI de callback do Supabase exibido na tela do provedor também deve estar autorizado no Google Cloud Console.
4. Testar cadastro por e-mail/senha, login, login Google e retorno à URL do Cloud.

A alteração do código da interface não substitui essas configurações do painel. Não inserir Client Secret no frontend nem no repositório.
