# Playlist Digital Cloud

Aplicação web independente do Playlist Digital Windows.

- Endereço: https://adriano472251.github.io/super-playlist-radio-cloud/
- Backend: Supabase (Auth, PostgreSQL e Storage).
- Deploy: GitHub Actions + GitHub Pages.
- Projeto separado: não modifica o aplicativo Windows nem o repositório original.

## Recursos desta versão
- Cadastro e login com Supabase Auth.
- Cadastro e seleção de emissoras.
- Playlists e envio de áudio para Storage privado.
- Player com fila, controles, volume e progresso.
- Consulta de dispositivos vinculados.
- Modo demonstração local quando não houver configuração Supabase.

## Configuração
O frontend usa somente a chave publishable do Supabase. Nunca coloque service_role, secret key ou senha de banco no navegador.
Configure em Supabase Authentication > URL Configuration o endereço do GitHub Pages como Site URL e Redirect URL.

## Antes da operação comercial
Checkout, cobrança recorrente, webhooks, emissão/validação automática de licenças, heartbeat de dispositivos e integração com o executável Windows ainda exigem implementação server-side. Não estão incluídos nesta versão.


Deploy inicial automatizado pelo GitHub Pages.
