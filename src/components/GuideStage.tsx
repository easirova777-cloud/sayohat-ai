import { useRef, useState } from "react";
import { Check, Compass, Copy, Mic, Send, Square } from "lucide-react";
import type { CountryItem, DestinationItem, Language, VoiceOption } from "../data/destinations";
import { VoicePlayerBar } from "./VoicePlayerBar";

export interface StructuredGuideResponse {
  imageTag: string;
  imagePrompt: string;
  matchedCountryId: string | null;
  matchedDestinationId: string | null;
  intro: string;
  famousPlaces: Array<{ name: string; description: string }>;
  historyAndSensory: string;
  accessibilityNote: string;
  closingQuestion: string;
  outOfScope: boolean;
}

export interface ConversationEntry {
  id: string;
  role: "user" | "guide";
  text: string;
  placeLabel?: string;
  structured?: StructuredGuideResponse;
}

interface GuideStageProps {
  language: Language;
  largeText: boolean;
  selectedCountry: CountryItem;
  selectedDestination: DestinationItem | null;
  entries: ConversationEntry[];
  isThinking: boolean;
  guideError: string | null;
  isLoadingAudio: boolean;
  isPlaying: boolean;
  hasAudio: boolean;
  playbackRate: number;
  autoSpeak: boolean;
  voice: VoiceOption;
  audioError: string | null;
  onSendMessage: (message: string) => Promise<void>;
  onPlayPause: () => void;
  onReplay: () => void;
  onChangeRate: (rate: number) => void;
  onToggleAutoSpeak: () => void;
  onChangeVoice: (voice: VoiceOption) => void;
}

export function GuideStage({
  language,
  largeText,
  selectedCountry,
  selectedDestination,
  entries,
  isThinking,
  guideError,
  isLoadingAudio,
  isPlaying,
  hasAudio,
  playbackRate,
  autoSpeak,
  voice,
  audioError,
  onSendMessage,
  onPlayPause,
  onReplay,
  onChangeRate,
  onToggleAutoSpeak,
  onChangeVoice,
}: GuideStageProps) {
  const [inputText, setInputText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [imageBroken, setImageBroken] = useState<Record<string, boolean>>({});
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const isRu = language === "ru";
  const proseSizeClass = largeText ? "text-xl leading-[1.85]" : "text-[17px] leading-[1.8]";

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isThinking) return;
    setInputText("");
    await onSendMessage(trimmed);
  }

  async function handleCopyPrompt(entryId: string, imageTag: string) {
    try {
      await navigator.clipboard.writeText(imageTag);
      setCopiedId(entryId);
      setTimeout(() => {
        setCopiedId((prev) => (prev === entryId ? null : prev));
      }, 2000);
    } catch {
      // Clipboard blocked in sandboxed iframe; no-op
    }
  }

  async function startRecording() {
    setMicError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError(
        isRu
          ? "Ваш браузер не поддерживает запись с микрофона."
          : "Brauzeringiz mikrofon orqali yozishni qo‘llab-quvvatlamaydi."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 400) {
          setMicError(
            isRu ? "Запись получилась слишком короткой." : "Ovozli yozuv juda qisqa chiqdi. Qayta urinib ko‘ring."
          );
          return;
        }

        setIsTranscribing(true);
        try {
          const base64 = await blobToBase64(blob);
          const response = await fetch("/api/guide/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || "audio/webm",
              language,
            }),
          });
          const data = (await response.json()) as { transcript?: string; error?: string };
          if (!response.ok || !data.transcript) {
            throw new Error(
              data.error ||
                (isRu ? "Не удалось распознать речь." : "Ovozni matnga aylantirib bo‘lmadi.")
            );
          }
          await onSendMessage(data.transcript);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Mikrofon xatosi";
          setMicError(msg);
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setMicError(
        isRu
          ? "Доступ к микрофону запрещен. Разрешите микрофон в настройках браузера."
          : "Mikrofonga ruxsat berilmadi. Brauzer sozlamasidan mikrofonga ruxsat bering."
      );
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }

  const quickPrompts = isRu
    ? [
        "Опишите запахи, температуру воздуха и звуки вокруг",
        "Удобно ли там для прогулки на инвалидной коляске и отдыха",
        "Расскажите подробнее об истории этого места",
      ]
    : [
        "Atrofdagi hidlar, havo harorati va tovushlarni tasvirlab bering",
        "Bu joyda aravachada yurish va o‘tirib dam olish qulaymi",
        "Ushbu maskanning qisqacha tarixini so‘zlab bering",
      ];

  const activePlaceTitle = selectedDestination
    ? isRu
      ? selectedDestination.nameRu
      : selectedDestination.nameUz
    : isRu
      ? selectedCountry.nameRu
      : selectedCountry.nameUz;

  const activePlaceSubtitle = selectedDestination
    ? isRu
      ? selectedDestination.subtitleRu
      : selectedDestination.subtitleUz
    : isRu
      ? selectedCountry.taglineRu
      : selectedCountry.taglineUz;

  const latestStructuredGuide = [...entries]
    .reverse()
    .find((entry) => entry.role === "guide" && entry.structured);

  const activeImageBroken = Boolean(imageBroken[selectedCountry.id]);

  return (
    <section
      id="suhbat"
      aria-labelledby="guide-stage-heading"
      className="mx-auto max-w-[1200px] px-6 py-14 border-t border-[#e2d9cb]"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[#78350f]">
            {isRu ? "Синхронный экран и аудиогид" : "Sinxron Rasm va Ovozli Gid"}
          </p>
          <h2 id="guide-stage-heading" className="mt-2 text-3xl sm:text-4xl font-semibold text-[#1c1917] balance-text">
            {isRu ? `Беседа с гидом: ${activePlaceTitle}` : `Virtual gid bilan suhbat: ${activePlaceTitle}`}
          </h2>
        </div>
        <p className="text-sm text-[#57534e]">
          {isRu
            ? "Изображение на экране обновляется вместе с рассказом гида"
            : "Ekrandagi manzara gid ovozi bilan bir vaqtda yangilanadi"}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 bg-white border border-[#e2d9cb] rounded-xl p-6 sm:p-8 shadow-xs">
          <div className="mb-6 rounded-xl overflow-hidden border border-[#e2d9cb] bg-[#f2ede4]">
            <div className="relative aspect-16/9 w-full">
              {!activeImageBroken ? (
                <img
                  src={selectedCountry.imageUrl}
                  alt={isRu ? selectedCountry.imageAltRu : selectedCountry.imageAltUz}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImageBroken((prev) => ({ ...prev, [selectedCountry.id]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#f2ede4] to-[#e2d9cb]">
                  <Compass className="w-9 h-9 text-[#1e3a8a] mb-2" aria-hidden="true" />
                  <p className="font-display text-2xl font-semibold text-[#1c1917]">
                    {activePlaceTitle}
                  </p>
                </div>
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />

              <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 text-white">
                <p className="text-xs font-medium tracking-wider uppercase text-[#e5ddd0]">
                  {isPlaying
                    ? isRu
                      ? "Идет синхронная озвучка пейзажа"
                      : "Ovoz bilan sinxronlashtirilgan manzara"
                    : isRu
                      ? selectedCountry.nameRu
                      : selectedCountry.nameUz}
                </p>
                <h3 className="mt-1 font-display text-2xl sm:text-3xl font-semibold leading-tight">
                  {activePlaceTitle}
                </h3>
                <p className="mt-1 text-sm text-[#f5f5f4]">{activePlaceSubtitle}</p>
              </div>
            </div>

            {latestStructuredGuide?.structured?.imageTag && (
              <div className="px-4 py-3 border-t border-[#e2d9cb] bg-[#fbf9f5] flex flex-wrap items-center justify-between gap-3">
                <p className="font-mono text-xs text-[#57534e] truncate max-w-full sm:max-w-[82%]">
                  {latestStructuredGuide.structured.imageTag}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyPrompt(
                      `stage-${latestStructuredGuide.id}`,
                      latestStructuredGuide.structured!.imageTag
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-[#d6ccbc] bg-white text-xs font-medium text-[#1c1917] hover:bg-[#f2ede4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedId === `stage-${latestStructuredGuide.id}` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#1e3a8a]" aria-hidden="true" />
                      <span>{isRu ? "Скопировано" : "Nusxalandi"}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isRu ? "Промпт" : "Prompt"}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          <VoicePlayerBar
            language={language}
            isLoadingAudio={isLoadingAudio}
            isPlaying={isPlaying}
            hasAudio={hasAudio}
            playbackRate={playbackRate}
            autoSpeak={autoSpeak}
            voice={voice}
            audioError={audioError}
            onPlayPause={onPlayPause}
            onReplay={onReplay}
            onChangeRate={onChangeRate}
            onToggleAutoSpeak={onToggleAutoSpeak}
            onChangeVoice={onChangeVoice}
          />

          <div className="space-y-8" aria-live="polite">
            {entries.map((entry, idx) => (
              <article
                key={entry.id}
                className={idx > 0 ? "pt-8 border-t border-[#e2d9cb]" : ""}
              >
                <div className="mb-3 flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[#57534e]">
                  <span>
                    {entry.role === "guide"
                      ? "SAYOHAT AI"
                      : isRu
                        ? "Ваш вопрос"
                        : "Sizning savolingiz"}
                  </span>
                  {entry.placeLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{entry.placeLabel}</span>
                    </>
                  )}
                </div>

                {entry.role === "guide" && entry.structured ? (
                  <div className="space-y-6 max-w-[65ch]">
                    {entry.structured.intro && (
                      <p className={`${proseSizeClass} text-[#1c1917]`}>{entry.structured.intro}</p>
                    )}

                    {!entry.structured.outOfScope && entry.structured.famousPlaces.length > 0 && (
                      <div className="pt-5 border-t border-[#e2d9cb]">
                        <h3 className="text-xl font-semibold text-[#1c1917] mb-3">
                          {isRu ? "Пять знаменитых мест" : "Beshta eng mashhur sayohat joyi"}
                        </h3>
                        <ol className="space-y-3">
                          {entry.structured.famousPlaces.map((place, placeIdx) => (
                            <li key={`${entry.id}-place-${placeIdx}`} className="flex items-start gap-3">
                              <span className="text-xs font-semibold tabular-nums text-[#78350f] pt-1.5 shrink-0">
                                0{placeIdx + 1}.
                              </span>
                              <div>
                                <button
                                  type="button"
                                  disabled={isThinking}
                                  onClick={() =>
                                    onSendMessage(
                                      isRu
                                        ? `Расскажите подробнее о месте ${place.name}`
                                        : `${place.name} haqida batafsil so‘zlab bering`
                                    )
                                  }
                                  className="text-left font-semibold text-[#1e3a8a] hover:underline underline-offset-4 cursor-pointer"
                                >
                                  {place.name}
                                </button>
                                <p className={`${proseSizeClass} text-[#57534e] mt-0.5`}>
                                  {place.description}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {entry.structured.historyAndSensory && (
                      <div className="pt-5 border-t border-[#e2d9cb]">
                        <h3 className="text-xl font-semibold text-[#1c1917] mb-2">
                          {isRu ? "История и атмосфера места" : "Tarix va manzarani his qilish"}
                        </h3>
                        <p className={`${proseSizeClass} text-[#1c1917]`}>
                          {entry.structured.historyAndSensory}
                        </p>
                      </div>
                    )}

                    {entry.structured.accessibilityNote && (
                      <div className="pt-5 border-t border-[#e2d9cb]">
                        <h3 className="text-xl font-semibold text-[#1c1917] mb-2">
                          {isRu ? "Условия доступности" : "Qulaylik ma’lumoti"}
                        </h3>
                        <p className={`${proseSizeClass} text-[#57534e]`}>
                          {entry.structured.accessibilityNote}
                        </p>
                      </div>
                    )}

                    <p className={`${proseSizeClass} font-medium text-[#1e3a8a]`}>
                      {entry.structured.closingQuestion}
                    </p>

                    {entry.structured.imageTag && (
                      <div className="pt-5 border-t border-[#e2d9cb]">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                          <span className="text-xs font-medium tracking-widest uppercase text-[#78350f]">
                            {isRu ? "Синхронизированный тег кадра" : "Sinxron kadr buyrug‘i"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyPrompt(entry.id, entry.structured!.imageTag)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#d6ccbc] bg-[#fbf9f5] text-xs font-medium text-[#1c1917] hover:bg-[#f2ede4] transition-colors cursor-pointer"
                          >
                            {copiedId === entry.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#1e3a8a]" aria-hidden="true" />
                                <span>{isRu ? "Скопировано" : "Nusxalandi"}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isRu ? "Скопировать" : "Nusxalash"}</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="font-mono text-xs sm:text-sm leading-relaxed text-[#57534e] bg-[#fbf9f5] border border-[#e2d9cb] rounded-lg p-4">
                          {entry.structured.imageTag}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p
                    className={`${proseSizeClass} max-w-[65ch] ${
                      entry.role === "guide" ? "text-[#1c1917]" : "text-[#1e3a8a] font-medium"
                    }`}
                  >
                    {entry.text}
                  </p>
                )}
              </article>
            ))}

            {isThinking && (
              <div className="pt-6 border-t border-[#e2d9cb]">
                <p className="text-base text-[#57534e]">
                  {isRu
                    ? "Гид подготавливает теплый рассказ..."
                    : "Virtual gid hikoyani tayyorlamoqda..."}
                </p>
              </div>
            )}

            {guideError && (
              <div role="alert" className="pt-6 border-t border-[#e2d9cb]">
                <p className="text-base font-medium text-[#9a3412]">{guideError}</p>
              </div>
            )}
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-6 bg-[#f2ede4] border border-[#e2d9cb] rounded-xl p-6">
          <div>
            <h3 className="text-2xl font-semibold text-[#1c1917]">
              {isRu ? "Спросите голосом или текстом" : "Ovoz bilan yoki yozib so‘rang"}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#57534e]">
              {isRu
                ? "Нажмите на кнопку микрофона и назовите любую из пяти стран или попросите описать атмосферу."
                : "Mikrofon tugmasini bosing va beshta davlatdan birini yoki istalgan maskanni ayting."}
            </p>
          </div>

          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isThinking || isTranscribing}
            className={`w-full min-h-14 px-5 py-3.5 rounded-lg font-semibold text-base inline-flex items-center justify-center gap-3 transition-colors cursor-pointer focus-visible:outline-3 focus-visible:outline-[#1e3a8a] focus-visible:outline-offset-2 ${
              isRecording
                ? "bg-[#9a3412] text-white hover:bg-[#7c2d12]"
                : "bg-[#1e3a8a] text-white hover:bg-[#172554]"
            } disabled:opacity-60`}
          >
            {isRecording ? (
              <>
                <Square className="w-5 h-5" aria-hidden="true" />
                <span>{isRu ? "Остановить запись" : "Yozishni to‘xtatish"}</span>
              </>
            ) : (
              <>
                <Mic className="w-5 h-5" aria-hidden="true" />
                <span>
                  {isTranscribing
                    ? isRu
                      ? "Распознаем речь..."
                      : "Ovoz matnga o‘girilmoqda..."
                    : isRu
                      ? "Задать вопрос голосом"
                      : "Ovoz bilan savol berish"}
                </span>
              </>
            )}
          </button>

          {micError && (
            <p role="alert" className="text-sm font-medium text-[#9a3412]">
              {micError}
            </p>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-3 pt-4 border-t border-[#e2d9cb]">
            <label htmlFor="guide-question-input" className="block text-sm font-medium text-[#1c1917]">
              {isRu ? "Напишите свой вопрос" : "Savolingizni yozing"}
            </label>
            <textarea
              id="guide-question-input"
              rows={3}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                isRu
                  ? "Например: расскажи про Дубай или площадь Регистан..."
                  : "Masalan: Menga Dubay haqida ma’lumot bering..."
              }
              className="w-full rounded-lg border border-[#d6ccbc] bg-white px-4 py-3 text-base text-[#1c1917] placeholder:text-[#78716c] focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isThinking}
              className="w-full min-h-12 px-5 py-2.5 rounded-lg border border-[#1c1917] bg-white text-[#1c1917] font-medium text-base inline-flex items-center justify-center gap-2 hover:bg-[#1c1917] hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{isRu ? "Отправить вопрос" : "Savolni yuborish"}</span>
            </button>
          </form>

          <div className="pt-4 border-t border-[#e2d9cb] space-y-2.5">
            <p className="text-xs font-medium tracking-wider uppercase text-[#57534e]">
              {isRu ? "Быстрые вопросы" : "Tezkor savollar"}
            </p>
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isThinking}
                onClick={() => onSendMessage(prompt)}
                className="w-full text-left px-4 py-3 rounded-lg bg-white border border-[#e2d9cb] text-sm font-medium text-[#1c1917] hover:border-[#1e3a8a] hover:text-[#1e3a8a] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>
        </aside>
      </div>
    </section>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Audio o‘qishda xatolik yuz berdi"));
    reader.readAsDataURL(blob);
  });
}
