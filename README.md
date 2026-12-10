# Super Playlist Digital V5 Cloud

Projeto de transformação do Super Playlist V5 em uma plataforma web com serviços de nuvem e agente Windows opcional.

**Estado:** migração iniciada — ainda não é uma versão de produção.

- Repositório web: https://github.com/Adriano472251/super-playlist-radio-cloud
- Aplicativo V5 original preservado: https://github.com/Adriano472251/radio-studio-hub
- URL de teste GitHub Pages: https://adriano472251.github.io/super-playlist-radio-cloud/

## Arquitetura planejada
- Painel web React responsivo.
- Supabase Auth, Postgres, Storage privado e Realtime.
- Programação e automação contínuas por worker de nuvem.
- Players independentes para programação principal, MiniNet e YouTube.
- Agente Windows opcional para FFmpeg, Piper, pastas locais, dispositivos de áudio e encoder local.

## Segurança
Não apagar dados, contas, licenças ou arquivos do Supabase durante a migração. Não publicar chaves privilegiadas no frontend. Validar RLS e isolamento por emissora antes de abrir para clientes.

## Plano detalhado
Consulte [docs/CLOUD_V5_MIGRATION.md](docs/CLOUD_V5_MIGRATION.md).

O histórico da aplicação anterior permanece no Git. A branch `v5-cloud-migration` é a área de trabalho até os testes de migração serem aprovados.
