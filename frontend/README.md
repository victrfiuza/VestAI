# Provador

Protótipo Expo do provador virtual de roupas. Após login ou cadastro via Supabase, a tela permite selecionar uma foto da pessoa e uma da roupa, gerar a imagem com Gemini 3 Pro Image (Nano Banana Pro) no Vertex AI e visualizá-la. **Ainda não salva resultados** no Supabase; o download está disponível no navegador.

## Executar localmente

Requisitos: Node.js 22.13+ e .NET 10 SDK. No diretório `frontend`, instale dependências com `npm install` e inicie com `npx expo start`. No diretório `backend/VestAI.Api`, inicie a API com `dotnet run`.

Configure `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `EXPO_PUBLIC_API_URL` no ambiente do frontend (um `.env.local` ignorado pelo Git serve). A API recebe `Supabase:Url` e `Supabase:PublishableKey` via configuração .NET; no perfil Development, os valores públicos do projeto estão em `appsettings.Development.json`. Nunca use uma chave secreta ou service role no app. Para autenticação por e-mail, confirme o endereço antes de entrar se a confirmação estiver habilitada no Supabase.

Use `http://localhost:5052` como URL da API no navegador (perfil HTTP do backend). Para usar a interface web local com a API, inicie o Expo na porta `8082`; essa é a única origem liberada pelo CORS de desenvolvimento. Em um dispositivo físico, use o IP do computador na rede local no lugar de `localhost` e configure uma origem segura para uso fora do ambiente de desenvolvimento. A API aceita `POST /api/try-ons` com Bearer token Supabase e `multipart/form-data` nos campos `person` e `garment`, JPEG/PNG/WebP até 7 MB por arquivo. Ela devolve uma imagem em data URI, sem armazenar as fotos recebidas nem o resultado.

Para gerar imagens, a API requer `GoogleCloud:ProjectId` (o valor local está em `appsettings.Development.json`), API `aiplatform.googleapis.com` habilitada e Application Default Credentials com acesso ao Vertex AI (`gcloud auth application-default login` no desenvolvimento). Em produção, use identidade de serviço gerenciada, sem arquivo de chave no frontend. Cada clique em "Experimentar roupa" chama o modelo e pode consumir créditos do Google Cloud. Limites, orçamento e cotas devem ser configurados no projeto antes de expor o endpoint a terceiros.

Para validar o frontend: `npx tsc --noEmit` e `npx expo lint`. Para validar a API: `dotnet build backend/VestAI.Api/VestAI.Api.csproj` a partir da raiz do repositório.

## Antes de disponibilizar a terceiros

- Avaliar qualidade e custo da geração com fotos consentidas e configurar limites de gastos antes de uso público.
- Persistir somente resultados em storage privado, oferecer histórico, URLs temporárias e exclusão.
- Tratar conversão de HEIC e diferenças do picker entre dispositivos; não enviar fotos que não sejam JPEG/PNG/WebP.
- Conferir os limites e o plano vigente da organização Supabase antes de uso em produção; esta integração não ativa recursos pagos adicionais, mas não garante custo zero para todos os planos e volumes.
