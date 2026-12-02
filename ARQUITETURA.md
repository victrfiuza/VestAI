# Arquitetura do Provador Virtual de Roupas

> Documento de apoio ao TCC. Descreve o estado observado do sistema em 09/10/2026. Distingue o fluxo que já funciona dos recursos do Supabase que estão preparados, mas ainda não são usados pelo aplicativo.

## 1. Resumo executivo

O provador é uma aplicação cliente-servidor. O usuário entra ou cria uma conta no Supabase Auth, escolhe uma foto própria e uma foto de uma peça de roupa e solicita a prova virtual. O aplicativo envia as duas imagens e o token de acesso da sessão para uma API ASP.NET Core. A API confirma o token com o Supabase, valida formato e tamanho dos arquivos e envia as imagens com uma instrução de edição para o Gemini 3 Pro Image, também conhecido como Nano Banana Pro, por meio do Vertex AI. A imagem retornada pelo modelo volta à API e é exibida pelo aplicativo.

A API é a fronteira de segurança entre o aplicativo e o provedor de IA: as credenciais Google permanecem no ambiente do servidor, e o cliente nunca chama o Vertex AI diretamente. O fluxo atual é síncrono e temporário: fotos e resultado passam pela memória da API e o resultado retorna em Base64. Embora exista uma tabela com RLS e um bucket privado no Supabase, esta versão não grava imagens nem resultados neles.

## 2. Objetivo e escopo

O objetivo é demonstrar prova virtual de uma peça: manter a fotografia da pessoa como imagem-base e instruir um modelo multimodal a substituir uma peça de roupa pela peça de referência.

O sistema inclui:

- Aplicativo multiplataforma feito com Expo, React Native e TypeScript.
- Cadastro, login, sessão e renovação de token usando Supabase Auth.
- API REST mínima em ASP.NET Core/.NET 10.
- Validação remota do token Supabase antes de processar arquivos.
- Validação de upload de duas imagens.
- Geração/edição de imagem no Vertex AI com `gemini-3-pro-image`.
- Exibição do resultado e download na versão web.

Não fazem parte do fluxo implementado nesta versão:

- Gravação das fotos ou do resultado no banco ou no Storage.
- Histórico de provas, busca de resultados ou exclusão de imagens armazenadas.
- Fila de processamento, geração em segundo plano ou atualização em tempo real.
- Limite de uso por usuário, rate limiting ou controle de orçamento dentro da aplicação.
- Conversão de HEIC/HEIF, redimensionamento automático ou edição manual de máscara.

## 3. Visão arquitetural

```mermaid
flowchart LR
    U[Usuário]
    APP[Aplicativo Expo<br/>React Native + TypeScript]
    AUTH[Supabase Auth<br/>email e sessão JWT]
    API[API ASP.NET Core<br/>HTTP :5052]
    VAI[Vertex AI<br/>Gemini 3 Pro Image]
    DB[(Supabase Postgres<br/>try_on_results<br/>RLS habilitada)]
    STORAGE[(Supabase Storage<br/>bucket privado<br/>try-on-results)]

    U --> APP
    APP -->|Cadastro, login, sessão| AUTH
    APP -->|POST multipart + Bearer| API
    API -->|GET /auth/v1/user<br/>apikey + Bearer| AUTH
    API -->|Prompt + 2 imagens<br/>ADC do servidor| VAI
    VAI -->|Imagem inline| API
    API -->|JSON com data URI Base64| APP
    APP -->|Exibe; download na web| U

    AUTH -.->|user_id referencia auth.users| DB
    API -. Não integrado no fluxo atual .-> DB
    API -. Não integrado no fluxo atual .-> STORAGE
```

### Fronteiras de confiança

1. **Dispositivo do usuário:** contém a interface, as imagens escolhidas e a sessão Supabase. A chave publicável Supabase pode estar no cliente; ela identifica o projeto, mas não substitui as políticas de autorização.
2. **API da aplicação:** recebe credenciais de sessão e arquivos. Confere o token e valida os bytes antes de encaminhar as imagens. Também guarda as credenciais ADC Google no ambiente local/de execução, fora do aplicativo.
3. **Serviços gerenciados:** Supabase Auth valida a sessão; Vertex AI recebe as imagens e produz a edição. A tabela e o bucket Supabase estão preparados para persistência futura, mas não são chamados neste caso de uso.

## 4. Componentes

### 4.1 Aplicativo Expo

A interface principal está em [`frontend/src/app/index.tsx`](frontend/src/app/index.tsx). O projeto usa Expo Router: [`frontend/src/app/_layout.tsx`](frontend/src/app/_layout.tsx) instala o tema, a sobreposição animada de abertura e o componente de abas; [`frontend/src/components/app-tabs.tsx`](frontend/src/components/app-tabs.tsx) registra a aba Provador.

A tela mantém em estado React:

- Sessão autenticada e estado de recuperação da sessão.
- E-mail, senha, modo cadastro/login e estado de autenticação.
- Foto da pessoa e foto da roupa selecionadas.
- Estado de carregamento, erro e imagem final.

O componente [`frontend/src/lib/supabase.ts`](frontend/src/lib/supabase.ts) inicializa o cliente Supabase. No navegador, o armazenamento padrão do SDK é utilizado. Em plataformas nativas, a sessão persistente usa AsyncStorage. A renovação automática do token fica habilitada; no iOS/Android, `AppState` inicia a renovação quando o aplicativo está ativo e a pausa quando está em segundo plano. O polyfill de URL é carregado para compatibilidade do SDK no React Native.

A tela usa `signUp` para cadastro, `signInWithPassword` para login e `signOut` para sair. Ela observa `onAuthStateChange` e consulta `getSession` ao montar, de modo a recuperar uma sessão já existente. Se a confirmação de e-mail estiver habilitada e o cadastro ainda não tiver sessão, a interface pede que o usuário confirme o endereço antes de entrar.

A seleção é feita por `expo-image-picker`, usando galeria ou câmera. A câmera solicita permissão. O cliente rejeita arquivos maiores que 7 MiB quando o seletor informa o tamanho e aceita somente `image/jpeg`, `image/png` e `image/webp`. Essa validação melhora a experiência, mas a API repete as verificações porque um cliente não é uma fronteira confiável.

No navegador, o app envia o objeto `File` selecionado. No nativo, envia `uri`, nome e MIME type em `FormData`. A resposta válida é mantida apenas no estado da tela. A imagem é mostrada no componente `Image`; na web, um link temporário permite baixá-la com o nome `provador.png`. No aplicativo nativo, nesta versão, o resultado é exibido, mas não há botão de salvar/compartilhar.

### 4.2 API ASP.NET Core

O backend fica em [`backend/Trab.Api/Program.cs`](backend/Trab.Api/Program.cs). É uma Minimal API: configuração e endpoints estão no `Program.cs`, sem controllers ou camada de negócio separada nesta primeira versão. O projeto compila para .NET 10 e referencia o SDK oficial [`Google.GenAI`](backend/Trab.Api/Trab.Api.csproj), versão 1.25.0.

Responsabilidades atuais:

- Expor `GET /health` para uma verificação simples de disponibilidade.
- Expor `POST /api/try-ons` para a prova virtual.
- Validar a sessão Supabase antes de ler o formulário de imagens.
- Validar a estrutura e o conteúdo dos uploads.
- Montar a instrução e enviar as imagens ao Vertex AI.
- Converter a imagem retornada em data URI Base64 e responder ao aplicativo.
- Registrar exceções do provedor no log do servidor e retornar mensagem genérica ao cliente.

A API não mantém banco de dados próprio nem armazena os arquivos. O `HttpClient` chamado `supabase-auth` tem timeout de 10 segundos e é usado para consultar o serviço de autenticação.

### 4.3 Supabase Auth e sessão

O Supabase Auth é o provedor de identidade. Ele emite a sessão e o access token depois do login. O aplicativo envia esse token como `Authorization: Bearer <access_token>` junto da requisição de prova.

A API verifica o token remotamente chamando `GET {Supabase:Url}/auth/v1/user` com dois cabeçalhos:

- `apikey`: a chave publicável do projeto Supabase.
- `Authorization: Bearer ...`: o token recebido do cliente.

Uma resposta de sucesso do endpoint `/user` autoriza a continuação. Uma resposta não bem-sucedida é tratada como token inválido e resulta em `401`. Problemas de configuração ou indisponibilidade do serviço resultam em `503`.

A API não valida o JWT localmente com segredo compartilhado, não mantém sua própria tabela de usuários e não extrai o `user_id` retornado pelo Supabase nesta rota. Neste desenho, o Supabase é a autoridade de autenticação e a API é um consumidor que pergunta se a sessão ainda é válida.

### 4.4 Supabase Database e Storage

A inspeção do projeto remoto encontrou a tabela `public.try_on_results`, com RLS habilitada e estas colunas:

| Coluna | Tipo | Função |
|---|---|---|
| `id` | `uuid` | Chave primária; padrão `gen_random_uuid()`. |
| `user_id` | `uuid` | Usuário proprietário; chave estrangeira para `auth.users.id`. |
| `storage_path` | `text` | Caminho único planejado para o resultado no Storage. |
| `created_at` | `timestamptz` | Data de criação; padrão `now()`. |

Na inspeção de 09/10/2026, a tabela não tinha registros. Isso é coerente com o código: não há `INSERT`, `SELECT` nem chamada de Storage no fluxo de geração. O bucket privado `try-on-results` e suas políticas foram configurados remotamente como preparação para uma evolução, mas o app e a API ainda não fazem upload nem leem objetos desse bucket.

A RLS é uma regra de acesso do PostgreSQL que restringe linhas conforme a identidade/contexto da requisição. Ela é essencial para permitir que cada usuário acesse somente seus próprios resultados quando a persistência for conectada. A existência da tabela e da RLS, sozinha, não significa que este fluxo atual grava ou protege um histórico que ainda não existe.

Não há, no diretório `trab`, uma migration SQL local que recrie essa tabela e o bucket. Para reproduzir a infraestrutura em outro projeto, será necessário adicionar migrations versionadas e documentar as políticas de banco e Storage.

### 4.5 Vertex AI e Gemini 3 Pro Image

O backend usa o modelo `gemini-3-pro-image`, nome de API associado ao Gemini 3 Pro Image/Nano Banana Pro. O SDK é inicializado em modo Vertex AI com o ID do projeto Google Cloud configurado e localização `global`.

A autenticação Google usa Application Default Credentials (ADC), não uma chave de API embutida no app. No desenvolvimento local, a autenticação foi feita com `gcloud auth application-default login`. Em uma implantação, deve-se substituir a credencial pessoal por uma identidade de serviço gerenciada ou mecanismo de identidade de workload com o menor papel IAM necessário para inferência.

A requisição ao modelo contém, nesta ordem lógica:

1. O prompt de edição estrita definido no backend.
2. A foto da pessoa, identificada como imagem-base.
3. A foto da peça de roupa, identificada como referência.

O modelo é instruído a manter a foto-base e alterar apenas a peça correspondente à referência, preservando identidade, pose, iluminação, fundo, enquadramento e demais elementos. A API solicita modalidades de resposta `IMAGE` e `TEXT`, mas utiliza a primeira parte de imagem encontrada entre as respostas. Se nenhuma imagem vier, responde com erro `502`.

O prompt aumenta a probabilidade de obter o comportamento desejado, mas não impõe uma edição determinística por pixels. Mesmo com uma instrução para preservar a identidade e todos os demais elementos, um modelo generativo pode alterar detalhes não solicitados; não se deve apresentar “100% idêntico” como garantia técnica.

## 5. Fluxo de ponta a ponta

```mermaid
sequenceDiagram
    autonumber
    actor Usuario
    participant App as App Expo
    participant Auth as Supabase Auth
    participant API as ASP.NET Core
    participant Vertex as Vertex AI

    Usuario->>App: Informa e-mail e senha
    App->>Auth: signUp ou signInWithPassword
    Auth-->>App: Sessão e access token
    App->>App: Persiste sessão e observa mudanças de auth

    Usuario->>App: Escolhe foto da pessoa e da roupa
    App->>App: Confere MIME type e tamanho informado
    Usuario->>App: Toca em Experimentar roupa
    App->>Auth: getSession()
    Auth-->>App: Access token atual
    App->>API: POST /api/try-ons<br/>Bearer + multipart person/garment
    API->>Auth: GET /auth/v1/user<br/>apikey + Bearer
    Auth-->>API: Usuário válido ou resposta de erro

    alt Token ausente/inválido
        API-->>App: 401 Unauthorized
    else Sessão válida
        API->>API: Lê multipart e valida dois arquivos
        API->>API: Valida MIME, tamanho e assinatura dos bytes
        alt Arquivo inválido
            API-->>App: 400 Bad Request
        else Arquivos válidos
            API->>Vertex: Prompt + imagem-base + referência<br/>ADC, modelo gemini-3-pro-image
            Vertex-->>API: Partes de texto/imagem
            alt Nenhuma imagem retornada ou falha do provedor
                API-->>App: 502 Bad Gateway
            else Imagem retornada
                API->>API: Converte bytes para data URI Base64
                API-->>App: 200 JSON { image: data URI }
                App->>App: Guarda em estado local e exibe
            end
        end
    end
```

### Ordem de validação no backend

A API verifica o token antes de ler o corpo multipart. Depois:

1. Confere que a requisição é `multipart/form-data`.
2. Procura os campos obrigatórios `person` e `garment`.
3. Exige arquivos não vazios, cada um com até 7 MiB.
4. Permite somente JPEG, PNG e WebP.
5. Confere os bytes iniciais do arquivo contra a assinatura do formato declarado: JPEG (`FF D8 FF`), PNG (assinatura PNG) ou WebP (`RIFF` e `WEBP`).
6. Só então chama o Vertex AI.

A API configura o limite total do corpo HTTP do Kestrel em 21 MiB. Esse limite contém margem para dois arquivos de até 7 MiB e overhead do multipart. O limite por imagem continua sendo aplicado separadamente.

## 6. Contrato HTTP

### `GET /health`

- **Uso:** verificação simples de disponibilidade da API.
- **Autenticação:** não exige token.
- **Resposta:** `200` com `{ "status": "ok" }`.
- **Observação:** não verifica acesso a Supabase, Vertex AI, cotas ou faturamento; somente confirma que o processo HTTP respondeu.

### `POST /api/try-ons`

- **Autenticação:** `Authorization: Bearer <access_token>` de uma sessão Supabase válida.
- **Tipo:** `multipart/form-data`.
- **Campos obrigatórios:** `person` e `garment`.
- **Imagens aceitas:** JPEG, PNG ou WebP, até 7 MiB cada.
- **Resposta de sucesso:** `200 application/json`, com a propriedade `image` contendo uma data URI, por exemplo `data:image/png;base64,...`.
- **Persistência:** nenhuma. A API não devolve ID de prova ou URL de Storage.

| Status | Significado no fluxo atual |
|---|---|
| `200` | Imagem produzida e serializada na resposta. |
| `400` | Formato de formulário, campos, tamanho, MIME ou bytes inválidos. |
| `401` | Bearer ausente ou token recusado pelo Supabase Auth. |
| `502` | Falha na chamada do Vertex AI ou resposta sem imagem. A exceção detalhada fica no log do servidor; o app recebe mensagem genérica. |
| `503` | Configuração necessária ausente ou Supabase Auth indisponível. |

## 7. Configuração e segredos

| Configuração | Onde é usada | Sensibilidade |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | URL do projeto Supabase no app. | Pública. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chave publicável para inicializar Supabase JS. | Pública; não é service role. A autorização depende de Auth/RLS. |
| `EXPO_PUBLIC_API_URL` | Endereço da API usado pelo app. | Pública. Em dispositivo físico, `localhost` deve ser substituído pelo IP acessível do computador/servidor. |
| `Supabase:Url` | URL usada pelo backend para validar sessão. | Pública. |
| `Supabase:PublishableKey` | Cabeçalho `apikey` na validação remota. | Pública; não é segredo de serviço. |
| `GoogleCloud:ProjectId` | Projeto faturado/selecionado para Vertex AI. | Identificador, não é credencial. |
| ADC | Identidade usada pelo SDK Google no backend. | Credencial privada; deve permanecer fora do repositório e do cliente. |

No desenvolvimento, as variáveis Expo são carregadas de `frontend/.env.local`, ignorado pelo Git por `.env*.local`. As opções do backend para Development ficam em [`backend/Trab.Api/appsettings.Development.json`](backend/Trab.Api/appsettings.Development.json). Esse arquivo contém identificadores e chave publicável, não deve receber service-role key, API key Google ou segredo privado.

O login ADC foi configurado localmente com a CLI Google. Em produção, a API deve receber identidade via ambiente gerenciado (por exemplo, service account vinculada ao runtime/workload identity), sem distribuir JSON de chave ao app ou commitar credenciais. A chamada de inferência pode consumir créditos/faturamento do projeto a cada solicitação; o código não possui um bloqueio interno de custo.

## 8. Segurança, privacidade e limites

### Controles existentes

- O cliente não recebe credenciais privadas Google.
- O endpoint de geração exige sessão Supabase válida e falha fechado quando autenticação não pode ser validada.
- O backend repete validação dos campos, tamanho, MIME type e assinatura dos arquivos.
- As fotos não são persistidas pela API nesta versão.
- A tabela de resultados tem RLS habilitada e referência o proprietário por `user_id`.
- O bucket preparado é privado; não existe acesso público ao arquivo via URL aberta neste desenho.

### Limites que precisam ser tratados antes de produção

- O CORS é configurado somente em Development e libera `http://localhost:8082` para POST. Não há política de origem de produção definida no código.
- O perfil HTTP local usa HTTP. Uma implantação deve usar HTTPS.
- Não existe rate limiting, quota por usuário, fila, limite de concorrência ou proteção contra repetição de chamadas caras.
- Orçamento/alertas do Google Cloud ajudam a monitorar gastos, mas não substituem controles de autorização e limite na aplicação.
- A API verifica a validade do usuário, mas não lê a identidade retornada nem registra cotas por `user_id`.
- Não há conversão ou normalização de imagem. HEIC/HEIF não passa pela interface/API, apesar de alguns modelos aceitarem outros formatos.
- A resposta Base64 aumenta o volume transmitido em relação aos bytes binários e permanece na memória do cliente enquanto está na tela.
- Não há persistência para recuperar um resultado depois de fechar ou recarregar o app.
- O prompt solicita preservação da pessoa, mas não oferece garantia absoluta de identidade ou de que nenhum outro pixel será alterado.
- Política de retenção/processamento do provedor de IA deve ser avaliada para as fotos pessoais antes de uso público; “não gravado pela aplicação” não significa que não houve processamento pelo serviço externo.

## 9. Decisões arquiteturais

### Backend como proxy/BFF da IA

A tela chama a API própria em vez de chamar Google diretamente. Isso mantém ADC e permissões Google no servidor, centraliza validação e evita colocar credenciais privilegiadas no bundle mobile/web.

### Supabase como identidade, não como intermediário de geração

Supabase emite e valida a sessão; a API consulta o endpoint Auth `/user`. As fotos seguem diretamente do app para a API e dela para Vertex AI. O banco e o Storage não mediam o fluxo atual.

### Chamada síncrona

A API aguarda a inferência e responde na mesma requisição HTTP. A implementação é simples para protótipo e experiência de teste, porém mantém conexão e memória ocupadas até o modelo terminar. Para escala, considerar job assíncrono, estado de processamento, fila e polling/websocket.

### Resultado inline em Base64

A resposta imediata evita criar armazenamento temporário e uma URL assinada. Em troca, o payload é maior e o resultado não pode ser recuperado depois. A próxima evolução natural é gravar a imagem em bucket privado e persistir `user_id`, `storage_path` e data na tabela, devolvendo um identificador ou URL temporária.

### Validação duplicada

A validação de MIME/tamanho no cliente melhora a UX; a validação no backend é a segurança efetiva, porque clientes podem ser modificados ou ignorar checks locais.

## 10. Como executar localmente

### Pré-requisitos

- Node.js 22.13 ou superior.
- .NET 10 SDK.
- Google Cloud CLI instalada e ADC autenticado.
- Projeto Google Cloud com faturamento aplicável, Vertex AI API habilitada e permissão para usar o modelo.
- Projeto Supabase já configurado.

### Frontend

No terminal, dentro de `trab/frontend`:

```powershell
npm install
npx expo start --web --port 8082
```

Configure no arquivo ignorado `.env.local`:

```dotenv
EXPO_PUBLIC_SUPABASE_URL=<URL pública do projeto Supabase>
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<chave publicável Supabase>
EXPO_PUBLIC_API_URL=http://localhost:5052
```

Abra `http://localhost:8082`.

### API

No terminal, dentro de `trab/backend/Trab.Api`:

```powershell
gcloud auth application-default login
dotnet run --launch-profile http
```

O perfil HTTP local escuta na porta `5052` em todas as interfaces (`http://0.0.0.0:5052`) e pode ser acessado no próprio computador por `http://localhost:5052`; as configurações `Development` são carregadas de `appsettings.Development.json`. Para aparelho físico, `EXPO_PUBLIC_API_URL` deve apontar para o IP Wi-Fi do computador, e o firewall precisa permitir conexões locais nessa porta.

O login ADC e a ativação da API Vertex não geram a imagem por si só. O custo de inferência ocorre quando uma requisição autenticada chega ao modelo.

## 11. Evidências de validação

- Build do backend .NET 10 concluído com sucesso após a integração do SDK Google GenAI.
- Typecheck do frontend (`tsc --noEmit`) concluído sem erros.
- `GET /health` respondeu `200`.
- Requisição `POST /api/try-ons` sem token foi recusada com `401`.
- Frontend local respondeu `200` em `http://localhost:8082`.
- O usuário informou que o teste manual com duas imagens e o prompt produziu resultado satisfatório.
- A configuração remota confirmou `aiplatform.googleapis.com` habilitada e a tabela `try_on_results` com RLS ativa.

Essas verificações não equivalem a teste automatizado de todos os erros, dispositivos e formatos. Uma geração real pode depender de permissão IAM, disponibilidade/cota do modelo e faturamento do projeto.

## 12. Roteiro curto para apresentação

> “O sistema foi dividido em cliente, backend e serviços gerenciados. O cliente é um app multiplataforma em Expo. O usuário autentica com Supabase e escolhe duas imagens. A tela envia os arquivos junto do access token para uma API .NET, que valida a sessão diretamente com o Supabase antes de processar qualquer imagem. Em seguida, o backend valida tamanho, tipo declarado e assinatura do arquivo e chama o Gemini 3 Pro Image no Vertex AI usando credenciais ADC que ficam somente no servidor. O modelo devolve os bytes da imagem editada; a API os transforma em Base64 e o app exibe o resultado. Nesta versão, não guardamos as fotos nem o resultado. O banco com RLS e o bucket privado estão preparados para uma etapa futura de histórico privado por usuário.”

### Vocabulário para explicar

- **Cliente:** aplicativo que apresenta a interface e envia ações do usuário.
- **API REST:** contrato HTTP usado pelo cliente para solicitar operações ao backend.
- **Bearer token/JWT:** credencial temporária da sessão enviada no cabeçalho HTTP; a API pede ao Supabase que confirme sua validade.
- **ADC:** Application Default Credentials, mecanismo que permite bibliotecas Google encontrar a identidade do ambiente sem embutir uma chave no app.
- **Vertex AI:** plataforma Google Cloud que disponibiliza o modelo generativo para inferência.
- **Inferência:** execução do modelo sobre o prompt e as imagens para produzir uma resposta.
- **RLS:** Row Level Security; políticas no PostgreSQL que decidem quais linhas cada identidade pode acessar.
- **Bucket privado:** armazenamento de objetos que não expõe arquivos publicamente por padrão.
- **Base64/data URI:** representação textual dos bytes da imagem, incorporada à resposta JSON para visualização imediata.
- **BFF:** Backend for Frontend; neste caso, a API intermediária adaptada ao app, que também protege a chamada ao provedor Google.

## 13. Perguntas que podem surgir na banca

**Por que o app não chama o modelo diretamente?**

Porque as credenciais Google e as permissões do projeto devem permanecer no backend. A API também centraliza autenticação, validação de arquivo e tratamento de erros.

**O que impede um usuário anônimo de consumir o modelo?**

O endpoint exige Bearer token e valida a sessão com Supabase Auth antes de ler os arquivos. Isso impede chamadas sem conta válida, mas ainda não limita a quantidade de chamadas de um usuário autenticado; rate limiting e quota individual são trabalho futuro.

**As imagens ficam armazenadas?**

Não pela aplicação atual. Elas são recebidas em memória, enviadas ao Vertex AI e descartadas ao fim do processamento. O resultado é devolvido ao cliente em Base64. O uso do serviço externo continua sujeito aos termos e controles de dados do provedor.

**Para que existe a tabela e o bucket?**

São a base planejada para um histórico privado. A tabela associa um resultado a `user_id` e `storage_path`; a RLS e as políticas do bucket permitem evoluir para acesso isolado por usuário. Ainda falta implementar upload, gravação, leitura e exclusão.

**O modelo garante que somente a peça selecionada muda?**

Não. O prompt especifica essa restrição e o usuário obteve um resultado excelente no teste, mas um modelo generativo não garante igualdade pixel a pixel. A qualidade precisa ser avaliada em diferentes poses, roupas e condições de iluminação.

**Como se controla o custo?**

Cada solicitação aprovada chama o modelo e pode consumir créditos. O Cloud Billing permite acompanhar gastos; antes de abrir o sistema ao público, devem ser definidos orçamento/alertas, rate limit, limite por usuário e monitoramento. Alertas de orçamento não bloqueiam automaticamente o consumo.

## 14. Referências técnicas

- [Gemini 3 Pro Image / Nano Banana Pro no Google Cloud](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/3-pro-image)
- [SDK oficial Google Gen AI para .NET](https://github.com/googleapis/dotnet-genai)
- [Application Default Credentials](https://docs.cloud.google.com/docs/authentication/provide-credentials-adc)
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Row Level Security no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Expo Router](https://docs.expo.dev/router/introduction/)
