import {
	Inter_400Regular,
	Inter_500Medium,
	Inter_600SemiBold,
	Inter_700Bold,
	Inter_800ExtraBold,
	useFonts,
} from '@expo-google-fonts/inter';
import { DefaultTheme, Slot, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

SplashScreen.preventAutoHideAsync();

// San Francisco é a fonte do sistema da Apple (usada automaticamente no iOS e,
// na web, em aparelhos Apple). Inter é carregada como alternativa para Android,
// Windows e demais navegadores, pois a licença da SF não permite embuti-la.
export default function RootLayout() {
	const [loaded, error] = useFonts({
		Inter_400Regular,
		Inter_500Medium,
		Inter_600SemiBold,
		Inter_700Bold,
		Inter_800ExtraBold,
	});

	useEffect(() => {
		if (loaded || error) void SplashScreen.hideAsync();
	}, [loaded, error]);

	if (!loaded && !error) return null;

	return (
		<ThemeProvider value={DefaultTheme}>
			<Slot />
		</ThemeProvider>
	);
}
