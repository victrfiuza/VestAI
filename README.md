# VestAI

Provador virtual de roupas. Você escolhe uma foto sua e a foto de uma peça, e o app gera uma imagem sua vestindo a peça.

Projeto do meu TCC em Análise e Desenvolvimento de Sistemas na Unisinos (Projeto Final II), desenvolvido com a metodologia Design Science Research (DSR).

## Como funciona

1. Você entra no app com uma conta (login e cadastro pelo Supabase).
2. Na aba **Provar**, escolhe a foto da peça, a sua foto e o tipo de peça (Camiseta, Calça, Moletom ou Jaqueta).
3. O app manda as duas fotos para a API.
4. A API confere o login, valida as imagens e pede ao Gemini 3 Pro Image (Vertex AI, Google Cloud) para trocar a roupa da foto pela peça escolhida.
5. A imagem gerada volta para o app e aparece na tela de resultado.

As fotos e o resultado não ficam salvos em lugar nenhum: tudo passa só pela memória da API.

O app também tem as abas **Início**, **Looks**, **Acervo** e **Histórico**. Elas mostram como o produto ficaria completo, mas por enquanto usam dados de exemplo.

## Estrutura

```
frontend/              app em Expo (React Native + TypeScript), roda no celular e no navegador
backend/VestAI.Api/    API em ASP.NET Core (.NET 10) que chama o Vertex AI
ARQUITETURA.md         detalhes da arquitetura e das decisões do projeto
```

## Rodando localmente

Você vai precisar de:

- Node.js 22.13 ou mais novo
- .NET 10 SDK
- Um projeto no Google Cloud com a API do Vertex AI habilitada
- Um projeto no Supabase

### API

A API usa as credenciais do Google Cloud do ambiente. Pode ser o `gcloud auth application-default login` ou a variável `GOOGLE_APPLICATION_CREDENTIALS` apontando para uma chave de conta de serviço. Nunca coloque essa chave dentro do repositório.

O projeto do Google Cloud, o modelo e o Supabase ficam configurados em `backend/VestAI.Api/appsettings.Development.json`.

```bash
cd backend/VestAI.Api
dotnet run --launch-profile http
```

A API sobe em `http://localhost:5052`. O endpoint é `POST /api/try-ons`. Ele recebe as fotos `person` e `garment` (JPEG, PNG ou WebP, até 7 MB cada) e, opcionalmente, o `garmentType`. A requisição precisa do token do Supabase no header `Authorization`.

### App

Copie o `frontend/.env.example` para `frontend/.env.local` e preencha os valores:

```
EXPO_PUBLIC_SUPABASE_URL=https://<projeto>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
EXPO_PUBLIC_API_URL=http://<ip-do-computador>:5052
```

Use o IP do computador na rede local, e não `localhost`, para o celular conseguir acessar a API.

```bash
cd frontend
npm install
npx expo start
```

Depois é só abrir no navegador (tecla `w`) ou ler o QR code com o Expo Go no celular.

Para checar o código:

```bash
npx tsc --noEmit
npx expo lint
```

## Observações

- Cada geração chama o modelo no Google Cloud e consome créditos, então configure limites de gasto antes de deixar outras pessoas usarem.
- Em desenvolvimento, a API aceita requisições de qualquer origem para facilitar os testes no celular. Isso não deve ir para produção.

## Tecnologias

- Frontend: Expo SDK 57, React Native, TypeScript, Expo Router
- Autenticação: Supabase Auth
- Backend: ASP.NET Core (.NET 10)
- Geração de imagem: Gemini 3 Pro Image no Vertex AI, via Google Gen AI SDK
