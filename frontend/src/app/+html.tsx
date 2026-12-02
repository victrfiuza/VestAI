import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// HTML base da versão web. Carrega a Inter (todos os pesos) como alternativa à
// San Francisco, que o navegador usa automaticamente em aparelhos Apple.
export default function Root({ children }: PropsWithChildren) {
	return (
		<html lang="pt-BR">
			<head>
				<meta charSet="utf-8" />
				<meta httpEquiv="X-UA-Compatible" content="IE=edge" />
				<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
				<link rel="preconnect" href="https://fonts.googleapis.com" />
				<link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
				<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
				<ScrollViewStyleReset />
				<style dangerouslySetInnerHTML={{ __html: 'body{background-color:#F1F1EF;-webkit-font-smoothing:antialiased;}' }} />
			</head>
			<body>{children}</body>
		</html>
	);
}
