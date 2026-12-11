"use client";

// Kosalisa - Messagerie integree temps reel (chiffre E2E au repos, TLS en transit)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Send, ShieldCheck, Lock, MoreVertical, Flag, Ban, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useApp } from "@/stores/app-store";
import { api, ApiError, timeAgo } from "@/lib/client/api";
import type { MessageDTO, ThreadDTO } from "@/types";

const QUICK_REPLIES = [
  "Le véhicule est disponible.",
  "Le prix est négociable dans cette limite.",
  "Disponible pour visite — quand êtes-vous libre ?",
];

export default function MessagesChat() {
  const chatUserId = useApp((s) => s.chatUserId);
  const closeChat = useApp((s) => s.closeChat);
  const user = useApp((s) => s.user);
  const openAuth = useApp((s) => s.openAuth);
  const [threads, setThreads] = useState<ThreadDTO[]>([]);
  const [activeThread, setActiveThread] = useState<ThreadDTO | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadThreads = useCallback(async () => {
    if (!user) return;
    try {
      const d = await api<{ threads: ThreadDTO[] }>("/api/messages/threads");
      setThreads(d.threads || []);
    } catch {
      /* hors ligne */
    }
  }, [user]);

  const loadMessages = useCallback(async (threadId: string) => {
    setLoading(true);
    try {
      const d = await api<{ messages: MessageDTO[] }>(`/api/messages?threadId=${encodeURIComponent(threadId)}`);
      setMessages(d.messages || []);
    } catch {
      /* hors ligne */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user || !chatUserId) return;
    // Ouverture directe d'une conversation avec un utilisateur
    const threadId = [user.id, chatUserId].sort().join(":");
    const other = threads.find((t) => t.threadId === threadId);
    setActiveThread(other || { threadId, otherId: chatUserId, otherName: "Contact Kosalisa", lastMessage: "", lastAt: "", unread: 0, online: true });
    loadMessages(threadId);
    // Message pre-rempli transmis depuis la fiche vehicule (demande d'essai)
    try {
      const prefill = sessionStorage.getItem("kosalisa.chatDraft");
      if (prefill) {
        setDraft(prefill);
        sessionStorage.removeItem("kosalisa.chatDraft");
      }
    } catch {
      /* stockage indisponible */
    }
  }, [chatUserId, user]);

  // Poll temps reel (thread ouvert ou liste)
  useEffect(() => {
    if (!user || !chatUserId) return;
    if (!activeThread) return;
    const iv = setInterval(() => loadMessages(activeThread.threadId), 3500);
    return () => clearInterval(iv);
  }, [user, chatUserId, activeThread, loadMessages]);

  useEffect(() => {
    if (!chatUserId) loadThreads();
  }, [chatUserId, loadThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async () => {
    if (!user || !activeThread || !draft.trim()) return;
    const content = draft.trim();
    setDraft("");
    setSending(true);
    // Optimiste
    const optimistic: MessageDTO = {
      id: `tmp-${Date.now()}`,
      threadId: activeThread.threadId,
      senderId: user.id,
      senderName: user.name,
      content,
      kind: "TEXT",
      createdAt: new Date().toISOString(),
      readAt: null,
    };
    setMessages((m) => [...m, optimistic]);
    try {
      await api("/api/messages", {
        method: "POST",
        body: { toUserId: activeThread.otherId, content },
        queue: true,
      });
    } catch (e) {
      if (!(e instanceof ApiError && e.data?.queued)) {
        toast.error(e instanceof ApiError ? e.message : "Envoi impossible.");
        setMessages((m) => m.filter((x) => x.id !== optimistic.id));
        setDraft(content);
      }
    } finally {
      setSending(false);
      loadMessages(activeThread.threadId);
    }
  };

  const report = async () => {
    if (!activeThread) return;
    try {
      await api("/api/messages/report", { method: "POST", body: { threadId: activeThread.threadId, reason: "Contenu inapproprie" } });
      toast.success("Signalement transmis a la moderation Kosalisa.");
    } catch {
      toast.error("Signalement impossible.");
    }
  };

  const openThread = (t: ThreadDTO) => {
    setActiveThread(t);
    loadMessages(t.threadId);
  };

  return (
    <Drawer open={!!chatUserId} onOpenChange={(v) => { if (!v) { closeChat(); setActiveThread(null); } }}>
      <DrawerContent className="h-[92dvh]">
        <div className="mx-auto w-full max-w-md h-full flex flex-col safe-bottom">
          {!user ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
              <DrawerTitle className="sr-only">Messagerie Kosalisa</DrawerTitle>
              <Lock className="w-10 h-10 text-muted-foreground" aria-hidden />
              <p className="font-semibold">Messagerie securisee</p>
              <p className="text-sm text-muted-foreground">Connectez-vous pour discuter avec les vendeurs, chauffeurs et loueurs.</p>
              <Button
                className="touch-target"
                onClick={() => {
                  closeChat();
                  openAuth("login");
                }}
              >
                Se connecter
              </Button>
            </div>
          ) : !activeThread ? (
            <>
              <DrawerHeader className="px-5 pt-3 pb-2 text-left">
                <DrawerTitle className="text-lg font-bold">Mes messages</DrawerTitle>
                <DrawerDescription className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1a9e5c]" aria-hidden /> Chiffrement de bout en bout active
                </DrawerDescription>
              </DrawerHeader>
              <div className="flex-1 overflow-y-auto styled-scroll px-4 pb-4">
                {threads.length === 0 ? (
                  <div className="py-16 text-center">
                    <MessageIcon />
                    <p className="mt-3 text-sm font-semibold">Aucune conversation</p>
                    <p className="mt-1 text-xs text-muted-foreground max-w-[240px] mx-auto">
                      Discutez directement depuis une fiche vehicule ou pendant une course.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border" aria-label="Liste des conversations">
                    {threads.map((t) => (
                      <li key={t.threadId}>
                        <button onClick={() => openThread(t)} className="w-full py-3 flex items-center gap-3 text-left">
                          <span className="w-11 h-11 rounded-full brand-gradient text-white font-bold flex items-center justify-center shrink-0">
                            {(t.otherName || "K").charAt(0)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold truncate">{t.otherName || "Contact"}</span>
                              <span className="text-[10px] text-muted-foreground shrink-0">{timeAgo(t.lastAt)}</span>
                            </span>
                            <span className="flex items-center justify-between gap-2 mt-0.5">
                              <span className="text-xs text-muted-foreground truncate">{t.lastMessage}</span>
                              {t.unread > 0 && (
                                <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2d7ff0] text-white text-[10px] font-bold flex items-center justify-center">
                                  {t.unread}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <>
              {/* En-tete conversation */}
              <DrawerTitle className="sr-only">Conversation avec {activeThread.otherName || "contact"}</DrawerTitle>
              <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border">
                <button onClick={() => setActiveThread(null)} className="w-9 h-9 rounded-full hover:bg-accent flex items-center justify-center" aria-label="Retour aux conversations">
                  <ArrowLeft className="w-5 h-5" aria-hidden />
                </button>
                <div className="w-9 h-9 rounded-full brand-gradient text-white font-bold flex items-center justify-center text-sm shrink-0">
                  {(activeThread.otherName || "K").charAt(0)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{activeThread.otherName || "Contact"}</p>
                  <p className="text-[10px] text-[#1a9e5c] flex items-center gap-1">
                    <Lock className="w-3 h-3" aria-hidden /> Messages chiffres
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="touch-target" aria-label="Options de la conversation">
                      <MoreVertical className="w-5 h-5" aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={report} className="text-[#e5352b]">
                      <Flag className="w-4 h-4 mr-2" aria-hidden /> Signaler la conversation
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto styled-scroll px-4 py-3 space-y-2">
                {loading && messages.length === 0 && (
                  <div className="space-y-2" aria-hidden>
                    <div className="h-10 w-2/3 rounded-2xl shimmer bg-muted" />
                    <div className="h-10 w-1/2 rounded-2xl shimmer bg-muted ml-auto" />
                  </div>
                )}
                {messages.map((m) => {
                  const mine = m.senderId === user.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 shadow-card ${
                          mine
                            ? "bg-[#2d7ff0] text-white rounded-br-md"
                            : "bg-card border border-border text-foreground rounded-bl-md"
                        }`}
                      >
                        <p className="text-[13.5px] leading-relaxed break-words whitespace-pre-line">{m.content}</p>
                        <p className={`mt-1 text-[9.5px] flex items-center gap-1 justify-end ${mine ? "text-white/70" : "text-muted-foreground"}`}>
                          {timeAgo(m.createdAt)}
                          {mine && (m.readAt ? <span title="Lu">✓✓</span> : <span title="Envoye">✓</span>)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {/* Reponses rapides vendeur + saisie */}
              <div className="border-t border-border p-3 pt-2 flex flex-col gap-2">
                {user && (user.roles.includes("SELLER") || user.role === "SELLER") && (
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="group" aria-label="Reponses rapides vendeur">
                    {QUICK_REPLIES.map((r) => (
                      <button
                        key={r}
                        onClick={() => setDraft(r)}
                        className="shrink-0 border rounded-full text-[11px] px-2.5 h-8 flex items-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                        aria-label={`Inserer la reponse rapide : ${r}`}
                      >
                        <span className="truncate">{r}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-end gap-2">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  rows={1}
                  placeholder="Ecrire un message..."
                  className="flex-1 max-h-28 resize-none rounded-2xl border border-input bg-card px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                  aria-label="Message"
                />
                <Button
                  onClick={send}
                  disabled={sending || !draft.trim()}
                  className="w-11 h-11 rounded-2xl p-0 touch-target"
                  aria-label="Envoyer le message"
                >
                  {sending ? <Loader2 className="w-4.5 h-4.5 animate-spin" aria-hidden /> : <Send className="w-4.5 h-4.5" aria-hidden />}
                </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function MessageIcon() {
  return (
    <div className="mx-auto w-16 h-16 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      </svg>
    </div>
  );
}
