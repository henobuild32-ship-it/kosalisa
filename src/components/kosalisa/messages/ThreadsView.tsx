"use client";

// Kosalisa - Messagerie centralisee : liste des fils de discussion
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useState } from "react";
import { MessageCircle, CircleUser, WifiOff } from "lucide-react";
import { useApp } from "@/stores/app-store";
import { api, timeAgo } from "@/lib/client/api";
import { EmptyState, FooterSignature } from "@/components/kosalisa/shared";
import type { ThreadDTO } from "@/types";

export default function ThreadsView() {
  const user = useApp((s) => s.user);
  const openAuth = useApp((s) => s.openAuth);
  const openChat = useApp((s) => s.openChat);
  const online = useApp((s) => s.online);

  const [threads, setThreads] = useState<ThreadDTO[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    api<{ threads: ThreadDTO[] }>("/api/messages/threads")
      .then((d) => {
        setThreads(d.threads || []);
        setFailed(false);
      })
      .catch(() => {
        setThreads([]);
        setFailed(true);
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    load();
    // Rafraichissement discret pendant que la vue est ouverte
    const iv = setInterval(load, 15000);
    return () => clearInterval(iv);
  }, [user, load]);

  if (!user) {
    return (
      <div className="flex flex-col px-4 pt-4">
        <div className="max-w-xl w-full mx-auto flex flex-col">
          <h1 className="text-lg font-bold tracking-tight">Messages</h1>
          <p className="text-xs text-muted-foreground">Vos échanges avec chauffeurs et vendeurs, au même endroit.</p>
          <EmptyState
            icon={CircleUser}
            title="Connexion requise"
            text="Connectez-vous pour retrouver vos conversations et recevoir les réponses de vos interlocuteurs."
            action="Se connecter"
            onAction={() => openAuth("login")}
          />
          <FooterSignature className="max-w-xl w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col px-4 pt-4">
      <div className="max-w-xl w-full mx-auto flex flex-col">
        <h1 className="text-lg font-bold tracking-tight">Messages</h1>
        <p className="text-xs text-muted-foreground">
          {threads && threads.length > 0
            ? `${threads.length} conversation${threads.length > 1 ? "s" : ""}`
            : "Vos échanges avec chauffeurs et vendeurs."}
        </p>

        {threads === null ? (
          <div className="mt-3 space-y-2" aria-hidden>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-[68px] rounded-2xl border border-border shimmer bg-card" />
            ))}
          </div>
        ) : threads.length === 0 ? (
          failed && online ? (
            <EmptyState
              icon={WifiOff}
              title="Chargement impossible"
              text="Vos conversations n'ont pas pu être chargées. Vérifiez votre connexion puis réessayez."
              action="Réessayer"
              onAction={load}
            />
          ) : (
            <EmptyState
              icon={MessageCircle}
              title="Aucune conversation pour le moment"
              text="Les fils de discussion sont créés automatiquement lors d'un achat, d'une location ou d'une course."
            />
          )
        ) : (
          <ul className="mt-3 space-y-2" aria-label="Liste des conversations">
            {threads.map((t) => (
              <li key={t.threadId}>
                <button
                  onClick={() => openChat(t.otherId)}
                  className="w-full min-w-0 rounded-2xl border border-border bg-card p-3 flex items-center gap-3 text-left shadow-card hover:border-muted-foreground/40 transition-colors touch-target"
                  aria-label={`Conversation avec ${t.otherName || "contact"}${t.unread > 0 ? `, ${t.unread} message${t.unread > 1 ? "s" : ""} non lu${t.unread > 1 ? "s" : ""}` : ""}`}
                >
                  <span className="relative shrink-0">
                    <span className="w-11 h-11 rounded-full brand-gradient flex items-center justify-center text-white font-bold">
                      {(t.otherName || "?").charAt(0).toUpperCase()}
                    </span>
                    {t.online && (
                      <span
                        className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-[#2fbf77] border-2 border-card"
                        aria-label="En ligne"
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-sm font-semibold truncate">{t.otherName || "Contact"}</span>
                      <span className="text-[10.5px] text-muted-foreground shrink-0">{timeAgo(t.lastAt)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2 min-w-0 mt-0.5">
                      <span className="text-[12px] text-muted-foreground truncate">{t.lastMessage || "Nouveau fil de discussion"}</span>
                      {t.unread > 0 && (
                        <span
                          className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#e5352b] text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                          aria-label={`${t.unread} non lu${t.unread > 1 ? "s" : ""}`}
                        >
                          {t.unread > 9 ? "9+" : t.unread}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <FooterSignature className="max-w-xl w-full" />
      </div>
    </div>
  );
}
