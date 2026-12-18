import { useCallback, useEffect, useRef, useState } from "react";
import { Accessibility, Compass, Ear, Volume2 } from "lucide-react";
import {
  COUNTRIES,
  INITIAL_GREETING_RU,
  INITIAL_GREETING_UZ,
  type CountryItem,
  type DestinationItem,
  type Language,
  type VoiceOption,
} from "./data/destinations";
import {
  GuideStage,
  type ConversationEntry,
  type StructuredGuideResponse,
} from "./components/GuideStage";

export default function App() {
  const [language, setLanguage] = useState<Language>("uz");
  const [largeText, setLargeText] = useState<boolean>(false);
  const [voice, setVoice] = useState<VoiceOption>("Kore");
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);

  const [selectedCountry, setSelectedCountry] = useState<CountryItem>(COUNTRIES[0]);
  const [selectedDestination, setSelectedDestination] = useState<DestinationItem | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const [entries, setEntries] = useState<ConversationEntry[]>([
    {
      id: "greeting-initial",
      role: "guide",
      text: INITIAL_GREETING_UZ,
      placeLabel: "SAYOHAT AI",
    },
  ]);

  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [guideError, setGuideError] = useState<string | null>(null);

  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [hasAudio, setHasAudio] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const latestGuideTextRef = useRef<string>(INITIAL_GREETING_UZ);

  const isRu = language === "ru";

  const stopCurrentAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const playBase64Wav = useCallback(
    async (base64Data: string) => {
      stopCurrentAudio();
      const byteString = atob(base64Data);
      const bytes = new Uint8Array(byteString.length);
      for (let i = 0; i < byteString.length; i += 1) {
        bytes[i] = byteString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "audio/wav" });
      const url = URL.createObjectURL(blob);
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
      audioUrlRef.current = url;

      const audio = new Audio(url);
      audio.playbackRate = playbackRate;
      audioRef.current = audio;
      setHasAudio(true);

      audio.onended = () => setIsPlaying(false);
      audio.onerror = () => {
        setIsPlaying(false);
        setAudioError(
          isRu ? "Ошибка воспроизведения аудио." : "Ovozli faylni ijro etishda xatolik yuz berdi."
        );
      };

      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    [isRu, playbackRate, stopCurrentAudio]
  );

  const synthesizeAndPlay = useCallback(
    async (text: string, targetLang: Language, targetVoice: VoiceOption) => {
      const clean = text.trim();
      if (!clean) return;

      latestGuideTextRef.current = clean;
      setAudioError(null);

      const cacheKey = `${targetLang}:${targetVoice}:${clean}`;
      const cached = audioCacheRef.current.get(cacheKey);
      if (cached) {
        await playBase64Wav(cached);
        return;
      }

      setIsLoadingAudio(true);
      try {
        const res = await fetch("/api/guide/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: clean,
            language: targetLang,
            voice: targetVoice,
          }),
        });
        const data = (await res.json()) as { audioBase64?: string; error?: string };
        if (!res.ok || !data.audioBase64) {
          throw new Error(
            data.error ||
              (targetLang === "ru"
                ? "Не удалось озвучить текст."
                : "Matnni ovozga aylantirib bo‘lmadi.")
          );
        }
        audioCacheRef.current.set(cacheKey, data.audioBase64);
        await playBase64Wav(data.audioBase64);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Ovoz xatosi";
        setAudioError(msg);
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [playBase64Wav]
  );

  const askGuide = useCallback(
    async (
      promptText: string,
      opts?: {
        countryOverride?: CountryItem;
        destinationOverride?: DestinationItem | null;
        displayUserMessage?: string;
        placeLabel?: string;
        targetLang?: Language;
        scrollToStage?: boolean;
      }
    ) => {
      const activeLang = opts?.targetLang ?? language;
      const activeCountry = opts?.countryOverride ?? selectedCountry;
      const activeDestination =
        opts?.destinationOverride !== undefined ? opts.destinationOverride : selectedDestination;

      if (opts?.scrollToStage) {
        document.getElementById("suhbat")?.scrollIntoView({ behavior: "smooth" });
      }

      stopCurrentAudio();
      setGuideError(null);
      setIsThinking(true);

      const userVisibleText = opts?.displayUserMessage ?? promptText;
      const userEntry: ConversationEntry = {
        id: `user-${Date.now()}`,
        role: "user",
        text: userVisibleText,
        placeLabel:
          opts?.placeLabel ||
          (activeLang === "ru" ? activeCountry.nameRu : activeCountry.nameUz),
      };

      const historySnapshot = entries.map((item) => ({
        role: item.role,
        text: item.text,
      }));

      setEntries((prev) => [...prev.slice(-7), userEntry]);

      try {
        const res = await fetch("/api/guide/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: promptText,
            language: activeLang,
            country: activeLang === "ru" ? activeCountry.nameRu : activeCountry.nameUz,
            destination: activeDestination
              ? activeLang === "ru"
                ? activeDestination.nameRu
                : activeDestination.nameUz
              : undefined,
            history: historySnapshot,
          }),
        });

        const data = (await res.json()) as {
          text?: string;
          structured?: StructuredGuideResponse;
          error?: string;
        };
        if (!res.ok || !data.text) {
          throw new Error(
            data.error ||
              (activeLang === "ru"
                ? "Не удалось получить ответ от гида."
                : "Virtual giddan javob olib bo‘lmadi.")
          );
        }

        const guideText = data.text;
        latestGuideTextRef.current = guideText;

        let syncedCountry = activeCountry;
        let syncedDestination = activeDestination;

        if (data.structured?.matchedCountryId) {
          const foundCountry = COUNTRIES.find((c) => c.id === data.structured?.matchedCountryId);
          if (foundCountry) {
            syncedCountry = foundCountry;
            setSelectedCountry(foundCountry);
          }
        }

        if (data.structured?.matchedDestinationId) {
          const foundDest = syncedCountry.destinations.find(
            (d) => d.id === data.structured?.matchedDestinationId
          );
          if (foundDest) {
            syncedDestination = foundDest;
            setSelectedDestination(foundDest);
          }
        } else if (data.structured?.matchedCountryId && !opts?.destinationOverride) {
          syncedDestination = null;
          setSelectedDestination(null);
        }

        const guideEntry: ConversationEntry = {
          id: `guide-${Date.now()}`,
          role: "guide",
          text: guideText,
          structured: data.structured,
          placeLabel:
            opts?.placeLabel ||
            (syncedDestination
              ? activeLang === "ru"
                ? syncedDestination.nameRu
                : syncedDestination.nameUz
              : activeLang === "ru"
                ? syncedCountry.nameRu
                : syncedCountry.nameUz),
        };

        setEntries((prev) => [...prev, guideEntry]);

        if (autoSpeak) {
          await synthesizeAndPlay(guideText, activeLang, voice);
        } else {
          setHasAudio(false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Xatolik yuz berdi";
        setGuideError(msg);
      } finally {
        setIsThinking(false);
      }
    },
    [
      autoSpeak,
      entries,
      language,
      selectedCountry,
      selectedDestination,
      stopCurrentAudio,
      synthesizeAndPlay,
      voice,
    ]
  );

  function handleLanguageSwitch(nextLang: Language) {
    if (nextLang === language) return;
    stopCurrentAudio();
    setHasAudio(false);
    setAudioError(null);
    setGuideError(null);
    setLanguage(nextLang);

    const greeting = nextLang === "ru" ? INITIAL_GREETING_RU : INITIAL_GREETING_UZ;
    latestGuideTextRef.current = greeting;
    setEntries([
      {
        id: `greeting-${Date.now()}`,
        role: "guide",
        text: greeting,
        placeLabel: "SAYOHAT AI",
      },
    ]);
  }

  function handleSelectCountry(country: CountryItem, triggerGuide = true) {
    setSelectedCountry(country);
    setSelectedDestination(null);
    if (!triggerGuide) return;

    const prompt = isRu
      ? `Я выбрал страну ${country.nameRu}. Расскажи о пяти самых известных местах этой страны.`
      : `Men ${country.nameUz} davlatini tanladim. U yerdagi eng mashhur beshta sayohat joyini sanab o‘ting.`;

    void askGuide(prompt, {
      countryOverride: country,
      destinationOverride: null,
      displayUserMessage: isRu
        ? `Расскажите о стране ${country.nameRu}`
        : `${country.nameUz} bo‘ylab beshta mashhur joy`,
      placeLabel: isRu ? country.nameRu : country.nameUz,
      scrollToStage: true,
    });
  }

  function handleSelectDestination(dest: DestinationItem) {
    setSelectedDestination(dest);
    const placeName = isRu ? dest.nameRu : dest.nameUz;
    const countryName = isRu ? selectedCountry.nameRu : selectedCountry.nameUz;

    const prompt = isRu
      ? `Расскажи мне о месте ${placeName} в стране ${countryName}: краткую историю, живую сенсорную картину с цветами, температурой воздуха, звуками и ароматами, а также информацию о физической доступности для колясок, скамеек и лифтов.`
      : `Menga ${countryName}dagi ${placeName} haqida hikoya qilib bering: qisqa tarixi, ranglar, havo harorati, shamol va suv ovozlari hamda hidlarni tasvirlab bering, shuningdek aravacha, o‘rindiqlar va pandus yoki lift qulayliklarini aytib o‘ting.`;

    void askGuide(prompt, {
      countryOverride: selectedCountry,
      destinationOverride: dest,
      displayUserMessage: placeName,
      placeLabel: placeName,
      scrollToStage: true,
    });
  }

  function handleStartJourney() {
    const greeting = isRu ? INITIAL_GREETING_RU : INITIAL_GREETING_UZ;
    latestGuideTextRef.current = greeting;
    document.getElementById("suhbat")?.scrollIntoView({ behavior: "smooth" });
    void synthesizeAndPlay(greeting, language, voice);
  }

  function handlePlayPause() {
    if (isLoadingAudio) return;

    if (audioRef.current && hasAudio) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        void audioRef.current.play().then(() => setIsPlaying(true));
      }
      return;
    }

    const latestGuide = [...entries].reverse().find((item) => item.role === "guide");
    const targetText = latestGuide?.text || latestGuideTextRef.current;
    void synthesizeAndPlay(targetText, language, voice);
  }

  function handleReplay() {
    if (audioRef.current && hasAudio) {
      audioRef.current.currentTime = 0;
      void audioRef.current.play().then(() => setIsPlaying(true));
      return;
    }
    const latestGuide = [...entries].reverse().find((item) => item.role === "guide");
    const targetText = latestGuide?.text || latestGuideTextRef.current;
    void synthesizeAndPlay(targetText, language, voice);
  }

  function handleVoiceChange(nextVoice: VoiceOption) {
    setVoice(nextVoice);
    stopCurrentAudio();
    setHasAudio(false);
  }

  const navItems = isRu
    ? [
        { href: "#davlatlar", label: "Страны" },
        { href: "#manzillar", label: "Места" },
        { href: "#suhbat", label: "Голосовой Гид" },
        { href: "#qulayliklar", label: "Доступность" },
      ]
    : [
        { href: "#davlatlar", label: "Davlatlar" },
        { href: "#manzillar", label: "Manzillar" },
        { href: "#suhbat", label: "Ovozli Suhbat" },
        { href: "#qulayliklar", label: "Qulayliklar" },
      ];

  const activeCountryName = isRu ? selectedCountry.nameRu : selectedCountry.nameUz;
  const activeCountryRegion = isRu ? selectedCountry.regionRu : selectedCountry.regionUz;
  const activeCountryTagline = isRu ? selectedCountry.taglineRu : selectedCountry.taglineUz;
  const activeImageBroken = Boolean(failedImages[selectedCountry.id]);

  return (
    <div className="min-h-screen bg-[#fbf9f5] text-[#1c1917]">
      <header className="border-b border-[#e2d9cb] bg-[#fbf9f5]">
        <div className="mx-auto max-w-[1200px] px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#davlatlar"
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1c1917] whitespace-nowrap shrink-0 focus-visible:outline-3 focus-visible:outline-[#1e3a8a] focus-visible:outline-offset-2"
          >
            SAYOHAT AI
          </a>

          <nav
            aria-label={isRu ? "Основная навигация" : "Asosiy menyu"}
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#57534e]"
          >
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-[#1c1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <button
            type="button"
            onClick={handleStartJourney}
            className="min-h-11 px-5 py-2.5 rounded-lg bg-[#1e3a8a] text-white text-sm font-medium hover:bg-[#172554] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-3 focus-visible:outline-[#1e3a8a] focus-visible:outline-offset-2"
          >
            {isRu ? "Слушать приветствие" : "Salomni tinglash"}
          </button>
        </div>
      </header>

      <div className="border-b border-[#e2d9cb] bg-[#f2ede4]">
        <div className="mx-auto max-w-[1200px] px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-sm text-[#57534e]">
            <span>{isRu ? "Пять стран" : "Beshta davlat"}</span>
            <span aria-hidden="true">·</span>
            <span>{isRu ? "Двадцать пять мест" : "Yigirma beshta maskan"}</span>
            <span aria-hidden="true">·</span>
            <span>
              {isRu ? "Для пожилых и людей с ограниченными возможностями" : "Keksalar va nogironligi bo‘lgan insonlar uchun"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label={isRu ? "Выбор языка" : "Tilni tanlash"}
              className="inline-flex items-center p-1 rounded-lg bg-[#e8e0d2]"
            >
              <button
                type="button"
                onClick={() => handleLanguageSwitch("uz")}
                className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === "uz"
                    ? "bg-white text-[#1c1917] shadow-xs"
                    : "text-[#57534e] hover:text-[#1c1917]"
                }`}
              >
                O‘zbekcha
              </button>
              <button
                type="button"
                onClick={() => handleLanguageSwitch("ru")}
                className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === "ru"
                    ? "bg-white text-[#1c1917] shadow-xs"
                    : "text-[#57534e] hover:text-[#1c1917]"
                }`}
              >
                Русский
              </button>
            </div>

            <div
              role="group"
              aria-label={isRu ? "Размер шрифта" : "Matn o‘lchami"}
              className="inline-flex items-center p-1 rounded-lg bg-[#e8e0d2]"
            >
              <button
                type="button"
                onClick={() => setLargeText(false)}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !largeText
                    ? "bg-white text-[#1c1917] shadow-xs"
                    : "text-[#57534e] hover:text-[#1c1917]"
                }`}
              >
                {isRu ? "Обычный текст" : "Oddiy matn"}
              </button>
              <button
                type="button"
                onClick={() => setLargeText(true)}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  largeText
                    ? "bg-white text-[#1c1917] shadow-xs"
                    : "text-[#57534e] hover:text-[#1c1917]"
                }`}
              >
                {isRu ? "Крупный текст" : "Yirik matn"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <main>
        <section id="davlatlar" className="mx-auto max-w-[1200px] px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-[#78350f]">
                  {isRu ? "Виртуальный голосовой гид" : "Virtual Ovozli Gid"}
                </p>
                <h1 className="mt-3 text-4xl sm:text-5xl font-semibold leading-[1.1] text-[#1c1917] balance-text">
                  {isRu
                    ? "Почувствуйте красоту мира каждым словом"
                    : "Dunyo manzaralarini qalb bilan his eting"}
                </h1>
                <p
                  className={`mt-4 text-[#57534e] leading-relaxed ${
                    largeText ? "text-lg" : "text-base"
                  }`}
                >
                  {isRu
                    ? "Выберите любую из пяти стран ниже. Наш добрый гид расскажет историю, передаст звуки, ароматы и подскажет условия доступности."
                    : "Quyidagi beshta davlatdan birini tanlang. Mehribon gidimiz sizga joyning tarixi, tovushlari, hidlari va qulayliklari haqida so‘zlab beradi."}
                </p>
              </div>

              <div className="space-y-2.5" role="list" aria-label={isRu ? "Список стран" : "Davlatlar ro‘yxati"}>
                {COUNTRIES.map((country) => {
                  const isSelected = country.id === selectedCountry.id;
                  const label = isRu ? country.nameRu : country.nameUz;
                  const region = isRu ? country.regionRu : country.regionUz;

                  return (
                    <button
                      key={country.id}
                      type="button"
                      onClick={() => handleSelectCountry(country, true)}
                      aria-current={isSelected ? "true" : undefined}
                      className={`w-full min-h-14 px-4 py-3 rounded-lg border text-left flex items-center justify-between gap-4 transition-colors cursor-pointer focus-visible:outline-3 focus-visible:outline-[#1e3a8a] focus-visible:outline-offset-2 ${
                        isSelected
                          ? "bg-[#1e3a8a] text-white border-[#1e3a8a]"
                          : "bg-white text-[#1c1917] border-[#e2d9cb] hover:border-[#1e3a8a]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2.5">
                          <span
                            className={`text-xs font-medium tabular-nums ${
                              isSelected ? "text-[#dbeafe]" : "text-[#78350f]"
                            }`}
                          >
                            {country.indexLabel}.
                          </span>
                          <span className="font-semibold text-base truncate">{label}</span>
                        </div>
                        <p
                          className={`mt-0.5 text-xs truncate ${
                            isSelected ? "text-[#dbeafe]" : "text-[#57534e]"
                          }`}
                        >
                          {region}
                        </p>
                      </div>

                      <span
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                          isSelected ? "text-white" : "text-[#1e3a8a]"
                        }`}
                      >
                        {isRu ? "5 мест" : "5 ta joy"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col">
              <div className="relative flex-1 min-h-[340px] lg:min-h-[500px] rounded-xl overflow-hidden border border-[#e2d9cb] bg-[#e8e0d2]">
                {!activeImageBroken ? (
                  <img
                    src={selectedCountry.imageUrl}
                    alt={isRu ? selectedCountry.imageAltRu : selectedCountry.imageAltUz}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [selectedCountry.id]: true }))
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[360px] flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#f2ede4] to-[#e2d9cb]">
                    <Compass className="w-10 h-10 text-[#1e3a8a] mb-3" aria-hidden="true" />
                    <p className="font-display text-3xl font-semibold text-[#1c1917]">
                      {activeCountryName}
                    </p>
                    <p className="mt-2 text-sm text-[#57534e] max-w-md">{activeCountryTagline}</p>
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />

                <div className="absolute bottom-0 inset-x-0 p-6 sm:p-8 flex flex-wrap items-end justify-between gap-4 text-white">
                  <div className="max-w-lg">
                    <p className="text-xs font-medium tracking-widest uppercase text-[#e5ddd0]">
                      {selectedCountry.indexLabel} / {activeCountryName}
                    </p>
                    <h2 className="mt-1.5 font-display text-3xl sm:text-4xl font-semibold leading-tight">
                      {activeCountryName}
                    </h2>
                    <p className="mt-1.5 text-sm sm:text-base text-[#f5f5f4]">
                      {activeCountryTagline}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectCountry(selectedCountry, true)}
                    className="min-h-12 px-5 py-2.5 rounded-lg bg-white text-[#1c1917] font-semibold text-sm inline-flex items-center gap-2 hover:bg-[#f2ede4] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-3 focus-visible:outline-white focus-visible:outline-offset-2"
                  >
                    <Volume2 className="w-4 h-4 text-[#1e3a8a]" aria-hidden="true" />
                    <span>{isRu ? "Слушать обзор" : "Davlat haqida tinglash"}</span>
                  </button>
                </div>
              </div>

              <p className="mt-2.5 text-xs font-display italic text-[#57534e]">
                {isRu ? selectedCountry.captionRu : selectedCountry.captionUz}
              </p>
            </div>
          </div>
        </section>

        <section
          id="manzillar"
          aria-labelledby="destinations-heading"
          className="mx-auto max-w-[1200px] px-6 py-14 border-t border-[#e2d9cb]"
        >
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-medium tracking-widest uppercase text-[#78350f]">
                {activeCountryRegion}
              </p>
              <h2 id="destinations-heading" className="mt-2 text-3xl sm:text-4xl font-semibold text-[#1c1917] balance-text">
                {isRu
                  ? `Пять знаменитых мест: ${activeCountryName}`
                  : `${activeCountryName}: Eng mashhur beshta maskan`}
              </h2>
            </div>
            <p className="text-sm text-[#57534e]">
              {isRu
                ? "Нажмите на любое место, чтобы услышать историю и описание атмосферы"
                : "Tarix va manzara tasvirini eshitish uchun istalgan joyni tanlang"}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {selectedCountry.destinations.map((dest, idx) => {
              const isActive = selectedDestination?.id === dest.id;
              const name = isRu ? dest.nameRu : dest.nameUz;
              const subtitle = isRu ? dest.subtitleRu : dest.subtitleUz;
              const era = isRu ? dest.eraRu : dest.eraUz;
              const access = isRu ? dest.accessibilityRu : dest.accessibilityUz;

              return (
                <button
                  key={dest.id}
                  type="button"
                  onClick={() => handleSelectDestination(dest)}
                  className={`text-left p-6 rounded-xl border flex flex-col justify-between gap-5 transition-colors cursor-pointer focus-visible:outline-3 focus-visible:outline-[#1e3a8a] focus-visible:outline-offset-2 ${
                    isActive
                      ? "bg-[#1e3a8a] text-white border-[#1e3a8a]"
                      : "bg-white text-[#1c1917] border-[#e2d9cb] hover:border-[#1e3a8a]"
                  }`}
                >
                  <div>
                    <div
                      className={`text-xs font-medium tabular-nums ${
                        isActive ? "text-[#dbeafe]" : "text-[#78350f]"
                      }`}
                    >
                      <span>0{idx + 1}</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span>{era}</span>
                    </div>

                    <h3 className="mt-2.5 text-2xl font-semibold leading-snug">{name}</h3>
                    <p
                      className={`mt-2 leading-relaxed ${
                        largeText ? "text-base" : "text-sm"
                      } ${isActive ? "text-[#eff6ff]" : "text-[#57534e]"}`}
                    >
                      {subtitle}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-current/15 flex items-center justify-between gap-3">
                    <span
                      className={`text-xs leading-snug ${
                        isActive ? "text-[#dbeafe]" : "text-[#57534e]"
                      }`}
                    >
                      {access}
                    </span>
                    <span
                      className={`text-sm font-semibold whitespace-nowrap shrink-0 ${
                        isActive ? "text-white" : "text-[#1e3a8a]"
                      }`}
                    >
                      {isRu ? "Слушать" : "Tinglash"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <GuideStage
          language={language}
          largeText={largeText}
          selectedCountry={selectedCountry}
          selectedDestination={selectedDestination}
          entries={entries}
          isThinking={isThinking}
          guideError={guideError}
          isLoadingAudio={isLoadingAudio}
          isPlaying={isPlaying}
          hasAudio={hasAudio}
          playbackRate={playbackRate}
          autoSpeak={autoSpeak}
          voice={voice}
          audioError={audioError}
          onSendMessage={(msg) => askGuide(msg)}
          onPlayPause={handlePlayPause}
          onReplay={handleReplay}
          onChangeRate={setPlaybackRate}
          onToggleAutoSpeak={() => setAutoSpeak((prev) => !prev)}
          onChangeVoice={handleVoiceChange}
        />

        <section
          id="qulayliklar"
          aria-labelledby="accessibility-heading"
          className="mx-auto max-w-[1200px] px-6 py-14 border-t border-[#e2d9cb]"
        >
          <div className="mb-8">
            <p className="text-xs font-medium tracking-widest uppercase text-[#78350f]">
              {isRu ? "Забота и внимание" : "G‘amxo‘rlik va Qulaylik"}
            </p>
            <h2 id="accessibility-heading" className="mt-2 text-3xl sm:text-4xl font-semibold text-[#1c1917] balance-text">
              {isRu ? "Создано для спокойного и доступного путешествия" : "Har bir inson uchun ochiq va iliq sayohat"}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="pt-4 border-t border-[#d6ccbc]">
              <Ear className="w-6 h-6 text-[#1e3a8a] mb-3" aria-hidden="true" />
              <h3 className="text-2xl font-semibold text-[#1c1917]">
                {isRu ? "Сенсорное погружение" : "Sensor tasvir"}
              </h3>
              <p className="mt-2 text-base leading-relaxed text-[#57534e]">
                {isRu
                  ? "Каждый рассказ передает температуру воздуха, шум воды, дуновение ветра и ароматы пряностей или цветов."
                  : "Har bir hikoya havo harorati, suvning shildirashi, shamol sadosi hamda gul va ziravorlar hidini jonli his qildiradi."}
              </p>
            </div>

            <div className="pt-4 border-t border-[#d6ccbc]">
              <Accessibility className="w-6 h-6 text-[#1e3a8a] mb-3" aria-hidden="true" />
              <h3 className="text-2xl font-semibold text-[#1c1917]">
                {isRu ? "Доступная среда" : "Jismoniy qulayliklar"}
              </h3>
              <p className="mt-2 text-base leading-relaxed text-[#57534e]">
                {isRu
                  ? "Гид всегда подскажет, есть ли у памятников пандусы, лифты, ровные дорожки для колясок и скамейки для отдыха."
                  : "Gidimiz har bir maskanda aravachada yurish, o‘tirib dam olish o‘rindiqlari hamda lift va panduslar bor-yo‘qligini aytadi."}
              </p>
            </div>

            <div className="pt-4 border-t border-[#d6ccbc]">
              <Volume2 className="w-6 h-6 text-[#1e3a8a] mb-3" aria-hidden="true" />
              <h3 className="text-2xl font-semibold text-[#1c1917]">
                {isRu ? "Чистая речь без помех" : "Ovozga mos sof nutq"}
              </h3>
              <p className="mt-2 text-base leading-relaxed text-[#57534e]">
                {isRu
                  ? "Тексты звучат на чистом узбекском или русском языке с замедлением скорости и крупным шрифтом по выбору."
                  : "Matnlar sof adabiy o‘zbek yoki rus tilida, ortiqcha belgilarsiz, sokin tezlik va yirik shriftda taqdim etiladi."}
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#e2d9cb] bg-[#f2ede4]">
        <div className="mx-auto max-w-[1200px] px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-sm text-[#57534e]">
          <span className="font-display text-lg font-semibold text-[#1c1917]">SAYOHAT AI</span>
          <span>
            {isRu
              ? "Узбекистан · Канада · Дубай и ОАЭ · Саудовская Аравия · Швейцария"
              : "O‘zbekiston · Kanada · Dubay va BAA · Saudiya Arabistoni · Shveysariya"}
          </span>
        </div>
      </footer>
    </div>
  );
}
