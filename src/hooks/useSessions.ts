import { useCallback, useEffect, useMemo, useState } from 'react';
import { SessionItem } from '../types/devmate';
import {
  clearUserSessions,
  formatSessionAsMarkdown,
  loadUserSessions,
  saveUserSessions,
} from '../utils/auth';

/**
 * Custom hook managing user-scoped session history with schema-versioned localStorage persistence.
 */
export function useSessions(userId: string) {
  const [sessions, setSessions] = useState<SessionItem[]>(() => loadUserSessions(userId));
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  useEffect(() => {
    setSessions(loadUserSessions(userId));
    setActiveSessionId(null);
  }, [userId]);

  useEffect(() => {
    saveUserSessions(userId, sessions);
  }, [userId, sessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const upsertSession = useCallback((item: SessionItem) => {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === item.id);
      return exists ? prev.map((s) => (s.id === item.id ? item : s)) : [item, ...prev];
    });
    setActiveSessionId(item.id);
  }, []);

  const deleteSession = useCallback((id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    setActiveSessionId((prevId) => (prevId === id ? null : prevId));
  }, []);

  const clearAllSessions = useCallback(() => {
    setSessions([]);
    setActiveSessionId(null);
    clearUserSessions(userId);
  }, [userId]);

  const exportSession = useCallback((session: SessionItem) => {
    const markdown = formatSessionAsMarkdown(session);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${session.title.replace(/[^a-zA-Z0-9._-]/g, '_')}-devmate.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, []);

  return {
    sessions,
    activeSession,
    activeSessionId,
    setActiveSessionId,
    upsertSession,
    deleteSession,
    clearAllSessions,
    exportSession,
  };
}
