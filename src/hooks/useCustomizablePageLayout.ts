import { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../services/api.js';
import {
  getSavedPageLayoutSnapshot,
  savePageLayoutSnapshot,
  removePageLayoutSnapshot,
} from '../services/settingsPersistence.js';
import {
  HeroConfig,
  PageLayoutConfig,
  RowConfig,
  cloneLayoutConfig,
  normalizePageLayoutConfig,
  reconcilePageLayoutWithXperience,
  sortRowsWithPinned
} from '../types/layoutConfig.js';

export function useCustomizablePageLayout(
  scopeKey: string,
  defaultLayout: PageLayoutConfig
) {
  const [savedLayout, setSavedLayout] = useState<PageLayoutConfig>(() => defaultLayout);
  const [draftLayout, setDraftLayout] = useState<PageLayoutConfig>(() => defaultLayout);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Re-sync default when scopeKey changes or default catalogs arrive if no custom layout was stored
  const [hasCustomPersisted, setHasCustomPersisted] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoaded(false);
    setHasCustomPersisted(false);
    setIsEditMode(false);
    setIsPreviewMode(false);
    setSavedLayout(defaultLayout);
    setDraftLayout(cloneLayoutConfig(defaultLayout));

    api
      .getPageLayout(scopeKey)
      .then(async raw => {
        if (!active) return;
        let resolvedRaw = raw;
        if (!resolvedRaw) {
          const localSaved = getSavedPageLayoutSnapshot(scopeKey);
          if (localSaved) {
            resolvedRaw = localSaved;
            api.savePageLayout(scopeKey, localSaved).catch(() => {});
          }
        } else {
          savePageLayoutSnapshot(scopeKey, resolvedRaw);
        }
        if (resolvedRaw) {
          const normalized = normalizePageLayoutConfig(resolvedRaw, defaultLayout);
          const reconciled = reconcilePageLayoutWithXperience(normalized, defaultLayout);
          setSavedLayout(reconciled);
          setDraftLayout(cloneLayoutConfig(reconciled));
          setHasCustomPersisted(true);
        } else {
          setSavedLayout(defaultLayout);
          setDraftLayout(cloneLayoutConfig(defaultLayout));
          setHasCustomPersisted(false);
        }
      })
      .catch(() => {
        if (!active) return;
        const localSaved = getSavedPageLayoutSnapshot(scopeKey);
        if (localSaved) {
          const normalized = normalizePageLayoutConfig(localSaved, defaultLayout);
          const reconciled = reconcilePageLayoutWithXperience(normalized, defaultLayout);
          setSavedLayout(reconciled);
          setDraftLayout(cloneLayoutConfig(reconciled));
          setHasCustomPersisted(true);
        } else {
          setSavedLayout(defaultLayout);
          setDraftLayout(cloneLayoutConfig(defaultLayout));
        }
      })
      .finally(() => {
        if (active) setIsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [scopeKey]);

  // Keep layout synchronized with live Xperience changes both when uncustomized and when Xperience sourceSignature updates
  useEffect(() => {
    if (!hasCustomPersisted) {
      if (!isPreviewMode) {
        setSavedLayout(defaultLayout);
        setDraftLayout(prev => {
          if (!isEditMode) return cloneLayoutConfig(defaultLayout);
          const unchanged = JSON.stringify(prev) === JSON.stringify(savedLayout);
          return unchanged ? cloneLayoutConfig(defaultLayout) : prev;
        });
      }
      return;
    }

    if (
      defaultLayout.sourceSignature &&
      savedLayout.sourceSignature !== defaultLayout.sourceSignature
    ) {
      const reconciled = reconcilePageLayoutWithXperience(savedLayout, defaultLayout);
      setSavedLayout(reconciled);
      if (!isEditMode && !isPreviewMode) {
        setDraftLayout(cloneLayoutConfig(reconciled));
      }
    }
  }, [defaultLayout, hasCustomPersisted, isEditMode, isPreviewMode, savedLayout]);

  const activeLayout = isEditMode || isPreviewMode ? draftLayout : savedLayout;

  const hasUnsavedChanges = useMemo(() => {
    if (!isEditMode && !isPreviewMode) return false;
    return JSON.stringify(draftLayout) !== JSON.stringify(savedLayout);
  }, [draftLayout, savedLayout, isEditMode, isPreviewMode]);

  const enterEditMode = useCallback(() => {
    setDraftLayout(prev =>
      isEditMode || isPreviewMode ? prev : cloneLayoutConfig(savedLayout)
    );
    setIsEditMode(true);
    setIsPreviewMode(false);
  }, [isEditMode, isPreviewMode, savedLayout]);

  const togglePreview = useCallback(() => {
    setIsPreviewMode(prev => !prev);
    setIsEditMode(true);
  }, []);

  const updateDraftHero = useCallback((hero: HeroConfig) => {
    setDraftLayout(prev => ({
      ...prev,
      hero,
      updatedAt: new Date().toISOString()
    }));
  }, []);

  const updateDraftRows = useCallback((rows: RowConfig[]) => {
    setDraftLayout(prev => ({
      ...prev,
      rows: sortRowsWithPinned(rows),
      updatedAt: new Date().toISOString()
    }));
  }, []);

  const saveChanges = useCallback(async () => {
    setIsSaving(true);
    try {
      const toSave: PageLayoutConfig = {
        ...draftLayout,
        scopeKey,
        rows: sortRowsWithPinned(draftLayout.rows),
        ...(defaultLayout.sourceSignature ? { sourceSignature: defaultLayout.sourceSignature } : {}),
        updatedAt: new Date().toISOString()
      };
      const persisted = await api.savePageLayout(scopeKey, toSave);
      const normalized = normalizePageLayoutConfig(persisted, toSave);
      savePageLayoutSnapshot(scopeKey, normalized);
      setSavedLayout(normalized);
      setDraftLayout(cloneLayoutConfig(normalized));
      setHasCustomPersisted(true);
      setIsEditMode(false);
      setIsPreviewMode(false);
      return normalized;
    } finally {
      setIsSaving(false);
    }
  }, [draftLayout, scopeKey, defaultLayout.sourceSignature]);

  const cancelChanges = useCallback(() => {
    setDraftLayout(cloneLayoutConfig(savedLayout));
    setIsEditMode(false);
    setIsPreviewMode(false);
  }, [savedLayout]);

  const restoreDefaults = useCallback(async () => {
    setIsSaving(true);
    try {
      await api.resetPageLayout(scopeKey);
      removePageLayoutSnapshot(scopeKey);
      setHasCustomPersisted(false);
      setSavedLayout(defaultLayout);
      setDraftLayout(cloneLayoutConfig(defaultLayout));
      setIsEditMode(false);
      setIsPreviewMode(false);
    } finally {
      setIsSaving(false);
    }
  }, [scopeKey, defaultLayout]);

  return {
    isLoaded,
    isSaving,
    hasCustomPersisted,
    activeLayout,
    savedLayout,
    draftLayout,
    isEditMode,
    isPreviewMode,
    hasUnsavedChanges,
    enterEditMode,
    togglePreview,
    updateDraftHero,
    updateDraftRows,
    saveChanges,
    cancelChanges,
    restoreDefaults
  };
}
