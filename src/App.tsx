/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  ClipboardCheck,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { MatchesView } from './components/MatchesView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { RecoveryModal } from './components/RecoveryModal';
import { ReportItemModal } from './components/ReportItemModal';
import { RecoveriesView } from './components/RecoveriesView';
import {
  deleteItemReport,
  fetchItems,
  fetchMatches,
  fetchNotifications,
  fetchRecoveries,
  getPublicConfig,
  logoutStudent,
  markAllNotificationsRead,
  markNotificationRead,
  reviewMatch,
  runAiMatching,
  updateItemStatus,
  updateRecoveryRequest,
} from './lib/api';
import type {
  AppNotification,
  ItemMatch,
  ItemReport,
  ItemType,
  Profile,
  PublicConfig,
  RecoveryRequest,
  RecoveryStatus,
} from './types';

type ActiveTab = 'dashboard' | 'my-reports' | 'matches' | 'recoveries' | 'notifications' | 'profile';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'my-reports', label: 'My Reports', icon: FolderKanban },
  { id: 'matches', label: 'AI Matches', icon: Sparkles },
  { id: 'recoveries', label: 'Recoveries', icon: ClipboardCheck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile', icon: User },
];

export default function App() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [items, setItems] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<ItemMatch[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryRequest[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [reportModalType, setReportModalType] = useState<ItemType | null>(null);
  const [recoveryTarget, setRecoveryTarget] = useState<{
    item: ItemReport;
    matchId: string | null;
  } | null>(null);

  const loadConfig = useCallback(() => {
    setConfig(null);
    getPublicConfig()
      .then((cfg) => setConfig({ ...cfg, backendReachable: true }))
      .catch((err) =>
        setConfig({
          supabaseConfigured: false,
          geminiConfigured: false,
          schemaTables: ['profiles', 'items', 'matches', 'recoveries', 'notifications'],
          storageBucket: 'item-images',
          backendReachable: false,
          configError: err instanceof Error ? err.message : 'Network error reaching /api/config',
        }),
      );
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const loadWorkspaceData = useCallback(async () => {
    if (!profile) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const [itemsRes, matchesRes, recoveriesRes, notifRes] = await Promise.all([
        fetchItems(),
        fetchMatches(),
        fetchRecoveries(),
        fetchNotifications(),
      ]);
      setItems(itemsRes.items);
      setMatches(matchesRes.matches);
      setRecoveries(recoveriesRes.recoveries);
      setNotifications(notifRes.notifications);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, [profile]);

  useEffect(() => {
    if (profile) {
      loadWorkspaceData();
    }
  }, [profile, loadWorkspaceData]);

  function showBanner(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 5500);
  }

  async function handleLogout() {
    await logoutStudent();
    setProfile(null);
    setItems([]);
    setMatches([]);
    setRecoveries([]);
    setNotifications([]);
    setActiveTab('dashboard');
  }

  async function handleRunMatch(itemId: string) {
    try {
      const result = await runAiMatching(itemId);
      showBanner(result.message);
      await loadWorkspaceData();
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'AI matching failed.');
    }
  }

  async function handleMarkRecovered(itemId: string) {
    try {
      await updateItemStatus(itemId, 'recovered');
      showBanner('Item marked as recovered.');
      await loadWorkspaceData();
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to update item status.');
    }
  }

  async function handleDeleteItem(itemId: string) {
    try {
      await deleteItemReport(itemId);
      setItems((prev) => prev.filter((item) => item.id !== itemId));
      showBanner('Item report deleted.');
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to delete item.');
    }
  }

  async function handleReviewMatch(matchId: string, status: 'accepted' | 'rejected') {
    try {
      await reviewMatch(matchId, status);
      showBanner(status === 'accepted' ? 'Match accepted. Ready for verification.' : 'Match dismissed.');
      await loadWorkspaceData();
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to update match.');
    }
  }

  async function handleUpdateRecovery(
    recoveryId: string,
    payload: {
      status?: RecoveryStatus;
      handover_location?: string | null;
      reviewer_notes?: string | null;
      verification_answer?: string;
    },
  ) {
    try {
      await updateRecoveryRequest(recoveryId, payload);
      showBanner('Recovery workflow updated.');
      await loadWorkspaceData();
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to update recovery.');
    }
  }

  async function handleMarkNotifRead(id: string) {
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      );
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to mark notification read.');
    }
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Failed to mark notifications read.');
    }
  }

  if (!profile) {
    return <AuthScreen config={config} onAuthenticated={setProfile} onRetryConfig={loadConfig} />;
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const stats = {
    openItems: items.filter((i) => i.status !== 'recovered' && i.status !== 'closed').length,
    myReports: items.filter((i) => i.user_id === profile.id).length,
    suggestedMatches: matches.filter((m) => m.status === 'suggested').length,
    activeRecoveries: recoveries.filter(
      (r) => r.status !== 'recovered' && r.status !== 'rejected',
    ).length,
  };

  const pageTitleMap: Record<ActiveTab, string> = {
    dashboard: 'Campus Lost & Found Dashboard',
    'my-reports': 'My Reported Items',
    matches: 'AI-Suggested Matches',
    recoveries: 'Recovery Verification & Tracking',
    notifications: 'Notifications',
    profile: 'Student Profile',
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            SmartMatch Campus
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            const badge =
              id === 'notifications' && unreadCount > 0
                ? unreadCount
                : id === 'matches' && stats.suggestedMatches > 0
                  ? stats.suggestedMatches
                  : null;

            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </span>
                {badge !== null && (
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-slate-900 truncate">{profile.full_name}</p>
            <p className="text-[11px] text-slate-500 truncate">{profile.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 flex">
          <div className="w-72 bg-white h-full border-r border-slate-200 flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                <span className="font-display text-base font-bold text-slate-900">
                  SmartMatch Campus
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      activeTab === id
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                ))}
              </nav>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb/Title Left - Utility - 1 Primary Action Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
              {pageTitleMap[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label="Open notifications"
              className="relative p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="ml-1 font-mono text-[11px] font-semibold text-blue-700">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setReportModalType('lost')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Report Item</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto space-y-5">
          {toast && (
            <div
              role="status"
              className="bg-slate-900 text-white rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-4"
            >
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              currentUserId={profile.id}
              items={items}
              loading={loadingData}
              error={dataError}
              stats={stats}
              geminiConfigured={config?.geminiConfigured ?? false}
              onRetry={loadWorkspaceData}
              onOpenReportModal={(type = 'lost') => setReportModalType(type)}
              onRunMatch={handleRunMatch}
              onRequestRecovery={(item) => setRecoveryTarget({ item, matchId: null })}
              onMarkRecovered={handleMarkRecovered}
              onDeleteItem={handleDeleteItem}
            />
          )}

          {activeTab === 'my-reports' && (
            <DashboardView
              key="my-reports"
              currentUserId={profile.id}
              items={items}
              loading={loadingData}
              error={dataError}
              onlyMineDefault
              stats={stats}
              geminiConfigured={config?.geminiConfigured ?? false}
              onRetry={loadWorkspaceData}
              onOpenReportModal={(type = 'lost') => setReportModalType(type)}
              onRunMatch={handleRunMatch}
              onRequestRecovery={(item) => setRecoveryTarget({ item, matchId: null })}
              onMarkRecovered={handleMarkRecovered}
              onDeleteItem={handleDeleteItem}
            />
          )}

          {activeTab === 'matches' && (
            <MatchesView
              currentUserId={profile.id}
              matches={matches}
              loading={loadingData}
              onReviewMatch={handleReviewMatch}
              onStartRecovery={(item, matchId) => setRecoveryTarget({ item, matchId })}
              onGoToDashboard={() => setActiveTab('dashboard')}
            />
          )}

          {activeTab === 'recoveries' && (
            <RecoveriesView
              currentUserId={profile.id}
              recoveries={recoveries}
              loading={loadingData}
              onUpdateRecovery={handleUpdateRecovery}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              loading={loadingData}
              onMarkRead={handleMarkNotifRead}
              onMarkAllRead={handleMarkAllRead}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              profile={profile}
              onUpdated={(updated) => {
                setProfile(updated);
                showBanner('Student profile saved.');
              }}
            />
          )}
        </main>
      </div>

      {reportModalType && (
        <ReportItemModal
          initialType={reportModalType}
          geminiConfigured={config?.geminiConfigured ?? false}
          onClose={() => setReportModalType(null)}
          onCreated={(_item, matchSummary) => {
            setReportModalType(null);
            showBanner(
              matchSummary ? `Report published! ${matchSummary}` : 'Report published to Supabase.',
            );
            loadWorkspaceData();
          }}
        />
      )}

      {recoveryTarget && (
        <RecoveryModal
          item={recoveryTarget.item}
          matchId={recoveryTarget.matchId}
          onClose={() => setRecoveryTarget(null)}
          onCreated={() => {
            setRecoveryTarget(null);
            showBanner('Ownership verification claim submitted.');
            setActiveTab('recoveries');
            loadWorkspaceData();
          }}
        />
      )}
    </div>
  );
}
