// frontend\src\pages\DevTimerSetup\DevTimerSetup.js
import { useState, useCallback, useMemo, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  BiTrash,
  BiTime,
  BiBook,
  BiRefresh,
  BiTrendingUp,
  BiStopwatch,
  BiSave,
  BiArrowBack,
  BiEdit,
  BiCheck,
  BiX,
} from "react-icons/bi";
import {
  AGITATION_TYPES,
  processPresets,
  allStages,
  defaultAgitation,
  getProcessTypeLabel,
  PROCESS_TYPE_Q10,
  getStageName,
} from "../../../utils/timerConstants";
import {
  Q10,
  timeRatio,
  applyTemperatureToStages,
} from "../../../utils/temperatureUtils";
import {
  applyPushToStages,
  DEFAULT_PUSH_FACTOR,
  formatPushStops,
} from "../../../utils/pushPullUtils";
import api from "../../../api/api";
import { useAuth } from "../../../hooks/useAuth";
import { useInvalidateQueries } from "../../../hooks/useInvalidateQueries";
import { queryKeys } from "../../../queryClient";
import StageCard from "./StageCard";
import ScrollToTopButton from "../../../components/ScrollToTopButton";
import ConfirmModal from "../../../components/ConfirmModal";
import TimerStagesView from "../../../components/TimerStagesView";
import UnsavedChangesGuard from "../../../components/UnsavedChangesGuard";
import { useTranslation } from "react-i18next";
import HelpLink from "../../../components/HelpLink";
import { usePageTitle } from "../../../hooks/usePageTitle";
import {
  useBeforeUnload,
  useFormDirty,
} from "../../../hooks/useUnsavedChanges";
import { clearTimerRun } from "../../../utils/timerRunStorage";

const STORAGE_KEY = "photochem_devtimer_setup_v1";

const buildDefaultStages = (presetStages = {}) => {
  const result = {};
  Object.keys(allStages).forEach((key) => {
    const presetStage = presetStages[key] || {};
    result[key] = {
      ...allStages[key],
      enabled: presetStage.enabled ?? false,
      minutes: presetStage.minutes ?? 0,
      seconds: presetStage.seconds ?? 0,
      agitationType: presetStage.agitationType ?? AGITATION_TYPES.STANDARD,
      agitation:
        presetStage.agitationType !== AGITATION_TYPES.STAND
          ? presetStage.agitation
            ? { ...presetStage.agitation }
            : { ...defaultAgitation }
          : null,
    };
  });
  return result;
};

const loadSavedSetup = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.stages || !data.processType) return null;
    if (!processPresets[data.processType]) return null;

    const validStages = {};
    Object.keys(allStages).forEach((key) => {
      if (data.stages[key]) {
        validStages[key] = {
          ...allStages[key],
          ...data.stages[key],
          name: allStages[key].name,
          description: allStages[key].description,
        };
      }
    });

    return {
      processType: data.processType,
      stages: validStages,
      autoAdvance: !!data.autoAdvance,
      advanceDelay: Number(data.advanceDelay) || 5,
    };
  } catch (e) {
    console.warn("Failed to load saved DevTimer setup:", e);
    return null;
  }
};

const stagesArrayToObject = (stagesArray) => {
  const result = {};
  Object.keys(allStages).forEach((key) => {
    result[key] = {
      ...allStages[key],
      enabled: false,
      minutes: 0,
      seconds: 0,
      agitationType: AGITATION_TYPES.STANDARD,
      agitation: { ...defaultAgitation },
    };
  });
  stagesArray.forEach((stage) => {
    const key = stage.key;
    if (!key || !allStages[key]) return;
    result[key] = {
      ...allStages[key],
      enabled: true,
      minutes: stage.minutes || 0,
      seconds: stage.seconds || 0,
      agitationType: stage.agitationType || AGITATION_TYPES.STANDARD,
      agitation: stage.agitation ? { ...stage.agitation } : null,
    };
  });
  return result;
};

const stagesObjectToArray = (stagesObj) => {
  return Object.entries(stagesObj)
    .filter(([, stage]) => stage.enabled)
    .map(([key, stage]) => ({
      key,
      name: stage.name,
      description: stage.description,
      enabled: true,
      minutes: stage.minutes,
      seconds: stage.seconds,
      agitationType: stage.agitationType,
      agitation: stage.agitation,
    }));
};

const formatTime = (minutes, seconds) => {
  const m = minutes || 0;
  const s = seconds || 0;
  return `${m}:${s.toString().padStart(2, "0")}`;
};

const DevTimerSetup = () => {
  const { t } = useTranslation();

  usePageTitle("timer.setup.titles.runSetup");
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  // Сохранение пресета меняет карточку рецепта и список рецептов.
  const invalidateLists = useInvalidateQueries();
  const state = location.state || {};

  const mode = state.editPresetId
    ? "edit"
    : state.createForRecipeId
    ? "create"
    : "run";

  const recipeName = state.recipeName || null;
  const fromRecipeId = state.fromRecipeId || state.createForRecipeId || null;
  // Пресет рецепта в run-режиме: id приходит из openTimerWithFormat, чтобы
  // можно было обновить существующий пресет без лишнего запроса.
  const recipePresetId = state.presetId || null;
  const canUpdateRecipePreset = Boolean(fromRecipeId && recipePresetId);
  // Возврат — в карточку рецепта (или к списку) с сохранённым источником:
  // так «назад» в карточке возвращает к отфильтрованному списку рецептов.
  const backTarget = useCallback(
    () => [
      fromRecipeId ? `/recipes/${fromRecipeId}` : "/devchart",
      state.from ? { state: { from: state.from } } : undefined,
    ],
    [fromRecipeId, state.from]
  );

  const initialState = useMemo(() => {
    // Edit mode: этапы приходят из RecipeDetail
    if (mode === "edit" && Array.isArray(state.stages)) {
      return {
        processType: state.processType || "bw",
        stagesObj: stagesArrayToObject(state.stages),
        autoAdvance: !!state.autoAdvance,
        advanceDelay: Number(state.advanceDelay) || 5,
        baseTemp: 20,
      };
    }

    // Create mode: дефолтные этапы для типа процесса рецепта
    if (mode === "create") {
      const type = state.processType || "bw";
      const preset = processPresets[type];
      return {
        processType: type,
        stagesObj: buildDefaultStages(preset?.stages || {}),
        autoAdvance: false,
        advanceDelay: 5,
        baseTemp: 20,
      };
    }

    // Run mode: приоритет — из рецепта, потом localStorage, потом дефолт
    if (state.stages && Array.isArray(state.stages)) {
      return {
        processType: state.processType || "bw",
        stagesObj: stagesArrayToObject(state.stages),
        autoAdvance: !!state.autoAdvance,
        advanceDelay: Number(state.advanceDelay) || 5,
        baseTemp: state.baseTemp ?? 20,
      };
    }
    const saved = loadSavedSetup();
    if (saved) {
      return {
        processType: saved.processType,
        stagesObj: saved.stages,
        autoAdvance: saved.autoAdvance,
        advanceDelay: saved.advanceDelay,
        baseTemp: 20,
      };
    }
    const bwPreset = processPresets["bw"];
    return {
      processType: "bw",
      stagesObj: buildDefaultStages(bwPreset?.stages || {}),
      autoAdvance: false,
      advanceDelay: 5,
      baseTemp: 20,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [processType, setProcessType] = useState(initialState.processType);
  const [originalStages, setOriginalStages] = useState(initialState.stagesObj);
  const [stages, setStages] = useState(initialState.stagesObj);
  const [autoAdvance, setAutoAdvance] = useState(initialState.autoAdvance);
  const [advanceDelay, setAdvanceDelay] = useState(initialState.advanceDelay);
  const [errors, setErrors] = useState({});
  const [showResetModal, setShowResetModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showPresetsModal, setShowPresetsModal] = useState(false);
  const [showSavePresetModal, setShowSavePresetModal] = useState(false);
  const [savePresetMode, setSavePresetMode] = useState("new");
  const [newPresetName, setNewPresetName] = useState("");
  const [presetToDelete, setPresetToDelete] = useState(null);
  const [editingPresetId, setEditingPresetId] = useState(null);
  const [editingPresetName, setEditingPresetName] = useState("");
  const [isRenamingPreset, setIsRenamingPreset] = useState(false);

  const [baseTemp, setBaseTemp] = useState(initialState.baseTemp);
  const [targetTemp, setTargetTemp] = useState(initialState.baseTemp);
  const [applyToAll, setApplyToAll] = useState(false);
  const [correctionApplied, setCorrectionApplied] = useState(false);
  const [showTempPanel, setShowTempPanel] = useState(false);
  // Push/pull: стопы и коэффициент на стоп. Влияет только на этап проявителя.
  const [pushStops, setPushStops] = useState(0);
  const [pushFactor, setPushFactor] = useState(String(DEFAULT_PUSH_FACTOR));
  const [pushApplied, setPushApplied] = useState(false);
  const [showPushPanel, setShowPushPanel] = useState(false);

  // Личные пресеты (без recipe) доступны только авторизованным в ручном
  // run-режиме: из рецепта тип процесса фиксирован, чужие этапы туда не мешаем.
  const personalPresetsQuery = useQuery({
    queryKey: queryKeys.timerPresets,
    queryFn: async ({ signal }) => {
      const { data } = await api.get("/timer-presets/", { signal });
      return (data || []).filter((preset) => !preset.recipe);
    },
    enabled: isAuthenticated && mode === "run" && !recipeName,
  });
  const personalPresets = personalPresetsQuery.data || [];

  // Несохранённые этапы в edit/create-режиме (например, после «Редактировать»
  // в карточке рецепта) не должны теряться при уходе со страницы.
  const setupSnapshot = useMemo(
    () => ({ processType, stages, autoAdvance, advanceDelay }),
    [processType, stages, autoAdvance, advanceDelay]
  );
  const { isDirty, resetDirty, shouldBlock } = useFormDirty(setupSnapshot, {
    enabled: mode === "edit" || mode === "create",
  });
  useBeforeUnload(isDirty);

  // localStorage — только в run-режиме и только если не из рецепта
  useEffect(() => {
    if (mode !== "run" || recipeName) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ processType, stages, autoAdvance, advanceDelay })
      );
    } catch (e) {
      console.warn("Failed to save DevTimer setup:", e);
    }
  }, [mode, processType, stages, autoAdvance, advanceDelay, recipeName]);

  const validateStageParams = useCallback((stagesToValidate) => {
    const newErrors = {};

    Object.entries(stagesToValidate).forEach(([stageKey, stage]) => {
      if (!stage.enabled) return;

      const stageErrors = [];
      const totalSeconds = stage.minutes * 60 + stage.seconds;

      if (totalSeconds === 0) {
        stageErrors.push(t("timer.setup.errors.stageDuration"));
      }
      if (stage.minutes < 0 || stage.minutes > 120) {
        stageErrors.push(t("timer.setup.errors.minutesRange"));
      }
      if (stage.seconds < 0 || stage.seconds > 59) {
        stageErrors.push(t("timer.setup.errors.secondsRange"));
      }

      if (stage.agitationType === AGITATION_TYPES.STANDARD && stage.agitation) {
        const { agitation } = stage;
        if (totalSeconds < 180) {
          if (agitation.firstMinute || agitation.lastMinute) {
            stageErrors.push(
              t("timer.setup.errors.agitationShort")
            );
          }
        }
        if (agitation.interval < 5 || agitation.interval > 300) {
          stageErrors.push(t("timer.setup.errors.agitationInterval"));
        }
        if (agitation.duration < 3 || agitation.duration > 60) {
          stageErrors.push(t("timer.setup.errors.agitationDuration"));
        }
        if (
          agitation.interval &&
          agitation.duration &&
          agitation.duration > agitation.interval
        ) {
          stageErrors.push(t("timer.setup.errors.agitationDurationGtInterval"));
        }
      }

      if (stageErrors.length > 0) {
        newErrors[stageKey] = stageErrors;
      }
    });

    return newErrors;
  }, [t]);

  // Общая проверка перед запуском/сохранением: возвращает включённые этапы
  // или null, если этапов нет или в них есть ошибки (тосты уже показаны).
  const collectValidStages = useCallback(() => {
    const enabledStages = stagesObjectToArray(stages);

    if (enabledStages.length === 0) {
      toast.error(t("timer.setup.selectStageError"));
      return null;
    }

    const validationErrors = validateStageParams(stages);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      Object.entries(validationErrors).forEach(([stageKey, errs]) => {
        const stageName =
          getStageName(stageKey, allStages[stageKey]?.name) ||
          t("timer.setup.stageFallback", { key: stageKey });
        toast.error(`${stageName}: ${errs.join("; ")}`, { autoClose: 5000 });
      });
      return null;
    }

    return enabledStages;
  }, [stages, validateStageParams, t]);

  const initializeStages = useCallback((type) => {
    const preset = processPresets[type];
    return buildDefaultStages(preset?.stages || {});
  }, []);

  const handleProcessTypeChange = useCallback(
    (type) => {
      const newStages = initializeStages(type);
      setProcessType(type);
      setStages(newStages);
      setOriginalStages(newStages);
      setCorrectionApplied(false);
      setErrors({});
    },
    [initializeStages]
  );

  const handleChange = useCallback((stageKey, field, value) => {
    setStages((prev) => ({
      ...prev,
      [stageKey]: { ...prev[stageKey], [field]: value },
    }));
  }, []);

  const handleAgitationChange = useCallback((stageKey, field, value) => {
    setStages((prev) => {
      const stage = prev[stageKey];
      const newAgitation = { ...(stage.agitation || {}) };
      if (value === null || value === "") {
        delete newAgitation[field];
        if (Object.keys(newAgitation).length === 0) {
          return { ...prev, [stageKey]: { ...stage, agitation: null } };
        }
      } else {
        newAgitation[field] = value;
      }
      return { ...prev, [stageKey]: { ...stage, agitation: newAgitation } };
    });
  }, []);

  const handleAgitationTypeChange = useCallback((stageKey, value) => {
    setStages((prev) => {
      const currentStage = prev[stageKey];
      let newAgitation = null;
      if (value === AGITATION_TYPES.ROTARY) {
        newAgitation = { duration: 10 };
      } else if (value === AGITATION_TYPES.STANDARD) {
        newAgitation = { ...defaultAgitation };
      }
      return {
        ...prev,
        [stageKey]: {
          ...currentStage,
          agitationType: value,
          agitation: newAgitation,
        },
      };
    });
  }, []);

  const toggleStage = useCallback((stageKey) => {
    setStages((prev) => ({
      ...prev,
      [stageKey]: { ...prev[stageKey], enabled: !prev[stageKey].enabled },
    }));
  }, []);

  const confirmResetStages = useCallback(() => {
    const fresh = initializeStages("bw");
    setProcessType("bw");
    setStages(fresh);
    setOriginalStages(fresh);
    setAutoAdvance(false);
    setAdvanceDelay(5);
    setBaseTemp(20);
    setTargetTemp(20);
    setCorrectionApplied(false);
    setApplyToAll(false);
    setErrors({});
    setShowResetModal(false);
    toast.info(t("timer.setup.resetToPresetToast"));
  }, [initializeStages, t]);

  // Обе коррекции считаем от исходных этапов: если применить push после
  // температурной, вторая не должна «забыть» первую.
  const buildCorrectedStages = useCallback(() => {
    const q10 = PROCESS_TYPE_Q10[processType] || Q10.bw;
    let arr = stagesObjectToArray(originalStages);
    if (baseTemp !== targetTemp) {
      arr = applyTemperatureToStages(arr, baseTemp, targetTemp, {
        q10,
        onlyDeveloper: !applyToAll,
      });
    }
    if (pushStops) {
      arr = applyPushToStages(arr, pushStops, parseFloat(pushFactor), {
        onlyDeveloper: !applyToAll,
      });
    }
    return arr;
  }, [
    originalStages,
    baseTemp,
    targetTemp,
    applyToAll,
    processType,
    pushStops,
    pushFactor,
  ]);

  const handleApplyCorrection = useCallback(() => {
    if (baseTemp === targetTemp && !pushStops) {
      toast.info(t("timer.setup.tempEqualToast"));
      return;
    }
    setStages(stagesArrayToObject(buildCorrectedStages()));
    setCorrectionApplied(baseTemp !== targetTemp);
    setPushApplied(Boolean(pushStops));
    toast.success(
      t("timer.setup.tempAdjustedToast", {
        from: baseTemp,
        to: targetTemp,
      })
    );
  }, [buildCorrectedStages, baseTemp, targetTemp, pushStops, t]);

  const handleApplyPush = useCallback(() => {
    if (!pushStops) {
      toast.info(t("timer.setup.push.noneToast"));
      return;
    }
    setStages(stagesArrayToObject(buildCorrectedStages()));
    setCorrectionApplied(baseTemp !== targetTemp);
    setPushApplied(true);
    toast.success(
      t("timer.setup.push.appliedToast", { stops: formatPushStops(pushStops) })
    );
  }, [buildCorrectedStages, baseTemp, targetTemp, pushStops, t]);

  const handleResetCorrection = useCallback(() => {
    setStages(originalStages);
    setCorrectionApplied(false);
    setPushApplied(false);
    setTargetTemp(baseTemp);
    setPushStops(0);
    toast.info(t("timer.setup.tempCanceledToast"));
  }, [originalStages, baseTemp, t]);

  const tempPreview = useMemo(() => {
    if (baseTemp === targetTemp) return null;
    const q10 = PROCESS_TYPE_Q10[processType] || Q10.bw;
    const ratio = timeRatio(baseTemp, targetTemp, q10);
    const devStage =
      originalStages.developer ||
      originalStages.firstDeveloper;
    if (!devStage || !devStage.enabled) return null;
    const totalSeconds =
      (devStage.minutes || 0) * 60 + (devStage.seconds || 0);
    const newTotal = Math.round(totalSeconds * ratio);
    return {
      ratio: ratio.toFixed(2),
      from: formatTime(devStage.minutes, devStage.seconds),
      to: formatTime(Math.floor(newTotal / 60), newTotal % 60),
    };
  }, [originalStages, baseTemp, targetTemp, processType]);

  const startProcess = useCallback(() => {
    const enabledStages = collectValidStages();
    if (!enabledStages) return;

    // Новый процесс начинается с чистого листа — старый снимок из
    // sessionStorage не должен предлагаться к продолжению.
    clearTimerRun();
    navigate("/timer", {
      state: {
        stages: enabledStages,
        autoAdvance,
        advanceDelay,
        processType,
      },
    });
  }, [collectValidStages, autoAdvance, advanceDelay, processType, navigate]);

  const showSavePresetError = useCallback(
    (error) => {
      console.error("Ошибка сохранения пресета:", error);
      const errs = error.response?.data;
      if (errs && typeof errs === "object") {
        const firstError = Object.values(errs)[0];
        toast.error(
          Array.isArray(firstError) ? firstError[0] : String(firstError)
        );
      } else {
        toast.error(t("timer.setup.saveError"));
      }
    },
    [t]
  );

  const handleSavePreset = useCallback(async () => {
    const enabledStages = collectValidStages();
    if (!enabledStages) return;

    const payload = {
      name: recipeName || t("timer.setup.defaultPresetName"),
      process_type: processType,
      stages: enabledStages,
      auto_advance: autoAdvance,
      advance_delay: advanceDelay,
    };

    setIsSaving(true);
    try {
      if (mode === "edit") {
        await api.put(`/timer-presets/${state.editPresetId}/`, payload);
        toast.success(t("timer.setup.stagesSaved"));
      } else if (mode === "create") {
        payload.recipe = state.createForRecipeId;
        await api.post("/timer-presets/", payload);
        toast.success(t("timer.setup.stagesCreated"));
      }
      invalidateLists(queryKeys.recipes);
      resetDirty();
      navigate(...backTarget());
    } catch (error) {
      showSavePresetError(error);
    } finally {
      setIsSaving(false);
    }
  }, [
    collectValidStages,
    autoAdvance,
    advanceDelay,
    processType,
    mode,
    state.editPresetId,
    state.createForRecipeId,
    recipeName,
    navigate,
    invalidateLists,
    resetDirty,
    backTarget,
    showSavePresetError,
    t,
  ]);

  const openSavePresetModal = useCallback(() => {
    setSavePresetMode("new");
    setNewPresetName(t("timer.setup.defaultPresetName"));
    setShowSavePresetModal(true);
  }, [t]);

  const closeSavePresetModal = useCallback(() => {
    if (isSaving) return;
    setShowSavePresetModal(false);
  }, [isSaving]);

  const handleSaveAsPreset = useCallback(async () => {
    const enabledStages = collectValidStages();
    if (!enabledStages) return;

    const updateRecipePreset =
      savePresetMode === "recipe" && canUpdateRecipePreset;
    const trimmedName = newPresetName.trim();

    if (!updateRecipePreset && !trimmedName) {
      toast.error(t("timer.setup.savePresetModal.nameRequired"));
      return;
    }

    const payload = {
      name: updateRecipePreset
        ? recipeName || t("timer.setup.defaultPresetName")
        : trimmedName,
      process_type: processType,
      stages: enabledStages,
      auto_advance: autoAdvance,
      advance_delay: advanceDelay,
    };

    setIsSaving(true);
    try {
      if (updateRecipePreset) {
        await api.put(`/timer-presets/${recipePresetId}/`, payload);
      } else {
        await api.post("/timer-presets/", payload);
      }
      invalidateLists(queryKeys.recipes, queryKeys.timerPresets);
      setShowSavePresetModal(false);
      toast.success(t("timer.setup.presetSaved"));
    } catch (error) {
      showSavePresetError(error);
    } finally {
      setIsSaving(false);
    }
  }, [
    collectValidStages,
    savePresetMode,
    canUpdateRecipePreset,
    newPresetName,
    recipeName,
    processType,
    autoAdvance,
    advanceDelay,
    recipePresetId,
    invalidateLists,
    showSavePresetError,
    t,
  ]);

  const handleLoadPreset = useCallback(
    (preset) => {
      const loadedStages = stagesArrayToObject(preset.stages || []);
      setProcessType(preset.process_type);
      setStages(loadedStages);
      setOriginalStages(loadedStages);
      setAutoAdvance(!!preset.auto_advance);
      setAdvanceDelay(Number(preset.advance_delay) || 5);
      setCorrectionApplied(false);
      setPushApplied(false);
      setTargetTemp(baseTemp);
      setPushStops(0);
      setErrors({});
      toast.success(
        t("timer.setup.presets.loadedToast", { name: preset.name })
      );
    },
    [baseTemp, t]
  );

  const handleDeletePreset = useCallback(async () => {
    if (!presetToDelete) return;

    try {
      await api.delete(`/timer-presets/${presetToDelete.id}/`);
      if (editingPresetId === presetToDelete.id) {
        setEditingPresetId(null);
        setEditingPresetName("");
      }
      invalidateLists(queryKeys.timerPresets);
      setPresetToDelete(null);
      toast.success(t("timer.setup.presets.deletedToast"));
    } catch (error) {
      console.error("Ошибка удаления пресета:", error);
      toast.error(t("timer.setup.presets.deleteError"));
    }
  }, [presetToDelete, editingPresetId, invalidateLists, t]);

  const startRenamePreset = useCallback((preset) => {
    setEditingPresetId(preset.id);
    setEditingPresetName(preset.name || "");
  }, []);

  const cancelRenamePreset = useCallback(() => {
    if (isRenamingPreset) return;
    setEditingPresetId(null);
    setEditingPresetName("");
  }, [isRenamingPreset]);

  const handleRenamePreset = useCallback(
    async (preset) => {
      const trimmedName = editingPresetName.trim();

      if (!trimmedName) {
        toast.error(t("timer.setup.savePresetModal.nameRequired"));
        return;
      }

      if (trimmedName === preset.name) {
        setEditingPresetId(null);
        setEditingPresetName("");
        return;
      }

      setIsRenamingPreset(true);
      try {
        await api.patch(`/timer-presets/${preset.id}/`, {
          name: trimmedName,
        });
        queryClient.setQueryData(queryKeys.timerPresets, (old) =>
          (old || []).map((item) =>
            item.id === preset.id ? { ...item, name: trimmedName } : item
          )
        );
        invalidateLists(queryKeys.timerPresets);
        setEditingPresetId(null);
        setEditingPresetName("");
        toast.success(t("timer.setup.presets.renamedToast"));
      } catch (error) {
        console.error("Ошибка переименования пресета:", error);
        toast.error(t("timer.setup.presets.renameError"));
      } finally {
        setIsRenamingPreset(false);
      }
    },
    [editingPresetName, queryClient, invalidateLists, t]
  );

  const closePresetsModal = useCallback(() => {
    if (isRenamingPreset) return;
    setShowPresetsModal(false);
    setEditingPresetId(null);
    setEditingPresetName("");
  }, [isRenamingPreset]);

  const handleCancel = () => {
    resetDirty();
    navigate(...backTarget());
  };

  const getStageGroups = useCallback(() => {
    const groups = {
      main: processType.includes("bw")
        ? ["preSoak", "developer", "stopBath", "fixer"]
        : ["preSoak"],
      bwReversal: [
        "washAfterFix",
        "bleach",
        "reexposure",
        "redevelopment",
        "secondFixer",
      ],
      wash: ["wash"],
      e6: [
        "firstDeveloper",
        "wash",
        "reversalBath",
        "colorDeveloper",
        "preBleach",
      ],
      c41: ["developer", "bleach", "wash", "fixer"],
      final: ["hypoClear", "finalWash", "stabilizer", "wettingAgent"],
    };

    const visibleGroups = [];
    visibleGroups.push({
      title: t("timer.setup.groups.main"),
      stages: groups.main.filter((key) => stages[key]),
    });
    if (processType === "bw") {
      visibleGroups.push({
        title: null,
        stages: groups.wash.filter((key) => stages[key]),
      });
    }
    if (processType === "bw_reversal") {
      visibleGroups.push({
        title: t("timer.setup.groups.reversal"),
        stages: groups.bwReversal.filter((key) => stages[key]),
      });
    }
    if (processType === "e6") {
      visibleGroups.push({
        title: t("timer.setup.groups.e6"),
        stages: groups.e6.filter((key) => stages[key]),
      });
    }
    if (processType === "c41") {
      visibleGroups.push({
        title: t("timer.setup.groups.c41"),
        stages: groups.c41.filter((key) => stages[key]),
      });
    }
    visibleGroups.push({
      title: t("timer.setup.groups.final"),
      stages: groups.final.filter((key) => stages[key]),
    });
    return visibleGroups;
  }, [stages, processType, t]);

  const stageGroups = useMemo(() => getStageGroups(), [getStageGroups]);

  const getTitle = () => {
    if (mode === "edit") {
      return recipeName
        ? t("timer.setup.titles.editWith", { name: recipeName })
        : t("timer.setup.titles.edit");
    }
    if (mode === "create") {
      return recipeName
        ? t("timer.setup.titles.createWith", { name: recipeName })
        : t("timer.setup.titles.create");
    }
    return t("timer.setup.titles.runSetup");
  };

  return (
    <div className="container py-4">
      <h1 className="mb-3">
        <BiStopwatch className="me-2" />
        {getTitle()}
        <HelpLink article="timer" />
      </h1>

      {/* Баннер: из рецепта (только в run-режиме) */}
      {mode === "run" && recipeName && (
        <div className="alert alert-info d-flex align-items-center mb-3">
          <BiBook className="me-2" size="1.3em" />
          <div>
            <strong>{t("timer.setup.banners.fromRecipeTitle")}</strong>{" "}
            {recipeName}
            <div className="small mt-1">
              {t("timer.setup.banners.fromRecipeText")}
            </div>
          </div>
        </div>
      )}

      {/* Info-баннер в режиме edit */}
      {mode === "edit" && (
        <div className="alert alert-secondary d-flex align-items-start mb-3">
          <BiTime className="me-2 mt-1 flex-shrink-0" />
          <div className="small">
            {t("timer.setup.banners.editInfo")}
          </div>
        </div>
      )}

      {/* Info-баннер в режиме create */}
      {mode === "create" && (
        <div className="alert alert-secondary d-flex align-items-start mb-3">
          <BiTime className="me-2 mt-1 flex-shrink-0" />
          <div className="small">
            {t("timer.setup.banners.createInfo")}
          </div>
        </div>
      )}

      {/* Тип процесса — только в run-режиме */}
      {mode === "run" && !recipeName && (
        <div className="card mb-4">
          <div className="card-header">
            <h5 className="mb-0">{t("timer.setup.processType")}</h5>
          </div>
          <div className="card-body">
            <div className="d-flex flex-wrap gap-2 mb-3">
              {Object.entries(processPresets).map(([key]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn ${
                    processType === key ? "btn-primary" : "btn-outline-primary"
                  }`}
                  onClick={() => handleProcessTypeChange(key)}
                >
                  {getProcessTypeLabel(t, key)}
                </button>
              ))}
            </div>
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-danger d-flex align-items-center gap-1"
                onClick={() => setShowResetModal(true)}
                title={t("timer.setup.resetTitle")}
              >
                <BiTrash />
                <span className="d-none d-sm-inline">{t("timer.setup.reset")}</span>
                <span className="d-inline d-sm-none">{t("timer.setup.resetShort")}</span>
              </button>
              {isAuthenticated && (
                <button
                  type="button"
                  id="timer-open-presets"
                  className="btn btn-sm btn-outline-primary d-flex align-items-center gap-1"
                  onClick={() => setShowPresetsModal(true)}
                >
                  <BiSave />
                  {t("timer.setup.presets.open")}
                  {personalPresets.length > 0 && (
                    <span className="badge badge-soft-primary">
                      {personalPresets.length}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* В режимах edit/create — бейдж типа (read-only) */}
      {(mode === "edit" || mode === "create") && (
        <div className="mb-4">
          <span className="text-muted small me-2">
            {t("timer.setup.processTypeLabel")}
          </span>
          <span className="badge badge-soft-primary">
            {getProcessTypeLabel(t, processType)}
          </span>
        </div>
      )}

      {/* Температурная коррекция — только в run-режиме */}
      {mode === "run" && (
        <div className="card mb-4">
          <div
            className="card-header d-flex justify-content-between align-items-center"
            style={{ cursor: "pointer" }}
            onClick={() => setShowTempPanel((v) => !v)}
          >
            <h5 className="mb-0">
              <BiTime className="me-2" />
              {t("timer.setup.temperature.title")}
              {correctionApplied && (
                <span className="badge badge-soft-success ms-2">
                  {t("timer.setup.temperature.applied")}
                </span>
              )}
            </h5>
            <span className="text-muted small">
              {showTempPanel
                ? t("timer.setup.temperature.collapse")
                : t("timer.setup.temperature.expand")}
            </span>
          </div>
          {showTempPanel && (
            <div className="card-body">
              <div className="row g-3 align-items-end">
                <div className="col-12 col-sm-6 col-md-4">
                  <label className="form-label small text-muted mb-1">
                    {t("timer.setup.temperature.base")}
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    value={baseTemp}
                    onChange={(e) =>
                      setBaseTemp(parseFloat(e.target.value) || 0)
                    }
                    min="1"
                    max="60"
                    step="0.5"
                  />
                </div>
                <div className="col-12 col-sm-6 col-md-4">
                  <label className="form-label small text-muted mb-1">
                    {t("timer.setup.temperature.your")}
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    value={targetTemp}
                    onChange={(e) =>
                      setTargetTemp(parseFloat(e.target.value) || 0)
                    }
                    min="1"
                    max="60"
                    step="0.5"
                  />
                </div>
                <div className="col-12 col-md-4 d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-success flex-grow-1"
                    onClick={handleApplyCorrection}
                    disabled={baseTemp === targetTemp}
                  >
                    {t("timer.setup.temperature.apply")}
                  </button>
                  {correctionApplied && (
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={handleResetCorrection}
                    >
                      <BiRefresh className="me-1" />
                      {t("timer.setup.temperature.reset")}
                    </button>
                  )}
                </div>

                {tempPreview && !correctionApplied && (
                  <div className="col-12">
                    <div className="alert alert-light border mb-0 small">
                      {t("timer.setup.temperature.developer")}{" "}
                      <strong>{tempPreview.from}</strong> →{" "}
                      <strong>{tempPreview.to}</strong> (×{tempPreview.ratio})
                    </div>
                  </div>
                )}

                <div className="col-12">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="applyToAll"
                      checked={applyToAll}
                      onChange={(e) => setApplyToAll(e.target.checked)}
                    />
                    <label className="form-check-label" htmlFor="applyToAll">
                      {t("timer.setup.temperature.allStages")}
                    </label>
                    <div className="form-text">
                      {t("timer.setup.temperature.hint")}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Push/pull — только в run-режиме */}
      {mode === "run" && (
        <div className="card mb-4" id="timer-push-pull">
          <div
            className="card-header d-flex justify-content-between align-items-center"
            style={{ cursor: "pointer" }}
            onClick={() => setShowPushPanel((v) => !v)}
          >
            <h5 className="mb-0">
              <BiTrendingUp className="me-2" />
              {t("timer.setup.push.title")}
              {pushApplied && (
                <span className="badge badge-soft-success ms-2">
                  {t("timer.setup.push.applied")}
                </span>
              )}
            </h5>
            <span className="text-muted small">
              {showPushPanel
                ? t("timer.setup.push.collapse")
                : t("timer.setup.push.expand")}
            </span>
          </div>
          {showPushPanel && (
            <div className="card-body">
              <div className="row g-3 align-items-end">
                <div className="col-12 col-sm-6 col-md-4">
                  <label className="form-label small text-muted mb-1" htmlFor="push-stops">
                    {t("timer.setup.push.stops")}
                  </label>
                  <input
                    id="push-stops"
                    type="number"
                    className="form-control"
                    value={pushStops}
                    onChange={(e) => setPushStops(parseInt(e.target.value, 10) || 0)}
                    min="-5"
                    max="5"
                    step="1"
                  />
                </div>
                <div className="col-12 col-sm-6 col-md-4">
                  <label className="form-label small text-muted mb-1" htmlFor="push-factor">
                    {t("timer.setup.push.factor")}
                  </label>
                  <input
                    id="push-factor"
                    type="number"
                    className="form-control"
                    value={pushFactor}
                    onChange={(e) => setPushFactor(e.target.value)}
                    min="1.01"
                    max="2"
                    step="0.05"
                    aria-describedby="push-factor-hint"
                  />
                </div>
                <div className="col-12 col-md-4 d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-success flex-grow-1"
                    onClick={handleApplyPush}
                    disabled={!pushStops}
                  >
                    {t("timer.setup.push.apply")}
                  </button>
                  {pushApplied && (
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={handleResetCorrection}
                    >
                      <BiRefresh className="me-1" />
                      {t("timer.setup.push.reset")}
                    </button>
                  )}
                </div>
              </div>
              <div id="push-factor-hint" className="form-text mt-2">
                {t("timer.setup.push.factorHint")}
              </div>

              {pushStops !== 0 && (
                <div className="alert alert-light border mt-3 mb-0 small">
                  {t("timer.setup.push.hint", {
                    stops: formatPushStops(pushStops),
                    factor: pushFactor,
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Автопереход */}
      <div className="card mb-4">
        <div className="card-header">
          <h5>{t("timer.setup.extra.title")}</h5>
        </div>
        <div className="card-body">
          <div className="row">
            <div className="col-md-6">
              <div className="form-check form-switch">
                <input
                  className="form-check-input"
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={() => setAutoAdvance(!autoAdvance)}
                />
                <label className="form-check-label h5 mb-0 ms-2">
                  {t("timer.setup.extra.autoAdvance")}
                </label>
              </div>
            </div>
            {autoAdvance && (
              <div className="col-md-6">
                <label className="form-label">{t("timer.setup.extra.delay")}</label>
                <input
                  type="number"
                  className="form-control"
                  value={advanceDelay}
                  onChange={(e) =>
                    setAdvanceDelay(Math.max(1, parseInt(e.target.value) || 5))
                  }
                  min="1"
                  inputMode="numeric"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Этапы */}
      {stageGroups.map((group, index) => (
        <div key={index}>
          {group.title && <h2 className="mb-4">{group.title}</h2>}
          {group.stages.map((stageKey) => (
            <StageCard
              key={stageKey}
              stageKey={stageKey}
              params={stages[stageKey]}
              toggleStage={toggleStage}
              handleChange={handleChange}
              handleAgitationChange={handleAgitationChange}
              handleAgitationTypeChange={handleAgitationTypeChange}
              errors={errors}
            />
          ))}
        </div>
      ))}

      {/* Кнопки действий — зависят от режима */}
      <div className="d-flex justify-content-center gap-2 mt-4 flex-wrap">
        {mode === "run" && (
          <>
            {isAuthenticated && (
              <button
                type="button"
                id="timer-save-as"
                className="btn btn-outline-primary btn-lg px-4"
                onClick={openSavePresetModal}
                disabled={isSaving}
              >
                <BiSave className="me-1" />
                {t("timer.setup.buttons.saveAs")}
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-lg px-5"
              onClick={startProcess}
            >
              {t("timer.setup.buttons.start")}
            </button>
          </>
        )}
        {mode === "edit" && (
          <>
            <button
              className="btn btn-outline-secondary btn-lg"
              onClick={handleCancel}
              disabled={isSaving}
            >
              <BiArrowBack className="me-1" /> {t("timer.setup.buttons.cancel")}
            </button>
            <button
              className="btn btn-primary btn-lg px-4"
              onClick={handleSavePreset}
              disabled={isSaving}
            >
              <BiSave className="me-1" />
              {isSaving
                ? t("timer.setup.buttons.saving")
                : t("timer.setup.buttons.save")}
            </button>
          </>
        )}
        {mode === "create" && (
          <>
            <button
              className="btn btn-outline-secondary btn-lg"
              onClick={handleCancel}
              disabled={isSaving}
            >
              <BiArrowBack className="me-1" /> {t("timer.setup.buttons.cancel")}
            </button>
            <button
              className="btn btn-primary btn-lg px-4"
              onClick={handleSavePreset}
              disabled={isSaving}
            >
              <BiSave className="me-1" />
              {isSaving
                ? t("timer.setup.buttons.creating")
                : t("timer.setup.buttons.create")}
            </button>
          </>
        )}
      </div>

      <ScrollToTopButton />

      <UnsavedChangesGuard shouldBlock={shouldBlock} />

      {showPresetsModal && (
        <div
          id="timer-presets-modal"
          className="modal show d-block"
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="timer-presets-modal-title"
          style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
        >
          <div className="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title" id="timer-presets-modal-title">
                  {t("timer.setup.presets.title")}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={closePresetsModal}
                  disabled={isRenamingPreset}
                  aria-label={t("actions.close")}
                ></button>
              </div>
              <div className="modal-body">
                {personalPresetsQuery.isLoading ? (
                  <div className="text-muted small">
                    {t("timer.setup.presets.loading")}
                  </div>
                ) : personalPresetsQuery.isError ? (
                  <div className="text-muted small">
                    {t("timer.setup.presets.loadError")}
                  </div>
                ) : personalPresets.length === 0 ? (
                  <div className="form-text mt-0">
                    {t("timer.setup.presets.empty")}
                  </div>
                ) : (
                  personalPresets.map((preset) => {
                    const enabledCount = (preset.stages || []).filter(
                      (stage) => stage.enabled !== false
                    ).length;
                    return (
                      <div key={preset.id} className="card mb-3">
                        <div className="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                          <div>
                            {editingPresetId === preset.id ? (
                              <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  style={{ maxWidth: "260px" }}
                                  value={editingPresetName}
                                  onChange={(e) =>
                                    setEditingPresetName(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleRenamePreset(preset);
                                    } else if (e.key === "Escape") {
                                      cancelRenamePreset();
                                    }
                                  }}
                                  maxLength={100}
                                  disabled={isRenamingPreset}
                                  aria-label={t(
                                    "timer.setup.presets.nameLabel"
                                  )}
                                />
                                <button
                                  type="button"
                                  className="btn btn-sm btn-success"
                                  onClick={() => handleRenamePreset(preset)}
                                  disabled={isRenamingPreset}
                                  title={t("actions.save")}
                                  aria-label={t("actions.save")}
                                >
                                  <BiCheck />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary"
                                  onClick={cancelRenamePreset}
                                  disabled={isRenamingPreset}
                                  title={t("actions.cancel")}
                                  aria-label={t("actions.cancel")}
                                >
                                  <BiX />
                                </button>
                              </div>
                            ) : (
                              <h6 className="mb-1 d-flex align-items-center gap-1">
                                <span className="text-break">{preset.name}</span>
                                <button
                                  type="button"
                                  className="btn btn-link btn-sm p-0 lh-1"
                                  onClick={() => startRenamePreset(preset)}
                                  title={t(
                                    "timer.setup.presets.renameTitle",
                                    { name: preset.name }
                                  )}
                                  aria-label={t(
                                    "timer.setup.presets.renameTitle",
                                    { name: preset.name }
                                  )}
                                >
                                  <BiEdit />
                                </button>
                              </h6>
                            )}
                            <div className="small text-muted">
                              {getProcessTypeLabel(t, preset.process_type)} ·{" "}
                              {t("timer.setup.presets.stagesCount", {
                                count: enabledCount,
                              })}
                            </div>
                          </div>
                          <div className="d-flex gap-2">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => {
                                handleLoadPreset(preset);
                                closePresetsModal();
                              }}
                            >
                              {t("timer.setup.presets.load")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger"
                              onClick={() => setPresetToDelete(preset)}
                              title={t("timer.setup.presets.deleteTitle", {
                                name: preset.name,
                              })}
                              aria-label={t("timer.setup.presets.deleteTitle", {
                                name: preset.name,
                              })}
                            >
                              <BiTrash />
                            </button>
                          </div>
                        </div>
                        <div className="card-body py-2">
                          <TimerStagesView
                            stages={preset.stages}
                            autoAdvance={preset.auto_advance}
                            advanceDelay={preset.advance_delay}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closePresetsModal}
                  disabled={isRenamingPreset}
                >
                  {t("actions.close")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={showResetModal}
        onClose={() => setShowResetModal(false)}
        onConfirm={confirmResetStages}
        title={t("timer.setup.confirmReset.title")}
        message={t("timer.setup.confirmReset.message")}
        confirmText={t("timer.setup.confirmReset.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      <ConfirmModal
        isOpen={Boolean(presetToDelete)}
        onClose={() => setPresetToDelete(null)}
        onConfirm={handleDeletePreset}
        title={t("timer.setup.presets.confirmDelete.title")}
        message={t("timer.setup.presets.confirmDelete.message", {
          name: presetToDelete?.name || "",
        })}
        confirmText={t("actions.delete")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      {showSavePresetModal && (
        <div
          id="save-preset-modal"
          className="modal show d-block"
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-preset-modal-title"
          style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title" id="save-preset-modal-title">
                  {t("timer.setup.savePresetModal.title")}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={closeSavePresetModal}
                  disabled={isSaving}
                  aria-label={t("actions.close")}
                ></button>
              </div>
              <div className="modal-body">
                <div className="form-check mb-3">
                  <input
                    className="form-check-input"
                    type="radio"
                    name="save-preset-mode"
                    id="save-preset-new"
                    checked={savePresetMode === "new"}
                    onChange={() => setSavePresetMode("new")}
                    disabled={isSaving}
                  />
                  <label className="form-check-label" htmlFor="save-preset-new">
                    {t("timer.setup.savePresetModal.newOption")}
                  </label>
                  {savePresetMode === "new" && (
                    <div className="mt-2">
                      <label
                        className="form-label small text-muted mb-1"
                        htmlFor="save-preset-name"
                      >
                        {t("timer.setup.savePresetModal.nameLabel")}
                      </label>
                      <input
                        id="save-preset-name"
                        type="text"
                        className="form-control"
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        maxLength={100}
                        disabled={isSaving}
                      />
                    </div>
                  )}
                </div>

                {canUpdateRecipePreset && (
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="radio"
                      name="save-preset-mode"
                      id="save-preset-recipe"
                      checked={savePresetMode === "recipe"}
                      onChange={() => setSavePresetMode("recipe")}
                      disabled={isSaving}
                    />
                    <label
                      className="form-check-label"
                      htmlFor="save-preset-recipe"
                    >
                      {t("timer.setup.savePresetModal.updateRecipeOption", {
                        name:
                          recipeName ||
                          t("timer.setup.savePresetModal.recipeFallback"),
                      })}
                    </label>
                    <div className="form-text">
                      {t("timer.setup.savePresetModal.updateRecipeHint")}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeSavePresetModal}
                  disabled={isSaving}
                >
                  {t("actions.cancel")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveAsPreset}
                  disabled={isSaving}
                >
                  <BiSave className="me-1" />
                  {isSaving ? t("actions.saving") : t("actions.save")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DevTimerSetup;