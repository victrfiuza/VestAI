import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import {
	ActivityIndicator,
	Alert,
	Image,
	ImageBackground,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	Share,
	StatusBar,
	StyleSheet,
	Text,
	TextInput,
	View,
	type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

type Photo = ImagePicker.ImagePickerAsset;
type Tab = 'home' | 'suggestions' | 'tryon' | 'wardrobe' | 'history';
type GarmentType = 'Camiseta' | 'Calça' | 'Moletom' | 'Jaqueta';
type WardrobeCategory = 'Tops' | 'Calças' | 'Calçados';
type PhotoTarget = 'person' | 'garment' | 'look' | 'wardrobe';

// Um pouco acima do limite da API (90 s), para a API responder 504 antes do app desistir.
const REQUEST_TIMEOUT_MS = 100_000;

type WardrobeItem = {
	id: string;
	name: string;
	category: WardrobeCategory;
	image: string;
	asset?: Photo;
};

type HistoryItem = {
	id: string;
	name: string;
	time: string;
	group: 'Hoje' | 'Ontem';
	image: string;
	favorite: boolean;
};

const COLORS = {
	background: '#F1F1EF',
	surface: '#FFFFFF',
	soft: '#E7E7E3',
	ink: '#0E0E0E',
	muted: '#8B8B86',
	line: '#E0E0DB',
	danger: '#B4382A',
	online: '#2E9E5B',
};

// Tipografia: San Francisco (fonte do sistema Apple) quando disponível; Inter como alternativa.
type Weight = '400' | '500' | '600' | '700' | '800';
const INTER: Record<Weight, string> = {
	'400': 'Inter_400Regular',
	'500': 'Inter_500Medium',
	'600': 'Inter_600SemiBold',
	'700': 'Inter_700Bold',
	'800': 'Inter_800ExtraBold',
};
const WEB_FONT_STACK = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, system-ui, sans-serif';

function font(weight: Weight): TextStyle {
	if (Platform.OS === 'ios') return { fontWeight: weight };
	if (Platform.OS === 'web') return { fontFamily: WEB_FONT_STACK, fontWeight: weight };
	return { fontFamily: INTER[weight] };
}

const image = (id: string, width = 900) =>
	`https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`;

const PHOTOS = {
	model: image('photo-1529139574466-a303027c1d8b', 1200),
	modelTwo: image('photo-1515886657613-9f3515b0c78f', 1000),
	modelThree: image('photo-1539109136881-3be0616acf4b', 1000),
	lookOne: image('photo-1496747611176-843222e1e57c', 700),
	lookTwo: image('photo-1483985988355-763728e1935b', 700),
	lookThree: image('photo-1525507119028-ed4c629a60a3', 700),
	jacket: image('photo-1551028719-00167b16eac5', 700),
	tee: image('photo-1521572163474-6864f9cf17ab', 700),
	jeans: image('photo-1542272604-787c3835535d', 700),
	shoes: image('photo-1600269452121-4f2416e55c28', 700),
	dress: image('photo-1496747611176-843222e1e57c', 700),
	blouse: image('photo-1515886657613-9f3515b0c78f', 700),
};

const STYLE_CHOICES = [
	{ name: 'Casual', photo: PHOTOS.lookTwo },
	{ name: 'Minimalista', photo: PHOTOS.modelTwo },
	{ name: 'Streetwear', photo: PHOTOS.model },
	{ name: 'Elegante', photo: PHOTOS.lookOne },
	{ name: 'Esportivo', photo: PHOTOS.modelThree },
	{ name: 'Boêmio', photo: PHOTOS.lookThree },
];

const COLOR_CHOICES = [
	{ name: 'Preto', color: '#202222' },
	{ name: 'Branco', color: '#FFFFFF' },
	{ name: 'Bege', color: '#C8B69A' },
	{ name: 'Marinho', color: '#253A54' },
	{ name: 'Verde', color: '#758C6B' },
	{ name: 'Vermelho', color: '#C8493D' },
	{ name: 'Rosa', color: '#DE9C9C' },
	{ name: 'Amarelo', color: '#E4D36C' },
];

const INITIAL_WARDROBE: WardrobeItem[] = [
	{ id: 'tee', name: 'Camiseta branca', category: 'Tops', image: PHOTOS.tee },
	{ id: 'jeans', name: 'Jeans reto', category: 'Calças', image: PHOTOS.jeans },
	{ id: 'jacket', name: 'Jaqueta bege', category: 'Tops', image: PHOTOS.jacket },
	{ id: 'shoes', name: 'Tênis branco', category: 'Calçados', image: PHOTOS.shoes },
	{ id: 'dress', name: 'Vestido rosa', category: 'Tops', image: PHOTOS.dress },
	{ id: 'blouse', name: 'Blusa amarela', category: 'Tops', image: PHOTOS.blouse },
];

const INITIAL_HISTORY: HistoryItem[] = [
	{ id: 'h1', name: 'Camiseta branca', time: '14:20', group: 'Hoje', image: PHOTOS.tee, favorite: true },
	{ id: 'h2', name: 'Jaqueta bege', time: '11:05', group: 'Hoje', image: PHOTOS.jacket, favorite: false },
	{ id: 'h3', name: 'Vestido rosa', time: '09:40', group: 'Hoje', image: PHOTOS.dress, favorite: false },
	{ id: 'h4', name: 'Calça alfaiataria', time: '20:10', group: 'Ontem', image: PHOTOS.jeans, favorite: false },
	{ id: 'h5', name: 'Blusa amarela', time: '18:32', group: 'Ontem', image: PHOTOS.blouse, favorite: false },
];

// Poucos ícones, apenas onde o texto não cabe: navegação de topo, seleção e favorito.
const ICONS = {
	back: { ios: 'chevron.left', android: 'arrow_back_ios_new', web: 'arrow_back_ios_new' },
	close: { ios: 'xmark', android: 'close', web: 'close' },
	share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
	check: { ios: 'checkmark', android: 'check', web: 'check' },
	heart: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
	heartFill: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
} as const;

type IconName = keyof typeof ICONS;

function AppIcon({ name, size = 18, color = COLORS.ink }: { name: IconName; size?: number; color?: string }) {
	return <SymbolView name={ICONS[name]} size={size} tintColor={color} />;
}

function Wordmark({ light = false }: { light?: boolean }) {
	return (
		<Text style={[styles.wordmark, light && styles.wordmarkLight]}>
			vest<Text style={light ? styles.wordmarkAccentLight : styles.wordmarkAccent}>ai</Text>
		</Text>
	);
}

function Button({
	label,
	onPress,
	variant = 'dark',
	disabled = false,
}: {
	label: string;
	onPress: () => void;
	variant?: 'dark' | 'light' | 'outline';
	disabled?: boolean;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			disabled={disabled}
			onPress={onPress}
			style={({ pressed }) => [
				styles.button,
				variant === 'light' && styles.buttonLight,
				variant === 'outline' && styles.buttonOutline,
				disabled && styles.buttonDisabled,
				pressed && !disabled && styles.pressed,
			]}>
			<Text style={[styles.buttonText, variant !== 'dark' && styles.buttonTextDark]}>{label}</Text>
		</Pressable>
	);
}

function IconButton({ name, label, onPress }: { name: IconName; label: string; onPress: () => void }) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
			<AppIcon name={name} size={17} />
		</Pressable>
	);
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ selected }}
			onPress={onPress}
			style={({ pressed }) => [styles.chip, selected && styles.chipActive, pressed && styles.pressed]}>
			<Text style={[styles.chipText, selected && styles.chipTextActive]}>{label}</Text>
		</Pressable>
	);
}

function TextLink({ label, onPress, muted = false }: { label: string; onPress: () => void; muted?: boolean }) {
	return (
		<Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={({ pressed }) => pressed && styles.pressed}>
			<Text style={[styles.textLink, muted && styles.textLinkMuted]}>{label}</Text>
		</Pressable>
	);
}

function ScanCorners({ inset = 16, color = COLORS.ink }: { inset?: number; color?: string }) {
	return (
		<>
			<View pointerEvents="none" style={[styles.corner, { top: inset, left: inset, borderTopWidth: 2, borderLeftWidth: 2, borderColor: color, borderTopLeftRadius: 14 }]} />
			<View pointerEvents="none" style={[styles.corner, { top: inset, right: inset, borderTopWidth: 2, borderRightWidth: 2, borderColor: color, borderTopRightRadius: 14 }]} />
			<View pointerEvents="none" style={[styles.corner, { bottom: inset, left: inset, borderBottomWidth: 2, borderLeftWidth: 2, borderColor: color, borderBottomLeftRadius: 14 }]} />
			<View pointerEvents="none" style={[styles.corner, { bottom: inset, right: inset, borderBottomWidth: 2, borderRightWidth: 2, borderColor: color, borderBottomRightRadius: 14 }]} />
		</>
	);
}

function FloatingNavigation({ activeTab, onChange }: { activeTab: Tab; onChange: (tab: Tab) => void }) {
	const items: { key: Tab; label: string }[] = [
		{ key: 'home', label: 'Início' },
		{ key: 'suggestions', label: 'Looks' },
		{ key: 'tryon', label: 'Provar' },
		{ key: 'wardrobe', label: 'Acervo' },
		{ key: 'history', label: 'Histórico' },
	];

	return (
		<View pointerEvents="box-none" style={styles.navWrap}>
			<View style={styles.nav}>
				{items.map((item) => {
					const selected = activeTab === item.key;
					return (
						<Pressable
							key={item.key}
							accessibilityRole="button"
							accessibilityLabel={item.label}
							accessibilityState={{ selected }}
							onPress={() => onChange(item.key)}
							style={({ pressed }) => [styles.navItem, selected && styles.navItemActive, pressed && styles.pressed]}>
							<Text style={[styles.navLabel, selected && styles.navLabelActive]} numberOfLines={1}>{item.label}</Text>
						</Pressable>
					);
				})}
			</View>
		</View>
	);
}

function UploadTile({
	index,
	label,
	emptyText,
	uri,
	onGallery,
	onCamera,
}: {
	index: string;
	label: string;
	emptyText: string;
	uri: string | null;
	onGallery: () => void;
	onCamera: () => void;
}) {
	return (
		<View style={styles.uploadColumn}>
			<Text style={styles.uploadLabel}><Text style={styles.uploadIndex}>{index}  </Text>{label}</Text>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`${uri ? 'Trocar' : 'Escolher'} ${label.toLowerCase()}`}
				onPress={onGallery}
				style={({ pressed }) => [styles.uploadTile, pressed && styles.pressed]}>
				{uri ? <Image source={{ uri }} style={styles.fill} resizeMode="cover" /> : (
					<View style={styles.uploadEmpty}>
						<Text style={styles.uploadEmptyPlus}>+</Text>
						<Text style={styles.uploadEmptyText}>{emptyText}</Text>
					</View>
				)}
			</Pressable>
			<View style={styles.uploadLinks}>
				<TextLink label={uri ? 'Trocar' : 'Galeria'} onPress={onGallery} />
				<Text style={styles.uploadDot}>·</Text>
				<TextLink label="Câmera" onPress={onCamera} />
			</View>
		</View>
	);
}

export default function VestAIApp() {
	const [session, setSession] = useState<Session | null>(null);
	const [sessionReady, setSessionReady] = useState(false);
	const [appReady, setAppReady] = useState(false);
	const [onboardingStep, setOnboardingStep] = useState<number | null>(0);
	const [activeTab, setActiveTab] = useState<Tab>('home');
	const [showAuth, setShowAuth] = useState(false);
	const [registering, setRegistering] = useState(false);
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [authBusy, setAuthBusy] = useState(false);
	const [authError, setAuthError] = useState<string | null>(null);
	const [authNotice, setAuthNotice] = useState<string | null>(null);
	const [selectedStyles, setSelectedStyles] = useState<string[]>(['Casual', 'Minimalista']);
	const [selectedColors, setSelectedColors] = useState<string[]>(['Preto', 'Bege']);
	const [brands, setBrands] = useState('');
	const [lookUploads, setLookUploads] = useState<Photo[]>([]);
	const [person, setPerson] = useState<Photo | null>(null);
	const [garmentAsset, setGarmentAsset] = useState<Photo | null>(null);
	const [garmentPreviewUri, setGarmentPreviewUri] = useState<string | null>(null);
	const [garmentName, setGarmentName] = useState('');
	const [garmentIsDemo, setGarmentIsDemo] = useState(false);
	const [garmentType, setGarmentType] = useState<GarmentType>('Camiseta');
	const [page, setPage] = useState<'tabs' | 'processing' | 'result'>('tabs');
	const [processingStage, setProcessingStage] = useState(0);
	const [result, setResult] = useState<string | null>(null);
	const [showAfter, setShowAfter] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [occasion, setOccasion] = useState('Hoje');
	const [suggestionSaved, setSuggestionSaved] = useState(false);
	const [wardrobeFilter, setWardrobeFilter] = useState('Todas');
	const [wardrobeItems, setWardrobeItems] = useState(INITIAL_WARDROBE);
	const [historyItems, setHistoryItems] = useState(INITIAL_HISTORY);
	const [feedback, setFeedback] = useState<'yes' | 'no' | null>(null);
	const [elapsedSeconds, setElapsedSeconds] = useState<number | null>(null);
	const abortController = useRef<AbortController | null>(null);
	const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		let mounted = true;
		AsyncStorage.getItem('vestai:onboarding-complete')
			.then((value) => {
				if (mounted && value === 'yes') setOnboardingStep(null);
			})
			.catch(() => undefined)
			.finally(() => {
				if (mounted) setAppReady(true);
			});
		return () => { mounted = false; };
	}, []);

	useEffect(() => {
		let mounted = true;
		const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, currentSession) => {
			if (!mounted) return;
			setSession(currentSession);
			if (currentSession) setShowAuth(false);
			setSessionReady(true);
		});
		supabase.auth.getSession().then(({ data }) => {
			if (!mounted) return;
			setSession(data.session);
			setSessionReady(true);
		}).catch(() => {
			if (mounted) setSessionReady(true);
		});
		return () => {
			mounted = false;
			subscription.unsubscribe();
		};
	}, []);

	useEffect(() => {
		if (page !== 'processing') return;
		const second = setTimeout(() => setProcessingStage(1), 1800);
		const third = setTimeout(() => setProcessingStage(2), 4300);
		return () => {
			clearTimeout(second);
			clearTimeout(third);
		};
	}, [page]);

	useEffect(() => () => {
		if (noticeTimer.current) clearTimeout(noticeTimer.current);
		abortController.current?.abort();
	}, []);

	function notify(message: string) {
		if (noticeTimer.current) clearTimeout(noticeTimer.current);
		setNotice(message);
		noticeTimer.current = setTimeout(() => setNotice(null), 2600);
	}

	function toggleStyle(name: string) {
		setSelectedStyles((current) => {
			if (current.includes(name)) return current.filter((item) => item !== name);
			if (current.length >= 3) {
				notify('Escolha até 3 estilos.');
				return current;
			}
			return [...current, name];
		});
	}

	function toggleColor(name: string) {
		setSelectedColors((current) => current.includes(name)
			? current.filter((item) => item !== name)
			: [...current, name]);
	}

	async function choosePhoto(target: PhotoTarget, camera = false) {
		try {
			if (camera) {
				const permission = await ImagePicker.requestCameraPermissionsAsync();
				if (!permission.granted) {
					Alert.alert('Câmera indisponível', 'Autorize o acesso à câmera nas configurações do aparelho.');
					return;
				}
			}
			const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85 };
			const picked = camera
				? await ImagePicker.launchCameraAsync(options)
				: await ImagePicker.launchImageLibraryAsync(options);
			if (picked.canceled || !picked.assets[0]) return;
			const asset = picked.assets[0];
			const mimeType = asset.mimeType ?? 'image/jpeg';
			if (asset.fileSize && asset.fileSize > 7 * 1024 * 1024) {
				setError('Cada foto deve ter no máximo 7 MB.');
				return;
			}
			if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
				setError('Selecione uma foto JPEG, PNG ou WebP. HEIC ainda não é aceito.');
				return;
			}
			setError(null);
			if (target === 'person') {
				setPerson(asset);
			} else if (target === 'garment') {
				setGarmentAsset(asset);
				setGarmentPreviewUri(asset.uri);
				setGarmentName(asset.fileName?.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ') ?? 'Peça enviada');
				setGarmentIsDemo(false);
				setResult(null);
			} else if (target === 'look') {
				setLookUploads((current) => [...current, asset].slice(0, 4));
			} else {
				const name = asset.fileName?.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ') ?? 'Peça nova';
				setWardrobeItems((current) => [{
					id: `wardrobe-${Date.now()}`,
					name,
					category: garmentType === 'Calça' ? 'Calças' : 'Tops',
					image: asset.uri,
					asset,
				}, ...current]);
				notify('Peça adicionada ao seu acervo.');
			}
		} catch {
			setError('Não foi possível abrir suas fotos. Tente novamente.');
		}
	}

	function finishOnboarding() {
		setOnboardingStep(null);
		setActiveTab('home');
		void AsyncStorage.setItem('vestai:onboarding-complete', 'yes').catch(() => undefined);
	}

	function openTryOn(item?: WardrobeItem) {
		setError(null);
		setResult(null);
		setFeedback(null);
		if (item) {
			setGarmentAsset(item.asset ?? null);
			setGarmentPreviewUri(item.image);
			setGarmentName(item.name);
			setGarmentIsDemo(!item.asset);
			setGarmentType(item.category === 'Calças' ? 'Calça' : item.name.toLowerCase().includes('moletom') ? 'Moletom' : item.name.toLowerCase().includes('jaqueta') ? 'Jaqueta' : 'Camiseta');
		}
		setActiveTab('tryon');
		setPage('tabs');
	}

	async function authenticate() {
		if (authBusy || !email.trim() || !password) return;
		setAuthBusy(true);
		setAuthError(null);
		setAuthNotice(null);
		try {
			const credentials = { email: email.trim(), password };
			const response = registering
				? await supabase.auth.signUp(credentials)
				: await supabase.auth.signInWithPassword(credentials);
			if (response.error) throw response.error;
			setPassword('');
			if (registering && !response.data.session) {
				setAuthNotice('Cadastro recebido. Confirme seu e-mail para entrar.');
				setRegistering(false);
			} else {
				setShowAuth(false);
			}
		} catch (cause) {
			setAuthError(cause instanceof Error ? cause.message : 'Não foi possível autenticar.');
		} finally {
			setAuthBusy(false);
		}
	}

	async function generate() {
		if (!session) {
			setShowAuth(true);
			return;
		}
		if (!person) {
			setError('Escolha uma foto sua antes de continuar.');
			return;
		}
		if (!garmentAsset) {
			setError(garmentIsDemo
				? 'Essa peça é uma referência demonstrativa. Envie uma foto dela para fazer a prova.'
				: 'Escolha uma foto da peça que deseja provar.');
			return;
		}
		const baseUrl = process.env.EXPO_PUBLIC_API_URL;
		if (!baseUrl) {
			setError('Configure EXPO_PUBLIC_API_URL para conectar o provador à API.');
			return;
		}

		setError(null);
		setResult(null);
		setPage('processing');
		setProcessingStage(0);
		const controller = new AbortController();
		abortController.current = controller;
		let timedOut = false;
		const timeout = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, REQUEST_TIMEOUT_MS);
		const startedAt = Date.now();
		try {
			const { data: { session: currentSession } } = await supabase.auth.getSession();
			if (!currentSession) throw new Error('Sessão expirada. Entre novamente.');
			const form = new FormData();
			for (const [field, asset] of [['person', person], ['garment', garmentAsset]] as const) {
				if (Platform.OS === 'web') {
					if (!asset.file) throw new Error('O navegador não disponibilizou o arquivo selecionado.');
					form.append(field, asset.file, asset.fileName ?? `${field}.jpg`);
				} else {
					form.append(field, {
						uri: asset.uri,
						name: asset.fileName ?? `${field}.jpg`,
						type: asset.mimeType ?? 'image/jpeg',
					} as unknown as Blob);
				}
			}
			form.append('garmentType', garmentType);
			const response = await fetch(`${baseUrl.replace(/\/$/, '')}/api/try-ons`, {
				method: 'POST',
				headers: { Authorization: `Bearer ${currentSession.access_token}` },
				body: form,
				signal: controller.signal,
			});
			if (!response.ok) {
				const body = await response.json().catch(() => null);
				throw new Error(body?.error ?? body?.detail ?? `A API retornou ${response.status}.`);
			}
			const body = await response.json();
			if (typeof body.image !== 'string' || !body.image.startsWith('data:image/')) {
				throw new Error('A API não devolveu uma imagem válida.');
			}
			const seconds = (Date.now() - startedAt) / 1000;
			console.log(`[VestAI] experimentação concluída em ${seconds.toFixed(1)} s`);
			setElapsedSeconds(seconds);
			setResult(body.image);
			setShowAfter(true);
			setFeedback(null);
			setPage('result');
			setHistoryItems((current) => [{
				id: `history-${Date.now()}`,
				name: garmentName || 'Peça provada',
				time: 'Agora',
				group: 'Hoje',
				image: body.image,
				favorite: false,
			}, ...current]);
		} catch (cause) {
			if (controller.signal.aborted && !timedOut) return;
			setPage('tabs');
			setActiveTab('tryon');
			setError(timedOut
				? 'A geração demorou demais. Tente novamente.'
				: cause instanceof Error ? cause.message : 'Falha ao enviar as fotos.');
		} finally {
			clearTimeout(timeout);
			if (abortController.current === controller) abortController.current = null;
		}
	}

	function cancelGeneration() {
		abortController.current?.abort();
		abortController.current = null;
		setPage('tabs');
		setActiveTab('tryon');
	}

	function saveResult() {
		if (!result || !garmentPreviewUri) return;
		setWardrobeItems((current) => [{
			id: `saved-${Date.now()}`,
			name: garmentName || 'Peça provada',
			category: garmentType === 'Calça' ? 'Calças' : 'Tops',
			image: garmentPreviewUri,
			asset: garmentAsset ?? undefined,
		}, ...current]);
		setPage('tabs');
		setActiveTab('wardrobe');
		notify('Peça salva no seu acervo.');
	}

	function downloadResult() {
		if (!result || Platform.OS !== 'web' || typeof document === 'undefined') return;
		const extension = result.slice('data:image/'.length, result.indexOf(';')) || 'png';
		const link = document.createElement('a');
		link.href = result;
		link.download = `vestai-${Date.now()}.${extension}`;
		document.body.appendChild(link);
		link.click();
		link.remove();
	}

	async function shareResult() {
		try {
			await Share.share({ message: 'Olha como ficou minha prova virtual no VestAI!' });
		} catch {
			notify('Não foi possível abrir o compartilhamento.');
		}
	}

	function toggleFavorite(id: string) {
		setHistoryItems((current) => current.map((item) => item.id === id ? { ...item, favorite: !item.favorite } : item));
	}

	function startSuggestion() {
		setSuggestionSaved(false);
		openTryOn({ id: 'suggested', name: 'Jaqueta bege', category: 'Tops', image: PHOTOS.jacket });
	}

	function openAccount() {
		setAuthError(null);
		setShowAuth(true);
	}

	function renderOnboarding() {
		const step = onboardingStep ?? 0;
		const title = ['Qual é o seu estilo?', 'O que combina com você', 'Sua foto base'][step];
		const subtitle = [
			'Escolha até três. A gente monta looks com isso.',
			'Cores, marcas e referências que você curte.',
			'Corpo inteiro, de frente e com boa luz.',
		][step];
		const lookImages = [PHOTOS.lookOne, PHOTOS.lookTwo, ...lookUploads.map((asset) => asset.uri)].slice(0, 4);

		return (
			<View style={styles.page}>
				<ScrollView contentContainerStyle={styles.onboardingContent} showsVerticalScrollIndicator={false}>
					<View style={styles.rowBetween}>
						<Wordmark />
						<Text style={styles.caption}>{step + 1} de 3</Text>
					</View>
					<View style={styles.progressTrack}>
						{[0, 1, 2].map((item) => <View key={item} style={[styles.progressSegment, item <= step && styles.progressActive]} />)}
					</View>
					<View style={styles.titleBlock}>
						<Text style={styles.display}>{title}</Text>
						<Text style={styles.lead}>{subtitle}</Text>
					</View>

					{step === 0 ? (
						<View style={styles.styleGrid}>
							{STYLE_CHOICES.map((choice) => {
								const selected = selectedStyles.includes(choice.name);
								return (
									<Pressable
										key={choice.name}
										accessibilityRole="button"
										accessibilityState={{ selected }}
										onPress={() => toggleStyle(choice.name)}
										style={({ pressed }) => [styles.styleOption, pressed && styles.pressed]}>
										<View style={[styles.styleImageFrame, selected && styles.styleImageSelected]}>
											<Image source={{ uri: choice.photo }} style={styles.fill} resizeMode="cover" />
											{selected ? <View style={styles.selectedMark}><AppIcon name="check" size={12} color={COLORS.surface} /></View> : null}
										</View>
										<Text style={[styles.styleName, selected && styles.styleNameSelected]}>{choice.name}</Text>
									</Pressable>
								);
							})}
						</View>
					) : null}

					{step === 1 ? (
						<View style={styles.sectionStack}>
							<View>
								<Text style={styles.label}>Cores que você mais usa</Text>
								<View style={styles.colorGrid}>
									{COLOR_CHOICES.map((choice) => {
										const selected = selectedColors.includes(choice.name);
										return (
											<Pressable key={choice.name} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => toggleColor(choice.name)} style={styles.colorChoice}>
												<View style={[styles.swatchRing, selected && styles.swatchRingSelected]}>
													<View style={[styles.swatch, { backgroundColor: choice.color }, choice.name === 'Branco' && styles.swatchWhite]} />
												</View>
												<Text style={[styles.colorName, selected && styles.colorNameSelected]}>{choice.name}</Text>
											</Pressable>
										);
									})}
								</View>
							</View>
							<View>
								<Text style={styles.label}>Marcas e inspirações</Text>
								<TextInput
									accessibilityLabel="Marcas e inspirações"
									placeholder="Ex.: Zara, Farm, Nike"
									placeholderTextColor={COLORS.muted}
									value={brands}
									onChangeText={setBrands}
									style={styles.input}
								/>
							</View>
							<View>
								<View style={styles.rowBetween}>
									<Text style={styles.label}>Looks que você ama</Text>
									<Text style={styles.caption}>Opcional</Text>
								</View>
								<View style={styles.lookUploadRow}>
									{lookImages.map((uri, index) => (
										<Image key={`${uri}-${index}`} source={{ uri }} style={styles.lookUploadImage} resizeMode="cover" />
									))}
									{lookImages.length < 4 ? (
										<Pressable accessibilityRole="button" accessibilityLabel="Enviar look" onPress={() => void choosePhoto('look')} style={({ pressed }) => [styles.lookAdd, pressed && styles.pressed]}>
											<Text style={styles.lookAddPlus}>+</Text>
										</Pressable>
									) : null}
								</View>
							</View>
						</View>
					) : null}

					{step === 2 ? (
						<View style={styles.sectionStack}>
							<Pressable accessibilityRole="button" accessibilityLabel="Escolher foto base" onPress={() => void choosePhoto('person')} style={styles.baseFrame}>
								{person ? <Image source={{ uri: person.uri }} style={styles.fill} resizeMode="cover" /> : (
									<View style={styles.baseEmpty}>
										<Text style={styles.baseEmptyTitle}>Sua foto aparece aqui</Text>
										<Text style={styles.baseEmptyText}>Toque para escolher da galeria</Text>
									</View>
								)}
								<ScanCorners inset={22} color={person ? COLORS.surface : COLORS.ink} />
							</Pressable>
							<View style={styles.rowCenter}>
								<TextLink label="Tirar foto" onPress={() => void choosePhoto('person', true)} />
								<Text style={styles.uploadDot}>·</Text>
								<TextLink label="Escolher da galeria" onPress={() => void choosePhoto('person')} />
							</View>
							<Text style={styles.footnote}>Só você vê. As fotos são usadas para gerar a prova e não ficam salvas pela aplicação.</Text>
						</View>
					) : null}
				</ScrollView>
				<View style={styles.onboardingFooter}>
					<Button label={step < 2 ? 'Continuar' : 'Começar a usar'} onPress={() => step < 2 ? setOnboardingStep(step + 1) : finishOnboarding()} />
					{step === 1 ? <View style={styles.rowCenter}><TextLink label="Pular por agora" muted onPress={() => setOnboardingStep(2)} /></View> : null}
				</View>
			</View>
		);
	}

	function renderHome() {
		const displayName = session?.user.email?.split('@')[0] ?? null;
		return (
			<ScrollView contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
				<View style={styles.rowBetween}>
					<Wordmark />
					<Pressable accessibilityRole="button" accessibilityLabel={session ? 'Minha conta' : 'Entrar'} onPress={openAccount} style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}>
						<Text style={styles.avatarText}>{displayName ? displayName.slice(0, 1).toUpperCase() : 'Entrar'}</Text>
					</Pressable>
				</View>

				<View style={styles.titleBlock}>
					<Text style={styles.caption}>{displayName ? `Olá, ${displayName}` : 'Olá'}</Text>
					<Text style={styles.displayLarge}>Vista antes{'\n'}<Text style={styles.displayMuted}>de comprar.</Text></Text>
				</View>

				<ImageBackground source={{ uri: PHOTOS.model }} imageStyle={styles.heroImage} style={styles.hero}>
					<View style={styles.heroShade} />
					<View style={styles.heroContent}>
						<Text style={styles.heroKicker}>Provador virtual</Text>
						<Text style={styles.heroTitle}>Uma peça, uma foto{'\n'}e você nela.</Text>
						<View style={styles.heroAction}>
							<Button label="Experimentar agora" variant="light" onPress={() => openTryOn()} />
						</View>
					</View>
				</ImageBackground>

				<View style={styles.section}>
					<View style={styles.rowBetween}>
						<Text style={styles.sectionTitle}>Look do dia</Text>
						<TextLink label="Ver todos" onPress={() => setActiveTab('suggestions')} />
					</View>
					<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.carousel}>
						{[
							{ name: 'Jaqueta bege', uri: PHOTOS.jacket },
							{ name: 'Camiseta branca', uri: PHOTOS.tee },
							{ name: 'Jeans reto', uri: PHOTOS.jeans },
							{ name: 'Tênis branco', uri: PHOTOS.shoes },
						].map((item) => (
							<Pressable key={item.name} accessibilityRole="button" onPress={() => setActiveTab('suggestions')} style={({ pressed }) => [styles.carouselItem, pressed && styles.pressed]}>
								<Image source={{ uri: item.uri }} style={styles.carouselImage} resizeMode="cover" />
								<Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
							</Pressable>
						))}
					</ScrollView>
				</View>

				<View style={styles.section}>
					<Text style={styles.sectionTitle}>Seu espaço</Text>
					<View>
						{[
							{ title: 'Acervo', detail: `${wardrobeItems.length} peças`, tab: 'wardrobe' as const },
							{ title: 'Histórico', detail: 'Suas provas', tab: 'history' as const },
							{ title: 'Looks sugeridos', detail: 'Para o seu estilo', tab: 'suggestions' as const },
						].map((item, index) => (
							<Pressable key={item.tab} accessibilityRole="button" onPress={() => setActiveTab(item.tab)} style={({ pressed }) => [styles.listRow, index > 0 && styles.listRowDivider, pressed && styles.pressed]}>
								<Text style={styles.listTitle}>{item.title}</Text>
								<Text style={styles.listDetail}>{item.detail}  →</Text>
							</Pressable>
						))}
					</View>
				</View>
			</ScrollView>
		);
	}

	function renderSuggestions() {
		const occasions = ['Hoje', 'Trabalho', 'Festa', 'Passeio'];
		return (
			<ScrollView contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
				<View style={styles.titleBlock}>
					<Text style={styles.caption}>Para você</Text>
					<Text style={styles.display}>Looks sugeridos</Text>
				</View>
				<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chipScroll}>
					{occasions.map((item) => <Chip key={item} label={item} selected={occasion === item} onPress={() => setOccasion(item)} />)}
				</ScrollView>
				<ImageBackground source={{ uri: occasion === 'Festa' ? PHOTOS.modelThree : occasion === 'Passeio' ? PHOTOS.lookTwo : PHOTOS.modelTwo }} imageStyle={styles.heroImage} style={styles.lookHero}>
					<View style={styles.heroShade} />
					<View style={styles.lookTag}><Text style={styles.lookTagText}>Look 01 · {occasion}</Text></View>
					<View style={styles.heroContent}>
						<Text style={styles.heroTitle}>Casual minimalista</Text>
						<Text style={styles.heroText}>Uma combinação leve para acompanhar o seu dia.</Text>
					</View>
				</ImageBackground>
				<View style={styles.section}>
					<Text style={styles.sectionTitle}>Peças do look</Text>
					<View style={styles.pieceRow}>
						{[
							{ name: 'Jaqueta', uri: PHOTOS.jacket },
							{ name: 'Calça', uri: PHOTOS.jeans },
							{ name: 'Tênis', uri: PHOTOS.shoes },
						].map((item) => (
							<View key={item.name} style={styles.piece}>
								<Image source={{ uri: item.uri }} style={styles.pieceImage} resizeMode="cover" />
								<Text style={styles.itemName}>{item.name}</Text>
							</View>
						))}
					</View>
					<Text style={styles.footnote}>Baseado em {selectedStyles[0] ?? 'Casual'} · {selectedColors.slice(0, 2).join(' e ') || 'tons neutros'}</Text>
				</View>
				<View style={styles.buttonRow}>
					<View style={styles.grow}><Button label="Provar em mim" onPress={startSuggestion} /></View>
					<Button
						label={suggestionSaved ? 'Salvo' : 'Salvar'}
						variant="outline"
						onPress={() => { setSuggestionSaved(!suggestionSaved); notify(suggestionSaved ? 'Look removido.' : 'Look salvo.'); }}
					/>
				</View>
			</ScrollView>
		);
	}

	function renderTryOn() {
		return (
			<ScrollView contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
				<View style={styles.rowBetween}>
					<Wordmark />
					{session
						? <View style={styles.status}><View style={styles.statusDot} /><Text style={styles.caption}>Conectado</Text></View>
						: <TextLink label="Entrar" onPress={() => setShowAuth(true)} />}
				</View>
				<View style={styles.titleBlock}>
					<Text style={styles.display}>Provador</Text>
					<Text style={styles.lead}>Escolha a peça e uma foto sua.</Text>
				</View>
				<View style={styles.uploadRow}>
					<UploadTile index="01" label="Peça" emptyText="Foto da peça" uri={garmentPreviewUri} onGallery={() => void choosePhoto('garment')} onCamera={() => void choosePhoto('garment', true)} />
					<UploadTile index="02" label="Você" emptyText="Sua foto" uri={person?.uri ?? null} onGallery={() => void choosePhoto('person')} onCamera={() => void choosePhoto('person', true)} />
				</View>
				<View style={styles.section}>
					<Text style={styles.label}>Tipo de peça</Text>
					<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chipScroll}>
						{(['Camiseta', 'Calça', 'Moletom', 'Jaqueta'] as GarmentType[]).map((item) => <Chip key={item} label={item} selected={garmentType === item} onPress={() => setGarmentType(item)} />)}
					</ScrollView>
				</View>
				<Text style={styles.footnote}>Fotos de frente, com boa luz e a peça esticada dão resultados melhores.</Text>
				{garmentIsDemo && garmentPreviewUri ? <Text style={styles.footnote}>Essa imagem é só uma referência. Para gerar, envie a foto real da peça.</Text> : null}
				{error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
				<View style={styles.stack}>
					<Button label={session ? 'Ver em mim' : 'Entrar e ver em mim'} onPress={() => void generate()} disabled={page === 'processing'} />
					<Text style={[styles.footnote, styles.center]}>Suas fotos são usadas só para gerar o resultado e não ficam salvas.</Text>
				</View>
			</ScrollView>
		);
	}

	function renderProcessing() {
		const stages = ['Lendo a peça', 'Ajustando ao seu corpo', 'Acertando luz e sombras'];
		return (
			<View style={styles.processingPage}>
				<View style={styles.rowBetween}>
					<Wordmark />
					<TextLink label="Cancelar" muted onPress={cancelGeneration} />
				</View>
				<View style={styles.processingCenter}>
					<View style={styles.processingFrame}>
						{person ? <Image source={{ uri: person.uri }} style={[styles.fill, styles.processingPhoto]} resizeMode="cover" /> : null}
						<ScanCorners inset={14} color={person ? COLORS.surface : COLORS.ink} />
					</View>
					<View style={styles.titleBlockCenter}>
						<Text style={[styles.display, styles.center]}>Vestindo a peça{'\n'}em você</Text>
						<Text style={[styles.lead, styles.center]}>Pode levar até cerca de um minuto.</Text>
					</View>
					<View style={styles.steps}>
						{stages.map((stage, index) => {
							const complete = index < processingStage;
							const current = index === processingStage;
							return (
								<View key={stage} style={styles.stepRow}>
									<View style={styles.stepIndicator}>
										{current ? <ActivityIndicator size="small" color={COLORS.ink} /> : <View style={[styles.stepDot, complete && styles.stepDotDone]} />}
									</View>
									<Text style={[styles.stepText, (current || complete) && styles.stepTextActive]}>{stage}</Text>
								</View>
							);
						})}
					</View>
				</View>
			</View>
		);
	}

	function renderResult() {
		const imageUri = showAfter ? result : person?.uri;
		return (
			<ScrollView contentContainerStyle={styles.resultContent} showsVerticalScrollIndicator={false}>
				<View style={styles.rowBetween}>
					<IconButton name="back" label="Voltar ao provador" onPress={() => { setPage('tabs'); setActiveTab('tryon'); }} />
					<Wordmark />
					<IconButton name="share" label="Compartilhar resultado" onPress={() => void shareResult()} />
				</View>
				<View style={styles.rowBetweenEnd}>
					<View style={styles.titleBlock}>
						<Text style={styles.caption}>Sua prova virtual</Text>
						<Text style={styles.display}>Ficou assim.</Text>
					</View>
					{elapsedSeconds !== null ? <Text style={styles.caption}>{elapsedSeconds.toFixed(1).replace('.', ',')} s</Text> : null}
				</View>
				<View style={styles.segmented}>
					{([['Depois', true], ['Antes', false]] as const).map(([label, value]) => (
						<Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: showAfter === value }} onPress={() => setShowAfter(value)} style={[styles.segment, showAfter === value && styles.segmentActive]}>
							<Text style={[styles.segmentText, showAfter === value && styles.segmentTextActive]}>{label}</Text>
						</Pressable>
					))}
				</View>
				{imageUri ? <Image source={{ uri: imageUri }} style={styles.resultImage} resizeMode="cover" /> : <View style={[styles.resultImage, styles.resultMissing]}><Text style={styles.footnote}>A imagem do resultado não está disponível.</Text></View>}
				<View style={styles.stack}>
					<Button label="Salvar no acervo" onPress={saveResult} />
					{Platform.OS === 'web' ? <Button label="Baixar imagem" variant="outline" onPress={downloadResult} /> : null}
					<View style={styles.rowCenter}><TextLink label="Refazer" muted onPress={() => { setPage('tabs'); setActiveTab('tryon'); setError(null); }} /></View>
				</View>
				<View style={[styles.rowBetween, styles.feedback]}>
					<Text style={styles.listTitle}>Ficou bom?</Text>
					<View style={styles.chipRow}>
						<Chip label="Sim" selected={feedback === 'yes'} onPress={() => { setFeedback('yes'); notify('Valeu pelo feedback!'); }} />
						<Chip label="Não" selected={feedback === 'no'} onPress={() => { setFeedback('no'); notify('Vamos usar isso para melhorar.'); }} />
					</View>
				</View>
			</ScrollView>
		);
	}

	function renderWardrobe() {
		const filters = ['Todas', 'Tops', 'Calças', 'Calçados'];
		const filteredItems = wardrobeFilter === 'Todas' ? wardrobeItems : wardrobeItems.filter((item) => item.category === wardrobeFilter);
		return (
			<ScrollView contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
				<View style={styles.rowBetweenEnd}>
					<View style={styles.titleBlock}>
						<Text style={styles.caption}>{wardrobeItems.length} peças</Text>
						<Text style={styles.display}>Acervo</Text>
					</View>
					<TextLink label="+ Adicionar" onPress={() => void choosePhoto('wardrobe')} />
				</View>
				<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chipScroll}>
					{filters.map((filter) => <Chip key={filter} label={filter} selected={wardrobeFilter === filter} onPress={() => setWardrobeFilter(filter)} />)}
				</ScrollView>
				<View style={styles.grid}>
					{filteredItems.map((item) => (
						<Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Provar ${item.name}`} onPress={() => openTryOn(item)} style={({ pressed }) => [styles.gridItem, pressed && styles.pressed]}>
							<Image source={{ uri: item.image }} style={styles.gridImage} resizeMode="cover" />
							<Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
							<Text style={styles.itemMeta}>{item.category}</Text>
						</Pressable>
					))}
				</View>
			</ScrollView>
		);
	}

	function renderHistory() {
		return (
			<ScrollView contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
				<View style={styles.titleBlock}>
					<Text style={styles.caption}>Suas provas</Text>
					<Text style={styles.display}>Histórico</Text>
				</View>
				{(['Hoje', 'Ontem'] as const).map((group) => {
					const items = historyItems.filter((item) => item.group === group);
					if (!items.length) return null;
					return (
						<View key={group} style={styles.section}>
							<View style={styles.rowBetween}>
								<Text style={styles.sectionTitle}>{group}</Text>
								<Text style={styles.caption}>{items.length} {items.length === 1 ? 'prova' : 'provas'}</Text>
							</View>
							<View>
								{items.map((item, index) => (
									<View key={item.id} style={[styles.historyRow, index > 0 && styles.listRowDivider]}>
										<Pressable accessibilityRole="button" onPress={() => openTryOn({ id: item.id, name: item.name, category: 'Tops', image: item.image })} style={({ pressed }) => [styles.historyMain, pressed && styles.pressed]}>
											<Image source={{ uri: item.image }} style={styles.historyImage} resizeMode="cover" />
											<View style={styles.grow}>
												<Text style={styles.listTitle} numberOfLines={1}>{item.name}</Text>
												<Text style={styles.itemMeta}>{item.time}</Text>
											</View>
										</Pressable>
										<Pressable accessibilityRole="button" accessibilityLabel={item.favorite ? 'Remover favorito' : 'Favoritar'} hitSlop={10} onPress={() => toggleFavorite(item.id)}>
											<AppIcon name={item.favorite ? 'heartFill' : 'heart'} size={18} color={item.favorite ? COLORS.ink : COLORS.muted} />
										</Pressable>
									</View>
								))}
							</View>
						</View>
					);
				})}
			</ScrollView>
		);
	}

	function renderAuth() {
		if (session) {
			return (
				<View style={styles.authPage}>
					<View style={styles.rowBetween}><IconButton name="close" label="Fechar" onPress={() => setShowAuth(false)} /><Wordmark /><View style={styles.iconSpacer} /></View>
					<View style={styles.authContent}>
						<View style={styles.authAvatar}><Text style={styles.authAvatarText}>{session.user.email?.slice(0, 1).toUpperCase()}</Text></View>
						<View style={styles.titleBlock}>
							<Text style={styles.display}>Sua conta</Text>
							<Text style={styles.lead}>{session.user.email}</Text>
						</View>
						<View style={styles.stack}>
							<Button label="Voltar ao app" onPress={() => setShowAuth(false)} />
							<Button label="Sair da conta" variant="outline" onPress={() => { void supabase.auth.signOut(); setShowAuth(false); }} />
						</View>
					</View>
				</View>
			);
		}
		return (
			<KeyboardAvoidingView style={styles.authPage} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
				<View style={styles.rowBetween}><IconButton name="close" label="Fechar" onPress={() => setShowAuth(false)} /><Wordmark /><View style={styles.iconSpacer} /></View>
				<ScrollView contentContainerStyle={styles.authContent} keyboardShouldPersistTaps="handled">
					<View style={styles.titleBlock}>
						<Text style={styles.displayLarge}>{registering ? 'Crie sua\n' : 'Entre na\n'}<Text style={styles.displayMuted}>{registering ? 'conta.' : 'sua conta.'}</Text></Text>
						<Text style={styles.lead}>Entre para gerar suas provas virtuais.</Text>
					</View>
					<View style={styles.stack}>
						<TextInput accessibilityLabel="E-mail" placeholder="E-mail" placeholderTextColor={COLORS.muted} autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} style={styles.input} />
						<TextInput accessibilityLabel="Senha" placeholder="Senha" placeholderTextColor={COLORS.muted} secureTextEntry autoComplete={registering ? 'new-password' : 'current-password'} value={password} onChangeText={setPassword} style={styles.input} />
					</View>
					{authError ? <Text accessibilityRole="alert" style={styles.errorText}>{authError}</Text> : null}
					{authNotice ? <Text style={styles.footnote}>{authNotice}</Text> : null}
					<Button label={authBusy ? 'Aguarde…' : registering ? 'Criar conta' : 'Entrar'} onPress={() => void authenticate()} disabled={authBusy || !email.trim() || !password} />
					<Pressable accessibilityRole="button" onPress={() => { setRegistering(!registering); setAuthError(null); setAuthNotice(null); }} style={styles.rowCenter}>
						<Text style={styles.footnote}>{registering ? 'Já tem uma conta? ' : 'Ainda não tem conta? '}<Text style={styles.textLink}>{registering ? 'Entrar' : 'Criar conta'}</Text></Text>
					</Pressable>
				</ScrollView>
			</KeyboardAvoidingView>
		);
	}

	function renderActiveTab() {
		switch (activeTab) {
			case 'home': return renderHome();
			case 'suggestions': return renderSuggestions();
			case 'tryon': return renderTryOn();
			case 'wardrobe': return renderWardrobe();
			case 'history': return renderHistory();
		}
	}

	const showNavigation = appReady && sessionReady && onboardingStep === null && !showAuth && page === 'tabs';

	return (
		<SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
			<StatusBar barStyle="dark-content" />
			<View style={styles.appShell}>
				<View style={styles.page}>
					{!appReady || !sessionReady ? <View style={styles.loadingPage}><Wordmark /><ActivityIndicator color={COLORS.ink} /></View>
						: onboardingStep !== null ? renderOnboarding()
							: showAuth ? renderAuth()
								: page === 'processing' ? renderProcessing()
									: page === 'result' ? renderResult()
										: renderActiveTab()}
				</View>
				{showNavigation ? <FloatingNavigation activeTab={activeTab} onChange={(tab) => { setError(null); setActiveTab(tab); }} /> : null}
				{notice && !showAuth ? <View pointerEvents="none" style={[styles.toast, showNavigation && styles.toastAboveNav]}><Text style={styles.toastText}>{notice}</Text></View> : null}
			</View>
		</SafeAreaView>
	);
}

const RADIUS = { image: 28, tile: 22, small: 16, pill: 999 };
const SHADOW = '0px 12px 32px rgba(14, 14, 14, 0.16)';

const styles = StyleSheet.create({
	safe: { flex: 1, backgroundColor: COLORS.background },
	appShell: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: COLORS.background },
	page: { flex: 1, minHeight: 0 },
	pageContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 124, gap: 28 },
	resultContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40, gap: 22 },
	onboardingContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24, gap: 22 },
	fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
	pressed: { opacity: 0.6 },
	grow: { flex: 1 },
	center: { textAlign: 'center' },
	stack: { gap: 12 },
	section: { gap: 14 },
	sectionStack: { gap: 26 },
	rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
	rowBetweenEnd: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
	rowCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },

	wordmark: { ...font('800'), color: COLORS.ink, fontSize: 21, letterSpacing: -0.8 },
	wordmarkLight: { color: COLORS.surface },
	wordmarkAccent: { color: COLORS.muted },
	wordmarkAccentLight: { color: 'rgba(255,255,255,0.6)' },

	titleBlock: { gap: 6, flexShrink: 1 },
	titleBlockCenter: { gap: 8, alignItems: 'center' },
	displayLarge: { ...font('700'), color: COLORS.ink, fontSize: 40, lineHeight: 44, letterSpacing: -1.4 },
	display: { ...font('700'), color: COLORS.ink, fontSize: 32, lineHeight: 37, letterSpacing: -1 },
	displayMuted: { color: COLORS.muted },
	lead: { ...font('400'), color: COLORS.muted, fontSize: 15, lineHeight: 22 },
	sectionTitle: { ...font('600'), color: COLORS.ink, fontSize: 19, letterSpacing: -0.4 },
	label: { ...font('600'), color: COLORS.ink, fontSize: 14, marginBottom: 12 },
	caption: { ...font('500'), color: COLORS.muted, fontSize: 13 },
	footnote: { ...font('400'), color: COLORS.muted, fontSize: 13, lineHeight: 19 },
	errorText: { ...font('500'), color: COLORS.danger, fontSize: 13, lineHeight: 19 },
	textLink: { ...font('600'), color: COLORS.ink, fontSize: 14 },
	textLinkMuted: { color: COLORS.muted },
	itemName: { ...font('600'), color: COLORS.ink, fontSize: 14, marginTop: 10 },
	itemMeta: { ...font('400'), color: COLORS.muted, fontSize: 13, marginTop: 2 },

	button: { minHeight: 56, borderRadius: RADIUS.pill, backgroundColor: COLORS.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26 },
	buttonLight: { backgroundColor: COLORS.surface },
	buttonOutline: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: COLORS.ink },
	buttonDisabled: { opacity: 0.35 },
	buttonText: { ...font('600'), color: COLORS.surface, fontSize: 16, letterSpacing: -0.2 },
	buttonTextDark: { color: COLORS.ink },
	buttonRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
	iconButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
	iconSpacer: { width: 44 },

	chipRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
	chip: { paddingHorizontal: 18, height: 40, borderRadius: RADIUS.pill, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
	chipActive: { backgroundColor: COLORS.ink },
	chipText: { ...font('500'), color: COLORS.ink, fontSize: 14 },
	chipTextActive: { color: COLORS.surface },

	input: { ...font('400'), minHeight: 56, borderRadius: RADIUS.small, backgroundColor: COLORS.surface, paddingHorizontal: 18, color: COLORS.ink, fontSize: 16 },

	corner: { position: 'absolute', width: 30, height: 30 },

	progressTrack: { flexDirection: 'row', gap: 6 },
	progressSegment: { height: 3, flex: 1, backgroundColor: COLORS.line, borderRadius: 2 },
	progressActive: { backgroundColor: COLORS.ink },
	styleGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 18 },
	styleOption: { width: '48%' },
	styleImageFrame: { aspectRatio: 0.82, borderRadius: RADIUS.tile, overflow: 'hidden', backgroundColor: COLORS.soft, borderWidth: 2, borderColor: 'transparent' },
	styleImageSelected: { borderColor: COLORS.ink },
	selectedMark: { position: 'absolute', top: 10, right: 10, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.ink },
	styleName: { ...font('500'), color: COLORS.muted, fontSize: 14, marginTop: 9 },
	styleNameSelected: { ...font('600'), color: COLORS.ink },
	colorGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
	colorChoice: { width: '25%', alignItems: 'center', gap: 7 },
	swatchRing: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
	swatchRingSelected: { borderColor: COLORS.ink },
	swatch: { width: 36, height: 36, borderRadius: 18 },
	swatchWhite: { borderWidth: 1, borderColor: COLORS.line },
	colorName: { ...font('400'), color: COLORS.muted, fontSize: 12 },
	colorNameSelected: { ...font('600'), color: COLORS.ink },
	lookUploadRow: { flexDirection: 'row', gap: 8 },
	lookUploadImage: { flex: 1, aspectRatio: 0.78, borderRadius: RADIUS.small, backgroundColor: COLORS.soft },
	lookAdd: { flex: 1, aspectRatio: 0.78, borderRadius: RADIUS.small, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#BDBDB7', alignItems: 'center', justifyContent: 'center' },
	lookAddPlus: { ...font('400'), color: COLORS.ink, fontSize: 26 },
	baseFrame: { aspectRatio: 0.8, maxHeight: 460, borderRadius: RADIUS.image, backgroundColor: COLORS.soft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
	baseEmpty: { alignItems: 'center', gap: 6, paddingHorizontal: 30 },
	baseEmptyTitle: { ...font('600'), color: COLORS.ink, fontSize: 16 },
	baseEmptyText: { ...font('400'), color: COLORS.muted, fontSize: 13 },
	onboardingFooter: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 14 },

	avatar: { minWidth: 44, height: 44, borderRadius: 22, paddingHorizontal: 14, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
	avatarText: { ...font('600'), color: COLORS.ink, fontSize: 14 },
	hero: { height: 460, justifyContent: 'flex-end', overflow: 'hidden', borderRadius: RADIUS.image },
	heroImage: { borderRadius: RADIUS.image },
	heroShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8, 8, 8, 0.28)' },
	heroContent: { padding: 22, gap: 8 },
	heroKicker: { ...font('500'), color: 'rgba(255,255,255,0.75)', fontSize: 13 },
	heroTitle: { ...font('700'), color: COLORS.surface, fontSize: 30, lineHeight: 34, letterSpacing: -0.9 },
	heroText: { ...font('400'), color: 'rgba(255,255,255,0.85)', fontSize: 14, lineHeight: 20 },
	heroAction: { marginTop: 12 },
	carousel: { gap: 12, paddingHorizontal: 20 },
	bleed: { marginHorizontal: -20, flexGrow: 0 },
	chipScroll: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 20 },
	carouselItem: { width: 148 },
	carouselImage: { width: 148, height: 190, borderRadius: RADIUS.tile, backgroundColor: COLORS.soft },
	listRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 18 },
	listRowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#CFCFC9' },
	listTitle: { ...font('600'), color: COLORS.ink, fontSize: 16, letterSpacing: -0.2 },
	listDetail: { ...font('400'), color: COLORS.muted, fontSize: 14 },

	lookHero: { height: 500, overflow: 'hidden', borderRadius: RADIUS.image, justifyContent: 'space-between' },
	lookTag: { alignSelf: 'flex-start', margin: 16, backgroundColor: COLORS.surface, borderRadius: RADIUS.pill, paddingHorizontal: 14, paddingVertical: 8 },
	lookTagText: { ...font('600'), color: COLORS.ink, fontSize: 12 },
	pieceRow: { flexDirection: 'row', gap: 10 },
	piece: { flex: 1 },
	pieceImage: { width: '100%', aspectRatio: 1, borderRadius: RADIUS.small, backgroundColor: COLORS.soft },

	status: { flexDirection: 'row', alignItems: 'center', gap: 7 },
	statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.online },
	uploadRow: { flexDirection: 'row', gap: 12 },
	uploadColumn: { flex: 1, gap: 10 },
	uploadLabel: { ...font('600'), color: COLORS.ink, fontSize: 14 },
	uploadIndex: { color: COLORS.muted },
	uploadTile: { aspectRatio: 0.75, borderRadius: RADIUS.tile, backgroundColor: COLORS.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
	uploadEmpty: { alignItems: 'center', gap: 4 },
	uploadEmptyPlus: { ...font('400'), color: COLORS.ink, fontSize: 30, lineHeight: 34 },
	uploadEmptyText: { ...font('500'), color: COLORS.muted, fontSize: 13 },
	uploadLinks: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
	uploadDot: { ...font('400'), color: COLORS.muted, fontSize: 14 },

	processingPage: { flex: 1, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24 },
	processingCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 28 },
	processingFrame: { width: 230, height: 300, borderRadius: RADIUS.image, backgroundColor: COLORS.soft, overflow: 'hidden' },
	processingPhoto: { opacity: 0.85 },
	steps: { gap: 14, alignSelf: 'center' },
	stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
	stepIndicator: { width: 20, alignItems: 'center' },
	stepDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.line },
	stepDotDone: { backgroundColor: COLORS.ink },
	stepText: { ...font('500'), color: COLORS.muted, fontSize: 15 },
	stepTextActive: { color: COLORS.ink },

	segmented: { flexDirection: 'row', backgroundColor: COLORS.soft, borderRadius: RADIUS.pill, padding: 4 },
	segment: { flex: 1, height: 40, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
	segmentActive: { backgroundColor: COLORS.surface },
	segmentText: { ...font('500'), color: COLORS.muted, fontSize: 14 },
	segmentTextActive: { ...font('600'), color: COLORS.ink },
	resultImage: { width: '100%', aspectRatio: 0.78, borderRadius: RADIUS.image, backgroundColor: COLORS.soft },
	resultMissing: { alignItems: 'center', justifyContent: 'center' },
	feedback: { paddingTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#CFCFC9' },

	grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 22 },
	gridItem: { width: '48%' },
	gridImage: { width: '100%', aspectRatio: 0.78, borderRadius: RADIUS.tile, backgroundColor: COLORS.soft },

	historyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
	historyMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
	historyImage: { width: 58, height: 72, borderRadius: 14, backgroundColor: COLORS.soft },

	authPage: { flex: 1, paddingHorizontal: 20, paddingTop: 14 },
	authContent: { paddingTop: 36, paddingBottom: 32, gap: 22 },
	authAvatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: COLORS.ink, alignItems: 'center', justifyContent: 'center' },
	authAvatarText: { ...font('700'), color: COLORS.surface, fontSize: 28 },

	navWrap: { position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' },
	nav: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.ink, borderRadius: RADIUS.pill, padding: 5, gap: 2, boxShadow: SHADOW },
	navItem: { height: 44, paddingHorizontal: 13, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
	navItemActive: { backgroundColor: COLORS.surface },
	navLabel: { ...font('500'), color: 'rgba(255,255,255,0.62)', fontSize: 13 },
	navLabelActive: { ...font('600'), color: COLORS.ink },

	toast: { position: 'absolute', bottom: 24, alignSelf: 'center', maxWidth: '88%', backgroundColor: COLORS.surface, borderRadius: RADIUS.pill, paddingHorizontal: 18, paddingVertical: 12, boxShadow: SHADOW },
	toastAboveNav: { bottom: 82 },
	toastText: { ...font('500'), color: COLORS.ink, fontSize: 14, textAlign: 'center' },
	loadingPage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
});
