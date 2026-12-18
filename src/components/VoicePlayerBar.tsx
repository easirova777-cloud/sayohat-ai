import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import type { Language, VoiceOption } from "../data/destinations";

interface VoicePlayerBarProps {
  language: Language;
  isLoadingAudio: boolean;
  isPlaying: boolean;
  hasAudio: boolean;
  playbackRate: number;
  autoSpeak: boolean;
  voice: VoiceOption;
  audioError: string | null;
  onPlayPause: () => void;
  onReplay: () => void;
  onChangeRate: (rate: number) => void;
  onToggleAutoSpeak: () => void;
  onChangeVoice: (voice: VoiceOption) => void;
}

const RATES = [
  { value: 0.85, labelUz: "0.85x Sekin", labelRu: "0.85x Медленно" },
  { value: 1.0, labelUz: "1.0x Oddiy", labelRu: "1.0x Обычно" },
  { value: 1.15, labelUz: "1.15x Tez", labelRu: "1.15x Быстрее" },
];

export function VoicePlayerBar({
  language,
  isLoadingAudio,
  isPlaying,
  hasAudio,
  playbackRate,
  autoSpeak,
  voice,
  audioError,
  onPlayPause,
  onReplay,
  onChangeRate,
  onToggleAutoSpeak,
  onChangeVoice,
}: VoicePlayerBarProps) {
  const isRu = language === "ru";

  return (
    <div className="border-b border-[#e2d9cb] pb-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onPlayPause}
            disabled={isLoadingAudio}
            aria-label={
              isPlaying
                ? isRu
                  ? "Приостановить озвучку"
                  : "Ovozni to‘xtatish"
                : isRu
                  ? "Прослушать ответ гида"
                  : "Gid hikoyasini tinglash"
            }
            className="inline-flex items-center gap-2.5 min-h-12 px-5 py-2.5 rounded-lg bg-[#1e3a8a] text-white font-medium text-base hover:bg-[#172554] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-3 focus-visible:outline-[#1e3a8a] focus-visible:outline-offset-2"
          >
            {isPlaying ? (
              <>
                <Pause className="w-5 h-5" aria-hidden="true" />
                <span>{isRu ? "Пауза" : "To‘xtatish"}</span>
              </>
            ) : (
              <>
                <Play className="w-5 h-5" aria-hidden="true" />
                <span>
                  {isLoadingAudio
                    ? isRu
                      ? "Готовим голос..."
                      : "Ovoz tayyorlanmoqda..."
                    : isRu
                      ? "Слушать гида"
                      : "Hikoyani tinglash"}
                </span>
              </>
            )}
          </button>

          {hasAudio && (
            <button
              type="button"
              onClick={onReplay}
              disabled={isLoadingAudio}
              aria-label={isRu ? "Слушать сначала" : "Boshidan tinglash"}
              className="inline-flex items-center gap-2 min-h-12 px-4 py-2.5 rounded-lg border border-[#d6ccbc] bg-[#fbf9f5] text-[#1c1917] font-medium text-base hover:bg-[#f2ede4] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-3 focus-visible:outline-[#1e3a8a] focus-visible:outline-offset-2"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>{isRu ? "Сначала" : "Boshidan"}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label={isRu ? "Скорость речи" : "Nutq tezligi"}
            className="inline-flex items-center p-1 rounded-lg bg-[#f2ede4]"
          >
            {RATES.map((rate) => {
              const active = playbackRate === rate.value;
              return (
                <button
                  key={rate.value}
                  type="button"
                  onClick={() => onChangeRate(rate.value)}
                  className={`min-h-10 px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-white text-[#1c1917] shadow-xs"
                      : "text-[#57534e] hover:text-[#1c1917]"
                  }`}
                >
                  {isRu ? rate.labelRu : rate.labelUz}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleAutoSpeak}
            aria-pressed={autoSpeak}
            className="inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-lg border border-[#d6ccbc] bg-white text-sm font-medium text-[#1c1917] hover:bg-[#f2ede4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {autoSpeak ? (
              <Volume2 className="w-4 h-4 text-[#1e3a8a]" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#57534e]" aria-hidden="true" />
            )}
            <span>
              {autoSpeak
                ? isRu
                  ? "Автоозвучка: Вкл"
                  : "Avto-ovoz: Yoqilgan"
                : isRu
                  ? "Автоозвучка: Выкл"
                  : "Avto-ovoz: O‘chirilgan"}
            </span>
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[#57534e]">
        <div className="flex flex-wrap items-center gap-2">
          <span>{isRu ? "Голос рассказчика:" : "Hikoyachi ovozi:"}</span>
          {(["Kore", "Zephyr", "Charon"] as VoiceOption[]).map((v) => {
            const label =
              v === "Kore"
                ? isRu
                  ? "Kore · Теплый"
                  : "Kore · Mayin"
                : v === "Zephyr"
                  ? isRu
                    ? "Zephyr · Спокойный"
                    : "Zephyr · Sokin"
                  : isRu
                    ? "Charon · Размеренный"
                    : "Charon · Vazmin";
            return (
              <button
                key={v}
                type="button"
                onClick={() => onChangeVoice(v)}
                className={`px-3 py-1 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  voice === v
                    ? "bg-[#1e3a8a] text-white"
                    : "bg-[#f2ede4] text-[#1c1917] hover:bg-[#e5ddd0]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {isPlaying && (
          <span className="text-sm font-medium text-[#1e3a8a]">
            {isRu ? "Идет чтение рассказа вслух" : "Hikoya ovozli o‘qilmoqda"}
          </span>
        )}
      </div>

      {audioError && (
        <p role="alert" className="mt-3 text-sm font-medium text-[#9a3412]">
          {audioError}
        </p>
      )}
    </div>
  );
}
