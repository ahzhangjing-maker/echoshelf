import { bi } from '../i18n/bilingual';
import { useCallback, useEffect, useRef } from 'react';
import type { Book, BookChapter, PlaybackMode } from '../types/book';
import { cachedAudioKey, deleteAudioBlob, getAudioBlob, saveAudioBlob } from '../storage/mediaDb';
import { loadBookChapterText } from '../studio/audiobookBuilder';
import { applyPronunciationRules } from '../tts/pronunciation';
import { sanitizeSentenceForSpeech } from '../studio/textCleaner';
import { computeChapterSkipBounds } from '../utils/audioPlaybackHelpers';
import { AudiobookAudioProcessor } from '../player/audioProcessor';
import { convertDesktopFileToSrc } from '../utils/desktopBridge';
import { splitIntoSentences } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';
import { applyAutoRampBonus, resolveEffectiveBookRates } from './bookSpeedHelpers';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';
import type { PlaybackEngine } from './usePlaybackEngine';

/**
 * Chapter playback pipeline: TTS start, audio/TTS resource loading, chapter-end
 * handoff (auto-next + play queue), audio element event wiring and first-mount
 * hydration. Split from usePlaybackEngine to keep each module focused.
 */
export function useChapterPipeline(store: LibraryStore, ui: UiShell, engine: PlaybackEngine) {
  const {
    activeBook,
    activeChapterIndex,
    setActiveBookId,
    setActiveChapterIndex,
    mode,
    setMode,
    settingsRef,
    booksRef,
    setBooks,
    playQueueRef,
    setPlayQueue,
    persistProgress,
    recordListeningDelta,
    pushHistoryEntry,
  } = store;
  const { showToast } = ui;

  // The audio event effect below must not depend on `activeBook` (a new object is produced
  // on every progress tick, which would tear down and re-register the listeners every 3s).
  // Handlers read the latest book snapshot through this ref instead.
  const activeBookRef = useRef<Book | null>(activeBook);
  activeBookRef.current = activeBook;
  const autoCachingKeysRef = useRef<Set<string>>(new Set());
  const {
    audioRef,
    audioProcessorRef,
    activeChapterBoundsRef,
    activeObjectUrlRef,
    loadedMediaKeyRef,
    m4bChapterEndFiredRef,
    retryCountRef,
    retryTimerRef,
    ttsLoopTimerRef,
    ttsEngineRef,
    loadTokenRef,
    hydratedRef,
    autoContinueAtRef,
    lastSavedSecRef,
    activeChapterIdentityRef,
    currentTimeRef,
    durationRef,
    sentences,
    setSentences,
    setCurrentSentenceIndex,
    setCurrentTime,
    setDuration,
    setIsPlaying,
    setIsLoadingChapter,
    setPlayerError,
    setAbLoop,
    setSleepTimerState,
    setSleepRemainingSec,
    sleepTimerRef,
    abLoopRef,
    audioElVersion,
    setAudioElVersion,
    setIsCurrentAudioCorsSafe,
    canUseTts,
    autoRampBonusRef,
    resolveTtsParamsForBook,
    stopAllEngines,
    preloadNextAudioChapter,
  } = engine;

  // Unified TTS starter supporting A-B loop & progress persistence
  const startTtsFrom = useCallback(
    (
      book: Book,
      chIndex: number,
      chapter: BookChapter,
      sents: string[],
      startIdx: number
    ) => {
      const ttsParams = resolveTtsParamsForBook(book);
      const spokenSents = sents.map((s) =>
        applyPronunciationRules(
          sanitizeSentenceForSpeech(s),
          settingsRef.current.pronunciationRules,
          book.id
        )
      );

      // Cancelable A-B loop restart (cleared by stopAllEngines) using the latest book snapshot.
      const scheduleLoopRestart = (sentenceIdx: number) => {
        if (ttsLoopTimerRef.current) window.clearTimeout(ttsLoopTimerRef.current);
        ttsLoopTimerRef.current = window.setTimeout(() => {
          ttsLoopTimerRef.current = null;
          const latestBook = booksRef.current.find((b) => b.id === book.id) ?? book;
          const latestChapter = latestBook.chapters[chIndex] ?? chapter;
          startTtsFrom(latestBook, chIndex, latestChapter, sents, sentenceIdx);
        }, 0);
      };

      setIsPlaying(true);
      ttsEngineRef.current.start(spokenSents, startIdx, {
        lang: ttsParams.lang,
        rate: ttsParams.rate,
        pitch: ttsParams.pitch,
        volume: ttsParams.volume,
        voiceURI: ttsParams.voiceURI,
        engineId: ttsParams.engineId,
        emotion: ttsParams.emotion,
        ttsConfig: ttsParams.ttsConfig,
        onEngineFallback: (reason) => showToast(reason, 'warning'),
        onSentenceStart: (idx) => {
          const loop = abLoopRef.current;
          if (loop.active && loop.a !== null && loop.b !== null && idx > loop.b) {
            scheduleLoopRestart(loop.a);
            return;
          }
          setCurrentSentenceIndex(idx);
          persistProgress(
            book.id,
            chIndex,
            'tts',
            0,
            chapter.durationSec ?? 0,
            idx,
            sents.length
          );
        },
        onChapterComplete: () => {
          const loop = abLoopRef.current;
          if (loop.active && loop.a !== null && loop.b !== null) {
            scheduleLoopRestart(loop.a);
            return;
          }
          const latestBook = booksRef.current.find((b) => b.id === book.id) ?? book;
          handleChapterEndedRef.current(latestBook, chIndex, 'tts');
        },
        onError: (msg) => {
          setPlayerError(msg);
          setIsPlaying(false);
        },
      });
    },
    [persistProgress, resolveTtsParamsForBook, showToast]
  );

  // Load chapter text & audio source whenever activeBook / activeChapterIndex changes
  const loadChapterResources = useCallback(
    async (
      book: Book,
      chIndex: number,
      preferredMode: PlaybackMode,
      opts?: {
        positionSec?: number;
        sentenceIndex?: number;
        autoPlay?: boolean;
      }
    ) => {
      const chapter = book.chapters[chIndex];
      if (!chapter) {
        setIsLoadingChapter(false);
        return;
      }
      const token = ++loadTokenRef.current;

      stopAllEngines();
      retryCountRef.current = 0;
      m4bChapterEndFiredRef.current = false;
      setAbLoop({ a: null, b: null, active: false });
      setPlayerError(null);
      setIsLoadingChapter(true);

      try {
      // 1. Kick off text & audio source lookups in parallel so dual-mode chapter switches
      // do not block audio preparation on IndexedDB text reads.
      const hasAud = Boolean(
        chapter.localFilePath ||
          chapter.audioUrl ||
          chapter.localBlobKey ||
          chapter.cachedAudioKey
      );
      const mediaKey = chapter.localFilePath
        ? `file:${chapter.localFilePath}`
        : chapter.localBlobKey
          ? `blob:${chapter.localBlobKey}`
          : chapter.cachedAudioKey
            ? `blob:${chapter.cachedAudioKey}`
            : `url:${chapter.audioUrl ?? ''}`;

      const textPromise: Promise<string> = loadBookChapterText(book.id, chapter).catch(() => '');

      const needsAudioFetch =
        hasAud &&
        !(mediaKey && mediaKey === loadedMediaKeyRef.current && audioRef.current?.src);

      const blobKey = chapter.localBlobKey || chapter.cachedAudioKey;
      const audioFetchPromise: Promise<{
        src: string;
        blob: Blob | null;
        errorMsg: string | null;
      }> = !needsAudioFetch
        ? Promise.resolve({ src: chapter.audioUrl ?? '', blob: null, errorMsg: null })
        : chapter.localFilePath
          ? convertDesktopFileToSrc(chapter.localFilePath)
              .then((resolved) => ({ src: resolved, blob: null, errorMsg: null }))
              .catch(() => ({
                src: chapter.audioUrl ?? '',
                blob: null,
                errorMsg: bi(
                  '无法读取本地硬盘路径音频，请确认文件未被移动或删除。',
                  'Cannot read the local audio file — check that it has not been moved or deleted.'
                ),
              }))
          : blobKey
            ? getAudioBlob(blobKey).then((b) => ({
                src: chapter.audioUrl ?? '',
                blob: b ?? null,
                errorMsg:
                  !b && !chapter.audioUrl
                    ? bi(
                        '本地音频缓存已丢失，请重新导入或重新合成该章节音频。',
                        'Cached local audio is missing — re-import or re-synthesize this chapter.'
                      )
                    : null,
              }))
            : Promise.resolve({ src: chapter.audioUrl ?? '', blob: null, errorMsg: null });

      const [rawText, audioFetch] = await Promise.all([textPromise, audioFetchPromise]);
      if (token !== loadTokenRef.current) return;

      const parsedSentences = rawText ? splitIntoSentences(rawText) : [];
      setSentences(parsedSentences);

      const hasTxt = parsedSentences.length > 0;

      let resolvedMode: PlaybackMode = preferredMode;
      if (resolvedMode === 'audio' && !hasAud && hasTxt) resolvedMode = 'tts';
      if (resolvedMode === 'tts' && !hasTxt && hasAud) resolvedMode = 'audio';
      setMode(resolvedMode);

      const startSent = Math.max(
        0,
        Math.min(opts?.sentenceIndex ?? 0, Math.max(0, parsedSentences.length - 1))
      );
      setCurrentSentenceIndex(startSent);

      // Compute chapter bounds for single-file M4B embedded chapters
      const chStart = typeof chapter.startSec === 'number' && Number.isFinite(chapter.startSec) ? chapter.startSec : 0;
      const chEnd =
        typeof chapter.endSec === 'number' && Number.isFinite(chapter.endSec) && chapter.endSec > chStart
          ? chapter.endSec
          : undefined;
      activeChapterBoundsRef.current = { startSec: chStart, endSec: chEnd };

      // 2. Prepare Audio Element (Priority: localFilePath > localBlobKey > cachedAudioKey > audioUrl)
      let audio = audioRef.current;
      if (audio) {
        if (hasAud) {
          const rawTargetRel = opts?.positionSec ?? 0;
          const skipBounds = computeChapterSkipBounds({
            chapterStartSec: chStart,
            chapterDurationSec:
              chEnd !== undefined ? Math.max(0, chEnd - chStart) : chapter.durationSec ?? 0,
            skipIntroSec: book.skipIntroSec,
            skipOutroSec: book.skipOutroSec,
          });
          // Apply per-book Skip Intro only when starting a fresh chapter near 0s
          const targetRel =
            rawTargetRel <= 0.5 && (book.skipIntroSec ?? 0) > 0
              ? Math.max(0, skipBounds.effectiveStartSec - chStart)
              : rawTargetRel;
          const targetAbs = chStart + targetRel;

          // Fast path: switching chapters inside the SAME single-file M4B -> instant zero-reload seek!
          if (mediaKey && mediaKey === loadedMediaKeyRef.current && audio.src) {
            audio.onloadedmetadata = null;
            const rawDur = Number.isFinite(audio.duration) ? audio.duration : chapter.durationSec ?? 0;
            const chDur =
              chEnd !== undefined ? Math.max(0, chEnd - chStart) : Math.max(0, rawDur - chStart);
            setDuration(chDur || chapter.durationSec || 0);
            setCurrentTime(targetRel);
            if (Number.isFinite(targetAbs) && targetAbs >= 0) {
              try {
                audio.currentTime = targetAbs;
              } catch {
                // ignore if media not yet seekable
              }
            }
          } else {
            audio.onloadedmetadata = null;
            if (activeObjectUrlRef.current) {
              URL.revokeObjectURL(activeObjectUrlRef.current);
              activeObjectUrlRef.current = null;
            }
            loadedMediaKeyRef.current = '';

            if (audioFetch.errorMsg) {
              setPlayerError(audioFetch.errorMsg);
            }

            let src = audioFetch.src;
            if (audioFetch.blob) {
              const objUrl = URL.createObjectURL(audioFetch.blob);
              activeObjectUrlRef.current = objUrl;
              src = objUrl;
            }

            const corsSafe = AudiobookAudioProcessor.isCorsSafeSource(src);
            setIsCurrentAudioCorsSafe(corsSafe);

            // Prevent Web Audio CORS-muting if switching from a DSP-attached local track to a remote non-CORS track
            if (!corsSafe && audioProcessorRef.current.isAttached()) {
              audioProcessorRef.current.dispose();
              audio.pause();
              audio.src = '';
              const fresh = new Audio();
              fresh.preload = 'metadata';
              fresh.preservesPitch = true;
              audioRef.current = fresh;
              audioProcessorRef.current.attach(fresh);
              audio = fresh;
              setAudioElVersion((v) => v + 1);
            }

            const bookAudioBaseRate = resolveEffectiveBookRates(book, settingsRef.current).playbackRate;
            const targetAudioRate = applyAutoRampBonus(
              bookAudioBaseRate,
              activeBookRef.current?.id === book.id ? autoRampBonusRef.current : 0,
              'audio'
            );

            audio.src = src;
            loadedMediaKeyRef.current = mediaKey;
            audio.defaultPlaybackRate = targetAudioRate;
            audio.playbackRate = targetAudioRate;
            audio.volume = settingsRef.current.volume;

            setCurrentTime(targetRel);
            setDuration(chEnd !== undefined ? chEnd - chStart : chapter.durationSec ?? 0);

            const targetAudioEl = audio;
            targetAudioEl.onloadedmetadata = () => {
              if (token !== loadTokenRef.current) return;
              const latestBase = resolveEffectiveBookRates(book, settingsRef.current).playbackRate;
              const latestRate = applyAutoRampBonus(
                latestBase,
                activeBookRef.current?.id === book.id ? autoRampBonusRef.current : 0,
                'audio'
              );
              targetAudioEl.defaultPlaybackRate = latestRate;
              targetAudioEl.playbackRate = latestRate;
              const rawDur = Number.isFinite(targetAudioEl.duration)
                ? targetAudioEl.duration
                : chapter.durationSec ?? 0;
              const chDur =
                chEnd !== undefined ? Math.max(0, chEnd - chStart) : Math.max(0, rawDur - chStart);
              setDuration(chDur);
              if (targetAbs > 0 && (rawDur === 0 || targetAbs < rawDur - 0.5)) {
                targetAudioEl.currentTime = targetAbs;
              }
            };
          }

          preloadNextAudioChapter(book, chIndex);
        } else {
          audio.onloadedmetadata = null;
          if (activeObjectUrlRef.current) {
            URL.revokeObjectURL(activeObjectUrlRef.current);
            activeObjectUrlRef.current = null;
          }
          loadedMediaKeyRef.current = '';
          setIsCurrentAudioCorsSafe(true);
          audio.src = '';
          setCurrentTime(0);
          setDuration(chapter.durationSec ?? 0);
        }
      }

      if (token === loadTokenRef.current) {
        setIsLoadingChapter(false);
      }

      // 3. Auto-play if requested
      if (opts?.autoPlay) {
        pushHistoryEntry(book, chIndex, resolvedMode);
        if (resolvedMode === 'audio' && audio && hasAud) {
          try {
            const playBaseRate = resolveEffectiveBookRates(book, settingsRef.current).playbackRate;
            const playAudioRate = applyAutoRampBonus(
              playBaseRate,
              activeBookRef.current?.id === book.id ? autoRampBonusRef.current : 0,
              'audio'
            );
            audio.defaultPlaybackRate = playAudioRate;
            audio.playbackRate = playAudioRate;
            audioProcessorRef.current.applyConfig({
              voiceBoost: settingsRef.current.voiceBoost,
              voiceProfile: settingsRef.current.voiceProfile,
              trimSilence: settingsRef.current.trimSilence,
              baseRate: playAudioRate,
            });
            await audio.play();
            if (token === loadTokenRef.current) {
              setIsPlaying(true);
              // Podcast smart automation: silently cache next remote episode in background
              if (book.sourceKind === 'rss' && settingsRef.current.podcastAutoCacheNext) {
                const nextCh = book.chapters[chIndex + 1];
                if (
                  nextCh &&
                  nextCh.audioUrl &&
                  !nextCh.cachedAudioKey &&
                  !nextCh.localBlobKey &&
                  !nextCh.localFilePath
                ) {
                  const nextChapterId = nextCh.id;
                  const nextAudioUrl = nextCh.audioUrl;
                  const key = cachedAudioKey(book.id, nextChapterId);
                  if (!autoCachingKeysRef.current.has(key)) {
                    autoCachingKeysRef.current.add(key);
                    void (async () => {
                      try {
                        const res = await nativeFetch(nextAudioUrl);
                        if (!res.ok) return;
                        const blob = await res.blob();
                        if (blob.size < 1024) return;
                        if (!booksRef.current.some((b) => b.id === book.id)) return;
                        await saveAudioBlob(key, blob);
                        setBooks((prev) =>
                          prev.map((b) =>
                            b.id !== book.id
                              ? b
                              : {
                                  ...b,
                                  chapters: b.chapters.map((c) =>
                                    c.id === nextChapterId ? { ...c, cachedAudioKey: key } : c
                                  ),
                                }
                          )
                        );
                      } catch {
                        // Silent background cache failure
                      } finally {
                        autoCachingKeysRef.current.delete(key);
                      }
                    })();
                  }
                }
              }
            }
          } catch {
            if (token === loadTokenRef.current) {
              setIsPlaying(false);
              setPlayerError(
                hasTxt
                  ? bi(
                      '音频流加载受限或需手动触发播放，您可点击播放重试，或切换为「TTS 文稿朗读」模式。',
                      'Audio playback is blocked or needs a manual tap — press play to retry, or switch to TTS reading.'
                    )
                  : bi(
                      '音频加载失败或网络受限，请检查网络后重试。',
                      'Failed to load audio or the network is unavailable — check your connection and retry.'
                    )
              );
            }
          }
        } else if (resolvedMode === 'tts' && hasTxt) {
          startTtsFrom(book, chIndex, chapter, parsedSentences, startSent);
        }
      }
      } catch (err) {
        if (token === loadTokenRef.current) {
          setPlayerError(
            err instanceof Error && err.message
              ? bi(`章节资源加载失败：${err.message}`, `Failed to load chapter resources: ${err.message}`)
              : bi('章节资源加载失败，请稍后重试。', 'Failed to load chapter resources, please try again later.')
          );
        }
      } finally {
        if (token === loadTokenRef.current) {
          setIsLoadingChapter(false);
        }
      }
    },
    [
      preloadNextAudioChapter,
      pushHistoryEntry,
      startTtsFrom,
      stopAllEngines,
    ]
  );

  // Ref for chapter completion callback (supports auto-next chapter & Play Queue handoff)
  const handleChapterEndedRef = useRef<
    (book: Book, chIndex: number, playMode: PlaybackMode) => void
  >(() => {});

  handleChapterEndedRef.current = (book, chIndex, playMode) => {
    recordListeningDelta(0, true);
    persistProgress(
      book.id,
      chIndex,
      playMode,
      0,
      book.chapters[chIndex]?.durationSec ?? 0,
      0,
      sentences.length,
      chIndex
    );

    // Podcast smart automation: clean up offline cache of played remote episode
    if (book.sourceKind === 'rss' && settingsRef.current.podcastAutoCleanPlayed) {
      const finishedCh = book.chapters[chIndex];
      if (finishedCh?.audioUrl && finishedCh.cachedAudioKey) {
        const keyToDelete = finishedCh.cachedAudioKey;
        const chapterId = finishedCh.id;
        void deleteAudioBlob(keyToDelete).catch(() => {});
        setBooks((prev) =>
          prev.map((b) =>
            b.id !== book.id
              ? b
              : {
                  ...b,
                  chapters: b.chapters.map((c) =>
                    c.id === chapterId ? { ...c, cachedAudioKey: undefined } : c
                  ),
                }
          )
        );
      }
    }

    if (sleepTimerRef.current.type === 'end-of-chapter') {
      setSleepTimerState({ type: 'off' });
      setSleepRemainingSec(null);
      stopAllEngines();
      showToast(bi('本章已播完，睡眠定时器已自动暂停播放', 'Chapter finished — sleep timer paused playback'), 'info');
      return;
    }

    if (chIndex + 1 < book.chapters.length) {
      const nextIdx = chIndex + 1;
      setActiveChapterIndex(nextIdx);
      autoContinueAtRef.current = Date.now();
      void loadChapterResources(book, nextIdx, playMode, {
        positionSec: 0,
        sentenceIndex: 0,
        autoPlay: true,
      });
      return;
    }

    // Current book finished -> check Play Queue for automatic handoff
    const nextQueued = playQueueRef.current[0];
    if (nextQueued) {
      const queuedBook = booksRef.current.find((b) => b.id === nextQueued.bookId);
      setPlayQueue((prev) => prev.filter((item) => item.id !== nextQueued.id));
      if (queuedBook) {
        const targetCh = Math.min(
          nextQueued.chapterIndex,
          Math.max(0, queuedBook.chapters.length - 1)
        );
        setActiveBookId(queuedBook.id);
        setActiveChapterIndex(targetCh);
        showToast(bi(`队列续播：《${queuedBook.title}》`, `Up next from queue: "${queuedBook.title}"`), 'info');
        autoContinueAtRef.current = Date.now();
        void loadChapterResources(queuedBook, targetCh, queuedBook.progress.mode, {
          positionSec: targetCh === queuedBook.progress.chapterIndex ? queuedBook.progress.positionSec : 0,
          sentenceIndex:
            targetCh === queuedBook.progress.chapterIndex ? queuedBook.progress.sentenceIndex : 0,
          autoPlay: true,
        });
        return;
      }
    }

    stopAllEngines();
    showToast(bi(`《${book.title}》全部章节已收听完毕`, `Finished all chapters of "${book.title}"`), 'success');
  };

  // Wire audio element events (with automatic exponential backoff retry for remote streams)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // Reset the 3s progress-save throttle only when the active chapter actually changes,
    // so high-frequency timeupdate ticks no longer re-arm it on every listener re-registration.
    const chapterIdentity = `${activeBookRef.current?.id ?? ''}:${activeChapterIndex}`;
    if (chapterIdentity !== activeChapterIdentityRef.current) {
      activeChapterIdentityRef.current = chapterIdentity;
      lastSavedSecRef.current = 0;
    }

    const onTimeUpdate = () => {
      const bounds = activeChapterBoundsRef.current;
      const book = activeBookRef.current;
      const absT = audio.currentTime;
      const relT = Math.max(0, absT - bounds.startSec);
      const rawDur = Number.isFinite(audio.duration) ? audio.duration : 0;
      const chDur =
        bounds.endSec !== undefined
          ? Math.max(0, bounds.endSec - bounds.startSec)
          : rawDur > 0
            ? Math.max(0, rawDur - bounds.startSec)
            : durationRef.current;

      // A-B Loop check in audio mode
      const loop = abLoopRef.current;
      if (loop.active && loop.a !== null && loop.b !== null && relT >= loop.b) {
        audio.currentTime = bounds.startSec + loop.a;
        setCurrentTime(loop.a);
        return;
      }

      // Single-file M4B embedded chapter end boundary check + Per-book Skip Outro check
      const skipBounds = book
        ? computeChapterSkipBounds({
            chapterStartSec: bounds.startSec,
            chapterDurationSec: chDur,
            skipIntroSec: book.skipIntroSec,
            skipOutroSec: book.skipOutroSec,
          })
        : { effectiveStartSec: bounds.startSec, outroTriggerSec: null };

      const hitM4bEnd = bounds.endSec !== undefined && absT >= bounds.endSec - 0.18;
      const hitSkipOutro =
        skipBounds.outroTriggerSec !== null &&
        absT >= skipBounds.outroTriggerSec &&
        !abLoopRef.current.active;

      if ((hitM4bEnd || hitSkipOutro) && !m4bChapterEndFiredRef.current) {
        m4bChapterEndFiredRef.current = true;
        if (book) {
          handleChapterEndedRef.current(book, activeChapterIndex, 'audio');
        }
        return;
      }

      setCurrentTime(relT);
      if (chDur > 0) {
        setDuration(chDur);
      }

      if (sentences.length > 0 && chDur > 0) {
        const approxIdx = Math.min(
          sentences.length - 1,
          Math.floor((relT / chDur) * sentences.length)
        );
        setCurrentSentenceIndex(approxIdx);
      }

      if (book && Math.abs(relT - lastSavedSecRef.current) >= 3) {
        lastSavedSecRef.current = relT;
        persistProgress(
          book.id,
          activeChapterIndex,
          'audio',
          relT,
          chDur,
          0,
          sentences.length
        );
      }
    };

    const onEnded = () => {
      const book = activeBookRef.current;
      if (book) {
        handleChapterEndedRef.current(book, activeChapterIndex, 'audio');
      }
    };

    const onError = () => {
      if (mode !== 'audio' || !audio.src) return;
      const isRemote = /^https?:\/\//i.test(audio.src);
      const maxRetries = Math.max(0, Math.min(3, settingsRef.current.ttsConfig?.maxRetries ?? 2));
      if (isRemote && retryCountRef.current < maxRetries) {
        retryCountRef.current += 1;
        const attempt = retryCountRef.current;
        const delayMs = attempt * 1200;
        const resumeAt = audio.currentTime || currentTimeRef.current;
        setPlayerError(
          bi(
            `网络音频流中断，${(delayMs / 1000).toFixed(1)} 秒后自动重连（第 ${attempt}/${maxRetries} 次）...`,
            `Audio stream interrupted — reconnecting in ${(delayMs / 1000).toFixed(1)}s (attempt ${attempt}/${maxRetries})...`
          )
        );
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          const target = audioRef.current;
          if (!target || !target.src) return;
          const url = target.src;
          target.src = '';
          target.src = url;
          // Setting currentTime before metadata is loaded is ignored by browsers; seek on loadedmetadata.
          const restorePosition = () => {
            target.removeEventListener('loadedmetadata', restorePosition);
            try {
              target.currentTime = resumeAt;
            } catch {
              // ignore if media not seekable yet
            }
          };
          target.addEventListener('loadedmetadata', restorePosition);
          target.load();
          void target
            .play()
            .then(() => {
              setPlayerError(null);
              setIsPlaying(true);
            })
            .catch(() => {
              setIsPlaying(false);
            });
        }, delayMs);
        return;
      }

      setIsPlaying(false);
      setPlayerError(
        canUseTts
          ? bi(
              '音频流多次重连失败（可能受网络环境影响），可点击上方切换「TTS 文本朗读」继续听书。',
              'Audio stream failed after several retries — switch to TTS reading to keep listening.'
            )
          : bi(
              '音频播放失败，请检查网络连接、音频缓存或稍后重试。',
              'Audio playback failed — check your connection, cached audio, or try again later.'
            )
      );
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [
    activeChapterIndex,
    audioElVersion,
    canUseTts,
    mode,
    persistProgress,
    sentences.length,
  ]);

  // Initial hydrate active book chapter on first mount (without autoPlay)
  useEffect(() => {
    if (hydratedRef.current || !activeBook) return;
    hydratedRef.current = true;
    const idx = Math.min(
      activeBook.progress.chapterIndex,
      Math.max(0, activeBook.chapters.length - 1)
    );
    setActiveChapterIndex(idx);
    void loadChapterResources(activeBook, idx, activeBook.progress.mode, {
      positionSec: activeBook.progress.positionSec,
      sentenceIndex: activeBook.progress.sentenceIndex,
      autoPlay: false,
    });
  }, [activeBook, loadChapterResources]);

  return {
    startTtsFrom,
    loadChapterResources,
    handleChapterEndedRef,
  };
}

export type ChapterPipeline = ReturnType<typeof useChapterPipeline>;
