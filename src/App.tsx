import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Crown,
  Download,
  FileText,
  Film,
  FolderOpen,
  Globe,
  KeyRound,
  Lock,
  Scissors,
  Sparkles,
  Users,
} from 'lucide-react';
import { useI18n } from './contexts/I18nContext';
import {
  CURRENCY_OPTIONS,
  UI_LANGUAGES,
  type CurrencyCode,
  type UiLanguage,
} from './lib/i18n';
import {
  FREE_MAX_DURATION_MINUTES,
  FREE_MONTHLY_MAX_MINUTES,
  LEGAL_LINKS,
  canExportContinuous,
  canTranslateProject,
  canUseContinuity,
  canUseDuration,
  formatRemainingMinutesLabel,
  getMonthlyUsage,
  getUserPlan,
  recordGeneratedProjectUsage,
} from './lib/planService';
import { UpgradeModal } from './components/UpgradeModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  SCENE_BATCH_SIZE,
  computeDurationMetrics,
  formatDurationBadge,
  type CharacterSheet,
  type GenerationDraft,
  type GenerationState,
  type GenerationStep,
  type LocationSheet,
  type ProjectInputParams,
  type PublicationPack,
  type SceneCard,
  type ScriptChapter,
  type StudioProject,
  type StudioTab,
  type SubtitleStyleId,
  type ThumbnailConcept,
  type VoiceName,
} from './types/studio';
import {
  generateBible,
  generateSceneImage,
  generateScenesBatch,
  generateScriptChapter,
  getErrorCode,
  translateProject,
} from './lib/studioApi';
import { buildProportionalSceneChunks } from './lib/sceneChunks';
import {
  assembleFluidScript,
  buildFullProjectTxt,
  countWords,
  dedupeSeam,
  downloadTextFile,
  formatMinutesFromWords,
  formatReadableDurationFromWords,
  reinjectAnchorsIntoScenes,
  slugifyFilename,
} from './lib/studioExport';
import { resolveLanguage } from './lib/languages';
import {
  clearGenerationDraft,
  duplicateProject,
  loadGenerationDraft,
  loadProjects,
  removeProject,
  saveGenerationDraft,
  saveProjects,
  upsertProject,
} from './lib/studioStorage';
import {
  EMPTY_OPTIONAL_KEYS,
  clearOptionalApiKeys,
  loadOptionalApiKeys,
  saveOptionalApiKeys,
  type OptionalApiKeys,
} from './lib/apiKeysStorage';
import {
  DEFAULT_VIDEO_ENGINE_ID,
  type VideoEngineId,
} from './lib/videoEngines';
import { CreateView } from './components/CreateView';
import { SheetsView } from './components/SheetsView';
import { ScriptView } from './components/ScriptView';
import { ScenesView } from './components/ScenesView';
import { MontageView } from './components/MontageView';
import { ProjectsView } from './components/ProjectsView';
import { EmptyProjectState } from './components/EmptyProjectState';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'ok' | 'err';
}

const INITIAL_GENERATION: GenerationState = {
  isRunning: false,
  isPaused: false,
  progressPercent: 0,
  currentMessage: '',
  phaseLabel: '',
  failedStep: null,
  scriptStepCurrent: 0,
  scriptStepTotal: 1,
  scriptStepLabel: '',
  sceneBatchCurrent: 0,
  sceneBatchTotal: 0,
  wordsGenerated: 0,
  targetWords: 1500,
  steps: [],
  error: null,
  errorCode: null,
};

function buildSummarySteps(
  chapterCount: number,
  doneChapters: number,
  sceneTotal: number,
  doneScenes: number
): GenerationStep[] {
  const batchesTotal = Math.max(1, Math.ceil(sceneTotal / SCENE_BATCH_SIZE));
  const batchesDone = Math.floor(doneScenes / SCENE_BATCH_SIZE);
  return [
    {
      id: 'bible',
      label: 'Fiches & plan numéroté',
      status: doneChapters > 0 || chapterCount > 0 ? 'pending' : 'pending',
      detail: `${chapterCount} ${chapterCount > 1 ? 'chapitres' : 'chapitre'}`,
    },
    {
      id: 'chapters',
      label: chapterCount === 1 ? 'Rédaction du récit complet' : `Rédaction (${chapterCount} chapitres)`,
      status: doneChapters >= chapterCount && chapterCount > 0 ? 'done' : 'pending',
      detail: `${doneChapters} / ${chapterCount}`,
    },
    {
      id: 'scenes',
      label: `Scènes (lots de ${SCENE_BATCH_SIZE})`,
      status: doneScenes >= sceneTotal && sceneTotal > 0 ? 'done' : 'pending',
      detail: `${batchesDone} / ${batchesTotal} lots`,
    },
  ];
}

export function App() {
  const { t, uiLang, setUiLang, currency, setCurrency } = useI18n();
  const [projects, setProjects] = useState<StudioProject[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    try {
      const initial = loadProjects();
      return initial[0]?.id ?? null;
    } catch {
      return null;
    }
  });
  const [savedDraft, setSavedDraft] = useState<GenerationDraft | null>(() => loadGenerationDraft());
  const [activeTab, setActiveTab] = useState<StudioTab>('creer');
  const [apiKeys, setApiKeys] = useState<OptionalApiKeys>(() => loadOptionalApiKeys());
  const [planRevision, setPlanRevision] = useState<number>(0);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState<boolean>(false);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);
  const [byokOpenSignal, setByokOpenSignal] = useState<number>(0);

  const userPlan = useMemo(
    () => getUserPlan(apiKeys),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiKeys, planRevision]
  );

  const monthlyUsage = useMemo(
    () => getMonthlyUsage(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planRevision]
  );

  const exportAllowed = canExportContinuous(userPlan);

  const [form, setForm] = useState<ProjectInputParams>(() => ({
    topic: '',
    duration: getUserPlan(loadOptionalApiKeys()) === 'free' ? FREE_MAX_DURATION_MINUTES : 10,
    sceneCountOverride: null,
    language: 'fr',
    customLanguageName: '',
    tone: 'dramatique',
    visualStyle: 'realiste',
    aspectRatio: '16:9',
    videoEngineId: DEFAULT_VIDEO_ENGINE_ID,
    nativeAudioEnabled: false,
    sourceContinuityProjectId: null,
  }));
  const [generation, setGeneration] = useState<GenerationState>(INITIAL_GENERATION);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const pausedRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const openUpgradeWithNotice = useCallback((notice?: string) => {
    setUpgradeNotice(notice ?? null);
    setUpgradeModalOpen(true);
  }, []);

  const handleFormChange = useCallback((patch: Partial<ProjectInputParams>) => {
    setForm((prev) => ({ ...prev, ...patch }));
  }, []);

  const persistDraft = useCallback((draft: GenerationDraft) => {
    setSavedDraft(draft);
    saveGenerationDraft(draft);
  }, []);

  const handlePauseGeneration = useCallback(() => {
    pausedRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    setGeneration((prev) => ({
      ...prev,
      isRunning: false,
      isPaused: true,
      currentMessage: 'Génération mise en pause. Tous les chapitres terminés sont sauvegardés.',
      error: null,
      failedStep: null,
      steps: prev.steps.map((s) => (s.status === 'active' ? { ...s, status: 'pending' } : s)),
    }));
    notify('Génération mise en pause. Vous pouvez reprendre à tout moment.');
  }, [notify]);

  const handleCancelGeneration = useCallback(() => {
    pausedRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    setGeneration(INITIAL_GENERATION);
    notify('Génération annulée. Votre texte saisi est conservé.');
  }, [notify]);

  const handleDiscardDraft = useCallback(() => {
    clearGenerationDraft();
    setSavedDraft(null);
    setGeneration(INITIAL_GENERATION);
    notify('Brouillon supprimé.');
  }, [notify]);

  const runGenerationPipeline = useCallback(
    async (existingDraft: GenerationDraft | null, options?: { autoVideo?: boolean }) => {
      const autoVideo = Boolean(options?.autoVideo);
      const activeForm = existingDraft ? existingDraft.form : form;
      const cleanTopic = activeForm.topic.trim();
      if (cleanTopic.length < 8) {
        notify(t.alerts.topicTooShort, 'err');
        return;
      }

      const durationCheck = canUseDuration(activeForm.duration, userPlan);
      if (!durationCheck.allowed) {
        const remainingLabel = formatRemainingMinutesLabel(durationCheck.remainingMinutes);
        const notice =
          durationCheck.reason === 'monthly_quota_exceeded'
            ? `Plafond mensuel du plan Gratuit atteint (${durationCheck.minutesUsed} / ${FREE_MONTHLY_MAX_MINUTES} min utilisées) — ${remainingLabel}.`
            : `${t.alerts.durationLockedFree} (${remainingLabel}).`;
        notify(notice, 'err');
        openUpgradeWithNotice(notice);
        return;
      }

      // En plan Gratuit, chaque projet reste strictement indépendant (aucun import de fiches ou résumé).
      const continuityAllowed = canUseContinuity(userPlan);
      const continuitySource =
        continuityAllowed && activeForm.sourceContinuityProjectId
          ? projects.find((p) => p.id === activeForm.sourceContinuityProjectId) ?? null
          : null;

      abortRef.current?.abort();
      pausedRef.current = false;
      const controller = new AbortController();
      abortRef.current = controller;

      const metrics = computeDurationMetrics(activeForm.duration, activeForm.sceneCountOverride);
      const resolvedLang = existingDraft
        ? {
            geminiName: existingDraft.resolvedLanguageName,
            bcp47: existingDraft.resolvedLanguageBcp47,
            rtl: existingDraft.resolvedIsRtl,
          }
        : resolveLanguage(activeForm.language, activeForm.customLanguageName);

      const updateStep = (
        stepId: string,
        status: GenerationStep['status'],
        detail?: string
      ) => {
        setGeneration((prev) => ({
          ...prev,
          steps: prev.steps.map((s) =>
            s.id === stepId ? { ...s, status, detail: detail ?? s.detail } : s
          ),
        }));
      };

      let workingDraft: GenerationDraft | null = existingDraft
        ? {
            ...existingDraft,
            completedChapters: [...existingDraft.completedChapters],
            completedScenes: [...existingDraft.completedScenes],
          }
        : null;

      let activeStepId = workingDraft ? (workingDraft.phase === 'scenes' ? 'scenes' : 'chapters') : 'bible';
      let activeStepLabel = 'Étape 1/3 : Fiches personnages';

      try {
        // 1. Bible + plan numéroté de tous les chapitres
        if (!workingDraft) {
          activeStepLabel = 'Étape 1/3 : Fiches personnages';
          setGeneration({
            isRunning: true,
            isPaused: false,
            progressPercent: 4,
            currentMessage: `Création des fiches & plan numéroté (${metrics.chapterCount} ${
              metrics.chapterCount > 1 ? 'chapitres' : 'chapitre'
            })…`,
            phaseLabel: activeStepLabel,
            failedStep: null,
            scriptStepCurrent: 0,
            scriptStepTotal: metrics.chapterCount,
            scriptStepLabel: '',
            sceneBatchCurrent: 0,
            sceneBatchTotal: 0,
            wordsGenerated: 0,
            targetWords: metrics.targetWords,
            steps: buildSummarySteps(metrics.chapterCount, 0, metrics.estimatedScenes, 0),
            error: null,
          });
          updateStep('bible', 'active');

          const bibleTopic = continuitySource
            ? `${cleanTopic}\n\n[Continuité avec « ${continuitySource.title} » : ${continuitySource.logline || continuitySource.topic}. Conserver les personnages existants : ${continuitySource.characters.map((c) => c.name).join(', ')}.]`
            : cleanTopic;

          const bible = await generateBible(
            {
              ...activeForm,
              topic: bibleTopic,
              sceneCount: metrics.estimatedScenes,
              languageName: resolvedLang.geminiName,
              languageBcp47: resolvedLang.bcp47,
            },
            controller.signal
          );

          const mergedCharacters: CharacterSheet[] = continuitySource
            ? [
                ...continuitySource.characters,
                ...bible.characters.filter(
                  (nc) =>
                    !continuitySource.characters.some(
                      (ec) => ec.name.trim().toLowerCase() === nc.name.trim().toLowerCase()
                    )
                ),
              ]
            : bible.characters;

          const mergedLocations: LocationSheet[] = continuitySource
            ? [
                ...continuitySource.locations,
                ...bible.locations.filter(
                  (nl) =>
                    !continuitySource.locations.some(
                      (el) => el.name.trim().toLowerCase() === nl.name.trim().toLowerCase()
                    )
                ),
              ]
            : bible.locations;

          const effectiveBible = {
            ...bible,
            characters: mergedCharacters,
            locations: mergedLocations,
          };

          workingDraft = {
            id: `draft-${Date.now()}`,
            updatedAt: new Date().toISOString(),
            form: {
              ...activeForm,
              topic: cleanTopic,
              sourceContinuityProjectId: continuitySource?.id ?? null,
            },
            resolvedLanguageName: resolvedLang.geminiName,
            resolvedLanguageBcp47: resolvedLang.bcp47,
            resolvedIsRtl: resolvedLang.rtl,
            bible: effectiveBible,
            completedChapters: [],
            rollingSummary: continuitySource
              ? `Suite directe de « ${continuitySource.title} ». Résumé précédent : ${(continuitySource.logline || continuitySource.topic).slice(0, 260)}`
              : '',
            assembledScript: '',
            completedScenes: [],
            totalPlannedChapters: effectiveBible.chapters.length,
            totalPlannedScenes: effectiveBible.sceneCount || metrics.estimatedScenes,
            phase: 'chapters',
          };
          persistDraft(workingDraft);

          updateStep(
            'bible',
            'done',
            `${bible.characters.length} pers. · ${bible.locations.length} lieux · ${bible.chapters.length} ch.${
              bible.modelUsed ? ` (${bible.modelUsed}${bible.elapsedSeconds ? `, ${bible.elapsedSeconds}s` : ''})` : ''
            }`
          );
        } else {
          const initialWords = countWords(workingDraft.assembledScript);
          setGeneration({
            isRunning: true,
            isPaused: false,
            progressPercent:
              workingDraft.phase === 'chapters'
                ? Math.round(
                    12 +
                      (workingDraft.completedChapters.length /
                        Math.max(1, workingDraft.totalPlannedChapters)) *
                        68
                  )
                : Math.round(
                    80 +
                      (workingDraft.completedScenes.length /
                        Math.max(1, workingDraft.totalPlannedScenes)) *
                        20
                  ),
            currentMessage: 'Reprise de la génération sauvegardée…',
            phaseLabel:
              workingDraft.phase === 'chapters'
                ? `Étape 2/3 : Script (bloc ${workingDraft.completedChapters.length + 1}/${workingDraft.totalPlannedChapters})`
                : `Étape 3/3 : Découpage des ${workingDraft.totalPlannedScenes} scènes`,
            failedStep: null,
            scriptStepCurrent:
              workingDraft.phase === 'chapters' ? workingDraft.completedChapters.length + 1 : 0,
            scriptStepTotal: workingDraft.totalPlannedChapters,
            scriptStepLabel: '',
            sceneBatchCurrent: 0,
            sceneBatchTotal: 0,
            wordsGenerated: initialWords,
            targetWords: workingDraft.bible.targetWords || metrics.targetWords,
            steps: buildSummarySteps(
              workingDraft.totalPlannedChapters,
              workingDraft.completedChapters.length,
              workingDraft.totalPlannedScenes,
              workingDraft.completedScenes.length
            ),
            error: null,
          });
          updateStep('bible', 'done', `${workingDraft.totalPlannedChapters} ch. planifiés`);
        }

        const bible = workingDraft.bible;
        const totalChapters = bible.chapters.length;
        // Plan global compact (1 ligne par chapitre) transmis à chaque appel pour éviter de dépasser le contexte
        const globalPlanLines = bible.chapters.map(
          (ch) => `${ch.index}. ${ch.title} — ${(ch.summary || ch.focus || '').slice(0, 110)}`
        );

        // 2. Génération séquentielle des chapitres (avec résumé cumulatif max 5 lignes + sauvegarde locale immédiate)
        activeStepId = 'chapters';
        updateStep('chapters', 'active', `${workingDraft.completedChapters.length} / ${totalChapters}`);

        for (let i = workingDraft.completedChapters.length; i < totalChapters; i++) {
          if (pausedRef.current || controller.signal.aborted) return;

          const outline = bible.chapters[i];
          const partTargetWords = outline.targetWords || 400;

          activeStepLabel = `Étape 2/3 : Script (bloc ${i + 1}/${totalChapters})`;
          setGeneration((prev) => ({
            ...prev,
            phaseLabel: activeStepLabel,
            scriptStepCurrent: i + 1,
            scriptStepTotal: totalChapters,
            scriptStepLabel: `${outline.title} (~${partTargetWords} mots)`,
            sceneBatchCurrent: 0,
            sceneBatchTotal: 0,
            currentMessage: `Chapitre ${i + 1} / ${totalChapters} — ${outline.title}…`,
            progressPercent: 12 + Math.round((i / Math.max(1, totalChapters)) * 68),
          }));

          const chapterRes = await generateScriptChapter(
            {
              title: bible.title,
              topic: cleanTopic,
              language: activeForm.language,
              languageName: resolvedLang.geminiName,
              languageBcp47: resolvedLang.bcp47,
              tone: activeForm.tone || 'dramatique',
              chapter: outline,
              totalChapters,
              globalPlanLines,
              characters: bible.characters,
              locations: bible.locations,
              previousTail: workingDraft.assembledScript.slice(-1000),
              rollingSummary: workingDraft.rollingSummary,
            },
            controller.signal
          );

          if (pausedRef.current || controller.signal.aborted) return;

          const cleanPart = dedupeSeam(workingDraft.assembledScript, chapterRes.text);
          const partWords = countWords(cleanPart);
          const prevAssembled: string = workingDraft.assembledScript;
          const nextAssembled: string = prevAssembled
            ? `${prevAssembled}\n\n${cleanPart}`
            : cleanPart;

          const nextChapter: ScriptChapter = {
            index: outline.index,
            title: outline.title,
            summary: outline.summary,
            targetWords: partTargetWords,
            text: cleanPart,
            wordCount: partWords,
          };

          workingDraft = {
            ...workingDraft,
            updatedAt: new Date().toISOString(),
            completedChapters: [...workingDraft.completedChapters, nextChapter],
            assembledScript: nextAssembled,
            rollingSummary: chapterRes.rollingSummary || workingDraft.rollingSummary,
            phase: i + 1 >= totalChapters ? 'scenes' : 'chapters',
          };
          persistDraft(workingDraft);

          const totalWordsSoFar = countWords(nextAssembled);
          updateStep(
            'chapters',
            i + 1 >= totalChapters ? 'done' : 'active',
            `${i + 1} / ${totalChapters} · ${totalWordsSoFar.toLocaleString('fr-FR')} mots`
          );
          setGeneration((prev) => ({
            ...prev,
            wordsGenerated: totalWordsSoFar,
            progressPercent: 12 + Math.round(((i + 1) / Math.max(1, totalChapters)) * 68),
          }));
        }

        const finalTotalWords = countWords(workingDraft.assembledScript);

        // 3. Découpage proportionnel des scènes par lots de 15 appels API
        activeStepId = 'scenes';
        const { chunks, totalDurationLabel } = buildProportionalSceneChunks({
          fullScript: workingDraft.assembledScript,
          desiredSceneCount: workingDraft.totalPlannedScenes,
          targetDurationMinutes: activeForm.duration,
        });

        const totalBatches = Math.max(1, Math.ceil(chunks.length / SCENE_BATCH_SIZE));
        const startSceneIdx = workingDraft.completedScenes.length;

        workingDraft = {
          ...workingDraft,
          totalPlannedScenes: chunks.length,
          phase: 'scenes',
        };
        persistDraft(workingDraft);

        for (let offset = startSceneIdx; offset < chunks.length; offset += SCENE_BATCH_SIZE) {
          if (pausedRef.current || controller.signal.aborted) return;

          const batchIdx = Math.floor(offset / SCENE_BATCH_SIZE) + 1;
          const slice = chunks.slice(offset, offset + SCENE_BATCH_SIZE);

          updateStep(
            'scenes',
            'active',
            `Lot ${batchIdx}/${totalBatches} (${offset + 1}–${offset + slice.length}/${chunks.length})`
          );
          activeStepLabel =
            totalBatches > 1
              ? `Étape 3/3 : Découpage des ${chunks.length} scènes (lot ${batchIdx}/${totalBatches})`
              : `Étape 3/3 : Découpage des ${chunks.length} scènes`;
          setGeneration((prev) => ({
            ...prev,
            phaseLabel: activeStepLabel,
            scriptStepCurrent: 0,
            scriptStepLabel: '',
            sceneBatchCurrent: batchIdx,
            sceneBatchTotal: totalBatches,
            currentMessage: `Découpage des scènes ${offset + 1} à ${offset + slice.length} sur ${chunks.length}…`,
            progressPercent: 80 + Math.round((offset / Math.max(1, chunks.length)) * 20),
          }));

          const batchRes = await generateScenesBatch(
            {
              visualStyle: activeForm.visualStyle,
              aspectRatio: activeForm.aspectRatio,
              characters: bible.characters,
              locations: bible.locations,
              batch: slice.map((c) => ({
                number: c.number,
                scriptExcerpt: c.scriptExcerpt,
                timecodeStart: c.timecodeStart,
                timecodeEnd: c.timecodeEnd,
              })),
            },
            controller.signal
          );

          if (pausedRef.current || controller.signal.aborted) return;

          workingDraft = {
            ...workingDraft,
            updatedAt: new Date().toISOString(),
            completedScenes: [...workingDraft.completedScenes, ...batchRes.scenes],
          };
          persistDraft(workingDraft);

          setGeneration((prev) => ({
            ...prev,
            progressPercent:
              80 + Math.round((workingDraft!.completedScenes.length / Math.max(1, chunks.length)) * 20),
          }));
        }

        updateStep('scenes', 'done', `${workingDraft.completedScenes.length} scènes prêtes`);

        let finalScenes = workingDraft.completedScenes;
        let visualsGenerated = 0;
        let visualsFallback = 0;

        if (autoVideo) {
          const hasImageKey = Boolean(apiKeys.gemini?.trim());
          if (hasImageKey) {
            finalScenes = [...workingDraft.completedScenes];
            for (let idx = 0; idx < finalScenes.length; idx++) {
              if (pausedRef.current || controller.signal.aborted) return;
              const sc = finalScenes[idx];
              if (sc.generatedImageUrl) {
                visualsGenerated += 1;
                continue;
              }
              setGeneration((prev) => ({
                ...prev,
                phaseLabel: `Étape 3/3 : Visuel scène ${idx + 1}/${finalScenes.length}`,
                currentMessage: `Génération du visuel de la scène ${String(sc.number).padStart(2, '0')}…`,
                progressPercent: 90 + Math.round(((idx + 1) / Math.max(1, finalScenes.length)) * 9),
              }));
              try {
                const imgRes = await generateSceneImage(
                  {
                    prompt: sc.imagePromptEn,
                    aspectRatio: activeForm.aspectRatio,
                  },
                  controller.signal
                );
                if (imgRes?.imageUrl) {
                  finalScenes[idx] = { ...sc, generatedImageUrl: imgRes.imageUrl };
                  visualsGenerated += 1;
                } else {
                  visualsFallback += 1;
                }
              } catch {
                // Solution de secours gratuite : la carte visuelle stylisée sera utilisée automatiquement
                visualsFallback += 1;
              }
            }
          } else {
            visualsFallback = finalScenes.length;
          }
        }

        const now = new Date().toISOString();
        const newProject: StudioProject = {
          id: `proj-${Date.now()}`,
          createdAt: now,
          updatedAt: now,
          topic: cleanTopic,
          duration: activeForm.duration,
          sceneCountTarget: finalScenes.length,
          language: activeForm.language,
          customLanguageName: activeForm.customLanguageName.trim() || undefined,
          isRtl: resolvedLang.rtl,
          tone: activeForm.tone || 'dramatique',
          visualStyle: activeForm.visualStyle,
          aspectRatio: activeForm.aspectRatio,
          title: bible.title,
          logline: bible.logline,
          hook: bible.hook,
          targetWords: bible.targetWords || metrics.targetWords,
          totalWords: finalTotalWords,
          totalDuration: totalDurationLabel || formatMinutesFromWords(finalTotalWords),
          characters: bible.characters,
          locations: bible.locations,
          chapters: workingDraft.completedChapters,
          assembledScript: workingDraft.assembledScript,
          scenes: finalScenes,
          selectedVoice: 'Charon',
          videoEngineId: activeForm.videoEngineId,
          nativeAudioEnabled: activeForm.nativeAudioEnabled,
        };

        recordGeneratedProjectUsage(activeForm.duration);
        setPlanRevision((r) => r + 1);
        clearGenerationDraft();
        setSavedDraft(null);
        setProjects((prev) => upsertProject(prev, newProject));
        setActiveProjectId(newProject.id);
        setGeneration({
          ...INITIAL_GENERATION,
          progressPercent: 100,
        });
        setActiveTab(autoVideo ? 'montage' : 'script');
        notify(
          autoVideo
            ? `Vidéo « ${newProject.title} » assemblée dans Montage (${visualsGenerated} visuel(s) IA${visualsFallback > 0 ? `, ${visualsFallback} carte(s) stylisée(s)` : ''}).`
            : `Projet « ${newProject.title} » généré : ${finalTotalWords.toLocaleString('fr-FR')} mots (~${formatReadableDurationFromWords(finalTotalWords)}).`
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        if (controller.signal.aborted || pausedRef.current) {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Une erreur est survenue pendant la génération.';
        const code = getErrorCode(err);
        setGeneration((prev) => ({
          ...prev,
          isRunning: false,
          error: message,
          errorCode: code,
          failedStep: activeStepLabel,
          steps: prev.steps.map((s) =>
            s.id === activeStepId ? { ...s, status: 'error' } : s
          ),
        }));
        notify(message, 'err');
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [
      apiKeys.gemini,
      form,
      notify,
      openUpgradeWithNotice,
      persistDraft,
      projects,
      t.alerts.durationLockedFree,
      t.alerts.topicTooShort,
      userPlan,
    ]
  );

  const handleGenerate = useCallback(() => {
    clearGenerationDraft();
    setSavedDraft(null);
    void runGenerationPipeline(null);
  }, [runGenerationPipeline]);

  const handleCreateFullVideo = useCallback(() => {
    clearGenerationDraft();
    setSavedDraft(null);
    void runGenerationPipeline(null, { autoVideo: true });
  }, [runGenerationPipeline]);

  const handleResumeGeneration = useCallback(() => {
    if (!savedDraft) return;
    setForm(savedDraft.form);
    void runGenerationPipeline(savedDraft);
  }, [savedDraft, runGenerationPipeline]);

  const handleRetryFailedStep = useCallback(() => {
    if (savedDraft) {
      void runGenerationPipeline(savedDraft);
    } else {
      void runGenerationPipeline(null);
    }
  }, [savedDraft, runGenerationPipeline]);

  const handleExportProject = useCallback(
    (project: StudioProject) => {
      if (!canExportContinuous(userPlan)) {
        openUpgradeWithNotice(
          "Le téléchargement du pack complet (.txt) est réservé aux plans Pass 7 jours, Pro Mensuel, Pro Annuel et au mode BYOK. La lecture à l'écran et la copie scène par scène restent gratuites."
        );
        return;
      }
      const filename = `${slugifyFilename(project.title)}-pack-complet.txt`;
      downloadTextFile(filename, buildFullProjectTxt(project));
      notify('Pack complet téléchargé (.txt).');
    },
    [notify, openUpgradeWithNotice, userPlan]
  );

  const handleStartSequel = useCallback(
    (projectId: string) => {
      if (!canUseContinuity(userPlan)) {
        openUpgradeWithNotice(
          'Créer une suite (Partie 2) en conservant vos personnages et votre résumé est réservé aux plans Pro et au mode BYOK.'
        );
        return;
      }
      const source = projects.find((p) => p.id === projectId);
      if (!source) return;
      setForm({
        topic: `Suite directe de « ${source.title} » (Partie 2) : poursuis l'histoire avec les mêmes personnages principaux.`,
        duration: source.duration,
        sceneCountOverride: null,
        language: source.language,
        customLanguageName: source.customLanguageName || '',
        tone: source.tone || 'dramatique',
        visualStyle: source.visualStyle,
        aspectRatio: source.aspectRatio,
        videoEngineId: source.videoEngineId || DEFAULT_VIDEO_ENGINE_ID,
        nativeAudioEnabled: Boolean(source.nativeAudioEnabled),
        sourceContinuityProjectId: source.id,
      });
      setActiveTab('creer');
      notify(`Suite préparée à partir de « ${source.title} » (fiches réutilisées).`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [notify, openUpgradeWithNotice, projects, userPlan]
  );

  const handleMergeProjects = useCallback(
    (ids: string[]) => {
      if (!canUseContinuity(userPlan)) {
        openUpgradeWithNotice(
          'La fusion de plusieurs projets est réservée aux plans Pro et au mode BYOK.'
        );
        return;
      }
      const selected = ids
        .map((id) => projects.find((p) => p.id === id))
        .filter((p): p is StudioProject => Boolean(p));
      if (selected.length < 2) return;

      const base = selected[0];
      const mergedCharacters: CharacterSheet[] = [];
      const seenChar = new Set<string>();
      const mergedLocations: LocationSheet[] = [];
      const seenLoc = new Set<string>();
      const mergedChapters: ScriptChapter[] = [];
      const mergedScenes: SceneCard[] = [];

      let chapterCursor = 1;
      let sceneCursor = 1;
      let totalDurationMin = 0;

      for (const proj of selected) {
        totalDurationMin += proj.duration;
        for (const ch of proj.characters) {
          const key = ch.name.trim().toLowerCase();
          if (!seenChar.has(key)) {
            seenChar.add(key);
            mergedCharacters.push(ch);
          }
        }
        for (const loc of proj.locations) {
          const key = loc.name.trim().toLowerCase();
          if (!seenLoc.has(key)) {
            seenLoc.add(key);
            mergedLocations.push(loc);
          }
        }
        for (const chapter of proj.chapters) {
          mergedChapters.push({ ...chapter, index: chapterCursor++ });
        }
        for (const scene of proj.scenes) {
          mergedScenes.push({ ...scene, number: sceneCursor++ });
        }
      }

      const assembledScript = assembleFluidScript(mergedChapters);
      const totalWords = countWords(assembledScript);
      const now = new Date().toISOString();
      const mergedProject: StudioProject = {
        ...base,
        id: `proj-merge-${Date.now()}`,
        createdAt: now,
        updatedAt: now,
        title: `${base.title} (+${selected.length - 1})`,
        topic: `Fusion de : ${selected.map((p) => p.title).join(' / ')}`,
        duration: Math.min(240, totalDurationMin),
        sceneCountTarget: mergedScenes.length,
        targetWords: totalWords,
        totalWords,
        totalDuration: formatMinutesFromWords(totalWords),
        characters: mergedCharacters,
        locations: mergedLocations,
        chapters: mergedChapters,
        assembledScript,
        scenes: mergedScenes,
      };

      setProjects((prev) => upsertProject(prev, mergedProject));
      setActiveProjectId(mergedProject.id);
      setActiveTab('script');
      notify(`${selected.length} projets fusionnés dans « ${mergedProject.title} ».`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [notify, openUpgradeWithNotice, projects, userPlan]
  );

  const handleApplySheets = useCallback(
    (characters: CharacterSheet[], locations: LocationSheet[]) => {
      if (!activeProject) return;
      const updatedScenes = reinjectAnchorsIntoScenes(activeProject, characters, locations);
      const updated: StudioProject = {
        ...activeProject,
        characters,
        locations,
        scenes: updatedScenes,
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) => upsertProject(prev, updated));
      notify(`Fiches réappliquées aux ${updatedScenes.length} scènes.`);
    },
    [activeProject, notify]
  );

  const handleUpdateVoice = useCallback(
    (voice: VoiceName) => {
      if (!activeProject) return;
      setProjects((prev) =>
        upsertProject(prev, { ...activeProject, selectedVoice: voice })
      );
    },
    [activeProject]
  );

  const handleSaveChapterAudio = useCallback(
    (chapterIndex: number, audioUrl: string) => {
      if (!activeProject) return;
      const updatedChapters = activeProject.chapters.map((ch) =>
        ch.index === chapterIndex ? { ...ch, audioUrl } : ch
      );
      setProjects((prev) =>
        upsertProject(prev, { ...activeProject, chapters: updatedChapters })
      );
    },
    [activeProject]
  );

  const handleSaveRegeneratedScript = useCallback(
    (chapters: ScriptChapter[], assembledScript: string, totalWords: number) => {
      if (!activeProject) return;
      setProjects((prev) =>
        upsertProject(prev, {
          ...activeProject,
          chapters,
          assembledScript,
          totalWords,
          totalDuration: formatMinutesFromWords(totalWords),
        })
      );
    },
    [activeProject]
  );

  const handleSaveSceneImage = useCallback(
    (sceneNumber: number, imageUrl: string) => {
      if (!activeProject) return;
      const updatedScenes = activeProject.scenes.map((sc) =>
        sc.number === sceneNumber ? { ...sc, generatedImageUrl: imageUrl } : sc
      );
      setProjects((prev) =>
        upsertProject(prev, { ...activeProject, scenes: updatedScenes })
      );
    },
    [activeProject]
  );

  const handleUpdateProjectVideoSettings = useCallback(
    (patch: { videoEngineId?: VideoEngineId; nativeAudioEnabled?: boolean }) => {
      if (!activeProject) return;
      setProjects((prev) =>
        upsertProject(prev, { ...activeProject, ...patch })
      );
    },
    [activeProject]
  );

  const handleUpdateSceneVideoSettings = useCallback(
    (
      sceneNumber: number,
      patch: Partial<
        Pick<
          SceneCard,
          'videoEngineOverride' | 'clipDurationSec' | 'nativeAudioOverride' | 'budgetMode'
        >
      >
    ) => {
      if (!activeProjectId) return;
      setProjects((prev) => {
        const target = prev.find((p) => p.id === activeProjectId);
        if (!target) return prev;
        const updatedScenes = target.scenes.map((sc) =>
          sc.number === sceneNumber ? { ...sc, ...patch } : sc
        );
        return upsertProject(prev, { ...target, scenes: updatedScenes });
      });
    },
    [activeProjectId]
  );

  const handleUpdateSingleScene = useCallback(
    (sceneNumber: number, patch: Partial<SceneCard>) => {
      if (!activeProjectId) return;
      setProjects((prev) => {
        const target = prev.find((p) => p.id === activeProjectId);
        if (!target) return prev;
        const updatedScenes = target.scenes.map((sc) =>
          sc.number === sceneNumber ? { ...sc, ...patch } : sc
        );
        return upsertProject(prev, {
          ...target,
          scenes: updatedScenes,
          updatedAt: new Date().toISOString(),
        });
      });
    },
    [activeProjectId]
  );

  const handleSaveThumbnailConcepts = useCallback(
    (thumbnailConcepts: ThumbnailConcept[]) => {
      if (!activeProjectId) return;
      setProjects((prev) => {
        const target = prev.find((p) => p.id === activeProjectId);
        if (!target) return prev;
        return upsertProject(prev, { ...target, thumbnailConcepts });
      });
    },
    [activeProjectId]
  );

  const handleSavePublicationPack = useCallback(
    (publicationPack: PublicationPack) => {
      if (!activeProjectId) return;
      setProjects((prev) => {
        const target = prev.find((p) => p.id === activeProjectId);
        if (!target) return prev;
        return upsertProject(prev, { ...target, publicationPack });
      });
    },
    [activeProjectId]
  );

  const handleUpdateSubtitleStyle = useCallback(
    (subtitleStyle: SubtitleStyleId) => {
      if (!activeProjectId) return;
      setProjects((prev) => {
        const target = prev.find((p) => p.id === activeProjectId);
        if (!target) return prev;
        return upsertProject(prev, { ...target, subtitleStyle });
      });
    },
    [activeProjectId]
  );

  const handleSaveApiKeys = useCallback(
    (keys: OptionalApiKeys) => {
      const ok = saveOptionalApiKeys(keys);
      const nextKeys: OptionalApiKeys = {
        gemini: keys.gemini.trim(),
        fal: keys.fal.trim(),
        runway: keys.runway.trim(),
        openai: keys.openai.trim(),
        youtubeApiKey: (keys.youtubeApiKey || '').trim(),
      };
      setApiKeys(nextKeys);
      setPlanRevision((r) => r + 1);
      notify(ok ? t.alerts.apiKeysSaved : "Impossible d'enregistrer les clés.", ok ? 'ok' : 'err');
    },
    [notify, t.alerts.apiKeysSaved]
  );

  const handleClearApiKeys = useCallback(() => {
    clearOptionalApiKeys();
    setApiKeys({ ...EMPTY_OPTIONAL_KEYS });
    setPlanRevision((r) => r + 1);
    notify(t.alerts.apiKeysCleared);
  }, [notify, t.alerts.apiKeysCleared]);

  const handleOpenProject = useCallback((id: string) => {
    setActiveProjectId(id);
    setActiveTab('script');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleDuplicateProject = useCallback(
    (id: string) => {
      setProjects((prev) => {
        const { next, copy } = duplicateProject(prev, id);
        if (copy) {
          setActiveProjectId(copy.id);
          notify(`Projet dupliqué : « ${copy.title} ».`);
        }
        return next;
      });
    },
    [notify]
  );

  const handleTranslateProject = useCallback(
    async (id: string, targetLanguageId: string, customLanguageName: string) => {
      if (!canTranslateProject(userPlan)) {
        notify(t.alerts.translateLockedFree, 'err');
        openUpgradeWithNotice(
          'La traduction de projet sans régénérer les scènes est réservée aux plans Pro et au mode BYOK.'
        );
        return;
      }
      const source = projects.find((p) => p.id === id);
      if (!source) return;
      const targetLang = resolveLanguage(targetLanguageId, customLanguageName);

      try {
        const translated = await translateProject({
          language: targetLanguageId,
          languageName: targetLang.geminiName,
          languageBcp47: targetLang.bcp47,
          title: source.title,
          logline: source.logline,
          hook: source.hook,
          chapters: source.chapters.map((ch) => ({
            index: ch.index,
            title: ch.title,
            summary: ch.summary,
            text: ch.text,
          })),
          sceneExcerpts: source.scenes.map((s) => ({
            number: s.number,
            scriptExcerpt: s.scriptExcerpt,
          })),
        });

        const excerptMap = new Map<number, string>();
        for (const item of translated.sceneExcerpts) {
          excerptMap.set(item.number, item.scriptExcerpt);
        }

        const newChapters: ScriptChapter[] = translated.chapters.map((ch, idx) => ({
          index: ch.index,
          title: ch.title,
          summary: ch.summary,
          targetWords: source.chapters[idx]?.targetWords ?? 400,
          text: ch.text,
          wordCount: ch.wordCount,
        }));
        const assembledScript = assembleFluidScript(newChapters);
        const totalWords = countWords(assembledScript);
        const now = new Date().toISOString();

        const translatedProject: StudioProject = {
          ...source,
          id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: now,
          updatedAt: now,
          language: targetLanguageId,
          customLanguageName: customLanguageName.trim() || undefined,
          isRtl: targetLang.rtl,
          title: translated.title,
          logline: translated.logline,
          hook: translated.hook,
          chapters: newChapters,
          assembledScript,
          totalWords,
          totalDuration: formatMinutesFromWords(totalWords),
          scenes: source.scenes.map((sc) => ({
            ...sc,
            scriptExcerpt: excerptMap.get(sc.number) || sc.scriptExcerpt,
          })),
        };

        setProjects((prev) => upsertProject(prev, translatedProject));
        setActiveProjectId(translatedProject.id);
        setActiveTab('script');
        notify(`Projet traduit en ${targetLang.label} (prompts visuels conservés en anglais).`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Échec de la traduction du projet.';
        notify(msg, 'err');
        throw err;
      }
    },
    [projects, notify, openUpgradeWithNotice, userPlan, t.alerts.translateLockedFree]
  );

  const handleDeleteProject = useCallback(
    (id: string) => {
      setProjects((prev) => {
        const next = removeProject(prev, id);
        if (activeProjectId === id) {
          setActiveProjectId(next[0]?.id ?? null);
        }
        return next;
      });
      notify('Projet supprimé de la sauvegarde locale.');
    },
    [activeProjectId, notify]
  );

  const navItems: Array<{
    id: StudioTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'creer', label: t.nav.create, mobileLabel: t.nav.create, icon: Sparkles },
    { id: 'fiches', label: t.nav.sheets, mobileLabel: t.nav.sheets, icon: Users },
    { id: 'script', label: t.nav.script, mobileLabel: t.nav.script, icon: FileText },
    { id: 'scenes', label: t.nav.scenes, mobileLabel: t.nav.scenes, icon: Film },
    { id: 'montage', label: t.nav.edit, mobileLabel: t.nav.edit, icon: Scissors },
    { id: 'projets', label: t.nav.projects, mobileLabel: t.nav.projects, icon: FolderOpen },
  ];

  const switchTab = (tab: StudioTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const planBadgeLabel =
    userPlan === 'pro'
      ? t.header.planPro
      : userPlan === 'byok'
        ? t.header.planByok
        : t.header.planFree;

  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      {/* Barre latérale fixe à gauche (ordinateur >= 1024px, largeur 240px, compatible RTL) */}
      <aside
        aria-label="Navigation latérale"
        className="hidden lg:flex lg:flex-col fixed inset-y-0 start-0 z-40 w-[240px] bg-surface border-e border-border-subtle px-4 py-5 justify-between gap-6"
      >
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => switchTab('creer')}
            className="w-full flex items-center gap-2.5 text-start cursor-pointer"
          >
            <span className="w-9 h-9 rounded-xl bg-crimson/95 flex items-center justify-center border border-gold/40 shrink-0">
              <Clapperboard className="w-4.5 h-4.5 text-ivory" />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight text-ivory whitespace-nowrap">
              Studio Vidéo <span className="text-gold">10+</span>
            </span>
          </button>

          <nav aria-label="Navigation principale ordinateur" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-surface-elevated text-gold border border-gold/30'
                      : 'text-stone hover:text-ivory hover:bg-surface-elevated/60 border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'projets' && projects.length > 0 && (
                    <span className="text-[11px] font-mono text-stone-dim tabular-nums">
                      {projects.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-border-subtle">
          <PWAInstallButton variant="sidebar" />

          {activeProject && (
            <button
              type="button"
              onClick={() => handleExportProject(activeProject)}
              className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                exportAllowed
                  ? 'bg-crimson hover:bg-crimson-hover text-ivory'
                  : 'border border-border-strong bg-obsidian/70 hover:border-gold/45 text-stone hover:text-ivory'
              }`}
            >
              {exportAllowed ? (
                <Download className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-gold shrink-0" />
              )}
              <span className="truncate">{t.header.packFull}</span>
              {!exportAllowed && (
                <span className="px-1 py-0.5 rounded border border-gold/50 bg-gold/10 text-[9px] font-mono uppercase text-gold shrink-0">
                  Pro
                </span>
              )}
            </button>
          )}

          <div className="space-y-2">
            <label htmlFor="sidebar-ui-lang" className="block text-[10px] font-mono uppercase tracking-wider text-stone-dim">
              {t.header.uiLanguageLabel}
            </label>
            <div dir="ltr" className="relative flex items-center">
              <Globe className="w-3.5 h-3.5 text-gold pointer-events-none absolute left-2.5" />
              <select
                id="sidebar-ui-lang"
                value={uiLang}
                onChange={(e) => setUiLang(e.target.value as UiLanguage)}
                className="w-full min-h-[40px] rounded-xl bg-obsidian border border-border-strong focus:border-gold pl-8 pr-2.5 text-xs font-mono text-ivory cursor-pointer"
              >
                {UI_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.shortLabel} — {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openUpgradeWithNotice()}
            className={`w-full min-h-[42px] inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              userPlan === 'pro' || userPlan === 'byok'
                ? 'border-gold/50 bg-gold/10 text-gold hover:bg-gold/15'
                : 'border-crimson/60 bg-crimson/15 text-ivory hover:bg-crimson/25'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {userPlan === 'byok' ? (
                <KeyRound className="w-4 h-4 text-gold shrink-0" />
              ) : (
                <Crown className="w-4 h-4 text-gold shrink-0" />
              )}
              <span>Clés API / Pro</span>
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider opacity-90">
              {planBadgeLabel}
            </span>
          </button>
        </div>
      </aside>

      {/* Enveloppe principale décalée de 240px sur ordinateur */}
      <div className="min-h-screen flex flex-col lg:ps-[240px]">
        {/* En-tête mobile (< 768px) et tablette (768px à 1023px) */}
        <header className="lg:hidden sticky top-0 z-40 bg-obsidian/94 backdrop-blur-md border-b border-border-subtle">
          <div className="max-w-7xl mx-auto px-3 sm:px-5 h-15 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => switchTab('creer')}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg bg-crimson/95 flex items-center justify-center border border-gold/40">
                <Clapperboard className="w-4 h-4 text-ivory" />
              </span>
              <span className="font-display text-base sm:text-[17px] font-semibold tracking-tight text-ivory whitespace-nowrap md:hidden lg:inline">
                Studio Vidéo <span className="text-gold">10+</span>
              </span>
              <span className="hidden md:inline lg:hidden font-display text-base font-semibold text-ivory whitespace-nowrap">
                Studio <span className="text-gold">10+</span>
              </span>
            </button>

            {/* Barre d'onglets compacte sur tablette (768px – 1023px) */}
            <nav
              aria-label="Navigation tablette"
              className="hidden md:flex items-center gap-0.5 overflow-x-auto"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchTab(item.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-surface-elevated text-gold'
                        : 'text-stone hover:text-ivory hover:bg-surface'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.mobileLabel}</span>
                    {item.id === 'projets' && projects.length > 0 && (
                      <span className="text-[10px] font-mono text-stone-dim tabular-nums">
                        {projects.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton variant="compact" />

              {/* Sélecteur compact de langue d'interface (FR / EN / ES / PT / AR) */}
              <label className="sr-only" htmlFor="ui-lang-select">
                {t.header.uiLanguageLabel}
              </label>
              <div dir="ltr" className="relative inline-flex items-center">
                <Globe className="w-3.5 h-3.5 text-gold pointer-events-none absolute left-2" />
                <select
                  id="ui-lang-select"
                  value={uiLang}
                  onChange={(e) => setUiLang(e.target.value as UiLanguage)}
                  aria-label={t.header.uiLanguageLabel}
                  className="min-h-[38px] rounded-lg bg-surface border border-border-strong focus:border-gold pl-7 pr-1.5 text-xs font-mono font-medium text-ivory cursor-pointer"
                >
                  {UI_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              {/* Bouton icône Clés API / Pro */}
              <button
                type="button"
                onClick={() => openUpgradeWithNotice()}
                aria-label="Clés API / Pro"
                title="Clés API / Pro"
                className={`relative min-h-[38px] min-w-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  userPlan === 'pro' || userPlan === 'byok'
                    ? 'border-gold/55 bg-gold/10 text-gold hover:bg-gold/15'
                    : 'border-crimson/60 bg-crimson/15 text-ivory hover:bg-crimson/25'
                }`}
              >
                {userPlan === 'byok' ? (
                  <KeyRound className="w-4 h-4 text-gold shrink-0" />
                ) : (
                  <Crown className="w-4 h-4 text-gold shrink-0" />
                )}
                {(userPlan === 'pro' || userPlan === 'byok') && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-gold"
                  />
                )}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-24 md:pb-12">
          {activeProject && activeTab !== 'creer' && activeTab !== 'projets' && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stone">
              <span className="truncate max-w-full sm:max-w-[65%] text-ivory/85">
                Projet ouvert : <strong className="font-sans font-semibold text-ivory">{activeProject.title}</strong>
              </span>
              <span className="tabular-nums text-stone-dim">
                {formatDurationBadge(activeProject.duration)} · {activeProject.aspectRatio} · {activeProject.totalWords.toLocaleString('fr-FR')} mots
              </span>
            </div>
          )}

        {activeTab === 'creer' && (
          <CreateView
            form={form}
            onChangeForm={handleFormChange}
            onGenerate={handleGenerate}
            onCreateFullVideo={handleCreateFullVideo}
            onPause={handlePauseGeneration}
            onCancel={handleCancelGeneration}
            onRetryStep={handleRetryFailedStep}
            onResume={handleResumeGeneration}
            onDiscardDraft={handleDiscardDraft}
            savedDraft={savedDraft}
            generation={generation}
            savedCount={projects.length}
            savedProjects={projects}
            monthlyUsage={monthlyUsage}
            onOpenProjects={() => switchTab('projets')}
            apiKeys={apiKeys}
            onSaveApiKeys={handleSaveApiKeys}
            onClearApiKeys={handleClearApiKeys}
            userPlan={userPlan}
            onOpenUpgrade={openUpgradeWithNotice}
            onOpenByokPanel={() => setByokOpenSignal((n) => n + 1)}
            byokOpenSignal={byokOpenSignal}
            onNotify={notify}
          />
        )}

        {activeTab === 'fiches' && (
          activeProject ? (
            <SheetsView
              project={activeProject}
              onApplySheets={handleApplySheets}
              onNotify={notify}
            />
          ) : (
            <EmptyProjectState
              tab="fiches"
              hasSavedProjects={projects.length > 0}
              onCreateProject={() => switchTab('creer')}
              onOpenProjects={() => switchTab('projets')}
            />
          )
        )}

        {activeTab === 'script' && (
          activeProject ? (
            <ScriptView
              project={activeProject}
              userPlan={userPlan}
              onOpenUpgrade={openUpgradeWithNotice}
              onUpdateVoice={handleUpdateVoice}
              onSaveChapterAudio={handleSaveChapterAudio}
              onSaveRegeneratedScript={handleSaveRegeneratedScript}
              onSavePublicationPack={handleSavePublicationPack}
              onOpenMontage={() => switchTab('montage')}
              onNotify={notify}
            />
          ) : (
            <EmptyProjectState
              tab="script"
              hasSavedProjects={projects.length > 0}
              onCreateProject={() => switchTab('creer')}
              onOpenProjects={() => switchTab('projets')}
            />
          )
        )}

        {activeTab === 'scenes' && (
          activeProject ? (
            <ScenesView
              project={activeProject}
              apiKeys={apiKeys}
              onSaveSceneImage={handleSaveSceneImage}
              onUpdateProjectVideoSettings={handleUpdateProjectVideoSettings}
              onUpdateSceneVideoSettings={handleUpdateSceneVideoSettings}
              onUpdateScene={handleUpdateSingleScene}
              onSaveThumbnailConcepts={handleSaveThumbnailConcepts}
              onNotify={notify}
            />
          ) : (
            <EmptyProjectState
              tab="scenes"
              hasSavedProjects={projects.length > 0}
              onCreateProject={() => switchTab('creer')}
              onOpenProjects={() => switchTab('projets')}
            />
          )
        )}

        {activeTab === 'montage' && (
          activeProject ? (
            <MontageView
              project={activeProject}
              apiKeys={apiKeys}
              userPlan={userPlan}
              onOpenUpgrade={openUpgradeWithNotice}
              onUpdateSubtitleStyle={handleUpdateSubtitleStyle}
              onSaveSceneImage={handleSaveSceneImage}
              onSavePublicationPack={handleSavePublicationPack}
              onSaveThumbnailConcepts={handleSaveThumbnailConcepts}
              onNotify={notify}
            />
          ) : (
            <EmptyProjectState
              tab="montage"
              hasSavedProjects={projects.length > 0}
              onCreateProject={() => switchTab('creer')}
              onOpenProjects={() => switchTab('projets')}
            />
          )
        )}

        {activeTab === 'projets' && (
          <ProjectsView
            projects={projects}
            activeProjectId={activeProjectId}
            userPlan={userPlan}
            onOpenUpgrade={openUpgradeWithNotice}
            onOpenProject={handleOpenProject}
            onDuplicateProject={handleDuplicateProject}
            onStartSequel={handleStartSequel}
            onMergeProjects={handleMergeProjects}
            onTranslateProject={handleTranslateProject}
            onDeleteProject={handleDeleteProject}
            onExportProject={handleExportProject}
            onNewProject={() => switchTab('creer')}
          />
        )}
      </main>

      {/* Pied de page international discret avec liens modifiables + sélecteur de devise */}
      <footer className="border-t border-border-subtle pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:py-6 px-4 sm:px-6 lg:px-8 text-xs text-stone-dim">
        <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>{t.footer.tagline}</span>

          <div className="flex flex-wrap items-center gap-4">
            <a
              href={LEGAL_LINKS.termsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-ivory transition-colors"
            >
              {t.footer.terms}
            </a>
            <a
              href={LEGAL_LINKS.privacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-ivory transition-colors"
            >
              {t.footer.privacy}
            </a>
            <a
              href={LEGAL_LINKS.supportUrl}
              className="hover:text-ivory transition-colors"
            >
              {t.footer.support}
            </a>

            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              aria-label={t.footer.currency}
              className="rounded-md bg-surface border border-border-subtle px-2 py-1 font-mono text-[11px] text-ivory cursor-pointer"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </footer>
      </div>

      <UpgradeModal
        open={upgradeModalOpen}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeNotice(null);
        }}
        userPlan={userPlan}
        quotaNotice={upgradeNotice}
        onPlanUpdated={() => setPlanRevision((r) => r + 1)}
        onOpenByokPanel={() => {
          setActiveTab('creer');
          setByokOpenSignal((n) => n + 1);
        }}
        onNotify={notify}
      />

      {/* Barre de navigation fixe en bas uniquement sur mobile (< 768px) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-obsidian/96 backdrop-blur-md border-t border-border-subtle pb-safe"
      >
        <div className="grid grid-cols-6 h-[64px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 px-0.5 text-[10px] leading-tight font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'text-gold'
                    : 'text-stone hover:text-ivory'
                }`}
              >
                <Icon className="w-[20px] h-[20px] shrink-0" />
                <span className="whitespace-nowrap">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 lg:translate-x-[calc(-50%+120px)] z-50 max-w-[92vw] sm:max-w-md rounded-xl border px-4 py-3 shadow-2xl flex items-center gap-2.5 text-xs sm:text-sm ${
            toast.tone === 'err'
              ? 'bg-[#1F0F12] border-crimson/60 text-ivory'
              : 'bg-surface-elevated border-gold/50 text-ivory'
          }`}
        >
          {toast.tone === 'err' ? (
            <AlertTriangle className="w-4 h-4 text-crimson-soft shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-gold shrink-0" />
          )}
          <span className="leading-snug">{toast.text}</span>
        </div>
      )}
    </div>
  );
}

export default App;
