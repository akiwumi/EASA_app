"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCircle,
  XCircle,
  RotateCcw,
  Clock,
  AlertCircle,
  CheckCheck,
  Trash2,
} from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import NotificationDetailModal from "@/components/notifications/NotificationDetailModal";
import { parseNotificationRecord, type NotificationRecord as Notification } from "@/components/notifications/notification-record";
import { couldNotLoad } from "@/lib/ui-copy";

type ViewerRole = "admin" | "editor" | "viewer" | "instructor" | "student" | "compliance_manager";

function NotificationIcon({ type }: { type: string }) {
  const cls = "shrink-0";
  if (type === "approved")
    return <CheckCircle size={18} strokeWidth={1.75} className={`${cls} text-[var(--easa-color-ok)]`} />;
  if (type === "rejected")
    return <XCircle size={18} strokeWidth={1.75} className={`${cls} text-[var(--easa-color-danger)]`} />;
  if (type === "rollback")
    return <RotateCcw size={18} strokeWidth={1.75} className={`${cls} text-[var(--easa-color-warn)]`} />;
  if (type === "revision_requested")
    return <AlertCircle size={18} strokeWidth={1.75} className={`${cls} text-[var(--easa-color-warn)]`} />;
  if (type === "pending" || type === "new_change" || type === "approval_needed")
    return <Clock size={18} strokeWidth={1.75} className={`${cls} text-[var(--easa-color-accent)]`} />;
  return <Bell size={18} strokeWidth={1.75} className={`${cls} text-[var(--easa-color-text-muted)]`} />;
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} minute${mins !== 1 ? "s" : ""} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours !== 1 ? "s" : ""} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days !== 1 ? "s" : ""} ago`;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function roleCopy(role: ViewerRole) {
  if (role === "student") {
    return {
      subtitle: "Reading you have been given and changes to the manuals you study.",
      emptyTitle: "Nothing new",
      emptyBody: "When your school gives you reading or changes a manual you use, you will hear about it here. Your current reading is in My reading.",
    };
  }
  if (role === "instructor") {
    return {
      subtitle: "Sign-offs, reading and manual changes that affect your students.",
      emptyTitle: "Nothing new",
      emptyBody: "Sign-off requests and changes to the manuals you teach from will show here. Your own reading is in My reading.",
    };
  }
  if (role === "compliance_manager" || role === "admin" || role === "editor") {
    return {
      subtitle: "Decisions on review items, new EASA checks and what happened to them.",
      emptyTitle: "Nothing new",
      emptyBody: "After each EASA check, and whenever someone approves or rejects a change, you will hear about it here. Items waiting for you are in the Inbox.",
    };
  }
  return {
    subtitle: "Changes to your school's manuals.",
    emptyTitle: "Nothing new",
    emptyBody: "When a manual you can read changes, you will hear about it here.",
  };
}

export default function NotificationsList({ role = "viewer" }: { role?: ViewerRole }) {
  const router = useRouter();
  const copy = roleCopy(role);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const realtimeRef = useRef<RealtimeChannel | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/notifications");
    if (!res.ok) {
      setError(couldNotLoad("your notifications"));
      setLoading(false);
      return;
    }
    const json = await res.json();
    setNotifications(json.notifications ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Supabase Realtime — prepend new notifications and update read status live
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled || !user) return;

      const channel = supabase
        .channel(`notiflist:${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const n = parseNotificationRecord(payload.new);
            if (!n) return;
            setNotifications((prev) => [n, ...prev]);
          },
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const updated = parseNotificationRecord(payload.new);
            if (!updated) return;
            setNotifications((prev) =>
              prev.map((n) => (n.id === updated.id ? updated : n)),
            );
          },
        )
        .subscribe();

      realtimeRef.current = channel;
    });

    return () => {
      cancelled = true;
      if (realtimeRef.current) {
        supabase.removeChannel(realtimeRef.current);
        realtimeRef.current = null;
      }
    };
  }, []);

  async function markRead(ids: string[]) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)),
    );
  }

  async function markAllRead() {
    setMarkingAll(true);
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setMarkingAll(false);
  }

  async function deleteNotification(id: string) {
    await fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }

  async function deleteAll() {
    setDeletingAll(true);
    await fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleteAll: true }),
    });
    setNotifications([]);
    setDeletingAll(false);
  }

  function getRelatedHref(n: Notification) {
    if (n.related_entity_type === "proposed_update" && n.related_entity_id) {
      return `/inbox/${n.related_entity_id}`;
    }
    if (n.related_entity_type === "flightbook_section" && n.related_entity_id) {
      return "/manuals/history";
    }
    return null;
  }

  const selectedNotification = selectedId ? notifications.find((n) => n.id === selectedId) : null;
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="easa-page-title">
            Notifications
            {unreadCount > 0 && (
              <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--easa-color-accent)] px-1.5 text-xs font-semibold text-[var(--easa-color-on-accent)]">
                {unreadCount}
              </span>
            )}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--easa-color-text-muted)]">
            {copy.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-0.5">
          {unreadCount > 0 && (
            <button
              type="button"
              title="Mark all as read"
              aria-label="Mark all notifications as read"
              className="easa-icon-btn"
              disabled={markingAll}
              onClick={markAllRead}
            >
              <CheckCheck size={16} strokeWidth={1.75} />
            </button>
          )}
          {notifications.length > 0 && (
            <button
              type="button"
              title="Delete all"
              aria-label="Delete all notifications"
              className="easa-icon-btn hover:text-[var(--easa-color-danger)]"
              disabled={deletingAll}
              onClick={deleteAll}
            >
              <Trash2 size={16} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {loading ? (
        <div className="easa-card p-6">
          <p className="text-sm text-[var(--easa-color-text-muted)]">Loading…</p>
        </div>
      ) : error ? (
        <div className="easa-card p-6">
          <p className="text-sm text-[var(--easa-color-danger)]">{error}</p>
        </div>
      ) : notifications.length === 0 ? (
        <div className="easa-card p-10 text-center">
          <Bell
            size={32}
            strokeWidth={1.5}
            className="mx-auto mb-3 text-[var(--easa-color-text-muted)]"
          />
          <p className="text-sm font-medium">{copy.emptyTitle}</p>
          <p className="mt-1 text-xs text-[var(--easa-color-text-muted)]">
            {copy.emptyBody}
          </p>
        </div>
      ) : (
        <div className="easa-card divide-y divide-[var(--easa-color-border)] p-0">
          {notifications.map((n) => {
            return (
              <div
                key={n.id}
                className={`group flex items-start gap-3 px-5 py-4 transition hover:bg-[var(--easa-color-surface-2)] ${
                  n.read
                    ? ""
                    : "bg-[color-mix(in_srgb,var(--easa-color-accent)_5%,transparent)]"
                }`}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  onClick={() => setSelectedId(n.id)}
                >
                  <NotificationIcon type={n.type} />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm leading-snug ${n.read ? "" : "font-semibold"}`}>
                      {n.title}
                    </p>
                    {n.body && (
                      <p className="mt-0.5 text-xs text-[var(--easa-color-text-secondary)]">
                        {n.body}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-[var(--easa-color-text-muted)]">
                      {relativeTime(n.created_at)}
                    </p>
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-1 pt-0.5">
                  {!n.read && (
                    <button
                      type="button"
                      className="easa-btn secondary px-2 py-1 text-xs"
                      onClick={() => markRead([n.id])}
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    type="button"
                    className="rounded p-1 text-[var(--easa-color-text-muted)] opacity-0 transition hover:text-[var(--easa-color-danger)] group-hover:opacity-100"
                    onClick={() => deleteNotification(n.id)}
                    aria-label="Delete notification"
                  >
                    <Trash2 size={15} strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {selectedNotification && (
        <NotificationDetailModal
          notification={selectedNotification}
          relatedHref={getRelatedHref(selectedNotification)}
          relatedLabel={selectedNotification.related_entity_type === "proposed_update" ? "Open update" : "Open history"}
          onClose={() => setSelectedId(null)}
          onMarkRead={(id) => markRead([id])}
          onOpenRelated={() => {
            const href = getRelatedHref(selectedNotification);
            if (!href) return;
            setSelectedId(null);
            router.push(href);
          }}
        />
      )}
    </div>
  );
}
