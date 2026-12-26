import { useEffect } from 'react';
import type { WorkspaceSectionId } from '../components/MainMenuGrid';

interface UseGlobalKeyboardShortcutsParams {
  enabled: boolean;
  isBranchUnlocked: boolean;
  activeTab: 'menu' | WorkspaceSectionId;
  isOverlayOpen: boolean;
  navItems: { id: WorkspaceSectionId; label: string }[];
  onGoToMenu: () => void;
  onSelectSection: (section: WorkspaceSectionId) => void;
}

/**
 * Maneja atajos globales en PC:
 * - Esc / Backspace (fuera de inputs o modales) regresa al Menú Principal.
 * - Alt+M regresa al Menú Principal.
 * - Alt+1..9 y Alt+0 abren los módulos principales si los atajos están habilitados.
 */
export function useGlobalKeyboardShortcuts({
  enabled,
  isBranchUnlocked,
  activeTab,
  isOverlayOpen,
  navItems,
  onGoToMenu,
  onSelectSection,
}: UseGlobalKeyboardShortcutsParams): void {
  useEffect(() => {
    if (!isBranchUnlocked) return;

    function handleKeyDown(e: KeyboardEvent) {
      if ((e.key === 'Escape' || e.key === 'Backspace') && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable);
        const hasOpenDialog = Boolean(document.querySelector('[role="dialog"]'));
        if (!isTyping && !hasOpenDialog && !isOverlayOpen && activeTab !== 'menu') {
          e.preventDefault();
          onGoToMenu();
        }
        return;
      }

      if (!enabled) return;
      if (!e.altKey || e.ctrlKey || e.metaKey) return;

      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        onGoToMenu();
        return;
      }

      const idx = e.key === '0' ? 9 : parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < navItems.length) {
        e.preventDefault();
        onSelectSection(navItems[idx].id);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    enabled,
    isBranchUnlocked,
    activeTab,
    isOverlayOpen,
    navItems,
    onGoToMenu,
    onSelectSection,
  ]);
}
